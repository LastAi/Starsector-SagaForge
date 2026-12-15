/**
 * #97: draws a visual on a 2D canvas the way SagaLib's ui/VisualDraw does in game: the background in
 * its frame (rounded corners, a soft edge that fades only the background, a tint), the layers over
 * it (clipped square to the box, normal or additive, each with its own animation and parallax), then
 * the border. Parallax, blur and depth of field follow the mouse position given (−1..1, y up as in
 * SagaLib). The maths is shared with SagaLib's (shared/visuals.ts ports of core/Anim, Shapes and
 * Formats), so the preview moves as the game does; the blur is the canvas's own (a Gaussian, where
 * the game uses a 40-sample disk), close enough to judge.
 */
import {
  animFrame, depthBlur, depthOf, designWidth, followBlur, followPoints, frameCount, frameSize, frameValues, isGaugeLayer, isHandLayer, isNestedLayer, isPosed, isTextLayer, layerDepth, lookImages, pingPong, rgbaOf, sheetCell, slide,
  type VisualDef, type VisualLayer, type VisualLook
} from '../../../shared/visuals'
import { changeAt, reactionsAt, type LiveLayer, type LiveVisual } from '../../../shared/visplay'
import { handTurn, planeMatrix } from '../../../shared/pose'
import { pickFont } from '../../../shared/vislive'
import { gaugeFraction, gaugeOutline, iconFills, MAX_ICONS, offsetOutline } from '../../../shared/gauge'
import { drawLine, lineHeight, textWidth, wrapText, type GameFont } from '../dialog/fontdraw'
import type { Drawable } from './refs'

export interface DrawState {
  /** Seconds since the visual appeared. */
  t: number
  /** The mouse −1..1 (x right, y up), eased: the parallax and the follow points read it. */
  mx: number
  my: number
  /** SF_Layer swaps by layer id: an image reference, a visual's id, hide, show. */
  swaps?: Record<string, string>
  /** SF_Focus: a layer id, background, a depth, mouse or off (undefined: the visual's own). */
  focus?: string
  /** The visual's live state (memory, changes, reactions; shared/visplay). None: drawn as made, nothing from memory. */
  live?: LiveVisual
  /** Inside a turned nested visual: its layers aren't clipped to its box (the game can't). */
  noClip?: boolean
  /** The editor: each top-level layer drawn records where it is (hit-testing, handles). */
  hits?: LayerHit[]
  /** The editor: layers hidden in the preview only (the layers list's eye), by index. */
  hide?: Set<number>
}

export interface DrawEnv {
  /** The image for a reference (null while loading or missing). */
  image(ref: string): Drawable | null
  /** Another visual by id (SF_Layer to a visual). */
  visual(id: string): VisualDef | undefined
  /** The border colour when the visual names none (the player's UI colour). */
  uiColor: number[]
  /** Draw a missing image as a labelled box (the editor's preview); false in the dialog mock-up. */
  labels?: boolean
  /** A game font by .fnt path (null while loading or missing: a system font stands in). */
  font?(path: string): GameFont | null
  /** The game's text colour (text layers without their own). */
  textColor?: number[]
}

interface Frame { a: number; b: number; mix: number; bright: number; zoom: number; panX: number; panY: number; cell: [number, number, number, number] | null }

function frameOf(l: VisualLook, count: number, t: number): Frame {
  const f: Frame = { a: 0, b: -1, mix: 0, bright: 1, zoom: 1, panX: 0, panY: 0, cell: null }
  const a = l.animation
  if (!a || a.type === 'none') return f
  if (a.type === 'frames') f.a = animFrame(t, a.fps ?? 8, count, a.loop)
  else if (a.type === 'sheet') f.cell = sheetCell(animFrame(t, a.fps ?? 8, frameCount(l), a.loop), a.columns ?? 1, a.rows ?? 1)
  else if (a.type === 'pan') { const p = pingPong(t, a.seconds ?? 12); f.zoom = 1 + ((a.zoom ?? 1.15) - 1) * p; f.panX = (a.x ?? 0.5) * p; f.panY = (a.y ?? 0) * p }
  else if (a.type === 'slideshow') { const s = slide(t, a.hold ?? 4, a.fade ?? 1, count, a.loop === 'once'); f.a = s[0]; f.b = s[1]; f.mix = s[2] }
  else if (a.type === 'pulse') f.bright = 1 - Math.min(1, a.depth ?? 0.25) * (0.5 - 0.5 * Math.cos((Math.PI * 2 * t) / (a.seconds ?? 2)))
  return f
}

const clamp = (v: number, lo: number, hi: number) => (v < lo ? lo : v > hi ? hi : v)

