import type { NodeLayout } from '../model'
/**
 * A small copy of the game's rules engine (PLAN.md §5, Play mode; docs/FORMATS.md, rules.csv):
 * FireBest picks the matching rule with the highest score, a rule adds its options (clearing the
 * old ones only when it has options), then its text, then runs its script. Used by the dialog
 * preview, the Dialog browser and Play mode. Things it can't know (other mods' Java commands,
 * battles) are answered by `assume` or hooks, never guessed silently: they are logged.
 */
import type { RuleRow } from './types'
import { levelAtLeast, repLevelOf, type RelationLookup } from '../replevels'
import {
  ruleScore, optionCondition, parseConditions, parseOptions, parseScript, textVariants, paragraphs, tokenize, TOKEN_RE,
  type Condition, type OptionLine, type ScriptLine, type Value
} from './parse'

export interface EngineRule {
  row: RuleRow
  conds: Condition[]
  script: ScriptLine[]
  options: OptionLine[]
  variants: string[]
  score: number
  /** The `$option == x` it answers, if any. */
  option: string | null
}

export interface RuleSet {
  all: EngineRule[]
  byTrigger: Map<string, EngineRule[]>
  byOption: Map<string, EngineRule[]>
  byId: Map<string, EngineRule>
}

export function compileRule(row: RuleRow): EngineRule {
  const conds = parseConditions(row.conditions)
  return { row, conds, script: parseScript(row.script), options: parseOptions(row.options), variants: textVariants(row.text), score: ruleScore(conds), option: optionCondition(conds) }
}

export function compileRules(rows: RuleRow[]): RuleSet {
  const all = rows.map(compileRule)
  const byTrigger = new Map<string, EngineRule[]>()
  const byOption = new Map<string, EngineRule[]>()
  const byId = new Map<string, EngineRule>()
  for (const r of all) {
    const t = byTrigger.get(r.row.trigger) ?? []
    t.push(r)
    byTrigger.set(r.row.trigger, t)
    if (r.option) { const o = byOption.get(r.option) ?? []; o.push(r); byOption.set(r.option, o) }
    byId.set(r.row.id, r)
  }
  return { all, byTrigger, byOption, byId }
}

// ---------------------------------------------------------------- state

export type VisualState =
  | { kind: 'none' }
  | { kind: 'person'; person: string; second?: string; third?: string }
  | { kind: 'image'; category: string; key: string }
  | { kind: 'planet'; entity: string; info?: boolean }
  | { kind: 'mapMarker'; entity: string; title?: string }
  | { kind: 'fleets'; key: string }
  | { kind: 'ship'; variant: string }
  | { kind: 'default' }
  /** #97 (SagaLib 1.5): one of the mod's visuals (SF_Visual), drawn by the mock-up from its definition. */
  | { kind: 'sfvisual'; id: string }

export interface Para {
  kind: 'text' | 'gained' | 'lost' | 'rep' | 'note' | 'display' | 'choice'
  text: string
  /** Named game color ('h', 'good', 'bad', 'gray', 'story', 'faction:<id>') or [r,g,b]. */
  color?: string | number[]
  small?: boolean
  highlights: string[]
  highlightColors?: string[]
  /** Item/commodity id for an icon, faction id for a callout, ... */
  ref?: string
  /** A display drawn as a labelled placeholder (SF_Show…, cost panels). */
  placeholder?: { label: string; height: number }
  /** #97: a visual drawn in the text (SF_Show visual, a strip), by id. */
  visual?: string
  /** Shown above, faded (text of earlier steps). */
  previous?: boolean
  ruleId?: string
  /**
   * #98: the game's paragraph it belongs to: a rule's whole text is one (its paragraphs share a
   * block), each AddText another. SetTextHighlights marks the last one; SF_ClearText keeps it.
   */
  block?: number
}

export interface ViewOption {
  id: string
  text: string
  order: number
  enabled: boolean
  tooltip?: string
  story?: { cost: number }
  shortcut?: string
  color?: string
  /** #98 (SF_OptionPicture): a picture in the tooltip (an image reference or a visual id), its width. */
  picture?: string
  pictureW?: number
  /** #99 (SF_Cards replace mode): the option left the list; its card stands in for it. */
  inCards?: boolean
}

/** #98: a slider among the options (vanilla AddSelector): its memory key and range. */
export interface ViewSelector { key: string; text: string; min: number; max: number; value: number; color?: string; /** AddSelector's order, sorted with the options' */ order?: number }

