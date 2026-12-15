<script lang="ts">
  /**
   * Images plan (docs/IMAGES-PLAN.md, the user's decisions of 2026-11-30): one original, its crops and the
   * files Export builds from it. Left: the picture with its crops (drag, resize, arrow keys nudge).
   * Right: the selected crop (shape, screen size, sharpness, slack, parallax), the files with their
   * costs side by side (each crop its own, the suggestion, the whole image, yours) and the credits.
   * Someone else's image is only used where it is: no file is built from it unless "I have permission".
   */
  import Field from '../ui/Field.svelte'
  import Modal from '../ui/Modal.svelte'
  import CropCanvas from './CropCanvas.svelte'
  import { cropColour } from './colours'
  import { app, images } from '../state/app.svelte'
  import { project } from '../state/project.svelte'
  import {
    CROP_SHAPES, batchName, batchPath, batchesOf, costOptions, cropOutside, detailGrade, detailTip, fitShape, isThirdParty, layoutOf, layoutText, mayBuild, newCrop,
    gridCrops, originalChange, originalHints, regionOf, sameProportions, scaleToFile, screenOf, shapeOf, suggestBatches, targetDetail, wantedScale, type GridSpec, type ImageBatch, type ImageCrop, type ImageOriginal, type Rect
  } from '../../../shared/originals'
  import { fmtMb } from '../../../shared/visualsizes'
  import { effectiveFiles } from '../../../shared/optimize'
  import { renameCropUses } from '../../../shared/visuals'
  import { cropUses, sizedOriginal, sizedOriginals, useDetail, useScreen } from '../../../shared/cropuses'

  interface Props { id: string; onBack: () => void; /** a crop to select on opening (from the Crops list) */ crop?: string }
  let { id, onBack, crop: startCrop }: Props = $props()

  const o = $derived(project.m?.originals?.find((x) => x.id === id) ?? null)
  const info = $derived(o?.file ? project.loaded?.originalFiles?.[o.file] : undefined)
  const own = $derived(project.loaded?.sourceId ?? '')
  let url = $state<string | null>(null)
  $effect(() => {
    const x = o
    if (!x) return
    const pending = x.file ? project.pendingCopies.find((c) => c.to === x.file && !c.remove) : undefined
    const p = pending?.from ? images.picked(pending.from) : x.ref ? images.url(x.ref.path, x.ref.source) : images.url(x.file, own)
    p.then((u) => (url = u))
  })

  // svelte-ignore state_referenced_locally
  let sel = $state<string | null>(startCrop ?? null)
  $effect(() => { if (o && sel && !o.crops.some((c) => c.id === sel)) sel = null })
  const crop = $derived(o && sel ? o.crops.find((c) => c.id === sel) ?? null : null)
  const cropIndex = $derived(o && crop ? o.crops.indexOf(crop) : -1)

  const ed = (fn: (x: ImageOriginal) => void) => project.change((m) => { const x = m.originals?.find((y) => y.id === id); if (x) fn(x) })
  const edC = (cid: string, fn: (c: ImageCrop, x: ImageOriginal) => void) => ed((x) => { const c = x.crops.find((y) => y.id === cid); if (c) fn(c, x) })
  const setNum = (c: ImageCrop, k: 'detail' | 'slack' | 'parallax' | 'screenW', s: string) => { const n = Number(s); if (s.trim() === '' || !Number.isFinite(n) || n <= 0) delete c[k]; else c[k] = n }

  // ---- crops
  let addShape = $state('banner248')
  function addCrop() {
    if (!o) return
    const c = newCrop(o, addShape === 'free' ? undefined : addShape)
    ed((x) => { x.crops.push(c); if (x.batches) x.batches = normal(x, x.batches) })
    sel = c.id
  }
  // #97 M6: cut the sheet into a grid of crops (a deck of cards)
  let grid = $state<GridSpec | null>(null)
  let gridNames = $state('')
  const gridOut = $derived(o && grid ? gridCrops(o, { ...grid, names: gridNames.split(/[\n,]+/).map((s) => s.trim()).filter(Boolean) }) : [])
  function makeGrid() {
    const cs = gridOut
    if (!cs.length) return
    ed((x) => { x.crops.push(...cs); if (x.batches) x.batches = normal(x, x.batches) })
    sel = cs[0].id
    grid = null
  }
  function removeCrop(cid: string) {
    if (!confirm(`Delete the crop "${cid}"? Its file is rebuilt (or removed) on the next Export.`)) return
    ed((x) => { x.crops = x.crops.filter((c) => c.id !== cid); if (x.batches) x.batches = normal(x, x.batches.map((b) => ({ ...b, crops: b.crops.filter((k) => k !== cid) }))) })
  }
  function copyCrop(cid: string) {
    if (!o) return
    const c = o.crops.find((x) => x.id === cid)
    if (!c) return
    const n = newCrop(o, c.shape, `${cid}_copy`)
    ed((x) => { x.crops.push({ ...c, id: n.id }); if (x.batches) x.batches = normal(x, x.batches) })
    sel = n.id
  }
  function renameCrop(cid: string, typed: string) {
    const nid = typed.trim().toLowerCase().replace(/[^a-z0-9_]+/g, '_').replace(/^_+|_+$/g, '')
    if (!nid || nid === cid || !o) return
    if (o.crops.some((c) => c.id === nid)) { app.flash(`There is already a crop "${nid}".`); return }
    let uses = 0
    project.change((m) => {
      const x = m.originals?.find((y) => y.id === id)
      if (!x) return
      const c = x.crops.find((y) => y.id === cid); if (c) c.id = nid
      if (x.batches) x.batches = normal(x, x.batches.map((b) => ({ ...b, crops: b.crops.map((k) => (k === cid ? nid : k)) })))
      // the visuals showing it follow
      uses = renameCropUses(m, id, cid, id, nid)
    })
    if (uses) app.flash(`Renamed; ${uses} use${uses === 1 ? '' : 's'} in visuals follow${uses === 1 ? 's' : ''} it.`)
    sel = nid
  }
  function setShape(cid: string, shape: string) {
    edC(cid, (c, x) => {
      // a free crop's file follows its uses (Stored for) until it is given its own size
      if (shape === 'free') { delete c.shape; delete c.screenW } else { c.shape = shape; delete c.screenW; Object.assign(c, fitShape(c, x)) }
      delete c.detail
    })
  }
  const moveTo = (cid: string, r: Rect) => edC(cid, (c) => { c.x = r.x; c.y = r.y; c.w = r.w; c.h = r.h })
  function nudge(e: KeyboardEvent) {
    if (!crop || !o) return
    const t = e.target as HTMLElement | null
    if (t && /^(INPUT|SELECT|TEXTAREA)$/.test(t.tagName)) return
    const d = e.shiftKey ? 10 : 1
    const k = ({ ArrowLeft: [-d, 0], ArrowRight: [d, 0], ArrowUp: [0, -d], ArrowDown: [0, d] } as Record<string, [number, number]>)[e.key]
    if (!k) return
    e.preventDefault()
    const c = crop
    moveTo(c.id, { x: Math.min(Math.max(0, c.x + k[0]), o.w - c.w), y: Math.min(Math.max(0, c.y + k[1]), o.h - c.h), w: c.w, h: c.h })
  }

  // ---- files (batches)
  /** Batch ids follow their crops (a whole-image file stays "whole"); empty batches go. */
  function normal(x: ImageOriginal, list: ImageBatch[]): ImageBatch[] {
    const known = new Set(x.crops.map((c) => c.id))
    const out = list.map((b) => ({ ...b, crops: b.crops.filter((k) => known.has(k)) })).filter((b) => b.crops.length)
    const inOne = new Set(out.flatMap((b) => b.crops))
    for (const c of x.crops) if (!inOne.has(c.id)) out.push({ id: c.id, crops: [c.id], mode: 'box' })
    const used = new Set<string>()
    for (const b of out) {
      let nid = b.whole ? 'whole' : batchName(b.crops)
      for (let n = 2; used.has(nid); n++) nid = `${b.whole ? 'whole' : batchName(b.crops)}${n}`
      b.id = nid
      used.add(nid)
    }
    return out
  }
  // as Export builds it: free crops sized for their uses (user, 2026-12-02)
  const os = $derived(o && project.m ? sizedOriginal(project.m, o) : o)
  const sizedCrop = (c: ImageCrop): ImageCrop => os?.crops.find((x) => x.id === c.id) ?? c
  const batches = $derived(os ? batchesOf(os) : [])
  const layouts = $derived(os ? batches.map((b) => ({ b, l: layoutOf(os, b) })) : [])
  const options = $derived(os ? costOptions(os) : [])
  /** The suggestion as Export makes it (the crops sized for their uses). */
  const suggested = (x: ImageOriginal) => suggestBatches(project.m ? sizedOriginal(project.m, x) : x)
  const grouping = $derived(!o?.batches ? 'suggested' : o.batches.length === 1 && o.batches[0].whole ? 'whole' : o.batches.every((b) => b.crops.length === 1) ? 'single' : 'yours')
  function useOption(k: 'suggested' | 'single' | 'whole' | 'keep') {
    ed((x) => {
      if (k === 'suggested') delete x.batches
      else if (k === 'single') x.batches = normal(x, x.crops.map((c) => ({ id: c.id, crops: [c.id], mode: 'box' })))
      else if (k === 'whole') x.batches = [{ id: 'whole', crops: x.crops.map((c) => c.id), mode: 'box', whole: true }]
      else x.batches = normal(x, suggested(x))
    })
  }
  /** Move a crop to another file: an existing batch, a file of its own, or a new shared one. */
  function fileFor(cid: string, to: string) {
    ed((x) => {
      const cur = (x.batches ?? suggested(x)).map((b) => ({ ...b, crops: b.crops.filter((k) => k !== cid) }))
      if (to === '__own') cur.push({ id: cid, crops: [cid], mode: 'box' })
      else { const t = cur.find((b) => b.id === to); if (t) t.crops.push(cid); else cur.push({ id: cid, crops: [cid], mode: 'box' }) }
      x.batches = normal(x, cur)
    })
  }
  function setMode(bid: string, mode: 'box' | 'pack') {
    ed((x) => { x.batches = normal(x, (x.batches ?? suggested(x)).map((b) => (b.id === bid ? { ...b, mode } : b))) })
  }
  const batchOf = (cid: string) => batches.find((b) => b.crops.includes(cid))
  const sliceOf = (cid: string) => { for (const { l } of layouts) { const s = l.slices.find((x) => x.crop === cid); if (s) return s } return null }
  // #97 (user, 2026-12-02): a free shape has no screen size of its own; it lists where it is used, each with its sharpness there
  const storedOf = (c: ImageCrop): [number, number] => { const s = o && mayBuild(o) ? sliceOf(c.id) : null; return s ? [s.rect.w, s.rect.h] : [c.w, c.h] }
  const usesOf = (c: ImageCrop) => { const st = storedOf(c); return cropUses(project.m ?? {}, id, c.id, st).map((u) => ({ ...u, detail: useDetail(st, u) })) }
  const fileBoxes = $derived(o && mayBuild(o) ? layouts.filter(({ l }) => l.mode === 'box' && l.parts.length === 1).map(({ b, l }) => ({ id: b.id, rect: l.parts[0].src })) : [])
  let showFiles = $state(false)
  const totalMb = $derived(layouts.reduce((a, x) => a + x.l.tex.mb, 0))

  // optimized packing: shared files holding this original's crops, and whether they have fallen back
  const packedIn = $derived.by(() => {
    const plan = project.m?.optimized
    if (!o || !plan?.files.length) return []
    const eff = effectiveFiles(sizedOriginals(project.m!), plan, project.loaded?.originalFiles ?? {})
    return plan.files.filter((f) => f.units.some((u) => u.original === o.id)).map((f) => ({ id: f.id, crops: f.units.filter((u) => u.original === o.id).flatMap((u) => u.crops), stale: eff.stale.find((s) => s.file.id === f.id)?.why ?? null, active: !!plan.active }))
  })
  const hints = $derived(os ? originalHints(os, info) : [])
  const change = $derived(o ? originalChange(o, info) : null)

  // ---- the original's own record: "the file is now another size" → take the new size
  function acceptSize() {
    if (!info) return
    ed((x) => { x.w = info.w; x.h = info.h; x.hash = info.hash })
  }
  /** The new file is a larger or smaller copy: scale every crop to frame the same part of it. */
  function scaleCrops() {
    if (!info || !o) return
    const n = scaleToFile($state.snapshot(o) as ImageOriginal, info)
    ed((x) => { x.w = n.w; x.h = n.h; x.hash = n.hash; x.crops = n.crops })
    app.flash(`${o.crops.length} crop${o.crops.length === 1 ? '' : 's'} scaled to ${info.w} × ${info.h}.`)
  }
  const aspectOf = (c: ImageCrop) => { const s = shapeOf(c.shape); return s ? s.screen[0] / s.screen[1] : null }
  const pct = (n: number) => `${Math.round(n * 100)}%`
  const gradeTip = detailTip