/** SagaLib Shapes.region: the part of the image shown, as fractions (u0, v0, u1, v1; v from the top). */
function region(fit: string | undefined, iw: number, ih: number, bw: number, bh: number, zoom: number, panX: number, panY: number): [number, number, number, number] {
  let fw = 1, fh = 1
  if (fit === 'cover' && iw > 0 && ih > 0 && bw > 0 && bh > 0) { const img = iw / ih, box = bw / bh; if (img > box) fw = box / img; else fh = img / box }
  if (zoom > 1) { fw /= zoom; fh /= zoom }
  const cx = 0.5 + clamp(panX, -1, 1) * (1 - fw) / 2, cy = 0.5 + clamp(panY, -1, 1) * (1 - fh) / 2
  return [cx - fw / 2, cy - fh / 2, cx + fw / 2, cy + fh / 2]
}
/** SagaLib Shapes.shiftRegion: the region moved by (dx, dy) box pixels (y up), kept inside the image. */
function shift(r: [number, number, number, number], dx: number, dy: number, bw: number, bh: number): [number, number, number, number] {
  const uw = r[2] - r[0], vh = r[3] - r[1]
  const du = bw > 0 ? -dx * uw / bw : 0, dv = bh > 0 ? dy * vh / bh : 0
  const u0 = clamp(r[0] + du, 0, Math.max(0, 1 - uw)), v0 = clamp(r[1] + dv, 0, Math.max(0, 1 - vh))
  return [u0, v0, u0 + uw, v0 + vh]
}
const inCell = (r: [number, number, number, number], c: [number, number, number, number] | null): [number, number, number, number] => {
  if (!c) return r
  const sx = c[2] - c[0], sy = c[3] - c[1]
  return [c[0] + r[0] * sx, c[1] + r[1] * sy, c[0] + r[2] * sx, c[1] + r[3] * sy]
}
const sizeOf = (im: Drawable) => ({ w: (im as HTMLImageElement).naturalWidth || im.width, h: (im as HTMLImageElement).naturalHeight || im.height })

/** One picture: the region of the image into a rect, tinted, brightened, blurred, at an alpha. */
function blit(g: CanvasRenderingContext2D, im: Drawable, uv: [number, number, number, number], x: number, y: number, w: number, h: number, tint: number[] | null, bright: number, alpha: number, blur: number, additive: boolean) {
  const { w: iw, h: ih } = sizeOf(im)
  if (w <= 0 || h <= 0 || alpha <= 0) return
  const sx = uv[0] * iw, sy = uv[1] * ih, sw = (uv[2] - uv[0]) * iw, sh = (uv[3] - uv[1]) * ih
  if (sw <= 0 || sh <= 0) return
  const needTint = (tint && (tint[0] < 255 || tint[1] < 255 || tint[2] < 255)) || bright < 0.999
  g.save()
  g.globalAlpha *= alpha * (tint ? (tint[3] ?? 255) / 255 : 1)
  if (additive) g.globalCompositeOperation = 'lighter'
  if (blur >= 0.25) g.filter = `blur(${blur.toFixed(2)}px)`
  if (!needTint) g.drawImage(im, sx, sy, sw, sh, x, y, w, h)
  else {
    // multiply by the tint (and the pulse's brightness), keep the alpha: on a scratch canvas
    const c = document.createElement('canvas')
    c.width = Math.max(1, Math.ceil(w)); c.height = Math.max(1, Math.ceil(h))
    const s = c.getContext('2d')!
    s.drawImage(im, sx, sy, sw, sh, 0, 0, c.width, c.height)
    s.globalCompositeOperation = 'multiply'
    const t = tint ?? [255, 255, 255]
    s.fillStyle = `rgb(${Math.round(t[0] * bright)},${Math.round(t[1] * bright)},${Math.round(t[2] * bright)})`
    s.fillRect(0, 0, c.width, c.height)
    s.globalCompositeOperation = 'destination-in'
    s.drawImage(im, sx, sy, sw, sh, 0, 0, c.width, c.height)
    g.drawImage(c, x, y, w, h)
  }
  g.restore()
}

function roundRectPath(g: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  g.beginPath()
  const rr = Math.max(0, Math.min(r, w / 2, h / 2))
  if (rr > 0 && 'roundRect' in g) (g as CanvasRenderingContext2D & { roundRect: (...a: number[]) => void }).roundRect(x, y, w, h, rr)
  else g.rect(x, y, w, h)
}

/** The look a layer has now: its own, or what SF_Layer swapped in (an image or another visual's look). */
function swappedLook(l: VisualLayer, to: string | undefined, env: DrawEnv): { look: VisualLook; hidden: boolean } {
  if (!to) return { look: l, hidden: !!l.hidden }
  if (to === 'hide') return { look: l, hidden: true }
  if (to === 'show') return { look: l, hidden: false }
  const v = env.visual(to)
  if (v) return { look: { image: v.image, images: v.images, animation: v.animation, fit: l.fit, tint: v.tint ?? l.tint }, hidden: false }
  return { look: { ...l, image: to, images: [], animation: undefined }, hidden: false }
}

/** The depth-of-field blur of a part at `depth` (its parallax), plus its own blur; in the visual's pixels. */
export function blurFor(v: VisualDef, st: DrawState, depth: number, extra: number): number {
  const dof = v.depthOfField
  if (!dof) return Math.max(0, extra)
  const perUnit = dof.blur ?? 0.5, max = dof.max ?? 6
  const focus = st.focus ?? (dof.focus != null && dof.focus !== '' ? String(dof.focus) : 'mouse')
  if (focus === 'off') return Math.max(0, extra)
  const [xs, ds] = followPoints(v)
  if (focus === 'mouse') {
    if (!xs.length) return Math.max(0, extra)
    return Math.max(0, extra) + followBlur(dof.axis === 'y' ? st.my : st.mx, xs, ds, depth, perUnit, max)
  }
  return depthBlur(depthOf(v, focus), depth, perUnit, max, extra)
}

