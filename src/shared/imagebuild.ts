/**
 * The pixels of the image build (docs/IMAGES-PLAN.md): PNG decoding and encoding, area-average
 * resampling and the batch files' composition. Pure: zlib's inflate/deflate are passed in (Node's in
 * the main process and the tests). RGBA, 8 bits, not premultiplied, as PNG stores it.
 *
 * Every built PNG carries a tEXt chunk "sagaforge" with its build key: Export rebuilds a file when the
 * key changes and never touches a PNG without one (made by hand).
 */
import type { BuildJob } from './originals'

export interface Rgba { w: number; h: number; data: Uint8Array }
export type Inflate = (b: Uint8Array) => Uint8Array
export type Deflate = (b: Uint8Array) => Uint8Array

export const STAMP_KEYWORD = 'sagaforge'

const SIG = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]
const u32 = (b: Uint8Array, i: number) => ((b[i] << 24) | (b[i + 1] << 16) | (b[i + 2] << 8) | b[i + 3]) >>> 0
const isPng = (b: Uint8Array) => b.length > 8 && SIG.every((v, i) => b[i] === v)

/** The PNG's chunks (type, data). */
function* chunks(b: Uint8Array): Generator<{ type: string; data: Uint8Array }> {
  let i = 8
  while (i + 8 <= b.length) {
    const len = u32(b, i)
    const type = String.fromCharCode(b[i + 4], b[i + 5], b[i + 6], b[i + 7])
    yield { type, data: b.subarray(i + 8, i + 8 + len) }
    i += 12 + len
  }
}

/** The build key in a PNG's "sagaforge" tEXt chunk, or null (not a PNG Saga Forge built). */
export function readStamp(b: Uint8Array): string | null {
  if (!isPng(b)) return null
  for (const c of chunks(b)) {
    if (c.type === 'IDAT' || c.type === 'IEND') break
    if (c.type !== 'tEXt') continue
    const z = c.data.indexOf(0)
    if (z > 0 && String.fromCharCode(...c.data.subarray(0, z)) === STAMP_KEYWORD) return String.fromCharCode(...c.data.subarray(z + 1))
  }
  return null
}