export interface DialogView {
  visual: VisualState
  savedVisual?: VisualState
  /** #99 (SagaLib 1.5): the picture before SagaLib's first visual or cards in the panel, for SF_Visual restore. */
  sfSaved?: { visual: VisualState }
  /** #97: layers swapped (SF_Layer: layer id → image, visual, hide, show) and the focus moved (SF_Focus) in each visual shown now, by visual id. */
  visualMods?: Record<string, { layers?: Record<string, string>; focus?: string }>
  paragraphs: Para[]
  options: ViewOption[]
  ended: boolean
  /** #98 (SF_Layout): the stage layout in force (missing = the game's); `static`: the comm static flickered this step. */
  layout?: NodeLayout
  /** #98 (SetPromptText): the line above the options; missing = the game's "You decide to...". */
  prompt?: string
  /** #98 (AddSelector): sliders under the options. */
  selectors?: ViewSelector[]
  /** #99 (SF_Cards): the card set shown now and where (visual, text, column, stage). */
  cards?: { set: string; where: string }
}

export interface LogEntry {
  kind: 'rule' | 'cond' | 'script' | 'warn' | 'info' | 'choice'
  text: string
  ruleId?: string
}

export interface PlayerState {
  name: string
  firstName: string
  lastName: string
  gender: 'MALE' | 'FEMALE'
  credits: number
  storyPoints: number
  xp: number
  cargo: Record<string, number>
  rep: Record<string, number>
  personRep: Record<string, number>
  commission: string | null
  ships: string[]
}

export interface PlayContext {
  /** Memory by full key as written in rules: "$global.x", "$player.x", "$faction.id", "$x" (local). */
  memory: Map<string, Value>
  /** Token values ($playerName, phrases, ...), matched case-sensitively like the game. */
  tokens: Record<string, string>
  player: PlayerState
  /** Outcomes for condition commands the engine can't evaluate (raw line → result). */
  assume: Record<string, boolean>
  day: number
  random: () => number
  /** #60: the mods that count (Play mode and Test context switches), for SF_HasMod / SF_HasAnyMod; missing = unknown (assumed). */
  mods?: Set<string>
  /** #70: faction-to-faction relation levels for SF_FactionRep (the mod's starting relations); undefined = unknown (asked). */
  relation?: RelationLookup
  /**
   * #67 U50: what an unknown condition command is assumed to be in this rule when the Test context
   * doesn't say (undefined = true). Play: false in the game's and other mods' rules, so their rare
   * checks (someone wants to talk, a priority message) don't take over a plain visit.
   */
  assumeFor?: (rule: EngineRule) => boolean | undefined
}

export interface EngineHooks {
  /** Handle a script command (e.g. SagaLib's SF_*). Return true if handled. */
  command?(e: Engine, name: string, args: string[], rule: EngineRule): boolean
  /** Evaluate a condition command; undefined = not known. */
  condition?(e: Engine, name: string, args: string[]): boolean | undefined
  /** Item / faction names for "Gained" lines. */
  itemName?(id: string): string
  factionName?(id: string): string
  /** #97: a visual of the mod: its format and frame size (undefined = not the mod's). */
  visualInfo?(id: string): { format: string; w: number; h: number } | undefined
  /** #99: a card set of the mod (SF_Cards): whether its options leave the list, and which options have a card. */
  cardSet?(id: string): { replace: boolean; options: string[] } | undefined
  /** A token filled at display time (SagaLib's phrases); undefined = not one of these. */
  token?(e: Engine, token: string): string | undefined
}

export const emptyView = (): DialogView => ({ visual: { kind: 'none' }, paragraphs: [], options: [], ended: false })

export function newPlayer(): PlayerState {
  return { name: 'Varga', firstName: 'Ana', lastName: 'Varga', gender: 'FEMALE', credits: 120000, storyPoints: 3, xp: 0, cargo: {}, rep: {}, personRep: {}, commission: null, ships: [] }
}

export function newContext(): PlayContext {
  return { memory: new Map(), tokens: {}, player: newPlayer(), assume: {}, day: 0, random: Math.random }
}

const truthy = (v: Value | undefined) => v !== undefined && v !== false && v !== 0 && v !== '' && v !== 'false'

/** Parse a literal the way memory values compare: numbers, booleans, else strings. */
export function literal(s: string): Value {
  const t = s.trim().replace(/^"|"$/g, '')
  if (t === 'true') return true
  if (t === 'false') return false
  if (t !== '' && /^-?\d+(\.\d+)?$/.test(t)) return Number(t)
  return t
}

const MAX_DEPTH = 40

export class Engine {
  view: DialogView = emptyView()
  log: LogEntry[] = []
  private depth = 0
  /** Rules whose script ran this step (for the chart's path). */
  fired: string[] = []

  constructor(public rules: RuleSet, public ctx: PlayContext, public hooks: EngineHooks = {}) {}

  get(key: string): Value | undefined { return this.ctx.memory.get(key) }
  set(key: string, v: Value | undefined): void { if (v === undefined) this.ctx.memory.delete(key); else this.ctx.memory.set(key, v) }