/**
 * Draws visual `v` into the box (canvas pixels, y down). `scale`: canvas pixels per UI pixel of the
 * visual's own size (the preview's zoom), so blur, borders and parallax scale with it.
 */
export function drawVisual(g: CanvasRenderingContext2D, v: VisualDef, box: { x: number; y: number; w: number; h: number }, st: DrawState, env: DrawEnv): void {
  if (box.w <= 0 || box.h <= 0) return
  const fr = frameValues(v)
  const bgImages = lookImages(v)
  const ims = bgImages.map((r) => env.image(r))
  const first = ims.find(Boolean) ?? null
  const f = frameOf(v, bgImages.length, st.t)
  let dw = box.w, dh = box.h
  if (first && v.fit === 'contain') {
    const s0 = sizeOf(first)
    const cw = f.cell ? s0.w * (f.cell[2] - f.cell[0]) : s0.w, ch = f.cell ? s0.h * (f.cell[3] - f.cell[1]) : s0.h
    const k = Math.min(box.w / cw, box.h / ch)
    dw = cw * k; dh = ch * k
  }
  const x0 = box.x + (box.w - dw) / 2, y0 = box.y + (box.h - dh) / 2
  const design = designWidth(v)
  // canvas pixels per pixel of the visual's own (banners and strips: per UI pixel of the frame, as the game's 1:1)
  const boxScale = design > 0 ? dw / design : dw / Math.max(1, frameSize(v)[0])
  // the background's parallax: zoomed in just enough to move without showing an edge
  let pz = 1, pdx = 0, pdy = 0
  if ((v.parallax ?? 0) > 0) {
    const px = (v.parallax ?? 0) * boxScale
    pz = 1 + (2 * px) / Math.max(1, Math.min(dw, dh))
    const pan = v.parallaxStyle === 'pivot' ? [st.mx, -st.my] : [-st.mx, st.my]
    pdx = -pan[0] * px; pdy = pan[1] * px
  }
  const bgBlur = blurFor(v, st, v.parallax ?? 0, v.blur ?? 0) * boxScale
  const soft = Math.min(fr.soft * boxScale, Math.min(dw, dh) / 4)
  const radius = fr.radius * boxScale
  const tint = fr.tint

  // ---- the background, in its frame (rounded; the soft edge fades only it)
  if (bgImages.length) {
    const c = document.createElement('canvas')
    c.width = Math.max(1, Math.ceil(dw)); c.height = Math.max(1, Math.ceil(dh))
    const s = c.getContext('2d')!
    const draw = (im: Drawable | null, cell: Frame['cell'], zoom: number, panX: number, panY: number, alpha: number) => {
      if (!im) return
      const sz = sizeOf(im)
      const cw = cell ? sz.w * (cell[2] - cell[0]) : sz.w, ch = cell ? sz.h * (cell[3] - cell[1]) : sz.h
      const r = shift(region(v.fit === 'cover' || v.fit == null ? 'cover' : 'stretch', cw, ch, dw, dh, zoom * pz, panX, panY), pdx, pdy, dw, dh)
      blit(s, im, inCell(r, cell), 0, 0, c.width, c.height, tint, f.bright, alpha, bgBlur, false)
    }
    draw(ims[f.a] ?? null, f.cell, f.zoom, f.panX, f.panY, 1)
    if (f.b >= 0 && f.b !== f.a && f.mix > 0) draw(ims[f.b] ?? null, null, 1, 0, 0, f.mix)
    if (!ims[f.a] && env.labels) { s.fillStyle = '#10161d'; s.fillRect(0, 0, c.width, c.height); s.fillStyle = '#6c7a89'; s.font = '12px sans-serif'; s.fillText(bgImages[f.a] ?? '', 8, 18) }
    // the frame's shape: rounded corners, and the soft edge as a blurred mask
    s.globalCompositeOperation = 'destination-in'
    if (soft > 0.5) s.filter = `blur(${(soft / 2.2).toFixed(1)}px)`
    s.fillStyle = '#000'
    if (soft > 0.5) roundRectPath(s, soft * 0.55, soft * 0.55, c.width - soft * 1.1, c.height - soft * 1.1, Math.max(0, radius - soft / 2))
    else roundRectPath(s, 0, 0, c.width, c.height, radius)
    s.fill()
    g.drawImage(c, x0, y0, dw, dh)
  }

  // ---- the layers, back to front, clipped square to the box (not inside a turned nested visual: as in game)
  g.save()
  if (!st.noClip) { g.beginPath(); g.rect(x0, y0, dw, dh); g.clip() }
  const ctx: LayerCtx = { g, v, st, env, box: { x: x0, y: y0, w: dw, h: dh }, k: boxScale, i: 0 }
  ;(v.layers ?? []).forEach((l, i) => { if (st.hide?.has(i)) return; ctx.i = i; drawLayer(ctx, l, st.live?.layers[i] ?? null) })
  g.restore()

  // ---- the border
  if (fr.border > 0) {
    const bc = rgbaOf(v.borderColor) ?? [...env.uiColor.slice(0, 3), env.uiColor[3] ?? 255]
    const b = Math.max(1, fr.border * boxScale)
    g.save()
    g.strokeStyle = `rgba(${bc[0]},${bc[1]},${bc[2]},${(bc[3] ?? 255) / 255})`
    g.lineWidth = b
    roundRectPath(g, x0 + b / 2, y0 + b / 2, dw - b, dh - b, Math.max(0, radius - b / 2))
    g.stroke()
    g.restore()
  }
}

