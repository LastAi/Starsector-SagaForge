<script lang="ts">
  /**
   * Images › Crops (user, 2026-11-30): every original's crops in one list, read only. Click selects,
   * double-click (or Space) shows one large with its details; Open in its original opens the crops
   * editor with that crop selected.
   */
  import Modal from '../ui/Modal.svelte'
  import CropThumb from './CropThumb.svelte'
  import { cropColour } from './colours'
  import { images } from '../state/app.svelte'
  import { project } from '../state/project.svelte'
  import { cropSlice, detailGrade, detailTip, isThirdParty, mayBuild, screenOf, shapeOf, type ImageCrop, type ImageOriginal } from '../../../shared/originals'
  import { cropSliceIn } from '../../../shared/optimize'
  import { cropUses, sizedOriginals, useDetail } from '../../../shared/cropuses'

  interface Props { onOpen: (original: string, crop: string) => void }
  let { onOpen }: Props = $props()

  const records = $derived(project.m?.originals ?? [])
  const own = $derived(project.loaded?.sourceId ?? '')
  let only = $state('')
  type Entry = { o: ImageOriginal; c: ImageCrop; i: number; key: string }
  const entries = $derived<Entry[]>(records.filter((o) => !only || o.id === only).flatMap((o) => o.crops.map((c, i) => ({ o, c, i, key: `${o.id}/${c.id}` }))))
  const total = $derived(records.reduce((a, o) => a + o.crops.length, 0))

  // each original's picture, read once
  let urls = $state<Record<string, string | null>>({})
  $effect(() => {
    for (const x of records) {
      if (x.id in urls) continue
      urls[x.id] = null
      const pending = x.file ? project.pendingCopies.find((c) => c.to === x.file && !c.remove) : undefined
      const p = pending?.from ? images.picked(pending.from) : x.ref ? images.url(x.ref.path, x.ref.source) : images.url(x.file, own)
      p.then((u) => (urls[x.id] = u))
    }
  })

  type TileSize = 's' | 'm' | 'l'
  const SCALE: Record<TileSize, number> = { s: 0.75, m: 1, l: 2 }
  const KEY = 'sf.imgtile.crops'
  let tileSize = $state<TileSize>(((): TileSize => { try { const v = localStorage.getItem(KEY) as TileSize; return v in SCALE ? v : 'm' } catch { return 'm' } })())
  function setSize(v: TileSize) { tileSize = v; try { localStorage.setItem(KEY, v) } catch { /* ignore */ } }
  const tw = $derived(Math.round(150 * SCALE[tileSize]))
  const th = $derived(Math.round(100 * SCALE[tileSize]))

  let selected = $state<string | null>(null)
  let viewing = $state<string | null>(null)
  const view = $derived(viewing ? entries.find((e) => e.key === viewing) ?? null : null)
  const plan = $derived(project.m?.optimized)
  // as Export builds them: free crops sized for their uses
  const sized = $derived(project.m ? sizedOriginals(project.m) : [])
  const sliceOf = (e: Entry) => { const so = sized.find((x) => x.id === e.o.id) ?? e.o; return cropSliceIn(sized, plan, e.o.id, e.c.id) ?? cropSlice(so, e.c.id) }
  // #97: a free shape's sharpness is per use (where it is drawn), not one number
  const usesOf = (e: Entry, st: [number, number]) => cropUses(project.m ?? {}, e.o.id, e.c.id, st).map((u) => ({ ...u, detail: useDetail(st, u) }))
  const step = (d: number) => { const i = entries.findIndex((e) => e.key === viewing); if (i >= 0 && entries.length) viewing = entries[(i + d + entries.length) % entries.length].key }
  function onKey(e: KeyboardEvent) {
    const t = e.target as HTMLElement | null
    if (t && /^(INPUT|SELECT|TEXTAREA)$/.test(t.tagName)) return
    if (viewing && (e.key === 'ArrowRight' || e.key === 'ArrowLeft')) { e.preventDefault(); step(e.key === 'ArrowRight' ? 1 : -1) }
    else if (!viewing && e.key === ' ' && (selected ?? entries[0]?.key)) { e.preventDefault(); viewing = selected ?? entries[0].key }
  }
