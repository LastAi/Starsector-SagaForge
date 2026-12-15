/**
 * A visual on screen with its memory (SagaLib 1.5), for the editor's preview: a port of SagaLib's
 * ui/VisualState. It looks at memory (the preview values), fills texts and image references,
 * decides which layers show, and starts what changes: transitions (fade, flip, slide) with their
 * delays, gauge glides, reactions (shake, flash, bump, pop, enter), nested visuals with their args.
 * No drawing and no DOM here (the renderer's draw.ts draws it), so it is tested like SagaLib's.
 */
import { argMemory, fillTokens, hasTokens, liveNumber, reactValue, reactsOf, showAll, type LiveMemory } from './vislive'
import { aim, handTurn } from './pose'
import { isGaugeLayer, isHandLayer, isNestedLayer, isPosed, isTextLayer, lookImages, MAX_NESTING, type LayerChange, type LayerReact, type VisualDef, type VisualLayer } from './visuals'

/** SagaLib Formats.glide: from → to over `seconds`, eased at both ends; before it starts (elapsed ≤ 0) still `from`. */
export function glide(from: number, to: number, elapsed: number, seconds: number): number {
  if (seconds <= 0 || elapsed >= seconds) return to
  if (elapsed <= 0) return from
  const t = elapsed / seconds
  return from + (to - from) * t * t * (3 - 2 * t)
}

/** One layer's state (SagaLib VisualState.LayerState). */
export interface LiveLayer {
  def: VisualLayer
  /** Text layers: the text now and before a change. */
  text: string
  prevText: string | null
  /** Image layers: the references now (filled from memory; null = nothing to show) and before a change. */
  refs: (string | null)[]
  prevRefs: (string | null)[] | null
  hidden: boolean
  prevHidden: boolean
  shown: boolean
  /** A change: when it started (may be ahead: a delay), how long, which kind; −1: none. */
  since: number
  fade: number
  kind: string
  /** Gauges: the value gliding from → to since gaugeSince; the max. */
  gaugeFrom: number
  gaugeTo: number
  gaugeSince: number
  gaugeMax: number
  /** Reactions: the value each last saw and when each started (−1: not playing). */
  reactLast: string[]
  reactSince: number[]
  /** Nested visuals: the visual inside (null: unknown, inside itself, too deep). */
  child: LiveVisual | null
  /** Posed layers (#97): the angle (degrees counter-clockwise) and grow gliding from → to since their times; the goals last read. */
  angFrom: number
  angTo: number
  angSince: number
  angGoal: number
  growFrom: number
  growTo: number
  growSince: number
  growGoal: number
  /** Why a nested visual isn't drawn. */
  problem?: string
}

/** True when anything of a layer follows memory (SagaLib Layer.dynamic). */
export function layerDynamic(l: VisualLayer): boolean {
  if ((l.show ?? []).length || reactsOf(l).length) return true
  if (isNestedLayer(l)) return true
  if (reads(l.turn) || reads(l.grow)) return true
  if (isGaugeLayer(l)) return reads(l.value) || reads(l.max)
  if (isHandLayer(l) && (reads(l.value) || reads(l.max))) return true
  if (isTextLayer(l)) return hasTokens(l.text) || (l.text ?? '').includes('$')
  return lookImages(l).some(hasTokens)
}
const reads = (v: string | number | undefined) => typeof v === 'string' && (v.trim().startsWith('$') || hasTokens(v))

/** An image reference filled from memory; null when there is nothing to show (SagaLib fillRef). */
export function fillRef(raw: string, mem: LiveMemory): string | null {
  const r = fillTokens(raw, mem).trim()
  if (!r || r.endsWith('/') || r.endsWith(':') || r.endsWith('undefined')) return null
  return r
}