// ---------------------------------------------------------------- layers (SagaLib ui/VisualDraw.layer)

interface LayerCtx { g: CanvasRenderingContext2D; v: VisualDef; st: DrawState; env: DrawEnv; box: { x: number; y: number; w: number; h: number }; k: number; /** The layer's index; where it was last drawn (canvas pixels), and its pose. */ i: number; last?: Rect; lastPose?: LayerHit['pose'] }
type Rect = { x: number; y: number; w: number; h: number }

const css = (c: number[] | null | undefined, alpha = 1): string => (c ? `rgba(${c[0]},${c[1]},${c[2]},${(((c[3] ?? 255) / 255) * alpha).toFixed(3)})` : 'transparent')
const NO_FX = { dx: 0, dy: 0, alpha: 1, flash: 0, hidden: false }

/** Which point of a layer sits at its x, y: fractions of its rectangle from the top-left (text: by its align). */
export function anchorOf(l: VisualLayer): [number, number] {
  const an = l.anchor ?? (isTextLayer(l) && l.align && l.align !== 'center' ? l.align : 'center')
  return [an.includes('left') ? 0 : an.includes('right') ? 1 : 0.5, an.startsWith('top') ? 0 : an.startsWith('bottom') ? 1 : 0.5]
}

/** Where a top-level layer was drawn (the editor's hit-testing): canvas pixels before turning, its rotation, the box and scale it was drawn with. */
export interface LayerHit {
  i: number; r: Rect; rotation: number; box: Rect; k: number; /** Where it sits at rest (no parallax, no reaction or slide offset). */ rest?: Rect
  /** A posed layer (#97): drawn as r transformed around the pivot by the matrix [a, b, c, d] (plane · turn · grow; canvas, y down). */
  pose?: { px: number; py: number; m: [number, number, number, number] }
}

/** A posed layer's transform now (SagaLib VisualDraw.layerLook): its pivot (canvas), its angle (degrees counter-clockwise), grow and plane. */
interface Pose { px: number; py: number; angle: number; grow: number; plane: [number, number, number, number] | null }
/** The linear part of a pose (plane · turn · grow), y down. */
export function poseMatrix(p: Pose, squeeze = 1): [number, number, number, number] {
  const t = (p.angle * Math.PI) / 180, cs = Math.cos(t), sn = Math.sin(t)
  // counter-clockwise on screen with y down: (x, y) → (x cos + y sin, −x sin + y cos)
  const r: [number, number, number, number] = [cs * squeeze * p.grow, -sn * squeeze * p.grow, sn * p.grow, cs * p.grow]
  const m = p.plane
  if (!m) return r
  return [m[0] * r[0] + m[2] * r[1], m[1] * r[0] + m[3] * r[1], m[0] * r[2] + m[2] * r[3], m[1] * r[2] + m[3] * r[3]]
}

/** A layer's rectangle (canvas pixels, y down) by its anchor (or origin), x and y, moved by (dx, dy). */
function rectOf(c: LayerCtx, l: VisualLayer, lw: number, lh: number, dx: number, dy: number): Rect {
  const [ax, ay] = l.origin && !isTextLayer(l) && !isNestedLayer(l) && !isGaugeLayer(l) ? l.origin : anchorOf(l)
  const px = c.box.x + (l.x ?? 0.5) * c.box.w + dx, py = c.box.y + (l.y ?? 0.5) * c.box.h + dy
  return { x: px - ax * lw, y: py - ay * lh, w: lw, h: lh }
}

/** Runs `fn` turned (degrees counter-clockwise, as in game), squeezed (a flip turning over) and mirrored around the rect's centre. */
function turned(g: CanvasRenderingContext2D, r: Rect, rotation: number, squeeze: number, flip: string | undefined, fn: () => void): void {
  const cx = r.x + r.w / 2, cy = r.y + r.h / 2
  g.save()
  g.translate(cx, cy)
  if (rotation) g.rotate((-rotation * Math.PI) / 180)
  g.scale(squeeze * (flip?.includes('x') ? -1 : 1), flip?.includes('y') ? -1 : 1)
  g.translate(-cx, -cy)
  try { fn() } finally { g.restore() }
}

function strokeBorder(g: CanvasRenderingContext2D, r: Rect, b: number, color: number[], alpha: number): void {
  if (b <= 0 || alpha <= 0) return
  g.save()
  g.strokeStyle = css(color, alpha)
  g.lineWidth = b
  g.strokeRect(r.x + b / 2, r.y + b / 2, r.w - b, r.h - b)
  g.restore()
}

