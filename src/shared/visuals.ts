/**
 * Task #97 (S1 of mods/SagaLib/docs/PRESENTATION.md "Saga Forge: the final list"): the mod's
 * visuals, SagaLib 1.5's named pictures (docs/FORMAT.md "Visuals and card sets"): a format, a frame,
 * layers with parallax, blur and depth of field, and animations. The plan file sagaforge/visuals.json
 * holds them as SagaLib reads them plus a few editor-only fields (name, notes, inactive); Export
 * writes data/sagaforge/visuals/<mod>_visuals.json and its content.csv row (type `visuals`).
 *
 * Everything here is pure (tested in test/visuals97.test.ts); the page and the mock-up draw with
 * renderer/src/visuals/draw.ts, which follows SagaLib's ui/VisualDraw.
 */
import type { ModModel } from './serialize'
import type { DialogNode, QuestPlan } from './model'
import { cardImageUses, cardOptions } from './cards'

export const VISUALS_PLAN = 'sagaforge/visuals.json'
export const VISUALS_DIR = 'data/sagaforge/visuals'
/** Where the Visuals page puts the images it imports (loaded by file path; not registered in settings.json). */
export const VISUAL_IMAGES_FOLDER = 'graphics/visuals'

/** free (SagaLib 1.5): any width × height, for visuals inside other visuals (a layer of type visual), not the dialog's picture slot. */
export type VisualFormat = 'standard' | 'square' | 'portrait' | 'letterbox' | 'banner' | 'column' | 'strip' | 'free'
export const VISUAL_FORMATS: VisualFormat[] = ['standard', 'square', 'portrait', 'letterbox', 'banner', 'column', 'strip', 'free']
export const FITS = ['cover', 'contain', 'stretch'] as const
export const ANIMATIONS = ['none', 'frames', 'sheet', 'pan', 'slideshow', 'pulse'] as const
export const LOOPS = ['loop', 'once', 'pingpong'] as const
export const FRAMES = ['plain', 'rounded', 'soft', 'border', 'tint'] as const
export const ANCHORS = ['center', 'top', 'bottom', 'left', 'right', 'topleft', 'topright', 'bottomleft', 'bottomright'] as const
export const ALIGNS = ['center', 'outer', 'inner'] as const
export const PARALLAX_MODES = ['options', 'window', 'motion'] as const
export const PARALLAX_STYLES = ['camera', 'pivot'] as const
export const BANNER_TEXTS = ['column', 'wide', 'right'] as const

/** `[r,g,b]`, `[r,g,b,a]` (0–255) or `"#rrggbb[aa]"`, as SagaLib reads colours. */
export type VisualColor = number[] | string

export interface VisualAnimation {
  type: (typeof ANIMATIONS)[number]
  fps?: number
  loop?: (typeof LOOPS)[number]
  columns?: number
  rows?: number
  frames?: number
  /** pan: seconds one way; pulse: seconds of one pulse. */
  seconds?: number
  zoom?: number
  x?: number
  y?: number
  hold?: number
  fade?: number
  depth?: number
}

/** What the background and each layer have: images, how they fill, a tint and an animation. */
export interface VisualLook {
  image?: string
  images?: string[]
  fit?: (typeof FITS)[number]
  tint?: VisualColor
  animation?: VisualAnimation
  /** Mirrored (the same texture, no memory): x = left-right, y = upside down. */
  flip?: '' | 'x' | 'y' | 'xy'
}

/** Dynamic visuals: how a layer changes when the memory it shows does. */
export const CHANGES = ['none', 'fade', 'flip', 'slide'] as const
export interface LayerChange { type?: (typeof CHANGES)[number]; seconds?: number; from?: [number, number]; /** Seconds before it starts (number, $key or {$key}). */ delay?: number | string }
/** SagaLib 1.5 reactions: a one-off effect when a memory value changes (or the visual appears). */
export const REACTS = ['shake', 'flash', 'bump', 'pop', 'enter'] as const
export interface LayerReact { to?: string; type?: (typeof REACTS)[number]; seconds?: number; amount?: number; from?: [number, number]; first?: boolean; delay?: number | string }
/** The game's font keys (SagaLib core/FontPick), each in the sizes the game has. */
export const FONT_KEYS = ['insignia', 'orbitron', 'victor', 'arial', 'uni', 'ursula', 'futura'] as const
export const TEXT_FORMATS = ['number', 'credits', 'int', 'percent', 'upper', 'lower'] as const
/** SagaLib 1.5 layer types; gauge shapes and fill directions (core/Gauge). */
export const LAYER_TYPES = ['image', 'text', 'visual', 'bar', 'icons', 'hand'] as const
/** Which way a turn glides (SagaLib core/Pose.WAYS). */
export const TURN_WAYS = ['short', 'clockwise', 'counter', 'exact'] as const
export const GAUGE_SHAPES = ['rect', 'rounded', 'pill', 'circle', 'oval', 'diamond', 'hexagon', 'octagon', 'star', 'heart'] as const
export const GAUGE_DIRECTIONS = ['right', 'left', 'up', 'down'] as const
/** How deep visuals nest (SagaLib VisualsDef.MAX_NESTING): a visual, one inside it, one inside that. */
export const MAX_NESTING = 2

