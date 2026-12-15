/**
 * What a dynamic visual reads (SagaLib 1.5), for the editor's preview: memory as rules.csv writes
 * it ($global.x, $player.x, a local $x), {$key[:format]} tokens, show conditions, nested visuals'
 * args ($arg.name), gauge values, reaction triggers and font picks. Ports of SagaLib's core/Tokens,
 * ShowIf, ArgMemory, FontPick and VisualState.gaugeNumber, so the preview reads values as the game.
 */
import { compare, literal } from './rules/engine'
import type { Value } from './rules/parse'
import { isGaugeLayer, isHandLayer, isNestedLayer, isTextLayer, lookImages, type LayerReact, type VisualDef, type VisualLayer } from './visuals'

/** Memory a visual reads: by key as written ("$global.pot", "$arg.hp"). */
export interface LiveMemory { get(key: string): Value | undefined }

/** Preview values by key (the keys as a visual writes them). */
export const mapMemory = (values: Record<string, Value | undefined>): LiveMemory => ({ get: (k) => values[k] })

const KEY = /^\$[A-Za-z0-9_.]+$/
const TOKEN = /\{(\$[A-Za-z0-9_.]+)(?::([A-Za-z]+))?\}/g
export const hasTokens = (s: string | undefined): boolean => !!s && /\{\$[A-Za-z0-9_.]+(?::[A-Za-z]+)?\}/.test(s)

/** A value as SagaLib prints it (Values.str: 2.0 is "2"). */
export function valueText(v: Value | undefined): string {
  if (v === undefined) return ''
  if (typeof v === 'number') return Number.isInteger(v) ? String(v) : String(Math.round(v * 1e6) / 1e6)
  return String(v)
}

const numberOf = (v: Value | undefined): number | null => {
  if (typeof v === 'number') return v
  if (typeof v === 'string' && v.trim() !== '' && !isNaN(Number(v.trim()))) return Number(v.trim())
  return null
}

/** Thousands separators: 12345.6 → "12,346". */
export function grouped(d: number): string {
  const n = Math.round(d)
  return (n < 0 ? '-' : '') + String(Math.abs(n)).replace(/\B(?=(\d{3})+(?!\d))/g, ',')
}

/** A value in a format (SagaLib Tokens.format): number, credits, int, percent, upper, lower. */
export function formatValue(v: Value | undefined, fmt?: string): string {
  if (v === undefined) return ''
  const d = numberOf(v)
  switch (fmt) {
    case 'number': return d == null ? valueText(v) : grouped(d)
    case 'credits': return d == null ? valueText(v) : `${grouped(d)}¢`
    case 'int': return d == null ? valueText(v) : String(Math.round(d))
    case 'percent': return d == null ? valueText(v) : `${Math.round(d * 100)}%`
    case 'upper': return valueText(v).toUpperCase()
    case 'lower': return valueText(v).toLowerCase()
  }
  return valueText(v)
}

/** Every {$key[:format]} filled from memory (unset: empty). */
export const fillTokens = (s: string, mem: LiveMemory): string => s.replace(TOKEN, (_m, k: string, f?: string) => formatValue(mem.get(k), f))

/** The keys a text or reference reads: its tokens, or itself when it is a bare $key. */
export function keysIn(s: string | number | boolean | undefined): string[] {
  if (typeof s !== 'string') return []
  const t = s.trim()
  if (KEY.test(t)) return [t]
  return [...t.matchAll(TOKEN)].map((m) => m[1])
}

/** One show condition (SagaLib ShowIf.one): $key, !$key, $key <op> value (value: a literal or another $key). */
export function showOne(c: string, mem: LiveMemory): boolean {
  const m = /^\s*(!?)\s*(\$[A-Za-z0-9_.]+)\s*(?:(==|!=|>=|<=|>|<)\s*(.+?))?\s*$/.exec(c ?? '')
  if (!m) return false
  const a = mem.get(m[2])
  if (!m[3]) return (m[1] === '!') !== truthy(a)
  const rhs = m[4].trim()
  const b = rhs.startsWith('$') ? mem.get(rhs) : literal(rhs)
  return compare(a, m[3], b)
}
const truthy = (v: Value | undefined) => v !== undefined && v !== false && v !== 0 && v !== '' && v !== 'false' && v !== '0'
export const showAll = (conds: string[] | undefined, mem: LiveMemory): boolean => (conds ?? []).every((c) => showOne(c, mem))