/** One layer: its change (the old look going out, the new coming in), its reactions, its own drawing. */
function drawLayer(c: LayerCtx, l: VisualLayer, ll: LiveLayer | null): void {
  const sw = l.id ? c.st.swaps?.[l.id] : undefined
  const time = c.st.live?.time ?? c.st.t
  const fx = ll ? reactionsAt(ll, time, c.box, c.k) : NO_FX
  if (fx.hidden) return
  const alpha = (l.opacity ?? 1) * fx.alpha
  // SF_Layer tried in the preview: as made, swapped or hidden
  if (sw !== undefined) {
    const { look, hidden } = swappedLook(l, sw, c.env)
    if (!hidden) drawLook(c, l, ll, look, 'now', alpha, 1, fx.dx, fx.dy, fx.flash)
    return
  }
  let ch: number[] = [0, 1, 1, 1, 0]
  if (ll && ll.since >= 0) {
    const p = ll.fade <= 0 ? (time >= ll.since ? 1 : 0) : clamp((time - ll.since) / ll.fade, 0, 1)
    if (p < 1) {
      ch = changeAt(ll.kind, p)
      if (!ll.prevHidden && ch[0] > 0 && ch[1] > 0) drawLook(c, l, ll, l, 'prev', alpha * ch[0], ch[1], fx.dx, fx.dy, 0)
    }
  }
  const hidden = ll ? ll.hidden : !!l.hidden
  if (hidden || ch[2] <= 0 || ch[3] <= 0) return
  // a slide comes in from its offset (fractions of the box; y from the top)
  const from = l.change?.from ?? [0, -0.6]
  drawLook(c, l, ll, l, 'now', alpha * ch[2], ch[3], fx.dx + from[0] * c.box.w * ch[4], fx.dy + from[1] * c.box.h * ch[4], fx.flash)
}

function drawLook(c: LayerCtx, l: VisualLayer, ll: LiveLayer | null, look: VisualLook, which: 'now' | 'prev', alpha: number, squeeze: number, ox: number, oy: number, flash: number): void {
  if (alpha <= 0) return
  c.last = undefined
  c.lastPose = undefined
  try { drawLookAs(c, l, ll, look, which, alpha, squeeze, ox, oy, flash) } finally {
    const last = c.last as Rect | undefined
    if (which === 'now' && last && c.st.hits) {
      // where it sits at rest: without the parallax shift, a reaction's or a slide's offset
      const s = shiftOf(c, l)
      c.st.hits.push({ i: c.i, r: last, rotation: l.rotation ?? 0, box: c.box, k: c.k, rest: { ...last, x: last.x - s.dx - ox, y: last.y - s.dy - oy }, ...(c.lastPose ? { pose: c.lastPose } : {}) })
    }
  }
}

function drawLookAs(c: LayerCtx, l: VisualLayer, ll: LiveLayer | null, look: VisualLook, which: 'now' | 'prev', alpha: number, squeeze: number, ox: number, oy: number, flash: number): void {
  if (isNestedLayer(l)) drawNested(c, l, ll, alpha, squeeze, ox, oy)
  else if (isGaugeLayer(l)) drawGauge(c, l, ll, alpha, squeeze, ox, oy)
  else if (isTextLayer(l)) drawText(c, l, ll ? (which === 'prev' ? ll.prevText ?? '' : ll.text) : l.text ?? '', alpha, squeeze, ox, oy)
  else {
    const refs = ll && look === l ? (which === 'prev' ? ll.prevRefs ?? [] : ll.refs) : lookImages(look)
    drawImageLayer(c, l, ll, look, refs, alpha, squeeze, ox, oy, flash)
  }
}

/** The parallax shift of a layer (canvas pixels, y down). */
const shiftOf = (c: LayerCtx, l: VisualLayer) => ({ dx: c.st.mx * layerDepth(l) * c.k, dy: -c.st.my * layerDepth(l) * c.k })

/** A posed layer's pose now: from its live state, else as defined (its value read from no memory). */
function poseOf(c: LayerCtx, l: VisualLayer, ll: LiveLayer | null, r: Rect): Pose {
  const live = ll && c.st.live
  const turn = typeof l.turn === 'number' ? l.turn : Number(l.turn) || 0
  const handV = isHandLayer(l) ? handTurn(Number(l.value) || 0, Number(l.max ?? 12) || 0, l.start ?? 0, l.sweep ?? 360, l.points ?? 0) : 0
  const angle = live ? c.st.live!.angleNow(ll!) : (l.rotation ?? 0) + turn + handV
  const grow = live ? c.st.live!.growNow(ll!) : typeof l.grow === 'number' ? l.grow : Number(l.grow) || 1
  const o = l.origin
  return { px: o ? r.x + o[0] * r.w : r.x + r.w / 2, py: o ? r.y + o[1] * r.h : r.y + r.h / 2, angle, grow, plane: l.plane ? planeMatrix(l.plane.up, l.plane.right) : null }
}

/** Runs `fn` posed: around the pivot, laid on the plane, turned, grown, squeezed and mirrored (SagaLib VisualDraw.posed). */
function posedRun(g: CanvasRenderingContext2D, p: Pose, squeeze: number, flip: string | undefined, fn: () => void): void {
  g.save()
  g.translate(p.px, p.py)
  if (p.plane) g.transform(p.plane[0], p.plane[1], p.plane[2], p.plane[3], 0, 0)
  if (p.angle) g.rotate((-p.angle * Math.PI) / 180)
  g.scale(squeeze * p.grow * (flip?.includes('x') ? -1 : 1), p.grow * (flip?.includes('y') ? -1 : 1))
  g.translate(-p.px, -p.py)
  try { fn() } finally { g.restore() }
}

