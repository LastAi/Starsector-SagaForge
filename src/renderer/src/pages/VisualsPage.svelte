<script lang="ts">
  /**
   * #97 Visuals (S1 of mods/SagaLib/docs/PRESENTATION.md "Saga Forge: the final list"; SagaLib 1.5):
   * the mod's named pictures for dialog nodes. A format (the user's picks), a frame, the picture and
   * its animation, layers back to front with parallax, blur and depth of field, a live preview that
   * follows the mouse like the game, size advice from the density table, and where each is used.
   * Export writes data/sagaforge/visuals/<mod>_visuals.json and its content.csv row.
   */
  import { app } from '../state/app.svelte'
  import { project } from '../state/project.svelte'
  import Field from '../ui/Field.svelte'
  import Modal from '../ui/Modal.svelte'
  import IdInput from '../ui/IdInput.svelte'
  import VisualCanvas from '../visuals/VisualCanvas.svelte'
  import ImageRefInput from '../visuals/ImageRefInput.svelte'
  import PoseForm from '../visuals/PoseForm.svelte'
  import { planeFrom, planeMatrix } from '../../../shared/pose'
  import AddVisualImage from '../visuals/AddVisualImage.svelte'
  import PreviewValues from '../visuals/PreviewValues.svelte'
  import LayerForms from '../visuals/LayerForms.svelte'
  import ImageSetEditor from '../visuals/ImageSetEditor.svelte'
  import { keysRead } from '../../../shared/vislive'
  import { ensureDefault, fillNewKeys, readSet } from '../../../shared/visdefaults'
  import { allPluginDefs, pluginSamples } from '../../../shared/plugins'
  import { anyVisual, pluginDefsNow, sharedPlugins, sharedVisuals } from '../state/shared.svelte'
  import { applyPatch, type LayerPatch } from '../visuals/edit'
  import { refPath, type AddedImage } from '../visuals/refs'
  import { slug } from '../../../shared/quest'
  import {
    ALIGNS, ANCHORS, ANIMATIONS, BANNER_TEXTS, FITS, FORMAT_PICKS, LAYER_TYPES, LOOPS, PARALLAX_MODES, PARALLAX_STYLES,
    applyPick, coverShortfall, depthOrderBreaks, fitLayerToFrame, frameSize, frameValues, freedWidth, hasFrame, hexOf, isFullFrame, layerFrame, layerSize, lookImages,
    newVisual, parseImageRef, pickOf, setFrame, sortByDepth, visualUsers, designWidth,
    type FormatPick, type ImageSetDef, type VisualAnimation, type VisualDef, type VisualLayer, type VisualLook
  } from '../../../shared/visuals'
  import { fmtMb, sizeAdvice, texture, type SizeNote } from '../../../shared/visualsizes'
  import { cropView } from '../../../shared/optimize'
  import { sizedOriginals } from '../../../shared/cropuses'
  import { cleanEdges, edgeReport, needsCleaning } from '../../../shared/edges'
  import { images } from '../state/app.svelte'
  import { loadImage, toPng } from '../ui/imageops'

  const m = $derived(project.m)
  const sel = $derived(app.selected.visuals ?? null)
  const v = $derived(m?.visuals?.find((x) => x.id === sel) ?? null)
  // #97 (user): keys the visual starts reading with an edit (a visual put inside, an arg, a text) get a
  // value in its Default scenario, the inner visual's Default first
  const ed = (fn: (x: VisualDef) => void) => {
    const id = sel
    project.change((mm) => {
      const x = mm.visuals?.find((y) => y.id === id)
      if (!x) return
      // shared plugins: another mod's visual inside it counts too
      const find = (vid: string) => mm.visuals?.find((y) => y.id === vid) ?? anyVisual(vid)
      const before = readSet(x, find)
      fn(x)
      fillNewKeys(x, find, before, pluginSamples(allPluginDefs(mm.plugins, sharedPlugins())))
    })
  }
  const edL = (i: number, fn: (l: VisualLayer) => void) => ed((x) => { const l = x.layers?.[i]; if (l) fn(l) })
  const num = (s: string): number | undefined => (s.trim() === '' || !Number.isFinite(Number(s)) ? undefined : Number(s))
  const setNum = <T extends object>(o: T, k: keyof T, s: string) => { const n = num(s); if (n === undefined) delete (o as Record<string, unknown>)[k as string]; else (o as Record<string, unknown>)[k as string] = n }

  let filter = $state('')
  let showInactive = $state(true)
  const list = $derived((m?.visuals ?? []).filter((x) => (showInactive || !x.inactive) && (!filter.trim() || `${x.id} ${x.name ?? ''}`.toLowerCase().includes(filter.trim().toLowerCase()))))

  // ---- new visual / copy
  let showNew = $state(app.smokeModal === 'new')
  let newName = $state('')
  let newPick = $state('standard')
  let copying = $state(false)
  const newId = $derived(newName.trim() ? project.prefix + slug(newName).replace(new RegExp(`^${project.prefix}`), '') : '')
  function create() {
    const id = newId
    if (!id || !m) return
    if (m.visuals?.some((x) => x.id === id)) { app.error = `A visual "${id}" exists already.`; return }
    const from = copying ? v : null
    project.change((mm) => {
      const nv: VisualDef = from ? { ...JSON.parse(JSON.stringify($state.snapshot(from))), id, name: newName.trim(), inactive: undefined } : newVisual(id, newName.trim(), newPick)
      // its Default is made before it goes into the live (proxied) list
      ensureDefault(nv, (vid) => (vid === id ? nv : mm.visuals?.find((y) => y.id === vid) ?? anyVisual(vid)), pluginSamples(allPluginDefs(mm.plugins, sharedPlugins())))
      ;((mm.visuals ??= []), mm.visuals).push(nv)
    })
    showNew = false; copying = false; newName = ''
    app.selected.visuals = id
  }
  function remove() {
    if (!v || !m) return
    const users = visualUsers(m, v.id)
    if (!confirm(`Delete the visual "${v.name || v.id}"?${users.length ? ` ${users.length} node${users.length === 1 ? '' : 's'} use${users.length === 1 ? 's' : ''} it (Problems will report them).` : ''} Its image files stay in the mod (Images page).`)) return
    const id = v.id
    project.change((mm) => { mm.visuals = (mm.visuals ?? []).filter((x) => x.id !== id) })
    app.selected.visuals = null
  }

  // ---- derived facts
  const pick = $derived(v ? pickOf(v) : null)
  const frame = $derived(v ? frameSize(v) : ([480, 300] as [number, number]))
  const users = $derived(v && m ? visualUsers(m, v.id) : [])
  const breaks = $derived(v ? depthOrderBreaks(v) : [])
  const fr = $derived(v ? frameValues(v) : null)
  const narrow = $derived(v ? freedWidth(v) > 0 : false)
  /** Loaded image sizes by reference (from the preview), for size advice and the full-frame check. */
  let sizes = $state<Record<string, { w: number; h: number }>>({})
  const sizeOf = (r: string | undefined) => (r ? sizes[r] ?? null : null)
  const firstImage = (l: VisualLook) => lookImages(l)[0]
  const cellSize = (l: VisualLook): { w: number; h: number } | null => {
    const s = sizeOf(firstImage(l))
    if (!s) return null
    const a = l.animation
    return a?.type === 'sheet' ? { w: s.w / Math.max(1, a.columns ?? 1), h: s.h / Math.max(1, a.rows ?? 1) } : s
  }

  // ---- preview: try SF_Layer and SF_Focus
  let swaps = $state<Record<string, string>>({})
  let focus = $state<string | undefined>(undefined)
  let restart = $state(0)
  let pw = $state(480)
  $effect(() => { void sel; swaps = {}; focus = undefined; sizes = {} })
  /** The scenario shown per visual (a viewing choice, not saved with the mod). */
  let scenarioOf = $state<Record<string, number>>({})
  const scenarioShown = $derived(v ? scenarioOf[v.id] ?? 0 : 0)
  /** The preview's memory: the scenario shown. */
  const previewValues = $derived.by(() => { const p = v?.preview; return p?.scenarios[Math.min(scenarioShown, p.scenarios.length - 1)]?.values ?? {} })
  /** As large as the middle column allows (room for the handles around it), at most twice the frame and about 560 tall. */
  const previewW = $derived(Math.max(120, Math.min(pw - 40, Math.round(frame[0] * Math.min(2, 560 / frame[1])))))

  // ---- milestone 2: the layers list, the selection (page state per visual: null = the visual itself) and the preview's eye
  let selOf = $state<Record<string, number | null>>({})
  const li = $derived(v ? selOf[v.id] ?? null : null)
  const lay = $derived(v && li != null ? v.layers?.[li] ?? null : null)
  const pickLayer = (i: number | null) => { if (v) selOf = { ...selOf, [v.id]: i } }
  let eyes = $state<Record<string, number[]>>({})
  const hideSet = $derived(new Set(v ? eyes[v.id] ?? [] : []))
  function toggleEye(i: number) {
    if (!v) return
    const cur = eyes[v.id] ?? []
    eyes = { ...eyes, [v.id]: cur.includes(i) ? cur.filter((x) => x !== i) : [...cur, i] }
  }
  /** Moves layer `from` to `to` (both indices before the move); the selection and the eyes follow. */
  function moveLayer(from: number, to: number) {
    if (!v || from === to) return
    const n = v.layers?.length ?? 0
    if (from < 0 || from >= n || to < 0 || to >= n) return
    const order = [...Array(n).keys()]
    order.splice(to, 0, order.splice(from, 1)[0])
    const now = (old: number) => order.indexOf(old)
    ed((x) => { const ly = x.layers!; const [it] = ly.splice(from, 1); ly.splice(to, 0, it) })
    if (li != null) pickLayer(now(li))
    eyes = { ...eyes, [v.id]: (eyes[v.id] ?? []).map(now) }
    edgeNote = {}
  }
  function removeLayer(i: number) {
    if (!v) return
    const l = v.layers?.[i]
    if (!l || !confirm(`Delete the layer "${l.id || `#${i + 1}`}"? Ctrl+Z brings it back.`)) return
    ed((x) => { x.layers?.splice(i, 1) })
    pickLayer(null)
    eyes = { ...eyes, [v.id]: (eyes[v.id] ?? []).filter((x) => x !== i).map((x) => (x > i ? x - 1 : x)) }
    edgeNote = {}
  }
  function duplicateLayer(i: number) {
    ed((x) => {
      const ly = x.layers ?? [], l = ly[i]
      if (!l) return
      const c = JSON.parse(JSON.stringify($state.snapshot(l))) as VisualLayer
      if (c.id) { const ids = new Set(ly.map((y) => y.id)); let id = `${c.id}_2`; let k = 2; while (ids.has(id)) id = `${c.id}_${++k}`; c.id = id }
      ly.splice(i + 1, 0, c)
    })
    pickLayer(i + 1)
  }
  type NewKind = 'image' | 'text' | 'visual' | 'bar' | 'icons' | 'hand'
  /** Free visuals of the mod other than this one: what a "visual" layer can show. */
  // shared plugins: other installed mods' free visuals too ("from <mod>": that mod goes in Saga › Mods)
  const innerChoices = $derived([...(m?.visuals ?? []).filter((x) => x.format === 'free' && x.id !== v?.id), ...sharedVisuals().filter((x) => x.def.format === 'free').map((x) => ({ ...x.def, name: `${x.def.name || x.def.id} · from ${x.fromName}` }))])
  const layerVisuals = $derived([...(m?.visuals ?? []), ...sharedVisuals().map((x) => ({ ...x.def, name: `${x.def.name || x.def.id} · from ${x.fromName}` }))])
  function addLayer(kind: NewKind) {
    if (!v) return
    const at = v.layers?.length ?? 0
    ed((x) => {
      const ly = (x.layers ??= [], x.layers)
      const ids = new Set(ly.map((l) => l.id))
      const base = kind === 'image' ? 'layer' : kind === 'visual' ? 'inner' : kind
      let k = 1; while (ids.has(`${base}${k}`)) k++
      const id = `${base}${k}`
      const l: VisualLayer = kind === 'text' ? { id, type: 'text', text: 'Text' }
        : kind === 'visual' ? { id, type: 'visual', visual: innerChoices[0]?.id ?? '' }
        : kind === 'bar' ? { id, type: 'bar', value: 60, max: 100 }
        : kind === 'icons' ? { id, type: 'icons', value: 3, max: 5 }
        : kind === 'hand' ? { id, type: 'hand', image: '', value: 3, max: 12, origin: [0.5, 0.9] }
        : { id, image: '' }
      ly.push(l)
    })
    pickLayer(at)
  }
  const TYPE_ICON: Record<string, string> = { image: '▣', text: 'T', visual: '⧉', bar: '▬', icons: '★', hand: '◷' }
  const TYPE_NAME: Record<string, string> = { image: 'image', text: 'text', visual: 'visual inside', bar: 'bar', icons: 'icons', hand: 'hand (a dial)' }

  // #97 the clock: the face a layer lies on, picked on the preview (centre, 12, 3)
  let facePick = $state<{ layer: number; pts: [number, number][] } | null>(null)
  const FACE_ASK = ["Click the face's centre on the preview…", 'Now its 12 o\'clock…', 'Now its 3 o\'clock…']
  function facePoint(fx: number, fy: number) {
    const fp = facePick
    if (!fp || !v) return
    const pts = [...fp.pts, [fx, fy] as [number, number]]
    if (pts.length < 3) { facePick = { layer: fp.layer, pts }; return }
    facePick = null
    const [lw, lh] = layerFrame(v)
    const px = (p: [number, number]): [number, number] => [p[0] * lw, p[1] * lh]
    const plane = planeFrom(px(pts[0]), px(pts[1]), px(pts[2]))
    if (!planeMatrix(plane.up, plane.right)) { app.flash('Those points make no surface (two at one place, or all on one line): pick them again.'); return }
    edL(fp.layer, (x) => {
      x.x = Math.round(pts[0][0] * 10000) / 10000
      x.y = Math.round(pts[0][1] * 10000) / 10000
      if (!x.origin) x.origin = [0.5, 0.5]
      delete x.anchor
      x.plane = plane
    })
  }
  const typeOf = (l: VisualLayer) => l.type ?? 'image'
  const short = (s: string, n = 26) => (s.length > n ? `${s.slice(0, n - 1)}…` : s)
  const layerSub = (l: VisualLayer): string => {
    const t = typeOf(l)
    if (t === 'text') return short(JSON.stringify(l.text ?? '').slice(1, -1))
    if (t === 'visual') return l.visual || '(no visual)'
    if (t === 'bar' || t === 'icons') return `${l.value ?? 0} of ${l.max ?? (t === 'icons' ? 5 : 100)}`
    if (t === 'hand') return `${l.value ?? 0} of ${l.max ?? 12}`
    const r = firstImage(l)
    return r ? short(r.replace(/^.*\//, '')) : '(no image)'
  }
  /** #97 M6: layers reaching past the edge at rest (from the preview): index → how far. */
  let overflow = $state<Record<number, string>>({})
  $effect(() => { void sel; overflow = {} })
  let dragFrom = $state<number | null>(null)
  let dropAt = $state<number | null>(null)

  // dragging in the preview: changed live, one undo step at the end
  let dragBefore: ReturnType<NonNullable<typeof project.doc>['snapshot']> | null = null
  function onDrag(phase: 'start' | 'move' | 'end', i: number, patch: LayerPatch) {
    if (phase === 'start') { dragBefore = project.doc?.snapshot() ?? null; return }
    if (phase === 'move') { const l = project.m?.visuals?.find((x) => x.id === sel)?.layers?.[i]; if (l) applyPatch(l, patch); return }
    if (dragBefore) project.doc?.record(dragBefore)
    dragBefore = null
  }

  // the layer as JSON (every setting, until each has its form)
  let jsonText = $state('')
  let jsonError = $state('')
  $effect(() => { jsonText = lay ? JSON.stringify($state.snapshot(lay), null, 1) : ''; jsonError = '' })
  function applyJson() {
    if (li == null) return
    try {
      const o = JSON.parse(jsonText)
      if (!o || typeof o !== 'object' || Array.isArray(o)) throw new Error('a layer is an object: { "id": …, … }')
      const i = li
      ed((x) => { if (x.layers?.[i]) x.layers[i] = o as VisualLayer })
      jsonError = ''
    } catch (e) { jsonError = e instanceof Error ? e.message : String(e) }
  }
  const nestedIn = $derived(v && m ? (m.visuals ?? []).filter((x) => x.layers?.some((l) => l.type === 'visual' && l.visual === v.id)) : [])
  const isFree = $derived(v?.format === 'free')

  // ---- image sets (their own list): the one shown instead of a visual (page state)
  let setSel = $state<string | null>(null)
  const setV = $derived(setSel ? m?.imageSets?.find((s) => s.id === setSel) ?? null : null)
  const edSet = (fn: (s: ImageSetDef) => void) => { const id = setSel; project.change((mm) => { const s = mm.imageSets?.find((x) => x.id === id); if (s) fn(s) }) }
  const setUsers = $derived(setV && m ? (m.visuals ?? []).filter((x) => JSON.stringify(x.layers ?? []).includes(`set:${setV.id}/`)) : [])
  // screenshot mode (the user guide): "visuals:<id>:layer=<layer id>,scenario=<n>" selects a layer and a scenario;
  // "visuals::set=<image set>" shows an image set
  let smokeDone = false
  $effect(() => {
    const arg = app.smoke ? app.smokeArg : null
    if (!arg || smokeDone || !m) return
    const want = Object.fromEntries(arg.split(',').map((p) => p.split('=')).filter((p) => p.length === 2)) as Record<string, string>
    if (want.set) { smokeDone = true; setSel = want.set; return }
    if (!v) return
    smokeDone = true
    if (want.layer) { const i = (v.layers ?? []).findIndex((l) => l.id === want.layer); if (i >= 0) pickLayer(i) }
    if (want.scenario) scenarioOf = { ...scenarioOf, [v.id]: Number(want.scenario) || 0 }
  })
  function newSet() {
    if (!m) return
    const ids = new Set((m.imageSets ?? []).map((s) => s.id))
    let k = 1; while (ids.has(`${project.prefix}set${k}`)) k++
    const id = `${project.prefix}set${k}`
    project.change((mm) => { (mm.imageSets ??= [], mm.imageSets).push({ id, images: {} }) })
    setSel = id
  }
  function removeSet() {
    if (!setV) return
    if (!confirm(`Delete the image set "${setV.name || setV.id}"?${setUsers.length ? ` ${setUsers.length} visual${setUsers.length === 1 ? ' shows' : 's show'} it (Problems will report them).` : ''}`)) return
    const id = setV.id
    project.change((mm) => { mm.imageSets = (mm.imageSets ?? []).filter((s) => s.id !== id) })
    setSel = null
  }
  /** Memory keys to suggest in the forms: what the mod's visuals read and their scenarios set. */
  const knownKeys = $derived.by(() => {
    const out = new Set<string>()
    const find = (id: string) => anyVisual(id)
    for (const x of m?.visuals ?? []) {
      for (const k of keysRead(x, find)) if (x.id === v?.id || !k.arg) out.add(k.key)
      for (const s of x.preview?.scenarios ?? []) for (const k of Object.keys(s.values)) out.add(k)
    }
    for (const d of pluginDefsNow()) for (const k of d.writes) if (k.key.trim()) out.add(k.key.trim())
    return [...out].sort()
  })

  // ---- image import
  let adding = $state<{ role: 'background' | 'layer'; to: 'image' | 'images' | 'layer' | 'newLayer'; index?: number; frame: [number, number]; best: [number, number] | null; base: string } | null>(null)
  function addFor(to: 'image' | 'images' | 'layer' | 'newLayer', index?: number) {
    if (!v) return
    const layer = to === 'layer' || to === 'newLayer'
    const l = to === 'layer' && index != null ? v.layers?.[index] : null
    const lf = layerFrame(v)
    adding = { role: layer ? 'layer' : 'background', to, index, frame: layer ? (to === 'newLayer' ? lf : ((l && layerSize(l, cellSize(l))) as [number, number] | null) ?? lf) : frame, best: layer ? null : pick?.best ?? null, base: `${v.id.replace(project.prefix, '')}${layer ? `_${l?.id || 'layer'}` : ''}` }
  }
  function added(a: AddedImage) {
    const t = adding
    adding = null
    if (!t || !v) return
    ed((x) => {
      if (t.to === 'image') { x.image = a.path; if (a.animation) x.animation = a.animation }
      else if (t.to === 'images') { x.images = [...(x.images ?? []), a.path] }
      else if (t.to === 'layer' && t.index != null && x.layers?.[t.index]) { const l = x.layers[t.index]; l.image = a.path; if (a.animation) l.animation = a.animation }
      else if (t.to === 'newLayer') {
        const ids = new Set((x.layers ?? []).map((l) => l.id))
        let id = a.path.replace(/^.*\//, '').replace(/\.[^.]+$/, '').replace(project.prefix, '').replace(/^[^a-z]+/, '') || 'layer'
        if (x.id && id.startsWith(x.id.replace(project.prefix, '') + '_')) id = id.slice(x.id.replace(project.prefix, '').length + 1)
        while (ids.has(id)) id += '2'
        const deepest = Math.max(x.parallax ?? 0, ...(x.layers ?? []).map((l) => l.parallax ?? 0))
        const lay: VisualLayer = { id, image: a.path, ...(deepest > 0 ? { parallax: deepest + 4 } : {}), ...(a.animation ? { animation: a.animation } : {}) }
        // a big image is meant to fill the frame: sized to cover it with its parallax
        const lf = layerFrame(x)
        if (!a.animation && a.w >= lf[0] * 0.9 && a.h >= lf[1] * 0.9) fitLayerToFrame(x, lay, { w: a.w, h: a.h })
        ;(x.layers ??= [], x.layers).push(lay)
      }
    })
  }

  // ---- edge check of an existing layer image
  let edgeNote = $state<Record<number, string>>({})
  async function checkEdges(i: number) {
    const l = v?.layers?.[i]
    const r = l ? firstImage(l) : undefined
    const p = r ? refPath(r) : null
    if (!p) { edgeNote[i] = 'Only images loaded by path can be checked.'; return }
    const pend = project.pendingCopies.find((c) => c.to === p && !c.remove)
    const url = pend?.bytes ? URL.createObjectURL(new Blob([pend.bytes as BlobPart], { type: 'image/png' })) : await images.url(p, project.loaded?.sourceId)
    if (!url) { edgeNote[i] = `${p} wasn't found.`; return }
    const im = await loadImage(url)
    const c = document.createElement('canvas'); c.width = im.naturalWidth; c.height = im.naturalHeight
    const g = c.getContext('2d', { willReadFrequently: true })!
    g.drawImage(im, 0, 0)
    const data = g.getImageData(0, 0, c.width, c.height)
    const rep = edgeReport(data.data, c.width, c.height)
    if (!rep.transparent) { edgeNote[i] = 'Opaque: no edges to check.'; return }
    if (!needsCleaning(rep, c.width, c.height)) { edgeNote[i] = 'Clean: no fringe along the edges.'; return }
    const ownFile = p.startsWith('graphics/visuals/') || project.pendingCopies.some((x) => x.to === p)
    if (!ownFile) { edgeNote[i] = `A fringe: ${rep.fringe} half-transparent edge pixels (alpha up to ${rep.maxAlpha}). Not the mod's own image: import a cleaned copy (Import… on the layer).`; return }
    if (!confirm(`${p}: ${rep.fringe} half-transparent pixels along its edges (alpha up to ${rep.maxAlpha}), a background-removal fringe that shows as a line in game. Clean it? The cleaned image replaces the file on Save (the old one goes to the backups).`)) { edgeNote[i] = `A fringe: ${rep.fringe} pixels (not cleaned).`; return }
    const cl = cleanEdges(data.data, c.width, c.height)
    g.putImageData(new ImageData(cl.rgba, c.width, c.height), 0, 0)
    project.addImage(p, await toPng(c), true)
    edgeNote[i] = `Cleaned ${cl.edge} edge and ${cl.faint} faint pixels (written on Save).`
  }

  // ---- size advice per image
  interface Advice { ref: string; what: string; notes: SizeNote[]; mb: number }
  const advice = $derived.by((): Advice[] => {
    if (!v) return []
    const out: Advice[] = []
    const seen = new Set<string>()
    for (const r of lookImages(v)) {
      const s = sizeOf(r)
      if (!s || seen.has(r)) continue
      seen.add(r)
      const cell = v.animation?.type === 'sheet' ? cellSize(v) : null
      out.push({ ref: r, what: 'picture', notes: sizeAdvice(cell?.w ?? s.w, cell?.h ?? s.h, frame[0], frame[1], v.animation?.type === 'sheet' ? null : pick?.best ?? null, cell ? [s.w, s.h] : undefined), mb: texture(s.w, s.h).mb })
    }
    for (const [i, l] of (v.layers ?? []).entries()) for (const r of lookImages(l)) {
      const s = sizeOf(r)
      if (!s || seen.has(r)) continue
      seen.add(r)
      const cell = cellSize(l) ?? s
      const drawn = layerSize(l, cell)
      // the layer's drawn size in UI pixels: its size in the visual's own pixels, scaled to the frame
      const k = designWidth(v) ? frame[0] / designWidth(v) : 1
      const fw = drawn ? drawn[0] * k : frame[0], fh = drawn ? drawn[1] * k : frame[1]
      out.push({ ref: r, what: `layer ${l.id || i + 1}`, notes: sizeAdvice(cell.w, cell.h, fw, fh, null, l.animation?.type === 'sheet' ? [s.w, s.h] : undefined, l.blend === 'additive'), mb: texture(s.w, s.h).mb })
    }
    return out
  })
  // a crop's memory is its built file's, shared with the original's other crops: counted on the Images page
  const isCrop = (r: string) => parseImageRef(r).kind === 'crop'
  function cropNotes(r: string): SizeNote[] | null {
    const p = parseImageRef(r)
    if (p.kind !== 'crop' || !m) return null
    const cv = cropView(sizedOriginals(m), m.optimized, p.original, p.crop, project.loaded?.originalFiles ?? {})
    if (!cv) return [{ level: 'warning', text: `There is no crop ${p.crop} in the original ${p.original} (Images › Original).` }]
    return [
      { level: cv.detail >= 0.995 ? 'ok' : cv.detail >= 0.34 ? 'info' : 'warning', text: `${Math.round(cv.rect.w)} × ${Math.round(cv.rect.h)} of ${cv.path}: detail ${cv.detail.toFixed(2)} (target 1.00, vanilla 0.34) in its crop's own shape.` },
      { level: 'info', text: 'Its memory is its file\'s, shared with the original\'s other crops: counted on the Images page (Build).' }
    ]
  }
  const adviceShown = $derived(advice.map((a) => { const n = cropNotes(a.ref); return n ? { ...a, mb: 0, notes: n } : a }))
  const totalMb = $derived(adviceShown.reduce((a, x) => a + x.mb, 0))

  // ---- small helpers for the forms
  const ANIM_HELP: Record<string, string> = {
    none: 'A still picture.', frames: 'Each image in turn (add two or more images), fps a second.', sheet: 'One image cut into columns × rows cells, read left to right from the top (a GIF imported here becomes one).',
    pan: 'A slow pan and zoom of a still, back and forth: seconds one way, zoom at the far end, x / y the direction (−1..1).', slideshow: 'Each image held, then cross-faded into the next.', pulse: 'The brightness dips by depth every seconds (a light, a screen).'
  }
  function setAnim(l: VisualLook, type: string) {
    if (type === 'none') { delete l.animation; return }
    const a: VisualAnimation = { type: type as VisualAnimation['type'] }
    if (type === 'frames' || type === 'sheet') a.fps = 8
    if (type === 'sheet') { a.columns = 2; a.rows = 1 }
    if (type === 'pan') { a.seconds = 12; a.zoom = 1.15; a.x = 0.5; a.y = 0 }
    if (type === 'slideshow') { a.hold = 4; a.fade = 1 }
    if (type === 'pulse') { a.seconds = 2; a.depth = 0.25 }
    l.animation = a
  }
  const depthTargets = $derived(v ? [{ id: 'background', name: `the background (${v.parallax ?? 0})` }, ...(v.layers ?? []).filter((l) => l.id).map((l) => ({ id: l.id!, name: `${l.id} (${l.parallax ?? 0})` }))] : [])
  const pickLabel = (p: FormatPick) => `${p.letter} ${p.label}`
</script>

{#snippet animEditor(look: VisualLook, onEdit: (fn: (l: VisualLook) => void) => void, gifTo: 'image' | 'layer', idx?: number)}
  {@const a = look.animation}
  <div class="anim">
    <select value={a?.type ?? 'none'} onchange={(e) => { const t = e.currentTarget.value; onEdit((l) => setAnim(l, t)) }}>{#each ANIMATIONS as t (t)}<option value={t}>{t}</option>{/each}</select>
    {#if a && a.type !== 'none'}
      {#if a.type === 'frames' || a.type === 'sheet'}<label>fps <input type="number" step="0.5" min="0.1" value={a.fps ?? 8} onchange={(e) => { const s = e.currentTarget.value; onEdit((l) => { if (l.animation) setNum(l.animation, 'fps', s) }) }} /></label>{/if}
      {#if a.type === 'sheet'}
        <label>columns <input type="number" min="1" value={a.columns ?? 1} onchange={(e) => { const s = e.currentTarget.value; onEdit((l) => { if (l.animation) setNum(l.animation, 'columns', s) }) }} /></label>
        <label>rows <input type="number" min="1" value={a.rows ?? 1} onchange={(e) => { const s = e.currentTarget.value; onEdit((l) => { if (l.animation) setNum(l.animation, 'rows', s) }) }} /></label>
        <label title="How many cells are used (empty: all)">frames <input type="number" min="0" value={a.frames ?? ''} onchange={(e) => { const s = e.currentTarget.value; onEdit((l) => { if (l.animation) setNum(l.animation, 'frames', s) }) }} /></label>
      {/if}
      {#if a.type === 'pan' || a.type === 'pulse'}<label>seconds <input type="number" step="0.1" min="0.1" value={a.seconds ?? (a.type === 'pulse' ? 2 : 12)} onchange={(e) => { const s = e.currentTarget.value; onEdit((l) => { if (l.animation) setNum(l.animation, 'seconds', s) }) }} /></label>{/if}
      {#if a.type === 'pan'}
        <label>zoom <input type="number" step="0.05" min="1" value={a.zoom ?? 1.15} onchange={(e) => { const s = e.currentTarget.value; onEdit((l) => { if (l.animation) setNum(l.animation, 'zoom', s) }) }} /></label>
        <label>x <input type="number" step="0.1" min="-1" max="1" value={a.x ?? 0.5} onchange={(e) => { const s = e.currentTarget.value; onEdit((l) => { if (l.animation) setNum(l.animation, 'x', s) }) }} /></label>
        <label>y <input type="number" step="0.1" min="-1" max="1" value={a.y ?? 0} onchange={(e) => { const s = e.currentTarget.value; onEdit((l) => { if (l.animation) setNum(l.animation, 'y', s) }) }} /></label>
      {/if}
      {#if a.type === 'slideshow'}
        <label>hold <input type="number" step="0.5" min="0" value={a.hold ?? 4} onchange={(e) => { const s = e.currentTarget.value; onEdit((l) => { if (l.animation) setNum(l.animation, 'hold', s) }) }} /></label>
        <label>fade <input type="number" step="0.1" min="0" value={a.fade ?? 1} onchange={(e) => { const s = e.currentTarget.value; onEdit((l) => { if (l.animation) setNum(l.animation, 'fade', s) }) }} /></label>
      {/if}
      {#if a.type === 'pulse'}<label>depth <input type="number" step="0.05" min="0" max="1" value={a.depth ?? 0.25} onchange={(e) => { const s = e.currentTarget.value; onEdit((l) => { if (l.animation) setNum(l.animation, 'depth', s) }) }} /></label>{/if}
      {#if a.type !== 'pulse'}<select title="Loop: again and again; once: stops on the last; pingpong: back and forth (frames and sheets)" value={a.loop ?? 'loop'} onchange={(e) => { const s = e.currentTarget.value; onEdit((l) => { if (l.animation) { if (s === 'loop') delete l.animation.loop; else l.animation.loop = s as VisualAnimation['loop'] } }) }}>{#each LOOPS as o (o)}<option value={o}>{o}</option>{/each}</select>{/if}
    {/if}
    <button class="mini" onclick={() => (gifTo === 'image' ? addFor('image') : addFor('layer', idx))} title="Import a GIF: its frames become a sprite sheet and this a sheet animation at the GIF's speed">From a GIF…</button>
    <div class="f-help full">{ANIM_HELP[a?.type ?? 'none']}</div>
  </div>
{/snippet}

<div class="page">
  <aside class="left">
    <div class="sect">Visuals <span class="sectr"><label class="chk" title="Show visuals marked Inactive (planned, not exported)"><input type="checkbox" bind:checked={showInactive} /> inactive</label><button disabled={!m || !v} onclick={() => { if (v) { newName = `${v.name || v.id} copy`; copying = true; showNew = true } }}>+ Copy…</button><button disabled={!m} onclick={() => { copying = false; showNew = true }}>+ New…</button></span></div>
    <div class="flt"><input type="search" placeholder="filter" bind:value={filter} /></div>
    <ul class="list">
      {#each list as x (x.id)}
        {@const p = pickOf(x)}
        <li class:on={sel === x.id && !setSel} class:inactive={x.inactive}><button class="li" onclick={() => { setSel = null; app.selected.visuals = x.id }}>{x.name || x.id}{#if x.inactive} <span class="muted">[Inactive]</span>{/if}<span class="sub">{p ? pickLabel(p) : `${x.format ?? 'standard'} ${frameSize(x).join('×')}`}{x.format === 'free' ? ` ${frameSize(x).join('×')}` : ''}{x.layers?.length ? ` · ${x.layers.length} layer${x.layers.length === 1 ? '' : 's'}` : ''}</span></button></li>
      {:else}<li class="muted small pad">{m?.visuals?.length ? 'None match.' : 'None yet. A visual is a picture SagaLib 1.5 shows in a dialog: a format, a frame, layers that move with the mouse, animations.'}</li>{/each}
    </ul>
    <div class="sect">Image sets <span class="sectr"><button disabled={!m} onclick={newSet} title="Named images a layer shows by set:id/key, the key from memory (a deck of cards)">+ New</button></span></div>
    <ul class="list">
      {#each m?.imageSets ?? [] as s (s.id)}
        <li class:on={setSel === s.id}><button class="li" onclick={() => (setSel = s.id)}>{s.name || s.id}<span class="sub">set:{s.id} · {Object.keys(s.images).length} image{Object.keys(s.images).length === 1 ? "" : "s"}</span></button></li>
      {:else}<li class="muted small pad">None. An image set holds named images (a deck of cards) a layer picks by a memory key.</li>{/each}
    </ul>
  </aside>

  <section class="main">
    {#if setV}
      <ImageSetEditor set={setV} edit={edSet} remove={removeSet} users={setUsers} openVisual={(id) => { setSel = null; app.selected.visuals = id }} />
    {:else if v && fr}
      <div class="head"><h2>{v.name || v.id}</h2><span class="mono muted">{v.id}</span>{#if v.inactive}<span class="muted small">[Inactive]</span>{/if}<span class="spacer"></span>
        <label class="chk" title="Planned but not ready: not exported, so not in the game; nodes that show it are flagged in Problems."><input type="checkbox" checked={!!v.inactive} onchange={(e) => { const c = e.currentTarget.checked; ed((x) => { if (c) x.inactive = true; else delete x.inactive }) }} /> Inactive</label>
        <button class="mini danger" onclick={remove}>Delete</button></div>
      <div class="work">
        <!-- ======== the layers list ======== -->
        <div class="layers">
          <div class="sect2">Layers <span class="muted">back to front</span></div>
          <button class="lrow vis" class:on={li == null} onclick={() => pickLayer(null)} title="The visual itself: format, background picture, frame, parallax">
            <span class="ticon">▢</span><span class="lname">{isFree ? 'Free visual' : 'The visual'}<span class="sub">{pick ? pickLabel(pick) : 'custom'} · {frame[0]} × {frame[1]}{v.image ? ' · background' : ''}</span></span>
          </button>
          <ol class="lrows">
            {#each v.layers ?? [] as l, i (i)}
              <li class:drop={dropAt === i && dragFrom !== null && dragFrom !== i} class:dropafter={dropAt === i && dragFrom !== null && dragFrom < i}
                draggable="true"
                ondragstart={(e) => { dragFrom = i; e.dataTransfer?.setData('text/plain', String(i)) }}
                ondragover={(e) => { if (dragFrom !== null) { e.preventDefault(); dropAt = i } }}
                ondragleave={() => { if (dropAt === i) dropAt = null }}
                ondrop={(e) => { e.preventDefault(); if (dragFrom !== null) moveLayer(dragFrom, i); dragFrom = null; dropAt = null }}
                ondragend={() => { dragFrom = null; dropAt = null }}>
                <div class="lrow" class:on={li === i} class:hid={hideSet.has(i)}>
                  <button class="eye" title={hideSet.has(i) ? 'Hidden in the preview only: show it' : 'Hide it in the preview only (the game shows it)'} onclick={() => toggleEye(i)}>{hideSet.has(i) ? '◌' : '●'}</button>
                  <button class="lpick" onclick={() => pickLayer(i)} title="{TYPE_NAME[typeOf(l)]}; drag to reorder">
                    <span class="ticon">{TYPE_ICON[typeOf(l)] ?? '?'}</span>
                    <span class="lname">{l.id || `layer ${i + 1}`}{#if l.hidden}<span class="muted"> (starts hidden)</span>{/if}<span class="sub">{layerSub(l)}</span></span>
                    {#if overflow[i]}<span class="cut" title={`Reaches past the visual: ${overflow[i]}. The game cuts that part off (fine for a card half off the table).`}>✂</span>{/if}
                    {#if (l.parallax ?? 0) > 0}<span class="dep" class:warn={breaks.includes(i)} title={breaks.includes(i) ? 'Depth (parallax): out of depth order' : 'Depth (parallax)'}>{l.parallax}</span>{/if}
                  </button>
                </div>
              </li>
            {/each}
          </ol>
          {#if !(v.layers ?? []).length}<p class="muted small">No layers: only the background. Add one below.</p>{/if}
          <div class="adds">
            <button class="mini" onclick={() => addFor('newLayer')} title="Import a layer image (a figure, a light): its edges are checked; a large one is sized to cover the frame">+ Image…</button>
            <button class="mini" onclick={() => addLayer('image')} title="An image layer with no image yet (pick one in the inspector)">+ Empty</button>
            <button class="mini" onclick={() => addLayer('text')} title="Text in the game's own fonts; {'{$key}'} shows memory">+ Text</button>
            <button class="mini" onclick={() => addLayer('visual')} title="Another visual of the mod (a free one) inside this one, with its args">+ Visual</button>
            <button class="mini" onclick={() => addLayer('bar')} title="A bar filled by a value (health, progress)">+ Bar</button>
            <button class="mini" onclick={() => addLayer('icons')} title="A row of icons filled by a value (stars, hearts)">+ Icons</button>
            <button class="mini" onclick={() => addLayer('hand')} title="A dial's hand turned by a value (a clock, a gauge's needle): pick its image, its pivot and the face">+ Hand</button>
          </div>
          {#if breaks.length}<button class="mini warnb" onclick={() => ed((x) => { x.layers = sortByDepth(x.layers ?? []) })} title="List the layers by parallax, smallest (farthest) first">Order by depth</button>
            <p class="f-help"><span class="warn">Out of depth order: {breaks.map((i) => v.layers?.[i]?.id || `layer ${i + 1}`).join(', ')}.</span> With the camera style the nearest layer should move most, so list them by parallax, smallest first.</p>{/if}
          <p class="f-help">Click a layer here or in the preview. In the preview: drag to move (it snaps to the edges and the middle; Alt: no snapping), the corners resize (Shift: free shape), the round handle turns it (Shift: 15° steps). The eye hides a layer in the preview only.</p>
        </div>

        <!-- ======== the preview ======== -->
        <div class="center" bind:clientWidth={pw}>
          <div class="sect2">Preview <span class="muted">move the mouse over it</span><button class="mini" onclick={() => restart++} title="Animations start when the visual appears">Restart</button></div>
          <VisualCanvas visual={v} width={previewW} {swaps} {focus} {restart} values={previewValues} onSizes={(s) => (sizes = s)} selected={li} hide={hideSet} onSelect={pickLayer} {onDrag} onOverflow={(o) => (overflow = o)} pick={facePick ? { onPoint: facePoint, marks: facePick.pts } : null} />
          {#if facePick}<p class="f-help pickask">{FACE_ASK[facePick.pts.length]} <button class="mini" onclick={() => (facePick = null)}>Cancel</button></p>{/if}
          <p class="f-help">{frame[0]} × {frame[1]} UI pixels{previewW !== frame[0] ? `, shown at ${Math.round((previewW / frame[0]) * 100)}%` : ''}. The game blurs with its own shader and draws with the player's UI colour; the shape, layers, motion and timing are the game's.</p>
          {#if (v.layers ?? []).some((l) => l.id) || v.depthOfField}
            <details class="try"><summary class="muted small">Try SF_Layer and SF_Focus</summary>
              <span class="muted small">what a node would do: SF_Layer shows or hides a layer, SF_Focus moves the focus</span>
              {#each (v.layers ?? []).filter((l) => l.id) as l (l.id)}
                <label class="chk small" title="SF_Layer {v.id} {l.id} hide / show"><input type="checkbox" checked={swaps[l.id!] ? swaps[l.id!] === 'show' : !l.hidden} onchange={(e) => { swaps = { ...swaps, [l.id!]: e.currentTarget.checked ? 'show' : 'hide' } }} /> {l.id}</label>
              {/each}
              {#if v.depthOfField}<select class="small" title="SF_Focus {v.id} …" value={focus ?? ''} onchange={(e) => { focus = e.currentTarget.value || undefined }}><option value="">focus: as made</option><option value="mouse">focus: the mouse</option><option value="off">focus: off</option>{#each depthTargets as t (t.id)}<option value={t.id}>focus: {t.name}</option>{/each}</select>{/if}
            </details>
          {/if}
          <div class="sect2">Preview values <span class="muted">memory as the visual reads it</span></div>
          <PreviewValues visual={v} find={(id) => anyVisual(id)} onEdit={(fn) => ed(fn)} current={scenarioShown} onPick={(i) => { if (v) scenarioOf = { ...scenarioOf, [v.id]: i } }} />
        </div>

        <!-- ======== the inspector ======== -->
        <div class="insp">
          {#if lay && li != null}
            {@const i = li}
            {@const l = lay}
            {@const t = typeOf(l)}
            {@const ls = layerSize(l, cellSize(l))}
            {@const shortfall = t === 'image' ? coverShortfall(v, l, ls) : null}
            <div class="ihead">
              <span class="ticon">{TYPE_ICON[t]}</span>
              <input class="lid mono" style="width:90px" type="text" value={l.id ?? ''} placeholder="id" title="The layer's id: SF_Layer, SF_Focus and depth of field name it" onchange={(e) => { const s = e.currentTarget.value.trim().toLowerCase().replace(/[^a-z0-9_]+/g, '_'); edL(i, (x) => { x.id = s || undefined }) }} />
              <select title="What the layer is" value={t} onchange={(e) => { const s = e.currentTarget.value; edL(i, (x) => { if (s === 'image') delete x.type; else x.type = s as VisualLayer['type'] }) }}>{#each LAYER_TYPES as k (k)}<option value={k}>{TYPE_NAME[k]}</option>{/each}</select>
              <span class="spacer"></span>
              <button class="mini" disabled={i === 0} onclick={() => moveLayer(i, i - 1)} title="Farther back">↑</button>
              <button class="mini" disabled={i === (v.layers?.length ?? 0) - 1} onclick={() => moveLayer(i, i + 1)} title="Nearer">↓</button>
              <button class="mini" onclick={() => duplicateLayer(i)} title="A copy of it, just in front">Copy</button>
              <button class="mini danger" onclick={() => removeLayer(i)} title="Delete the layer (Ctrl+Z brings it back)">✕</button>
            </div>

            {#if t === 'image' || t === 'hand'}
              <div class="sect2">Image</div>
              <div class="grid2">
                <Field label="Image" help="A transparent PNG (a figure, a light), a portrait (person:), an item icon, an image set (set:), or another picture; Import… checks the edges and turns a GIF into a sprite sheet.">
                  <ImageRefInput value={l.image ?? ''} onChange={(s) => edL(i, (x) => { x.image = s || undefined })} onImport={() => addFor('layer', i)} />
                </Field>
                {#if l.animation?.type === 'frames' || l.animation?.type === 'slideshow' || l.images?.length}
                  <Field label="More images" help="The frames or slides after the first image, in order.">
                    <div class="imgs">
                      {#each l.images ?? [] as r, k (k)}
                        <span class="row"><ImageRefInput value={r} onChange={(s) => edL(i, (x) => { if (x.images) { if (s) x.images[k] = s; else x.images.splice(k, 1) } })} /><button class="mini" onclick={() => edL(i, (x) => { x.images?.splice(k, 1) })}>✕</button></span>
                      {/each}
                      <span class="row"><button class="mini" onclick={() => edL(i, (x) => { x.images = [...(x.images ?? []), ''] })}>+ image</button></span>
                    </div>
                  </Field>
                {/if}
                <Field label="Animation" help="The layer's own animation (a blinking light, a looping figure).">
                  {@render animEditor(l, (fn) => edL(i, (x) => fn(x)), 'layer', i)}
                </Field>
                <Field label="Edges" help="A transparent image's edges: a background-removal fringe shows as a line in game while the layer moves. Checks the file and offers to clean it.">
                  <span class="row"><button class="mini" disabled={!firstImage(l) || parseImageRef(firstImage(l)).kind !== 'file'} onclick={() => checkEdges(i)}>Check edges</button>{#if edgeNote[i]}<span class="small muted">{edgeNote[i]}</span>{/if}</span>
                </Field>
              </div>
            {/if}
            {#if t === 'image' || t === 'hand'}
              <PoseForm layer={l} edit={(fn) => edL(i, fn)} keys={knownKeys} picking={facePick?.layer === i ? FACE_ASK[facePick.pts.length] : null} onPickFace={() => (facePick = { layer: i, pts: [] })} onCancelPick={() => (facePick = null)} />
            {/if}
            <LayerForms visual={v} layer={l} edit={(fn) => edL(i, fn)} find={(id) => anyVisual(id)} visuals={layerVisuals} keys={knownKeys} part="type" />
            {#if overflow[i]}<p class="warn small">✂ It reaches past the visual: {overflow[i]}. The game cuts that part off (as the preview does): fine for a card half off the table, not for a portrait that should show whole.</p>{/if}
            <div class="sect2">Place</div>
            <div class="grid2">
              <Field label="Position" help="Where its anchor (or its pivot, when it has one) sits, as fractions of the frame from the top-left (0.5, 0.5 = the middle; y 1 = the bottom edge), and which point of the layer that is. Or drag it in the preview.">
                <span class="row">x <input type="number" step="0.01" value={l.x ?? 0.5} onchange={(e) => { const s = e.currentTarget.value; edL(i, (x) => setNum(x, 'x', s)) }} /> y <input type="number" step="0.01" value={l.y ?? 0.5} onchange={(e) => { const s = e.currentTarget.value; edL(i, (x) => setNum(x, 'y', s)) }} />
                  <select value={l.anchor ?? 'center'} onchange={(e) => { const s = e.currentTarget.value; edL(i, (x) => { if (s === 'center') delete x.anchor; else x.anchor = s as VisualLayer['anchor'] }) }}>{#each ANCHORS as a (a)}<option value={a}>{a}</option>{/each}</select></span>
              </Field>
              <Field label="Size" help={t === 'icons' ? 'One icon\'s size in the visual\'s own pixels (24 × 24 if empty); scale multiplies it.' : t === 'bar' ? 'The bar\'s size in the visual\'s own pixels (200 × 16 if empty).' : t === 'text' ? 'The width the text wraps at (empty: one line per line); its height follows the lines. The text\'s own size is in its settings.' : `In the visual's own pixels (the frame is ${Math.round(layerFrame(v)[0])} × ${Math.round(layerFrame(v)[1])}); empty: the image's size. Scale multiplies it. Fit to the frame: covers the frame plus its depth on every side, so its edge never shows when it moves.`}>
                <span class="row"><input type="number" min="1" placeholder={String(t === 'icons' ? 24 : t === 'bar' ? 200 : cellSize(l)?.w ?? 'w')} value={l.width ?? ''} onchange={(e) => { const s = e.currentTarget.value; edL(i, (x) => setNum(x, 'width', s)) }} />{#if t !== 'text'} × <input type="number" min="1" placeholder={String(t === 'icons' ? 24 : t === 'bar' ? 16 : cellSize(l)?.h ?? 'h')} value={l.height ?? ''} onchange={(e) => { const s = e.currentTarget.value; edL(i, (x) => setNum(x, 'height', s)) }} />{/if}
                  scale <input type="number" step="0.05" min="0.01" value={l.scale ?? 1} onchange={(e) => { const s = e.currentTarget.value; edL(i, (x) => setNum(x, 'scale', s === '1' ? '' : s)) }} />
                  {#if t === 'image'}<button class="mini" class:warnb={!!shortfall} disabled={!cellSize(l)} onclick={() => { const c = cellSize(l); if (c) edL(i, (x) => fitLayerToFrame(v, x, c)) }} title="Size it to cover the frame plus its depth on every side, centred, its shape kept">Fit to the frame</button>{/if}</span>
                {#if shortfall}<div class="warn small">Fills the frame but is {Math.round(ls![0])} × {Math.round(ls![1])}: with depth {l.parallax ?? 0} its edge shows when it moves. It needs {shortfall[0]} × {shortfall[1]}.</div>
                {:else if t === 'image' && ls && isFullFrame(v, l, ls)}<div class="ok small">Covers the frame with its depth.</div>{/if}
              </Field>
              <Field label="Turn" help="Degrees counter-clockwise around its centre, or its pivot (or the round handle in the preview); flip mirrors it. A turned layer is still clipped square to the frame. Turning from memory: Turn and pivot, above.">
                <span class="row"><input type="number" step="1" value={l.rotation ?? 0} onchange={(e) => { const s = e.currentTarget.value; edL(i, (x) => setNum(x, 'rotation', s === '0' ? '' : s)) }} />°
                  {#if t === 'image' || t === 'hand'}<select title="Mirrored" value={l.flip ?? ''} onchange={(e) => { const s = e.currentTarget.value; edL(i, (x) => { if (!s) delete x.flip; else x.flip = s as VisualLayer['flip'] }) }}><option value="">not flipped</option><option value="x">flipped left-right</option><option value="y">upside down</option><option value="xy">both</option></select>{/if}</span>
              </Field>
              <Field label="Depth" help="Parallax: pixels it moves with the mouse at full shift. With the camera style the far background moves least and the nearest layer most (e.g. 4 / 8 / 14).">
                <span class="row"><input type="range" min="0" max="30" step="1" value={l.parallax ?? 0} oninput={(e) => { const s = e.currentTarget.value; edL(i, (x) => setNum(x, 'parallax', s === '0' ? '' : s)) }} /><input type="number" min="0" value={l.parallax ?? 0} onchange={(e) => { const s = e.currentTarget.value; edL(i, (x) => setNum(x, 'parallax', s === '0' ? '' : s)) }} />{#if breaks.includes(i)}<span class="warn small">out of depth order</span>{/if}</span>
              </Field>
              <Field label="At first" help="Starts hidden: SF_Layer … show (or a show condition) brings it in.">
                <label class="chk"><input type="checkbox" checked={!!l.hidden} onchange={(e) => { const c = e.currentTarget.checked; edL(i, (x) => { if (c) x.hidden = true; else delete x.hidden }) }} /> starts hidden</label>
              </Field>
            </div>

            <div class="sect2">Look</div>
            <div class="grid2">
              <Field label="Opacity" help="0–1; additive blending for lights and glows (they brighten what is under them).">
                <span class="row"><input type="number" step="0.05" min="0" max="1" value={l.opacity ?? 1} onchange={(e) => { const s = e.currentTarget.value; edL(i, (x) => setNum(x, 'opacity', s === '1' ? '' : s)) }} />
                  <select value={l.blend ?? 'normal'} onchange={(e) => { const s = e.currentTarget.value; edL(i, (x) => { if (s === 'normal') delete x.blend; else x.blend = 'additive' }) }}><option value="normal">normal</option><option value="additive">additive (light)</option></select></span>
              </Field>
              <Field label="Blur" help="Its own blur in pixels (depth of field adds to it).">
                <input type="number" step="0.5" min="0" value={l.blur ?? 0} onchange={(e) => { const s = e.currentTarget.value; edL(i, (x) => setNum(x, 'blur', s === '0' ? '' : s)) }} />
              </Field>
              {#if t === 'image' || t === 'hand'}
                <Field label="Tint" help="The image multiplied by a colour.">
                  <span class="row"><label class="chk"><input type="checkbox" checked={l.tint != null} onchange={(e) => { const c = e.currentTarget.checked; edL(i, (x) => { if (c) x.tint = '#ffbe6e'; else delete x.tint }) }} /> tint</label>{#if l.tint != null}<input type="color" value={hexOf(l.tint)} onchange={(e) => { const s = e.currentTarget.value; edL(i, (x) => { x.tint = s }) }} />{/if}
                    <select title="How the image fills the layer's size" value={l.fit ?? 'stretch'} onchange={(e) => { const s = e.currentTarget.value; edL(i, (x) => { if (s === 'stretch') delete x.fit; else x.fit = s as VisualLayer['fit'] }) }}>{#each FITS as f (f)}<option value={f}>{f}</option>{/each}</select></span>
                </Field>
              {/if}
              {#if t === 'image' || t === 'hand' || t === 'visual'}
                <Field label="Border" help="A border inside the layer's edge, in the visual's pixels; its colour (default: the player's UI colour). A portrait in a frame.">
                  <span class="row"><input type="number" min="0" value={l.border ?? 0} onchange={(e) => { const s = e.currentTarget.value; edL(i, (x) => setNum(x, 'border', s === '0' ? '' : s)) }} />
                    {#if l.border}<label class="chk"><input type="checkbox" checked={l.borderColor != null} onchange={(e) => { const c = e.currentTarget.checked; edL(i, (x) => { if (c) x.borderColor = '#d8c070'; else delete x.borderColor }) }} /> own colour</label>
                      {#if l.borderColor != null}<input type="color" value={hexOf(l.borderColor)} onchange={(e) => { const s = e.currentTarget.value; edL(i, (x) => { x.borderColor = s }) }} />{/if}{/if}</span>
                </Field>
              {/if}
            </div>

            <LayerForms visual={v} layer={l} edit={(fn) => edL(i, fn)} find={(id) => anyVisual(id)} visuals={layerVisuals} keys={knownKeys} part="logic" />

            <details class="json">
              <summary>The layer as JSON <span class="muted small">every setting as exported (for copying, or what has no field)</span></summary>
              <textarea class="mono" rows={Math.min(18, Math.max(4, jsonText.split('\n').length))} bind:value={jsonText} spellcheck="false"></textarea>
              <span class="row"><button class="mini" onclick={applyJson} disabled={!lay || jsonText === JSON.stringify($state.snapshot(lay), null, 1)}>Apply</button>{#if jsonError}<span class="warn small">{jsonError}</span>{/if}</span>
            </details>
          {:else}
            <!-- ======== the visual itself ======== -->
            <div class="grid2">
              <Field label="Name" for="vi-n" help="Its name in the editor's lists (not shown in game). Rule commands use the id: SF_Visual {v.id}.">
                <input id="vi-n" type="text" value={v.name ?? ''} onchange={(e) => { const s = e.currentTarget.value; ed((x) => { x.name = s || undefined }) }} />
              </Field>
            </div>

            <div class="sect2">Format</div>
            <div class="picks">
              {#each FORMAT_PICKS.filter((p) => !p.dropped || p === pick) as p (p.id)}
                <button class="pk" class:on={pick === p} class:little={p.littleText} title={p.help} onclick={() => ed((x) => applyPick(x, p.id))}>
                  <span class="shape" style="width:{Math.round(p.frame[0] / 990 * 48)}px;height:{Math.round(p.frame[1] / 990 * 48)}px"></span>
                  <b>{p.letter}</b> {p.label}{#if p.format !== 'free'}<span class="dim">{p.frame[0]} × {p.frame[1]}</span>{/if}
                </button>
              {/each}
              {#if !pick}<span class="pk on custom">custom {frame[0]} × {frame[1]}</span>{/if}
            </div>
            <p class="f-help">{pick?.help ?? `A ${v.format ?? 'standard'} picture at its own size (${frame[0]} × ${frame[1]} UI pixels).`}{pick?.littleText ? ' About 5 lines of text fit under it.' : ''} Sizes are UI pixels; the file is advised below.</p>
            <div class="grid2">
              <Field label={isFree ? 'Size' : 'Own size'} help={isFree ? 'A free visual has its own size: its shape where another visual shows it (the layer can scale it).' : 'A size of its own instead of the format\'s (e.g. a small framed picture, 240 × 150). Empty: the format\'s.'}>
                <span class="row"><input type="number" min="1" max="4000" placeholder={String(frame[0])} value={pick && !isFree ? '' : v.width ?? ''} onchange={(e) => { const s = e.currentTarget.value; ed((x) => setNum(x, 'width', s)) }} /> × <input type="number" min="1" max="4000" placeholder={String(frame[1])} value={pick && !isFree ? '' : v.height ?? ''} onchange={(e) => { const s = e.currentTarget.value; ed((x) => setNum(x, 'height', s)) }} /></span>
              </Field>
              {#if narrow}
                <Field label="Align" help="A picture narrower than the 480 picture column: centred, against the dialog's outer edge, or next to the text.">
                  <select value={v.align ?? 'center'} onchange={(e) => { const s = e.currentTarget.value; ed((x) => { if (s === 'center') delete x.align; else x.align = s as VisualDef['align'] }) }}>{#each ALIGNS as a (a)}<option value={a}>{a}</option>{/each}</select>
                </Field>
                <Field label="Widen text" help={`The text takes the ${freedWidth(v)} pixels the picture leaves (the picture then sits at the outer edge); SF_Layout default undoes it. The node's own paragraph wraps at the old width (it is added before the picture changes the layout).`}>
                  <label class="chk"><input type="checkbox" checked={!!v.widenText} onchange={(e) => { const c = e.currentTarget.checked; ed((x) => { if (c) x.widenText = true; else delete x.widenText }) }} /> the text widens into the free room ({freedWidth(v)} px)</label>
                </Field>
              {/if}
              {#if v.format === 'banner'}
                <Field label="Text under it" help="Where the text goes under the banner: its own column (as usual), across the banner's whole width, or on the picture column's side (the options move with it). Wide and right: the node's own text wraps at the old width.">
                  <select value={v.bannerText ?? 'column'} onchange={(e) => { const s = e.currentTarget.value; ed((x) => { if (s === 'column') delete x.bannerText; else x.bannerText = s as VisualDef['bannerText'] }) }}>{#each BANNER_TEXTS as a (a)}<option value={a}>{a}</option>{/each}</select>
                </Field>
              {/if}
              {#if !isFree}
                <Field label="Clear text" help="Clears the dialog's text before the visual is shown: keep the rule's own text (SF_ClearText), or clear it all. A new picture often starts a new part of the scene.">
                  <select value={v.clearText === true ? 'keep' : (v.clearText || '')} onchange={(e) => { const s = e.currentTarget.value; ed((x) => { if (!s) delete x.clearText; else x.clearText = s as 'keep' | 'all' }) }}><option value="">no</option><option value="keep">yes, keep the node's own text</option><option value="all">yes, all of it</option></select>
                </Field>
              {/if}
            </div>

            <div class="sect2">Background</div>
            <div class="grid2">
              <Field label="Image" help="What fills the frame: an illustration (vanilla's, another mod's or the mod's), an image of the mod (Import… crops it to the frame and sizes it as advised), a portrait (person:), an item icon or a ship. Empty: only the layers.">
                <ImageRefInput value={v.image ?? ''} onChange={(s) => ed((x) => { x.image = s || undefined })} onImport={() => addFor('image')} />
              </Field>
              {#if v.animation?.type === 'frames' || v.animation?.type === 'slideshow' || v.images?.length}
                <Field label="More images" help="The frames or slides after the first image, in order.">
                  <div class="imgs">
                    {#each v.images ?? [] as r, k (k)}
                      <span class="row"><ImageRefInput value={r} onChange={(s) => ed((x) => { if (x.images) { if (s) x.images[k] = s; else x.images.splice(k, 1) } })} /><button class="mini" onclick={() => ed((x) => { x.images?.splice(k, 1) })}>✕</button></span>
                    {/each}
                    <span class="row"><button class="mini" onclick={() => ed((x) => { x.images = [...(x.images ?? []), ''] })}>+ image</button><button class="mini" onclick={() => addFor('images')}>+ Import…</button></span>
                  </div>
                </Field>
              {/if}
              <Field label="Fit" help="cover: fills the frame, cropping what overflows (default); contain: the whole image, its shape kept; stretch: to the frame's shape.">
                <select value={v.fit ?? 'cover'} onchange={(e) => { const s = e.currentTarget.value; ed((x) => { if (s === 'cover') delete x.fit; else x.fit = s as VisualDef['fit'] }) }}>{#each FITS as f (f)}<option value={f}>{f}</option>{/each}</select>
              </Field>
              <Field label="Animation" help="The picture's own animation (the clock starts when the visual appears).">
                {@render animEditor(v, (fn) => ed((x) => fn(x)), 'image')}
              </Field>
            </div>

            <div class="sect2">Frame</div>
            <div class="frames">
              {#each [['rounded', 'Rounded corners'], ['soft', 'Soft edge'], ['border', 'Border'], ['tint', 'Tint (memory)']] as [k, label] (k)}
                <label class="chk"><input type="checkbox" checked={hasFrame(v, k)} onchange={(e) => { const c = e.currentTarget.checked; ed((x) => setFrame(x, k, c)) }} /> {label}</label>
              {/each}
            </div>
            <div class="grid2">
              {#if hasFrame(v, 'rounded') || v.radius != null}<Field label="Radius" help="Corner radius in UI pixels (rounded: 16)."><input type="number" min="0" value={fr.radius} onchange={(e) => { const s = e.currentTarget.value; ed((x) => setNum(x, 'radius', s)) }} /></Field>{/if}
              {#if hasFrame(v, 'soft') || v.soft != null}<Field label="Soft edge" help="Pixels fading out at the edge (soft: 24). Only the background fades; layers are clipped square. It scales with the box, at most a quarter of a side."><input type="number" min="0" value={fr.soft} onchange={(e) => { const s = e.currentTarget.value; ed((x) => setNum(x, 'soft', s)) }} /></Field>{/if}
              {#if hasFrame(v, 'border') || v.border != null}
                <Field label="Border" help="Width in pixels (border: 2) and its colour (default: the player's UI colour, which changes with their faction).">
                  <span class="row"><input type="number" min="0" value={fr.border} onchange={(e) => { const s = e.currentTarget.value; ed((x) => setNum(x, 'border', s)) }} />
                    <label class="chk"><input type="checkbox" checked={v.borderColor != null} onchange={(e) => { const c = e.currentTarget.checked; ed((x) => { if (c) x.borderColor = '#d8c070'; else delete x.borderColor }) }} /> own colour</label>
                    {#if v.borderColor != null}<input type="color" value={hexOf(v.borderColor)} onchange={(e) => { const s = e.currentTarget.value; ed((x) => { x.borderColor = s }) }} />{/if}</span>
                </Field>
              {/if}
              <Field label="Tint" help="The picture multiplied by a colour (tint alone: a warm, faded memory look).">
                <span class="row"><label class="chk"><input type="checkbox" checked={v.tint != null} onchange={(e) => { const c = e.currentTarget.checked; ed((x) => { if (c) x.tint = '#e1cda5'; else delete x.tint }) }} /> own colour</label>{#if v.tint != null}<input type="color" value={hexOf(v.tint)} onchange={(e) => { const s = e.currentTarget.value; ed((x) => { x.tint = s }) }} />{/if}</span>
              </Field>
            </div>

            <div class="sect2">Parallax and depth</div>
            <div class="grid2">
              <Field label="Background" help="Pixels the background moves with the mouse (its depth; 0 = still). It is zoomed in just enough to hide its edges.">
                <span class="row"><input type="range" min="0" max="30" value={v.parallax ?? 0} oninput={(e) => { const s = e.currentTarget.value; ed((x) => setNum(x, 'parallax', s === '0' ? '' : s)) }} /><input type="number" min="0" value={v.parallax ?? 0} onchange={(e) => { const s = e.currentTarget.value; ed((x) => setNum(x, 'parallax', s === '0' ? '' : s)) }} /></span>
              </Field>
              <Field label="Follows" help="options (default): the scene rests while the mouse is in the middle of the options and shifts fully at the dialog window's edges; window: rests with the mouse in the window's middle; motion: moving the mouse pushes the scene and it drifts back. The preview here rests at its own middle.">
                <span class="row"><select value={v.parallaxMode ?? 'options'} onchange={(e) => { const s = e.currentTarget.value; ed((x) => { if (s === 'options') delete x.parallaxMode; else x.parallaxMode = s as VisualDef['parallaxMode'] }) }}>{#each PARALLAX_MODES as p (p)}<option value={p}>{p}</option>{/each}</select>
                  {#if v.parallaxMode === 'motion'}drifts back half-way in <input type="number" step="0.5" min="0" value={v.parallaxReturn ?? 1} onchange={(e) => { const s = e.currentTarget.value; ed((x) => setNum(x, 'parallaxReturn', s === '1' ? '' : s)) }} /> s{/if}</span>
              </Field>
              <Field label="Style" help="camera (default): everything moves the same way, the far background least, as when the viewer moves; pivot: the background moves the other way, as if the eye turned around a point in the scene.">
                <select value={v.parallaxStyle ?? 'camera'} onchange={(e) => { const s = e.currentTarget.value; ed((x) => { if (s === 'camera') delete x.parallaxStyle; else x.parallaxStyle = 'pivot' }) }}>{#each PARALLAX_STYLES as p (p)}<option value={p}>{p}</option>{/each}</select>
              </Field>
              <Field label="Blur" help="The background's own blur in pixels (a shader in game; sharp where the graphics card has none).">
                <input type="number" step="0.5" min="0" value={v.blur ?? 0} onchange={(e) => { const s = e.currentTarget.value; ed((x) => setNum(x, 'blur', s === '0' ? '' : s)) }} />
              </Field>
              <Field label="Depth of field" help="Each part blurs by its distance in depth from the focus: blur pixels per unit of depth, at most max. Experimental in SagaLib 1.5 (a shader; sharp where the card has none). SF_Focus moves the focus in a node.">
                <label class="chk"><input type="checkbox" checked={!!v.depthOfField} onchange={(e) => { const c = e.currentTarget.checked; ed((x) => { if (c) x.depthOfField = { focus: x.layers?.filter((l) => l.id).slice(-1)[0]?.id ?? 'background', blur: 0.5, max: 5 }; else delete x.depthOfField }) }} /> blur by depth</label>
              </Field>
              {#if v.depthOfField}
                {@const dof = v.depthOfField}
                <Field label="Focus" help="What is sharp at first: a layer, the background, or a depth (a parallax value). With follow points and no focus, the mouse drives it from the start.">
                  <span class="row"><IdInput value={dof.focus != null ? String(dof.focus) : ''} options={depthTargets} width="160px" placeholder="(the mouse)" onCommit={(s) => ed((x) => { if (!x.depthOfField) return; if (!s) delete x.depthOfField.focus; else x.depthOfField.focus = Number.isFinite(Number(s)) ? Number(s) : s })} />
                    blur <input type="number" step="0.1" min="0" value={dof.blur ?? 0.5} onchange={(e) => { const s = e.currentTarget.value; ed((x) => { if (x.depthOfField) setNum(x.depthOfField, 'blur', s) }) }} /> per unit, max <input type="number" step="0.5" min="0" value={dof.max ?? 6} onchange={(e) => { const s = e.currentTarget.value; ed((x) => { if (x.depthOfField) setNum(x.depthOfField, 'max', s) }) }} /></span>
                </Field>
                <Field label="Follow" help="The mouse drives the focus between these points: x −1 = the window's left edge, 0 = where the parallax rests, 1 = the right edge (or up/down). Between two points each part's blur cross-fades, so the focus doesn't sweep through what lies between. Move the mouse over the preview to try it.">
                  <div class="imgs">
                    {#each dof.follow ?? [] as p, k (k)}
                      <span class="row"><input type="range" min="-1" max="1" step="0.05" value={p.x} oninput={(e) => { const s = Number(e.currentTarget.value); ed((x) => { const f = x.depthOfField?.follow?.[k]; if (f) f.x = s }) }} /><span class="mono small">{p.x.toFixed(2)}</span>
                        <IdInput value={String(p.focus)} options={depthTargets} width="140px" onCommit={(s) => ed((x) => { const f = x.depthOfField?.follow?.[k]; if (f) f.focus = Number.isFinite(Number(s)) && s !== '' ? Number(s) : s })} />
                        <button class="mini" onclick={() => ed((x) => { x.depthOfField?.follow?.splice(k, 1) })}>✕</button></span>
                    {/each}
                    <span class="row"><button class="mini" onclick={() => ed((x) => { if (!x.depthOfField) return; const f = (x.depthOfField.follow ??= [], x.depthOfField.follow); f.push({ x: f.length ? Math.min(1, f[f.length - 1].x + 0.5) : -1, focus: 'background' }) })}>+ point</button>
                      <select value={dof.axis ?? 'x'} onchange={(e) => { const s = e.currentTarget.value; ed((x) => { if (!x.depthOfField) return; if (s === 'x') delete x.depthOfField.axis; else x.depthOfField.axis = 'y' }) }}><option value="x">left / right</option><option value="y">up / down</option></select></span>
                  </div>
                </Field>
              {/if}
            </div>

            {#if !isFree}
              <div class="sect2">Where it goes</div>
              <div class="where">
                {#if v.format === 'banner'}
                  <div class="w-banner" style="height:{Math.round((frame[1] / 650) * 120)}px">banner {frame[1]}</div>
                  <div class="w-row"><div class="w-text" class:wide={v.bannerText === 'wide'} class:right={v.bannerText === 'right'}>text{v.bannerText === 'wide' ? ' (across)' : ''}</div>{#if v.bannerText !== 'wide'}<div class="w-col empty">{v.bannerText === 'right' ? '' : 'empty'}</div>{/if}</div>
                {:else}
                  <div class="w-row"><div class="w-text">text{v.format === 'strip' ? ' + strip' : ''}{v.widenText && narrow ? ' (wider)' : ''}</div><div class="w-col">{#if v.format !== 'strip'}<div class="w-pic" style="width:{Math.round((frame[0] / 480) * 100)}%;height:{Math.round(Math.min(1, frame[1] / 650) * 100)}%;margin-left:{v.align === 'outer' ? 'auto' : v.align === 'inner' ? '0' : 'auto'};margin-right:{v.align === 'inner' ? 'auto' : v.align === 'outer' ? '0' : 'auto'}"></div>{/if}</div></div>
                {/if}
              </div>
            {/if}

            <div class="sect2">Sizes <span class="muted">{advice.length ? `${fmtMb(totalMb)} of video memory${adviceShown.some((a) => isCrop(a.ref)) ? ' (crops: on the Images page)' : ''}` : ''}</span></div>
            {#each adviceShown as a (a.ref)}
              <div class="adv"><div class="mono small">{a.what}: {a.ref}</div>{#each a.notes as n, k (k)}<div class={n.level}>{n.text}</div>{/each}</div>
            {:else}<p class="muted small">The sizes show once the images have loaded in the preview.</p>{/each}
            <p class="f-help">Every image stays in video memory once shown, rounded up to powers of two. The base illustration is 819 × 512 in 480 × 300 (a 1024 × 512 texture, 2 MB); keep files within 2 × their frame.</p>

            <div class="sect2">Used by</div>
            {#if users.length || nestedIn.length}
              <ul class="users">
                {#each users as u, k (k)}<li><button class="linkish" onclick={() => { app.go('quests', u.quest.id); app.selected.questNode = u.node.id }}>{u.quest.title || u.quest.id} › {u.node.title || u.node.id}</button> <span class="muted small">{u.how}</span></li>{/each}
                {#each nestedIn as x (x.id)}<li><button class="linkish" onclick={() => (app.selected.visuals = x.id)}>{x.name || x.id}</button> <span class="muted small">shows it inside</span></li>{/each}
              </ul>
            {:else if isFree}<p class="muted small">No visual shows it yet: add a layer "+ Visual" to another visual and pick this one.</p>
            {:else}<p class="muted small">No dialog node shows it yet: on a Dialog node, set Visual to "A visual (SagaLib)", or add the display "Visual in the text".</p>{/if}

            <div class="sect2">Notes</div>
            <textarea rows="2" value={v.notes ?? ''} placeholder="for you; not exported" onchange={(e) => { const s = e.currentTarget.value; ed((x) => { x.notes = s || undefined }) }}></textarea>
          {/if}
        </div>
      </div>
    {:else}
      <div class="center-empty muted">{m?.visuals?.length ? 'Pick a visual.' : 'No visuals yet. + New… makes one: a picture in one of the formats, with a frame, layers that move with the mouse, blur and depth of field, or an animation, for dialog nodes (SagaLib 1.5).'}</div>
    {/if}
  </section>
</div>

{#if showNew}
  <Modal title={copying && v ? `Copy of ${v.name || v.id}` : 'New visual'} onClose={() => { showNew = false; copying = false }}>
    <div class="grid2 modal">
      <Field label="Name" for="nv-n" help="Its name in the editor; the id is made from it with the mod's prefix."><input id="nv-n" type="text" bind:value={newName} placeholder="e.g. The bar at night" /></Field>
      <Field label="Id" help="Rule commands name it: SF_Visual <id>."><span class="mono">{newId || '—'}</span></Field>
      {#if !copying}
        <Field label="Format" help="Where it goes in the dialog and its shape (it can be changed later).">
          <select bind:value={newPick}>{#each FORMAT_PICKS.filter((p) => !p.dropped) as p (p.id)}<option value={p.id}>{pickLabel(p)} ({p.frame[0]} × {p.frame[1]})</option>{/each}</select>
        </Field>
      {/if}
    </div>
    {#snippet actions()}<button onclick={() => { showNew = false; copying = false }}>Cancel</button><button class="primary" disabled={!newId} onclick={create}>{copying ? 'Copy' : 'Create'}</button>{/snippet}
  </Modal>
{/if}

{#if adding}
  <AddVisualImage role={adding.role} frame={adding.frame} best={adding.best} baseName={adding.base} onDone={added} onClose={() => (adding = null)} />
{/if}

<style>
  .page { display: grid; grid-template-columns: 250px minmax(0, 1fr); height: 100%; min-height: 0; }
  .left { background: var(--panel); overflow: auto; border-right: 1px solid var(--border); }
  .main { display: flex; flex-direction: column; min-height: 0; overflow: hidden; }
  .sect { padding: 8px 10px 4px; font-size: 11px; text-transform: uppercase; letter-spacing: .06em; color: var(--muted); display: flex; flex-wrap: wrap; gap: 4px; justify-content: space-between; align-items: center; }
  .sect button { padding: 1px 6px; font-size: 11px; text-transform: none; white-space: nowrap; }
  .sectr { display: inline-flex; gap: 6px; align-items: center; }
  .sectr .chk { font-size: 11px; text-transform: none; letter-spacing: 0; }
  .flt { padding: 0 8px 4px; } .flt input { width: 100%; }
  .list { list-style: none; margin: 0; padding: 0 4px; }
  .list li.on { background: #1f2a38; outline: 1px solid var(--accent-2); border-radius: 4px; }
  .list li.inactive { opacity: .5; }
  .li { display: flex; flex-direction: column; gap: 0; width: 100%; border: none; background: none; padding: 3px 8px; text-align: left; }
  .li .sub { color: var(--muted); font-size: 11px; }
  .pad { padding: 4px 10px; }
  .head { display: flex; align-items: center; gap: 8px; padding: 8px 12px; border-bottom: 1px solid var(--border); background: var(--panel); }
  .head h2 { margin: 0; font-size: 15px; }
  .spacer { flex: 1; }
  .work { flex: 1; min-height: 0; display: grid; grid-template-columns: 210px minmax(0, 1fr) minmax(330px, 400px); }
  .work > div { overflow: auto; min-height: 0; padding: 0 12px 16px; }
  .layers { border-right: 1px solid var(--border); background: #12161b; }
  .insp { border-left: 1px solid var(--border); background: #12161b; }
  .lrows { list-style: none; margin: 0; padding: 0; }
  .lrows li { border-top: 2px solid transparent; border-bottom: 2px solid transparent; }
  .lrows li.drop { border-top-color: var(--accent); }
  .lrows li.drop.dropafter { border-top-color: transparent; border-bottom-color: var(--accent); }
  .lrow { display: flex; align-items: center; gap: 2px; width: 100%; border-radius: 4px; border: 1px solid transparent; background: none; padding: 0; text-align: left; }
  .lrow.vis { padding: 3px 4px; margin-bottom: 4px; border-color: var(--border); }
  .lrow.on { background: #1f2a38; border-color: var(--accent-2); }
  .lrow.hid .lpick { opacity: .45; }
  .lpick { flex: 1; display: flex; align-items: center; gap: 6px; border: none; background: none; padding: 3px 4px; text-align: left; min-width: 0; cursor: grab; }
  .eye { border: none; background: none; padding: 0 4px; font-size: 11px; color: var(--muted); }
  .ticon { width: 18px; text-align: center; color: var(--accent); font-weight: bold; flex: none; }
  .lname { flex: 1; min-width: 0; display: flex; flex-direction: column; overflow: hidden; white-space: nowrap; text-overflow: ellipsis; font-size: 12px; }
  .lname .sub { color: var(--muted); font-size: 10px; overflow: hidden; text-overflow: ellipsis; }
  .cut { font-size: 11px; color: var(--warn); }
  .dep { font-size: 10px; color: var(--muted); border: 1px solid var(--border); border-radius: 8px; padding: 0 5px; }
  .adds { display: flex; flex-wrap: wrap; gap: 3px; margin: 8px 0; }
  .ihead { display: flex; align-items: center; gap: 6px; padding: 8px 0 2px; flex-wrap: wrap; }
  .json { margin-top: 12px; font-size: 12px; }
  .json textarea { width: 100%; font-size: 11px; }
  .center-empty { display: grid; place-items: center; height: 100%; text-align: center; padding: 0 40px; }
  .grid2 { display: grid; grid-template-columns: 100px minmax(0, 1fr); gap: 2px 10px; align-items: center; }
  .grid2.modal { width: 440px; }
  .grid2 input[type='text'], .grid2 select { max-width: 100%; }
  .sect2 { font-size: 11px; text-transform: uppercase; letter-spacing: .06em; color: var(--muted); margin: 14px 0 4px; display: flex; gap: 8px; align-items: center; }
  .sect2 button, .sect2 .muted { text-transform: none; letter-spacing: 0; }
  .row { display: inline-flex; gap: 4px; align-items: center; flex-wrap: wrap; }
  .row input[type='number'] { width: 64px; }
  .picks { display: flex; flex-wrap: wrap; gap: 4px; }
  .pk { display: inline-flex; gap: 6px; align-items: center; padding: 4px 8px; font-size: 12px; }
  .pk.on { background: var(--accent-2); border-color: var(--accent-2); color: #fff; }
  .pk.little { border-style: dashed; }
  .pk .dim { color: var(--muted); font-size: 11px; }
  .pk.on .dim { color: #dde; }
  .pk .shape { display: inline-block; border: 1px solid currentColor; opacity: .7; }
  .custom { border: 1px solid var(--accent-2); border-radius: 4px; }
  .frames { display: flex; gap: 14px; flex-wrap: wrap; margin-bottom: 4px; }
  .chk { display: inline-flex; gap: 4px; align-items: center; font-size: 12px; }
  .imgs { display: grid; gap: 3px; }
  .anim { display: flex; flex-wrap: wrap; gap: 6px; align-items: center; font-size: 12px; }
  .anim input[type='number'] { width: 58px; }
  .anim .full { width: 100%; margin: 0; }
  .lid { width: 120px; }
  .try { margin: 4px 0; }
  .try[open] { display: flex; flex-wrap: wrap; gap: 8px; align-items: center; }
  .try summary { width: 100%; cursor: pointer; }
  .where { border: 1px solid var(--border); border-radius: 4px; padding: 4px; background: #0b0e12; width: 240px; font-size: 10px; color: var(--muted); }
  .w-banner { background: #33506a; color: #dde; display: grid; place-items: center; margin-bottom: 3px; }
  .w-row { display: flex; gap: 3px; height: 90px; }
  .w-text { flex: 1; border: 1px dashed #445; display: grid; place-items: center; }
  .w-text.wide { flex: 2; }
  .w-text.right { order: 2; }
  .w-col { flex: 1; border: 1px dashed #334; display: flex; align-items: flex-start; }
  .w-col.empty { display: grid; place-items: center; }
  .w-pic { background: #33506a; }
  .adv { font-size: 11px; display: grid; gap: 2px; margin-bottom: 6px; }
  .adv .warning, .warn { color: var(--warn); }
  .adv .info { color: var(--muted); }
  .ok { color: var(--good, #8c8); }
  .warnb { border-color: var(--warn); color: var(--warn); }
  .users { margin: 0; padding-left: 16px; font-size: 12px; }
  .mini { padding: 0 6px; font-size: 11px; }
  .danger:hover { border-color: var(--bad); color: var(--bad); }
  .linkish { border: none; background: none; color: var(--accent); padding: 0; text-align: left; }
  .small { font-size: 11px; }
  textarea { width: 100%; }
</style>
