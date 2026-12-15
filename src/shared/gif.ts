/**
 * Task #97 (E6, "GIF to sprite sheet"): a small GIF decoder (GIF87a/89a: global and local colour
 * tables, interlacing, transparency, frame delays and the three disposal methods), giving every
 * frame as the whole picture in RGBA, as a browser shows it. Pure, so it is unit tested; the Visuals
 * page draws the frames into a sheet and saves it as PNG (SagaLib's `sheet` animation).
 */

export interface GifFrame { rgba: Uint8ClampedArray; delayMs: number }
export interface Gif { width: number; height: number; frames: GifFrame[]; loops: boolean }

export function isGif(bytes: Uint8Array): boolean {
  return bytes.length > 6 && bytes[0] === 0x47 && bytes[1] === 0x49 && bytes[2] === 0x46 && bytes[3] === 0x38 && (bytes[4] === 0x37 || bytes[4] === 0x39) && bytes[5] === 0x61
}

/** Decodes a GIF; throws on a file that isn't one or ends early. At most `maxFrames` frames are read. */
export function decodeGif(bytes: Uint8Array, maxFrames = 512): Gif {
  if (!isGif(bytes)) throw new Error('not a GIF file')
  let p = 6
  const u8 = () => { if (p >= bytes.length) throw new Error('the GIF ends early'); return bytes[p++] }
  const u16 = () => u8() | (u8() << 8)
  const width = u16(), height = u16()
  const packed = u8()
  const bgIndex = u8()
  u8() // aspect
  void bgIndex
  const readTable = (size: number): Uint8Array => { const n = 3 * size; if (p + n > bytes.length) throw new Error('the GIF ends early'); const t = bytes.subarray(p, p + n); p += n; return t }
  const global = packed & 0x80 ? readTable(1 << ((packed & 7) + 1)) : null
  const canvas = new Uint8ClampedArray(width * height * 4)
  const frames: GifFrame[] = []
  let gce = { disposal: 0, delay: 0, transparent: -1 }
  let loops = false
  const subBlocks = (): Uint8Array => {
    const parts: Uint8Array[] = []
    let total = 0
    for (;;) {
      const n = u8()
      if (!n) break
      if (p + n > bytes.length) throw new Error('the GIF ends early')
      parts.push(bytes.subarray(p, p + n)); total += n; p += n
    }
    const out = new Uint8Array(total)
    let o = 0
    for (const x of parts) { out.set(x, o); o += x.length }
    return out
  }
  while (p < bytes.length && frames.length < maxFrames) {
    const block = u8()
    if (block === 0x3b) break // trailer
    if (block === 0x21) {
      const label = u8()
      if (label === 0xf9) {
        const data = subBlocks()
        if (data.length >= 4) gce = { disposal: (data[0] >> 2) & 7, delay: (data[1] | (data[2] << 8)) * 10, transparent: data[0] & 1 ? data[3] : -1 }
      } else if (label === 0xff) {
        const data = subBlocks()
        if (/NETSCAPE2\.0|ANIMEXTS1\.0/.test(String.fromCharCode(...data.subarray(0, 11)))) loops = true
      } else subBlocks()
      continue
    }
    if (block !== 0x2c) throw new Error(`unexpected block 0x${block.toString(16)} in the GIF`)
    const fx = u16(), fy = u16(), fw = u16(), fh = u16()
    const fp = u8()
    const local = fp & 0x80 ? readTable(1 << ((fp & 7) + 1)) : null
    const interlaced = !!(fp & 0x40)
    const table = local ?? global
    if (!table) throw new Error('a GIF frame has no colour table')
    const minCode = u8()
    const indices = lzw(subBlocks(), minCode, fw * fh)
    // disposal 3 (restore to previous): keep the canvas as it is before this frame
    const before = gce.disposal === 3 ? canvas.slice() : null
    const rowOf = interlaceRows(fh, interlaced)
    for (let r = 0; r < fh; r++) {
      const y = fy + rowOf[r]
      if (y >= height) continue
      for (let x = 0; x < fw; x++) {
        const cx = fx + x
        if (cx >= width) continue
        const ci = indices[r * fw + x]
        if (ci === gce.transparent || ci === undefined) continue
        const o = (y * width + cx) * 4
        canvas[o] = table[ci * 3] ?? 0; canvas[o + 1] = table[ci * 3 + 1] ?? 0; canvas[o + 2] = table[ci * 3 + 2] ?? 0; canvas[o + 3] = 255
      }
    }
    frames.push({ rgba: canvas.slice(), delayMs: gce.delay })
    if (gce.disposal === 2) {
      for (let y = fy; y < Math.min(height, fy + fh); y++) canvas.fill(0, (y * width + fx) * 4, (y * width + Math.min(width, fx + fw)) * 4)
    } else if (before) canvas.set(before)
    gce = { disposal: 0, delay: 0, transparent: -1 }
  }
  if (!frames.length) throw new Error('the GIF has no frames')
  return { width, height, frames, loops }
}

/** Row order of an interlaced image (passes: every 8th from 0, every 8th from 4, every 4th from 2, every 2nd from 1). */
function interlaceRows(h: number, interlaced: boolean): number[] {
  if (!interlaced) return Array.from({ length: h }, (_, i) => i)
  const out: number[] = []
  for (const [start, step] of [[0, 8], [4, 8], [2, 4], [1, 2]]) for (let y = start; y < h; y += step) out.push(y)
  return out
}

/** GIF's variable-length LZW. */
export function lzw(data: Uint8Array, minCode: number, count: number): Uint8Array {
  const out = new Uint8Array(count)
  const clear = 1 << minCode, end = clear + 1
  let size = minCode + 1, next = end + 1
  const prefix = new Int32Array(4096), suffix = new Uint8Array(4096), first = new Uint8Array(4096)
  for (let i = 0; i < clear; i++) { prefix[i] = -1; suffix[i] = i; first[i] = i }
  const stack = new Uint8Array(4097)
  let prev = -1, o = 0, bits = 0, acc = 0, i = 0
  while (o < count) {
    while (bits < size) { if (i >= data.length) return out; acc |= data[i++] << bits; bits += 8 }
    const code = acc & ((1 << size) - 1)
    acc >>>= size; bits -= size
    if (code === clear) { size = minCode + 1; next = end + 1; prev = -1; continue }
    if (code === end) break
    let c = code, sp = 0
    if (prev === -1) { if (code >= clear) break; out[o++] = code; prev = code; continue }
    if (code >= next) { stack[sp++] = first[prev]; c = prev }
    while (c >= clear) { stack[sp++] = suffix[c]; c = prefix[c] }
    stack[sp++] = c
    const f = c
    while (sp && o < count) out[o++] = stack[--sp]
    if (next < 4096) { prefix[next] = prev; suffix[next] = f; first[next] = first[prev]; next++; if (next === 1 << size && size < 12) size++ }
    prev = code
  }
  return out
}
