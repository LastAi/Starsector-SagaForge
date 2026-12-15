/**
 * Images plan, optimized packing (the user's decisions of 2026-11-30): next to the per-image files (each
 * original's own, always kept as the fallback) a mod may have an **optimized** plan that packs the
 * per-image files of several of the mod's own originals (files in the mod: its own, or copied with
 * permission) into shared files. One switch on the Images page says which plan Export builds.
 *
 * A shared file holds "units": a per-image file's crops as they were when the plan was made (their
 * shape, place, sharpness and room, and the original's checksum). When any of them changes, the whole
 * shared file falls back to per image (its crops get their own original's files again) and Problems
 * says so until the images are re-optimized. New crops get per-image files until then.
 */
import { texture } from './visualsizes'
import {
  BUILD_VERSION, BUILT_FOLDER, CREDITS_HEAD, PACK_PAD, batchName, batchPath, batchesOf, boxLayout, cropOutside, cropSlice, hashKey, isThirdParty, layoutOf, mayBuild,
  packLayout, packRects, suggestBatches, type BatchLayout, type BuildJob, type ImageBatch, type ImageCrop, type ImageOriginal, type OriginalFileInfo, type Rect
} from './originals'

/** One per-image file's crops inside a shared file. */
export interface PackUnit {
  original: string
  crops: string[]
  mode: 'box' | 'pack'
  whole?: boolean
}

export interface PackFile {
  id: string
  units: PackUnit[]
  /** Each crop's signature when the plan was made ("<original>/<crop>" → signature). */
  sigs: Record<string, string>
}

export interface OptimizedPlan {
  /** Export builds this plan (else the per-image files). */
  active?: boolean
  files: PackFile[]
}

/** What makes a crop's pixels: its place, shape, sharpness and room, and the original's file. */
export function cropSig(o: ImageOriginal, c: ImageCrop, hash = o.hash ?? ''): string {
  return hashKey(JSON.stringify([o.file, hash, o.w, o.h, c.x, c.y, c.w, c.h, c.shape ?? '', c.screenW ?? 0, c.detail ?? 0, c.slack ?? 0, c.parallax ?? 0]))
}
const key = (o: string, c: string) => `${o}/${c}`

/** May take part in optimized packing: a file of the mod Export may build from. */
export const packable = (o: ImageOriginal): boolean => mayBuild(o) && o.crops.length > 0

/** The original with only some of its crops (its own grouping kept for those). */
function withCrops(o: ImageOriginal, keep: Set<string>): ImageOriginal {
  return { ...o, crops: o.crops.filter((c) => keep.has(c.id)), ...(o.batches ? { batches: o.batches.map((b) => ({ ...b, crops: b.crops.filter((k) => keep.has(k)) })).filter((b) => b.crops.length) } : {}) }
}

export interface SharedLayout {
  file: PackFile
  w: number
  h: number
  tex: BatchLayout['tex']
  /** Each unit's own layout and where it sits in the shared file. */
  placed: { unit: PackUnit; layout: BatchLayout; x: number; y: number }[]
}

/** The per-image layout of a unit (as its original would build it alone). */
function unitLayout(o: ImageOriginal, u: PackUnit): BatchLayout {
  const crops = u.crops.map((id) => o.crops.find((c) => c.id === id)).filter((c): c is ImageCrop => !!c)
  return u.mode === 'pack' && crops.length > 1 && !u.whole ? packLayout(o, crops, batchName(u.crops)) : boxLayout(o, crops, batchName(u.crops), !!u.whole)
}

/** Lay out units side by side (each padded), in the smallest power-of-two area that holds them. */
export function placeUnits(items: { unit: PackUnit; layout: BatchLayout }[]): { placed: SharedLayout['placed']; w: number; h: number } {
  const fit = packRects(items.map((i) => ({ w: i.layout.w, h: i.layout.h })))
  return { placed: items.map((it, i) => ({ ...it, x: fit.at[i].x, y: fit.at[i].y })), w: fit.w, h: fit.h }
}

function sharedLayout(file: PackFile, byId: Map<string, ImageOriginal>): SharedLayout {
  const items = file.units.map((u) => ({ unit: u, layout: unitLayout(byId.get(u.original)!, u) }))
  const { placed, w, h } = placeUnits(items)
  return { file, w, h, tex: texture(w, h), placed }
}