function drawImageLayer(c: LayerCtx, l: VisualLayer, ll: LiveLayer | null, look: VisualLook, refs: (string | null)[], alpha: number, squeeze: number, ox: number, oy: number, flash: number): void {
  const lims = refs.map((r) => (r ? c.env.image(r) : null))
  const lf = frameOf(look, refs.length, c.st.t)
  const im = lims[lf.a]
  if (!im) {
    if (c.env.labels && refs[lf.a] && l.width && l.height) {
      const s = shiftOf(c, l)
      const r = (c.last = rectOf(c, l, l.width * (l.scale ?? 1) * c.k, l.height * (l.scale ?? 1) * c.k, s.dx + ox, s.dy + oy))
      c.g.save(); c.g.strokeStyle = '#6c7a89'; c.g.setLineDash([4, 3]); c.g.strokeRect(r.x, r.y, r.w, r.h); c.g.restore()
    }
    return
  }
  const sz = sizeOf(im)
  const cw = lf.cell ? sz.w * (lf.cell[2] - lf.cell[0]) : sz.w, chh = lf.cell ? sz.h * (lf.cell[3] - lf.cell[1]) : sz.h
  const lw = (l.width || cw) * (l.scale ?? 1) * c.k, lh = (l.height || chh) * (l.scale ?? 1) * c.k
  const s = shiftOf(c, l)
  const r = (c.last = rectOf(c, l, lw, lh, s.dx + ox, s.dy + oy))
  const ltint = rgbaOf(look.tint ?? l.tint)
  const blur = blurFor(c.v, c.st, layerDepth(l), l.blur ?? 0) * c.k
  const fit = look.fit ?? 'stretch'
  const uv = inCell(region(fit === 'cover' ? 'cover' : 'stretch', cw, chh, lw, lh, lf.zoom, lf.panX, lf.panY), lf.cell)
  const pose = isPosed(l) ? poseOf(c, l, ll, r) : null
  if (pose) c.lastPose = { px: pose.px, py: pose.py, m: poseMatrix(pose, squeeze) }
  const run = (fn: () => void) => (pose ? posedRun(c.g, pose, squeeze, look.flip || l.flip, fn) : turned(c.g, r, l.rotation ?? 0, squeeze, look.flip || l.flip, fn))
  run(() => {
    blit(c.g, im, uv, r.x, r.y, r.w, r.h, ltint, lf.bright, alpha, blur, l.blend === 'additive')
    const imB = lf.b >= 0 && lf.b !== lf.a && lf.mix > 0 ? lims[lf.b] : null
    if (imB) blit(c.g, imB, region(fit === 'cover' ? 'cover' : 'stretch', sizeOf(imB).w, sizeOf(imB).h, lw, lh, 1, 0, 0), r.x, r.y, r.w, r.h, ltint, lf.bright, alpha * lf.mix, blur, l.blend === 'additive')
    // a flash: the same picture again, added on top
    if (flash > 0) blit(c.g, im, uv, r.x, r.y, r.w, r.h, ltint, lf.bright, alpha * flash, blur, true)
    if (l.border) strokeBorder(c.g, r, l.border * c.k, rgbaOf(l.borderColor) ?? c.env.uiColor, alpha)
  })
}

const fallbackFont = (px: number): GameFont => ({ key: 'fallback', fnt: null, pages: [], tinted: new Map(), fallback: true, css: `${Math.round(px)}px "Segoe UI", Tahoma, sans-serif` })

/**
 * A text layer (SagaLib GameText): the game's bitmap font nearest the size, scaled to it, lines
 * aligned in their box; a shadow 1.5 screen pixels down-right and an outline 1 pixel around.
 */
function drawText(c: LayerCtx, l: VisualLayer, text: string, alpha: number, squeeze: number, ox: number, oy: number): void {
  if (!text || !text.trim()) return
  const pick = pickFont(l.font, l.size ?? 21, !!l.bold)
  const font = c.env.font?.(pick.path) ?? fallbackFont(pick.fileSize)
  const g = c.g
  const k = pick.scale * (l.scale ?? 1) * c.k
  const wrapW = l.width ? l.width / pick.scale : 0
  const lines = wrapW > 0 ? wrapText(g, font, text, wrapW) : text.split('\n')
  const lh0 = lineHeight(font)
  const widths = lines.map((s) => textWidth(g, font, s))
  const w0 = wrapW > 0 ? wrapW : Math.ceil(Math.max(0, ...widths)) + 1, h0 = lh0 * lines.length
  const s = shiftOf(c, l)
  const r = (c.last = rectOf(c, l, w0 * k, h0 * k, s.dx + ox, s.dy + oy))
  const col = rgbaOf(l.color) ?? c.env.textColor ?? [230, 230, 230, 255]
  const align = l.align ?? 'center'
  turned(g, r, l.rotation ?? 0, squeeze, undefined, () => {
    g.translate(r.x, r.y)
    g.scale(k, k)
    const px = 1 / Math.max(0.01, k)
    const all = (color: number[], dx: number, dy: number) => {
      const cs = css(color)
      lines.forEach((line, i) => {
        const x = align === 'left' ? 0 : align === 'right' ? w0 - widths[i] : (w0 - widths[i]) / 2
        drawLine(g, font, line, x + dx, i * lh0 + dy, () => cs)
      })
    }
    g.globalAlpha *= alpha
    if (l.shadow) all(typeof l.shadow === 'boolean' ? [0, 0, 0, 200] : rgbaOf(l.shadow) ?? [0, 0, 0, 200], 1.5 * px, 1.5 * px)
    if (l.outline) { const oc = typeof l.outline === 'boolean' ? [0, 0, 0, 255] : rgbaOf(l.outline) ?? [0, 0, 0, 255]; for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) if (i || j) all(oc, i * px, j * px) }
    all(col, 0, 0)
  })
}