  /** A token or memory reference as a value ($x, $global.x, or a literal). */
  resolve(s: string): Value | undefined {
    if (s.startsWith('$')) return this.ctx.memory.has(s) ? this.ctx.memory.get(s) : this.ctx.tokens[s]
    return literal(s)
  }

  evalCondition(c: Condition, rule?: EngineRule): boolean {
    if (c.kind === 'score') return true
    let r: boolean
    if (c.kind === 'memory') {
      const v = this.get(c.key)
      if (!c.op) r = truthy(v)
      else {
        const rhs = c.value === undefined ? undefined : c.value.startsWith('$') ? this.resolve(c.value) : literal(c.value)
        r = compare(v, c.op, rhs)
      }
    } else {
      const hooked = this.hooks.condition?.(this, c.name, c.args)
      const known = hooked ?? builtinCondition(this, c.name, c.args)
      if (known === undefined) {
        const key = assumeKey(c)
        const set = this.ctx.assume[key] ?? this.ctx.assume[c.name]
        const dflt = set === undefined && rule ? this.ctx.assumeFor?.(rule) : undefined
        r = set ?? dflt ?? true
        this.log.push({ kind: 'cond', text: `Assumed ${r ? 'true' : 'false'}: ${key} (the editor can't evaluate ${c.name}${dflt === false ? `; a check in ${rule?.row.sourceId === 'starsector-core' ? "the game's" : "another mod's"} rules, so Play takes the usual case` : ''}; set it in the Test context)` })
      } else r = known
    }
    return c.negate ? !r : r
  }

  matches(rule: EngineRule): boolean {
    for (const c of rule.conds) if (!this.evalCondition(c, rule)) return false
    return true
  }

  /** Candidates for a trigger, best first (score, then file order). */
  candidates(trigger: string): EngineRule[] {
    const list = (this.rules.byTrigger.get(trigger) ?? []).filter((r) => this.matches(r))
    return list.sort((a, b) => b.score - a.score)
  }

  fireBest(trigger: string, keepOptions = false): EngineRule | null {
    const c = this.candidates(trigger)
    const best = c[0]
    if (!best) { this.log.push({ kind: 'warn', text: `FireBest ${trigger}: no rule matches` }); return null }
    const tied = c.filter((r) => r.score === best.score && r !== best)
    this.log.push({ kind: 'rule', ruleId: best.row.id, text: `Rule ${best.row.id} (FireBest ${trigger}: score ${best.score}${c.length > 1 ? `, beat ${c.length - 1} other${c.length > 2 ? 's' : ''}` : ''}${tied.length ? `; tied with ${tied.map((t) => t.row.id).join(', ')}` : ''})` })
    this.apply(best, keepOptions)
    return best
  }

  fireAll(trigger: string): EngineRule[] {
    const c = this.candidates(trigger)
    if (!c.length) return []
    this.log.push({ kind: 'rule', text: `FireAll ${trigger}: ${c.map((r) => r.row.id).join(', ')}` })
    // options of every rule first, then text + script per rule (FireAll's order)
    const opts = c.flatMap((r) => r.options.map((o) => ({ o, r })))
    if (opts.length || c.some((r) => addsOptions(r))) {
      this.clearOptions()
      for (const { o, r } of opts) this.addOption(o, r)
    }
    for (const r of c) { this.addRuleText(r); this.runScript(r) }
    return c
  }

  /** The player picks an option: $option is set, then FireBest DialogOptionSelected. */
  select(optionId: string): EngineRule | null {
    const o = this.view.options.find((x) => x.id === optionId)
    this.log.push({ kind: 'choice', text: `Chose "${o?.text ?? optionId}" (${optionId})` })
    for (const p of this.view.paragraphs) p.previous = true
    if (o) this.view.paragraphs.push({ kind: 'choice', text: o.text, color: 'option', highlights: [] })
    if (o?.story) { this.ctx.player.storyPoints -= o.story.cost; this.view.paragraphs.push({ kind: 'note', text: `Used ${o.story.cost} story point${o.story.cost === 1 ? '' : 's'}`, color: 'story', highlights: [] }) }
    this.set('$option', optionId)
    this.fired = []
    return this.fireBest('DialogOptionSelected')
  }

  apply(rule: EngineRule, keepOptions = false): void {
    if (++this.depth > MAX_DEPTH) { this.log.push({ kind: 'warn', text: `Stopped: more than ${MAX_DEPTH} rules fired in a row (a loop?)` }); this.depth--; return }
    try {
      const adders = rule.options
      const addsByScript = addsOptions(rule)
      if (adders.length || addsByScript) {
        if (!keepOptions) this.clearOptions()
        for (const o of adders) this.addOption(o, rule)
      }
      this.addRuleText(rule)
      this.runScript(rule)
    } finally { this.depth-- }
  }

  /** The option list and its sliders (#98: a slider is part of the option panel). */
  clearOptions(): void { this.view.options = []; delete this.view.selectors; delete this.view.cards }

