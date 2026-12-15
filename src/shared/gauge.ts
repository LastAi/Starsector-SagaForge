/**
 * Gauges (bars and icon rows) for the editor's preview: a port of SagaLib's core/Gauge (1.5), so a
 * gauge has the same outline here as in game. Outlines are x,y pairs around the shape's centre,
 * counter-clockwise with y UP (as in game); the canvas flips y when it draws them. The preview
 * fills paths with the canvas (which smooths edges itself), so the triangulation and the fill-cut
 * of the game layer aren't needed here: only outlines, the border's inner outline, and the fills.
 */
import type { GAUGE_SHAPES } from './visuals'

export type GaugeShape = (typeof GAUGE_SHAPES)[number]

/** A rectangle with rounded corners (SagaLib Shapes.outline): 10 segments a corner. */
export function roundedOutline(w: number, h: number, radius: number): number[] {
  const hw = w / 2, hh = h / 2
  const r = Math.min(radius, Math.min(hw, hh))
  if (r <= 0.5) return [-hw, -hh, hw, -hh, hw, hh, -hw, hh]
  const seg = 10
  const out: number[] = []
  const corners: [number, number, number][] = [[-hw + r, -hh + r, 180], [hw - r, -hh + r, 270], [hw - r, hh - r, 0], [-hw + r, hh - r, 90]]
  for (const c of corners) for (let i = 0; i <= seg; i++) { const a = ((c[2] + (90 * i) / seg) * Math.PI) / 180; out.push(c[0] + Math.cos(a) * r, c[1] + Math.sin(a) * r) }
  return out
}

const ellipse = (rx: number, ry: number, n: number): number[] => {
  const out: number[] = []
  for (let i = 0; i < n; i++) { const a = (Math.PI * 2 * i) / n; out.push(Math.cos(a) * rx, Math.sin(a) * ry) }
  return out
}

function star(points: number, inner: number): number[] {
  const out: number[] = []
  for (let i = 0; i < points * 2; i++) { const a = Math.PI / 2 + (Math.PI * i) / points; const r = i % 2 === 0 ? 1 : inner; out.push(Math.cos(a) * r, Math.sin(a) * r) }
  return out
}

/** Two round lobes and straight sides to the tip (SagaLib Gauge.heart: no cusp, so a border follows it cleanly). */
function heart(seg: number): number[] {
  const cx = 0.2, cy = 0.2, r = 0.28, tipY = -0.5
  const ax = cx, ay = cy - tipY, len = Math.hypot(ax, ay)
  const touch = Math.atan2(ay, ax) - Math.acos(-r / len)
  const dip = Math.atan2(Math.sqrt(r * r - cx * cx), -cx)
  const out: number[] = [0, tipY]
  for (let i = 0; i < seg; i++) { const a = touch + ((dip - touch) * i) / (seg - 1); out.push(cx + Math.cos(a) * r, cy + Math.sin(a) * r) }
  for (let i = seg - 2; i >= 0; i--) { const a = touch + ((dip - touch) * i) / (seg - 1); out.push(-(cx + Math.cos(a) * r), cy + Math.sin(a) * r) }
  return out
}

/** Points scaled and moved so their bounds fill a w×h box around (0, 0). */
function fit(p: number[], w: number, h: number): number[] {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity
  for (let i = 0; i < p.length; i += 2) { x0 = Math.min(x0, p[i]); x1 = Math.max(x1, p[i]); y0 = Math.min(y0, p[i + 1]); y1 = Math.max(y1, p[i + 1]) }
  const sx = x1 > x0 ? w / (x1 - x0) : 0, sy = y1 > y0 ? h / (y1 - y0) : 0
  return p.map((v, i) => (i % 2 === 0 ? (v - x0) * sx - w / 2 : (v - y0) * sy - h / 2))
}

/** Twice the signed area (positive: counter-clockwise). */
export function area2(p: number[]): number {
  let a = 0
  const n = p.length / 2
  for (let i = 0; i < n; i++) { const j = (i + 1) % n; a += p[i * 2] * p[j * 2 + 1] - p[j * 2] * p[i * 2 + 1] }
  return a
}

function ccw(p: number[]): number[] {
  if (area2(p) >= 0) return p
  const n = p.length / 2, out: number[] = []
  for (let i = n - 1; i >= 0; i--) out.push(p[i * 2], p[i * 2 + 1])
  return out
}