/** Points (y up, around 0) as a canvas path (y down). */
function pathOf(p: number[]): Path2D {
  const P = new Path2D()
  for (let i = 0; i < p.length; i += 2) { if (i === 0) P.moveTo(p[0], -p[1]); else P.lineTo(p[i], -p[i + 1]) }
  P.closePath()
  return P
}

/**
 * A bar or icon row (SagaLib VisualDraw.gaugeLook): each gauge's shape filled up to its fraction
 * (colour, gradient or image revealed), the rest empty (colour, image or nothing), a border.
 */
function drawGauge(c: LayerCtx, l: VisualLayer, ll: LiveLayer | null, alpha: number, squeeze: number, ox: number, oy: number): void {
  const icons = l.type === 'icons'
  const dir = l.direction ?? 'right'
  const vertical = dir === 'up' || dir === 'down'
  const sc = (l.scale ?? 1) * c.k
  const iw = (l.width ?? (icons ? 24 : 200)) * sc, ih = (l.height ?? (icons ? 24 : 16)) * sc
  const value = ll && c.st.live ? c.st.live.gaugeNow(ll) : Number(l.value) || 0
  const max = ll ? ll.gaugeMax : Number(l.max ?? (icons ? 5 : 100))
  const n = icons ? clamp(Math.ceil(max - 1e-4), 0, MAX_ICONS) : 1
  if (!n || iw <= 0 || ih <= 0) return
  const gap = (l.gap ?? 4) * sc
  const lw = icons && !vertical ? n * iw + (n - 1) * gap : iw, lh = icons && vertical ? n * ih + (n - 1) * gap : ih
  const s = shiftOf(c, l)
  const r = (c.last = rectOf(c, l, lw, lh, s.dx + ox, s.dy + oy))
  const fr = icons ? iconFills(value, n) : [gaugeFraction(value, max)]
  const outline = gaugeOutline(l.shape, iw, ih, (l.radius ?? 0) * c.k)
  const b = Math.min((l.border ?? 0) * c.k, Math.min(iw, ih) / 4)
  const inner = b > 0 ? offsetOutline(outline, -b) : outline
  const fillIm = l.fillImage ? c.env.image(l.fillImage) : null, emptyIm = l.emptyImage ? c.env.image(l.emptyImage) : null
  let fill = rgbaOf(l.fillColor) ?? (l.fillImage ? [255, 255, 255, 255] : c.env.uiColor)
  let fill2 = rgbaOf(l.fillColor2)
  if (fill2 && l.gradient === 'value') {
    const kk = gaugeFraction(value, icons ? n : max)
    fill = fill.map((x, i) => fill2![i] + (x - fill2![i]) * kk) as typeof fill
    fill2 = null
  }
  const empty = rgbaOf(l.emptyColor) ?? (l.emptyImage ? [255, 255, 255, 255] : null)
  const edge = rgbaOf(l.borderColor) ?? c.env.uiColor
  const g = c.g
  const innerP = pathOf(inner)
  const ring = new Path2D(); ring.addPath(pathOf(outline)); ring.addPath(innerP)
  // the filled part of a gauge, in its own coordinates (y down): from where the fill starts
  const part = (f: number, filled: boolean): Rect => {
    const a = filled ? 0 : f, z = filled ? f : 1
    if (dir === 'left') return { x: iw / 2 - z * iw, y: -ih / 2, w: (z - a) * iw, h: ih }
    if (dir === 'up') return { x: -iw / 2, y: ih / 2 - z * ih, w: iw, h: (z - a) * ih }
    if (dir === 'down') return { x: -iw / 2, y: -ih / 2 + a * ih, w: iw, h: (z - a) * ih }
    return { x: -iw / 2 + a * iw, y: -ih / 2, w: (z - a) * iw, h: ih }
  }
  const paint = (pr: Rect, color: number[] | null, color2: number[] | null, im: Drawable | null) => {
    if (pr.w <= 0 || pr.h <= 0 || (!color && !im)) return
    g.save()
    g.clip(innerP)
    g.beginPath(); g.rect(pr.x, pr.y, pr.w, pr.h); g.clip()
    if (im) blit(g, im, [0, 0, 1, 1], -iw / 2, -ih / 2, iw, ih, color && (color[0] < 255 || color[1] < 255 || color[2] < 255) ? color : null, 1, alpha, 0, false)
    else if (color) {
      if (color2) {
        const ends: Record<string, [number, number, number, number]> = { right: [-iw / 2, 0, iw / 2, 0], left: [iw / 2, 0, -iw / 2, 0], up: [0, ih / 2, 0, -ih / 2], down: [0, -ih / 2, 0, ih / 2] }
        const e = ends[dir] ?? ends.right
        const gr = g.createLinearGradient(e[0], e[1], e[2], e[3])
        gr.addColorStop(0, css(color, alpha)); gr.addColorStop(1, css(color2, alpha))
        g.fillStyle = gr
      } else g.fillStyle = css(color, alpha)
      g.fillRect(-iw / 2, -ih / 2, iw, ih)
    }
    g.restore()
  }
  turned(g, r, l.rotation ?? 0, squeeze, undefined, () => {
    for (let i = 0; i < n; i++) {
      const pos = i * ((vertical ? ih : iw) + gap) + (vertical ? ih : iw) / 2
      let gx = 0, gy = 0
      if (!vertical) gx = dir === 'left' ? lw / 2 - pos : -lw / 2 + pos
      else gy = dir === 'down' ? -lh / 2 + pos : lh / 2 - pos
      g.save()
      g.translate(r.x + r.w / 2 + gx, r.y + r.h / 2 + gy)
      paint(part(fr[i], true), fill, fill2, fillIm)
      paint(part(fr[i], false), empty, null, emptyIm)
      if (b > 0) { g.fillStyle = css(edge, alpha); g.fill(ring, 'evenodd') }
      g.restore()
    }
  })
}

