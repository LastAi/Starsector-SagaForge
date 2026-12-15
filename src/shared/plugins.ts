/**
 * #79 (SagaLib 1.4): the mod's own plugin classes (docs/FORMATS.md "Plugins"; SagaLib FORMAT.md
 * "Plugins"). A quest's Plugin node, an Action's "Run a plugin", a world event or a progress stage
 * runs a class from a jar the mod's mod_info.json lists, through SagaLib's
 * `SF_RunPlugin <className> [quest=<q> node=<n>] [key=value ...]`. What it returns is stored in
 * $global.<quest>_<node>_result and the exported rules branch on it. Reading the line and the result
 * here is the same as SagaLib's core/Plugins.java (golden case plugins.json).
 */
import type { ActionOp, PluginArg, QuestPlan } from './model'
import type { JarInfo } from './project'

/** Where the result goes when a line names no quest and node (a world event, a hand-written line). */
export const PLUGIN_LOCAL_RESULT = '$sagaforge_plugin_result'
/** SagaLib's own keys in the line (where the call comes from); never passed to the plugin. */
export const PLUGIN_RESERVED = ['quest', 'node'] as const
/** The SagaLib interface a plugin class implements. */
export const SAGA_PLUGIN_INTERFACE = 'lastai.sagalib.api.SagaPlugin'
/** A Java class's full name (a nested class with $). */
export const CLASS_NAME_RE = /^[A-Za-z_$][\w$]*(\.[A-Za-z_$][\w$]*)*$/
/** An argument key the line can carry bare (letters, digits, _ and .). */
export const PLUGIN_KEY_RE = /^[A-Za-z0-9_.]+$/
/** A declared result id: it is a rule condition's value and the node's output handle. */
export const PLUGIN_RESULT_RE = /^[A-Za-z0-9_]+$/

export const pluginResultKey = (quest: string, node: string): string => `$global.${quest}_${node}_result`
/** The trigger a Plugin node with declared results fires after the plugin ran; its rules test the result. */
export const pluginResultTrigger = (quest: string, node: string): string => `${quest}_${node}_result`

/**
 * One argument as a token: always the whole "key=value" in double quotes. The game's tokenizer makes
 * an unquoted "=" an operator, and its rule parser refuses an operator in a command line while
 * loading the rules (RuleException "Operators (except for '!') not allowed in command invocations";
 * javap 0.98a-RC8, FORMATS.md "Plugins"). A quote inside becomes ' (rules.csv can't escape one).
 */
export function pluginToken(key: string, value: string): string {
  return `"${`${key}=${value}`.replace(/"/g, "'")}"`
}

/** The SF_RunPlugin line: the class, where it comes from (a quest's node), then the arguments (empty keys skipped). */
export function pluginLine(className: string, args: PluginArg[], where?: { quest: string; node: string }): string {
  const parts = ['SF_RunPlugin', className.trim()]
  if (where) parts.push(pluginToken('quest', where.quest), pluginToken('node', where.node))
  for (const a of args) if (a.key.trim()) parts.push(pluginToken(a.key.trim(), a.value))
  return parts.join(' ')
}

/**
 * #79: a hand-written SF_RunPlugin line with an "=" outside double quotes: the game refuses the whole
 * rules file while loading (see pluginToken). null when the line is fine or isn't SF_RunPlugin.
 */
export function unquotedOperator(line: string): string | null {
  const l = line.trim()
  if (!/^SF_RunPlugin\b/.test(l)) return null
  let quoted = false
  for (let i = 0; i < l.length; i++) {
    const c = l[i]
    if (c === '"') quoted = !quoted
    else if (!quoted && /[=<>!]/.test(c)) return l.slice(Math.max(0, l.lastIndexOf(' ', i) + 1), l.indexOf(' ', i) < 0 ? undefined : l.indexOf(' ', i))
  }
  return null
}

/** One SF_RunPlugin line, read (as SagaLib's Plugins.Call). */
export interface PluginCall { className: string; quest: string | null; node: string | null; args: Record<string, string> }

/** A memory value as text (SagaLib's Values.str: 3, not 3.0; missing = ""). */
const str = (v: unknown): string => (v === undefined || v === null ? '' : String(v))

/**
 * The line's arguments (class name first; quotes already removed): key=value split at the first
 * "=", a bare word is "true", a value starting with "$" is read from memory (missing = ""); quest
 * and node are SagaLib's. null without a class name. As SagaLib's Plugins.parse.
 */