export interface Effective {
  /** Shared files that are up to date (built when the plan is active). */
  shared: SharedLayout[]
  /** Shared files fallen back to per image, and why. */
  stale: { file: PackFile; why: string[] }[]
  /** Each original's per-image files (its crops not in a valid shared file). */
  perImage: Map<string, ImageBatch[]>
}

/** Which files Export builds: the optimized plan where it is up to date (when active), per image for the rest. */
export function effectiveFiles(originals: ImageOriginal[], plan: OptimizedPlan | undefined, files: Record<string, OriginalFileInfo | undefined> = {}): Effective {
  const byId = new Map(originals.map((o) => [o.id, o]))
  const shared: SharedLayout[] = []
  const stale: Effective['stale'] = []
  const covered = new Set<string>()
  for (const f of plan?.files ?? []) {
    const why: string[] = []
    for (const u of f.units) {
      const o = byId.get(u.original)
      if (!o) { why.push(`${u.original} is gone`); continue }
      if (!packable(o)) { why.push(`${o.id} can't be built`); continue }
      const hash = (o.file ? files[o.file]?.hash : undefined) ?? o.hash ?? ''
      for (const cid of u.crops) {
        const c = o.crops.find((x) => x.id === cid)
        if (!c) why.push(`${o.id}: ${cid} was deleted`)
        else if (f.sigs[key(o.id, cid)] !== cropSig(o, c, hash)) why.push(f.sigs[key(o.id, cid)] === cropSig(o, c, f.sigs[`${o.id}#hash`] ?? o.hash ?? '') ? `${o.id}'s file changed` : `${o.id}: ${cid} changed`)
      }
    }
    if (why.length) { stale.push({ file: f, why: [...new Set(why)] }); continue }
    if (!plan?.active) continue
    shared.push(sharedLayout(f, byId))
    for (const u of f.units) for (const c of u.crops) covered.add(key(u.original, c))
  }
  const perImage = new Map<string, ImageBatch[]>()
  for (const o of originals) {
    if (!packable(o)) continue
    const rest = new Set(o.crops.filter((c) => !covered.has(key(o.id, c.id))).map((c) => c.id))
    if (!rest.size) { perImage.set(o.id, []); continue }
    perImage.set(o.id, rest.size === o.crops.length ? batchesOf(o) : batchesOf(withCrops(o, rest)))
  }
  return { shared, stale, perImage }
}

const sharedPath = (f: Pick<PackFile, 'id'>) => `${BUILT_FOLDER}/${f.id}.png`

/** Every file Export builds: per image, and the optimized plan's shared files when it is active and up to date. */
export function allBuildJobs(originals: ImageOriginal[], plan: OptimizedPlan | undefined, files: Record<string, OriginalFileInfo | undefined> = {}): BuildJob[] {
  const eff = effectiveFiles(originals, plan, files)
  const out: BuildJob[] = []
  const ok = (o: ImageOriginal) => {
    const info = files[o.file!]
    if (info === undefined && Object.keys(files).length) return false
    return !o.crops.some((c) => cropOutside(c, info ?? o))
  }
  const byId = new Map(originals.map((o) => [o.id, o]))
  for (const o of originals) {
    const batches = eff.perImage.get(o.id)
    if (!batches || !ok(o)) continue
    const info = files[o.file!]
    for (const b of batches) {
      const l = layoutOf(o, b)
      const pad = l.mode === 'pack' ? PACK_PAD : 0
      const geo = { v: BUILD_VERSION, src: o.file, hash: info?.hash ?? o.hash ?? '', w: l.w, h: l.h, parts: l.parts.map((p) => [p.src, p.dst]), pad }
      out.push({ path: batchPath(o, b), original: o.file!, originalId: o.id, w: l.w, h: l.h, parts: l.parts, pad, key: hashKey(JSON.stringify(geo)) })
    }
  }
  for (const s of eff.shared) {
    if (s.placed.some((p) => !ok(byId.get(p.unit.original)!))) continue
    const parts: BuildJob['parts'] = []
    for (const p of s.placed) {
      const o = byId.get(p.unit.original)!
      for (const part of p.layout.parts) parts.push({ crop: `${o.id}/${part.crop}`, src: part.src, dst: { ...part.dst, x: part.dst.x + p.x, y: part.dst.y + p.y }, original: o.file! })
    }
    const geo = { v: BUILD_VERSION, shared: s.file.id, hashes: s.placed.map((p) => byId.get(p.unit.original)!.hash ?? ''), w: s.w, h: s.h, parts: parts.map((p) => [p.original, p.src, p.dst]) }
    out.push({ path: sharedPath(s.file), original: parts[0].original!, originalId: s.file.id, w: s.w, h: s.h, parts, pad: PACK_PAD, key: hashKey(JSON.stringify(geo)) })
  }
  return out
}