</script>

<svelte:window onkeydown={onKey} />

<div class="head">
  <h2>Crops</h2><span class="muted small">Every original's crops, read only: change them in their original. {total} crop{total === 1 ? '' : 's'} in {records.length} original{records.length === 1 ? '' : 's'}.</span>
  <span class="spacer"></span>
  {#if records.length > 1}<select bind:value={only} title="Show one original's crops"><option value="">All originals</option>{#each records as o (o.id)}<option value={o.id}>{o.id}</option>{/each}</select>{/if}
  {#if total}<span class="seg" role="group" aria-label="Thumbnail size">{#each ['s', 'm', 'l'] as const as z (z)}<button class="mini" class:on={tileSize === z} onclick={() => setSize(z)}>{z.toUpperCase()}</button>{/each}</span>{/if}
</div>
{#if !total}
  <div class="center muted">No crops yet. Open an original (Kinds › Original, double-click it) and add crops there.</div>
{:else}
  {#if selected}
    {@const e = entries.find((x) => x.key === selected)}
    {#if e}<div class="selbar"><span class="mono">{e.c.id}</span><span class="muted">in {e.o.id}</span>
      <button class="mini" onclick={() => (viewing = e.key)}>View</button>
      <button class="mini" onclick={() => onOpen(e.o.id, e.c.id)}>Open in its original</button>
      <button class="mini" onclick={() => (selected = null)}>Clear</button></div>{/if}
  {/if}
  <div class="grid" style="--tile: {tw + 20}px">
    {#each entries as e (e.key)}
      {@const s = sliceOf(e)}
      <button class="tile" class:sel={selected === e.key} style="--c:{cropColour(e.i)}" onclick={() => (selected = selected === e.key ? null : e.key)} ondblclick={() => (viewing = e.key)} title="Click to select, double-click to see it large.">
        <CropThumb url={urls[e.o.id] ?? null} ow={e.o.w} oh={e.o.h} rect={e.c} w={tw} h={th} />
        <span class="mono name"><span class="dot"></span>{e.c.id}</span>
        <span class="small muted">{e.o.id} · {shapeOf(e.c.shape)?.label ?? 'free'}</span>
        {#if s && !e.c.shape}{@const n = usesOf(e, [s.rect.w, s.rect.h]).length}<span class="small muted">{n ? `${n} use${n === 1 ? '' : 's'}` : 'not used yet'}</span>
        {:else if s}<span class="small dg {detailGrade(s.detail)}" title={detailTip(s.detail)}>detail {s.detail.toFixed(2)}</span>{/if}
      </button>
    {/each}
  </div>
{/if}

{#if view}
  {@const s = sliceOf(view)}
  {@const sc = screenOf(view.c)}
  <Modal title="{view.c.id} · {view.o.id}" width={920} onClose={() => (viewing = null)}>
    <div class="big"><CropThumb url={urls[view.o.id] ?? null} ow={view.o.w} oh={view.o.h} rect={view.c} w={860} h={Math.min(480, Math.round(860 * view.c.h / Math.max(1, view.c.w)))} /></div>
    <table class="facts">
      <tbody>
        <tr><th>Shape</th><td>{#if view.c.shape}{shapeOf(view.c.shape)?.label} · shown at {sc[0]} × {sc[1]} UI pixels{:else}Free shape · each visual draws it at its own size{/if}</td></tr>
        <tr><th>Place</th><td>{Math.round(view.c.w)} × {Math.round(view.c.h)} at {Math.round(view.c.x)}, {Math.round(view.c.y)} of the original ({view.o.w} × {view.o.h})</td></tr>
        {#if s}
          {#if view.c.shape}<tr><th>Sharpness</th><td><span class="dg {detailGrade(s.detail)}">detail {s.detail.toFixed(2)}</span> <span class="muted">{detailTip(s.detail)}</span></td></tr>
          {:else}
            {@const us = usesOf(view, [s.rect.w, s.rect.h])}
            <tr><th>Used in</th><td>{#if !us.length}<span class="muted">no visual yet</span>{/if}{#each us as u, i (i)}<div>{u.where} <span class="muted">{Math.round(u.drawn[0])} × {Math.round(u.drawn[1])}{u.natural ? ', its own size' : ''}{u.hidden ? ', hidden in Default' : ''}</span> <span class="dg {detailGrade(u.detail)}" title={detailTip(u.detail)}>detail {u.detail.toFixed(2)}</span></div>{/each}</td></tr>
          {/if}
          <tr><th>{mayBuild(view.o) ? 'Built into' : 'Part of'}</th><td class="mono">{s.path}{mayBuild(view.o) ? '' : ' (used where it is, never copied)'}</td></tr>
        {/if}
        {#if view.c.slack || view.c.parallax}<tr><th>Room</th><td>slack {view.c.slack ?? 0} · parallax {view.c.parallax ?? 0}</td></tr>{/if}
        {#if isThirdParty(view.o)}<tr><th>Whose</th><td>{view.o.credit.source || view.o.credit.sourceMod || 'someone else'}'s{view.o.credit.author ? ` (by ${view.o.credit.author})` : ''}</td></tr>{/if}
        {#if view.c.notes}<tr><th>Notes</th><td>{view.c.notes}</td></tr>{/if}
      </tbody>
    </table>
    {#snippet actions()}
      <span class="muted small hint">← → for the others</span>
      <button onclick={() => step(-1)}>←</button><button onclick={() => step(1)}>→</button>
      <button class="primary" onclick={() => { const v = view; viewing = null; if (v) onOpen(v.o.id, v.c.id) }}>Open in its original</button>
      <button onclick={() => (viewing = null)}>Close</button>
    {/snippet}
  </Modal>
{/if}

<style>
  .head { display: flex; align-items: center; gap: 10px; padding: 8px 12px; border-bottom: 1px solid var(--border); background: var(--panel); }
  .head h2 { margin: 0; font-size: 15px; }
  .spacer { flex: 1; }
  .seg { display: inline-flex; gap: 2px; }
  .mini { padding: 1px 8px; font-size: 11px; }
  .mini.on { background: #1f2a38; border-color: var(--accent); }
  .selbar { display: flex; gap: 8px; align-items: center; padding: 6px 12px; border-bottom: 1px solid var(--border); background: #121a24; font-size: 12px; }
  .grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(max(160px, var(--tile, 160px)), 1fr)); gap: 8px; padding: 12px; overflow: auto; }
  .tile { display: flex; flex-direction: column; align-items: center; gap: 3px; padding: 6px; border: 1px solid var(--border); border-radius: 6px; background: #161a20; min-width: 0; color: inherit; cursor: pointer; }
  .tile.sel { border-color: var(--accent); background: #1f2a38; box-shadow: 0 0 0 1px var(--accent); }
  .name { display: inline-flex; align-items: center; gap: 5px; font-size: 12px; max-width: 100%; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .dot { width: 9px; height: 9px; border-radius: 2px; background: var(--c); flex: none; }
  .small { font-size: 11px; }
  .dg.good { color: var(--good); }
  .dg.mid { color: var(--warn); }
  .dg.low { color: var(--bad); }
  .center { display: grid; place-items: center; height: 100%; padding: 20px; }
  .big { display: grid; place-items: center; margin-bottom: 10px; }
  .facts { border-collapse: collapse; font-size: 12px; width: 100%; }
  .facts th { text-align: left; font-weight: normal; color: var(--muted); padding: 2px 12px 2px 0; width: 90px; vertical-align: top; }
  .facts td { padding: 2px 0; }
  .hint { margin-right: auto; align-self: center; }
</style>
