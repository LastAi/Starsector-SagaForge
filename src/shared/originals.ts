/**
 * Originals, crops and batches (docs/IMAGES-PLAN.md, the user's decisions of 2026-11-30).
 *
 * - An **original** is a source image: a file of the mod in sagaforge/originals (the author's own, or
 *   copied with permission), or a game image used where it is (vanilla's or another mod's: never
 *   copied, never saved as a new file, not even a part of it).
 * - A **crop** is a rectangle on an original with a shape, the size it is shown at on screen (UI
 *   pixels) and the sharpness it should have. Visuals will point at crops, not at files.
 * - A **batch** is one image file Export builds from an original: the bounding box around some crops
 *   ("box"), or the crops packed side by side ("pack"). Each crop is a slice of its batch's file.
 *
 * Sharpness ("detail") is image pixels per UI pixel by area, against the base illustration (819 × 512
 * in 480 × 300 = 1.00), measured on what is shown. The game stores every texture rounded up to powers
 * of two, 4 bytes a pixel. Everything here is pure; the pixels are in imagebuild.ts.
 */
import { BASE, pot, texture, fmtMb } from './visualsizes'
import { FORMAT_PICKS } from './visuals'

export const ORIGINALS_PLAN = 'sagaforge/originals.json'
/** Where Export writes the built batch files. */
export const BUILT_FOLDER = 'graphics/sagaforge'
/** The credits record Export writes (the user's rule: every image used, with its source and author). */
export const CREDITS_FILE = 'IMAGE_CREDITS.csv'
export const CREDITS_HEAD = '# Image credits, written by Saga Forge on Export from sagaforge/originals.json: edit them there.'
/** Bumped when the build's pixels change for the same inputs (every built file is then rebuilt). */
export const BUILD_VERSION = 1
/** Pixels of padding around each packed crop (repeated edge pixels), so scaling and blur don't bleed. */
export const PACK_PAD = 2
/** The largest texture side Export writes; over 4096 some graphics cards fail. */
export const MAX_SIDE = 8192
export const WARN_SIDE = 4096
/** Up to this many crops every grouping is tried; above, pairs are merged greedily. */
const EXACT_GROUPING = 7

const BASE_DETAIL = (BASE.w * BASE.h) / (BASE.fw * BASE.fh)

export interface Rect { x: number; y: number; w: number; h: number }

export interface ImageCredit {
  /** The author's own image (default), or from vanilla / another mod. */
  own?: boolean
  author?: string
  /** Where it comes from: "Starsector" for vanilla, a mod's name, a website… */
  source?: string
  /** The source mod's id (vanilla: starsector-core), for the dependency check. */
  sourceMod?: string
  licence?: string
  /** "I have permission": a copy (or part of one) of someone else's image may be saved as a file. */
  permission?: boolean
  permissionNote?: string
}

export interface ImageCrop {
  id: string
  /** On the original, in its pixels. */
  x: number; y: number; w: number; h: number
  /** A visual format pick (FORMAT_PICKS id) the crop is shaped for, or absent for a free shape. */
  shape?: string
  /** The size it is shown at, in UI pixels (a free shape's; a pick's comes from the pick). */
  screenW?: number
  /** The sharpness to store it at (default: the shape's chosen size, 1.00 for a free shape). */
  detail?: number
  /** Extra room around it, in UI pixels, to nudge it later without a rebuild. */
  slack?: number
  /** The parallax it will move with (UI pixels): the zoom that hides the edges needs that much more on each side. */
  parallax?: number
  notes?: string
}

export interface ImageBatch {
  /** The file's name part after the original's id. */
  id: string
  crops: string[]
  mode: 'box' | 'pack'
  /** The whole original (at the highest scale its crops want), so any crop can move anywhere without a rebuild. */
  whole?: boolean
}

export interface ImageOriginal {
  /** With the mod's prefix (ilab_bar). */
  id: string
  name?: string
  /** A file of the mod (sagaforge/originals/…). */
  file?: string
  /** A game image used where it is: its game path and the source that has it. Never copied. */
  ref?: { path: string; source: string }
  /** The size the crops were made on, and the file's checksum then. */
  w: number
  h: number
  hash?: string
  credit: ImageCredit
  crops: ImageCrop[]
  /** The author's own grouping; absent = the suggestion (re-made as crops change). */
  batches?: ImageBatch[]
  notes?: string
}

/** What the project knows about an original's file on disk now (read when the mod loads). */
export interface OriginalFileInfo { w: number; h: number; hash: string }

// ---------------------------------------------------------------- shapes and sharpness

export interface CropShape { id: string; label: string; screen: [number, number]; best?: [number, number] }
/**
 * The shapes a crop can take: the visual formats (letterbox only while used). Not N (free, inside
 * visuals): its size is the author's, so a crop for it is a free shape ("free" is the editor's value
 * for that, which the N pick's id would shadow; user, 2026-12-02).
 */
export const CROP_SHAPES: CropShape[] = FORMAT_PICKS.filter((p) => !p.dropped && p.id !== 'free').map((p) => ({ id: p.id, label: `${p.letter} ${p.label}`, screen: p.frame, best: p.best }))
export function shapeOf(id: string | undefined): CropShape | undefined {
  const p = id && id !== 'free' ? FORMAT_PICKS.find((x) => x.id === id) : undefined
  return p ? { id: p.id, label: `${p.letter} ${p.label}`, screen: p.frame, best: p.best } : undefined
}

