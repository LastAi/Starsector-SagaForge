<script lang="ts">
  /**
   * Images plan (docs/IMAGES-PLAN.md): an original with its crops drawn on it, as in the user's sketch
   * of the bar picture (2026-11-30): each crop a coloured, labelled frame. Click a crop to select it,
   * drag it to move it, drag a corner to resize it (its shape kept when it has one). Its slack and
   * parallax room shows dashed; "files" draws the batch files' boxes.
   */
  import type { ImageCrop, Rect } from '../../../shared/originals'
  import { cropColour as colour } from './colours'

  interface Props {
    url: string | null
    w: number
    h: number
    crops: ImageCrop[]
    selected: string | null
    /** The crop's needed region (with its room), in original pixels. */
    regionOf: (c: ImageCrop) => Rect
    /** Width / height a crop must keep, or null for a free one. */
    aspectOf: (c: ImageCrop) => number | null
    /** Boxes of the batch files on the original (box batches), to show what each file holds. */
    files?: { id: string; rect: Rect }[]
    readonly?: boolean
    onSelect: (id: string | null) => void
    onChange: (id: string, r: Rect) => void
  }
  let { url, w, h, crops, selected, regionOf, aspectOf, files = [], readonly = false, onSelect, onChange }: Props = $props()

  let box = $state<HTMLDivElement | null>(null)
  let shownW = $state(0)
  const s = $derived(w > 0 && shownW > 0 ? shownW / w : 0)

  /** A drag in progress: moving, or resizing from a corner (the opposite corner stays). */
  let drag: { id: string; mode: 'move' | 'nw' | 'ne' | 'sw' | 'se'; start: { x: number; y: number }; rect: Rect } | null = null

  function down(e: PointerEvent, c: ImageCrop, mode: 'move' | 'nw' | 'ne' | 'sw' | 'se') {
    e.stopPropagation()
    onSelect(c.id)
    if (readonly || !s) return
    ;(e.currentTarget as HTMLElement).setPointerCapture(e.pointerId)
    drag = { id: c.id, mode, start: { x: e.clientX, y: e.clientY }, rect: { x: c.x, y: c.y, w: c.w, h: c.h } }
  }
  function move(e: PointerEvent) {
    if (!drag || !s) return
    const c = crops.find((x) => x.id === drag!.id)
    if (!c) return
    const dx = (e.clientX - drag.start.x) / s, dy = (e.clientY - drag.start.y) / s
    const r0 = drag.rect
    if (drag.mode === 'move') {
      const x = Math.min(Math.max(0, r0.x + dx), w - r0.w), y = Math.min(Math.max(0, r0.y + dy), h - r0.h)
      onChange(c.id, { x: Math.round(x), y: Math.round(y), w: r0.w, h: r0.h })
      return
    }
    // the corner opposite the one dragged stays put
    const ax = drag.mode === 'nw' || drag.mode === 'sw' ? r0.x + r0.w : r0.x
    const ay = drag.mode === 'nw' || drag.mode === 'ne' ? r0.y + r0.h : r0.y
    const left = drag.mode === 'nw' || drag.mode === 'sw', up = drag.mode === 'nw' || drag.mode === 'ne'
    let nw = Math.max(16, left ? r0.w - dx : r0.w + dx)
    let nh = Math.max(16, up ? r0.h - dy : r0.h + dy)
    const a = aspectOf(c)
    if (a) { if (nw / nh > a) nh = nw / a; else nw = nh * a }
    // inside the image
    const maxW = left ? ax : w - ax, maxH = up ? ay : h - ay
    if (nw > maxW) { nw = maxW; if (a) nh = nw / a }
    if (nh > maxH) { nh = maxH; if (a) nw = nh * a }
    onChange(c.id, { x: Math.round(left ? ax - nw : ax), y: Math.round(up ? ay - nh : ay), w: Math.round(nw), h: Math.round(nh) })
  }
  function up() { drag = null }

  const px = (r: Rect) => `left:${r.x * s}px;top:${r.y * s}px;width:${r.w * s}px;height:${r.h * s}px`
</script>

<!-- as wide as the panel, or as wide as its height allows at the picture's proportions (user, 2026-12-02:
     a wide window stretched a tall picture: the height was capped, the width wasn't) -->
<div class="wrap" bind:this={box} bind:clientWidth={shownW} style="aspect-ratio:{w} / {h};width:min(100%, calc(100cqh * {w} / {h}))" onpointermove={move} onpointerup={up} onpointercancel={up} role="presentation" onpointerdown={() => onSelect(null)}>
  {#if url}<img src={url} alt="" draggable="false" />{:else}<div class="none muted">Reading the image…</div>{/if}
  {#if s}
    {#each files as f (f.id)}<div class="file" style={px(f.rect)}><span>{f.id}</span></div>{/each}
    {#each crops as c, i (c.id)}
      {@const r = regionOf(c)}
      {@const on = c.id === selected}
      {#if r.x !== c.x || r.y !== c.y || r.w !== c.w || r.h !== c.h}<div class="room" style="{px(r)};border-color:{colour(i)}"></div>{/if}
      <div class="crop" class:on class:ro={readonly} style="{px(c)};border-color:{colour(i)}" onpointerdown={(e) => down(e, c, 'move')} role="button" tabindex="-1" aria-label={c.id}>
        <span class="lab" style="color:{colour(i)}">{c.id}</span>
        {#if on && !readonly}
          {#each ['nw', 'ne', 'sw', 'se'] as const as k (k)}<span class="h {k}" style="background:{colour(i)}" onpointerdown={(e) => down(e, c, k)} role="presentation"></span>{/each}
        {/if}
      </div>
    {/each}
  {/if}
</div>

<style>
  .wrap { position: relative; overflow: hidden; margin: 0 auto; user-select: none; touch-action: none; background: #0b0d10; }
  img { position: absolute; inset: 0; width: 100%; height: 100%; pointer-events: none; }
  .none { position: absolute; inset: 0; display: grid; place-items: center; }
  .crop { position: absolute; border: 2px solid; box-sizing: border-box; cursor: move; }
  .crop.ro { cursor: pointer; }
  .crop.on { box-shadow: 0 0 0 1px #000, 0 0 0 9999px rgba(0, 0, 0, 0.35); z-index: 2; }
  .lab { position: absolute; left: 3px; top: 1px; font: 600 12px var(--mono); text-shadow: 0 0 3px #000, 0 0 2px #000; white-space: nowrap; pointer-events: none; }
  .room { position: absolute; border: 1px dashed; box-sizing: border-box; pointer-events: none; opacity: 0.7; }
  .file { position: absolute; border: 1px dotted #fff; box-sizing: border-box; pointer-events: none; }
  .file span { position: absolute; right: 2px; bottom: 0; font: 10px var(--mono); color: #fff; text-shadow: 0 0 3px #000; }
  .h { position: absolute; width: 10px; height: 10px; border: 1px solid #000; }
  .h.nw { left: -6px; top: -6px; cursor: nwse-resize; } .h.ne { right: -6px; top: -6px; cursor: nesw-resize; }
  .h.sw { left: -6px; bottom: -6px; cursor: nesw-resize; } .h.se { right: -6px; bottom: -6px; cursor: nwse-resize; }
</style>