export interface VisualLayer extends VisualLook {
  /** Names the layer for SF_Layer, SF_Focus and depth of field. */
  id?: string
  x?: number
  y?: number
  anchor?: (typeof ANCHORS)[number]
  width?: number
  height?: number
  scale?: number
  opacity?: number
  blend?: 'normal' | 'additive'
  parallax?: number
  blur?: number
  hidden?: boolean
  /** Degrees counter-clockwise around its centre. */
  rotation?: number
  /** Dynamic visuals: conditions that must all hold for it to show ($key, !$key, $key op value). */
  show?: string[]
  change?: LayerChange
  /** "text": a text layer (text, font, size, ...); "visual": another visual inside this one; "bar" / "icons": gauges. */
  type?: (typeof LAYER_TYPES)[number]
  /** Nested visuals: the visual shown and its args (read inside it as {$arg.name} / $arg.name): a $memory key, a text with {$key}, or a literal. */
  visual?: string
  args?: Record<string, string | number | boolean>
  /** Gauges: value and max (a number, a $memory key or a text with {$key}); icons: max = how many icons. */
  value?: string | number
  max?: string | number
  shape?: (typeof GAUGE_SHAPES)[number]
  /** Gauges: corner radius of "rounded". */
  radius?: number
  /** Gauges: which way the fill grows (right = from the left edge). */
  direction?: (typeof GAUGE_DIRECTIONS)[number]
  fillColor?: VisualColor
  /** A gradient along the fill, from fillColor to this. */
  fillColor2?: VisualColor
  emptyColor?: VisualColor
  /** Revealed as it fills (not squeezed). */
  fillImage?: string
  emptyImage?: string
  /** Icons: the gap between icons. */
  gap?: number
  /** How fillColor2 is used: along the fill, or one colour by how full ("value"). */
  gradient?: 'along' | 'value'
  /** One-off effects when memory changes (shake, flash, bump, pop, enter). */
  react?: LayerReact | LayerReact[]
  /** {$key[:format]} from memory, then the game's tokens ($playerName). */
  text?: string
  /** A font key (FONT_KEYS) or a .fnt path. */
  font?: string
  size?: number
  bold?: boolean
  color?: VisualColor
  align?: 'left' | 'center' | 'right'
  shadow?: boolean | VisualColor
  outline?: boolean | VisualColor
  renderer?: 'game' | 'lazylib'
  /** Image layers: a border inside the layer's edge in the visual's pixels (SagaLib 1.5); its colour (default the player's UI colour). */
  border?: number
  borderColor?: VisualColor
  /**
   * Image and hand layers (#97, SagaLib core/Pose): the point of the layer that sits at x, y (fractions
   * of it from its top-left); it turns, scales and lies on its plane around it. Absent: the anchor.
   */
  origin?: [number, number]
  /** Image and hand layers: degrees counter-clockwise added to the rotation, and a scale multiplied in (a number, a  or a text with {}). */
  turn?: string | number
  grow?: string | number
  /** Seconds a change of turn, grow or a hand's value glides (default 0.4; 0 at once), and which way a turn goes. */
  ease?: number
  turnWay?: (typeof TURN_WAYS)[number]
  /** Hands: dial degrees (clockwise from 12) at value 0 (start), for value = max (sweep, default 360), and where the picture points as drawn (down = 180). */
  start?: number
  sweep?: number
  points?: number
  /** Image and hand layers: the surface they lie on, seen at an angle: from the origin to the face's 12 (up) and 3 o'clock (right), in the visual's pixels. */
  plane?: { up: [number, number]; right: [number, number] }
}

/** Dynamic visuals: named images shown by "set:<id>/<key>" (the key usually from memory: a deck of cards). */
export interface ImageSetDef {
  id: string
  /** Editor only. */
  name?: string
  notes?: string
  /** key → image reference (a crop, a file, an illustration). */
  images: Record<string, string>
}

/** True for a text layer. */
export const isTextLayer = (l: VisualLayer): boolean => l.type === 'text'
export const isNestedLayer = (l: VisualLayer): boolean => l.type === 'visual'
export const isGaugeLayer = (l: VisualLayer): boolean => l.type === 'bar' || l.type === 'icons'
/** A dial's hand (#97): an image layer turned by value / max. */
export const isHandLayer = (l: VisualLayer): boolean => l.type === 'hand'
/** Turned, scaled or laid on a plane beyond a fixed rotation (SagaLib Layer.posed). */
export const isPosed = (l: VisualLayer): boolean => !!l.origin || l.turn != null || l.grow != null || !!l.plane || isHandLayer(l)

/** Problems of nested visuals (as SagaLib's VisualsDef.nestingProblems): per visual id and layer index, a message. */
export function nestingProblems(visuals: VisualDef[]): { visual: string; layer: number; message: string }[] {
  const all = new Map(visuals.filter((v) => !v.inactive).map((v) => [v.id, v]))
  const reaches = (from: string, target: string, guard: number): boolean =>
    guard <= 16 && (all.get(from)?.layers ?? []).some((l) => isNestedLayer(l) && (l.visual === target || reaches(l.visual ?? '', target, guard + 1)))
  const depth = (id: string, guard: number): number =>
    guard > 16 ? 0 : Math.max(0, ...(all.get(id)?.layers ?? []).filter(isNestedLayer).map((l) => 1 + depth(l.visual ?? '', guard + 1)))
  const out: { visual: string; layer: number; message: string }[] = []
  for (const v of all.values())
    (v.layers ?? []).forEach((l, i) => {
      if (!isNestedLayer(l)) return
      const id = l.visual ?? ''
      if (!id) out.push({ visual: v.id, layer: i, message: 'names no visual' })
      else if (!all.has(id)) out.push({ visual: v.id, layer: i, message: `shows visual "${id}", which the mod doesn't have (or it is Inactive)` })
      else if (id === v.id || reaches(id, v.id, 0)) out.push({ visual: v.id, layer: i, message: `ends up inside itself through "${id}"` })
      else if (depth(id, 0) >= MAX_NESTING) out.push({ visual: v.id, layer: i, message: `"${id}" nests deeper than ${MAX_NESTING} (a visual, one inside it, one inside that); what is too deep isn't drawn` })
    })
  return out
}
/** The memory keys a text or an image reference reads ({$key} tokens). */
export const tokenKeys = (s: string | undefined): string[] => [...(s ?? '').matchAll(/\{(\$[A-Za-z0-9_.]+)(?::[A-Za-z]+)?\}/g)].map((m) => m[1])

export interface FollowPoint { x: number; focus: string | number }
export interface DepthOfField { focus?: string | number; blur?: number; max?: number; follow?: FollowPoint[]; axis?: 'x' | 'y' }

/** A named set of preview values ("start of battle", "enemy at 20 HP"): key as written → value. */
export interface PreviewScenario { name: string; values: Record<string, string | number | boolean> }
export interface VisualPreview { scenarios: PreviewScenario[] }

