/**
 * The flags registry (PLAN.md §4.8): every memory key the mod uses, who sets it and who reads it,
 * from the plans (through their exported rules) and the mod's hand-written rules.csv rows.
 * Checks: read but never set ("did you mean"), set but never read, set with different types.
 */
import type { Problem } from './api'
import { eventOpLines, eventRules } from './export/events'
import { globalKey, MENU_TAKEN, pageIdOf, pageKey, takenKey } from './menus'
import { progressRules } from './export/progress'
import { encounterOutcomeRules, encounterStateKey, fleetDefeatsKey } from './export/encounteroutcomes'
import type { ModModel } from './serialize'
import type { RuleRow } from './rules/types'
import { compileQuest } from './export/questrules'
import { parseConditions, parseScript, TOKEN_RE } from './rules/parse'
import { prereqConditions } from './export/questrules'
import { targetKeys } from './targets'
import { defaultOf, settingKey, TYPE_LABEL, valueSettings } from './settings'
import { unlockFlag } from './research'
import { allPluginDefs, callResultKey, parsePluginCall, pluginDefOf, type SharedPluginDef } from './plugins'
import { keysRead } from './vislive'
import { revealMemory } from './cards'

export interface FlagUse { where: string; quest?: string; node?: string; detail: string }
export interface FlagEntry {
  key: string
  setBy: FlagUse[]
  readBy: FlagUse[]
  types: Set<'bool' | 'number' | 'string'>
  generated: boolean
  /** Set by vanilla or another mod (known from their rules), not by this mod. */
  external: string | null
  /** #62: one of the mod's settings (Saga › Settings): its label. SagaLib sets it on every load. */
  setting?: string
}

/** Keys worth tracking: $global.*, and quest/mod-prefixed local keys. Engine-provided keys ($option, $id, ...) are skipped. */
const SKIP = /^\$(option|id|isPerson|hasMarket|menuState|faction\.|entity\.|market\.|player\.|person\.|tag:|playerName|fireAllTrigger)/

function typeOf(v: string): 'bool' | 'number' | 'string' {
  if (v === 'true' || v === 'false') return 'bool'
  if (v.trim() !== '' && !isNaN(Number(v))) return 'number'
  return 'string'
}