  private addOption(o: OptionLine, rule: EngineRule): void {
    this.view.options = this.view.options.filter((x) => x.id !== o.id)
    this.view.options.push({ id: o.id, text: this.subst(o.text, rule), order: o.order ?? 0, enabled: true })
    this.view.options.sort((a, b) => a.order - b.order)
  }

  private addRuleText(rule: EngineRule): void {
    if (!rule.variants.length || !rule.variants.some(Boolean)) return
    const pick = rule.variants.length > 1 ? rule.variants[Math.floor(this.ctx.random() * rule.variants.length)] : rule.variants[0]
    if (!pick) return
    const block = this.newBlock()
    for (const p of paragraphs(this.subst(pick, rule))) this.view.paragraphs.push({ kind: 'text', text: p, highlights: [], ruleId: rule.row.id, block })
  }

  /** Fill tokens: the token table (vanilla's and phrases) first, then memory. Unknown ones stay as [$token]. */
  subst(text: string, _rule?: EngineRule): string {
    return text.replace(TOKEN_RE, (tok) => {
      // "$global.foo." at the end of a sentence: try without trailing dots
      const trimmed = tok.replace(/\.+$/, '')
      const tail = tok.slice(trimmed.length)
      const dyn = this.hooks.token?.(this, trimmed)
      if (dyn !== undefined) return this.subst(dyn) + tail
      if (tok in this.ctx.tokens) return this.ctx.tokens[tok]
      if (trimmed in this.ctx.tokens) return this.ctx.tokens[trimmed] + tail
      if (this.ctx.memory.has(trimmed)) return String(this.ctx.memory.get(trimmed)) + tail
      return `[${trimmed}]${tail}`
    })
  }

  runScript(rule: EngineRule): void {
    this.fired.push(rule.row.id)
    for (const s of rule.script) {
      if (this.view.ended) break
      if (s.kind === 'set') {
        const v = s.value.startsWith('$') ? this.resolve(s.value) : literal(s.value)
        this.set(s.key, v)
        this.log.push({ kind: 'script', ruleId: rule.row.id, text: `${s.key} = ${String(v)}${s.expire !== undefined ? ` (expires ${s.expire === 0 ? 'when the dialog closes' : `in ${s.expire} days`})` : ''}` })
      } else if (s.kind === 'incr') {
        const v = Number(this.get(s.key) ?? 0) + s.by
        this.set(s.key, v)
        this.log.push({ kind: 'script', ruleId: rule.row.id, text: `${s.key} = ${v}` })
      } else if (s.kind === 'unset') {
        this.set(s.key, undefined)
      } else {
        if (this.hooks.command?.(this, s.name, s.args, rule)) continue
        if (!builtinCommand(this, s.name, s.args, rule)) this.log.push({ kind: 'info', ruleId: rule.row.id, text: `Not simulated: ${s.raw}` })
      }
    }
  }

  para(p: Omit<Para, 'highlights'> & { highlights?: string[] }): void {
    this.view.paragraphs.push({ highlights: [], block: p.block ?? this.newBlock(), ...p })
  }

  private blocks = 0
  /** #98: a new game paragraph (a rule's text, an AddText, a "Gained" line). */
  newBlock(): number { return ++this.blocks }

  itemName(id: string): string { return this.hooks.itemName?.(id) ?? id }
  factionName(id: string): string { return this.hooks.factionName?.(id) ?? id }
}

/** Key of an unknown condition command in PlayContext.assume: the line without a leading "!". */
export const assumeKey = (c: { name: string; args: string[] }) => [c.name, ...c.args].join(" ")

export function compare(a: Value | undefined, op: string, b: Value | undefined): boolean {
  const na = typeof a === 'number' ? a : typeof a === 'string' && a !== '' && !isNaN(Number(a)) ? Number(a) : NaN
  const nb = typeof b === 'number' ? b : typeof b === 'string' && b !== '' && !isNaN(Number(b)) ? Number(b) : NaN
  const numeric = !isNaN(na) && !isNaN(nb)
  // #67 U50: "$key != null" / "== null" test whether the key is set (vanilla: $global.ttli_unpaidEventRef != null)
  if (b === 'null' && (op === '==' || op === '!=')) return (a === undefined || a === 'null') === (op === '==')
  // two unset keys aren't equal (vanilla: $global.customsInspectionFactionId == $faction.id, no inspection running)
  if (a === undefined && b === undefined && (op === '==' || op === '!=')) return op === '!='
  switch (op) {
    case '==': return numeric ? na === nb : String(a ?? '') === String(b ?? '') || (a === undefined && (b === false || b === 'false'))
    case '!=': return numeric ? na !== nb : !(String(a ?? '') === String(b ?? '') || (a === undefined && (b === false || b === 'false')))
    case '>': return numeric && na > nb
    case '>=': return numeric && na >= nb
    case '<': return numeric && na < nb
    case '<=': return numeric && na <= nb
  }
  return false
}

