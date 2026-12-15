/**
 * Images plan (docs/IMAGES-PLAN.md): the main-process side of originals. Builds the batch files Export
 * writes (decoding the original, composing, PNG with the build stamp), lists the built files with
 * their stamps, and tells whose image a picked file is (a game source other than the active mod: vanilla
 * or another mod, never copied without permission). Only reads; Export writes through writeFiles.
 */
import fsp from 'node:fs/promises'
import path from 'node:path'
import zlib from 'node:zlib'
import { isFile, walk } from './install'
import { isInside, realpathLoose } from './workspace'
import { parseLooseObject } from '../shared/loosejson'
import { BUILT_FOLDER, type BuildJob } from '../shared/originals'
import { composeJob, decodePng, encodePng, readStamp, type Rgba } from '../shared/imagebuild'
import type { SourceInfo } from '../shared/api'

const inflate = (b: Uint8Array) => new Uint8Array(zlib.inflateSync(b))
const deflate = (b: Uint8Array) => new Uint8Array(zlib.deflateSync(b, { level: 9 }))

/** Decodes what isn't a PNG (JPEG, WebP): Electron's nativeImage in the app. */
export type DecodeOther = (abs: string) => Rgba | null

export interface BuiltResult { path: string; bytes?: Uint8Array; error?: string }

/** Decode an original: PNG here (exact, with its alpha), others through `other`. */
export async function decodeOriginal(abs: string, other: DecodeOther): Promise<Rgba> {
  const bytes = new Uint8Array(await fsp.readFile(abs))
  if (bytes[0] === 0x89 && bytes[1] === 0x50) return decodePng(bytes, inflate)
  const r = other(abs)
  if (!r) throw new Error('Saga Forge can\'t read this image (PNG, JPEG or WebP)')
  return r
}

/** Build the given batch files from the mod's originals (each original decoded once). */
export async function buildImages(modDir: string, jobs: BuildJob[], other: DecodeOther): Promise<BuiltResult[]> {
  const out: BuiltResult[] = []
  // a job reads its original, or several (a shared file of the optimized plan); jobs of one original run
  // together, and a decoded original is dropped once no later job needs it
  const sourcesOf = (j: BuildJob) => [...new Set([j.original, ...j.parts.map((p) => p.original ?? j.original)])]
  const order = [...jobs].sort((a, b) => (sourcesOf(a).length - sourcesOf(b).length) || a.original.localeCompare(b.original))
  const lastUse = new Map<string, number>()
  order.forEach((j, i) => { for (const s of sourcesOf(j)) lastUse.set(s, i) })
  const cache = new Map<string, Rgba>()
  const load = async (rel: string): Promise<Rgba> => {
    const safe = rel.replace(/\\/g, '/')
    if (!safe.startsWith('sagaforge/originals/') || safe.split('/').includes('..')) throw new Error(`${rel} is not in sagaforge/originals`)
    let img = cache.get(safe)
    if (!img) {
      const abs = path.join(modDir, ...safe.split('/'))
      if (!isFile(abs)) throw new Error(`${safe}: the original is missing`)
      try { img = await decodeOriginal(abs, other) } catch (e) { throw new Error(`${safe}: ${e instanceof Error ? e.message : String(e)}`) }
      cache.set(safe, img)
    }
    return img
  }
  for (const [i, j] of order.entries()) {
    try {
      const srcs = new Map<string, Rgba>()
      for (const s of sourcesOf(j)) srcs.set(s, await load(s))
      out.push({ path: j.path, bytes: encodePng(composeJob((o) => srcs.get(o ?? j.original)!, j), deflate, j.key) })
    } catch (e) { out.push({ path: j.path, error: e instanceof Error ? e.message : String(e) }) }
    for (const [s, last] of lastUse) if (last === i) cache.delete(s.replace(/\\/g, '/'))
  }
  return out
}

/** The PNGs in the mod's build folder, with their build stamp (null: made by hand). */
export async function listBuilt(modDir: string): Promise<{ path: string; stamp: string | null }[]> {
  const root = path.join(modDir, ...BUILT_FOLDER.split('/'))
  const out: { path: string; stamp: string | null }[] = []
  for (const f of await walk(root, ['.png'])) {
    let stamp: string | null = null
    try {
      const fh = await fsp.open(f, 'r')
      try { const buf = new Uint8Array(65536); const { bytesRead } = await fh.read(buf, 0, buf.length, 0); stamp = readStamp(buf.subarray(0, bytesRead)) } finally { await fh.close() }
    } catch { /* unreadable: treated as made by hand */ }
    out.push({ path: path.relative(modDir, f).replace(/\\/g, '/'), stamp })
  }
  return out
}

/** A mod's author from its mod_info.json (empty when it has none). */
export async function sourceAuthor(dir: string): Promise<string> {
  try { return String(parseLooseObject(await fsp.readFile(path.join(dir, 'mod_info.json'), 'utf8')).value.author ?? '') } catch { return '' }
}

export interface ImageOwner { sourceId: string; name: string; author: string; core: boolean; gamePath: string }

/**
 * Whose image a file is: a game source's (vanilla or a mod other than the active one), with the mod's
 * author from its mod_info.json; null when it lies in no other source (the author's own, as far as
 * Saga Forge can tell).
 */
export async function ownerOf(abs: string, sources: SourceInfo[], activeId: string | null): Promise<ImageOwner | null> {
  const real = realpathLoose(abs)
  for (const s of sources) {
    if (s.id === activeId) continue
    for (const root of [s.realDir, s.dir]) {
      if (!root || !isInside(real, realpathLoose(root))) continue
      let author = s.isCore ? 'Fractal Softworks' : ''
      if (!s.isCore) {
        try { author = String(parseLooseObject(await fsp.readFile(path.join(s.dir, 'mod_info.json'), 'utf8')).value.author ?? '') } catch { /* no author */ }
      }
      return { sourceId: s.id, name: s.isCore ? 'Starsector' : s.name, author, core: s.isCore, gamePath: path.relative(realpathLoose(root), real).replace(/\\/g, '/') }
    }
  }
  return null
}
