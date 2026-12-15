<script lang="ts">
  /**
   * #97 milestone 4: an image set (SagaLib 1.5 "imageSets"): named images a layer shows by
   * `set:<id>/<key>`, the key usually from memory (`set:deck/{$global.card1}`: a deck of cards).
   * Entries may be crops, so a whole deck is one texture; "Add the crops of an original" fills a
   * set from a sheet cut on Images › Original.
   */
  import ImageRefInput from './ImageRefInput.svelte'
  import RefThumb from './RefThumb.svelte'
  import { project } from '../state/project.svelte'
  import type { ImageSetDef, VisualDef } from '../../../shared/visuals'

  interface Props {
    set: ImageSetDef
    edit: (fn: (s: ImageSetDef) => void) => void
    remove: () => void
    /** The visuals that show it. */
    users: VisualDef[]
    openVisual: (id: string) => void
  }
  let { set: s, edit, remove, users, openVisual }: Props = $props()

  let filter = $state('')
  let newKey = $state('')
  let fromOriginal = $state('')
  const entries = $derived(Object.entries(s.images).filter(([k, r]) => !filter.trim() || `${k} ${r}`.toLowerCase().includes(filter.trim().toLowerCase())))
  const originals = $derived((project.m?.originals ?? []).filter((o) => o.crops.length))
  const cleanKey = (k: string) => k.trim().replace(/[^A-Za-z0-9_.-]+/g, '_')

  function rename(old: string, to0: string) {
    const to = cleanKey(to0)
    if (!to || to === old) return
    edit((x) => {
      if (to in x.images) return
      // keep the order
      x.images = Object.fromEntries(Object.entries(x.images).map(([k, r]) => [k === old ? to : k, r]))
    })
  }
  function add() {
    const k = cleanKey(newKey)
    if (!k || k in s.images) return
    edit((x) => { x.images = { ...x.images, [k]: '' } })
    newKey = ''
  }
  function addCrops() {
    const o = originals.find((x) => x.id === fromOriginal)
    if (!o) return
    edit((x) => { const im = { ...x.images }; for (const c of o.crops) if (!(c.id in im)) im[c.id] = `crop:${o.id}/${c.id}`; x.images = im })
    fromOriginal = ''
  }
  /** Keys the visuals name literally (set:id/key without memory) that the set lacks. */
  const missing = $derived([...new Set(users.flatMap((v) => (v.layers ?? []).flatMap((l) => [l.image, ...(l.images ?? []), l.fillImage, l.emptyImage])
    .filter((r): r is string => !!r && r.startsWith(`set:${s.id}/`)).map((r) => r.slice(`set:${s.id}/`.length)).filter((k) => k && !k.includes('{$') && !(k in s.images))))])
</script>

<div class="head"><h2>{s.name || s.id}</h2><span class="mono muted">set:{s.id}/…</span><span class="spacer"></span><button class="mini danger" onclick={remove}>Delete</button></div>
<div class="body">
  <p class="f-help">Named images a layer shows by <span class="mono">set:{s.id}/&lt;key&gt;</span>, the key usually from memory: <span class="mono">set:{s.id}/{'{'}$global.card1{'}'}</span>. A key that comes out empty shows nothing (an undealt card). Crops of one original make the whole set one texture.</p>
  <div class="grid2">
    <span class="lab">Name</span><input type="text" value={s.name ?? ''} placeholder="editor only" onchange={(e) => { const v = e.currentTarget.value.trim(); edit((x) => { x.name = v || undefined }) }} />
    <span class="lab">Notes</span><input type="text" value={s.notes ?? ''} placeholder="for you; not exported" onchange={(e) => { const v = e.currentTarget.value.trim(); edit((x) => { x.notes = v || undefined }) }} />
  </div>

  <div class="sect2">Images <span class="muted">{Object.keys(s.images).length}</span>
    {#if Object.keys(s.images).length > 8}<input type="search" placeholder="filter" bind:value={filter} />{/if}</div>
  <div class="tbl">
    {#each entries as [k, r] (k)}
      <input class="mono key" type="text" value={k} title="The key: what memory holds to show this image" onchange={(e) => rename(k, e.currentTarget.value)} />
      <RefThumb value={r} max={24} />
      <ImageRefInput value={r} onChange={(v) => edit((x) => { x.images[k] = v })} />
      <button class="mini" onclick={() => edit((x) => { const im = { ...x.images }; delete im[k]; x.images = im })}>✕</button>
    {:else}<span class="muted small full">{filter ? 'None match.' : 'None yet.'}</span>{/each}
  </div>
  <div class="row add">
    <input class="mono" type="text" placeholder="new key, e.g. h_9" bind:value={newKey} onkeydown={(e) => { if (e.key === 'Enter') add() }} /><button class="mini" disabled={!cleanKey(newKey) || cleanKey(newKey) in s.images} onclick={add}>+ image</button>
    {#if originals.length}
      <select bind:value={fromOriginal}><option value="">Add the crops of an original…</option>{#each originals as o (o.id)}<option value={o.id}>{o.name || o.id} ({o.crops.length})</option>{/each}</select>
      <button class="mini" disabled={!fromOriginal} onclick={addCrops} title="Each crop of it becomes an image, keyed by the crop's name (keys it has already are kept)">Add</button>
    {/if}
  </div>
  {#if missing.length}<p class="warn small">Named by a visual but not in the set: {missing.join(', ')}.</p>{/if}

  <div class="sect2">Used by</div>
  {#if users.length}<ul class="users">{#each users as v (v.id)}<li><button class="linkish" onclick={() => openVisual(v.id)}>{v.name || v.id}</button></li>{/each}</ul>
  {:else}<p class="muted small">No visual shows it yet: in a layer's image, write set:{s.id}/{'{'}$global.your_key{'}'}.</p>{/if}
</div>

<style>
  .head { display: flex; align-items: center; gap: 8px; padding: 8px 12px; border-bottom: 1px solid var(--border); background: var(--panel); }
  .head h2 { margin: 0; font-size: 15px; }
  .spacer { flex: 1; }
  .body { flex: 1; min-height: 0; padding: 8px 16px 24px; overflow: auto; max-width: 900px; }
  .grid2 { display: grid; grid-template-columns: 80px minmax(0, 420px); gap: 4px 10px; align-items: center; }
  .lab { font-size: 12px; color: var(--muted); }
  .sect2 { font-size: 11px; text-transform: uppercase; letter-spacing: .06em; color: var(--muted); margin: 14px 0 4px; display: flex; gap: 8px; align-items: center; }
  .sect2 .muted, .sect2 input { text-transform: none; letter-spacing: 0; }
  .tbl { display: grid; grid-template-columns: 120px 32px minmax(0, 1fr) auto; gap: 3px 6px; align-items: center; }
  .tbl .full { grid-column: 1 / -1; }
  .row { display: flex; gap: 6px; align-items: center; flex-wrap: wrap; }
  .add { margin-top: 6px; }
  .mini { padding: 0 6px; font-size: 11px; }
  .small { font-size: 11px; }
  .warn { color: var(--warn); }
  .danger:hover { border-color: var(--bad); color: var(--bad); }
  .users { margin: 0; padding-left: 16px; font-size: 12px; }
  .linkish { border: none; background: none; color: var(--accent); padding: 0; text-align: left; }
</style>