const REP_ACTIONS: Record<string, number> = { COOPERATIVE: 0.75, FRIENDLY: 0.5, WELCOMING: 0.25, FAVORABLE: 0.1, NEUTRAL: 0, SUSPICIOUS: -0.1, INHOSPITABLE: -0.25, HOSTILE: -0.5, VENGEFUL: -0.75 }

/** Condition commands the engine evaluates itself. undefined = unknown. */
export function builtinCondition(e: Engine, name: string, args: string[]): boolean | undefined {
  // #60 (SagaLib 1.3): the Test context's mod switches
  if ((name === 'SF_HasMod' || name === 'SF_HasAnyMod') && e.ctx.mods) return args.length > 0 && (name === 'SF_HasMod' ? args.every((id) => e.ctx.mods!.has(id)) : args.some((id) => e.ctx.mods!.has(id)))
  // #70 (SagaLib 1.3): faction A at least a level with B; a relation the editor doesn't know stays unknown (asked)
  if (name === 'SF_FactionRep' && args.length >= 3 && repLevelOf(args[2])) {
    const r = (s: string) => (s.startsWith('$') ? String(e.get(s) ?? '') : s)
    const a = r(args[0]), b = r(args[1])
    const is = a && a === b ? 'COOPERATIVE' : a && b ? e.ctx.relation?.(a, b) : undefined
    return is === undefined ? undefined : levelAtLeast(is, args[2]) ?? false
  }
  const p = e.ctx.player
  const rep = (f: string) => (f === 'player' ? 1 : p.rep[f] ?? 0)
  switch (name) {
    // RepGTE / RepLTE are subclasses of RepIsAtWorst / RepIsAtBest and take a RepLevel too. The
    // one-argument form (0.98.5a: active person, else the entity's faction) and a person id as the
    // first argument aren't simulated: they stay unknown, so Play mode asks.
    case 'RepIsAtWorst': case 'RepGTE': return args.length >= 2 && args[1] in REP_ACTIONS ? rep(args[0]) >= REP_ACTIONS[args[1]] : undefined
    case 'RepIsAtBest': case 'RepLTE': return args.length >= 2 && args[1] in REP_ACTIONS ? rep(args[0]) <= REP_ACTIONS[args[1]] : undefined
    case 'PlayerHasCargo': case 'HasCommodity': return (p.cargo[args[0]] ?? 0) >= Number(args[1] ?? 1)
    case 'PlayerCredits': case 'HasCredits': return p.credits >= Number(args[0] ?? 0)
    case 'StoryPoints': return p.storyPoints >= Number(args[0] ?? 1)
  }
  return undefined
}

const fmt = (n: number) => Math.round(n).toLocaleString('en-US')