export interface VisualDef extends VisualLook {
  id: string
  /** Editor only: the name in the list (default: the id). */
  name?: string
  notes?: string
  /** Planned, not exported. */
  inactive?: boolean
  /** Editor only: preview values (memory as the visual reads it) in named scenarios; never exported. */
  preview?: VisualPreview
  format?: VisualFormat
  width?: number
  height?: number
  align?: (typeof ALIGNS)[number]
  widenText?: boolean
  bannerText?: (typeof BANNER_TEXTS)[number]
  clearText?: boolean | 'keep' | 'all'
  frame?: string | string[]
  radius?: number
  soft?: number
  border?: number
  borderColor?: VisualColor
  parallax?: number
  parallaxMode?: (typeof PARALLAX_MODES)[number]
  parallaxStyle?: (typeof PARALLAX_STYLES)[number]
  parallaxReturn?: number
  blur?: number
  depthOfField?: DepthOfField
  layers?: VisualLayer[]
}

// ---------------------------------------------------------------- formats (the user's picks)

/**
 * The formats Saga Forge offers (the user's picks after the #96 demo, 2026-11-30): square at 300,
 * portrait 2:3 and 5:8, banners 248 and 165 (300 only for scenes with little text), letterbox
 * dropped for now. `frame`: its size in UI pixels; `best`: the file size the density table chose
 * (PRESENTATION.md "Pixel density" and "Shortlist").
 */
export interface FormatPick {
  id: string
  letter: string
  label: string
  format: VisualFormat
  /** width / height written into the visual (undefined = the format's own). */
  width?: number
  height?: number
  frame: [number, number]
  best: [number, number]
  help: string
  /** Banner 300: blocks most of the text (about 5 lines fit under it). */
  littleText?: boolean
  /** Not offered for new visuals (letterbox, dropped for now). */
  dropped?: boolean
}

export const BANNER_WIDTH = 990
export const COLUMN_HEIGHT = 550
export const STRIP_WIDTH = 500

export const FORMAT_PICKS: FormatPick[] = [
  { id: 'standard', letter: 'A', label: 'Standard', format: 'standard', frame: [480, 300], best: [819, 512], help: "Vanilla's illustration size, in the picture column (16:10)." },
  { id: 'square', letter: 'B', label: 'Square', format: 'square', frame: [300, 300], best: [512, 512], help: 'A square in the picture column (300 × 300), from its top.' },
  { id: 'portrait23', letter: 'C', label: 'Portrait 2:3', format: 'portrait', frame: [320, 480], best: [512, 768], help: 'A tall picture in the picture column (320 × 480), for a figure.' },
  { id: 'portrait58', letter: 'C', label: 'Portrait 5:8', format: 'portrait', width: 300, height: 480, frame: [300, 480], best: [512, 819], help: 'The standard shape turned on its side (300 × 480).' },
  { id: 'banner248', letter: 'E', label: 'Banner 248', format: 'banner', height: 248, frame: [BANNER_WIDTH, 248], best: [1980, 496], help: 'Across the top of the dialog; the text moves down (about 7 lines of text fit under it).' },
  { id: 'banner165', letter: 'E', label: 'Banner 165', format: 'banner', height: 165, frame: [BANNER_WIDTH, 165], best: [1536, 256], help: 'A low banner across the top: about 12 lines of text fit under it. The most useful with most dialog.' },
  { id: 'banner300', letter: 'E', label: 'Banner 300 (little text)', format: 'banner', height: 300, frame: [BANNER_WIDTH, 300], best: [1689, 511], littleText: true, help: 'A tall banner: only about 5 lines of text fit under it. For scenes with little text.' },
  { id: 'column', letter: 'F', label: 'Column', format: 'column', frame: [480, COLUMN_HEIGHT], best: [893, 1023], help: "The picture column's whole height, from its top to the dialog's bottom." },
  { id: 'strip', letter: 'G', label: 'Strip', format: 'strip', frame: [STRIP_WIDTH, 130], best: [984, 255], help: 'A wide strip in the text (it scrolls with the text).' },
  { id: 'free', letter: 'N', label: 'Free (inside visuals)', format: 'free', frame: [300, 300], best: [600, 600], help: 'Any size, shown only inside other visuals (a layer of type visual): a seat, a card, a badge. Not shown by a node on its own.' },
  { id: 'letterbox', letter: 'D', label: 'Letterbox (dropped)', format: 'letterbox', frame: [480, 206], best: [959, 411], dropped: true, help: 'Dropped for now (the user, 2026-11-29): SagaLib still shows it, the editor no longer offers it.' }
]

const FORMAT_SIZE: Record<VisualFormat, [number, number]> = {
  standard: [480, 300], square: [300, 300], portrait: [320, 480], letterbox: [480, 206], banner: [BANNER_WIDTH, 300], column: [480, COLUMN_HEIGHT], strip: [STRIP_WIDTH, 130], free: [300, 300]
}

/** The pick a visual's format and size are (`custom` when its own width/height differ from every pick). */
export function pickOf(v: Pick<VisualDef, 'format' | 'width' | 'height'>): FormatPick | null {
  const f = v.format ?? 'standard'
  const cands = FORMAT_PICKS.filter((p) => p.format === f)
  if (f === 'banner') {
    if (v.width) return null
    return cands.find((p) => p.height === (v.height ?? 300)) ?? null
  }
  if (f === 'free') return cands[0] ?? null
  if (f === 'portrait') {
    if (!v.width && !v.height) return cands[0]
    return cands.find((p) => p.width === v.width && p.height === v.height) ?? (v.width === 320 && v.height === 480 ? cands[0] : null)
  }
  if (!v.width && !v.height) return cands[0] ?? null
  const own = FORMAT_SIZE[f]
  return v.width === own[0] && v.height === own[1] ? cands[0] ?? null : null
}