function dedupe(p: number[]): number[] {
  const out: number[] = []
  for (let i = 0; i < p.length; i += 2) {
    const k = out.length
    if (k >= 2 && Math.abs(out[k - 2] - p[i]) < 1e-4 && Math.abs(out[k - 1] - p[i + 1]) < 1e-4) continue
    out.push(p[i], p[i + 1])
  }
  while (out.length >= 4 && Math.abs(out[out.length - 2] - out[0]) < 1e-4 && Math.abs(out[out.length - 1] - out[1]) < 1e-4) out.length -= 2
  return out
}

/** The outline of `shape` in a w×h box (SagaLib Gauge.outline). Unknown shapes give "rect". */
export function gaugeOutline(shape: string | undefined, w: number, h: number, radius = 0): number[] {
  const hw = w / 2, hh = h / 2
  let p: number[]
  switch (shape) {
    case 'rounded': p = roundedOutline(w, h, radius > 0 ? radius : Math.min(w, h) * 0.25); break
    case 'pill': p = roundedOutline(w, h, Math.min(w, h) / 2); break
    case 'circle': { const r = Math.min(hw, hh); p = ellipse(r, r, 48); break }
    case 'oval': p = ellipse(hw, hh, 48); break
    case 'diamond': p = [0, -hh, hw, 0, 0, hh, -hw, 0]; break
    case 'hexagon': { const q = Math.min(hw / 2, hh * 0.577); p = [-hw, 0, -hw + q, -hh, hw - q, -hh, hw, 0, hw - q, hh, -hw + q, hh]; break }
    case 'octagon': { const c = Math.min(hw, hh) * 0.586; p = [-hw, -hh + c, -hw + c, -hh, hw - c, -hh, hw, -hh + c, hw, hh - c, hw - c, hh, -hw + c, hh, -hw, hh - c]; break }
    case 'star': p = fit(star(5, 0.45), w, h); break
    case 'heart': p = fit(heart(24), w, h); break
    default: p = roundedOutline(w, h, 0)
  }
  return ccw(dedupe(p))
}

/** The outline moved `d` outwards (negative: inwards), mitred, a mitre held to 3 × |d|, folds collapsed (SagaLib Gauge.offset). */
export function offsetOutline(p: number[], d: number): number[] {
  const n = p.length / 2
  const out = new Array<number>(p.length)
  const normal = (ax: number, ay: number, bx: number, by: number): [number, number] => { const dx = bx - ax, dy = by - ay, l = Math.hypot(dx, dy); return l < 1e-6 ? [0, 0] : [dy / l, -dx / l] }
  for (let i = 0; i < n; i++) {
    const a = (i + n - 1) % n, c = (i + 1) % n
    const n1 = normal(p[a * 2], p[a * 2 + 1], p[i * 2], p[i * 2 + 1]), n2 = normal(p[i * 2], p[i * 2 + 1], p[c * 2], p[c * 2 + 1])
    let nx = n1[0] + n2[0], ny = n1[1] + n2[1]
    let len = Math.hypot(nx, ny)
    if (len < 1e-6) { nx = n1[0]; ny = n1[1]; len = 1 }
    nx /= len; ny /= len
    const cos = nx * n1[0] + ny * n1[1]
    let m = cos > 1e-3 ? d / cos : d
    if (Math.abs(m) > 3 * Math.abs(d)) m = 3 * d
    out[i * 2] = p[i * 2] + nx * m
    out[i * 2 + 1] = p[i * 2 + 1] + ny * m
  }
  // an edge turned back against the original collapses to its middle
  for (let pass = 0; pass < n; pass++) {
    let changed = false
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n
      const ox = p[j * 2] - p[i * 2], oy = p[j * 2 + 1] - p[i * 2 + 1], mx = out[j * 2] - out[i * 2], my = out[j * 2 + 1] - out[i * 2 + 1]
      if (ox * mx + oy * my < 0) {
        const cx = (out[i * 2] + out[j * 2]) / 2, cy = (out[i * 2 + 1] + out[j * 2 + 1]) / 2
        out[i * 2] = out[j * 2] = cx; out[i * 2 + 1] = out[j * 2 + 1] = cy
        changed = true
      }
    }
    if (!changed) break
  }
  return out
}

/** A bar's fill 0..1: value / max (max 0 or less: empty). */
export const gaugeFraction = (value: number, max: number): number => (max <= 0 || Number.isNaN(value) ? 0 : Math.max(0, Math.min(1, value / max)))

/** Each icon's fill in fill order: 3.5 of 5 → 1, 1, 1, 0.5, 0. */
export const iconFills = (value: number, count: number): number[] => Array.from({ length: Math.max(0, count) }, (_, i) => (Number.isNaN(value) ? 0 : Math.max(0, Math.min(1, value - i))))

/** The most icons a row draws. */
export const MAX_ICONS = 20