/** Detail of w × h image pixels shown in sw × sh UI pixels (1.00 = the base illustration). */
export const detailOf = (w: number, h: number, sw: number, sh: number): number => (sw > 0 && sh > 0 ? (w * h) / (sw * sh) / BASE_DETAIL : 0)

/** Vanilla's illustrations' detail: 480 × 300 files in 480 × 300 frames, one image pixel per UI pixel (about 0.34). */
export const PIXEL_DETAIL = 1 / BASE_DETAIL

/** A detail's grade: 'good' at the base illustration (Saga Forge's target floor, 1.00) or sharper, 'low' below vanilla's (0.34), 'mid' between. */
export const detailGrade = (d: number): 'good' | 'mid' | 'low' => (d >= 0.995 ? 'good' : d >= PIXEL_DETAIL - 0.005 ? 'mid' : 'low')

/** What a detail's colour means (the tooltip). */
export const detailTip = (d: number): string => ({
  good: 'At or above Saga Forge’s target (1.00: 819 × 512 in a 480 × 300 frame).',
  mid: 'Below the target (1.00), but at least as sharp as vanilla’s illustrations (0.34: 480 × 300 in 480 × 300).',
  low: 'Softer than vanilla’s illustrations (0.34): under one image pixel per UI pixel, so the game stretches it.'
})[detailGrade(d)]

/** The crop's screen size in UI pixels: its shape's, or its own width with the crop's proportions. */
export function screenOf(c: ImageCrop): [number, number] {
  const s = shapeOf(c.shape)
  if (s) return s.screen
  const sw = c.screenW && c.screenW > 0 ? c.screenW : 480
  return [sw, c.w > 0 ? Math.round((sw * c.h) / c.w) : sw]
}

/** The sharpness the crop asks for: its own, else its shape's chosen size's, else 1.00. */
export function targetDetail(c: ImageCrop): number {
  if (c.detail && c.detail > 0) return c.detail
  const s = shapeOf(c.shape)
  if (s?.best) return detailOf(s.best[0], s.best[1], s.screen[0], s.screen[1])
  return 1
}

/** Image pixels the crop wants per original pixel (> 1: the original hasn't enough). */
export function wantedScale(c: ImageCrop): number {
  const [sw, sh] = screenOf(c)
  if (c.w <= 0 || c.h <= 0) return 1
  return Math.sqrt((targetDetail(c) * BASE_DETAIL * sw * sh) / (c.w * c.h))
}

/** The part of the original a crop needs: the crop plus its slack and parallax room, inside the image. */
export function regionOf(c: ImageCrop, o: Pick<ImageOriginal, 'w' | 'h'>): Rect {
  const [sw, sh] = screenOf(c)
  const m = Math.max(0, (c.slack ?? 0) + (c.parallax ?? 0))
  const mx = sw > 0 ? (m * c.w) / sw : 0, my = sh > 0 ? (m * c.h) / sh : 0
  const x0 = Math.max(0, Math.floor(c.x - mx)), y0 = Math.max(0, Math.floor(c.y - my))
  const x1 = Math.min(o.w, Math.ceil(c.x + c.w + mx)), y1 = Math.min(o.h, Math.ceil(c.y + c.h + my))
  return { x: x0, y: y0, w: Math.max(1, x1 - x0), h: Math.max(1, y1 - y0) }
}

/** The crop doesn't lie inside the original (it was made on another size, or moved off it). */
export const cropOutside = (c: Rect, o: Pick<ImageOriginal, 'w' | 'h'>): boolean => c.x < -0.5 || c.y < -0.5 || c.x + c.w > o.w + 0.5 || c.y + c.h > o.h + 0.5 || c.w < 1 || c.h < 1

/** A crop of a shape, as large as fits, centred on the original. */
export function newCrop(o: Pick<ImageOriginal, 'w' | 'h' | 'crops'>, shape: string | undefined, id?: string): ImageCrop {
  const s = shapeOf(shape)
  const aspect = s ? s.screen[0] / s.screen[1] : o.w / o.h
  let w = o.w, h = o.w / aspect
  if (h > o.h) { h = o.h; w = h * aspect }
  const base = s ? s.id : 'crop'
  let cid = id ?? base
  for (let n = 2; o.crops.some((c) => c.id === cid); n++) cid = `${base}${n}`
  // a free crop's file follows its uses (Images › Original, Stored for) until it is given its own size
  return { id: cid, x: Math.round((o.w - w) / 2), y: Math.round((o.h - h) / 2), w: Math.round(w), h: Math.round(h), ...(s ? { shape: s.id } : {}) }
}

/** The crop's proportions follow its shape (after a resize): keeps its centre. */
export function fitShape(c: ImageCrop, o: Pick<ImageOriginal, 'w' | 'h'>): ImageCrop {
  const s = shapeOf(c.shape)
  if (!s) return c
  const aspect = s.screen[0] / s.screen[1]
  const cx = c.x + c.w / 2, cy = c.y + c.h / 2
  let w = Math.min(c.w, o.w), h = w / aspect
  if (h > o.h) { h = o.h; w = h * aspect }
  const x = Math.min(Math.max(0, cx - w / 2), o.w - w), y = Math.min(Math.max(0, cy - h / 2), o.h - h)
  return { ...c, x: Math.round(x), y: Math.round(y), w: Math.round(w), h: Math.round(h) }
}