/** Sets a visual's format and size to a pick (its own width/height replaced). */
export function applyPick(v: VisualDef, pickId: string): void {
  const p = FORMAT_PICKS.find((x) => x.id === pickId)
  if (!p) return
  if (p.format === 'free') { const [w, h] = v.image || v.layers?.length ? frameSize(v) : p.frame; v.format = 'free'; v.width = v.width ?? w; v.height = v.height ?? h; delete v.bannerText; delete v.align; delete v.widenText; delete v.clearText; return }
  v.format = p.format
  if (p.width) v.width = p.width; else delete v.width
  if (p.height) v.height = p.height; else delete v.height
  if (p.format !== 'banner') delete v.bannerText
}

/** The visual's frame in UI pixels (its own width/height, else the format's). */
export function frameSize(v: Pick<VisualDef, 'format' | 'width' | 'height'>): [number, number] {
  const own = FORMAT_SIZE[v.format ?? 'standard'] ?? FORMAT_SIZE.standard
  if (v.format === 'banner') return [v.width ? Math.min(v.width, BANNER_WIDTH) : BANNER_WIDTH, v.height || 300]
  return [v.width || own[0], v.height || own[1]]
}

/**
 * The width a visual's layer sizes are measured against (SagaLib's designWidth): its own width, the
 * format's, or 0 (banner, strip: whatever it is drawn at, so layers are in screen pixels).
 */
export function designWidth(v: Pick<VisualDef, 'format' | 'width'>): number {
  if (v.width) return v.width
  const f = v.format ?? 'standard'
  return f === 'banner' || f === 'strip' ? 0 : FORMAT_SIZE[f][0]
}

/** Where the format goes in the dialog (SagaLib Formats.place). */
export const formatPlace = (f: VisualFormat | undefined): 'visual' | 'banner' | 'column' | 'text' =>
  f === 'banner' ? 'banner' : f === 'column' ? 'column' : f === 'strip' ? 'text' : 'visual'

/** The room a picture narrower than the 480 column leaves (what widenText gives the text). */
export function freedWidth(v: Pick<VisualDef, 'format' | 'width'>): number {
  if (v.format === 'free') return 0
  const place = formatPlace(v.format)
  if (place !== 'visual' && place !== 'column') return 0
  return Math.max(0, 480 - (v.width || FORMAT_SIZE[v.format ?? 'standard'][0]))
}

// ---------------------------------------------------------------- image references

export type ImageRef =
  | { kind: 'illustration'; category: string; key: string }
  | { kind: 'file'; path: string }
  | { kind: 'person'; id: string }
  | { kind: 'item'; id: string }
  | { kind: 'ship'; id: string }
  | { kind: 'visual'; id: string }
  | { kind: 'crop'; original: string; crop: string }
  /** Dynamic visuals: an image set's entry ("set:<id>/<key>", the key often {$memory}). */
  | { kind: 'set'; set: string; key: string }
  /** Dynamic visuals: a reference read from memory ({$key} in it, e.g. a portrait path a plugin wrote). */
  | { kind: 'memory'; ref: string }
  | { kind: 'empty' }

/**
 * An image reference as SagaLib reads it: `category:key` (settings.json graphics), a path (has a
 * `/`), `person:<id>`, `item:<id>`, `ship:<variant or hull>`, or a bare illustration key. `visuals`
 * (optional) lets a bare id that names a visual count as one (cards, menus, SF_Layer).
 * The editor's own `crop:<original>/<crop>` (Images › Original) is written out as a SagaLib view
 * (`file#x,y,w,h`) by Export.
 */
export function parseImageRef(ref: string | undefined, visuals?: Set<string>): ImageRef {
  const r = (ref ?? '').trim()
  if (!r) return { kind: 'empty' }
  if (r.startsWith('crop:')) {
    const rest = r.slice(5), i = rest.lastIndexOf('/')
    return i > 0 ? { kind: 'crop', original: rest.slice(0, i), crop: rest.slice(i + 1) } : { kind: 'crop', original: rest, crop: '' }
  }
  if (r.startsWith('set:')) {
    const rest = r.slice(4), i = rest.indexOf('/')
    return i > 0 ? { kind: 'set', set: rest.slice(0, i), key: rest.slice(i + 1) } : { kind: 'set', set: rest, key: '' }
  }
  if (/\{\$[A-Za-z0-9_.]+(:[A-Za-z]+)?\}/.test(r)) return { kind: 'memory', ref: r }
  if (r.includes('/')) return { kind: 'file', path: r }
  const i = r.indexOf(':')
  if (i > 0) {
    const pre = r.slice(0, i), rest = r.slice(i + 1)
    if (pre === 'person') return { kind: 'person', id: rest }
    if (pre === 'item') return { kind: 'item', id: rest }
    if (pre === 'ship') return { kind: 'ship', id: rest }
    return { kind: 'illustration', category: pre, key: rest }
  }
  if (visuals?.has(r)) return { kind: 'visual', id: r }
  return { kind: 'illustration', category: 'illustrations', key: r }
}

export function refText(r: ImageRef): string {
  switch (r.kind) {
    case 'illustration': return r.category === 'illustrations' ? `illustrations:${r.key}` : `${r.category}:${r.key}`
    case 'file': return r.path
    case 'person': case 'item': case 'ship': return `${r.kind}:${r.id}`
    case 'visual': return r.id
    case 'crop': return `crop:${r.original}/${r.crop}`
    case 'set': return `set:${r.set}/${r.key}`
    case 'memory': return r.ref
    default: return ''
  }
}

/** The images a look shows (`image` then `images`). */
export const lookImages = (l: VisualLook): string[] => [...(l.image?.trim() ? [l.image.trim()] : []), ...(l.images ?? []).filter((x) => x?.trim())]

/** Every image reference of a visual: the background's and the layers'. */
export function visualRefs(v: VisualDef): string[] {
  return [...lookImages(v), ...(v.layers ?? []).flatMap(layerImages)]
}

/** A layer's images: its look's, and a gauge's fill and empty images. */
export const layerImages = (l: VisualLayer): string[] => [...lookImages(l), ...[l.fillImage, l.emptyImage].filter((x): x is string => !!x?.trim()).map((x) => x.trim())]

