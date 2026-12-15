/**
 * #97 milestone 2: editing layers in the preview. Pure geometry on the rectangles the drawing
 * recorded (draw.ts LayerHit, canvas pixels, y down; a rotation in degrees counter-clockwise as in
 * game): which layer is under the mouse, where the handles are, and what a move, a resize or a turn
 * writes into the layer (x and y as fractions of the frame, sizes in the visual's own pixels).
 */
import type { VisualLayer } from '../../../shared/visuals'
import { anchorOf, type LayerHit } from './draw'

export type Pt = { x: number; y: number }
export type Handle = 'move' | 'rotate' | 'nw' | 'ne' | 'sw' | 'se'

const rad = (deg: number) => (deg * Math.PI) / 180
const centre = (h: LayerHit): Pt => ({ x: h.r.x + h.r.w / 2, y: h.r.y + h.r.h / 2 })
/** Canvas point → the layer's own frame (around its centre, unturned). */
export function toLocal(h: LayerHit, p: Pt): Pt {
  const c = centre(h)
  if (h.pose) {
    // a posed layer (#97): undo its matrix around its pivot, then measure from its centre
    const [a, b, cc, d] = h.pose.m, det = a * d - b * cc
    if (Math.abs(det) < 1e-9) return { x: Infinity, y: Infinity }
    const dx = p.x - h.pose.px, dy = p.y - h.pose.py
    return { x: (d * dx - cc * dy) / det + h.pose.px - c.x, y: (-b * dx + a * dy) / det + h.pose.py - c.y }
  }
  const a = rad(h.rotation), dx = p.x - c.x, dy = p.y - c.y
  return { x: dx * Math.cos(a) - dy * Math.sin(a), y: dx * Math.sin(a) + dy * Math.cos(a) }
}
/** The layer's own frame → canvas. */
export function toCanvas(h: LayerHit, q: Pt, at: Pt = centre(h)): Pt {
  if (h.pose) {
    const [a, b, c, d] = h.pose.m, x = at.x + q.x - h.pose.px, y = at.y + q.y - h.pose.py
    return { x: h.pose.px + a * x + c * y, y: h.pose.py + b * x + d * y }
  }
  const a = rad(h.rotation)
  return { x: at.x + q.x * Math.cos(a) + q.y * Math.sin(a), y: at.y - q.x * Math.sin(a) + q.y * Math.cos(a) }
}

/** The topmost layer under the point (the last drawn), or null. */
export function hitAt(hits: LayerHit[], p: Pt, pad = 0): LayerHit | null {
  for (let k = hits.length - 1; k >= 0; k--) {
    const h = hits[k], q = toLocal(h, p)
    if (Math.abs(q.x) <= h.r.w / 2 + pad && Math.abs(q.y) <= h.r.h / 2 + pad) return h
  }
  return null
}

/** How far the turn handle sits above the layer (canvas pixels at dpr 1). */
export const ROTATE_REACH = 22
const CORNERS: Record<'nw' | 'ne' | 'sw' | 'se', [number, number]> = { nw: [-1, -1], ne: [1, -1], sw: [-1, 1], se: [1, 1] }

/** The handles of a selected layer, in canvas pixels. */
export function handlesOf(h: LayerHit, dpr = 1): { id: Handle; p: Pt }[] {
  // a posed layer (an origin, a turn, a hand, a plane) is moved here; its size, turn and pivot are set in the form
  if (h.pose) return []
  const out: { id: Handle; p: Pt }[] = (Object.keys(CORNERS) as (keyof typeof CORNERS)[]).map((id) => ({ id, p: toCanvas(h, { x: (CORNERS[id][0] * h.r.w) / 2, y: (CORNERS[id][1] * h.r.h) / 2 }) }))
  out.push({ id: 'rotate', p: toCanvas(h, { x: 0, y: -h.r.h / 2 - ROTATE_REACH * dpr }) })
  return out
}
/** The handle under the point (handles of the selected layer first), else 'move' inside it, else null. */
export function handleAt(h: LayerHit, p: Pt, dpr = 1): Handle | null {
  const near = 7 * dpr
  for (const x of handlesOf(h, dpr)) if (Math.hypot(x.p.x - p.x, x.p.y - p.y) <= near) return x.id
  const q = toLocal(h, p)
  return Math.abs(q.x) <= h.r.w / 2 && Math.abs(q.y) <= h.r.h / 2 ? 'move' : null
}