export function parsePluginCall(tokens: string[], get: (key: string) => unknown): PluginCall | null {
  const cls = tokens[0]?.trim()
  if (!cls) return null
  let quest: string | null = null
  let node: string | null = null
  const args: Record<string, string> = {}
  for (const t of tokens.slice(1)) {
    if (!t) continue
    const eq = t.indexOf('=')
    const key = (eq < 0 ? t : t.slice(0, eq)).trim()
    let value = eq < 0 ? 'true' : t.slice(eq + 1)
    if (!key) continue
    if (value.startsWith('$')) value = str(get(value.trim()))
    if (key === 'quest') quest = value.trim() || null
    else if (key === 'node') node = value.trim() || null
    else args[key] = value
  }
  return { className: cls, quest, node, args }
}

/** Where a call's result goes: $global.<quest>_<node>_result with both, else the local key. */
export const callResultKey = (c: PluginCall): string => (c.quest && c.node ? pluginResultKey(c.quest, c.node) : PLUGIN_LOCAL_RESULT)

/** What a plugin returned, as stored: trimmed; null or blank = no result. */
export function normalizePluginResult(r: unknown): string | null {
  if (r === null || r === undefined) return null
  const s = String(r).trim()
  return s || null
}

/** The class's short name for notes ("ShrinkMarkets" of data.scripts.hel.ShrinkMarkets). */
export const shortClass = (cls: string): string => cls.trim().split('.').pop() || cls.trim() || '?'

/** "key=value, …" for notes. */
export const argsText = (args: PluginArg[]): string => args.filter((a) => a.key.trim()).map((a) => `${a.key.trim()}=${a.value}`).join(', ')

/** Every plugin call of the mod: Plugin nodes, Action ops (quests), world events and progress stages. */
export interface PluginUse {
  className: string
  args: PluginArg[]
  where: string
  ref: { page: 'quests' | 'saga' | 'encounters'; id: string; sub?: string }
  quest?: QuestPlan
  node?: string
  key: string
}

interface PluginModel {
  quests: QuestPlan[]
  events?: { id: string; name?: string; events: { id: string; name?: string; start: ActionOp[]; end: ActionOp[] }[] }[]
  progress?: { id: string; name?: string; stages: { id: string; actions: ActionOp[]; outcomes?: { id: string; actions: ActionOp[] }[] }[] }[]
  encounters?: { id: string; name?: string; onDefeated?: ActionOp[]; onAvoided?: ActionOp[] }[]
}

export function pluginUses(m: PluginModel, activeOnly = true): PluginUse[] {
  const out: PluginUse[] = []
  for (const q of m.quests) {
    if (activeOnly && q.inactive) continue
    for (const n of q.nodes) {
      const where = `${q.title || q.id} › ${(n as { title?: string }).title || n.id}`
      if (n.type === 'plugin') out.push({ className: n.className, args: n.args, where, ref: { page: 'quests', id: q.id, sub: n.id }, quest: q, node: n.id, key: `${q.id}:${n.id}` })
      if (n.type === 'action') n.ops.forEach((o, i) => { if (o.op === 'plugin') out.push({ className: o.className, args: o.args, where: `${where} (Run a plugin)`, ref: { page: 'quests', id: q.id, sub: n.id }, quest: q, node: n.id, key: `${q.id}:${n.id}:${i}` }) })
    }
  }
  for (const s of m.events ?? []) for (const e of s.events) for (const part of ['start', 'end'] as const) e[part].forEach((o, i) => {
    if (o.op === 'plugin') out.push({ className: o.className, args: o.args, where: `world event ${e.name || e.id} (${part})`, ref: { page: 'saga', id: 'events', sub: s.id }, key: `ev:${e.id}:${part}:${i}` })
  })
  for (const p of m.progress ?? []) for (const st of p.stages) {
    const lists: [string, ActionOp[]][] = st.outcomes?.length ? st.outcomes.map((o) => [`${st.id}/${o.id}`, o.actions]) : [[st.id, st.actions]]
    for (const [at, ops] of lists) ops.forEach((o, i) => {
      if (o.op === 'plugin') out.push({ className: o.className, args: o.args, where: `progress event ${p.name || p.id}, stage ${at}`, ref: { page: 'saga', id: 'progress', sub: p.id }, key: `pr:${p.id}:${at}:${i}` })
    })
  }
  // #67 U46: an encounter's own outcome actions
  for (const e of m.encounters ?? []) for (const [part, ops] of [['defeated', e.onDefeated ?? []], ['avoided', e.onAvoided ?? []]] as const) ops.forEach((o, i) => {
    if (o.op === 'plugin') out.push({ className: o.className, args: o.args, where: `encounter ${e.name || e.id} (when ${part})`, ref: { page: 'encounters', id: e.id }, key: `enc:${e.id}:${part}:${i}` })
  })
  return out
}