/** A nested visual (SagaLib VisualDraw.nestedLook): drawn whole in the layer's rectangle, its own layers still. */
function drawNested(c: LayerCtx, l: VisualLayer, ll: LiveLayer | null, alpha: number, squeeze: number, ox: number, oy: number): void {
  const child = ll?.child ?? null
  const cv = child?.visual ?? (l.visual ? c.env.visual(l.visual) : undefined)
  const nat = cv ? frameSize(cv) : [300, 100]
  let lw: number, lh: number
  if (l.width && l.height) { lw = l.width; lh = l.height }
  else if (l.width) { lw = l.width; lh = (l.width * nat[1]) / nat[0] }
  else if (l.height) { lh = l.height; lw = (l.height * nat[0]) / nat[1] }
  else { lw = nat[0]; lh = nat[1] }
  lw *= (l.scale ?? 1) * c.k; lh *= (l.scale ?? 1) * c.k
  const s = shiftOf(c, l)
  const r = (c.last = rectOf(c, l, lw, lh, s.dx + ox, s.dy + oy))
  const g = c.g
  if (!cv || (ll && !child)) {
    if (c.env.labels) { g.save(); g.strokeStyle = '#a66'; g.setLineDash([4, 3]); g.strokeRect(r.x, r.y, r.w, r.h); g.fillStyle = '#a66'; g.font = '11px sans-serif'; g.fillText(ll?.problem ?? `no visual "${l.visual ?? ''}"`, r.x + 4, r.y + 14); g.restore() }
    return
  }
  const isTurned = (l.rotation ?? 0) % 360 !== 0 || squeeze !== 1
  g.save()
  g.globalAlpha *= alpha
  turned(g, r, l.rotation ?? 0, squeeze, undefined, () => drawVisual(g, cv, r, { ...c.st, mx: 0, my: 0, swaps: undefined, focus: undefined, live: child ?? undefined, noClip: isTurned || c.st.noClip, hits: undefined, hide: undefined }, c.env))
  g.restore()
  if (l.border) turned(g, r, l.rotation ?? 0, squeeze, undefined, () => strokeBorder(g, r, (l.border ?? 0) * c.k, rgbaOf(l.borderColor) ?? c.env.uiColor, alpha))
}

/** Whether a visual changes over time (an animation, a pulse) and so needs redrawing every frame. */
export function isAnimated(v: VisualDef): boolean {
  const moving = (l: VisualLook) => !!l.animation && l.animation.type !== 'none'
  return moving(v) || (v.layers ?? []).some(moving)
}
/** Whether a visual follows the mouse (parallax or depth-of-field follow points). */
export function followsMouse(v: VisualDef): boolean {
  return (v.parallax ?? 0) > 0 || (v.layers ?? []).some((l) => (l.parallax ?? 0) > 0) || !!v.depthOfField?.follow?.length
}

/**
 * The mouse −1..1 over an area as SagaLib's parallax reads it in mode `window` (the area's middle
 * is the rest point, its edges full shift); y up.
 */
export function mouseIn(e: MouseEvent, el: Element): { x: number; y: number } {
  const r = el.getBoundingClientRect()
  return { x: clamp(((e.clientX - r.left) / Math.max(1, r.width)) * 2 - 1, -1, 1), y: clamp(-(((e.clientY - r.top) / Math.max(1, r.height)) * 2 - 1), -1, 1) }
}

/** SagaLib's easing of the mouse (Formats.ease): about a fifth of a second to catch up. */
export const ease = (now: number, target: number, dt: number): number => now + (target - now) * Math.min(1, Math.max(0, dt) * 6)
