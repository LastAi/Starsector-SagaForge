/**
 * #97 (user, 2026-12-02): a free-shape crop has no format, so no screen size of its own to measure a
 * sharpness against. Instead it lists where it is used, with how sharp it is in each place: its drawn
 * size there in UI pixels, read from the visual's Default scenario (which image a {$key} or a set picks,
 * which args a nested visual gets). Reactions and animations that scale an image for a moment (pop, bump,
 * a pan's zoom) are left out: the size it rests at is what counts.
 *
 * Sizes follow the preview (visuals/draw.ts) and SagaLib: a visual's layers are measured in its design
 * width's pixels; a nested visual is drawn whole in its layer's rectangle; a background covers (or is
 * contained in) the frame, zoomed by its parallax.
 */
import { detailOf, type ImageCrop, type ImageOriginal } from './originals'
import { argMemory, fillTokens, hasTokens, liveNumber, mapMemory, showAll, type LiveMemory } from './vislive'
import { defaultOf } from './visdefaults'
import {
  MAX_NESTING, designWidth, frameSize, isNestedLayer, layerImages, layerSize, lookImages, parseImageRef,
  type ImageSetDef, type VisualDef, type VisualLayer
} from './visuals'
import type { QuestPlan } from './model'
import { cardImageUses, cardOptions, cardPictureSize, cardSetId } from './cards'
import { menuImageBoxes } from './menus'

export interface CropUse {
  /** The visual drawn on screen (the outermost one). */
  visual: string
  /** Where, for the list: "97 the bar › officer", "ctl_table › seat 2 › portrait (set faces)". */
  where: string
  /** Its drawn size in UI pixels. */
  drawn: [number, number]
  /** Sized by the image itself (the layer has no width or height): its sharpness follows the file. */
  natural?: boolean
  /** Not shown in the Default scenario: a show condition, or a layer hidden until SF_Layer shows it. */
  hidden?: boolean
}

interface Placement { path: string[]; top: string; /** UI pixels per pixel of the visual's own (design width). */ k: number; mem: LiveMemory; depth: number; /** Hidden in Default on the way here. */ hidden: boolean }

type Model = { visuals?: VisualDef[]; imageSets?: ImageSetDef[]; /** #99: card sets on Dialog nodes draw pictures too. */ quests?: QuestPlan[]; /** #100: menus draw pictures too. */ menus?: import('./menus').MenuDef[] }

/**
 * Every place the crop `original/crop` is drawn, with its drawn size, for a file of `stored` pixels
 * (the crop's built slice, or its pixels on the original when nothing is built).
 */