/** The mod runs plugins: a Plugin node, a "Run a plugin" op, or an SF_RunPlugin line it wrote itself (SagaLib 1.4). */
export function usesPlugins(m: PluginModel): boolean {
  if (pluginUses(m).length) return true
  return m.quests.some((q) => !q.inactive && /SF_RunPlugin/.test(JSON.stringify(q.nodes))) ||
    /SF_RunPlugin/.test(JSON.stringify([m.events ?? [], m.progress ?? [], (m.encounters ?? []).map((e) => [e.onDefeated, e.onAvoided])]))
}

/**
 * Class choices for the picker: the mod's plugin classes first (with their jar), then other mods'
 * described plugins (shared plugins; the mods in Saga › Mods first), then the jars' other classes.
 */
export function pluginClassChoices(jars: JarInfo[] | undefined, shared: SharedPluginDef[] = [], listed: (mod: string) => boolean = () => true): { id: string; name: string }[] {
  const all = (jars ?? []).flatMap((j) => j.classes.map((c) => ({ ...c, jar: j.path })))
  const own = new Set(all.map((c) => c.name))
  const others = shared.filter((d) => !own.has(d.className))
  return [
    ...all.filter((c) => c.plugin).map((c) => ({ id: c.name, name: `plugin · ${c.jar}` })),
    ...others.filter((d) => listed(d.from)).map((d) => ({ id: d.className, name: `${d.name ? `${d.name} · ` : ''}from ${d.fromName}` })),
    ...others.filter((d) => !listed(d.from)).map((d) => ({ id: d.className, name: `${d.name ? `${d.name} · ` : ''}from ${d.fromName} (not in Saga › Mods)` })),
    ...all.filter((c) => !c.plugin).map((c) => ({ id: c.name, name: `not a SagaPlugin · ${c.jar}` }))
  ]
}

/** Renames a declared result of a Plugin node and moves its link (the output's handle is the result id). */
export function renamePluginResult(q: QuestPlan, nodeId: string, from: string, to: string): void {
  const n = q.nodes.find((x) => x.id === nodeId)
  if (n?.type !== 'plugin' || from === to) return
  n.results = n.results.map((r) => (r === from ? to : r))
  for (const e of q.edges) if (e.from === nodeId && e.handle === from) e.handle = to
}

/** Removes a declared result and its link. */
export function removePluginResult(q: QuestPlan, nodeId: string, result: string): void {
  const n = q.nodes.find((x) => x.id === nodeId)
  if (n?.type !== 'plugin') return
  n.results = n.results.filter((r) => r !== result)
  if (!n.results.includes(result)) q.edges = q.edges.filter((e) => !(e.from === nodeId && e.handle === result))
}

// ---------------------------------------------------------------- #97 milestone 5: the Plugins list

/** Where the mod's plugin descriptions are kept (editor only, never exported). */
export const PLUGINS_PLAN = 'sagaforge/plugins.json'

/** One argument a plugin reads from its run() map. */
export interface PluginArgDef { key: string; help?: string; /** The values it takes (a dropdown on the node); none = any text. */ choices?: string[]; /** Filled in when a node picks the plugin. */ default?: string }
/** One result id the plugin may return (an output of a Plugin node). */
export interface PluginResultDef { id: string; help?: string }
/** One memory key the plugin writes. */
export interface PluginKeyDef { key: string; type?: 'number' | 'string' | 'bool'; /** A value the editor uses where nothing sets it (preview values, play). */ sample?: string; help?: string }
/**
 * #97: a plugin class described once (Saga › Plugins): what it reads, returns and writes. Plugin
 * nodes pick from it (args become dropdowns, results the node's outputs); the flags registry counts
 * its keys as set where a node runs it; the Visuals page offers its samples as preview values.
 */
export interface PluginDef {
  className: string
  name?: string
  notes?: string
  args: PluginArgDef[]
  results: PluginResultDef[]
  writes: PluginKeyDef[]
}

export const pluginDefOf = (defs: PluginDef[] | undefined, className: string): PluginDef | undefined => defs?.find((d) => d.className === className.trim())