/** Decode a PNG (8 or 16 bits, any colour type, not interlaced) to RGBA. Throws on what it can't read. */
export function decodePng(b: Uint8Array, inflate: Inflate): Rgba {
  if (!isPng(b)) throw new Error('not a PNG')
  let w = 0, h = 0, depth = 8, ctype = 6, interlace = 0
  let palette: Uint8Array | null = null, trns: Uint8Array | null = null
  const idat: Uint8Array[] = []
  for (const c of chunks(b)) {
    if (c.type === 'IHDR') { w = u32(c.data, 0); h = u32(c.data, 4); depth = c.data[8]; ctype = c.data[9]; interlace = c.data[12] }
    else if (c.type === 'PLTE') palette = c.data
    else if (c.type === 'tRNS') trns = c.data
    else if (c.type === 'IDAT') idat.push(c.data)
    else if (c.type === 'IEND') break
  }
  if (interlace) throw new Error('an interlaced PNG (save it without interlacing)')
  const channels = ({ 0: 1, 2: 3, 3: 1, 4: 2, 6: 4 } as Record<number, number>)[ctype]
  if (!channels || ![1, 2, 4, 8, 16].includes(depth)) throw new Error(`a PNG of a kind Saga Forge can't read (colour type ${ctype}, ${depth} bits)`)
  const all = new Uint8Array(idat.reduce((a, d) => a + d.length, 0))
  let o = 0
  for (const d of idat) { all.set(d, o); o += d.length }
  const raw = inflate(all)
  const bpp = Math.max(1, (channels * depth) >> 3)
  const stride = Math.ceil((w * channels * depth) / 8)
  const cur = new Uint8Array(stride), prev = new Uint8Array(stride)
  const out = new Uint8Array(w * h * 4)
  let p = 0
  for (let y = 0; y < h; y++) {
    const f = raw[p++]
    for (let x = 0; x < stride; x++) {
      const a = x >= bpp ? cur[x - bpp] : 0, up = prev[x], c = x >= bpp ? prev[x - bpp] : 0
      const v = raw[p++]
      let r: number
      switch (f) {
        case 1: r = v + a; break
        case 2: r = v + up; break
        case 3: r = v + ((a + up) >> 1); break
        case 4: { const pa = Math.abs(up - c), pb = Math.abs(a - c), pc = Math.abs(a + up - 2 * c); r = v + (pa <= pb && pa <= pc ? a : pb <= pc ? up : c); break }
        default: r = v
      }
      cur[x] = r & 255
    }
    const sample = (i: number): number => {
      // sample i of this row, scaled to 0–255
      if (depth === 8) return cur[i]
      if (depth === 16) return cur[i * 2]
      const bits = i * depth, byte = cur[bits >> 3], shift = 8 - depth - (bits & 7)
      const v = (byte >> shift) & ((1 << depth) - 1)
      return ctype === 3 ? v : Math.round((v * 255) / ((1 << depth) - 1))
    }
    const rawSample = (i: number): number => {
      if (depth === 16) return (cur[i * 2] << 8) | cur[i * 2 + 1]
      if (depth === 8) return cur[i]
      const bits = i * depth, byte = cur[bits >> 3], shift = 8 - depth - (bits & 7)
      return (byte >> shift) & ((1 << depth) - 1)
    }
    for (let x = 0; x < w; x++) {
      const q = (y * w + x) * 4
      if (ctype === 3) {
        const k = rawSample(x)
        out[q] = palette?.[k * 3] ?? 0; out[q + 1] = palette?.[k * 3 + 1] ?? 0; out[q + 2] = palette?.[k * 3 + 2] ?? 0
        out[q + 3] = trns && k < trns.length ? trns[k] : 255
      } else if (ctype === 0 || ctype === 4) {
        const g = sample(x * channels)
        out[q] = out[q + 1] = out[q + 2] = g
        out[q + 3] = ctype === 4 ? sample(x * channels + 1) : trns && trns.length >= 2 && rawSample(x * channels) === ((trns[0] << 8) | trns[1]) ? 0 : 255
      } else {
        out[q] = sample(x * channels); out[q + 1] = sample(x * channels + 1); out[q + 2] = sample(x * channels + 2)
        out[q + 3] = ctype === 6 ? sample(x * channels + 3) : 255
        if (ctype === 2 && trns && trns.length >= 6 && depth === 8 && cur[x * 3] === trns[1] && cur[x * 3 + 1] === trns[3] && cur[x * 3 + 2] === trns[5]) out[q + 3] = 0
      }
    }
    prev.set(cur)
  }
  return { w, h, data: out }
}