/** File paths (images loaded by path) of the mod's visuals (for the Check mod's file check and image uses). */
export function visualFiles(m: Pick<ModModel, 'visuals'> & { quests?: QuestPlan[] }): string[] {
  const out = new Set<string>()
  for (const v of m.visuals ?? []) if (!v.inactive) for (const r of visualRefs(v)) { const p = parseImageRef(r); if (p.kind === 'file') out.add(p.path) }
  // #99: the pictures of card sets (cards, a reveal's back and deck)
  for (const u of cardImageUses((m.quests ?? []).filter((q) => !q.inactive))) { const p = parseImageRef(u.get()); if (p.kind === 'file') out.add(p.path) }
  return [...out]
}

// ---------------------------------------------------------------- layers: depth and size

/** A layer's parallax (0 = it doesn't move). */
export const layerDepth = (l: VisualLayer): number => l.parallax ?? 0

/**
 * Layers out of depth order: SagaLib draws them in the order listed, back to front, and with the
 * default `camera` style the nearer a layer the larger its parallax. So a layer with a smaller
 * parallax than one before it (or, in camera style, than the background) is drawn in front of
 * something that moves as if nearer. Returns the indexes of the layers that break the order.
 */
export function depthOrderBreaks(v: VisualDef): number[] {
  const out: number[] = []
  const ls = v.layers ?? []
  let max = v.parallaxStyle === 'pivot' ? 0 : (v.parallax ?? 0)
  ls.forEach((l, i) => {
    const d = layerDepth(l)
    // still layers (lights, a sign at 0) aren't part of the depth order
    if (d === 0) return
    if (d < max) out.push(i)
    else max = d
  })
  return out
}

/** The layers ordered back to front by parallax (stable: equal depths keep their order; still layers keep their place among their neighbours as far as possible). */
export function sortByDepth(layers: VisualLayer[]): VisualLayer[] {
  return layers.map((l, i) => ({ l, i })).sort((a, b) => layerDepth(a.l) - layerDepth(b.l) || a.i - b.i).map((x) => x.l)
}

/**
 * The size a layer must have to cover the whole frame while it moves: the frame plus its parallax
 * on every side (SagaLib moves a layer by its parallax at full shift).
 */
export const coverSize = (frame: [number, number], parallax: number): [number, number] => [Math.ceil(frame[0] + 2 * parallax), Math.ceil(frame[1] + 2 * parallax)]

/** A layer's drawn size in the visual's own pixels (its width/height, else the image's), times its scale. */
export function layerSize(l: VisualLayer, img: { w: number; h: number } | null): [number, number] | null {
  const anim = l.animation
  const cw = img && anim?.type === 'sheet' ? img.w / Math.max(1, anim.columns ?? 1) : img?.w
  const ch = img && anim?.type === 'sheet' ? img.h / Math.max(1, anim.rows ?? 1) : img?.h
  const w = l.width || cw, h = l.height || ch
  if (!w || !h) return null
  const s = l.scale ?? 1
  return [w * s, h * s]
}

/** The frame size layer sizes are measured in (the design width's box; banner and strip: the frame in UI pixels). */
export function layerFrame(v: VisualDef): [number, number] {
  const f = frameSize(v)
  const dw = designWidth(v)
  if (!dw) return f
  return [dw, f[1] * (dw / f[0])]
}

/**
 * Whether a layer is meant to fill the frame: centred, at least 90% of the frame both ways. Such a
 * layer must be its parallax larger than the frame on every side, or its edge shows when it moves.
 */
export function isFullFrame(v: VisualDef, l: VisualLayer, size: [number, number] | null): boolean {
  if (!size) return false
  const fr = layerFrame(v)
  const centred = (l.anchor ?? 'center') === 'center' && Math.abs((l.x ?? 0.5) - 0.5) < 0.05 && Math.abs((l.y ?? 0.5) - 0.5) < 0.05
  return centred && size[0] >= fr[0] * 0.9 && size[1] >= fr[1] * 0.9
}

/** A full-frame layer too small for its parallax: [needed w, needed h], or null when it is fine (or not full-frame). */
export function coverShortfall(v: VisualDef, l: VisualLayer, size: [number, number] | null): [number, number] | null {
  if (!size || !isFullFrame(v, l, size)) return null
  const need = coverSize(layerFrame(v), layerDepth(l))
  return size[0] + 0.5 < need[0] || size[1] + 0.5 < need[1] ? need : null
}

/**
 * Sizes a layer to cover the frame plus its parallax with the image's shape kept (centred), as
 * "Fit to the frame" does. `img`: the image's (or sheet cell's) size.
 */
export function fitLayerToFrame(v: VisualDef, l: VisualLayer, img: { w: number; h: number }): void {
  const need = coverSize(layerFrame(v), layerDepth(l))
  const s = Math.max(need[0] / img.w, need[1] / img.h)
  l.width = Math.ceil(img.w * s)
  l.height = Math.ceil(img.h * s)
  l.x = 0.5
  l.y = 0.5
  delete l.anchor
  delete l.scale
}

/** The depth a focus names: a number, "background" (the visual's parallax) or a layer's id; NaN if none. */
export function depthOf(v: VisualDef, target: string | number | undefined): number {
  if (target == null || target === '') return NaN
  if (typeof target === 'number') return target
  if (target === 'background') return v.parallax ?? 0
  const l = (v.layers ?? []).find((x) => x.id === target)
  if (l) return layerDepth(l)
  const n = Number(target)
  return Number.isFinite(n) ? n : NaN
}

/** SagaLib's depthBlur: `perUnit` pixels for each unit of parallax away from the focus, at most `max`, plus the part's own blur. */
export function depthBlur(focus: number, depth: number, perUnit: number, max: number, extra = 0): number {
  const b = Math.max(0, extra)
  if (!Number.isFinite(focus)) return b
  return b + Math.min(Math.max(0, max), Math.max(0, perUnit) * Math.abs(depth - focus))
}