export function buildRegistry(m: ModModel, handRules: RuleRow[], externalRules: RuleRow[] = [], otherQuests: { id: string; definedBy: string }[] = [], sharedPlugins: SharedPluginDef[] = []): Map<string, FlagEntry> {
  // shared plugins: other mods' described plugins write keys too
  const pluginDefs = allPluginDefs(m.plugins, sharedPlugins)
  const reg = new Map<string, FlagEntry>()
  const entry = (key: string): FlagEntry => {
    let e = reg.get(key)
    if (!e) { e = { key, setBy: [], readBy: [], types: new Set(), generated: false, external: null }; reg.set(key, e) }
    return e
  }
  const scanRow = (r: RuleRow, use: Omit<FlagUse, 'detail'>) => {
    for (const c of parseConditions(r.conditions)) {
      if (c.kind === 'memory' && !SKIP.test(c.key)) {
        const e = entry(c.key)
        e.readBy.push({ ...use, detail: c.raw })
        if (c.value !== undefined && !c.value.startsWith('$')) e.types.add(typeOf(c.value))
      } else if (c.kind === 'command' && (c.name === 'SF_AtStep' || c.name === 'SF_QuestDone' || c.name === 'SF_QuestState')) {
        entry(`$global.${c.args[0]}_${c.name === 'SF_AtStep' ? 'step' : 'state'}`).readBy.push({ ...use, detail: c.raw })
      } else if (c.kind === 'command' && c.name === 'SF_BountyState' && c.args[0]) {
        // #59: MagicLib's own key of the bounty (its job_memKey; "$" + id unless a hand-written bounty
        // says otherwise), set by MagicLib for any mod's bounty, the mod's own or not
        const be = entry(`$global.${c.args[0]}`)
        be.readBy.push({ ...use, detail: c.raw })
        be.external ??= 'MagicLib'
      }
    }
    for (const s of parseScript(r.script)) {
      if ((s.kind === 'set' || s.kind === 'incr' || s.kind === 'unset') && !SKIP.test(s.key)) {
        const e = entry(s.key)
        e.setBy.push({ ...use, detail: s.raw })
        if (s.kind === 'set' && !s.value.startsWith('$')) e.types.add(typeOf(s.value))
        if (s.kind === 'incr') e.types.add('number')
      } else if (s.kind === 'command' && s.name === 'SF_Add' && s.args[0] && !SKIP.test(s.args[0])) {
        // #97 (SagaLib 1.5): add with limits; its amount and limits may read keys
        const e = entry(s.args[0])
        e.setBy.push({ ...use, detail: s.raw })
        e.types.add('number')
        for (const a of s.args.slice(1)) if (a.startsWith('$') && !SKIP.test(a)) entry(a).readBy.push({ ...use, detail: s.raw })
      } else if (s.kind === 'command' && (s.name === 'SF_Step' || s.name === 'SF_Start' || s.name === 'SF_End')) {
        // SF_Step also starts the quest (its state) when it isn't running yet
        if (s.name === 'SF_Step') entry(`$global.${s.args[0]}_step`).setBy.push({ ...use, detail: s.raw })
        entry(`$global.${s.args[0]}_state`).setBy.push({ ...use, detail: s.raw })
      } else if (s.kind === 'command' && s.name === 'SF_RollPool') {
        // Phase 7a: the pick, for the rules that follow, and the pool's last pick
        entry('$sagaforge_pick').setBy.push({ ...use, detail: s.raw })
        entry(`$global.sagaforge_pool_${s.args[0]}_last`).setBy.push({ ...use, detail: s.raw })
      } else if (s.kind === 'command' && s.name === 'SF_RunPlugin') {
        // #79: SagaLib keeps what the plugin returned ($global.<quest>_<node>_result), unset for no result
        const call = parsePluginCall(s.args, () => '')
        if (call) {
          const e = entry(callResultKey(call))
          e.setBy.push({ ...use, detail: `${s.raw} (set by SagaLib to what the plugin ${call.className} returns; unset for no result or a failure)` })
          // generated: an Action's plugin result nothing reads is no problem
          e.generated = true
          // #97: the keys the class writes, as described on Saga › Plugins
          for (const k of pluginDefOf(pluginDefs, call.className)?.writes ?? []) {
            if (!k.key.trim() || SKIP.test(k.key.trim())) continue
            const w = entry(k.key.trim())
            const sd = pluginDefOf(pluginDefs, call.className) as { fromName?: string } | undefined
            w.setBy.push({ ...use, detail: `written by the plugin ${call.className} (${sd?.fromName ? `described by ${sd.fromName}` : 'Saga › Plugins'})` })
            if (k.type) w.types.add(k.type)
          }
        }
      }
    }
    for (const tok of `${r.text}\n${r.options}`.match(TOKEN_RE) ?? []) {
      const k = tok.replace(/\.+$/, '')
      if (k.startsWith('$global.') && !SKIP.test(k)) entry(k).readBy.push({ ...use, detail: 'in text' })
    }
  }
  const phrases = [...m.phrases, ...m.people.flatMap((p) => p.phrases)]
  // #62: the mod's settings: SagaLib sets $global.<id> on every load (the default, or the player's value with LunaLib)
  for (const s of valueSettings(m)) {
    if (!s.id) continue
    const e = entry(settingKey(s.id))
    e.setting = s.label || s.id
    e.setBy.push({ where: `Setting "${s.label || s.id}"`, detail: `mod setting (${TYPE_LABEL[s.type].toLowerCase()}, default ${s.default || '(empty)'}): set by SagaLib on every load; the player changes it in LunaLib's menu` })
    const d = defaultOf(s)
    if (d !== undefined) e.types.add(typeof d === 'boolean' ? 'bool' : typeof d === 'number' ? 'number' : 'string')
  }
  for (const q of m.quests) for (const r of q.rewards) if (r.creditsScale?.setting) entry(settingKey(r.creditsScale.setting)).readBy.push({ where: `${q.title} (reward ${r.id})`, quest: q.id, detail: 'scales the credits' })
  for (const en of m.encounters) if (en.fleet.sizeScale?.setting) entry(settingKey(en.fleet.sizeScale.setting)).readBy.push({ where: `encounter ${en.name || en.id}`, detail: 'scales the fleet size' })
  // #77: Vaults of Knowledge reads a tech's "unlocked by a quest" flag (its otherReq)
  for (const t of m.research?.techs ?? []) if (t.quest && t.id) entry(unlockFlag(t.id)).readBy.push({ where: `Research "${t.name || t.id}"`, detail: 'read by Vaults of Knowledge: the tech can be researched once it is true (otherReq)' })
  // #70: SagaLib sets the away flag of a person with a presence rule (daily and on load)
  for (const p of m.people) if (p.presence) entry(`$global.sagaforge_away_${p.id}`).setBy.push({ where: `${p.name.first} ${p.name.last}`.trim() || p.id, detail: 'set by SagaLib: true while their market\'s owner doesn\'t get on with their faction (People › Presence)' })
  for (const q of m.quests) {
    let c
    try { c = compileQuest(q, { sagalib: true, phrases, groups: m.nodeGroups, prefix: m.project.prefix }) } catch { continue }
    for (const r of c.rows) scanRow(r, { where: q.title, quest: q.id, node: c.nodeOf[r.id] })
    for (const g of c.generatedFlags) entry(g.key).generated = true
    // prerequisites read keys too
    for (const l of prereqConditions(q)) scanRow({ id: '', trigger: '', conditions: l, script: '', text: '', options: '', notes: '', sourceId: '', file: '', line: 0 }, { where: `${q.title} (prerequisite)`, quest: q.id, node: 'start' })
    // #71: SagaLib keeps a quest's state (active when it starts, success or fail when it ends, also by
    // its time limit or a market changing owner); the start rule of an option or trigger start reads it
    if (q.kind === 'quest') entry(`$global.${q.id}_state`).setBy.push({ where: q.title, quest: q.id, detail: 'set by SagaLib: active when the quest starts, success or fail when it ends' })
    // #65: vanilla's completed key (setCompletedKey), set on success (also by a Nexerelin quest skip)
    if (q.kind === 'quest') entry(`$global.${q.id}_missionCompleted`).setBy.push({ where: q.title, quest: q.id, detail: 'set by the game (vanilla\'s completed key) when the quest ends in success' })
    // #61: SagaLib sets these when a watched market changes owner
    if (q.ownerChange) for (const [k, d] of [[`$global.${q.id}_ownerChanged`, 'the market that changed owner'], [`$global.${q.id}_newOwner`, 'its new owner (faction id)']]) entry(k).setBy.push({ where: q.title, quest: q.id, detail: `set by SagaLib: ${d}` })
    // quest variables are set by SagaLib when the quest starts
    for (const v of q.variables) {
      if (v.type !== 'target') { entry(`$global.${q.id}_${v.name}`).setBy.push({ where: q.title, quest: q.id, detail: `variable (initial ${v.initial})` }); continue }
      // Phase 7c: SagaLib's search sets the pick and its facts when the quest is offered
      entry(`$global.${q.id}_${v.name}`).setBy.push({ where: q.title, quest: q.id, detail: `random target (${v.target?.pick ?? '?'})` })
      for (const k of targetKeys(q.id, v.name).slice(1)) entry(k).setBy.push({ where: q.title, quest: q.id, detail: `random target ${v.name}: ${k.slice(`$global.${q.id}_${v.name}_`.length)}` })
    }
  }
  // #65: a quest skipped on Nexerelin's new-game screen: SagaLib marks it, Nexerelin sets the "More keys"
  for (const c of m.project.questSkip ?? []) for (const x of c.quests) {
    const q = m.quests.find((y) => y.id === x.quest)
    if (!q) continue
    entry(`$global.sagaforge_skipped_${q.id}`).setBy.push({ where: `${q.title} (quest skip)`, quest: q.id, detail: 'set by SagaLib: true when the player skipped the quest on Nexerelin\'s new-game screen (Saga › Quest skip)' })
    for (const k of x.extra ?? []) if (k.key.trim()) entry(k.key.trim()).setBy.push({ where: `${q.title} (quest skip)`, quest: q.id, detail: `set by Nexerelin when the quest is skipped: ${k.value}` })
  }
  // #27: MagicLib sets a bounty's memory key on accept and its outcome keys when it ends (FORMATS.md)
  for (const b of m.bounties ?? []) {
    for (const [suffix, when] of [['', 'false on accept, true when it ends'], ['_succeeded', 'when it succeeds'], ['_failed', 'when the flagship was salvaged'], ['_expired', 'when it expires']] as const) {
      const e = entry(`$global.${b.id}${suffix}`)
      e.setBy.push({ where: `MagicLib bounty ${b.id}`, detail: `set by MagicLib ${when}` })
      e.types.add('bool')
    }
  }
  for (const p of phrases) for (const cs of p.cases) for (const l of cs.when) scanRow({ id: '', trigger: '', conditions: l, script: '', text: '', options: '', notes: '', sourceId: '', file: '', line: 0 }, { where: `phrase ${p.token}` })
  // #67 (found building The Other Captain, 2026-11-24): a Dialog node's own phrases read keys too
  for (const q of m.quests) for (const n of q.nodes) if (n.type === 'dialog') for (const p of n.phrases) for (const cs of p.cases) for (const l of cs.when) scanRow({ id: '', trigger: '', conditions: l, script: '', text: '', options: '', notes: '', sourceId: '', file: '', line: 0 }, { where: `${q.title || q.id} › phrase ${p.token}` })
  for (const prof of m.testProfiles) for (const k of Object.keys(prof.flags)) if (!reg.has(k)) { /* profiles only use keys; not a definition */ }
  for (const r of handRules) scanRow(r, { where: `rules.csv line ${r.line} (${r.id})` })
  // Phase 8d: world events set $global.<event>_active while they run; their conditions and actions use and set keys
  for (const sc of m.events ?? []) {
    for (const e of sc.events) {
      entry(`$global.${e.id}_active`).setBy.push({ where: `world event ${e.name || e.id}`, detail: 'true while the event runs' })
      for (const l of e.conditions) scanRow({ id: '', trigger: '', conditions: l, script: '', text: '', options: '', notes: '', sourceId: '', file: '', line: 0 }, { where: `world event ${e.name || e.id}` })
    }
  }
  for (const r of eventRules(m.events ?? [], 'plan', undefined, true)) scanRow(r, { where: `world event (${r.id})` })
  // Phase 8d-3: progress events set $global.<event>_stage (and _<stage>_outcome); their factors and actions use keys
  for (const p of m.progress ?? []) {
    entry(`$global.${p.id}_stage`).setBy.push({ where: `progress event ${p.name || p.id}`, detail: 'the last stage reached' })
    for (const s of p.stages) if (s.outcomes?.length) entry(`$global.${p.id}_${s.id}_outcome`).setBy.push({ where: `progress event ${p.name || p.id}`, detail: `outcome of stage ${s.id}` })
    for (const l of [...p.startConditions, ...p.factors.flatMap((f) => f.conditions)]) scanRow({ id: '', trigger: '', conditions: l, script: '', text: '', options: '', notes: '', sourceId: '', file: '', line: 0 }, { where: `progress event ${p.name || p.id}` })
  }
  for (const r of progressRules(m.progress ?? [], 'plan', undefined, true)) scanRow(r, { where: `progress event (${r.id})` })
  // #67 U46: encounters' own outcome actions set keys; SagaLib records how each encounter ended (only listed when read)
  for (const r of encounterOutcomeRules(m.encounters, 'plan', undefined, true)) scanRow(r, { where: `encounter ${r.id.replace(/_(defeated|avoided)$/, '')}: when ${/_defeated$/.test(r.id) ? 'defeated' : 'avoided'}` })
  for (const e of m.encounters) reg.get(encounterStateKey(e.id))?.setBy.push({ where: `encounter ${e.name || e.id}`, detail: 'set by SagaLib: spawned, defeated or avoided' })
  for (const t of m.fleets?.templates ?? []) reg.get(fleetDefeatsKey(t.id))?.setBy.push({ where: `named fleet ${t.name || t.id}`, detail: 'set by SagaLib: +1 each time it is beaten' })
  // #100: menus: a page's first-read steps set keys (as world events' do); SagaLib keeps each page's and offer's
  // memory, and sets the visit's count when a menu closes (only listed when read)
  for (const md of m.menus ?? []) {
    if (md.inactive) continue
    md.pages.forEach((pg, i) => {
      const at = `menu ${md.title || md.id}, page ${i + 1}`
      if (pg.read?.length) scanRow({ id: '', trigger: '', conditions: '', script: pg.read.flatMap((op) => eventOpLines(op)).join('\n'), text: '', options: '', notes: '', sourceId: '', file: '', line: 0 }, { where: `${at} (when first read)` })
      reg.get(pageKey(md.id, pageIdOf(md, i), 'read'))?.setBy.push({ where: at, detail: 'set by SagaLib: true once the page was read (its steps ran)' })
      reg.get(pageKey(md.id, pageIdOf(md, i), 'gift'))?.setBy.push({ where: at, detail: "set by SagaLib: true once the page's gift was taken" })
    })
    for (const o of md.offers) reg.get(takenKey(md.id, o.id))?.setBy.push({ where: `menu ${md.title || md.id}`, detail: `set by SagaLib: how often "${o.name || o.id}" was taken` })
    if (md.currency?.kind === 'variable' && md.currency.id) reg.get(globalKey(md.currency.id))?.setBy.push({ where: `menu ${md.title || md.id}`, detail: 'changed by SagaLib when offers are paid or redeemed (the menu\'s currency)' })
  }
  if ((m.menus ?? []).length) reg.get(MENU_TAKEN)?.setBy.push({ where: 'menus', detail: 'set by SagaLib when a menu closes: offers taken (and page gifts) that visit, for that step only' })
  // #99: a face-down card dialog's reveal: SagaLib writes <memory>_value, _title and _result when a card is turned (only listed when read)
  for (const q of m.quests) for (const n of q.nodes) {
    if (n.type !== 'dialog' || !n.cards?.reveal) continue
    const mem = revealMemory(q, n)
    for (const [suf, what] of [['value', "the turned card's value"], ['title', 'its title'], ['result', 'win, tie or lose against the other face-down cards']] as const)
      reg.get(`${mem}_${suf}`)?.setBy.push({ where: `${q.title || q.id} › ${n.title || n.id}`, detail: `set by SagaLib when a face-down card is picked: ${what}` })
  }
  // #97: what the mod's visuals read ($global keys; a plugin usually writes them: Saga › Plugins says so)
  const findV = (id: string) => m.visuals?.find((x) => x.id === id)
  for (const v of m.visuals ?? []) {
    if (v.inactive) continue
    for (const k of keysRead(v, findV)) if (!k.arg && k.key.startsWith('$global.') && !SKIP.test(k.key)) entry(k.key).readBy.push({ where: `visual ${v.name || v.id}`, detail: k.where.join(', ') })
  }
  // SagaLib's own keys (Phase 7e: decivilised colonies, scatter; pools; days): set by the library at runtime
  for (const e of reg.values()) if (!e.setBy.length && e.key.startsWith('$global.sagaforge_')) e.external = 'SagaLib'
  // keys set by vanilla or other mods
  // #64: other Saga Forge mods' quests: SagaLib keeps their state and step ("after Mod1's quest X")
  for (const q of otherQuests) for (const k of [`$global.${q.id}_state`, `$global.${q.id}_step`]) { const e = reg.get(k); if (e && !e.setBy.length) e.external = q.definedBy }
  if (externalRules.length) {
    const ext = new Map<string, string>()
    for (const r of externalRules) for (const s of parseScript(r.script)) if (s.kind === 'set' || s.kind === 'incr') if (!ext.has(s.key)) ext.set(s.key, r.sourceId)
    for (const e of reg.values()) if (!e.setBy.length && ext.has(e.key)) e.external = ext.get(e.key)!
  }
  return reg
}