</script>

<svelte:window onkeydown={nudge} />

{#if !o}
  <div class="center muted">This original isn't in the mod any more. <button class="mini" onclick={onBack}>Back to the originals</button></div>
{:else}
  <div class="ed">
    <div class="bar">
      <button class="mini" onclick={onBack}>← Originals</button>
      <h2>{o.name || o.id}</h2>
      <span class="muted small mono">{o.ref ? `${o.ref.path} (${o.credit.source || o.ref.source}, used where it is)` : o.file}</span>
      <span class="muted small">{o.w} × {o.h}</span>
      <span class="spacer"></span>
      {#if mayBuild(o) && o.crops.length}<span class="small">{batches.length} file{batches.length === 1 ? '' : 's'}, {fmtMb(totalMb)} of video memory</span>{/if}
      <label class="chk small" title="Draw each file's box on the picture"><input type="checkbox" bind:checked={showFiles} /> files</label>
    </div>
    {#if change?.kind === 'size'}
      <div class="banner" class:bad={!change.fits}>
        The file is now {info?.w} × {info?.h}; the crops were made on {o.w} × {o.h}.
        {change.fits ? 'Every crop still fits: check they frame what they should.' : `Outside it now: ${change.outside.join(', ')}. Move or resize them.`}
        {#if info && sameProportions(o, info)}<button class="mini" onclick={scaleCrops} title="The new file is a {info.w > o.w ? 'larger' : 'smaller'} copy of the same picture: each crop is scaled to frame the same part">Scale the crops to it (× {Number((info.w / o.w).toFixed(3))})</button>{/if}
        {#if change.fits}<button class="mini" onclick={acceptSize} title="The crops stay where they are, in the new file's pixels">Keep the crops as they are</button>{/if}
      </div>
    {/if}
    {#each packedIn as p (p.id)}
      <div class="banner" class:info={!p.stale}>
        {#if p.stale}{p.id} (optimized) has fallen back to per image: {p.stale.join('; ')}. Its crops use the files below until you re-optimize (Images › Original, Re-optimize).
        {:else}{p.crops.join(', ')} {p.crops.length === 1 ? 'is' : 'are'} packed with other originals in {p.id} (the optimized plan{p.active ? ', which Export builds' : ', switched off'}). Changing {p.crops.length === 1 ? 'it' : 'them'} makes that file fall back to per image until you re-optimize; the files below are the per-image fallback.{/if}
      </div>
    {/each}
    {#if change?.kind === 'missing'}
      <div class="banner">{o.file} isn't in the mod yet (it is written on Save), or it was moved or deleted.</div>
    {/if}
    <div class="body">
      <div class="pic">
        <CropCanvas {url} w={info?.w ?? o.w} h={info?.h ?? o.h} crops={o.crops} selected={sel} regionOf={(c) => regionOf(sizedCrop(c), o)} {aspectOf} files={showFiles ? fileBoxes : []} onSelect={(s) => (sel = s)} onChange={moveTo} />
        <p class="muted small">Click a crop to select it; drag it to move it, drag a corner to resize it (its shape stays); the arrow keys move it 1 pixel (Shift: 10). Dashed: the room its slack and parallax need. A crop is a part of the original shown in a visual; Export builds the files below from the original.</p>
      </div>
      <div class="side">
        <div class="sect">Crops
          <span class="sectr">
            <select bind:value={addShape} title="The new crop's shape">{#each CROP_SHAPES as s (s.id)}<option value={s.id}>{s.label} ({s.screen[0]} × {s.screen[1]})</option>{/each}<option value="free">Free shape</option></select>
            <button class="mini" onclick={addCrop}>+ Crop</button>
            <button class="mini" onclick={() => (grid = { cols: 13, rows: 4, prefix: "card_" })} title="Cut the sheet into a grid of crops at once (a deck of cards, a row of icons)">Grid…</button>
          </span>
        </div>
        {#if !o.crops.length}<p class="muted small pad">No crops yet. Pick a shape and + Crop: it starts as large as fits, in the middle.</p>{/if}
        <ul class="crops">
          {#each o.crops as c, i (c.id)}
            {@const s = sliceOf(c.id)}
            {@const nu = c.shape ? 0 : usesOf(c).length}
            <li class:on={c.id === sel}><button class="li" onclick={() => (sel = c.id)}>
              <span class="dot" style="background:{cropColour(i)}"></span><span class="mono">{c.id}</span>
              <span class="sub">{shapeOf(c.shape)?.label ?? 'free'}{#if !c.shape}{' · '}{nu ? `${nu} use${nu === 1 ? '' : 's'}` : 'not used yet'}{:else if s} · <span class="dg {detailGrade(s.detail)}" title={gradeTip(s.detail)}>detail {s.detail.toFixed(2)}</span>{/if}{mayBuild(o) && batchOf(c.id) ? ` · ${batchOf(c.id)!.id}` : ''}</span>
            </button></li>
          {/each}
        </ul>

        {#if crop}
          {@const sc = screenOf(sizedCrop(crop))}
          {@const k = wantedScale(sizedCrop(crop))}
          {@const fromUses = !crop.shape && project.m ? useScreen(project.m, id, crop) : null}
          {@const sl = sliceOf(crop.id)}
          <div class="cropbox" style="border-color:{cropColour(cropIndex)}">
            <div class="grid2">
              <Field label="Name" help="The crop's name: visuals will show it by this name, and its file is named after it.">
                {#key crop.id}<input class="mono" type="text" value={crop.id} onchange={(e) => renameCrop(crop.id, e.currentTarget.value)} />{/key}
              </Field>
              <Field label="Shape" help="A visual format (its shape and the size it is shown at), or a free shape at a width of your choosing.">
                <select value={crop.shape ?? 'free'} onchange={(e) => setShape(crop.id, e.currentTarget.value)}>{#each CROP_SHAPES as s (s.id)}<option value={s.id}>{s.label}</option>{/each}<option value="free">Free shape</option></select>
              </Field>
              {#if !crop.shape}
                <Field label="Stored for" help="A free shape has no size on screen of its own: each visual draws it at its own size (see Used in, below). Its file is made for its largest use, sharp there (detail 1.00) and never more than the original has. Own size: a width of your choosing instead (raise it when a use is soft, lower it to save memory).">
                  <span class="col">
                    {#if crop.screenW}
                      <span class="row"><input type="number" min="16" value={crop.screenW} onchange={(e) => { const v = e.currentTarget.value; edC(crop.id, (c) => setNum(c, 'screenW', v)) }} /> × {sc[1]} UI pixels</span>
                    {:else if fromUses}
                      <span class="small">{fromUses.w} × {fromUses.h} UI pixels, from its largest use: {fromUses.use.where}</span>
                    {:else}
                      <span class="small">{sc[0]} × {sc[1]} UI pixels <span class="muted">(not drawn at a set size yet: a standard illustration's width)</span></span>
                    {/if}
                    <label class="chk small"><input type="checkbox" checked={!!crop.screenW} onchange={(e) => { const on = e.currentTarget.checked, w = sc[0]; edC(crop.id, (c) => { if (on) c.screenW = w; else delete c.screenW }) }} /> own size (not from its uses)</label>
                  </span>
                </Field>
              {:else}
                <Field label="Shown at" help="The shape's size on screen, in UI pixels."><span class="small">{sc[0]} × {sc[1]} UI pixels</span></Field>
              {/if}
              <Field label="Place" help="On the original, in its pixels: left, top, width, height.">
                <span class="row nums">
                  {#each ['x', 'y', 'w', 'h'] as const as key (key)}
                    <input type="number" title={key} value={Math.round(crop[key])} onchange={(e) => { const v = Number(e.currentTarget.value); if (!Number.isFinite(v)) return; edC(crop.id, (c, x) => { c[key] = Math.round(v); if ((key === 'w' || key === 'h') && c.shape) { const a = aspectOf(c)!; if (key === 'w') c.h = Math.round(c.w / a); else c.w = Math.round(c.h * a) } Object.assign(c, { x: Math.max(0, Math.min(c.x, x.w - c.w)), y: Math.max(0, Math.min(c.y, x.h - c.h)) }) }) }} />
                  {/each}
                </span>
              </Field>
              {#if crop.shape}<Field label="Sharpness" help={`Detail: image pixels per UI pixel by area, against Saga Forge's target (819 × 512 in 480 × 300 = 1.00; vanilla's illustrations, 480 × 300, are 0.34). Empty: ${crop.shape ? "the shape's chosen size" : '1.00'} (${targetDetail({ ...crop, detail: undefined }).toFixed(2)}).`}>
                <span class="row"><input type="number" step="0.05" min="0.1" placeholder={targetDetail({ ...crop, detail: undefined }).toFixed(2)} value={crop.detail ?? ''} onchange={(e) => { const v = e.currentTarget.value; edC(crop.id, (c) => setNum(c, 'detail', v)) }} />
                  {#if sl}<span class="small" class:warn={sl.detail < sl.wanted * 0.97}>stored at {sl.detail.toFixed(2)}{sl.detail > sl.wanted * 1.03 ? ' (sharper: it shares its file with a sharper crop)' : ''}</span>{/if}</span>
              </Field>{/if}
              <Field label="Room" help="Slack: room around it (UI pixels) to move it a little later without a rebuild. Parallax: how far it will move with the mouse in a visual; the zoom that hides its edges needs that much more on each side.">
                <span class="row">slack <input type="number" min="0" value={crop.slack ?? 0} onchange={(e) => { const v = e.currentTarget.value; edC(crop.id, (c) => setNum(c, 'slack', v)) }} />
                  parallax <input type="number" min="0" value={crop.parallax ?? 0} onchange={(e) => { const v = e.currentTarget.value; edC(crop.id, (c) => setNum(c, 'parallax', v)) }} /></span>
              </Field>
            </div>
            {#if !crop.shape}
              {@const st = storedOf(crop)}
              {@const us = usesOf(crop)}
              <p class="small read">
                {Math.round(crop.w)} × {Math.round(crop.h)} of the original{mayBuild(o) ? `, stored as ${Math.round(st[0])} × ${Math.round(st[1])} (${pct(Math.min(1, k))} of its pixels)` : ' (used where it is: all its pixels)'}.
                {#if cropOutside(crop, info ?? o)}<span class="bad">It lies outside the image.</span>{/if}
              </p>
              <div class="sub2">Used in <span class="muted">sharpness where it is drawn, in each visual's Default scenario</span></div>
              {#if us.length}
                <ul class="uses">
                  {#each us as u, i (i)}
                    <li><span class="where">{u.where}</span>
                      <span class="muted">{Math.round(u.drawn[0])} × {Math.round(u.drawn[1])}{u.natural ? ', its own size' : ''}{u.hidden ? ', hidden in Default' : ''}</span>
                      <span class="dg {detailGrade(u.detail)}" title={gradeTip(u.detail)}>{u.detail.toFixed(2)}</span></li>
                  {/each}
                </ul>
                {#if us.some((u) => u.natural)}<p class="muted small">"Its own size": the layer has no width or height, so it is drawn as large as its file: Stored for changes both, and the sharpness stays.</p>{/if}
              {:else}
                <p class="muted small">Not used in a visual yet. Put it in a visual (a layer's or a background's image) to see how sharp it is there. Reactions and animations that scale it for a moment aren't counted.</p>
              {/if}
            {:else}
            <p class="small read">
              {Math.round(crop.w)} × {Math.round(crop.h)} of the original, shown at {sc[0]} × {sc[1]}.
              {#if cropOutside(crop, info ?? o)}<span class="bad">It lies outside the image.</span>
              {:else if k > 1.02}<span class="warn">It wants {Math.round(crop.w * k)} × {Math.round(crop.h * k)} pixels for detail {targetDetail(crop).toFixed(2)}; the original has only {Math.round(crop.w)} × {Math.round(crop.h)} there.</span>
              {:else}It needs {Math.round(crop.w * k)} × {Math.round(crop.h * k)} ({pct(k)} of the original's pixels there).{/if}
            </p>
            {/if}
            <div class="row"><button class="mini" onclick={() => copyCrop(crop.id)}>Copy</button><button class="mini danger" onclick={() => removeCrop(crop.id)}>Delete</button></div>
          </div>
        {/if}

        <div class="sect">Files <span class="muted">what Export builds</span></div>
        {#if !mayBuild(o)}
          <p class="small pad">{isThirdParty(o) ? `${o.credit.source || 'Someone else'}'s image: used where it is. Each crop is a part of the game's own file; Saga Forge saves no copy of it, nor of a part of it.` : 'Nothing is built from it.'}</p>
        {:else if o.crops.length}
          <table class="costs">
            <thead><tr><th></th><th>files</th><th>memory</th><th></th></tr></thead>
            <tbody>
              {#each options.filter((x) => x.id !== 'yours' || grouping === 'yours') as opt (opt.id)}
                {@const on = opt.id === grouping}
                <tr class:on>
                  <td>{opt.label}</td><td>{opt.files}</td><td>{fmtMb(opt.mb)}</td>
                  <td>{#if opt.id !== 'yours' && !on}<button class="mini" onclick={() => useOption(opt.id as 'suggested' | 'single' | 'whole')}>Use</button>{:else if on}<span class="muted small">in use</span>{/if}</td>
                </tr>
              {/each}
            </tbody>
          </table>
          <p class="muted small pad">Suggested: the cheapest grouping, made again as the crops change. "The whole image" keeps everything, so any crop can move anywhere without a rebuild. Move a crop to another file below to make your own grouping.{#if grouping === 'suggested'} <button class="mini" onclick={() => useOption('keep')} title="Fix the files as they are now (they stop following the suggestion)">Keep these files</button>{/if}</p>
          {#each layouts as { b, l } (b.id)}
            <div class="file">
              <div class="fh"><span class="mono">{batchPath(o, b).replace(/^.*\//, '')}</span>
                {#if b.crops.length > 1 && !b.whole}<span class="seg"><button class="mini" class:on={l.mode === 'box'} onclick={() => setMode(b.id, 'box')} title="One rectangle around the crops: a crop can be moved inside it without a rebuild">box</button><button class="mini" class:on={l.mode === 'pack'} onclick={() => setMode(b.id, 'pack')} title="The crops side by side, each at its own sharpness">pack</button></span>{/if}
              </div>
              <div class="small">{layoutText(l)}</div>
              <div class="chips">
                {#each b.crops as cid (cid)}
                  {@const s = l.slices.find((x) => x.crop === cid)}
                  <span class="chip" style="border-color:{cropColour(o.crops.findIndex((c) => c.id === cid))}">{cid}{#if s && o.crops.find((c) => c.id === cid)?.shape}&nbsp;<span class="dg {detailGrade(s.detail)}" title={gradeTip(s.detail)}>{s.detail.toFixed(2)}</span>{/if}
                    <select class="mv" value="" title="Move it to another file" onchange={(e) => { const v = e.currentTarget.value; e.currentTarget.value = ''; if (v) fileFor(cid, v) }}>
                      <option value="">move…</option>
                      {#if b.crops.length > 1}<option value="__own">a file of its own</option>{/if}
                      {#each batches.filter((x) => x.id !== b.id && !x.whole) as x (x.id)}<option value={x.id}>into {x.id}</option>{/each}
                    </select>
                  </span>
                {/each}
              </div>
            </div>
          {/each}
        {/if}

        <div class="sect">Credits <span class="muted">{!isThirdParty(o) ? 'your own: not in IMAGE_CREDITS.csv' : o.crops.length ? 'in IMAGE_CREDITS.csv on Export' : 'in IMAGE_CREDITS.csv once it has a crop'}</span></div>
        <div class="grid2">
          {#if !o.ref}
            <Field label="Whose" help="Your own image, or someone else's (vanilla's, another mod's, from the web). Saga Forge saves no copy of someone else's image, nor of a part of it, unless you have their permission.">
              <span class="row"><label class="chk"><input type="radio" checked={o.credit.own !== false} onchange={() => ed((x) => { x.credit.own = true })} /> mine</label>
                <label class="chk"><input type="radio" checked={o.credit.own === false} onchange={() => ed((x) => { x.credit.own = false })} /> someone else's</label></span>
            </Field>
          {/if}
          <Field label="Author" help="Who made the original. Empty for your own: the mod's author.">
            <input type="text" value={o.credit.author ?? ''} placeholder={isThirdParty(o) ? 'needed' : 'the mod\'s author'} onchange={(e) => { const v = e.currentTarget.value.trim(); ed((x) => { if (v) x.credit.author = v; else delete x.credit.author }) }} />
          </Field>
          <Field label="Source" help="Where it comes from: Starsector, a mod's name, a website.">
            <input type="text" value={o.credit.source ?? ''} placeholder={isThirdParty(o) ? '' : 'this mod'} onchange={(e) => { const v = e.currentTarget.value.trim(); ed((x) => { if (v) x.credit.source = v; else delete x.credit.source }) }} />
          </Field>
          <Field label="Licence" help="Its licence, if any (e.g. CC BY 4.0).">
            <input type="text" value={o.credit.licence ?? ''} onchange={(e) => { const v = e.currentTarget.value.trim(); ed((x) => { if (v) x.credit.licence = v; else delete x.credit.licence }) }} />
          </Field>
          {#if o.ref}
            <Field label="Note" help="Anything about its use for the credits, e.g. a permission you have. Nothing is copied, so none is needed to use it where it is.">
              <input type="text" value={o.credit.permissionNote ?? ''} onchange={(e) => { const v = e.currentTarget.value.trim(); ed((x) => { if (v) x.credit.permissionNote = v; else delete x.credit.permissionNote }) }} />
            </Field>
          {/if}
          {#if isThirdParty(o) && o.file}
            <Field label="Permission" help="Tick only when its author let you use a copy of it (or of parts of it) in your mod. Say how, for the credits.">
              <span class="col"><label class="chk"><input type="checkbox" checked={!!o.credit.permission} onchange={(e) => { const c = e.currentTarget.checked; ed((x) => { if (c) x.credit.permission = true; else delete x.credit.permission }) }} /> I have permission to use a copy</label>
                {#if o.credit.permission}<input type="text" placeholder="how: e.g. asked on the forum, 2026-11-30" value={o.credit.permissionNote ?? ''} onchange={(e) => { const v = e.currentTarget.value.trim(); ed((x) => { if (v) x.credit.permissionNote = v; else delete x.credit.permissionNote }) }} />{/if}</span>
            </Field>
          {/if}
        </div>

        {#if hints.length}
          <div class="sect">Hints</div>
          <ul class="hints">{#each hints as h, i (i)}<li class={h.level}>{#if h.crop}<button class="linkish" onclick={() => (sel = h.crop!)}>{h.crop}</button>: {/if}{h.text}</li>{/each}</ul>
        {/if}
      </div>
    </div>
  </div>
{/if}

{#if grid && o}
  {@const g = grid}
  <Modal title="Cut into a grid" onClose={() => (grid = null)}>
    <div class="gridform">
      <Field label="Cells" help="Columns × rows, read left to right, top to bottom (a deck: 13 × 4).">
        <span class="row"><input type="number" min="1" value={g.cols} onchange={(e) => { if (grid) grid.cols = Number(e.currentTarget.value) || 1 }} /> × <input type="number" min="1" value={g.rows} onchange={(e) => { if (grid) grid.rows = Number(e.currentTarget.value) || 1 }} /> only the first <input type="number" min="0" placeholder="all" value={g.count ?? ''} onchange={(e) => { if (grid) grid.count = Number(e.currentTarget.value) || undefined }} /></span>
      </Field>
      <Field label="Border" help="The sheet's border around the cells, in the original's pixels: left, top, right, bottom.">
        <span class="row">{#each ['left', 'top', 'right', 'bottom'] as const as k (k)}<input type="number" min="0" title={k} placeholder={k} value={g[k] ?? ''} onchange={(e) => { if (grid) grid[k] = Number(e.currentTarget.value) || undefined }} />{/each}</span>
      </Field>
      <Field label="Gaps" help="Room between the cells: across, down.">
        <span class="row"><input type="number" min="0" value={g.gapX ?? 0} onchange={(e) => { if (grid) grid.gapX = Number(e.currentTarget.value) || undefined }} /> <input type="number" min="0" value={g.gapY ?? 0} onchange={(e) => { if (grid) grid.gapY = Number(e.currentTarget.value) || undefined }} /></span>
      </Field>
      <Field label="Names" help="The crops' names in reading order, one per line or separated by commas (for a deck: the keys the plugin writes, h_a, h_2 …). Cells without a name get the prefix and a number.">
        <span class="col"><textarea rows="3" bind:value={gridNames} placeholder="h_a, h_2, h_3, …"></textarea><span class="row">prefix <input type="text" value={g.prefix ?? ''} onchange={(e) => { if (grid) grid.prefix = e.currentTarget.value.trim() || undefined }} /></span></span>
      </Field>
      <Field label="Own size" help="Empty (best): each cell's file is sized for its largest use in a visual, like any free crop. A width in UI pixels pins every cell to it instead (Stored for, own size).">
        <input type="number" min="1" placeholder="from their uses" value={g.screenW ?? ''} onchange={(e) => { if (grid) grid.screenW = Number(e.currentTarget.value) || undefined }} />
      </Field>
    </div>
    <p class="muted small">{gridOut.length ? `${gridOut.length} crops of ${gridOut[0].w} × ${gridOut[0].h} pixels: ${gridOut.slice(0, 6).map((c) => c.id).join(', ')}${gridOut.length > 6 ? ' …' : ''}. An image set's "Add the crops of an original" then makes a deck of them.` : 'The cells come out smaller than a pixel: fewer cells, or a smaller border.'}</p>
    {#snippet actions()}<button onclick={() => (grid = null)}>Cancel</button><button class="primary" disabled={!gridOut.length} onclick={makeGrid}>Make {gridOut.length} crops</button>{/snippet}
  </Modal>
{/if}

<style>
  .gridform { display: grid; grid-template-columns: 90px minmax(0, 1fr); gap: 4px 10px; align-items: center; width: 520px; }
  .gridform input[type='number'] { width: 64px; }
  .gridform textarea { width: 100%; }
  .gridform .col { display: grid; gap: 4px; }
  .ed { display: flex; flex-direction: column; height: 100%; min-height: 0; }
  .bar { display: flex; align-items: center; gap: 10px; padding: 8px 12px; border-bottom: 1px solid var(--border); background: var(--panel); }
  .bar h2 { margin: 0; font-size: 15px; }
  .spacer { flex: 1; }
  .banner { padding: 6px 12px; background: #2a1f10; color: var(--warn); font-size: 12px; border-bottom: 1px solid #6b4a1f; }
  .banner.bad { background: #2a1414; color: var(--bad); }
  .banner.info { background: #142030; color: #9cc4e8; border-bottom-color: #2a4a6b; }
  .body { display: grid; grid-template-columns: minmax(0, 1fr) 400px; min-height: 0; flex: 1; }
  /* a size container: the canvas fits its width and its height (100cqh) */
  .pic { padding: 12px; overflow: auto; container-type: size; }
  .side { border-left: 1px solid var(--border); overflow: auto; padding-bottom: 20px; }
  .sect { display: flex; align-items: center; gap: 6px; padding: 10px 10px 4px; font-size: 11px; text-transform: uppercase; letter-spacing: .06em; color: var(--muted); }
  .sect .muted { text-transform: none; letter-spacing: 0; }
  .sectr { margin-left: auto; display: flex; gap: 4px; text-transform: none; letter-spacing: 0; }
  .sectr select { font-size: 11px; max-width: 200px; }
  .crops { list-style: none; margin: 0; padding: 0 6px; }
  .crops li.on { background: #1f2a38; outline: 1px solid var(--accent-2); border-radius: 4px; }
  .li { display: flex; gap: 6px; align-items: center; width: 100%; border: none; background: none; padding: 3px 6px; text-align: left; font-size: 12px; }
  .li .sub { margin-left: auto; color: var(--muted); font-size: 11px; }
  .dot { width: 10px; height: 10px; border-radius: 2px; flex: none; }
  .cropbox { margin: 6px 8px; padding: 6px 8px; border: 1px solid; border-radius: 6px; background: #161a20; }
  .grid2 { display: grid; grid-template-columns: 84px minmax(0, 1fr); gap: 2px 8px; padding: 0 8px; }
  .cropbox .grid2 { padding: 0; }
  .row { display: flex; gap: 6px; align-items: center; flex-wrap: wrap; }
  .col { display: flex; flex-direction: column; gap: 4px; }
  .row input[type='number'] { width: 64px; }
  .nums input { width: 58px !important; }
  .read { margin: 6px 0; }
  .sub2 { font-size: 11px; color: var(--muted); text-transform: uppercase; letter-spacing: .06em; margin-top: 4px; }
  .sub2 .muted { text-transform: none; letter-spacing: 0; }
  .uses { list-style: none; margin: 2px 0 6px; padding: 0; font-size: 12px; }
  .uses li { display: flex; gap: 6px; align-items: baseline; flex-wrap: wrap; padding: 1px 0; }
  .uses .where { min-width: 0; overflow-wrap: anywhere; }
  .uses .dg { margin-left: auto; font-family: var(--mono); }
  .costs { width: calc(100% - 16px); margin: 0 8px; border-collapse: collapse; font-size: 12px; }
  .costs th { text-align: left; font-weight: normal; color: var(--muted); font-size: 11px; }
  .costs td { padding: 2px 4px; }
  .costs tr.on td { background: #1f2a38; }
  .file { margin: 6px 8px; padding: 5px 8px; border: 1px solid var(--border); border-radius: 6px; }
  .fh { display: flex; align-items: center; gap: 6px; font-size: 12px; }
  .seg { margin-left: auto; display: inline-flex; gap: 2px; }
  .mini.on { background: #1f2a38; border-color: var(--accent); }
  .chips { display: flex; flex-wrap: wrap; gap: 4px; margin-top: 4px; }
  .chip { font: 11px var(--mono); border: 1px solid; border-radius: 9px; padding: 0 2px 0 7px; display: inline-flex; align-items: center; gap: 2px; }
  .mv { font-size: 10px; padding: 0 2px; border: 1px solid var(--border); border-radius: 6px; background: #1a2028; color: var(--accent); width: 52px; margin-left: 3px; }
  .hints { margin: 0; padding: 0 12px 0 26px; font-size: 12px; }
  .hints li { margin: 3px 0; }
  .hints .error, .bad { color: var(--bad); }
  .hints .warning, .warn { color: var(--warn); }
  .hints .info { color: var(--muted); }
  .linkish { border: none; background: none; padding: 0; color: var(--accent); font: inherit; cursor: pointer; }
  .mini { padding: 1px 8px; font-size: 11px; }
  .danger { color: var(--bad); border-color: var(--bad); }
  .chk { display: inline-flex; gap: 4px; align-items: center; }
  .small { font-size: 11px; }
  .dg.good { color: var(--good); }
  .dg.mid { color: var(--warn); }
  .dg.low { color: var(--bad); }
  .pad { padding: 0 10px; margin: 4px 0; }
  .center { display: grid; place-items: center; height: 100%; }
</style>