/** SagaLib Anim.change: {old alpha, old width scale, new alpha, new width scale, slide offset left}. */
export function changeAt(kind: string, p: number): [number, number, number, number, number] {
  p = Math.max(0, Math.min(1, p))
  if (kind === 'flip') return p < 0.5 ? [1, 1 - 2 * p, 0, 0, 0] : [0, 0, 1, 2 * p - 1, 0]
  if (kind === 'slide') { const e = 1 - (1 - p) ** 3; return [1 - p, 1, Math.min(1, p * 3), 1, 1 - e] }
  if (kind === 'fade') return [1 - p, 1, p, 1, 0]
  return [0, 1, 1, 1, 0]
}

const reactSeconds = (x: LayerReact) => x.seconds ?? (x.type === 'pop' ? 0.9 : x.type === 'enter' ? 0.6 : x.type === 'flash' || x.type === 'bump' ? 0.35 : 0.4)

/**
 * What a layer's reactions do now (SagaLib VisualDraw.reactions): {dx, dy in the visual's pixels
 * (y DOWN, the canvas's), alpha ×, flash 0..1, hidden: a pop layer that isn't playing}.
 * `box`: the visual's size; `k`: its pixels per design pixel (amounts scale with it).
 */
export function reactionsAt(l: LiveLayer, t: number, box: { w: number; h: number }, k: number): { dx: number; dy: number; alpha: number; flash: number; hidden: boolean } {
  const out = { dx: 0, dy: 0, alpha: 1, flash: 0, hidden: false }
  let hasPop = false, popping = false
  reactsOf(l.def).forEach((x, i) => {
    const type = x.type ?? 'shake'
    if (type === 'pop') hasPop = true
    const since = l.reactSince[i]
    if (since == null || since < 0) return
    const p = (t - since) / reactSeconds(x)
    if (p >= 1) return
    const from = x.from ?? (type === 'enter' ? [0.5, 0] : [0.05, 0])
    if (p < 0) {
      // waiting for its delay: an entrance waits out of sight
      if (type === 'enter') { out.dx += from[0] * box.w; out.dy += from[1] * box.h; out.alpha = 0 }
      return
    }
    const amount = (x.amount ?? (type === 'pop' ? 30 : 6)) * k
    if (type === 'shake') out.dx += amount * Math.sin(p * Math.PI * 8) * (1 - p)
    else if (type === 'bump') { const s = Math.sin(p * Math.PI); out.dx += from[0] * box.w * s; out.dy += from[1] * box.h * s }
    else if (type === 'enter') { const e = p * p * (3 - 2 * p); out.dx += from[0] * box.w * (1 - e); out.dy += from[1] * box.h * (1 - e); out.alpha *= e }
    else if (type === 'flash') out.flash = Math.max(out.flash, 1 - p)
    else if (type === 'pop') {
      popping = true
      out.dy -= amount * (1 - (1 - p) * (1 - p))
      out.alpha *= p < 0.1 ? p / 0.1 : p > 0.6 ? 1 - (p - 0.6) / 0.4 : 1
    }
  })
  if (hasPop && !popping) out.hidden = true
  return out
}

/** A visual's live state (SagaLib VisualState). */
export class LiveVisual {
  time = 0
  readonly layers: LiveLayer[]
  private nextDelay = 0