const CRC = (() => { const t = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0 } return t })()
function crc32(parts: Uint8Array[]): number { let c = 0xffffffff; for (const b of parts) for (let i = 0; i < b.length; i++) c = CRC[(c ^ b[i]) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0 }
function chunk(type: string, data: Uint8Array): Uint8Array {
  const out = new Uint8Array(12 + data.length)
  const dv = new DataView(out.buffer)
  dv.setUint32(0, data.length)
  const t = new Uint8Array([...type].map((ch) => ch.charCodeAt(0)))
  out.set(t, 4); out.set(data, 8)
  dv.setUint32(8 + data.length, crc32([t, data]))
  return out
}

/** Encode RGBA as an 8-bit PNG (RGB when fully opaque), with the "sagaforge" stamp when given. */
export function encodePng(img: Rgba, deflate: Deflate, stamp?: string): Uint8Array {
  const { w, h, data } = img
  let opaque = true
  for (let i = 3; i < data.length; i += 4) if (data[i] !== 255) { opaque = false; break }
  const ch = opaque ? 3 : 4
  const stride = w * ch
  const raw = new Uint8Array((stride + 1) * h)
  const row = new Uint8Array(stride)
  let prevRow = new Uint8Array(stride)
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) { const s = (y * w + x) * 4, d = x * ch; row[d] = data[s]; row[d + 1] = data[s + 1]; row[d + 2] = data[s + 2]; if (ch === 4) row[d + 3] = data[s + 3] }
    // the "up" filter on every row after the first, "sub" on the first: small and quick
    const o = y * (stride + 1)
    if (y === 0) { raw[o] = 1; for (let i = 0; i < stride; i++) raw[o + 1 + i] = (row[i] - (i >= ch ? row[i - ch] : 0)) & 255 }
    else { raw[o] = 2; for (let i = 0; i < stride; i++) raw[o + 1 + i] = (row[i] - prevRow[i]) & 255 }
    prevRow = row.slice()
  }
  const ihdr = new Uint8Array(13)
  const dv = new DataView(ihdr.buffer)
  dv.setUint32(0, w); dv.setUint32(4, h); ihdr[8] = 8; ihdr[9] = opaque ? 2 : 6
  const parts = [new Uint8Array(SIG), chunk('IHDR', ihdr)]
  if (stamp) parts.push(chunk('tEXt', new Uint8Array([...`${STAMP_KEYWORD}\u0000${stamp}`].map((c) => c.charCodeAt(0) & 255))))
  parts.push(chunk('IDAT', deflate(raw)), chunk('IEND', new Uint8Array(0)))
  const out = new Uint8Array(parts.reduce((a, p) => a + p.length, 0))
  let o = 0
  for (const p of parts) { out.set(p, o); o += p.length }
  return out
}

/** The weights for resampling one axis: for each output pixel, the source pixels it covers and how much. */
function axisWeights(srcStart: number, srcLen: number, outLen: number, srcMax: number): { i0: number; ws: number[] }[] {
  const out: { i0: number; ws: number[] }[] = []
  const step = srcLen / outLen
  for (let o = 0; o < outLen; o++) {
    let a = srcStart + o * step, b = a + step
    if (step < 1) {
      // enlarging: a linear blend of the two nearest pixels (centres)
      const c = srcStart + (o + 0.5) * step - 0.5
      const i = Math.floor(c), t = c - i
      const i0 = Math.min(Math.max(i, 0), srcMax - 1), i1 = Math.min(Math.max(i + 1, 0), srcMax - 1)
      out.push(i0 === i1 ? { i0, ws: [1] } : { i0, ws: [1 - t, t] })
      continue
    }
    a = Math.max(0, a); b = Math.min(srcMax, b)
    const i0 = Math.floor(a), i1 = Math.ceil(b)
    const ws: number[] = []
    for (let i = i0; i < i1; i++) ws.push(Math.min(b, i + 1) - Math.max(a, i))
    const sum = ws.reduce((x, y) => x + y, 0) || 1
    out.push({ i0, ws: ws.map((x) => x / sum) })
  }
  return out
}