/** Script commands the engine simulates; false = not simulated (logged). */
export function builtinCommand(e: Engine, name: string, args: string[], rule: EngineRule): boolean {
  const v = e.view
  const p = e.ctx.player
  const num = (s: string | undefined) => { const r = e.resolve(s ?? '0'); return Number(r ?? 0) }
  switch (name) {
    case 'FireBest': e.fireBest(String(e.resolve(args[0]) ?? args[0]), args[1] === 'true'); return true
    case 'FireAll': e.fireAll(String(e.resolve(args[0]) ?? args[0])); return true
    case 'EndConversation': case 'DismissDialog': v.ended = true; e.clearOptions(); e.log.push({ kind: 'info', text: 'The dialog closes.' }); return true
    case 'AddText': case 'AddTextSmall': {
      // vanilla AddText picks one of its OR variants; one AddText is one paragraph of the game's
      const vs = e.subst(args[0] ?? '', rule).split(/\nOR\n/)
      const text = vs.length > 1 ? vs[Math.floor(e.ctx.random() * vs.length)].trim() : vs[0]
      const block = e.newBlock()
      for (const par of paragraphs(text)) e.para({ kind: 'text', text: par, color: args[1], small: name === 'AddTextSmall', ruleId: rule.row.id, block })
      return true
    }
    // vanilla's highlightInLastPara: the last paragraph the game added (a rule's whole text is one)
    case 'SetTextHighlights': { const hl = args.map((a) => e.subst(a, rule)); for (const p of lastBlock(v)) p.highlights = hl; return true }
    case 'SetTextHighlightColors': { for (const p of lastBlock(v)) p.highlightColors = args; return true }
    case 'AddCredits': { const n = num(args[0]); p.credits += n; e.para({ kind: 'gained', text: `Gained ${fmt(n)}¢`, color: 'good', highlights: [], ref: 'credits' }); return true }
    case 'SubCredits': { const n = num(args[0]); p.credits -= n; e.para({ kind: 'lost', text: `Lost ${fmt(n)}¢`, color: 'bad', highlights: [], ref: 'credits' }); return true }
    case 'AddRemoveCommodity': {
      const id = args[0]; const n = num(args[1])
      p.cargo[id] = (p.cargo[id] ?? 0) + n
      if (args[2] !== 'false') e.para({ kind: n >= 0 ? 'gained' : 'lost', text: `${n >= 0 ? 'Gained' : 'Lost'} ${fmt(Math.abs(n))}× ${e.itemName(id)}`, color: n >= 0 ? 'good' : 'bad', highlights: [], ref: id })
      return true
    }
    case 'AddRemoveAnyItem': {
      const id = args[1]; const n = num(args[2])
      p.cargo[id] = (p.cargo[id] ?? 0) + n
      e.para({ kind: n >= 0 ? 'gained' : 'lost', text: `${n >= 0 ? 'Gained' : 'Lost'} ${fmt(Math.abs(n))}× ${e.itemName(id)}`, color: n >= 0 ? 'good' : 'bad', highlights: [], ref: id })
      return true
    }
    case 'SF_AddShip': case 'AddShip': p.ships.push(args[0]); e.para({ kind: 'gained', text: `Gained ${args[0]}`, color: 'good', highlights: [], ref: args[0] }); return true
    case 'SF_RemoveShip': case 'RemoveShip': p.ships = p.ships.filter((s) => s !== args[0]); e.para({ kind: 'lost', text: `Lost ${args[0]}`, highlights: [args[0]] }); return true
    case 'AddStoryPoints': { const n = num(args[0]); p.storyPoints += n; e.para({ kind: 'gained', text: `Gained ${n} story point${n === 1 ? '' : 's'}`, color: 'story', highlights: [String(n)] }); return true }
    case 'AddXP': { const n = num(args[0]); p.xp += n; e.para({ kind: 'gained', text: `Gained ${fmt(n)} experience`, color: 'good', highlights: [] }); return true }
    case 'AdjustRep': case 'AdjustRepActivePerson': case 'AdjustRepPerson': {
      const isPerson = name !== 'AdjustRep'
      const target = name === 'AdjustRepActivePerson' ? String(e.get('$id') ?? 'person') : args[0]
      const amtArg = name === 'AdjustRepActivePerson' ? args[0] : args[1]
      // a number is in points (x 0.01); "<limit level> <points>" also works; else a RepActions value
      const ptsArg = name !== 'AdjustRepActivePerson' && args[2] !== undefined && /^-?[\d.]+$/.test(args[2]) ? args[2] : amtArg
      const amount = ptsArg && /^-?[\d.]+$/.test(ptsArg) ? Number(ptsArg) * 0.01 : (REP_DELTA[amtArg ?? ''] ?? 0)
      const map = isPerson ? p.personRep : p.rep
      map[target] = Math.max(-1, Math.min(1, (map[target] ?? 0) + amount))
      const pts = Math.round(Math.abs(amount) * 100)
      e.para({ kind: 'rep', text: `Relationship with ${isPerson ? target : e.factionName(target)} ${amount >= 0 ? 'improved' : 'reduced'} by ${pts}`, color: amount >= 0 ? 'good' : 'bad', highlights: [String(pts)], ref: target })
      return true
    }
    case 'SetEnabled': { const o = v.options.find((x) => x.id === args[0]); if (o) o.enabled = args[1] !== 'false'; return true }
    case 'SetTooltip': { const o = v.options.find((x) => x.id === args[0]); if (o) o.tooltip = e.subst(args.slice(1).join(' '), rule); return true }
    case 'SetStoryOption': { const o = v.options.find((x) => x.id === args[0]); if (o) { o.story = { cost: args.length === 3 ? 1 : Number(args[1] ?? 1) || 1 }; o.color = 'story' } return true }
    case 'SetShortcut': { const o = v.options.find((x) => x.id === args[0]); if (o) o.shortcut = args[1]; return true }
    case 'SetOptionText': { const o = v.options.find((x) => x.id === args[0]); if (o) o.text = e.subst(args.slice(1).join(' '), rule); return true }
    case 'SetOptionColor': { const o = v.options.find((x) => x.id === args[0]); if (o) o.color = args[1]; return true }
    case 'ClearOptions': e.clearOptions(); return true
    // #98 (SagaLib 1.5): the stage layout, clearing the text, the prompt, sliders, tooltip pictures
    case 'SF_Layout': {
      const [w, ...rest] = args
      const l: NodeLayout = { ...(v.layout ?? { preset: 'default' }) }
      delete l.static
      if (w === 'default') { delete v.layout; return true }
      if (w === 'wide' || w === 'focus' || w === 'tall' || w === 'cinema') { v.layout = { preset: w, ...(l.font ? { font: l.font } : {}) }; return true }
      if (w === 'text') { v.layout = { ...l, preset: 'custom', text: { w: rest[0], h: rest[1], x: rest[2], y: rest[3] } }; return true }
      if (w === 'novisual' || w === 'visual') { v.layout = { ...l, preset: l.preset === 'default' || l.preset === 'keep' ? 'custom' : l.preset, picture: w === 'novisual' ? 'hide' : 'show' }; return true }
      if (w === 'font' && rest[0]) { v.layout = { ...l, font: rest[0] as NodeLayout['font'] }; return true }
      if (w === 'static') { v.layout = { ...l, static: true }; e.log.push({ kind: 'info', text: 'SF_Layout static: the comm-link static flickers (the mock-up shows a flicker mark)' }); return true }
      e.log.push({ kind: 'info', text: `SF_Layout ${args.join(' ')} (not drawn in the mock-up)` })
      return true
    }
    case 'ClearText': v.paragraphs = []; return true
    case 'SF_ClearText': {
      // keeps the last paragraph the game added (the rule's own text), in plain colours; all = vanilla's
      const keep = args[0] === 'all' ? [] : lastBlock(v)
      v.paragraphs = keep.map((p) => ({ ...p, highlights: [], highlightColors: undefined, color: undefined, previous: false }))
      return true
    }
    case 'SetPromptText': { const t = args[0] ?? ''; if (t === 'You decide to...') delete v.prompt; else v.prompt = t; return true }
    case 'AddSelector': {
      const [ord, key, text, color, min, max] = args
      if (!key) return true
      const lo = Math.round(Number(min) || 0), hi = Math.round(Number(max) || 0)
      if (e.get(key) === undefined) e.set(key, lo)
      ;(v.selectors ??= []).push({ key, text: e.subst(text ?? '', rule), min: lo, max: hi, value: Number(e.get(key) ?? lo), color, order: Math.trunc(Number(ord) || 0) })
      return true
    }
    // #99 (SagaLib 1.5): the options as cards; in replace mode their options leave the list
    case 'SF_Cards': {
      const id = args[0] ?? ''
      const set = e.hooks.cardSet?.(id)
      v.cards = { set: id, where: args[1] ?? 'visual' }
      if (v.cards.where !== 'text' && !v.sfSaved) v.sfSaved = { visual: v.visual }
      if (!set) e.log.push({ kind: 'warn', text: `SF_Cards ${id}: not one of the mod's card sets` })
      else if (set.replace) for (const o of v.options) if (set.options.includes(o.id)) o.inCards = true
      return true
    }
    case 'SF_OptionPicture': { const o = v.options.find((x) => x.id === args[0]); if (o && args[1]) { o.picture = args[1]; o.pictureW = args[2] ? Number(args[2]) : undefined } return true }
    case 'AddOption': v.options.push({ id: args[0], text: e.subst(args.slice(1).join(' '), rule), order: 0, enabled: true }); return true
    case 'ShowPersonVisual': v.visual = { kind: 'person', person: args[1] ?? String(e.get('$id') ?? '$person') }; return true
    case 'ShowSecondPerson': if (v.visual.kind === 'person') v.visual.second = args[0]; return true
    case 'ShowThirdPerson': if (v.visual.kind === 'person') v.visual.third = args[0]; return true
    case 'ShowDefaultVisual': v.visual = { kind: 'default' }; return true
    case 'ShowImageVisual': v.visual = args.length > 1 ? { kind: 'image', category: args[0], key: args[1] } : { kind: 'image', category: 'illustrations', key: args[0] }; return true
    case 'ShowLargePlanet': v.visual = { kind: 'planet', entity: args[0] }; return true
    case 'SF_ShowPlanetInfo': v.visual = { kind: 'planet', entity: args[0], info: true }; return true
    case 'ShowMapMarker': v.visual = { kind: 'mapMarker', entity: args[0], title: args[1] }; return true
    case 'SF_ShowFleets': v.visual = { kind: 'fleets', key: args[0] }; return true
    case 'SF_ShowShip': v.visual = { kind: 'ship', variant: args[0] }; return true
    case 'HideVisual': v.visual = { kind: 'none' }; return true
    case 'SaveCurrentVisual': v.savedVisual = v.visual; return true
    case 'RestoreSavedVisual': if (v.savedVisual) v.visual = v.savedVisual; return true
    case 'ShowResCost': e.para({ kind: 'display', text: 'Cost', placeholder: { label: 'Resource cost panel (ShowResCost)', height: 64 } }); return true
    case 'ShowRemainingCapacity': e.para({ kind: 'display', text: 'Remaining capacity', placeholder: { label: 'Remaining cargo / fuel / crew capacity', height: 40 } }); return true
    // #97 (SagaLib 1.5): visuals, in the picture panel or in the text, and changes to the one shown
    case 'SF_Visual': {
      const id = args[0] ?? ''
      // #99 (SagaLib 1.5): the picture the dialog had before SagaLib's first visual or cards in the panel
      // Test 101: the place's picture saved before the conversation shows its own (once, until restore)
      if (id === 'save' && args.length === 1) { if (!v.sfSaved) v.sfSaved = { visual: v.visual }; return true }
      if (id === 'restore' && args.length === 1) { if (v.sfSaved) { v.visual = v.sfSaved.visual; delete v.sfSaved } return true }
      const info = e.hooks.visualInfo?.(id)
      const where = args.slice(1).find((a) => a === 'text' || a === 'visual')
      const place = where ?? (info?.format === 'strip' ? 'text' : 'visual')
      // #98 (SagaLib 1.5): a visual on screen already in the picture panel is kept (its swaps and focus too), unless restart
      if (place === 'visual' && v.visual.kind === 'sfvisual' && v.visual.id === id && !args.includes('restart')) { e.log.push({ kind: 'info', text: `SF_Visual ${id}: on screen already, kept` }); return true }
      if (v.visualMods) delete v.visualMods[id]
      if (place === 'text') e.para({ kind: 'display', text: id, visual: id, placeholder: { label: `visual ${id}`, height: inlineHeight(info) } })
      else { if (!v.sfSaved) v.sfSaved = { visual: v.visual }; v.visual = { kind: 'sfvisual', id } }
      if (!info) e.log.push({ kind: 'warn', text: `SF_Visual ${id}: not one of the mod's visuals (Visuals page)` })
      return true
    }
    case 'SF_Layer': { const [vid, layer, to] = args; if (vid && layer && to) { const mods = ((v.visualMods ??= {})[vid] ??= {}); if (to === 'reset') { if (mods.layers) delete mods.layers[layer] } else (mods.layers ??= {})[layer] = to } return true }
    case 'SF_Focus': { const [vid, target] = args; if (vid && target) ((v.visualMods ??= {})[vid] ??= {}).focus = target; return true }
    case 'SF_Show':
      if (args[0] === 'visual') { const id = args[1] ?? ''; const info = e.hooks.visualInfo?.(id); if (v.visualMods) delete v.visualMods[id]; e.para({ kind: 'display', text: id, visual: id, placeholder: { label: `visual ${id}`, height: inlineHeight(info) } }); return true }
      e.para({ kind: 'display', text: args.join(' '), placeholder: { label: `SF_Show ${args[0] ?? ''}`, height: args[0] === 'heading' ? 22 : args[0] === 'faction' ? 52 : 70 }, ref: args[1] }); return true
    case 'PlaySound': case 'PlayCustomMusic': case 'PauseMusic': case 'ResumeNormalMusic':
      e.log.push({ kind: 'info', text: `${name} ${args.join(' ')}` }); return true
  }
  return false
}