  /**
   * `find`: another visual by id (nested visuals). `depth`: how deep inside others this one is;
   * `outer`: the ids around it (a visual inside itself isn't drawn).
   */
  constructor(readonly visual: VisualDef, find: (id: string) => VisualDef | undefined, depth = 0, outer: string[] = []) {
    const chain = [...outer, visual.id]
    this.layers = (visual.layers ?? []).map((def0) => {
      // "change": "none" is short for { type: none } (SagaLib VisualsDef)
      const def: VisualLayer = typeof def0.change === 'string' ? { ...def0, change: { type: def0.change as LayerChange['type'] } } : def0
      const n = reactsOf(def).length
      const l: LiveLayer = {
        def, text: '', prevText: null, refs: lookImages(def).map((r) => (hasTokens(r) ? null : r)), prevRefs: null,
        hidden: !!def.hidden, prevHidden: !!def.hidden, shown: true, since: -1, fade: 0, kind: 'fade',
        gaugeFrom: 0, gaugeTo: 0, gaugeSince: -1, gaugeMax: 1, reactLast: new Array(n).fill(''), reactSince: new Array(n).fill(-1), child: null,
        angFrom: def.rotation ?? 0, angTo: def.rotation ?? 0, angSince: -1, angGoal: NaN, growFrom: 1, growTo: 1, growSince: -1, growGoal: NaN
      }
      if (isNestedLayer(def)) {
        const v = def.visual ? find(def.visual) : undefined
        if (!v || v.inactive) l.problem = `"${def.visual ?? ''}" doesn't exist`
        else if (chain.includes(v.id)) l.problem = `"${v.id}" would be inside itself`
        else if (depth + 1 > MAX_NESTING) l.problem = `"${v.id}" is nested deeper than ${MAX_NESTING}`
        else l.child = new LiveVisual(v, find, depth + 1, chain)
      }
      return l
    })
  }

  /** Moves the clock (nested visuals with it). */
  tick(dt: number): void {
    this.time += dt
    for (const l of this.layers) l.child?.tick(dt)
  }

  /** True while anything moves: a change, a glide or a reaction not yet over (here or in a nested visual). */
  busy(): boolean {
    const t = this.time
    return this.layers.some((l) =>
      (l.since >= 0 && t < l.since + Math.max(0, l.fade)) ||
      (l.gaugeSince >= 0 && t < l.gaugeSince + (l.def.change?.seconds ?? 0.4)) ||
      (l.angSince >= 0 && t < l.angSince + (l.def.ease ?? 0.4)) ||
      (l.growSince >= 0 && t < l.growSince + (l.def.ease ?? 0.4)) ||
      reactsOf(l.def).some((x, i) => l.reactSince[i] >= 0 && t < l.reactSince[i] + reactSeconds(x)) ||
      !!l.child?.busy())
  }

  /** The value a gauge shows now (gliding to a new one over the layer's change seconds). */
  gaugeNow(l: LiveLayer): number {
    if (l.gaugeSince < 0) return l.gaugeTo
    return glide(l.gaugeFrom, l.gaugeTo, this.time - l.gaugeSince, l.def.change?.seconds ?? 0.4)
  }

  /** A posed layer's angle now (degrees counter-clockwise; SagaLib VisualState.angleNow). */
  angleNow(l: LiveLayer): number {
    return l.angSince < 0 ? l.angTo : glide(l.angFrom, l.angTo, this.time - l.angSince, l.def.ease ?? 0.4)
  }

  /** A posed layer's grow now. */
  growNow(l: LiveLayer): number {
    return l.growSince < 0 ? l.growTo : glide(l.growFrom, l.growTo, this.time - l.growSince, l.def.ease ?? 0.4)
  }

  /** A posed layer's angle and grow from memory (SagaLib VisualState.refreshPose): at once the first time, else gliding the layer's way round. */
  private refreshPose(l: LiveLayer, first: boolean, mem: LiveMemory): void {
    const d = l.def, ease = d.ease ?? 0.4
    const turn = d.turn == null ? 0 : liveNumber(d.turn, mem)
    let angle = (d.rotation ?? 0) + (Number.isNaN(turn) ? 0 : turn)
    if (isHandLayer(d)) angle += handTurn(liveNumber(d.value ?? 0, mem), liveNumber(d.max ?? 12, mem), d.start ?? 0, d.sweep ?? 360, d.points ?? 0)
    if (first || ease <= 0) { l.angFrom = l.angTo = angle; l.angSince = -1 }
    else if (angle !== l.angGoal) { const now = this.angleNow(l); l.angFrom = now; l.angTo = aim(now, angle, d.turnWay); l.angSince = this.time }
    l.angGoal = angle
    let g = d.grow == null ? 1 : liveNumber(d.grow, mem)
    if (Number.isNaN(g)) g = 1
    g = Math.max(0, g)
    if (first || ease <= 0) { l.growFrom = l.growTo = g; l.growSince = -1 }
    else if (g !== l.growGoal) { l.growFrom = this.growNow(l); l.growTo = g; l.growSince = this.time }
    l.growGoal = g
  }