function editDistance(a: string, b: string): number {
  const d = Array.from({ length: a.length + 1 }, (_, i) => [i, ...Array(b.length).fill(0)])
  for (let j = 1; j <= b.length; j++) d[0][j] = j
  for (let i = 1; i <= a.length; i++) for (let j = 1; j <= b.length; j++) d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1))
  return d[a.length][b.length]
}
const norm = (k: string) => k.toLowerCase().replace(/_/g, '')

/** The closest key that is set, for "did you mean". */
export function suggest(key: string, reg: Map<string, FlagEntry>): string | null {
  let best: string | null = null
  let bestD = Infinity
  for (const e of reg.values()) {
    if (e.key === key || !e.setBy.length) continue
    const d = norm(e.key) === norm(key) ? 0 : editDistance(e.key.toLowerCase(), key.toLowerCase())
    if (d < bestD && d <= Math.max(2, Math.floor(key.length / 8))) { best = e.key; bestD = d }
  }
  return best
}

export function flagProblems(reg: Map<string, FlagEntry>, prefix: string): Problem[] {
  const out: Problem[] = []
  for (const e of reg.values()) {
    const ref = { page: 'saga' as const, id: 'flags', sub: e.key }
    if (e.readBy.length && !e.setBy.length && !e.external && !e.generated) {
      const s = suggest(e.key, reg)
      out.push({
        level: 'warning', area: 'Flags', ref, key: `flagunset:${e.key}`,
        // #67 U46: a flag about a fight: where to set it when a fleet is beaten
        message: `${e.key} is read (${e.readBy[0].where}) but nothing sets it.${s ? ` Did you mean ${s}?` : ''}${/fought|fight|defeat|beat|won|kill|destroy/i.test(e.key) ? ' To set it when a fleet is beaten: Encounters › Outcomes › When defeated › Set a flag.' : ''}`,
        fixes: s ? [{ label: `Use ${s}`, action: 'renameFlag', arg: { from: e.key, to: s } }] : undefined
      })
    }
    if (e.setBy.length && !e.readBy.length && !e.generated && e.key.startsWith(`$global.${prefix}`) && !/_(step|state)$/.test(e.key)) {
      out.push({ level: 'info', area: 'Flags', ref, message: `${e.key} is set (${e.setBy[0].where}) but nothing reads it.`, key: `flagunread:${e.key}` })
    }
    if (e.types.size > 1) out.push({ level: 'warning', area: 'Flags', ref, message: `${e.key} is used as ${[...e.types].join(' and ')}.`, key: `flagtypes:${e.key}` })
  }
  return out
}