// ---------------------------------------------------------------- batches and costs

/** Where a crop lands in its batch file: the crop itself (without its room) in the file's pixels. */
export interface Slice { crop: string; rect: Rect; region: Rect; scale: number; detail: number; wanted: number }

export interface BatchLayout {
  id: string
  mode: 'box' | 'pack'
  crops: string[]
  /** The file's size (not rounded). */
  w: number
  h: number
  tex: { texW: number; texH: number; mb: number; waste: number }
  /** Each part copied from the original: from `src` (original pixels) to `dst` (file pixels). */
  parts: { crop: string; src: Rect; dst: Rect }[]
  slices: Slice[]
}

/** A crop's own scale in a batch: what it wants, never above the original's own pixels. */
const capped = (k: number) => Math.min(1, k)

/** One box: the bounding box around the crops' regions, at the highest scale any of them wants. */
export function boxLayout(o: ImageOriginal, crops: ImageCrop[], id: string, whole = false): BatchLayout {
  const regions = crops.map((c) => regionOf(c, o))
  if (whole) regions.push({ x: 0, y: 0, w: o.w, h: o.h })
  const x0 = Math.min(...regions.map((r) => r.x)), y0 = Math.min(...regions.map((r) => r.y))
  const x1 = Math.max(...regions.map((r) => r.x + r.w)), y1 = Math.max(...regions.map((r) => r.y + r.h))
  const k = capped(Math.max(...crops.map(wantedScale)))
  const w = Math.max(1, Math.round((x1 - x0) * k)), h = Math.max(1, Math.round((y1 - y0) * k))
  const kx = w / (x1 - x0), ky = h / (y1 - y0)
  const slices = crops.map((c, i): Slice => {
    const [sw, sh] = screenOf(c)
    const rect = { x: (c.x - x0) * kx, y: (c.y - y0) * ky, w: c.w * kx, h: c.h * ky }
    const r = regions[i]
    return { crop: c.id, rect, region: { x: (r.x - x0) * kx, y: (r.y - y0) * ky, w: r.w * kx, h: r.h * ky }, scale: k, detail: detailOf(rect.w, rect.h, sw, sh), wanted: targetDetail(c) }
  })
  return { id, mode: 'box', crops: crops.map((c) => c.id), w, h, tex: texture(w, h), parts: [{ crop: crops.map((c) => c.id).join('+'), src: { x: x0, y: y0, w: x1 - x0, h: y1 - y0 }, dst: { x: 0, y: 0, w, h } }], slices }
}

/**
 * Shelf-pack rectangles into a w × h area, tallest first. Returns each one's top-left (by input index)
 * and the extent used, or null when they don't fit.
 */
export function shelfPack(rects: { w: number; h: number }[], W: number, H: number): { at: { x: number; y: number }[]; usedW: number; usedH: number } | null {
  const order = rects.map((r, i) => i).sort((a, b) => rects[b].h - rects[a].h || rects[b].w - rects[a].w)
  const at: { x: number; y: number }[] = new Array(rects.length)
  let x = 0, y = 0, shelf = 0, usedW = 0
  for (const i of order) {
    const r = rects[i]
    if (r.w > W) return null
    if (x + r.w > W) { y += shelf; x = 0; shelf = 0 }
    if (y + r.h > H) return null
    at[i] = { x, y }
    x += r.w; shelf = Math.max(shelf, r.h); usedW = Math.max(usedW, x)
  }
  return { at, usedW, usedH: y + shelf }
}

/**
 * Rectangles side by side in the smallest power-of-two area that holds them (squarer on a tie), with
 * 2 × PACK_PAD pixels between neighbours (each part's edge is repeated into that gap) and none at the
 * file's own edges, so a 512-wide part still fits a 512 texture. Returns each top-left and the size used.
 */
export function packRects(sizes: { w: number; h: number }[]): { at: { x: number; y: number }[]; w: number; h: number } {
  const GAP = 2 * PACK_PAD
  const padded = sizes.map((s) => ({ w: s.w + GAP, h: s.h + GAP }))
  const ws: number[] = [], hs: number[] = []
  for (let p = pot(Math.max(...sizes.map((s) => s.w), 1)); p <= MAX_SIDE * 2; p *= 2) ws.push(p)
  for (let p = pot(Math.max(...sizes.map((s) => s.h), 1)); p <= MAX_SIDE * 2; p *= 2) hs.push(p)
  const tries = ws.flatMap((W) => hs.map((H) => ({ W, H }))).sort((a, b) => a.W * a.H - b.W * b.H || Math.abs(Math.log2(a.W / a.H)) - Math.abs(Math.log2(b.W / b.H)))
  for (const t of tries) {
    const fit = shelfPack(padded, t.W + GAP, t.H + GAP)
    if (fit) return { at: fit.at, w: Math.max(1, fit.usedW - GAP), h: Math.max(1, fit.usedH - GAP) }
  }
  // too large for any texture: in a row (Problems reports the size)
  let x = 0
  const at = sizes.map((s) => { const p = { x, y: 0 }; x += s.w + GAP; return p })
  return { at, w: x - GAP, h: Math.max(...sizes.map((s) => s.h)) }
}

