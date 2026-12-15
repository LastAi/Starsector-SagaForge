/**
 * Task #97: size advice for a visual's images, from the #96 density table (mods/SagaLib/docs/
 * PRESENTATION.md "Picture sizes", "Pixel density", "Shortlist"). The game stores every texture
 * rounded up to powers of two (POT), 4 bytes a pixel; the base illustration is 819 × 512 in a
 * 480 × 300 frame (detail 1.00, a 1024 × 512 texture, 2 MB); files are kept within 2 × their frame.
 */

export const BASE = { w: 819, h: 512, fw: 480, fh: 300 }
const BASE_DETAIL = (BASE.w * BASE.h) / (BASE.fw * BASE.fh)

/** The next power of two at or above n (the game's texture size for a side). */
export function pot(n: number): number { let p = 1; while (p < n) p *= 2; return p }

export interface TextureInfo { texW: number; texH: number; mb: number; waste: number }
/** The texture the game makes for a w × h image: its POT size, memory in MB and the unused share. */
export function texture(w: number, h: number): TextureInfo {
  const texW = pot(Math.max(1, Math.round(w))), texH = pot(Math.max(1, Math.round(h)))
  return { texW, texH, mb: (texW * texH * 4) / 1048576, waste: 1 - (w * h) / (texW * texH) }
}

/** Image pixels per UI pixel of the frame, by area, against the base illustration's (1.00). */
export const detail = (w: number, h: number, fw: number, fh: number): number => (fw > 0 && fh > 0 ? (w * h) / (fw * fh) / BASE_DETAIL : 0)

/** The file size with exactly the base's detail in a frame, keeping the image's shape. */
export function baseDensitySize(w: number, h: number, fw: number, fh: number): [number, number] {
  const k = Math.sqrt((BASE_DETAIL * fw * fh) / (w * h))
  return [Math.round(w * k), Math.round(h * k)]
}

/** The 2 × limit: no larger than twice the frame on either side (exceptions for special cases). */
export const overLimit = (w: number, h: number, fw: number, fh: number): boolean => w > 2 * fw + 0.5 || h > 2 * fh + 0.5

/** A side just over a power of two (within 4%): shrinking it to the power of two halves that side's texture. */
export function justOver(n: number): number | null {
  const p = pot(n) / 2
  return p >= 64 && n > p && n <= p * 1.04 ? p : null
}

export interface SizeNote { level: 'ok' | 'info' | 'warning'; text: string }

/**
 * Advice for one image shown in a frame of fw × fh UI pixels. `w` × `h`: what fills the frame (a
 * sprite sheet: one cell); `file`: the whole file when it differs (a sheet). `best`: the format's
 * chosen file size, when there is one; `light`: an additive layer (no "softer" note). The first note always sums the texture up.
 */
export function sizeAdvice(w: number, h: number, fw: number, fh: number, best?: [number, number] | null, file?: [number, number], light = false): SizeNote[] {
  const out: SizeNote[] = []
  const [fullW, fullH] = file ?? [w, h]
  const tex = texture(fullW, fullH)
  const cw = w, ch = h
  const d = detail(cw, ch, fw, fh)
  out.push({ level: 'ok', text: `${Math.round(fullW)} × ${Math.round(fullH)}${file ? ` (frames of ${Math.round(cw)} × ${Math.round(ch)})` : ''}: a ${tex.texW} × ${tex.texH} texture, ${fmtMb(tex.mb)}, ${Math.round(tex.waste * 100)}% unused. Detail ${d.toFixed(2)}${file ? ' a frame' : ''} (the base illustration is 1.00).` })
  if (overLimit(cw, ch, fw, fh)) out.push({ level: 'warning', text: `Over the 2 × limit for a ${Math.round(fw)} × ${Math.round(fh)} frame (at most ${Math.round(fw * 2)} × ${Math.round(fh * 2)}): the extra pixels cost memory and the game scales them away.` })
  // a light or glow (additive) is soft by nature
  else if (d < 0.75 && !light) {
    const [bw, bh] = baseDensitySize(cw, ch, fw, fh)
    out.push({ level: 'info', text: `Softer than the base illustration (detail ${d.toFixed(2)}): ${bw} × ${bh} would match it${best ? `; the format's chosen size is ${best[0]} × ${best[1]}` : ''}.` })
  }
  for (const [side, n] of [['wide', fullW], ['high', fullH]] as const) {
    const p = justOver(n)
    if (p) out.push({ level: 'warning', text: `${Math.round(n)} ${side} is just over ${p}: the texture doubles to ${p * 2} for ${Math.round(n - p)} pixels. ${p} ${side} would halve its memory.` })
  }
  if (best && !overLimit(cw, ch, fw, fh) && (Math.abs(cw - best[0]) > 2 || Math.abs(ch - best[1]) > 2)) {
    const bt = texture(best[0], best[1])
    out.push({ level: 'info', text: `The format's chosen size is ${best[0]} × ${best[1]} (${bt.texW} × ${bt.texH}, ${fmtMb(bt.mb)}, detail ${detail(best[0], best[1], fw, fh).toFixed(2)}).` })
  }
  return out
}

export const fmtMb = (mb: number): string => (mb >= 1 ? `${Number(mb.toFixed(2))} MB` : `${Math.round(mb * 1024)} KB`)

/**
 * Laying out n frames of fw × fh in a sprite sheet (GIF to sprite sheet): the columns × rows whose
 * POT texture takes the least memory, the nearer to square on a tie; sheets over `max` on a side
 * are left out (null when none fits).
 */
export function sheetLayout(n: number, fw: number, fh: number, max = 4096): { columns: number; rows: number; width: number; height: number; tex: TextureInfo } | null {
  let best: { columns: number; rows: number; width: number; height: number; tex: TextureInfo } | null = null
  for (let c = 1; c <= n; c++) {
    const r = Math.ceil(n / c)
    if (c > 1 && (c - 1) * r >= n) continue
    const w = c * fw, h = r * fh
    if (w > max || h > max) continue
    const tex = texture(w, h)
    const sq = Math.abs(Math.log(w / h))
    if (!best || tex.mb < best.tex.mb - 1e-9 || (Math.abs(tex.mb - best.tex.mb) < 1e-9 && sq < Math.abs(Math.log(best.width / best.height)))) best = { columns: c, rows: r, width: w, height: h, tex }
  }
  return best
}

/** Frames a second from GIF delays (in ms; 0 or missing = 100 ms, as browsers play them). */
export function fpsOf(delays: number[]): number {
  if (!delays.length) return 10
  const ms = delays.map((d) => (d > 10 ? d : 100))
  const avg = ms.reduce((a, b) => a + b, 0) / ms.length
  return Math.round((1000 / avg) * 100) / 100
}