/** Where a crop is: its shared file when the optimized plan is active and up to date, else its per-image file. */
export function cropSliceIn(originals: ImageOriginal[], plan: OptimizedPlan | undefined, originalId: string, cropId: string, files: Record<string, OriginalFileInfo | undefined> = {}): { path: string; rect: Rect; detail: number } | null {
  const eff = effectiveFiles(originals, plan, files)
  for (const s of eff.shared) for (const p of s.placed) {
    if (p.unit.original !== originalId || !p.unit.crops.includes(cropId)) continue
    const sl = p.layout.slices.find((x) => x.crop === cropId)!
    return { path: sharedPath(s.file), rect: { ...sl.rect, x: sl.rect.x + p.x, y: sl.rect.y + p.y }, detail: sl.detail }
  }
  const o = originals.find((x) => x.id === originalId)
  if (!o) return null
  for (const b of eff.perImage.get(originalId) ?? []) {
    if (!b.crops.includes(cropId)) continue
    const s = layoutOf(o, b).slices.find((x) => x.crop === cropId)!
    return { path: batchPath(o, b), rect: s.rect, detail: s.detail }
  }
  return null
}

/**
 * A crop as the game shows it (visuals' `crop:<original>/<crop>`): the file it is in (its built file,
 * a shared file of the optimized plan, or the game's own file for an image used where it is) and its
 * rectangle there, in that file's pixels. `files`: the originals' files as they are now (as Export).
 */
export function cropView(originals: ImageOriginal[], plan: OptimizedPlan | undefined, originalId: string, cropId: string, files: Record<string, OriginalFileInfo | undefined> = {}): { path: string; rect: Rect; detail: number } | null {
  const o = originals.find((x) => x.id === originalId)
  if (!o || !o.crops.some((c) => c.id === cropId)) return null
  return cropSliceIn(originals, plan, originalId, cropId, files) ?? cropSlice(o, cropId)
}

/** SagaLib's view reference (1.5.0): the file, then `#x,y,w,h` in its pixels. */
export const viewRef = (path: string, r: Rect): string => `${path}#${[r.x, r.y, r.w, r.h].map((n) => Number(n.toFixed(2))).join(',')}`

/** Turns `crop:` references into SagaLib views; others stay as they are; an unknown crop stays (Problems reports it). */
export function cropResolver(originals: ImageOriginal[], plan: OptimizedPlan | undefined, files: Record<string, OriginalFileInfo | undefined> = {}): (ref: string) => string {
  return (ref) => {
    const m = /^crop:(.+)\/([^/]+)$/.exec(ref.trim())
    if (!m) return ref
    const v = cropView(originals, plan, m[1], m[2], files)
    return v ? viewRef(v.path, v.rect) : ref
  }
}

/** Video memory of everything Export builds (the active plan). */
export function builtMb(originals: ImageOriginal[], plan: OptimizedPlan | undefined): number {
  const eff = effectiveFiles(originals, plan)
  let mb = eff.shared.reduce((a, s) => a + s.tex.mb, 0)
  for (const o of originals) for (const b of eff.perImage.get(o.id) ?? []) mb += layoutOf(o, b).tex.mb
  return mb
}

// ---------------------------------------------------------------- the estimate

