/**
 * Task #97: adds the Visuals page's in-game check (test/fixtures/scratch97.ts) to mods\EditorScratchpadMod
 * as it is on disk, the way the app's Save and Export would (Saga Forge's own serialize/export code and
 * write guard, backups in sagaforge/backups), so the #96 hand-written demo stays. Also makes a test GIF
 * (a 12-frame radar sweep) and turns it into a sprite sheet with the Visuals page's own GIF decoder and
 * sheet layout, as the page's Import… does.
 *
 * Run from tools/saga-forge with Saga Forge closed (or without the scratchpad open):
 *   npx jiti scripts/scratch97.ts            apply, save, export
 *   npx jiti scripts/scratch97.ts --dry      only print what would change
 */
import fs from 'node:fs'
import path from 'node:path'
import zlib from 'node:zlib'
import { writeFiles, loadProject } from '../src/main/modproject'
import { buildIndex, detectInstall } from '../src/main/gameindex'
import { modelFromProject, modelToWrites } from '../src/shared/serialize'
import { planExport } from '../src/shared/export'
import { checkModel } from '../src/shared/checks'
import { defsFor } from '../src/shared/defs'
import type { ValidInstall } from '../src/shared/api'
import { decodeGif } from '../src/shared/gif'
import { fpsOf, sheetLayout } from '../src/shared/visualsizes'
import { addTest97, RADAR } from '../test/fixtures/scratch97'

const ROOT = path.resolve(__dirname, '..', '..', '..')
const MODS = path.join(ROOT, 'mods')
const MOD_DIR = path.join(MODS, 'EditorScratchpadMod')
const GIF_OUT = path.join(ROOT, '.cache', 'sf97', 'edi_97_radar.gif')
const GAME = process.env.STARSECTOR_DIR ?? 'D:/Starsector'
const rules = { modsRoot: MODS, gameRoot: GAME, gameMods: false }

// ---------------------------------------------------------------- a test GIF (256 colours, LZW with a clear code before each pixel)

function radarGif(size = 96, frames = 12): Uint8Array {
  const pal: number[] = []
  for (let i = 0; i < 256; i++) pal.push(Math.round(i * 0.25), Math.min(255, Math.round(30 + i * 0.85)), Math.round(i * 0.45))
  const out: number[] = [...'GIF89a'].map((c) => c.charCodeAt(0))
  out.push(size & 255, size >> 8, size & 255, size >> 8, 0xf7, 0, 0, ...pal)
  out.push(0x21, 0xff, 11, ...[...'NETSCAPE2.0'].map((c) => c.charCodeAt(0)), 3, 1, 0, 0, 0)
  const c = size / 2
  for (let f = 0; f < frames; f++) {
    const sweep = (f / frames) * Math.PI * 2
    const px: number[] = []
    for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
      const dx = x + 0.5 - c, dy = y + 0.5 - c, r = Math.hypot(dx, dy)
      if (r > c - 1) { px.push(0); continue }
      let a = Math.atan2(dy, dx) - sweep
      while (a < 0) a += Math.PI * 2
      const trail = Math.max(0, 1 - a / 1.6)
      const ring = Math.abs((r % (c / 3)) - c / 6) < 0.8 ? 0.35 : 0
      const blip = Math.hypot(dx - c * 0.35, dy + c * 0.25) < 3 && a < 2.5 ? 1 : 0
      px.push(Math.min(255, Math.round(40 + 215 * Math.max(trail, ring, blip))))
    }
    out.push(0x21, 0xf9, 4, 0, 8, 0, 0, 0) // 80 ms a frame
    out.push(0x2c, 0, 0, 0, 0, size & 255, size >> 8, size & 255, size >> 8, 0)
    const codes: number[] = []
    for (const p of px) codes.push(256, p)
    codes.push(257)
    const bytes: number[] = []
    let acc = 0, bits = 0
    for (const code of codes) { acc |= code << bits; bits += 9; while (bits >= 8) { bytes.push(acc & 255); acc >>>= 8; bits -= 8 } }
    if (bits) bytes.push(acc & 255)
    out.push(8)
    for (let i = 0; i < bytes.length; i += 255) { const part = bytes.slice(i, i + 255); out.push(part.length, ...part) }
    out.push(0)
  }
  out.push(0x3b)
  return new Uint8Array(out)
}

// ---------------------------------------------------------------- a PNG (RGBA, no filter)

