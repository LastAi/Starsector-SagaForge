/**
 * Images plan: making the records of originals (sagaforge/originals.json) from files: an imported
 * original (the author's own, or someone else's with permission), an original already in the mod
 * without a record (imported before the plan), and a game image used where it is.
 */
import { imageDims, type ImageCredit, type ImageOriginal } from '../../../shared/originals'
import { project } from '../state/project.svelte'
import { app } from '../state/app.svelte'

/** SHA-1 of the bytes, hex (the main process hashes the originals the same way). */
export async function sha1Hex(bytes: Uint8Array): Promise<string> {
  const d = await crypto.subtle.digest('SHA-1', bytes as BufferSource)
  return [...new Uint8Array(d)].map((b) => b.toString(16).padStart(2, '0')).join('')
}

const baseName = (p: string) => p.replace(/^.*[\\/]/, '').replace(/\.[^.]+$/, '')
const freeId = (base: string) => {
  const list = project.m?.originals ?? []
  let id = base
  for (let n = 2; list.some((o) => o.id === id); n++) id = `${base}_${n}`
  return id
}

/** A record for a file of the mod (on disk or waiting for Save, from `abs`). Returns its id, or null when it can't be read. */
export async function addOriginalRecord(file: string, abs: string | null, credit: ImageCredit): Promise<string | null> {
  const have = project.m?.originals?.find((o) => o.file === file)
  if (have) { project.change((m) => { const o = m.originals?.find((x) => x.file === file); if (o) o.credit = { ...o.credit, ...credit } }); return have.id }
  const known = project.loaded?.originalFiles?.[file]
  let w = known?.w ?? 0, h = known?.h ?? 0, hash = known?.hash ?? ''
  if (!known) {
    const data = abs ? await window.api.readPickedImage(abs) : await window.api.loadImage(file, project.loaded?.sourceId)
    if (!data) return null
    const bytes = new Uint8Array(data.bytes as ArrayLike<number>)
    const d = imageDims(bytes)
    if (!d) return null
    w = d.w; h = d.h; hash = await sha1Hex(bytes)
  }
  const id = freeId(baseName(file).toLowerCase().replace(/[^a-z0-9_]+/g, '_'))
  const rec: ImageOriginal = { id, file, w, h, hash, credit, crops: [] }
  project.change((m) => { (m.originals ??= [], m.originals).push(rec) })
  return id
}

/** A record for a game image used where it is (vanilla's or another mod's): never copied. */
/** `note`: what the author typed (kept in its credits, e.g. a permission they have). */
export async function addGameImageRecord(gamePath: string, sourceId: string, note = ''): Promise<string | null> {
  const have = project.m?.originals?.find((o) => o.ref?.path === gamePath && o.ref.source === sourceId)
  if (have) { if (note) project.change((m) => { const o = m.originals?.find((x) => x.id === have.id); if (o) o.credit.permissionNote = note }); return have.id }
  const data = await window.api.loadImage(gamePath, sourceId)
  if (!data) return null
  const d = imageDims(new Uint8Array(data.bytes as ArrayLike<number>))
  if (!d) return null
  const src = app.index?.sources.find((s) => s.id === sourceId)
  const core = sourceId === 'starsector-core' || !!src?.isCore
  const author = await window.api.sourceAuthor(sourceId)
  const prefix = project.prefix
  const id = freeId(`${prefix}${baseName(gamePath).toLowerCase().replace(/[^a-z0-9_]+/g, '_')}`)
  const rec: ImageOriginal = { id, ref: { path: gamePath, source: sourceId }, w: d.w, h: d.h, credit: { own: false, author: author || undefined, source: core ? 'Starsector' : src?.name ?? sourceId, sourceMod: sourceId }, crops: [] }
  if (!rec.credit.author) delete rec.credit.author
  if (note) rec.credit.permissionNote = note
  project.change((m) => { (m.originals ??= [], m.originals).push(rec) })
  return id
}