/** A nested visual's memory: its parent's, plus `$arg.<name>` from the layer's args (SagaLib ArgMemory). */
export function argMemory(parent: LiveMemory, args: Record<string, string | number | boolean> | undefined): LiveMemory {
  return {
    get(key) {
      if (!key.startsWith('$arg.')) return parent.get(key)
      const raw = args?.[key.slice(5)]
      if (raw === undefined) return undefined
      if (typeof raw !== 'string') return raw
      const t = raw.trim()
      if (KEY.test(t)) return parent.get(t)
      if (hasTokens(t)) return literal(fillTokens(t, parent))
      return literal(t)
    }
  }
}

/** A gauge value, a delay: a number, a $key, or a text with {$key}; NaN when it isn't a number. */
export function liveNumber(raw: string | number | undefined, mem: LiveMemory): number {
  if (raw === undefined) return NaN
  if (typeof raw === 'number') return raw
  const t = raw.trim()
  const v = t.startsWith('$') && !hasTokens(t) ? mem.get(t) : fillTokens(t, mem)
  const d = numberOf(v)
  return d == null ? NaN : d
}

/** What a reaction watches, as text (a change plays it). */
export function reactValue(raw: string | undefined, mem: LiveMemory): string {
  if (!raw) return ''
  const t = raw.trim()
  return t.startsWith('$') && !hasTokens(t) ? valueText(mem.get(t)) : fillTokens(t, mem)
}

/** A layer's reactions as a list. */
export const reactsOf = (l: VisualLayer): LayerReact[] => (Array.isArray(l.react) ? l.react : l.react ? [l.react] : [])

// ---------------------------------------------------------------- fonts (SagaLib FontPick)

const FILES: [string, boolean, number, string][] = [
  ['insignia', false, 12, 'insignia12'], ['insignia', false, 15, 'insignia15LTaa'], ['insignia', false, 16, 'insignia16'], ['insignia', false, 17, 'insignia17LTaa'],
  ['insignia', false, 21, 'insignia21LTaa'], ['insignia', false, 25, 'insignia25LTaa'], ['insignia', false, 42, 'insignia42LTaa'], ['insignia', true, 12, 'insignia12bold'],
  ['orbitron', false, 10, 'orbitron10'], ['orbitron', false, 12, 'orbitron12'], ['orbitron', false, 16, 'orbitron16'], ['orbitron', false, 20, 'orbitron20aa'],
  ['orbitron', false, 24, 'orbitron24aa'], ['orbitron', true, 12, 'orbitron12bold'], ['orbitron', true, 20, 'orbitron20aabold'], ['orbitron', true, 24, 'orbitron24aabold'],
  ['victor', false, 10, 'victor10'], ['victor', false, 12, 'victor12'], ['victor', false, 14, 'victor14'], ['victor', false, 16, 'victor16'], ['victor', false, 21, 'victor21'],
  ['arial', false, 10, 'arial10'], ['arial', false, 12, 'arial12'], ['arial', false, 13, 'arial13'], ['arial', false, 14, 'arial14'], ['arial', false, 16, 'arial16'],
  ['arial', false, 24, 'arial24'], ['arial', true, 10, 'arial10bold'], ['arial', true, 12, 'arial12bold'], ['arial', true, 16, 'arial16bold'], ['arial', true, 20, 'arial20bold'],
  ['uni', false, 12, 'uni12'], ['uni', false, 16, 'uni16'], ['uni', true, 12, 'uni12bold'], ['uni', true, 14, 'uni14bold'], ['uni', true, 16, 'uni16bold'],
  ['ursula', false, 12, 'ursula12'], ['ursula', false, 14, 'ursula14'], ['ursula', false, 16, 'ursula16'],
  ['futura', false, 12, 'futura12'], ['futura', false, 16, 'futura16']
]

export interface FontChoice { path: string; fileSize: number; scale: number }

