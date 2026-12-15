/**
 * Images plan (docs/IMAGES-PLAN.md): the mod's originals, their crops and the files Export builds from
 * them. The original's file changed on disk (same size: rebuilt; another size: a warning when every crop
 * still fits, an error when one doesn't), the hints (resolution, textures, licensing), ids, and another
 * mod's image used where it is without that mod as a dependency.
 */
import type { Problem } from '../api'
import type { CheckContext } from './index'
import { ID_PATTERN, prefixProblem } from './index'
import { batchPath, batchesOf, mayBuild, originalChange, originalHints, sameProportions, type ImageOriginal } from '../originals'
import { effectiveFiles } from '../optimize'
import { sizedOriginals } from '../cropuses'

export function originalProblems(ctx: CheckContext): Problem[] {
  // as Export builds them: free crops sized for their uses
  const list = sizedOriginals(ctx.model)
  const out: Problem[] = []
  const prefix = ctx.model.project.prefix ?? ''
  const files = ctx.loaded.originalFiles
  const ref = (o: ImageOriginal, sub?: string): Problem['ref'] => ({ page: 'images', id: `original:${o.id}`, ...(sub ? { sub } : {}) })
  const seen = new Set<string>()
  const built = new Map<string, string>()
  const deps = new Set(ctx.loaded.modInfo.dependencies.map((d) => d.id))
  for (const o of list) {
    const what = `Original ${o.id}`
    if (seen.has(o.id)) out.push({ level: 'error', area: 'Images', message: `Two originals are named "${o.id}".`, ref: ref(o) })
    seen.add(o.id)
    if (!ID_PATTERN.test(o.id)) out.push({ level: 'error', area: 'Images', message: `${what}: use lowercase letters, digits and _ in its id.`, ref: ref(o) })
    const pp = prefixProblem(prefix, o.id, 'Original', ref(o))
    if (pp) out.push(pp)
    if (o.file && files) {
      const ch = originalChange(o, files[o.file])
      if (ch.kind === 'missing') out.push({ level: 'warning', area: 'Images', message: `${what}: ${o.file} isn't in the mod. Just added? It is written on Save. Otherwise it was moved or deleted, and nothing can be built from it.`, ref: ref(o), file: o.file })
      else if (ch.kind === 'size') {
        const now = files[o.file]!
        if (ch.fits) out.push({ level: 'warning', area: 'Images', message: `${what}: the file is now ${now.w} × ${now.h} (the crops were made on ${o.w} × ${o.h}). Every crop still fits, but check they frame what they should; Export builds from the new file.`, ref: ref(o), file: o.file, key: `origsize:${o.id}:${now.w}x${now.h}` })
        else out.push({ level: 'error', area: 'Images', message: `${what}: the file is now ${now.w} × ${now.h} (the crops were made on ${o.w} × ${o.h}); ${ch.outside.join(', ')} ${ch.outside.length === 1 ? 'lies' : 'lie'} outside it. ${sameProportions(o, now) ? 'It is the same picture at another size: open it on the Images page and Scale the crops to it.' : `Move or resize ${ch.outside.length === 1 ? 'it' : 'them'} on the Images page.`}`, ref: ref(o, ch.outside[0]), file: o.file })
      } else if (ch.kind === 'content') out.push({ level: 'info', area: 'Images', message: `${what}: the file changed (same size); Export rebuilds its images.`, ref: ref(o), file: o.file })
    }
    for (const h of originalHints(o, o.file && files ? files[o.file] : undefined)) {
      // a crop outside the image is reported above when the size changed
      if (h.crop && /outside the image/.test(h.text) && o.file && files && originalChange(o, files[o.file]).kind === 'size') continue
      if (h.level === 'info' && /^No crops yet|^Used where it is/.test(h.text)) continue
      out.push({ level: h.level, area: 'Images', message: `${what}: ${h.text}`, ref: ref(o, h.crop ?? h.batch) })
    }
    if (o.ref && o.credit.sourceMod && o.credit.sourceMod !== 'starsector-core' && !deps.has(o.credit.sourceMod) && o.crops.length) {
      out.push({ level: 'warning', area: 'Images', message: `${what} is ${o.credit.source || o.credit.sourceMod}'s image, used where it is: that mod must be installed. Add it to the mod's dependencies (Saga › Mods), or use an image of your own.`, ref: ref(o) })
    }
    if (mayBuild(o)) for (const b of batchesOf(o)) {
      const p = batchPath(o, b)
      const other = built.get(p)
      if (other) out.push({ level: 'error', area: 'Images', message: `${p} would be built twice (${other} and ${o.id}): rename a crop or an original.`, ref: ref(o) })
      built.set(p, o.id)
    }
  }
  // the optimized plan: a shared file whose crops changed falls back to per image until re-optimized
  const plan = ctx.model.optimized
  if (plan?.active && plan.files.length) {
    for (const s of effectiveFiles(list, plan, files ?? {}).stale) {
      out.push({ level: 'warning', area: 'Images', message: `Optimized images: ${s.file.id} has fallen back to per image (${s.why.join('; ')}), so Export builds those crops' own files. Re-optimize on the Images page (Original) to pack them again.`, ref: { page: 'images', id: 'original:' }, key: `optstale:${s.file.id}:${s.why.join('|')}` })
    }
  }
  return out
}
