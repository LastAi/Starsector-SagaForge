/**
 * #97 (SagaLib 1.5): the mod's visuals (Visuals page) and the dialog nodes that show them. What
 * SagaLib itself reports as errors when it reads the file (VisualsDef.parse) is caught here first,
 * plus the editor's own checks from the #96 demo: layers out of depth order, full-frame layers too
 * small for their parallax, the dropped letterbox, and sizes (Check mod, from the images themselves).
 */
import { planeMatrix } from '../pose'
import type { Problem } from '../api'
import type { CheckContext } from './index'
import { ID_PATTERN, prefixProblem } from './index'
import {
  coverShortfall, depthOf, depthOrderBreaks, frameSize, freedWidth, isGaugeLayer, isNestedLayer, isTextLayer, layerSize, nestingProblems, lookImages, parseImageRef, pickOf, visualUsers, FONT_KEYS, FORMAT_PICKS, TEXT_FORMATS,
  visualsWithShared, type VisualDef, type VisualLook
} from '../visuals'
import { justOver, overLimit } from '../visualsizes'

export function visualProblems(ctx: CheckContext): Problem[] {
  const m = ctx.model
  const out: Problem[] = []
  const visuals = m.visuals ?? []
  // shared plugins: other installed mods' visuals and image sets count (Mods checks that their mod is listed)
  const withShared = visualsWithShared(visuals, ctx.index.sagaVisuals)
  const ids = new Set(withShared.map((v) => v.id))
  const ref = (id: string, sub?: string): Problem['ref'] => ({ page: 'visuals', id, ...(sub ? { sub } : {}) })
  const name = (v: VisualDef) => (v.name && v.name !== v.id ? `"${v.name}" (${v.id})` : v.id)
  const people = new Set([...m.people.map((p) => p.id), ...(ctx.index.people ?? []).map((p) => p.id), 'player'])
  const items = new Set([...m.items.map((i) => i.id), ...(ctx.index.items ?? []).map((i) => i.id)])
  const ships = new Set([...(ctx.index.variants ?? []).map((v) => v.id), ...(ctx.index.hulls ?? []).map((h) => h.id)])
  const ills = new Set([...Object.keys(m.project.illustrations ?? {}).map((k) => `illustrations:${k}`), ...(ctx.index.illustrations ?? []).map((i) => `${i.category}:${i.key}`)])
  const categories = new Set((ctx.index.illustrations ?? []).map((i) => i.category))

  /** Problems with one image reference (`where`: "its picture", "layer x"). */
  const refProblems = (v: VisualDef, r: string, where: string, allowVisual = false) => {
    const p = parseImageRef(r, allowVisual ? ids : undefined)
    const at = `Visual ${name(v)}, ${where}`
    if (p.kind === 'illustration') {
      const key = `${p.category}:${p.key}`
      if (ills.has(key)) return
      // the index reads only illustration-like categories: another category can't be checked
      if (p.category !== 'illustrations' && !categories.has(p.category)) out.push({ level: 'info', area: 'Visual', message: `${at}: "${r}" is in settings.json category "${p.category}", which the editor doesn't read; SagaLib finds it if the game has it.`, ref: ref(v.id), key: `visref:${v.id}:${r}` })
      else out.push({ level: 'warning', area: 'Visual', message: `${at}: "${r}" isn't an illustration of the game, the mod or an installed mod: SagaLib draws nothing there (and logs it). Pick one, or import the picture.`, ref: ref(v.id), key: `visref:${v.id}:${r}` })
    } else if (p.kind === 'person' && !people.has(p.id)) out.push({ level: 'warning', area: 'Visual', message: `${at}: person "${p.id}" isn't one of the mod's people or a person the game knows: SagaLib draws nothing (and logs it).`, ref: ref(v.id), key: `visref:${v.id}:${r}` })
    else if (p.kind === 'item' && !items.has(p.id)) out.push({ level: 'warning', area: 'Visual', message: `${at}: item "${p.id}" isn't one of the mod's items or a commodity or special item the game has.`, ref: ref(v.id), key: `visref:${v.id}:${r}` })
    else if (p.kind === 'ship' && ships.size && !ships.has(p.id)) out.push({ level: 'warning', area: 'Visual', message: `${at}: "${p.id}" isn't a ship variant or hull the game has.`, ref: ref(v.id), key: `visref:${v.id}:${r}` })
    else if (p.kind === 'set') {
      const set = (m.imageSets ?? []).find((s) => s.id === p.set) ?? (ctx.index.sagaImageSets ?? []).find((s) => s.id === p.set)
      if (!set) out.push({ level: 'error', area: 'Visual', message: `${at}: there is no image set "${p.set}" (Visuals › Image sets, or an installed mod's).`, ref: ref(v.id), key: `visset:${v.id}:${r}` })
      else if (p.key && !/\{\$/.test(p.key) && !(p.key in set.images)) out.push({ level: 'error', area: 'Visual', message: `${at}: image set ${p.set} has no "${p.key}".`, ref: ref(v.id), key: `vissetkey:${v.id}:${r}` })
    } else if (p.kind === 'crop') {
      // Images › Original: Export writes it as a part (a SagaLib view) of the file it is built into
      const o = (m.originals ?? []).find((x) => x.id === p.original)
      if (!o) out.push({ level: 'error', area: 'Visual', message: `${at}: there is no original "${p.original}" (Images › Original), so its crop "${p.crop}" can't be shown. Pick another crop.`, ref: ref(v.id), key: `viscrop:${v.id}:${r}` })
      else if (!o.crops.some((c) => c.id === p.crop)) out.push({ level: 'error', area: 'Visual', message: `${at}: the original ${o.id} has no crop "${p.crop}" (deleted or renamed?). Pick another, or make it again on Images › Original.`, ref: ref(v.id), key: `viscrop:${v.id}:${r}` })
      else if (o.ref && !o.ref.path) out.push({ level: 'error', area: 'Visual', message: `${at}: the original ${o.id} has no file.`, ref: ref(v.id), key: `viscrop:${v.id}:${r}` })
    } else if (p.kind === 'file') {
      if (/\s/.test(p.path)) out.push({ level: 'error', area: 'Visual', message: `${at}: the path "${p.path}" has a space; rename the file (the game's paths and SF_Layer can't take one).`, ref: ref(v.id), key: `visspace:${v.id}:${p.path}` })
      if (ctx.files && ctx.files[p.path] === false) out.push({ level: 'error', area: 'Visual', message: `${at}: ${p.path} doesn't exist in the mod, the game or an installed mod.`, ref: ref(v.id), key: `visfile:${v.id}:${p.path}` })
    }
  }
  const animProblems = (v: VisualDef, l: VisualLook, where: string) => {
    const a = l.animation
    if (!a || a.type === 'none') return
    const at = `Visual ${name(v)}, ${where}`
    if ((a.type === 'frames' || a.type === 'slideshow') && lookImages(l).length < 2) out.push({ level: 'warning', area: 'Visual', message: `${at}: a ${a.type} animation needs two or more images; only one shows.`, ref: ref(v.id), key: `visanim:${v.id}:${where}` })
    if (a.type === 'sheet') {
      const cells = Math.max(1, a.columns ?? 1) * Math.max(1, a.rows ?? 1)
      if (cells < 2) out.push({ level: 'warning', area: 'Visual', message: `${at}: a sheet animation needs columns × rows of two or more; one frame shows.`, ref: ref(v.id), key: `vissheet:${v.id}:${where}` })
      if ((a.frames ?? 0) > cells) out.push({ level: 'error', area: 'Visual', message: `${at}: ${a.frames} frames don't fit in ${a.columns ?? 1} × ${a.rows ?? 1} cells; SagaLib uses ${cells}.`, ref: ref(v.id), key: `visframes:${v.id}:${where}` })
    }
  }

  const seen = new Set<string>()
  for (const v of visuals) {
    if (v.inactive) continue
    if (!v.id || !ID_PATTERN.test(v.id)) out.push({ level: 'error', area: 'Visual', message: `Visual id "${v.id}": use lowercase letters, digits and _ only (rule commands name it).`, ref: ref(v.id), key: `visid:${v.id}` })
    const pp = prefixProblem(m.project.prefix, v.id, 'Visual', ref(v.id))
    if (pp) out.push(pp)
    if (seen.has(v.id)) out.push({ level: 'error', area: 'Visual', message: `Two visuals have the id "${v.id}"; SagaLib keeps the last one read.`, ref: ref(v.id), key: `visdup:${v.id}` })
    seen.add(v.id)
    const layers = v.layers ?? []
    if (!lookImages(v).length && !layers.length) { out.push({ level: 'error', area: 'Visual', message: `Visual ${name(v)} has no picture (an image, images or layers): SagaLib skips it.`, ref: ref(v.id), key: `visempty:${v.id}` }); continue }
    for (const r of lookImages(v)) refProblems(v, r, 'its picture')
    animProblems(v, v, 'its picture')
    // formats: the user's picks
    if (v.format === 'letterbox') out.push({ level: 'warning', area: 'Visual', message: `Visual ${name(v)}: the letterbox format was dropped for now (the user, 2026-11-29). SagaLib still shows it; pick another format.`, ref: ref(v.id), key: `visletterbox:${v.id}` })
    const pick = pickOf(v)
    if (pick?.littleText) out.push({ level: 'info', area: 'Visual', message: `Visual ${name(v)}: a banner 300 high leaves room for about 5 lines of text; keep it for scenes with little text (248 or 165 for the others).`, ref: ref(v.id), key: `vis300:${v.id}` })
    if (v.widenText && !freedWidth(v)) out.push({ level: 'warning', area: 'Visual', message: `Visual ${name(v)}: widenText does nothing with format ${v.format ?? 'standard'}${v.width ? ` ${v.width} wide` : ''} (only a picture narrower than the 480 column leaves the text room).`, ref: ref(v.id), key: `viswiden:${v.id}` })
    if (v.bannerText && v.format !== 'banner') out.push({ level: 'warning', area: 'Visual', message: `Visual ${name(v)}: bannerText only works with format banner; SagaLib ignores it.`, ref: ref(v.id), key: `visbt:${v.id}` })
    // layers
    const lids = new Set<string>()
    layers.forEach((l, i) => {
      const where = `layer ${l.id || i + 1}`
      if (isTextLayer(l)) {
        // dynamic visuals: a text layer
        if (!l.text?.trim()) out.push({ level: 'warning', area: 'Visual', message: `Visual ${name(v)}, ${where} is a text layer with no text.`, ref: ref(v.id, String(i)), key: `vistext:${v.id}:${i}` })
        for (const f of [...(l.text ?? '').matchAll(/\{\$[A-Za-z0-9_.]+:([A-Za-z]+)\}/g)].map((x) => x[1])) if (!(TEXT_FORMATS as readonly string[]).includes(f)) out.push({ level: 'error', area: 'Visual', message: `Visual ${name(v)}, ${where}: unknown format "${f}" (${TEXT_FORMATS.join(', ')}); the value shows as it is.`, ref: ref(v.id, String(i)), key: `visfmt:${v.id}:${i}:${f}` })
        if (l.font && !l.font.includes('/') && !(FONT_KEYS as readonly string[]).includes(l.font)) out.push({ level: 'error', area: 'Visual', message: `Visual ${name(v)}, ${where}: font "${l.font}" isn't one of the game's (${FONT_KEYS.join(', ')}) or a .fnt path; insignia is used.`, ref: ref(v.id, String(i)), key: `visfont:${v.id}:${i}` })
        if (l.renderer === 'lazylib' && !m.project.mods?.some((d) => d.id === 'lw_lazylib' && d.use === 'required')) out.push({ level: 'info', area: 'Visual', message: `Visual ${name(v)}, ${where} asks for LazyLib's fonts, but LazyLib isn't in the mod's list: where it isn't installed the game's labels draw it (Saga › Mods to require it).`, ref: ref(v.id, String(i)), key: `vislazy:${v.id}:${i}` })
        if (lookImages(l).length) out.push({ level: 'warning', area: 'Visual', message: `Visual ${name(v)}, ${where} is a text layer: its image is ignored.`, ref: ref(v.id, String(i)), key: `vistextimg:${v.id}:${i}` })
      } else if (isNestedLayer(l)) {
        // nested visuals: what's wrong with the visual named is reported below (nestingProblems)
        if (lookImages(l).length) out.push({ level: 'warning', area: 'Visual', message: `Visual ${name(v)}, ${where} shows visual "${l.visual}": its image is ignored.`, ref: ref(v.id, String(i)), key: `visnestimg:${v.id}:${i}` })
      } else if (isGaugeLayer(l)) {
        const gv = (x: string | number | undefined, what: string) => {
          if (x == null || typeof x === 'number') return
          const s = String(x).trim()
          if (s.startsWith('$') ? !/^\$[A-Za-z0-9_.]+$/.test(s) : !/\{\$[A-Za-z0-9_.]+/.test(s) && !Number.isFinite(Number(s)))
            out.push({ level: 'error', area: 'Visual', message: `Visual ${name(v)}, ${where}: ${what} "${s}" should be a number, a $memory key or a text with {$key}.`, ref: ref(v.id, String(i)), key: `visgauge:${v.id}:${i}:${what}` })
        }
        gv(l.value, 'value')
        gv(l.max, 'max')
        if (l.type === 'icons' && Number(l.max) > 20) out.push({ level: 'error', area: 'Visual', message: `Visual ${name(v)}, ${where}: an icon row draws at most 20 icons.`, ref: ref(v.id, String(i)), key: `visicons:${v.id}:${i}` })
        for (const r of [l.fillImage, l.emptyImage]) if (r?.trim()) refProblems(v, r.trim(), where)
        if (lookImages(l).length) out.push({ level: 'warning', area: 'Visual', message: `Visual ${name(v)}, ${where} is a ${l.type}: use its fill and empty images; its image is ignored.`, ref: ref(v.id, String(i)), key: `visgaugeimg:${v.id}:${i}` })
      } else if (!lookImages(l).length) out.push({ level: 'error', area: 'Visual', message: `Visual ${name(v)}, ${where} has no image: SagaLib skips it.`, ref: ref(v.id, String(i)), key: `vislayer:${v.id}:${i}` })
      // #97 the clock: what turns and grows reads numbers; a face needs two directions; a pose is for image and hand layers
      const poseOk = !isTextLayer(l) && !isNestedLayer(l) && !isGaugeLayer(l)
      const num = (x: string | number | undefined, what: string) => {
        if (x == null || typeof x === 'number') return
        const s = String(x).trim()
        if (s.startsWith('$') ? !/^\$[A-Za-z0-9_.]+$/.test(s) : !/\{\$[A-Za-z0-9_.]+/.test(s) && !Number.isFinite(Number(s)))
          out.push({ level: 'error', area: 'Visual', message: `Visual ${name(v)}, ${where}: ${what} "${s}" should be a number, a $memory key or a text with {$key}.`, ref: ref(v.id, String(i)), key: `vispose:${v.id}:${i}:${what}` })
      }
      if (poseOk) {
        num(l.turn, 'turn')
        num(l.grow, 'grow')
        if (l.type === 'hand') { num(l.value, 'value'); num(l.max, 'max') }
        if (l.plane && !planeMatrix(l.plane.up, l.plane.right)) out.push({ level: 'error', area: 'Visual', message: `Visual ${name(v)}, ${where}: its face's 12 and 3 o'clock make no surface (one at the centre, or both on one line): it is drawn flat. Pick the face again.`, ref: ref(v.id, String(i)), key: `visplane:${v.id}:${i}` })
      } else if (l.origin || l.turn != null || l.grow != null || l.plane) out.push({ level: 'warning', area: 'Visual', message: `Visual ${name(v)}, ${where}: a pivot, turn, grow and face are for image and hand layers; SagaLib ignores them here.`, ref: ref(v.id, String(i)), key: `visposetype:${v.id}:${i}` })
      for (const c of l.show ?? []) if (!/^\s*(!\s*\$[A-Za-z0-9_.]+|\$[A-Za-z0-9_.]+(\s*(==|!=|>=|<=|>|<)\s*.+)?)\s*$/.test(c)) out.push({ level: 'error', area: 'Visual', message: `Visual ${name(v)}, ${where}: show condition "${c}" should be $key, !$key or $key <op> value (== != < > <= >=); no "or" (a plugin can set a flag). The layer stays hidden.`, ref: ref(v.id, String(i)), key: `visshow:${v.id}:${i}:${c}` })
      for (const r of lookImages(l)) refProblems(v, r, where)
      animProblems(v, l, where)
      if (l.id) {
        if (lids.has(l.id)) out.push({ level: 'warning', area: 'Visual', message: `Visual ${name(v)} has two layers "${l.id}"; SF_Layer and the focus find the first.`, ref: ref(v.id, String(i)), key: `vislid:${v.id}:${l.id}` })
        if (!ID_PATTERN.test(l.id)) out.push({ level: 'error', area: 'Visual', message: `Visual ${name(v)}: layer id "${l.id}": use lowercase letters, digits and _ only (rule commands name it).`, ref: ref(v.id, String(i)), key: `vislidp:${v.id}:${l.id}` })
        lids.add(l.id)
      }
      // a full-frame layer (its size set) must be its parallax larger than the frame on every side
      if (l.width && l.height) {
        const need = coverShortfall(v, l, layerSize(l, null))
        if (need) out.push({ level: 'warning', area: 'Visual', message: `Visual ${name(v)}, ${where} fills the frame but is ${Math.round(l.width * (l.scale ?? 1))} × ${Math.round(l.height * (l.scale ?? 1))}: with parallax ${l.parallax ?? 0} its edge shows when it moves. It needs ${need[0]} × ${need[1]} (Fit to the frame).`, ref: ref(v.id, String(i)), key: `viscover:${v.id}:${i}` })
      }
    })
    const breaks = depthOrderBreaks(v)
    if (breaks.length) out.push({ level: 'warning', area: 'Visual', message: `Visual ${name(v)}: layers out of depth order (${breaks.map((i) => layers[i].id || `layer ${i + 1}`).join(', ')}). SagaLib draws them as listed, back to front, and ${v.parallaxStyle === 'pivot' ? '' : 'with the camera style '}a nearer layer moves more: list them by parallax, smallest first (Order by depth).`, ref: ref(v.id), key: `visdepth:${v.id}` })
    // depth of field
    const dof = v.depthOfField
    if (dof) {
      if (dof.focus != null && dof.focus !== '' && !Number.isFinite(depthOf(v, dof.focus))) out.push({ level: 'warning', area: 'Visual', message: `Visual ${name(v)}: depth-of-field focus "${dof.focus}" is neither a layer id, background nor a depth: no depth of field.`, ref: ref(v.id), key: `visfocus:${v.id}` })
      for (const p of dof.follow ?? []) if (!Number.isFinite(depthOf(v, p.focus))) out.push({ level: 'warning', area: 'Visual', message: `Visual ${name(v)}: follow point at x ${p.x} has focus "${p.focus}", which names nothing; SagaLib skips the point.`, ref: ref(v.id), key: `visfollow:${v.id}:${p.x}` })
      if ((dof.focus == null || dof.focus === '') && !(dof.follow ?? []).length) out.push({ level: 'warning', area: 'Visual', message: `Visual ${name(v)}: depth of field without a focus or follow points does nothing.`, ref: ref(v.id), key: `visdofempty:${v.id}` })
    }
    // sizes (Check mod: from the images themselves)
    const sizes = ctx.imageSizes ?? {}
    const [fw, fh] = frameSize(v)
    for (const r of lookImages(v)) {
      const p = parseImageRef(r)
      const s = p.kind === 'file' ? sizes[p.path] : null
      if (!s || v.animation?.type === 'sheet') continue
      if (overLimit(s.w, s.h, fw, fh)) out.push({ level: 'warning', area: 'Visual', message: `Visual ${name(v)}: ${p.kind === 'file' ? p.path : r} is ${s.w} × ${s.h}, over 2 × its ${fw} × ${fh} frame: the extra pixels only cost video memory. ${FORMAT_PICKS.find((x) => x === pick)?.best.join(' × ') ?? ''}`.trim(), ref: ref(v.id), key: `vissize:${v.id}:${r}` })
      for (const n of [s.w, s.h]) { const jp = justOver(n); if (jp) out.push({ level: 'info', area: 'Visual', message: `Visual ${name(v)}: ${r} is ${s.w} × ${s.h}; ${n} is just over ${jp}, so the game makes its texture twice as large there. ${jp} would halve that.`, ref: ref(v.id), key: `vispot:${v.id}:${r}:${n}` }) }
    }
  }

  for (const p of nestingProblems(withShared).filter((x) => visuals.some((v) => v.id === x.visual))) {
    const v = visuals.find((x) => x.id === p.visual)!
    const l = (v.layers ?? [])[p.layer]
    out.push({ level: 'error', area: 'Visual', message: `Visual ${name(v)}, layer ${l?.id || p.layer + 1} ${p.message}: SagaLib draws nothing there.`, ref: ref(v.id, String(p.layer)), key: `visnest:${v.id}:${p.layer}` })
  }
  for (const v of visuals) if (!v.inactive && v.format === 'free' && !(v.width && v.height)) out.push({ level: 'error', area: 'Visual', message: `Visual ${name(v)} has format free, which needs a width and a height (SagaLib uses 300 for what is missing).`, ref: ref(v.id), key: `visfree:${v.id}` })

  // ---- nodes that show visuals
  const byId = new Map([...withShared].reverse().map((v) => [v.id, v]))
  const users = new Map<string, number>()
  for (const q of m.quests) {
    if (q.inactive) continue
    for (const n of q.nodes) {
      if (n.type !== 'dialog') continue
      const at = `${q.title || q.id} › ${n.title || n.id}`
      const nref: Problem['ref'] = { page: 'quests', id: q.id, sub: n.id }
      const named = (id: string, how: string): VisualDef | null => {
        users.set(id, (users.get(id) ?? 0) + 1)
        const v = byId.get(id)
        if (!id) { out.push({ level: 'error', area: 'Quest', message: `${at}: ${how} names no visual. Pick one.`, ref: nref, key: `nodevis0:${q.id}:${n.id}:${how}` }); return null }
        if (!v) { out.push({ level: 'error', area: 'Quest', message: `${at}: ${how} "${id}": the mod has no visual "${id}" (Visuals page).`, ref: nref, key: `nodevis:${q.id}:${n.id}:${id}` }); return null }
        if (v.inactive) { out.push({ level: 'warning', area: 'Quest', message: `${at}: ${how} "${id}" is Inactive, so it isn't exported: SagaLib shows nothing there.`, ref: nref, key: `nodevisoff:${q.id}:${n.id}:${id}` }); return null }
        if (v.format === 'free' && how !== 'Swap a layer of') { out.push({ level: 'error', area: 'Quest', message: `${at}: ${how} "${id}" has format free: it goes inside another visual (a layer that shows a visual), not on its own. SagaLib won't show it here.`, ref: nref, key: `nodevisfree:${q.id}:${n.id}:${id}` }); return null }
        return v
      }
      // run 3: a rule's text is added before its script; #98: the export writes the text of a node
      // whose visual changes the text's width after it (AddText), so it wraps at the new width
      if (n.visual.kind === 'visual') named(n.visual.visual, 'its picture, visual')
      for (const d of n.displays) {
        if (d.kind === 'visual') named(d.visual, 'the visual in the text')
        else if (d.kind === 'layer') {
          const v = named(d.visual, 'Swap a layer of')
          if (v && !(v.layers ?? []).some((l) => l.id === d.layer)) out.push({ level: 'error', area: 'Quest', message: `${at}: visual "${v.id}" has no layer "${d.layer}" (give the layer that id on the Visuals page).`, ref: nref, key: `nodelayer:${q.id}:${n.id}:${d.layer}` })
          const to = d.to?.trim() ?? ''
          if (!to) out.push({ level: 'error', area: 'Quest', message: `${at}: Swap a layer names nothing to swap to (an image, a visual, hide, show or reset).`, ref: nref, key: `nodelayerto:${q.id}:${n.id}` })
          else if (/\s|[=<>!+]/.test(to)) out.push({ level: 'error', area: 'Quest', message: `${at}: Swap a layer to "${to}": no spaces or = < > ! + in a rule command (the game stops loading the rules).`, ref: nref, key: `nodelayerop:${q.id}:${n.id}` })
        } else if (d.kind === 'focus') {
          const v = named(d.visual, 'Move the focus of')
          if (v && !v.depthOfField) out.push({ level: 'warning', area: 'Quest', message: `${at}: visual "${v.id}" has no depth of field, so SF_Focus does nothing.`, ref: nref, key: `nodefocusdof:${q.id}:${n.id}` })
          else if (v && !['mouse', 'off'].includes(d.target) && !Number.isFinite(depthOf(v, d.target))) out.push({ level: 'error', area: 'Quest', message: `${at}: focus "${d.target}" of visual "${v.id}" is neither a layer id, background, a depth, mouse nor off.`, ref: nref, key: `nodefocus:${q.id}:${n.id}` })
        }
      }
    }
  }
  for (const v of visuals) {
    if (v.inactive || users.has(v.id)) continue
    if (visualUsers(m, v.id).length) continue
    if (visuals.some((o) => !o.inactive && (o.layers ?? []).some((l) => isNestedLayer(l) && l.visual === v.id))) continue
    out.push({ level: 'info', area: 'Visual', message: `Visual ${name(v)} isn't shown by any dialog node yet (Export still writes it, for rule lines written by hand).`, ref: ref(v.id), key: `visunused:${v.id}` })
  }
  return out
}