/** The fields a drag writes (missing = removed: the default). */
export type LayerPatch = Partial<Pick<VisualLayer, 'x' | 'y' | 'width' | 'height' | 'rotation'>>
const round = (v: number, d: number) => Math.round(v * 10 ** d) / 10 ** d

/**
 * Moves the layer by (dx, dy) canvas pixels from where the drag started. Snaps its left edge,
 * centre or right edge (top, middle, bottom) to the frame's edges and middle within `snap` pixels.
 */
export function moved(h: LayerHit, l0: VisualLayer, dx: number, dy: number, snap: number): LayerPatch {
  const fit = (start: number, size: number, d: number, b0: number, bs: number): number => {
    if (snap <= 0) return d
    let best = d, gap = snap + 1
    for (const edge of [0, 0.5, 1]) for (const part of [0, 0.5, 1]) {
      const want = b0 + edge * bs - (start + part * size)
      if (Math.abs(want - d) < gap && Math.abs(want - d) <= snap) { gap = Math.abs(want - d); best = want }
    }
    return best
  }
  // a turned layer snaps by its centre only
  const turnedL = (h.rotation ?? 0) % 360 !== 0
  const sx = turnedL ? h.r.x + h.r.w / 2 : h.r.x, sw = turnedL ? 0 : h.r.w
  const sy = turnedL ? h.r.y + h.r.h / 2 : h.r.y, sh = turnedL ? 0 : h.r.h
  const ddx = fit(sx, sw, dx, h.box.x, h.box.w), ddy = fit(sy, sh, dy, h.box.y, h.box.h)
  return { x: round((l0.x ?? 0.5) + ddx / h.box.w, 4), y: round((l0.y ?? 0.5) + ddy / h.box.h, 4) }
}

/**
 * Turns the layer to point its top at `p` (the turn handle). Snaps to multiples of 45° within 4°;
 * `step` (Shift) to multiples of 15°.
 */
export function turnedTo(h: LayerHit, p: Pt, step: boolean): LayerPatch {
  const c = centre(h)
  let deg = (Math.atan2(-(p.x - c.x), -(p.y - c.y)) * 180) / Math.PI
  if (step) deg = Math.round(deg / 15) * 15
  else { const n = Math.round(deg / 45) * 45; if (Math.abs(n - deg) <= 4) deg = n }
  deg = round(((deg % 360) + 540) % 360 - 180, 1)
  if (deg === -180) deg = 180
  return { rotation: deg === 0 ? undefined : deg }
}

/**
 * Resizes by a corner: the opposite corner stays put. Keeps the shape unless `free`; text only
 * takes a width (its height follows the lines). Sizes are written in the visual's own pixels:
 * icons per icon, bars and the rest as the whole layer.
 */
export function resized(h: LayerHit, l0: VisualLayer, corner: 'nw' | 'ne' | 'sw' | 'se', p: Pt, free: boolean): LayerPatch {
  const [sx, sy] = CORNERS[corner]
  const opp = toCanvas(h, { x: (-sx * h.r.w) / 2, y: (-sy * h.r.h) / 2 })
  const q = toLocal({ ...h, r: { x: opp.x, y: opp.y, w: 0, h: 0 } }, p)
  let w = Math.max(4, sx * q.x), hh = Math.max(4, sy * q.y)
  const text = l0.type === 'text'
  if (!free && !text) { const f = Math.max(w / h.r.w, hh / h.r.h); w = h.r.w * f; hh = h.r.h * f }
  if (text) hh = h.r.h
  const fx = w / h.r.w, fy = hh / h.r.h
  // the new centre, then the anchor point from it (the rect is placed unturned by its anchor, then turned around its centre)
  const c = toCanvas(h, { x: (sx * w) / 2, y: (sy * hh) / 2 }, opp)
  const [ax, ay] = anchorOf(l0)
  // the drawing's own offset (parallax at rest is 0; a reaction may shift it): kept
  const offX = h.r.x + ax * h.r.w - (h.box.x + (l0.x ?? 0.5) * h.box.w)
  const offY = h.r.y + ay * h.r.h - (h.box.y + (l0.y ?? 0.5) * h.box.h)
  const out: LayerPatch = {
    x: round((c.x - w / 2 + ax * w - offX - h.box.x) / h.box.w, 4),
    y: round((c.y - hh / 2 + ay * hh - offY - h.box.y) / h.box.h, 4)
  }
  const sc = (l0.scale ?? 1) * h.k
  if (l0.type === 'icons') { out.width = Math.max(1, Math.round((l0.width ?? 24) * fx)); out.height = Math.max(1, Math.round((l0.height ?? 24) * fy)) }
  else if (l0.type === 'bar') { out.width = Math.max(1, Math.round((l0.width ?? 200) * fx)); out.height = Math.max(1, Math.round((l0.height ?? 16) * fy)) }
  else if (text) out.width = Math.max(1, Math.round(w / sc))
  else { out.width = Math.max(1, Math.round(w / sc)); out.height = Math.max(1, Math.round(hh / sc)) }
  return out
}