/** The game's font file nearest to `size` (bold ones when asked and the key has any) and the scale to `size`; a .fnt path as it is. */
export function pickFont(font: string | undefined, size: number, bold: boolean): FontChoice {
  const key = font || 'insignia'
  if (key.includes('/')) return { path: key, fileSize: size > 0 ? size : 16, scale: 1 }
  const anyBold = FILES.some((f) => f[0] === key && f[1])
  const want = bold && anyBold
  let best: (typeof FILES)[number] | null = null
  for (const f of FILES) {
    if (f[0] !== key || f[1] !== want) continue
    if (!best || Math.abs(f[2] - size) < Math.abs(best[2] - size) || (Math.abs(f[2] - size) === Math.abs(best[2] - size) && f[2] > best[2])) best = f
  }
  if (!best) return key === 'insignia' ? { path: 'graphics/fonts/insignia21LTaa.fnt', fileSize: 21, scale: size / 21 } : pickFont('insignia', size, bold)
  return { path: `graphics/fonts/${best[3]}.fnt`, fileSize: best[2], scale: size > 0 ? size / best[2] : 1 }
}

/** The sizes the game has for a font key (the editor's size hints). */
export const fontSizes = (key: string, bold = false): number[] => FILES.filter((f) => f[0] === key && f[1] === bold).map((f) => f[2])

// ---------------------------------------------------------------- what a visual reads

/** One key a visual reads and where (for the preview values). `arg`: an arg the visual itself reads ($arg.x), not memory. */
export interface ReadKey { key: string; where: string[]; arg: boolean }

/**
 * Every memory key (and, for a visual that goes inside others, every $arg) a visual reads, with
 * where: texts, image references, show conditions, gauge values, reaction triggers, delays, and
 * the args its nested visuals get (an arg that is a $key reads that key; one with {$key} its tokens).
 */
export function keysRead(v: VisualDef, find?: (id: string) => VisualDef | undefined, depth = 0): ReadKey[] {
  const out = new Map<string, ReadKey>()
  const add = (k: string, where: string) => {
    const r = out.get(k) ?? { key: k, where: [], arg: k.startsWith('$arg.') }
    if (!r.where.includes(where)) r.where.push(where)
    out.set(k, r)
  }
  const look = (s: string | number | boolean | undefined, where: string) => { for (const k of keysIn(s)) add(k, where) }
  for (const r of lookImages(v)) look(r, 'the picture')
  ;(v.layers ?? []).forEach((l, i) => {
    const w = `layer ${l.id || i + 1}`
    for (const c of l.show ?? []) for (const k of [...c.matchAll(/\$[A-Za-z0-9_.]+/g)].map((m) => m[0])) add(k, `${w} (shows when)`)
    if (isTextLayer(l)) look(l.text, `${w} (text)`)
    else if (isGaugeLayer(l)) { look(l.value, `${w} (value)`); look(l.max, `${w} (max)`) }
    else if (isHandLayer(l)) { look(l.value, `${w} (value)`); look(l.max, `${w} (max)`); for (const r of lookImages(l)) look(r, `${w} (image)`) }
    else if (isNestedLayer(l)) {
      for (const [a, val] of Object.entries(l.args ?? {})) look(val, `${w} (arg ${a})`)
      // what the visual inside reads from memory itself (its $arg reads come from the args above)
      const inner = find && l.visual && depth < 2 ? find(l.visual) : undefined
      if (inner) for (const r of keysRead(inner, find, depth + 1)) if (!r.arg) for (const x of r.where) add(r.key, `${w} › ${x}`)
    }
    else for (const r of lookImages(l)) look(r, `${w} (image)`)
    look(l.turn, `${w} (turn)`)
    look(l.grow, `${w} (grow)`)
    look(l.change?.delay, `${w} (delay)`)
    for (const x of reactsOf(l)) { look(x.to, `${w} (${x.type ?? 'shake'})`); look(x.delay, `${w} (delay)`) }
  })
  return [...out.values()].sort((a, b) => Number(a.arg) - Number(b.arg) || a.key.localeCompare(b.key))
}

/** A sample value for a key the preview hasn't been given one (a number for counts and amounts, a word otherwise). */
export function sampleFor(k: ReadKey): Value {
  const name = k.key.toLowerCase()
  if (k.where.some((w) => w.includes('(grow)'))) return 1
  if (k.where.some((w) => w.includes('(turn)'))) return 0
  if (k.where.some((w) => w.includes('(value)') || w.includes('(max)') || w.includes('delay'))) return /max/.test(name) ? 100 : 50
  if (k.where.some((w) => w.includes('shows when'))) return true
  if (/(hp|chips|pot|count|num|lvl|level|max|stars|love|cur|value|_no)\b|(hp|chips|pot|count|lvl|level|stars|love|value)$/.test(name)) return 1
  return k.key.replace(/^\$(global\.|player\.|arg\.)?/, '')
}