/** Crops packed side by side, each at its own scale, with gaps between them; the smallest power-of-two area that holds them. */
export function packLayout(o: ImageOriginal, crops: ImageCrop[], id: string): BatchLayout {
  const regions = crops.map((c) => regionOf(c, o))
  const ks = crops.map((c) => capped(wantedScale(c)))
  const sizes = regions.map((r, i) => ({ w: Math.max(1, Math.round(r.w * ks[i])), h: Math.max(1, Math.round(r.h * ks[i])) }))
  const fit = packRects(sizes)
  const parts: BatchLayout['parts'] = []
  const slices: Slice[] = []
  crops.forEach((c, i) => {
    const r = regions[i], s = sizes[i], at = fit.at[i]
    const dst = { x: at.x, y: at.y, w: s.w, h: s.h }
    parts.push({ crop: c.id, src: r, dst })
    const kx = s.w / r.w, ky = s.h / r.h
    const [sw, sh] = screenOf(c)
    const rect = { x: dst.x + (c.x - r.x) * kx, y: dst.y + (c.y - r.y) * ky, w: c.w * kx, h: c.h * ky }
    slices.push({ crop: c.id, rect, region: dst, scale: ks[i], detail: detailOf(rect.w, rect.h, sw, sh), wanted: targetDetail(c) })
  })
  return { id, mode: 'pack', crops: crops.map((c) => c.id), w: fit.w, h: fit.h, tex: texture(fit.w, fit.h), parts, slices }
}

/** A batch's file name part: its one crop's id, or the crops' ids joined (long lists shortened). */
export function batchName(cropIds: string[]): string {
  if (cropIds.length <= 3) return cropIds.join('_')
  return `${cropIds[0]}_and_${cropIds.length - 1}`
}

/** The cheaper of box and pack for a group of crops (box on a tie: one simple rectangle). */
export function bestLayout(o: ImageOriginal, crops: ImageCrop[], id = batchName(crops.map((c) => c.id))): BatchLayout {
  const box = boxLayout(o, crops, id)
  if (crops.length < 2) return box
  const pack = packLayout(o, crops, id)
  return pack.tex.mb < box.tex.mb ? pack : box
}

const total = (ls: BatchLayout[]) => ls.reduce((a, l) => a + l.tex.mb, 0)

/** Every way to split n items into groups (restricted growth strings). */
function* partitions(n: number): Generator<number[][]> {
  const a = new Array(n).fill(0)
  const rec = function* (i: number, max: number): Generator<number[][]> {
    if (i === n) {
      const groups: number[][] = []
      a.forEach((g, k) => (groups[g] ??= []).push(k))
      yield groups
      return
    }
    for (let g = 0; g <= max + 1; g++) { a[i] = g; yield* rec(i + 1, Math.max(max, g)) }
  }
  if (n === 0) { yield []; return }
  a[0] = 0
  yield* rec(1, 0)
}

/**
 * The cheapest grouping of the original's crops into files: every grouping for a few crops, pairs
 * merged greedily for more. Ties: fewer files.
 */
export function suggestBatches(o: ImageOriginal): ImageBatch[] {
  const crops = o.crops
  if (!crops.length) return []
  const lay = (idx: number[]) => bestLayout(o, idx.map((i) => crops[i]))
  let best: { groups: number[][]; layouts: BatchLayout[]; mb: number } | null = null
  if (crops.length <= EXACT_GROUPING) {
    const memo = new Map<string, BatchLayout>()
    const get = (g: number[]) => { const k = g.join(','); let v = memo.get(k); if (!v) { v = lay(g); memo.set(k, v) } return v }
    for (const groups of partitions(crops.length)) {
      const layouts = groups.map(get)
      const mb = total(layouts)
      if (!best || mb < best.mb - 1e-9 || (Math.abs(mb - best.mb) < 1e-9 && groups.length < best.groups.length)) best = { groups, layouts, mb }
    }
  } else {
    let groups = crops.map((_, i) => [i])
    // merge the pair that saves the most (a merge that costs nothing still saves a file)
    for (;;) {
      let gain = -1e-9, pick: [number, number] | null = null
      for (let i = 0; i < groups.length; i++) for (let j = i + 1; j < groups.length; j++) {
        const d = lay(groups[i]).tex.mb + lay(groups[j]).tex.mb - lay([...groups[i], ...groups[j]]).tex.mb
        if (d > gain) { gain = d; pick = [i, j] }
      }
      if (!pick) break
      groups = [...groups.filter((_, k) => k !== pick![0] && k !== pick![1]), [...groups[pick[0]], ...groups[pick[1]]]]
    }
    const layouts = groups.map(lay)
    best = { groups, layouts, mb: total(layouts) }
  }
  return best!.layouts.map((l) => ({ id: l.id, crops: l.crops, mode: l.mode }))
}

/** The batches an original is built as: the author's (crops in none get a file each), else the suggestion. */
export function batchesOf(o: ImageOriginal): ImageBatch[] {
  if (!o.batches) return suggestBatches(o)
  const known = new Set(o.crops.map((c) => c.id))
  const listed = o.batches.map((b) => ({ ...b, crops: b.crops.filter((c) => known.has(c)) })).filter((b) => b.crops.length)
  const inOne = new Set(listed.flatMap((b) => b.crops))
  for (const c of o.crops) if (!inOne.has(c.id)) listed.push({ id: c.id, crops: [c.id], mode: 'box' })
  return listed
}