/** A sample as a memory value: true/false and numbers as such, else the text. */
export function sampleValue(k: PluginKeyDef): string | number | boolean {
  const s = (k.sample ?? '').trim()
  if (k.type === 'string') return s
  if (k.type === 'bool' || s === 'true' || s === 'false') return s === 'true'
  if (k.type === 'number' || (s !== '' && Number.isFinite(Number(s)))) return Number(s) || 0
  return s
}

/** Every key the described plugins write, with its sample (the Visuals page's preview values, play). */
export function pluginSamples(defs: PluginDef[] | undefined): Record<string, string | number | boolean> {
  const out: Record<string, string | number | boolean> = {}
  for (const d of defs ?? []) for (const k of d.writes) if (k.key.trim() && k.sample != null && k.sample !== '') out[k.key.trim()] = sampleValue(k)
  return out
}

/** A new description of a class: empty lists. */
export const newPluginDef = (className: string): PluginDef => ({ className, args: [], results: [], writes: [] })

/** A node's args after picking a described plugin: the described keys first (their defaults), then any others it had. */
export function describedArgs(def: PluginDef, args: PluginArg[]): PluginArg[] {
  const have = new Map(args.map((a) => [a.key, a.value]))
  const out = def.args.filter((a) => a.key.trim()).map((a) => ({ key: a.key, value: have.get(a.key) ?? a.default ?? '' }))
  for (const a of args) if (!def.args.some((d) => d.key === a.key)) out.push({ ...a })
  return out
}

// ---------------------------------------------------------------- shared plugins (another mod's plugin)

/**
 * Shared plugins (2026-12-14): where Export writes the mod's plugin descriptions so other mods'
 * editors can read them. Neither the game nor SagaLib reads it (no content.csv row).
 */
export const SHARED_PLUGINS_FILE = 'data/sagaforge/plugins.json'

/** The exported file: the mod's plugin descriptions (editor-only fields kept: they are the help). */
export function sharedPluginsJson(defs: PluginDef[], mod: string): Record<string, unknown> {
  return { format: 1, mod, plugins: defs.filter((d) => d.className.trim()).map((d) => ({ ...d, className: d.className.trim() })) }
}

/** A plugin another mod describes (its exported plugins.json): read-only here, `from` = that mod's id. */
export interface SharedPluginDef extends PluginDef { from: string; fromName: string }

/** The descriptions in a mod's exported plugins.json (bad entries skipped). */
export function readSharedPlugins(v: unknown, from: string, fromName: string): SharedPluginDef[] {
  const list = (v as { plugins?: unknown })?.plugins
  if (!Array.isArray(list)) return []
  const strs = <T>(x: unknown, f: (o: Record<string, unknown>) => T | null): T[] => (Array.isArray(x) ? x.flatMap((o) => (o && typeof o === 'object' ? [f(o as Record<string, unknown>)].filter((y): y is T => y !== null) : [])) : [])
  const s = (x: unknown) => (typeof x === 'string' ? x : undefined)
  return list.flatMap((o) => {
    const d = o as Record<string, unknown>
    const className = s(d?.className)?.trim()
    if (!className || !CLASS_NAME_RE.test(className)) return []
    return [{
      className, from, fromName, name: s(d.name), notes: s(d.notes),
      args: strs(d.args, (a) => (s(a.key) ? { key: s(a.key)!, help: s(a.help), choices: Array.isArray(a.choices) ? a.choices.map(String) : undefined, default: s(a.default) } : null)),
      results: strs(d.results, (r) => (s(r.id) ? { id: s(r.id)!, help: s(r.help) } : null)),
      writes: strs(d.writes, (k) => (s(k.key) ? { key: s(k.key)!, type: (['number', 'string', 'bool'] as const).find((t) => t === k.type), sample: k.sample == null ? undefined : String(k.sample), help: s(k.help) } : null))
    }]
  })
}

/** Is this a description another mod ships? */
export const isShared = (d: PluginDef | undefined): d is SharedPluginDef => !!d && typeof (d as SharedPluginDef).from === 'string'

/**
 * Every plugin description the mod can use: its own first, then the ones other installed mods ship
 * (a class the mod describes itself keeps its own). Pickers, args, outputs, the flags registry and
 * preview samples all read this.
 */
export function allPluginDefs(own: PluginDef[] | undefined, shared: SharedPluginDef[] | undefined): PluginDef[] {
  const mine = own ?? []
  const have = new Set(mine.map((d) => d.className.trim()))
  return [...mine, ...(shared ?? []).filter((d) => !have.has(d.className))]
}