/** Writes a patch into a layer (undefined removes the field). */
export function applyPatch(l: VisualLayer, p: LayerPatch): void {
  for (const [k, v] of Object.entries(p)) {
    if (v === undefined) delete (l as Record<string, unknown>)[k]
    else (l as Record<string, unknown>)[k] = v
  }
}

/** A "Shows when" condition (SagaLib: `$key`, `!$key`, `$key <op> value`) as the form edits it. */
export const COND_OPS = ['set', 'unset', '==', '!=', '<', '>', '<=', '>='] as const
export type Cond = { key: string; op: (typeof COND_OPS)[number]; value: string }
export function parseCond(s: string): Cond {
  const m = /^\s*(!?)\s*(\$[A-Za-z0-9_.]+)\s*(==|!=|<=|>=|<|>)?\s*(.*?)\s*$/.exec(s)
  if (!m) return { key: s, op: 'set', value: '' }
  return m[3] ? { key: m[2], op: m[3] as Cond['op'], value: m[4] } : { key: m[2], op: m[1] ? 'unset' : 'set', value: '' }
}
export const condText = (c: Cond): string => (c.op === 'set' ? c.key : c.op === 'unset' ? `!${c.key}` : `${c.key} ${c.op} ${c.value}`)

/**
 * How far a layer reaches past the visual's edges at rest (turned corners included), in the visual's
 * own pixels; null when it stays inside, or when it covers the whole frame (a full-frame layer is
 * meant to reach past: its parallax needs the room). The game clips it there: not always a problem
 * (a card half off the table), so the editor warns.
 */
export function overflowOf(h: LayerHit): { left: number; right: number; top: number; bottom: number } | null {
  const r = h.rest ?? h.r, b = h.box
  if (r.x <= b.x + 0.5 && r.y <= b.y + 0.5 && r.x + r.w >= b.x + b.w - 0.5 && r.y + r.h >= b.y + b.h - 0.5) return null
  const hh: LayerHit = { ...h, r }
  const pts = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([sx, sy]) => toCanvas(hh, { x: (sx * r.w) / 2, y: (sy * r.h) / 2 }))
  const k = h.k || 1
  const o = {
    left: Math.max(0, (b.x - Math.min(...pts.map((p) => p.x))) / k),
    right: Math.max(0, (Math.max(...pts.map((p) => p.x)) - (b.x + b.w)) / k),
    top: Math.max(0, (b.y - Math.min(...pts.map((p) => p.y))) / k),
    bottom: Math.max(0, (Math.max(...pts.map((p) => p.y)) - (b.y + b.h)) / k)
  }
  // less than a pixel: rounding
  return o.left >= 1 || o.right >= 1 || o.top >= 1 || o.bottom >= 1 ? o : null
}

/** The overflow as words: "12 px past the right edge, 4 px past the top". */
export function overflowText(o: { left: number; right: number; top: number; bottom: number }): string {
  return (['left', 'right', 'top', 'bottom'] as const).filter((s) => o[s] >= 1).map((s) => `${Math.round(o[s])} px past the ${s}${s === 'left' || s === 'right' ? ' edge' : ''}`).join(', ')
}
