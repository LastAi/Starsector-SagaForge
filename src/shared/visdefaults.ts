/**
 * #97 (user, 2026-12-01): every visual has a "Default" preview scenario, first in its list. It gives
 * the preview something to show while placing layers, and it gives a visual's parent its starting
 * values: when a visual starts reading a key (a visual put inside it, an arg pointed at a memory key,
 * a new text), the parent's Default gets the value the inner visual's Default has for it. Editor only.
 */
import type { Value } from './rules/parse'
import { isNestedLayer, type VisualDef } from './visuals'
import { keysRead, sampleFor } from './vislive'
import { allPluginDefs, pluginSamples, type SharedPluginDef } from './plugins'
import type { ModModel } from './serialize'

export const DEFAULT_SCENARIO = 'Default'
type Values = Record<string, Value>
type Find = (id: string) => VisualDef | undefined

const KEY = /^\$[A-Za-z0-9_.]+$/

/** The visual's Default scenario values (scenario 0 when it is the Default). */
export function defaultOf(v: VisualDef): Values | undefined {
  const s = v.preview?.scenarios[0]
  return s && s.name === DEFAULT_SCENARIO ? s.values : undefined
}

/**
 * What the visuals inside `v` give for the keys `v` reads, from their Defaults: an arg pointed at a
 * memory key gets the inner Default's `$arg.<name>`; what the inner visual reads from memory itself
 * passes through as it is.
 */
export function innerSamples(v: VisualDef, find: Find): Values {
  const out: Values = {}
  for (const l of v.layers ?? []) {
    if (!isNestedLayer(l) || !l.visual) continue
    const inner = find(l.visual)
    const d = inner && inner !== v ? defaultOf(inner) : undefined
    if (!d) continue
    for (const [a, raw] of Object.entries(l.args ?? {})) {
      if (typeof raw !== 'string') continue
      const t = raw.trim(), val = d[`$arg.${a}`]
      if (val !== undefined && KEY.test(t) && !(t in out)) out[t] = val
    }
    for (const [k, val] of Object.entries(d)) if (!k.startsWith('$arg.') && !(k in out)) out[k] = val
  }
  return out
}

/** A value for each key: the inner visuals' Defaults first, then the described plugins' samples, then a guess. */
function sampleValues(v: VisualDef, find: Find, samples: Values, only?: (key: string) => boolean): Values {
  const inner = innerSamples(v, find)
  const out: Values = {}
  for (const k of keysRead(v, find)) if (!only || only(k.key)) out[k.key] = inner[k.key] ?? samples[k.key] ?? sampleFor(k)
  return out
}

/**
 * Makes sure `v` has its Default first: a scenario named Default elsewhere in the list is moved
 * first; otherwise one is made from samples, with the first scenario's values over them (so an
 * existing "The flop" is where the Default starts). Returns whether it changed anything.
 */
export function ensureDefault(v: VisualDef, find: Find, samples: Values): boolean {
  const sc = v.preview?.scenarios ?? []
  if (sc[0]?.name === DEFAULT_SCENARIO) return false
  const at = sc.findIndex((s) => s.name === DEFAULT_SCENARIO)
  const p = ((v.preview ??= { scenarios: [] }), v.preview)
  if (at > 0) { p.scenarios.unshift(...p.scenarios.splice(at, 1)); return true }
  p.scenarios.unshift({ name: DEFAULT_SCENARIO, values: { ...sampleValues(v, find, samples), ...(sc[0]?.values ?? {}) } })
  return true
}

/**
 * Every visual of the model gets its Default (inner visuals first, so their parents start from them).
 * `shared`: other installed mods' described plugins (their samples) and visuals (nested inside the
 * mod's; read, never given a Default themselves).
 */
export function withDefaultScenarios(m: ModModel, shared: { plugins?: SharedPluginDef[]; visuals?: { def: VisualDef }[] } = {}): ModModel {
  const vs = m.visuals ?? []
  if (!vs.length) return m
  const find: Find = (id) => vs.find((x) => x.id === id) ?? shared.visuals?.find((x) => x.def.id === id)?.def
  const samples = pluginSamples(allPluginDefs(m.plugins, shared.plugins))
  const done = new Set<string>()
  const visit = (v: VisualDef, depth: number) => {
    if (done.has(v.id)) return
    done.add(v.id)
    if (depth < 3) for (const l of v.layers ?? []) if (isNestedLayer(l) && l.visual) { const inner = vs.find((x) => x.id === l.visual); if (inner) visit(inner, depth + 1) }
    ensureDefault(v, find, samples)
  }
  for (const v of vs) visit(v, 0)
  return m
}

/** The keys `v` reads now (to compare before and after an edit). */
export const readSet = (v: VisualDef, find: Find): Set<string> => new Set(keysRead(v, find).map((k) => k.key))

/**
 * After an edit: keys `v` reads now but didn't `before` (a visual put inside, an arg pointed at a
 * key, a new text) get a value in its Default, unless it has one. Keys read before are left alone, so
 * one the author cleared stays unset.
 */
export function fillNewKeys(v: VisualDef, find: Find, before: Set<string>, samples: Values): void {
  const fresh = (k: string) => !before.has(k)
  const vals = sampleValues(v, find, samples, fresh)
  if (!Object.keys(vals).length) return
  ensureDefault(v, find, samples)
  const d = v.preview!.scenarios[0].values
  for (const [k, val] of Object.entries(vals)) if (d[k] === undefined) d[k] = val
}