/** #98: the paragraphs of the last game paragraph (a rule's text, an AddText…): vanilla's "last para". */
function lastBlock(v: DialogView): Para[] {
  const last = v.paragraphs[v.paragraphs.length - 1]
  if (!last) return []
  return last.block === undefined ? [last] : v.paragraphs.filter((p) => p.block === last.block)
}

/** A rule adds options by its script too (AddOption; #98 AddSelector, which the game runs in the options pass). */
const addsOptions = (r: EngineRule) => r.script.some((s) => s.kind === 'command' && (s.name === 'AddOption' || s.name === 'AddSelector'))

/** #97: a visual's height in the text column (500 wide; a wider one is scaled down with its shape kept). */
function inlineHeight(info: { w: number; h: number } | undefined): number {
  if (!info) return 70
  return Math.round(info.w > 500 ? info.h * (500 / info.w) : info.h)
}

/** RepActions values used by AdjustRep (approximate rep change). */
const REP_DELTA: Record<string, number> = {
  COMBAT_HELP_MINOR: 0.01, COMBAT_HELP_MAJOR: 0.03, COMBAT_HELP_CRITICAL: 0.07, MISSION_SUCCESS: 0.05, MISSION_FAILURE: -0.05,
  COMBAT_AGGRESSIVE: -0.1, COMBAT_AGGRESSIVE_TOFF: -0.05, COMBAT_WITH_ENEMY: 0.01, COMBAT_NO_DAMAGE_ESCAPE: -0.01
}

/** Option ids a rule adds (options column + AddOption lines). */
export function ruleOptionIds(r: EngineRule): string[] {
  return [...r.options.map((o) => o.id), ...r.script.filter((s) => s.kind === 'command' && s.name === 'AddOption').map((s) => (s as { args: string[] }).args[0])]
}

/** Triggers a rule fires (FireBest/FireAll lines). */
export function ruleFires(r: EngineRule): { cmd: string; trigger: string }[] {
  return r.script.filter((s) => s.kind === 'command' && (s.name === 'FireBest' || s.name === 'FireAll'))
    .map((s) => ({ cmd: (s as { name: string }).name, trigger: (s as { args: string[] }).args[0] ?? '' }))
}

export { tokenize }