/** SagaLib's followBlur: the blur at mouse position m (−1..1) cross-faded between the two neighbouring follow points. */
export function followBlur(m: number, xs: number[], depths: number[], depth: number, perUnit: number, max: number): number {
  const n = xs.length
  if (!n) return 0
  if (n === 1 || m <= xs[0]) return depthBlur(depths[0], depth, perUnit, max)
  if (m >= xs[n - 1]) return depthBlur(depths[n - 1], depth, perUnit, max)
  for (let i = 0; i < n - 1; i++) {
    if (m > xs[i + 1]) continue
    const span = xs[i + 1] - xs[i]
    const t = span <= 0 ? 1 : (m - xs[i]) / span
    const a = depthBlur(depths[i], depth, perUnit, max), b = depthBlur(depths[i + 1], depth, perUnit, max)
    return a + (b - a) * t
  }
  return depthBlur(depths[n - 1], depth, perUnit, max)
}

/** The follow points as SagaLib sorts and reads them: [xs, depths] (points whose focus names nothing are left out). */
export function followPoints(v: VisualDef): [number[], number[]] {
  const pts = (v.depthOfField?.follow ?? []).map((p) => [Math.max(-1, Math.min(1, p.x)), depthOf(v, p.focus)] as [number, number]).filter((p) => Number.isFinite(p[1])).sort((a, b) => a[0] - b[0])
  return [pts.map((p) => p[0]), pts.map((p) => p[1])]
}

// ---------------------------------------------------------------- animation timing (SagaLib core/Anim)

export function animFrame(t: number, fps: number, count: number, loop: string | undefined): number {
  if (count <= 1 || fps <= 0) return 0
  const n = Math.floor(Math.max(0, t) * fps)
  if (loop === 'once') return Math.min(n, count - 1)
  if (loop === 'pingpong') { const period = 2 * (count - 1); const p = n % period; return p < count ? p : period - p }
  return n % count
}
export function sheetCell(f: number, cols: number, rows: number): [number, number, number, number] {
  cols = Math.max(1, cols); rows = Math.max(1, rows)
  const c = f % cols, r = Math.floor(f / cols) % rows
  return [c / cols, r / rows, (c + 1) / cols, (r + 1) / rows]
}
export function pingPong(t: number, seconds: number): number {
  if (seconds <= 0) return 0
  const p = (Math.max(0, t) % (2 * seconds)) / seconds
  const x = p <= 1 ? p : 2 - p
  return x * x * (3 - 2 * x)
}
export function slide(t: number, hold: number, fade: number, count: number, once: boolean): [number, number, number] {
  if (count <= 1) return [0, 0, 0]
  hold = Math.max(0, hold); fade = Math.max(0, fade)
  const step = hold + fade
  if (step <= 0) return [0, 0, 0]
  const n = Math.floor(Math.max(0, t) / step)
  if (once && n >= count - 1) return [count - 1, count - 1, 0]
  const into = Math.max(0, t) - n * step
  const mix = into <= hold || fade <= 0 ? 0 : (into - hold) / fade
  return [n % count, (n + 1) % count, Math.min(1, mix)]
}
/** The number of frames an animation has (SagaLib Look.frameCount). */
export function frameCount(l: VisualLook): number {
  const a = l.animation
  if (a?.type === 'sheet') return a.frames && a.frames > 0 ? a.frames : Math.max(1, a.columns ?? 1) * Math.max(1, a.rows ?? 1)
  if (a?.type === 'frames' || a?.type === 'slideshow') return lookImages(l).length
  return 1
}

// ---------------------------------------------------------------- colours

/** A visual colour as [r,g,b,a] 0–255, or null. */
export function rgbaOf(c: VisualColor | undefined): [number, number, number, number] | null {
  if (c == null) return null
  if (Array.isArray(c)) return c.length >= 3 ? [c[0], c[1], c[2], c[3] ?? 255] : null
  const m = /^#?([0-9a-f]{6})([0-9a-f]{2})?$/i.exec(c.trim())
  if (!m) return null
  const n = parseInt(m[1], 16)
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255, m[2] ? parseInt(m[2], 16) : 255]
}
export const hexOf = (c: VisualColor | undefined): string => { const r = rgbaOf(c); return r ? `#${r.slice(0, 3).map((x) => x.toString(16).padStart(2, '0')).join('')}` : '#ffffff' }
/** What frame "tint" alone gives (SagaLib MEMORY_TINT). */
export const MEMORY_TINT: [number, number, number, number] = [225, 205, 165, 255]

/** The frame's values as SagaLib works them out from `frame` names and exact keys. */
export function frameValues(v: VisualDef): { radius: number; soft: number; border: number; tint: [number, number, number, number] | null } {
  const names = Array.isArray(v.frame) ? v.frame : v.frame ? [v.frame] : []
  let radius = 0, soft = 0, border = 0
  let tint = rgbaOf(v.tint)
  for (const n of names) {
    if (n === 'rounded') radius = 16
    else if (n === 'soft') soft = 24
    else if (n === 'border') border = 2
    else if (n === 'tint' && !tint) tint = [...MEMORY_TINT]
  }
  return { radius: v.radius ?? radius, soft: v.soft ?? soft, border: v.border ?? border, tint }
}
/** Whether a frame name is on. */
export const hasFrame = (v: VisualDef, name: string): boolean => (Array.isArray(v.frame) ? v.frame.includes(name) : v.frame === name)
export function setFrame(v: VisualDef, name: string, on: boolean): void {
  const cur = new Set(Array.isArray(v.frame) ? v.frame : v.frame ? [v.frame] : [])
  if (on) cur.add(name); else cur.delete(name)
  cur.delete('plain')
  const list = FRAMES.filter((f) => cur.has(f))
  if (!list.length) delete v.frame
  else v.frame = list.length === 1 ? list[0] : [...list]
  // an exact value only belongs to a frame that is on
  if (!on && name === 'rounded') delete v.radius
  if (!on && name === 'soft') delete v.soft
  if (!on && name === 'border') { delete v.border; delete v.borderColor }
}