  /**
   * Looks at memory (SagaLib VisualState.refresh): `first` as the visual appears (no transitions;
   * reactions with `first` play), later a change starts the layer's change or reaction.
   */
  refresh(mem: LiveMemory, first: boolean): void {
    for (const l of this.layers) this.refreshLayer(l, first, mem)
    this.nextDelay = 0
  }

  private begin(l: LiveLayer): void {
    l.prevText = l.text
    l.prevRefs = l.refs
    l.prevHidden = l.hidden
    l.since = this.time + this.nextDelay
    l.fade = l.def.change?.seconds ?? 0.4
    l.kind = l.def.change?.type ?? 'fade'
  }

  private refreshLayer(l: LiveLayer, first: boolean, mem: LiveMemory): void {
    const d = l.def
    if (isPosed(d) && (first || layerDynamic(d))) this.refreshPose(l, first, mem)
    if (!layerDynamic(d)) {
      if (first && isTextLayer(d)) l.text = d.text ?? ''
      if (first && isGaugeLayer(d)) { const v = liveNumber(d.value ?? 0, mem), m = liveNumber(d.max ?? (d.type === 'icons' ? 5 : 100), mem); l.gaugeFrom = l.gaugeTo = Number.isNaN(v) ? 0 : v; l.gaugeMax = Number.isNaN(m) ? 0 : m }
      return
    }
    const show = showAll(d.show, mem)
    const cd = liveNumber(d.change?.delay ?? 0, mem)
    this.nextDelay = Number.isNaN(cd) ? 0 : Math.max(0, cd)
    reactsOf(d).forEach((x, i) => {
      const v = reactValue(x.to, mem)
      const dl = liveNumber(x.delay ?? 0, mem)
      const at = this.time + (Number.isNaN(dl) ? 0 : Math.max(0, dl))
      const isFirst = x.first ?? x.type === 'enter'
      if (first) { l.reactLast[i] = v; if (isFirst) l.reactSince[i] = at }
      else if (v !== l.reactLast[i]) { l.reactLast[i] = v; l.reactSince[i] = at }
    })
    if (isNestedLayer(d)) l.child?.refresh(argMemory(mem, d.args), first)
    else if (isGaugeLayer(d)) {
      let v = liveNumber(d.value ?? 0, mem)
      const m = liveNumber(d.max ?? (d.type === 'icons' ? 5 : 100), mem)
      l.gaugeMax = Number.isNaN(m) ? 0 : m
      if (Number.isNaN(v)) v = 0
      if (first || d.change?.type === 'none') { l.gaugeFrom = l.gaugeTo = v; l.gaugeSince = -1 }
      else if (v !== l.gaugeTo) { l.gaugeFrom = this.gaugeNow(l); l.gaugeTo = v; l.gaugeSince = this.time + this.nextDelay }
    } else if (isTextLayer(d)) {
      const t = fillTokens(d.text ?? '', mem).replace(/\$playerName\b/g, 'Player')
      if (first || t !== l.text) { if (!first) this.begin(l); l.text = t }
    } else {
      const refs = lookImages(d).map((r) => fillRef(r, mem))
      if (first || refs.join('\u0001') !== l.refs.join('\u0001')) { if (!first) this.begin(l); l.refs = refs }
    }
    if (first) { l.shown = show; l.hidden = !!d.hidden || !show }
    else if (show !== l.shown) {
      l.shown = show
      this.begin(l)
      l.prevHidden = l.hidden
      l.hidden = !!d.hidden || !show
    }
  }
}
