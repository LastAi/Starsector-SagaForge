/**
 * Task #97: the transparent-edge check and clean for layer images (PRESENTATION.md run 5: a
 * background-removal tool left a semi-transparent dark fringe on a figure's edges, seen in game as a
 * thin line while the layer moved). The same rule as the demo's .cache/sagalib96/CleanEdge.java: in a
 * band of `band` pixels along every edge, pixels with alpha between 1 and `keep` - 1 are cleared;
 * everywhere, alpha below `noise` is cleared. Pure, on RGBA bytes.
 */

export interface EdgeReport {
  /** The image has transparent pixels at all (a layer, a figure). */
  transparent: boolean
  /** Semi-transparent pixels in the edge band (the fringe). */
  fringe: number
  /** The strongest fringe alpha found. */
  maxAlpha: number
  /** Nearly invisible pixels anywhere (alpha 1 .. noise-1). */
  faint: number
}

export const EDGE_BAND = 4
export const EDGE_KEEP = 200
export const EDGE_NOISE = 6

const inBand = (x: number, y: number, w: number, h: number, band: number) => x < band || y < band || x >= w - band || y >= h - band

export function edgeReport(rgba: Uint8Array | Uint8ClampedArray, w: number, h: number, band = EDGE_BAND, keep = EDGE_KEEP, noise = EDGE_NOISE): EdgeReport {
  let transparent = false, fringe = 0, maxAlpha = 0, faint = 0
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const a = rgba[(y * w + x) * 4 + 3]
    if (a < 255) transparent = true
    if (a > 0 && inBand(x, y, w, h, band) && a < keep) { fringe++; if (a > maxAlpha) maxAlpha = a }
    else if (a > 0 && a < noise) faint++
  }
  return { transparent, fringe, maxAlpha, faint }
}

/**
 * Whether the edge is worth offering to clean: a transparent image (an opaque picture can't show a
 * fringe) with a noticeable fringe: at least 8 pixels or 1% of its outline, whichever is more.
 */
export function needsCleaning(r: EdgeReport, w: number, h: number, band = EDGE_BAND): boolean {
  if (!r.transparent) return false
  const outline = Math.max(1, 2 * (w + h) * band)
  return r.fringe >= Math.max(8, outline * 0.01) || r.faint >= Math.max(64, w * h * 0.002)
}

/** Cleans a copy of the pixels; returns it with how many edge and faint pixels were cleared. */
export function cleanEdges(rgba: Uint8Array | Uint8ClampedArray, w: number, h: number, band = EDGE_BAND, keep = EDGE_KEEP, noise = EDGE_NOISE): { rgba: Uint8ClampedArray<ArrayBuffer>; edge: number; faint: number } {
  const out: Uint8ClampedArray<ArrayBuffer> = new Uint8ClampedArray(rgba)
  let edge = 0, faint = 0
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const o = (y * w + x) * 4
    const a = out[o + 3]
    if (a > 0 && inBand(x, y, w, h, band) && a < keep) { out[o] = out[o + 1] = out[o + 2] = out[o + 3] = 0; edge++ }
    else if (a > 0 && a < noise) { out[o] = out[o + 1] = out[o + 2] = out[o + 3] = 0; faint++ }
  }
  return { rgba: out, edge, faint }
}