export function layoutOf(o: ImageOriginal, b: ImageBatch): BatchLayout {
  const crops = b.crops.map((id) => o.crops.find((c) => c.id === id)).filter((c): c is ImageCrop => !!c)
  return b.mode === 'pack' && crops.length > 1 && !b.whole ? packLayout(o, crops, b.id) : boxLayout(o, crops, b.id, !!b.whole)
}

/** The file a batch is built into. */
export const batchPath = (o: Pick<ImageOriginal, 'id'>, b: Pick<ImageBatch, 'id'>): string => `${BUILT_FOLDER}/${o.id}_${b.id}.png`

export interface CostOption { id: 'single' | 'suggested' | 'whole' | 'yours'; label: string; files: number; mb: number; layouts: BatchLayout[] }

/**
 * The costs side by side: each crop its own file, the suggestion, the whole image at the highest scale
 * any crop wants, and the author's own grouping (when there is one).
 */
export function costOptions(o: ImageOriginal): CostOption[] {
  if (!o.crops.length) return []
  const single = o.crops.map((c) => boxLayout(o, [c], c.id))
  const sugg = suggestBatches(o).map((b) => layoutOf(o, b))
  const whole = boxLayout(o, o.crops, 'whole', true)
  const out: CostOption[] = [
    { id: 'single', label: 'Each crop its own file', files: single.length, mb: total(single), layouts: single },
    { id: 'suggested', label: 'Suggested', files: sugg.length, mb: total(sugg), layouts: sugg },
    { id: 'whole', label: 'The whole image', files: 1, mb: whole.tex.mb, layouts: [whole] }
  ]
  if (o.batches) { const ls = batchesOf(o).map((b) => layoutOf(o, b)); out.push({ id: 'yours', label: 'Yours', files: ls.length, mb: total(ls), layouts: ls }) }
  return out
}

// ---------------------------------------------------------------- licensing

/** Someone else's image (vanilla's or another mod's, or marked not own). */
export const isThirdParty = (o: Pick<ImageOriginal, 'credit' | 'ref'>): boolean => !!o.ref || o.credit.own === false

/** Batch files may be built: the author's own image, or someone else's with permission. */
export const mayBuild = (o: Pick<ImageOriginal, 'credit' | 'ref' | 'file'>): boolean => !!o.file && (!isThirdParty(o) || !!o.credit.permission)

// ---------------------------------------------------------------- build jobs

export interface BuildJob {
  path: string
  original: string
  originalId: string
  w: number
  h: number
  /** Each part: from the original's pixels to the file's (`original`: another file of the mod, in a shared file). */
  parts: (BatchLayout['parts'][number] & { original?: string })[]
  pad: number
  /** Changes whenever the file's pixels would: written into the PNG, compared on the next Export. */
  key: string
}

/** FNV-1a 64 (as two 32-bit halves), hex. */
export function hashKey(s: string): string {
  let h1 = 0x811c9dc5, h2 = 0x01000193 ^ 0x5bd1e995
  for (let i = 0; i < s.length; i++) {
    const c = s.charCodeAt(i)
    h1 = Math.imul(h1 ^ c, 0x01000193) >>> 0
    h2 = Math.imul(h2 ^ c, 0x5bd1e995) >>> 0
  }
  return h1.toString(16).padStart(8, '0') + h2.toString(16).padStart(8, '0')
}

/** The files Export builds: every batch of every original that may be built and is in the mod. */
export function buildJobs(originals: ImageOriginal[], files: Record<string, OriginalFileInfo | undefined> = {}): BuildJob[] {
  const out: BuildJob[] = []
  for (const o of originals) {
    if (!mayBuild(o) || !o.crops.length) continue
    const info = files[o.file!]
    // a file missing, or crops off the image: Problems says so; nothing is built from it
    if (info === undefined && Object.keys(files).length) continue
    if (o.crops.some((c) => cropOutside(c, info ?? o))) continue
    for (const b of batchesOf(o)) {
      const l = layoutOf(o, b)
      const geo = { v: BUILD_VERSION, src: o.file, hash: info?.hash ?? o.hash ?? '', w: l.w, h: l.h, parts: l.parts.map((p) => [p.src, p.dst]), pad: l.mode === 'pack' ? PACK_PAD : 0 }
      out.push({ path: batchPath(o, b), original: o.file!, originalId: o.id, w: l.w, h: l.h, parts: l.parts, pad: geo.pad, key: hashKey(JSON.stringify(geo)) })
    }
  }
  return out
}

export interface ImageExportPlan {
  /** Files to build and write (new, or their key changed). */
  build: BuildJob[]
  /** Up to date. */
  same: BuildJob[]
  /** Built earlier, no longer wanted: removed (backed up). */
  remove: string[]
  /** A file by hand where a batch would go: left alone, the batch isn't written. */
  blocked: string[]
}

