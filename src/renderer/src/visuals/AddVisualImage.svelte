<script lang="ts">
  /**
   * #97: import one image for a visual into graphics/visuals (written on Save):
   *  - a picture for the background: cropped to the frame's shape and sized as advised (the format's
   *    chosen size from the density table, or kept as it is);
   *  - a layer (a figure, a light): kept at its size; a transparent image's edges are checked for a
   *    background-removal fringe (run 5's line) and cleaned if wanted;
   *  - a GIF: its frames are laid out in a sprite sheet (the least texture memory) and the visual
   *    gets a `sheet` animation at the GIF's speed.
   */
  import { onMount, untrack } from 'svelte'
  import Modal from '../ui/Modal.svelte'
  import Field from '../ui/Field.svelte'
  import CropBox from '../ui/CropBox.svelte'
  import { app, cleanError } from '../state/app.svelte'
  import { project } from '../state/project.svelte'
  import { imageKind, importName, kindPath } from '../../../shared/imagekinds'
  import { cleanEdges, edgeReport, needsCleaning, type EdgeReport } from '../../../shared/edges'
  import { decodeGif, isGif, type Gif } from '../../../shared/gif'
  import { fmtMb, fpsOf, sheetLayout, sizeAdvice } from '../../../shared/visualsizes'
  import type { VisualAnimation } from '../../../shared/visuals'
  import { renderCanvas, toPng, loadImage } from '../ui/imageops'
  import type { AddedImage as Added } from './refs'

  interface Props {
    /** background: crop to the frame; layer: keep the size, check edges. */
    role: 'background' | 'layer'
    /** The frame the picture fills (UI pixels), and the format's chosen file size. */
    frame: [number, number]
    best?: [number, number] | null
    /** A name to start from (e.g. the visual's id + "_room"). */
    baseName?: string
    onDone: (a: Added) => void
    onClose: () => void
  }
  let { role, frame, best = null, baseName = '', onDone, onClose }: Props = $props()

  const kind = imageKind('visualImage')
  let abs = $state('')
  let error = $state<string | null>(null)
  let busy = $state(false)
  let img = $state<HTMLImageElement | null>(null)
  let url = $state('')
  let gif = $state<Gif | null>(null)
  let name = $state('')
  let exists = $state(false)
  let replace = $state(false)
  let crop = $state({ x: 0, y: 0, w: 1, h: 1 })
  /** background: crop to the frame's shape. */
  let cropIt = $state(untrack(() => role === 'background'))
  /** background: the size: the chosen size, or the crop as it is. */
  let sizeMode = $state<'best' | 'keep' | 'base'>(untrack(() => (best ? 'best' : 'keep')))
  let edges = $state<EdgeReport | null>(null)
  let clean = $state(true)
  let pixels: ImageData | null = null

  const natW = $derived(gif?.width ?? img?.naturalWidth ?? 0)
  const natH = $derived(gif?.height ?? img?.naturalHeight ?? 0)
  const aspect = $derived(frame[0] / frame[1])
  const outSize = $derived.by((): [number, number] => {
    if (gif) return [natW, natH]
    const cw = cropIt ? crop.w : natW, ch = cropIt ? crop.h : natH
    if (sizeMode === 'best' && best && cropIt) return best
    if (sizeMode === 'base' && cropIt) { const k = Math.sqrt((819 * 512 / (480 * 300)) * frame[0] * frame[1] / (cw * ch)); return [Math.round(cw * k), Math.round(ch * k)] }
    return [Math.round(cw), Math.round(ch)]
  })
  const sheet = $derived(gif ? sheetLayout(gif.frames.length, gif.width, gif.height) : null)
  const path = $derived(name ? kindPath(kind, name, 'x.png') : '')
  const advice = $derived(gif ? (sheet ? sizeAdvice(gif.width, gif.height, frame[0], frame[1], null, [sheet.width, sheet.height]) : []) : sizeAdvice(outSize[0], outSize[1], frame[0], frame[1], role === 'background' ? best : null))

  function centred() {
    if (natW / natH > aspect) { const cw = Math.round(natH * aspect); crop = { x: Math.round((natW - cw) / 2), y: 0, w: cw, h: natH } }
    else { const ch = Math.round(natW / aspect); crop = { x: 0, y: Math.round((natH - ch) / 2), w: natW, h: ch } }
  }

  async function choose() {
    const [p] = await window.api.pickImages({ title: role === 'layer' ? 'Choose a layer image (PNG with transparency) or a GIF' : 'Choose a picture or a GIF' })
    if (p) await load(p)
  }
  async function load(p: string) {
    error = null; gif = null; img = null; edges = null; pixels = null
    abs = p
    try {
      const data = await window.api.readPickedImage(p)
      if (!data) throw new Error('not an image Saga Forge can read (PNG, JPG, WebP or GIF)')
      const bytes = data.bytes as Uint8Array
      if (isGif(bytes)) {
        gif = decodeGif(bytes)
        if (gif.frames.length < 2) { gif = null } // a still GIF: an ordinary picture
      }
      url = URL.createObjectURL(new Blob([bytes as BlobPart], { type: data.mime }))
      img = await loadImage(url)
      const base = baseName || p.replace(/^.*[\\/]/, '').replace(/\.[^.]+$/, '')
      name = importName(kind, base, project.prefix)
      if (role === 'background' && !gif) centred(); else crop = { x: 0, y: 0, w: natW, h: natH }
      // the edges: only a picture with transparency can show a fringe
      const c = document.createElement('canvas')
      c.width = natW; c.height = natH
      const g = c.getContext('2d', { willReadFrequently: true })!
      g.drawImage(img, 0, 0)
      pixels = g.getImageData(0, 0, natW, natH)
      edges = edgeReport(pixels.data, natW, natH)
      clean = needsCleaning(edges, natW, natH)
      await checkExists()
    } catch (e) { error = `${p.replace(/^.*[\\/]/, '')}: ${cleanError(e)}` }
  }
  async function checkExists() {
    if (!path) return
    const ex = await window.api.filesExist([path])
    exists = !!ex[path] || project.pendingCopies.some((c) => c.to === path && !c.remove)
  }
  $effect(() => { void path; checkExists() })

  /** The image to write, as a canvas (cleaned, cropped, sized), or the GIF's sprite sheet. */
  function result(): HTMLCanvasElement {
    if (gif && sheet) {
      const c = document.createElement('canvas')
      c.width = sheet.width; c.height = sheet.height
      const g = c.getContext('2d')!
      gif.frames.forEach((f, i) => {
        const id = new ImageData(new Uint8ClampedArray(f.rgba), gif!.width, gif!.height)
        const t = document.createElement('canvas'); t.width = gif!.width; t.height = gif!.height
        t.getContext('2d')!.putImageData(id, 0, 0)
        g.drawImage(t, (i % sheet.columns) * gif!.width, Math.floor(i / sheet.columns) * gif!.height)
      })
      return c
    }
    let src: CanvasImageSource = img!
    if (pixels && clean && edges && edges.transparent) {
      const cl = cleanEdges(pixels.data, natW, natH)
      const t = document.createElement('canvas'); t.width = natW; t.height = natH
      t.getContext('2d')!.putImageData(new ImageData(cl.rgba, natW, natH), 0, 0)
      src = t
    }
    const cr = cropIt ? crop : { x: 0, y: 0, w: natW, h: natH }
    return renderCanvas(src, cr, outSize[0], outSize[1])
  }

  async function add() {
    if (!img || !path) return
    if (exists && !replace) { error = `${path} is already in the mod: rename it, or tick "replace".`; return }
    if (gif && !sheet) { error = 'The GIF has too many frames for a sprite sheet of at most 4096 × 4096; shorten it or make it smaller first.'; return }
    busy = true
    try {
      const c = result()
      project.addImage(path, await toPng(c), exists)
      const animation: VisualAnimation | undefined = gif && sheet ? { type: 'sheet', columns: sheet.columns, rows: sheet.rows, frames: gif.frames.length, fps: fpsOf(gif.frames.map((f) => f.delayMs)), ...(gif.loops ? {} : { loop: 'once' }) } : undefined
      app.flash(`${path} added (written on Save).`)
      onDone({ path, w: gif ? gif.width : c.width, h: gif ? gif.height : c.height, animation })
    } catch (e) {
      // onDone closes this dialog first: an error after that would be lost here, so the app shows it too
      error = cleanError(e)
      app.error = `Adding the image failed: ${error}`
    } finally { busy = false }
  }

  onMount(choose)