// ---------------------------------------------------------------- new visuals, users, export

export function newVisual(id: string, name: string, pickId = 'standard'): VisualDef {
  const v: VisualDef = { id, name, image: '' }
  applyPick(v, pickId)
  if (v.format === 'standard') delete v.format
  return v
}

/** Where the mod uses a visual: dialog nodes (the picture, an inline visual, SF_Layer / SF_Focus) and script lines. */
export function visualUsers(m: Pick<ModModel, 'quests'>, id: string): { quest: QuestPlan; node: DialogNode; how: string }[] {
  const out: { quest: QuestPlan; node: DialogNode; how: string }[] = []
  const re = new RegExp(`\\bSF_(Visual|Show visual|Layer|Focus|OptionPicture\\s+\\S+|Cards)\\s+${id.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(\\s|$)`)
  for (const q of m.quests) for (const n of q.nodes) {
    if (n.type !== 'dialog') continue
    if (n.visual.kind === 'visual' && n.visual.visual === id) out.push({ quest: q, node: n, how: 'the picture' })
    for (const d of n.displays) if ((d.kind === 'visual' || d.kind === 'layer' || d.kind === 'focus') && d.visual === id) out.push({ quest: q, node: n, how: d.kind === 'visual' ? 'in the text' : d.kind === 'layer' ? `layer ${d.layer}` : 'focus' })
    if (n.script.some((l) => re.test(l))) out.push({ quest: q, node: n, how: 'a script line' })
    // #99: a card's picture, a hover that swaps one of its layers
    if (n.cards) for (const o of cardOptions(n)) {
      if (o.card?.image?.trim() === id) out.push({ quest: q, node: n, how: 'a card' })
      if (o.card?.hover?.visual === id) out.push({ quest: q, node: n, how: "a card's hover" })
    }
  }
  return out
}

/** Whether the mod has visuals to export (SagaLib 1.5). */
export const hasVisuals = (m: Pick<ModModel, 'visuals'> & { imageSets?: ImageSetDef[] }): boolean => (m.visuals ?? []).some((v) => !v.inactive) || !!m.imageSets?.length

/** Whether the mod's dialog uses visuals (SF_Visual and the rest: SagaLib 1.5). */
export function usesVisualCommands(m: Pick<ModModel, 'quests'>): boolean {
  // #100: an Open menu node (SF_Menu)
  return m.quests.some((q) => !q.inactive && q.nodes.some((n) => n.type === 'menu' || n.type === 'dialog' && (n.visual.kind === 'visual' || !!n.pages || !!n.cards || !!(n.layout && n.layout.preset !== 'keep') || !!n.layout?.font || !!n.layout?.static || !!n.clearText || n.options.some((o) => !!o.picture?.image) || n.displays.some((d) => d.kind === 'visual' || d.kind === 'layer' || d.kind === 'focus') || n.script.some((l) => /^\s*SF_(Visual|Layer|Focus|ClearText|Layout|Cards|OptionPicture|Pages|Menu)\b|^\s*SF_Show\s+visual\b/.test(l)))))
}

const clean = <T extends object>(o: T): T => {
  const out: Record<string, unknown> = {}
  for (const [k, v] of Object.entries(o as Record<string, unknown>)) {
    if (v === undefined || v === null || v === '') continue
    if (Array.isArray(v) && !v.length) continue
    out[k] = v
  }
  return out as T
}
const cleanAnim = (a: VisualAnimation | undefined) => (a && a.type !== 'none' ? clean({ ...a }) : undefined)
/** How Export writes an image reference (the editor's `crop:` ones become SagaLib views); unchanged by default. */
export type RefResolver = (ref: string) => string
const same: RefResolver = (r) => r
const cleanLook = <T extends VisualLook>(l: T, res: RefResolver = same): T => {
  const one = l.image?.trim()
  return clean({ ...l, image: one ? res(one) : undefined, images: (l.images ?? []).map((x) => x.trim()).filter(Boolean).map(res), animation: cleanAnim(l.animation) })
}

/** A visual as SagaLib reads it (editor-only fields left out, empty values dropped; `res` writes crops as views). */
export function runtimeVisual(v: VisualDef, res: RefResolver = same): Record<string, unknown> {
  const { name: _n, notes: _o, inactive: _i, preview: _p, layers, depthOfField, ...rest } = v
  const img = (x: string | undefined) => (x?.trim() ? res(x.trim()) : undefined)
  const ls = (layers ?? []).map((l) => cleanLook({ ...l, fillImage: img(l.fillImage), emptyImage: img(l.emptyImage) }, res))
  const dof = depthOfField ? clean({ ...depthOfField, follow: (depthOfField.follow ?? []).filter((p) => p.focus !== '' && p.focus != null) }) : undefined
  return clean({ ...cleanLook({ ...rest }, res), format: rest.format === 'standard' ? undefined : rest.format, widenText: rest.widenText || undefined, layers: ls, depthOfField: dof && Object.keys(dof).length ? dof : undefined })
}

/** The runtime file's path for the mod (one file holds every visual of the mod). */
export const visualsFile = (modId: string): string => `${VISUALS_DIR}/${modId}_visuals.json`

/**
 * `gate`: shared plugins (SagaLib 1.5): a visual's modsWith / modsWithout / modsAny (it nests another
 * mod's visual or shows its image set, that mod optional): SagaLib leaves it out when they don't hold.
 */
export function visualsRuntime(m: Pick<ModModel, 'visuals'> & { imageSets?: ImageSetDef[] }, res: RefResolver = same, gate: (id: string) => Record<string, unknown> = () => ({})): Record<string, unknown> {
  const sets = (m.imageSets ?? []).map((s) => ({ id: s.id, images: Object.fromEntries(Object.entries(s.images).filter(([, r]) => r?.trim()).map(([k, r]) => [k, res(r.trim())])) }))
  return { format: 1, ...(sets.length ? { imageSets: sets } : {}), visuals: (m.visuals ?? []).filter((v) => !v.inactive).map((v) => ({ ...runtimeVisual(v, res), ...gate(v.id) })) }
}