/** What Export does with the built images: compare the wanted files with what is in graphics/sagaforge. */
export function imageExportPlan(jobs: BuildJob[], built: { path: string; stamp: string | null }[]): ImageExportPlan {
  const have = new Map(built.map((b) => [b.path, b.stamp]))
  const want = new Set(jobs.map((j) => j.path))
  const out: ImageExportPlan = { build: [], same: [], remove: [], blocked: [] }
  for (const j of jobs) {
    if (!have.has(j.path)) out.build.push(j)
    else if (have.get(j.path) === null) out.blocked.push(j.path)
    else if (have.get(j.path) === j.key) out.same.push(j)
    else out.build.push(j)
  }
  for (const b of built) if (b.stamp !== null && !want.has(b.path)) out.remove.push(b.path)
  return out
}

/** Where a crop is in the built files (for visuals): the file and the crop's rectangle in it. */
export function cropSlice(o: ImageOriginal, cropId: string): { path: string; rect: Rect; detail: number } | null {
  if (!o.crops.some((c) => c.id === cropId)) return null
  if (!mayBuild(o)) {
    // used where it is: a slice of the game's own file
    const c = o.crops.find((x) => x.id === cropId)!
    const [sw, sh] = screenOf(c)
    return o.ref ? { path: o.ref.path, rect: { x: c.x, y: c.y, w: c.w, h: c.h }, detail: detailOf(c.w, c.h, sw, sh) } : null
  }
  for (const b of batchesOf(o)) {
    if (!b.crops.includes(cropId)) continue
    const s = layoutOf(o, b).slices.find((x) => x.crop === cropId)!
    return { path: batchPath(o, b), rect: s.rect, detail: s.detail }
  }
  return null
}

// ---------------------------------------------------------------- credits