</script>

<Modal title={role === 'layer' ? 'Add a layer image' : 'Add a picture'} {onClose} width={760} keepOpen>
  {#if !img}
    <p class="muted">{role === 'layer' ? 'A layer is drawn over the background at its own size: a figure, a light, a sign. PNG with transparency; its edges are checked for a background-removal fringe.' : `A picture for a ${frame[0]} × ${frame[1]} frame: it is cropped to the frame's shape and sized as advised.`} A GIF becomes a sprite sheet with a sheet animation.</p>
    <button class="primary" onclick={choose}>Choose a file…</button>
  {:else}
    <div class="grid">
      <div class="left">
        {#if gif}
          <img src={url} alt="" class="prev" />
          <p class="small">GIF: {gif.frames.length} frames of {gif.width} × {gif.height}, {fpsOf(gif.frames.map((f) => f.delayMs))} frames a second{gif.loops ? ', looping' : ', once'}.</p>
          {#if sheet}<p class="small">Sprite sheet: <b>{sheet.columns} × {sheet.rows}</b> cells, {sheet.width} × {sheet.height} ({sheet.tex.texW} × {sheet.tex.texH} texture, {fmtMb(sheet.tex.mb)}, {Math.round(sheet.tex.waste * 100)}% unused). The visual gets a sheet animation with these numbers.</p>
          {:else}<p class="bad small">Too many frames for one sheet of at most 4096 × 4096.</p>{/if}
        {:else if role === 'background' && cropIt}
          <CropBox {url} {natW} {natH} {aspect} {crop} maxW={420} maxH={300} warn={outSize[0] > crop.w + 1} onChange={(c) => (crop = c)} />
        {:else}
          <div class="checker"><img src={url} alt="" class="prev" /></div>
        {/if}
      </div>
      <div class="right">
        <Field label="File" help="Your file, as it is.">
          <span class="mono small">{abs.replace(/^.*[\\/]/, '')} · {natW} × {natH}{edges?.transparent ? ' · transparent' : ''}</span>
        </Field>
        <Field label="Name" for="avi-n" help="Saved as PNG in graphics/visuals/ with the mod's prefix; the visual loads it by this path.">
          <input id="avi-n" type="text" value={name} onchange={(e) => { name = importName(kind, e.currentTarget.value, project.prefix) }} />
        </Field>
        <Field label="Saved as" help="In the mod (written on Save).">
          <span class="mono small">{path}</span>{#if exists}<label class="chk warn"><input type="checkbox" bind:checked={replace} /> replace the one in the mod</label>{/if}
        </Field>
        {#if !gif && role === 'background'}
          <Field label="Crop" help={`To the frame's shape (${frame[0]} × ${frame[1]}). Without it the whole image is used and the visual's fit decides (cover crops it in game).`}>
            <label class="chk"><input type="checkbox" bind:checked={cropIt} onchange={() => { if (cropIt) centred(); else crop = { x: 0, y: 0, w: natW, h: natH } }} /> crop to the frame's shape</label>
          </Field>
          {#if cropIt}
            <Field label="Size" help="The format's chosen size (the density table: sharp, little texture memory wasted), the base illustration's detail (819 × 512 in 480 × 300), or the crop as it is.">
              <select bind:value={sizeMode}>
                {#if best}<option value="best">the format's chosen size, {best[0]} × {best[1]}</option>{/if}
                <option value="base">the base's detail</option>
                <option value="keep">as cropped ({Math.round(crop.w)} × {Math.round(crop.h)})</option>
              </select>
            </Field>
          {/if}
        {/if}
        {#if edges?.transparent && !gif}
          <Field label="Edges" help="Background-removal tools often leave a thin, half-transparent dark fringe along an image's edges; in game it shows as a line while the layer moves (PRESENTATION.md run 5). Cleaning clears semi-transparent pixels in the outer 4 pixels and near-invisible specks.">
            {#if needsCleaning(edges, natW, natH)}
              <span class="warn small">A fringe: {edges.fringe} half-transparent pixels along the edges (alpha up to {edges.maxAlpha}){edges.faint ? `, ${edges.faint} faint specks` : ''}.</span>
            {:else}<span class="ok small">Clean: no fringe along the edges.</span>{/if}
            <label class="chk"><input type="checkbox" bind:checked={clean} /> clean the edges (your original isn't changed)</label>
          </Field>
        {/if}
        <Field label="Result" help="What the game loads: its texture (rounded up to powers of two), memory and detail against the frame.">
          <div class="adv">{#each advice as n, i (i)}<div class={n.level}>{n.text}</div>{/each}</div>
        </Field>
      </div>
    </div>
  {/if}
  {#if error}<p class="bad">{error}</p>{/if}
  {#snippet actions()}<button onclick={onClose}>Cancel</button>{#if img}<button onclick={choose}>Another file…</button>{/if}<button class="primary" disabled={!img || busy || !path} onclick={add}>Add</button>{/snippet}
</Modal>

<style>
  .grid { display: grid; grid-template-columns: 430px minmax(0, 1fr); gap: 14px; }
  .right { display: grid; grid-template-columns: 70px minmax(0, 1fr); gap: 4px 8px; align-content: start; }
  .prev { max-width: 420px; max-height: 300px; display: block; }
  .checker { background: repeating-conic-gradient(#a8a8a8 0% 25%, #e2e2e2 0% 50%) 0 0 / 14px 14px; display: inline-block; }
  .chk { display: flex; gap: 6px; align-items: center; font-size: 12px; }
  .small { font-size: 12px; }
  /* a long file name or path has no spaces: it wraps anywhere instead of widening the dialog (user, 2026-12-01) */
  .right .mono { overflow-wrap: anywhere; min-width: 0; }
  .adv { font-size: 11px; display: grid; gap: 3px; }
  .adv .warning, .warn { color: var(--warn); }
  .adv .info { color: var(--muted); }
  .ok { color: var(--good, #8c8); }
  .bad { color: var(--bad); }
  input[type='text'], select { width: 100%; }
</style>