/** Every way to split n items into groups (restricted growth strings). */
function* partitions(n: number): Generator<number[][]> {
  const a = new Array(n).fill(0)
  function* rec(i: number, max: number): Generator<number[][]> {
    if (i === n) { const g: number[][] = []; a.forEach((x, k) => (g[x] ??= []).push(k)); yield g; return }
    for (let x = 0; x <= max + 1; x++) { a[i] = x; yield* rec(i + 1, Math.max(max, x)) }
  }
  if (n) yield* rec(1, 0)
}

export interface Estimate {
  /** The originals taken into account (the mod's own, with crops). */
  originals: string[]
  /** Left out, and why. */
  skipped: { id: string; why: string }[]
  perImage: { files: number; mb: number }
  optimized: { files: number; mb: number; shared: SharedLayout[]; alone: number }
  /** The plan files to save (shared files only: units that gain nothing stay per image). */
  plan: PackFile[]
}

/**
 * Pack the per-image files of these originals across originals: the cheapest grouping (every one for a
 * few files, pairs merged greedily for more). Ties: fewer files. Units alone stay per image.
 */
export function estimatePacking(all: ImageOriginal[], ids: string[], prefix: string, taken: string[] = [], files: Record<string, OriginalFileInfo | undefined> = {}): Estimate {
  const skipped: Estimate['skipped'] = []
  const used: ImageOriginal[] = []
  for (const id of ids) {
    const o = all.find((x) => x.id === id)
    if (!o) continue
    if (!mayBuild(o)) skipped.push({ id, why: isThirdParty(o) && !o.file ? "someone else's image, used where it is (never built)" : "someone else's image without permission" })
    else if (!o.crops.length) skipped.push({ id, why: 'no crops' })
    else used.push(o)
  }
  const units: { unit: PackUnit; layout: BatchLayout }[] = []
  for (const o of used) for (const b of batchesOf(o)) units.push({ unit: { original: o.id, crops: b.crops, mode: b.mode, ...(b.whole ? { whole: true } : {}) }, layout: layoutOf(o, b) })
  const perMb = units.reduce((a, u) => a + u.layout.tex.mb, 0)
  const groupMb = (g: number[]) => (g.length === 1 ? units[g[0]].layout.tex.mb : texture(placeUnits(g.map((i) => units[i])).w, placeUnits(g.map((i) => units[i])).h).mb)
  let groups: number[][] = units.map((_, i) => [i])
  if (units.length > 1 && units.length <= 7) {
    let best = { g: groups, mb: perMb }
    const memo = new Map<string, number>()
    const cost = (g: number[]) => { const k = g.join(','); let v = memo.get(k); if (v === undefined) { v = groupMb(g); memo.set(k, v) } return v }
    for (const g of partitions(units.length)) {
      const mb = g.reduce((a, x) => a + cost(x), 0)
      if (mb < best.mb - 1e-9 || (Math.abs(mb - best.mb) < 1e-9 && g.length < best.g.length)) best = { g, mb }
    }
    groups = best.g
  } else if (units.length > 7) {
    for (;;) {
      let gain = 1e-9, pick: [number, number] | null = null
      for (let i = 0; i < groups.length; i++) for (let j = i + 1; j < groups.length; j++) {
        const d = groupMb(groups[i]) + groupMb(groups[j]) - groupMb([...groups[i], ...groups[j]])
        if (d > gain) { gain = d; pick = [i, j] }
      }
      if (!pick) break
      groups = [...groups.filter((_, k) => k !== pick![0] && k !== pick![1]), [...groups[pick[0]], ...groups[pick[1]]]]
    }
  }
  const byId = new Map(all.map((o) => [o.id, o]))
  const names = new Set(taken)
  const plan: PackFile[] = []
  for (const g of groups.filter((x) => x.length > 1)) {
    let n = 1
    while (names.has(`${prefix}packed${n}`)) n++
    const id = `${prefix}packed${n}`
    names.add(id)
    const sigs: Record<string, string> = {}
    for (const i of g) { const u = units[i].unit, o = byId.get(u.original)!, hash = (o.file ? files[o.file]?.hash : undefined) ?? o.hash ?? ''; sigs[`${o.id}#hash`] = hash; for (const cid of u.crops) sigs[key(o.id, cid)] = cropSig(o, o.crops.find((c) => c.id === cid)!, hash) }
    plan.push({ id, units: g.map((i) => units[i].unit), sigs })
  }
  const shared = plan.map((f) => sharedLayout(f, byId))
  const alone = groups.filter((x) => x.length === 1).length
  return {
    originals: used.map((o) => o.id), skipped,
    perImage: { files: units.length, mb: perMb },
    optimized: { files: shared.length + alone, mb: shared.reduce((a, s) => a + s.tex.mb, 0) + groups.filter((x) => x.length === 1).reduce((a, x) => a + units[x[0]].layout.tex.mb, 0), shared, alone },
    plan
  }
}