export function cropUses(m: Model, original: string, crop: string, stored: [number, number]): CropUse[] {
  const vs = (m.visuals ?? []).filter((v) => !v.inactive)
  const find = (id: string) => vs.find((v) => v.id === id)
  const label = (v: VisualDef) => v.name || v.id
  const out: CropUse[] = []
  const [sw, sh] = stored
  if (sw <= 0 || sh <= 0) return out

  /** The refs a reference stands for here: itself, a set's entries, a {$key} filled from Default. */
  const resolve = (ref: string, mem: LiveMemory): { ref: string; via?: string }[] => {
    let r = ref.trim()
    const p0 = parseImageRef(r)
    if (p0.kind === 'set') {
      const set = (m.imageSets ?? []).find((s) => s.id === p0.set)
      if (!set) return []
      // a key read from memory can be any of them (a deck: every card is drawn at that size)
      if (hasTokens(p0.key)) return Object.entries(set.images).map(([k, x]) => ({ ref: x, via: `set ${set.name || set.id}: ${k}` }))
      const x = set.images[p0.key]
      return x ? [{ ref: x, via: `set ${set.name || set.id}` }] : []
    }
    if (hasTokens(r)) r = fillTokens(r, mem)
    return [{ ref: r }]
  }
  const isIt = (ref: string) => { const p = parseImageRef(ref); return p.kind === 'crop' && p.original === original && p.crop === crop }

  const visit = (v: VisualDef, at: Placement) => {
    const [fw, fh] = frameSize(v)
    const dw = designWidth(v) || fw
    // the frame in UI pixels
    const bw = fw * (at.k * dw / fw), bh = fh * (at.k * dw / fw)
    const name = at.path.join(' › ')
    for (const r of lookImages(v)) for (const x of resolve(r, at.mem)) {
      if (!isIt(x.ref)) continue
      const fit = v.fit ?? 'cover'
      let w = bw, h = bh
      if (fit !== 'stretch') { const s = fit === 'contain' ? Math.min(bw / sw, bh / sh) : Math.max(bw / sw, bh / sh); w = sw * s; h = sh * s }
      // a moving background is zoomed in just enough to hide its edges
      const pz = (v.parallax ?? 0) > 0 ? 1 + (2 * (v.parallax ?? 0) * at.k) / Math.max(1, Math.min(bw, bh)) : 1
      out.push({ visual: at.top, where: `${name} › background${x.via ? ` (${x.via})` : ''}`, drawn: [w * pz, h * pz] })
    }
    ;(v.layers ?? []).forEach((l: VisualLayer, i) => {
      const lname = l.id || `layer ${i + 1}`
      const hidden = at.hidden || !!l.hidden || !showAll(l.show, at.mem)
      if (isNestedLayer(l)) {
        const inner = l.visual ? find(l.visual) : undefined
        if (!inner || at.depth >= MAX_NESTING || at.path.length > MAX_NESTING + 1) return
        const nat = frameSize(inner)
        let lw: number
        if (l.width) lw = l.width
        else if (l.height) lw = (l.height * nat[0]) / nat[1]
        else lw = nat[0]
        const uiW = lw * (l.scale ?? 1) * at.k
        const innerDw = designWidth(inner) || nat[0]
        visit(inner, { path: [...at.path, `${lname} (${label(inner)})`], top: at.top, k: uiW / innerDw, mem: argMemory(at.mem, l.args), depth: at.depth + 1, hidden })
        return
      }
      for (const r of layerImages(l)) for (const x of resolve(r, at.mem)) {
        if (!isIt(x.ref)) continue
        const s = layerSize(l, { w: sw, h: sh })
        if (!s) continue
        // a grow read from memory (#97), as the Default scenario has it
        const g0 = l.grow == null ? 1 : liveNumber(l.grow, at.mem)
        const g = Number.isFinite(g0) && g0 > 0 ? g0 : 1
        out.push({ visual: at.top, where: `${name} › ${lname}${x.via ? ` (${x.via})` : ''}`, drawn: [s[0] * at.k * g, s[1] * at.k * g], natural: !l.width && !l.height, ...(hidden ? { hidden } : {}) })
      }
    })
  }

  for (const v of vs) {
    // a free visual is only drawn inside others: it is reached through them
    if (v.format === 'free') continue
    const [fw] = frameSize(v)
    const dw = designWidth(v)
    visit(v, { path: [label(v)], top: v.id, k: dw ? fw / dw : 1, mem: mapMemory(defaultOf(v) ?? {}), depth: 0, hidden: false })
  }
  // #99: card sets: each picture at its card's picture size (a visual on a card is drawn whole in it)
  for (const u of cardImageUses((m.quests ?? []).filter((q) => !q.inactive))) {
    const nc = u.node.cards!
    const [pw, ph] = cardPictureSize(nc, cardOptions(u.node).length)
    const where = `${u.quest.title || u.quest.id} › ${u.node.title || u.node.id} › ${u.label}`
    const ref = u.get().trim()
    const v = find(ref)
    if (v && u.what === 'card') {
      const [fw] = frameSize(v)
      visit(v, { path: [where, label(v)], top: v.id, k: pw / (designWidth(v) || fw), mem: mapMemory(defaultOf(v) ?? {}), depth: 1, hidden: false })
      continue
    }
    if (!isIt(ref)) continue
    const fit = nc.style === 'icons' ? 'contain' : nc.fit ?? 'cover'
    let w = pw, h = ph
    if (fit !== 'stretch') { const k = fit === 'contain' ? Math.min(pw / sw, ph / sh) : Math.max(pw / sw, ph / sh); w = sw * k; h = sh * k }
    out.push({ visual: cardSetId(u.quest, u.node), where, drawn: [w, h] })
  }
  // #100: menus: the exchange's picture, offer icons and page pictures, stretched to their box (TooltipMakerAPI.addImage)
  for (const md of (m.menus ?? []).filter((x) => !x.inactive)) for (const u of menuImageBoxes(md)) {
    const v = find(u.ref)
    if (v) { const [fw] = frameSize(v); visit(v, { path: [u.where, label(v)], top: v.id, k: u.box[0] / (designWidth(v) || fw), mem: mapMemory(defaultOf(v) ?? {}), depth: 1, hidden: false }); continue }
    if (isIt(u.ref)) out.push({ visual: md.id, where: u.where, drawn: u.box })
  }
  return out
}

/** A use's sharpness: the stored pixels against its drawn size (1.00 = the base illustration). */
export const useDetail = (stored: [number, number], u: CropUse): number => detailOf(stored[0], stored[1], u.drawn[0], u.drawn[1])

// ---------------------------------------------------------------- a free crop's file sized for its uses

type WithOriginals = Model & { originals?: ImageOriginal[] }

/**
 * The size (UI pixels, the crop's proportions) a free crop's file is made for: its largest use's
 * drawn area (user, 2026-12-02: "size a free crop's file from its uses"). Uses drawn at the file's own
 * size (a layer with no width or height) don't count: they follow the file. Null with no sized use.
 */
export function useScreen(m: Model, original: string, c: ImageCrop): { w: number; h: number; use: CropUse } | null {
  if (c.w <= 0 || c.h <= 0) return null
  let best: CropUse | null = null
  for (const u of cropUses(m, original, c.id, [c.w, c.h])) if (!u.natural && (!best || u.drawn[0] * u.drawn[1] > best.drawn[0] * best.drawn[1])) best = u
  if (!best) return null
  const w = Math.max(16, Math.round(Math.sqrt((best.drawn[0] * best.drawn[1] * c.w) / c.h)))
  return { w, h: Math.round((w * c.h) / c.w), use: best }
}

/** One original with its free crops (those without their own "Stored for") sized for their uses. */
export function sizedOriginal(m: Model, o: ImageOriginal): ImageOriginal {
  let changed = false
  const crops = o.crops.map((c) => {
    if (c.shape || c.screenW) return c
    const s = useScreen(m, o.id, c)
    if (!s) return c
    changed = true
    return { ...c, screenW: s.w }
  })
  return changed ? { ...o, crops } : o
}

/** The originals as Export builds them: each free crop sized for its largest use (unless it has its own size). */
export function sizedOriginals(m: WithOriginals): ImageOriginal[] {
  return (m.originals ?? []).map((o) => sizedOriginal(m, o))
}