/** Rename a memory key everywhere in the plans (the flags registry's one-click fix). */
export function renameFlag(m: ModModel, from: string, to: string): void {
  const swap = (s: string) => s.split(from).join(to)
  const lines = (a: string[]) => a.map((l) => (l.includes(from) ? swap(l) : l))
  for (const q of m.quests) {
    for (const r of q.requires) if ('flag' in r && r.flag === from) r.flag = to
    if (q.start.kind === 'option' || q.start.kind === 'trigger') q.start.conditions = lines(q.start.conditions)
    for (const n of q.nodes) {
      if (n.type === 'dialog') {
        n.conditions = lines(n.conditions); n.script = lines(n.script); n.text = swap(n.text)
        for (const o of n.options) { if (o.showIf) o.showIf = lines(o.showIf); if (o.disabledIf) o.disabledIf = lines(o.disabledIf) }
        for (const p of n.phrases) for (const c of p.cases) c.when = lines(c.when)
      } else if (n.type === 'branch') for (const c of n.cases) c.conditions = lines(c.conditions)
      else if (n.type === 'action') for (const op of n.ops) { if ((op.op === 'set' || op.op === 'unset') && op.key === from) op.key = to; if (op.op === 'line') op.line = swap(op.line) }
    }
  }
  for (const p of [...m.phrases, ...m.people.flatMap((x) => x.phrases)]) for (const c of p.cases) c.when = lines(c.when)
  for (const prof of m.testProfiles) if (from in prof.flags) { prof.flags[to] = prof.flags[from]; delete prof.flags[from] }
}