const CRC = (() => { const t = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0 } return t })()
const crc32 = (b: Buffer) => { let c = 0xffffffff; for (const x of b) c = CRC[(c ^ x) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0 }
function png(w: number, h: number, rgba: Uint8Array): Buffer {
  const chunk = (type: string, data: Buffer) => { const len = Buffer.alloc(4); len.writeUInt32BE(data.length); const td = Buffer.concat([Buffer.from(type, 'ascii'), data]); const crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(td)); return Buffer.concat([len, td, crc]) }
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4); ihdr[8] = 8; ihdr[9] = 6
  const raw = Buffer.alloc((w * 4 + 1) * h)
  for (let y = 0; y < h; y++) Buffer.from(rgba.buffer, rgba.byteOffset + y * w * 4, w * 4).copy(raw, y * (w * 4 + 1) + 1)
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('IDAT', zlib.deflateSync(raw)), chunk('IEND', Buffer.alloc(0))])
}

async function state() {
  const install = detectInstall(GAME) as ValidInstall
  const cache = await buildIndex(install, { mode: 'workspace', workspaceDir: MODS, activeModDir: MOD_DIR })
  const src = cache.sources.find((s) => s.id === 'EditorScratchpadMod')
  if (!src) throw new Error('no source EditorScratchpadMod')
  return { install, cache, loaded: await loadProject(cache, src) }
}

async function main() {
  const dry = process.argv.includes('--dry')
  // the GIF, then the sheet the Visuals page would make of it
  const gifBytes = radarGif()
  const gif = decodeGif(gifBytes)
  const sheet = sheetLayout(gif.frames.length, gif.width, gif.height)!
  const rgba = new Uint8Array(sheet.width * sheet.height * 4)
  gif.frames.forEach((f, i) => {
    const ox = (i % sheet.columns) * gif.width, oy = Math.floor(i / sheet.columns) * gif.height
    for (let y = 0; y < gif.height; y++) rgba.set(f.rgba.subarray(y * gif.width * 4, (y + 1) * gif.width * 4), ((oy + y) * sheet.width + ox) * 4)
  })
  const radar = { type: 'sheet' as const, columns: sheet.columns, rows: sheet.rows, frames: gif.frames.length, fps: fpsOf(gif.frames.map((f) => f.delayMs)) }
  console.log(`GIF ${gif.width}x${gif.height}, ${gif.frames.length} frames -> sheet ${sheet.columns}x${sheet.rows} (${sheet.width}x${sheet.height}), ${radar.fps} fps`)

  let { install, cache, loaded } = await state()
  const m = modelFromProject(loaded)
  for (const l of addTest97(m, radar)) console.log(`  ${l}`)
  const errors = checkModel({ model: m, index: cache.index, defs: defsFor(install.gameVersion), loaded, rules: cache.rules, styleChecks: false }).filter((p) => p.level === 'error')
  if (errors.length) { for (const e of errors) console.error(`  error: ${e.message}`); throw new Error('errors: nothing written') }
  const saves = modelToWrites(m, loaded)
  console.log(`plan files to save: ${saves.map((w) => w.path).join(', ') || 'none'}`)
  if (dry) return
  fs.mkdirSync(path.dirname(GIF_OUT), { recursive: true })
  fs.writeFileSync(GIF_OUT, gifBytes)
  const saved = await writeFiles(MOD_DIR, { writes: saves, backup: true, copies: [{ to: RADAR, bytes: new Uint8Array(png(sheet.width, sheet.height, rgba)), replace: true }, ...(fs.existsSync(path.join(MOD_DIR, 'graphics/visuals/edi97_radar.png')) ? [{ to: 'graphics/visuals/edi97_radar.png', remove: true }] : [])] }, rules)
  if (saved.conflicts.length) throw new Error(`conflicts: ${saved.conflicts.join(', ')}`)
  ;({ cache, loaded } = await state())
  const plan = planExport(modelFromProject(loaded), loaded, cache.index, cache.rules, { addDependency: true, addRequired: true })
  const expErrors = plan.problems.filter((p) => p.level === 'error')
  if (expErrors.length) { for (const e of expErrors) console.error(`  export error: ${e.message}`); throw new Error('export errors') }
  const exported = await writeFiles(MOD_DIR, { writes: plan.writes, backup: true }, rules)
  if (exported.conflicts.length) throw new Error(`conflicts: ${exported.conflicts.join(', ')}`)
  console.log(`saved ${saved.written.length} plan files, exported ${exported.written.length} files${saved.backupDir ? `; backups in ${saved.backupDir}` : ''}; test GIF: ${GIF_OUT}`)
  for (const w of plan.writes) console.log(`  ${w.remove ? 'removed' : 'wrote'} ${w.path}`)
}

main().catch((e) => { console.error(e); process.exit(1) })