/** Save an estimate as the optimized plan: its shared files replace the plan's files that hold any of these originals. */
export function applyEstimate(plan: OptimizedPlan | undefined, est: Estimate): OptimizedPlan {
  const these = new Set(est.originals)
  const kept = (plan?.files ?? []).filter((f) => !f.units.some((u) => these.has(u.original)))
  return { active: true, files: [...kept, ...est.plan] }
}

/** The originals an optimized plan packs (to re-optimize them). */
export const planOriginals = (plan: OptimizedPlan | undefined): string[] => [...new Set((plan?.files ?? []).flatMap((f) => f.units.map((u) => u.original)))]

/** Credits rows for shared files: every original in it, with its source and author. */
export function sharedCredits(eff: Effective, originals: ImageOriginal[], modName: string, modAuthor: string): string[][] {
  const byId = new Map(originals.map((o) => [o.id, o]))
  // only shared files that hold someone else's image (copied with permission), and only those originals
  return eff.shared.filter((s) => s.placed.some((p) => isThirdParty(byId.get(p.unit.original)!))).map((s) => {
    const os = [...new Set(s.placed.map((p) => p.unit.original))].map((id) => byId.get(id)!).filter(isThirdParty)
    const uniq = (l: string[]) => [...new Set(l.filter(Boolean))].join('; ')
    return [
      sharedPath(s.file),
      uniq(os.map((o) => (o.file ?? '').replace(/^.*\//, ''))),
      uniq(os.map((o) => o.credit.source || (isThirdParty(o) ? '' : modName))),
      uniq(os.map((o) => o.credit.author || (isThirdParty(o) ? '' : modAuthor))),
      uniq(os.map((o) => o.credit.licence ?? '')),
      uniq(os.filter(isThirdParty).map((o) => `${o.id}: permission: ${o.credit.permissionNote || 'yes'}`))
    ]
  })
}

const csvCell = (s: string) => (/[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s)

/** The credits record for what Export builds (the active plan): per-image files, shared files, game images used in place. */
export function allCreditsText(originals: ImageOriginal[], plan: OptimizedPlan | undefined, modName: string, modAuthor: string, extraRows: string[][] = []): string | null {
  const eff = effectiveFiles(originals, plan)
  const rows: string[][] = []
  for (const o of originals) {
    // only others' images need a credit (the user, 2026-11-30): the author's own are left out
    if (!o.crops.length || !isThirdParty(o)) continue
    const orig = o.ref ? o.ref.path : (o.file ?? '').replace(/^.*\//, '')
    const source = o.credit.source || (isThirdParty(o) ? '' : modName)
    const author = o.credit.author || (isThirdParty(o) ? '' : modAuthor)
    const perm = isThirdParty(o) ? (o.credit.permission ? `permission: ${o.credit.permissionNote || 'yes'}` : `used in place, not copied${o.credit.permissionNote ? `; ${o.credit.permissionNote}` : ''}`) : ''
    if (mayBuild(o)) for (const b of eff.perImage.get(o.id) ?? []) rows.push([batchPath(o, b), orig, source, author, o.credit.licence ?? '', perm])
    else rows.push([`(in place) ${o.ref?.path ?? orig}`, orig, source, author, o.credit.licence ?? '', perm])
  }
  rows.push(...sharedCredits(eff, originals, modName, modAuthor))
  // shared plugins: images of other mods' visuals and image sets the mod's visuals show (referenced)
  rows.push(...extraRows)
  if (!rows.length) return null
  return [CREDITS_HEAD, 'file,original,source,author,licence,permission', ...rows.map((r) => r.map(csvCell).join(','))].join('\n') + '\n'
}

export { suggestBatches }