/** A rectangle of the source resampled to w × h (area average; alpha-weighted so transparent pixels don't darken edges). */
export function resample(src: Rgba, r: { x: number; y: number; w: number; h: number }, w: number, h: number): Rgba {
  const wx = axisWeights(r.x, r.w, w, src.w), wy = axisWeights(r.y, r.h, h, src.h)
  // horizontal pass into a float buffer (premultiplied), then vertical
  const rows0 = Math.max(0, Math.floor(r.y)), rows1 = Math.min(src.h, Math.ceil(r.y + r.h) + 1)
  const tmp = new Float32Array((rows1 - rows0) * w * 4)
  for (let y = rows0; y < rows1; y++) {
    for (let x = 0; x < w; x++) {
      const { i0, ws } = wx[x]
      let R = 0, G = 0, B = 0, A = 0
      for (let k = 0; k < ws.length; k++) {
        const s = (y * src.w + Math.min(i0 + k, src.w - 1)) * 4, a = src.data[s + 3] / 255, f = ws[k]
        R += src.data[s] * a * f; G += src.data[s + 1] * a * f; B += src.data[s + 2] * a * f; A += a * f
      }
      const t = ((y - rows0) * w + x) * 4
      tmp[t] = R; tmp[t + 1] = G; tmp[t + 2] = B; tmp[t + 3] = A
    }
  }
  const out = new Uint8Array(w * h * 4)
  for (let y = 0; y < h; y++) {
    const { i0, ws } = wy[y]
    for (let x = 0; x < w; x++) {
      let R = 0, G = 0, B = 0, A = 0
      for (let k = 0; k < ws.length; k++) {
        const row = Math.min(Math.max(i0 + k, rows0), rows1 - 1) - rows0
        const t = (row * w + x) * 4, f = ws[k]
        R += tmp[t] * f; G += tmp[t + 1] * f; B += tmp[t + 2] * f; A += tmp[t + 3] * f
      }
      const q = (y * w + x) * 4
      if (A > 1e-6) { out[q] = Math.round(R / A); out[q + 1] = Math.round(G / A); out[q + 2] = Math.round(B / A) }
      out[q + 3] = Math.round(A * 255)
    }
  }
  return { w, h, data: out }
}

/** Repeat a placed part's edge pixels `pad` pixels outwards (so scaling and blur don't pull in a neighbour). */
function padEdges(img: Rgba, d: { x: number; y: number; w: number; h: number }, pad: number): void {
  const { w, h, data } = img
  const copy = (sx: number, sy: number, tx: number, ty: number) => {
    if (tx < 0 || ty < 0 || tx >= w || ty >= h) return
    const s = (sy * w + sx) * 4, t = (ty * w + tx) * 4
    data[t] = data[s]; data[t + 1] = data[s + 1]; data[t + 2] = data[s + 2]; data[t + 3] = data[s + 3]
  }
  const x0 = d.x, y0 = d.y, x1 = d.x + d.w - 1, y1 = d.y + d.h - 1
  for (let p = 1; p <= pad; p++) {
    for (let x = x0; x <= x1; x++) { copy(x, y0, x, y0 - p); copy(x, y1, x, y1 + p) }
    for (let y = y0 - p; y <= y1 + p; y++) { const sy = Math.min(Math.max(y, y0), y1); copy(x0, sy, x0 - p, y); copy(x1, sy, x1 + p, y) }
  }
}

/** A batch file's pixels from its original: each part resampled into place (packed parts padded). */
export function composeJob(source: Rgba | ((original: string | undefined) => Rgba), job: Pick<BuildJob, 'w' | 'h' | 'parts' | 'pad'>): Rgba {
  const out: Rgba = { w: job.w, h: job.h, data: new Uint8Array(job.w * job.h * 4) }
  for (const p of job.parts) {
    const dw = Math.max(1, Math.round(p.dst.w)), dh = Math.max(1, Math.round(p.dst.h))
    // a shared file (optimized packing) takes parts from several originals
    const src = typeof source === 'function' ? source(p.original) : source
    const part = resample(src, p.src, dw, dh)
    const dx = Math.round(p.dst.x), dy = Math.round(p.dst.y)
    for (let y = 0; y < dh; y++) {
      const ty = dy + y
      if (ty < 0 || ty >= out.h) continue
      for (let x = 0; x < dw; x++) {
        const tx = dx + x
        if (tx < 0 || tx >= out.w) continue
        const s = (y * dw + x) * 4, t = (ty * out.w + tx) * 4
        out.data[t] = part.data[s]; out.data[t + 1] = part.data[s + 1]; out.data[t + 2] = part.data[s + 2]; out.data[t + 3] = part.data[s + 3]
      }
    }
    if (job.pad) padEdges(out, { x: dx, y: dy, w: dw, h: dh }, job.pad)
  }
  return out
}