const csvCell = (s: string) => (/[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s)

/** The credits record: one row for every file built (or game image used in place) from an original. */
export function creditsText(originals: ImageOriginal[], modName: string, modAuthor: string): string | null {
  const rows: string[][] = []
  for (const o of originals) {
    // only others' images need a credit (the user, 2026-11-30): the author's own are left out
    if (!o.crops.length || !isThirdParty(o)) continue
    const orig = o.ref ? o.ref.path : (o.file ?? '').replace(/^.*\//, '')
    const source = o.credit.source || (isThirdParty(o) ? '' : modName)
    const author = o.credit.author || (isThirdParty(o) ? '' : modAuthor)
    const perm = isThirdParty(o) ? (o.credit.permission ? `permission: ${o.credit.permissionNote || 'yes'}` : `used in place, not copied${o.credit.permissionNote ? `; ${o.credit.permissionNote}` : ''}`) : ''
    if (mayBuild(o)) for (const b of batchesOf(o)) rows.push([batchPath(o, b), orig, source, author, o.credit.licence ?? '', perm])
    else rows.push([`(in place) ${o.ref?.path ?? orig}`, orig, source, author, o.credit.licence ?? '', perm])
  }
  if (!rows.length) return null
  return [CREDITS_HEAD, 'file,original,source,author,licence,permission', ...rows.map((r) => r.map(csvCell).join(','))].join('\n') + '\n'
}

/** A credits file Saga Forge wrote (a hand-made one is left alone). */
export const isOurCredits = (text: string | undefined): boolean => !text || text.startsWith(CREDITS_HEAD)

// ---------------------------------------------------------------- the original changed on disk

export type OriginalChange = { kind: 'same' } | { kind: 'content' } | { kind: 'size'; fits: boolean; outside: string[] } | { kind: 'missing' }

/** How the file on disk differs from what the crops were made on. */
export function originalChange(o: ImageOriginal, info: OriginalFileInfo | undefined): OriginalChange {
  if (!o.file) return { kind: 'same' }
  if (!info) return { kind: 'missing' }
  if (info.w !== o.w || info.h !== o.h) {
    const outside = o.crops.filter((c) => cropOutside(c, info)).map((c) => c.id)
    return { kind: 'size', fits: !outside.length, outside }
  }
  if (o.hash && info.hash !== o.hash) return { kind: 'content' }
  return { kind: 'same' }
}

/** The file on disk has the same proportions as the one the crops were made on (a larger or smaller copy). */
export const sameProportions = (o: Pick<ImageOriginal, 'w' | 'h'>, info: Pick<OriginalFileInfo, 'w' | 'h'>): boolean =>
  o.w > 0 && o.h > 0 && Math.abs(info.w / info.h - o.w / o.h) <= 0.005 * (o.w / o.h)

/**
 * The original moved onto its new file, of the same proportions (the user, 2026-11-30: the bar picture
 * replaced by its 1376 × 768 source): every crop scaled to frame the same part, its shape kept.
 */
export function scaleToFile(o: ImageOriginal, info: OriginalFileInfo): ImageOriginal {
  const kx = info.w / o.w, ky = info.h / o.h
  const crops = o.crops.map((c) => {
    const n = { ...c, x: Math.round(c.x * kx), y: Math.round(c.y * ky), w: Math.round(c.w * kx), h: Math.round(c.h * ky) }
    // the shape stays exact; inside the image
    const s = shapeOf(c.shape)
    if (s) n.h = Math.round(n.w * s.screen[1] / s.screen[0])
    n.w = Math.min(n.w, info.w); n.h = Math.min(n.h, info.h)
    n.x = Math.min(Math.max(0, n.x), info.w - n.w); n.y = Math.min(Math.max(0, n.y), info.h - n.h)
    return n
  })
  return { ...o, w: info.w, h: info.h, hash: info.hash, crops }
}

// ---------------------------------------------------------------- hints

export interface ImageHint { level: 'error' | 'warning' | 'info'; text: string; crop?: string; batch?: string }

/** A side just over a power of two (within 6%): a little smaller halves that side's texture. */
const justOverPot = (n: number): number | null => { const p = pot(Math.round(n)) / 2; return p >= 64 && n > p && n <= p * 1.06 ? p : null }

/** The hints for an original: resolution, textures, mixed sharpness, licensing, unused. */
export function originalHints(o: ImageOriginal, info?: OriginalFileInfo): ImageHint[] {
  const out: ImageHint[] = []
  if (!o.crops.length) out.push({ level: 'info', text: 'No crops yet: nothing is built from it.' })
  if (o.file && isThirdParty(o) && !o.credit.permission) out.push({ level: 'error', text: `A copy of someone else's image${o.credit.source ? ` (${o.credit.source})` : ''} is in the mod. Saga Forge saves no copies of others' images, nor parts of them: use it where it is, or tick "I have permission".` })
  if (isThirdParty(o) && !o.credit.author) out.push({ level: 'warning', text: 'The original author is empty: the credits record needs it.' })
  const ids = new Set<string>()
  for (const c of o.crops) {
    if (ids.has(c.id)) out.push({ level: 'error', text: `Two crops are named "${c.id}".`, crop: c.id })
    ids.add(c.id)
    if (cropOutside(c, info ?? o)) { out.push({ level: 'error', text: `"${c.id}" lies outside the image.`, crop: c.id }); continue }
    const k = wantedScale(c)
    // a free shape has no screen size of its own: its sharpness is per use (Images › Original, shared/cropuses.ts)
    if (k > 1.02 && c.shape) {
      const [sw, sh] = screenOf(c)
      const d = detailOf(c.w, c.h, sw, sh)
      const vs = detailGrade(d) === 'low' ? ", softer than vanilla's illustrations (0.34)" : Math.abs(d - PIXEL_DETAIL) < 0.02 ? ", about vanilla's illustrations (0.34)" : ", sharper than vanilla's illustrations (0.34)"
      out.push({ level: 'warning', text: `"${c.id}" wants detail ${targetDetail(c).toFixed(2)}, but the original has ${Math.round(c.w)} × ${Math.round(c.h)} pixels there: it reaches ${d.toFixed(2)}${vs}. A larger crop or a larger original helps.`, crop: c.id })
    }
  }
  if (!mayBuild(o)) {
    if (o.ref && o.crops.length) out.push({ level: 'info', text: `Used where it is (${o.ref.path}): each crop is a part of the game's own file, nothing is copied.` })
    return out
  }
  for (const b of batchesOf(o)) {
    const l = layoutOf(o, b)
    const name = batchPath(o, b).replace(/^.*\//, '')
    if (Math.max(l.w, l.h) > MAX_SIDE) out.push({ level: 'error', text: `${name} would be ${l.w} × ${l.h}: over ${MAX_SIDE} on a side. Split it, or lower the crops' detail.`, batch: b.id })
    else if (Math.max(l.tex.texW, l.tex.texH) > WARN_SIDE) out.push({ level: 'warning', text: `${name} takes a ${l.tex.texW} × ${l.tex.texH} texture (${fmtMb(l.tex.mb)}): over ${WARN_SIDE}, which some graphics cards can't load.`, batch: b.id })
    for (const [side, n] of [['wide', l.w], ['high', l.h]] as const) {
      const p = justOverPot(n)
      if (p) out.push({ level: 'warning', text: `${name} is ${Math.round(n)} ${side}, just over ${p}: its texture doubles for ${Math.round(n - p)} pixels. Shrinking it to ${p} (a little less detail) would halve its memory.`, batch: b.id })
    }
    if (l.mode === 'box' && l.slices.length > 1) {
      const lo = l.slices.reduce((a, s) => (s.detail / s.wanted > a.detail / a.wanted ? s : a))
      // only worth saying when splitting it off (or packing) would really take less memory
      if (lo.detail > lo.wanted * 1.6) {
        const crops = b.crops.map((cid) => o.crops.find((c) => c.id === cid)!).filter(Boolean)
        const rest = crops.filter((c) => c.id !== lo.crop), alone = crops.find((c) => c.id === lo.crop)!
        const split = boxLayout(o, rest, 'x').tex.mb + boxLayout(o, [alone], 'y').tex.mb
        const packed = packLayout(o, crops, 'z').tex.mb
        const better = Math.min(split, packed)
        if (better < l.tex.mb - 1e-9) out.push({ level: 'info', text: `In ${name}, "${lo.crop}" is stored at detail ${lo.detail.toFixed(2)} (it wants ${lo.wanted.toFixed(2)}) because a sharper crop shares the box. ${packed <= split ? 'Packing them' : 'A file of its own'} would take ${fmtMb(better)} instead of ${fmtMb(l.tex.mb)}.`, batch: b.id })
      }
    }
  }
  return out
}

/** Text for a layout: "1980 × 496 → 2048 × 512, 4 MB (3% unused)". */
export const layoutText = (l: Pick<BatchLayout, 'w' | 'h' | 'tex'>): string => `${Math.round(l.w)} × ${Math.round(l.h)} → ${l.tex.texW} × ${l.tex.texH}, ${fmtMb(l.tex.mb)} (${Math.round(l.tex.waste * 100)}% unused)`

/** Video memory of everything built for the mod (files stay loaded for the session once shown). */
export const modImageMb = (originals: ImageOriginal[]): number => originals.filter(mayBuild).reduce((a, o) => a + batchesOf(o).reduce((b, x) => b + layoutOf(o, x).tex.mb, 0), 0)

// ---------------------------------------------------------------- image sizes from file headers

/** Width and height from a PNG, JPEG, GIF or WebP file's header (null when unknown). */
export function imageDims(b: Uint8Array): { w: number; h: number } | null {
  const u32 = (i: number) => ((b[i] << 24) | (b[i + 1] << 16) | (b[i + 2] << 8) | b[i + 3]) >>> 0
  if (b.length > 24 && b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47) return { w: u32(16), h: u32(20) }
  if (b.length > 10 && b[0] === 0x47 && b[1] === 0x49 && b[2] === 0x46) return { w: b[6] | (b[7] << 8), h: b[8] | (b[9] << 8) }
  if (b.length > 4 && b[0] === 0xff && b[1] === 0xd8) {
    let i = 2
    while (i + 9 < b.length) {
      if (b[i] !== 0xff) { i++; continue }
      const m = b[i + 1]
      if (m === 0xd8 || m === 0x01 || (m >= 0xd0 && m <= 0xd7)) { i += 2; continue }
      const len = (b[i + 2] << 8) | b[i + 3]
      if (m >= 0xc0 && m <= 0xcf && m !== 0xc4 && m !== 0xc8 && m !== 0xcc) return { h: (b[i + 5] << 8) | b[i + 6], w: (b[i + 7] << 8) | b[i + 8] }
      i += 2 + len
    }
    return null
  }
  if (b.length > 30 && b[0] === 0x52 && b[1] === 0x49 && b[8] === 0x57 && b[9] === 0x45) {
    const tag = String.fromCharCode(b[12], b[13], b[14], b[15])
    if (tag === 'VP8X') return { w: 1 + (b[24] | (b[25] << 8) | (b[26] << 16)), h: 1 + (b[27] | (b[28] << 8) | (b[29] << 16)) }
    if (tag === 'VP8 ') return { w: (b[26] | (b[27] << 8)) & 0x3fff, h: (b[28] | (b[29] << 8)) & 0x3fff }
    if (tag === 'VP8L') { const v = b[21] | (b[22] << 8) | (b[23] << 16) | (b[24] << 24); return { w: (v & 0x3fff) + 1, h: ((v >> 14) & 0x3fff) + 1 } }
  }
  return null
}

/** A new original record for a file of the mod (the author's own by default). */
export function newOriginal(id: string, file: string, dims: { w: number; h: number }, hash: string, credit: ImageCredit): ImageOriginal {
  return { id, file, w: dims.w, h: dims.h, hash, credit, crops: [] }
}

export const originalById = (list: ImageOriginal[] | undefined, id: string): ImageOriginal | undefined => list?.find((o) => o.id === id)

/** #97 M6: a sheet cut into a grid (a deck of cards, icons): what the grid tool asks. */
export interface GridSpec {
  cols: number
  rows: number
  /** The sheet's border before the first cell and after the last, in the original's pixels. */
  left?: number; top?: number; right?: number; bottom?: number
  /** Room between cells. */
  gapX?: number; gapY?: number
  /** The crops' names in reading order (left to right, top to bottom); the rest are <prefix><n>. */
  names?: string[]
  prefix?: string
  /** The cells' own size (UI pixels, their width); absent: each file follows its uses (Stored for). */
  screenW?: number
  /** Skip cells after this many (a sheet with empty places at the end). */
  count?: number
}

/** The grid's cells as crops (free shapes), named as asked; names the original has already get a number. */
export function gridCrops(o: Pick<ImageOriginal, 'w' | 'h' | 'crops'>, g: GridSpec): ImageCrop[] {
  const cols = Math.max(1, Math.floor(g.cols)), rows = Math.max(1, Math.floor(g.rows))
  const l = g.left ?? 0, t = g.top ?? 0, gx = g.gapX ?? 0, gy = g.gapY ?? 0
  const cw = (o.w - l - (g.right ?? 0) - gx * (cols - 1)) / cols
  const ch = (o.h - t - (g.bottom ?? 0) - gy * (rows - 1)) / rows
  if (cw < 1 || ch < 1) return []
  const taken = new Set(o.crops.map((c) => c.id))
  const out: ImageCrop[] = []
  const n = Math.min(cols * rows, g.count && g.count > 0 ? g.count : cols * rows)
  for (let i = 0; i < n; i++) {
    const r = Math.floor(i / cols), c = i % cols
    const want = (g.names?.[i] ?? '').trim().replace(/[^A-Za-z0-9_]+/g, '_') || `${g.prefix || 'cell'}${i + 1}`
    let id = want
    for (let k = 2; taken.has(id); k++) id = `${want}_${k}`
    taken.add(id)
    const x = Math.round(l + c * (cw + gx)), y = Math.round(t + r * (ch + gy))
    out.push({ id, x, y, w: Math.round(l + c * (cw + gx) + cw) - x, h: Math.round(t + r * (ch + gy) + ch) - y, ...(g.screenW ? { screenW: g.screenW } : {}) })
  }
  return out
}