/**
 * A crop (or every crop of an original, `crop` undefined) renamed on Images › Original: the visuals
 * showing it and SF_Layer swaps to it follow. Returns how many references changed.
 */
export function renameCropUses(m: Pick<ModModel, 'visuals' | 'quests'>, original: string, crop: string | undefined, toOriginal: string, toCrop?: string): number {
  let n = 0
  const map = (r: string): string => {
    const p = parseImageRef(r)
    if (p.kind !== 'crop' || p.original !== original || (crop !== undefined && p.crop !== crop)) return r
    n++
    return `crop:${toOriginal}/${toCrop ?? p.crop}`
  }
  const look = (l: VisualLook) => { if (l.image) l.image = map(l.image); if (l.images) l.images = l.images.map(map) }
  for (const v of m.visuals ?? []) { look(v); for (const l of v.layers ?? []) look(l) }
  for (const q of m.quests) for (const node of q.nodes) {
    if (node.type !== 'dialog') continue
    for (const d of node.displays) if (d.kind === 'layer' && d.to) d.to = map(d.to)
  }
  // #99: card sets' pictures
  for (const u of cardImageUses(m.quests)) { const r = u.get(); const x = map(r); if (x !== r) u.set(x) }
  return n
}

/** The crops (`original/crop`) the mod's visuals show. */
export function visualCrops(m: Pick<ModModel, 'visuals'>): { visual: string; original: string; crop: string }[] {
  const out: { visual: string; original: string; crop: string }[] = []
  for (const v of m.visuals ?? []) for (const r of visualRefs(v)) { const p = parseImageRef(r); if (p.kind === 'crop') out.push({ visual: v.id, original: p.original, crop: p.crop }) }
  return out
}

/** The visual a reference in a node points at, if the mod has it. */
export const visualById = (m: Pick<ModModel, 'visuals'>, id: string): VisualDef | undefined => (m.visuals ?? []).find((v) => v.id === id)

/** #97: an Action's "Add to a number" (SF_Add, SagaLib 1.5) anywhere in the mod's quests. */
export function usesAddOp(m: Pick<ModModel, 'quests'>): boolean {
  return m.quests.some((q) => !q.inactive && q.nodes.some((n) => (n.type === 'action' && n.ops.some((o) => o.op === 'add' || o.op === 'clearText' || (o.op === 'line' && /^\s*SF_Add\b/.test(o.line)))) || (n.type === 'dialog' && n.script.some((l) => /^\s*SF_Add\b/.test(l)))))
}

/** Shared plugins (2026-12-14): the mod's visuals, then other installed mods' (index.sagaVisuals) it may show or nest. */
export const visualsWithShared = (own: VisualDef[] | undefined, shared: { def: VisualDef }[] | undefined): VisualDef[] =>
  [...(own ?? []), ...(shared ?? []).filter((x) => !(own ?? []).some((o) => o.id === x.def.id)).map((x) => x.def)]

/**
 * Shared plugins: credit rows (IMAGE_CREDITS.csv: file, original, source, author, licence, permission)
 * for the images of other mods' visuals and image sets the mod's visuals nest or show. Referenced,
 * never copied: the game loads them from that mod's folder.
 */
export function referencedImageCredits(
  m: Pick<ModModel, 'visuals'> & { imageSets?: ImageSetDef[] },
  shared: { visuals?: { def: VisualDef; from: string; fromName: string }[]; sets?: (ImageSetDef & { from: string; fromName: string })[] },
  authorOf: (mod: string) => string | undefined
): string[][] {
  const own = new Set((m.visuals ?? []).map((v) => v.id))
  const ownSets = new Set((m.imageSets ?? []).map((s) => s.id))
  const files = new Map<string, { from: string; fromName: string; users: Set<string> }>()
  const note = (path: string, from: string, fromName: string, user: string) => {
    const p = path.includes('#') ? path.slice(0, path.lastIndexOf('#')) : path
    if (!p.includes('/') || /\{\$/.test(p)) return
    const e = files.get(p) ?? { from, fromName, users: new Set<string>() }
    e.users.add(user)
    files.set(p, e)
  }
  const setImages = (id: string, user: string) => {
    if (ownSets.has(id)) return
    const s = shared.sets?.find((x) => x.id === id)
    if (s) for (const r of Object.values(s.images)) note(r, s.from, s.fromName, user)
  }
  const refsOf = (x: VisualDef): string[] => [...lookImages(x), ...(x.layers ?? []).flatMap((l) => [...lookImages(l), l.fillImage ?? '', l.emptyImage ?? ''])].filter(Boolean)
  const seen = new Set<string>()
  const walk = (x: VisualDef, user: string, sharedFrom: { from: string; fromName: string } | null, depth: number) => {
    if (depth > 4 || seen.has(`${user}|${x.id}`)) return
    seen.add(`${user}|${x.id}`)
    for (const r of refsOf(x)) {
      const set = /^set:([^/]+)/.exec(r.trim())?.[1]
      if (set) setImages(set, user)
      else if (sharedFrom) note(r.trim(), sharedFrom.from, sharedFrom.fromName, user)
    }
    for (const l of x.layers ?? []) {
      if (!l.visual) continue
      const inner = own.has(l.visual) ? (m.visuals ?? []).find((v) => v.id === l.visual) : undefined
      const sh = inner ? undefined : shared.visuals?.find((v) => v.def.id === l.visual)
      if (inner) walk(inner, user, sharedFrom, depth + 1)
      else if (sh) walk(sh.def, user, { from: sh.from, fromName: sh.fromName }, depth + 1)
    }
  }
  for (const v of m.visuals ?? []) if (!v.inactive) walk(v, v.id, null, 0)
  return [...files.entries()].sort((a, b) => a[0].localeCompare(b[0])).map(([p, e]) => [
    `(referenced) ${p}`, p, e.fromName, authorOf(e.from) || 'unknown', '', `referenced from ${e.fromName} (${e.from}), not copied; shown by ${[...e.users].sort().join(' ')}`
  ])
}
