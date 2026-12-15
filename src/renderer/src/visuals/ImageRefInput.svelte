<script lang="ts">
  /**
   * #97: one image reference of a visual (docs/FORMAT.md "Image references"): a picture (a settings.json
   * illustration or a file of the mod: chosen by its picture, or imported on the Visuals page), a
   * person's portrait (`person:<id>`, `person:player`), an item's icon (`item:<id>`) or a ship's
   * sprite (`ship:<variant or hull>`).
   */
  import IdInput from '../ui/IdInput.svelte'
  import { chooseImages } from '../state/imagepicker.svelte'
  import { app } from '../state/app.svelte'
  import { project } from '../state/project.svelte'
  import { fullName } from '../../../shared/personname'
  import { parseImageRef } from '../../../shared/visuals'
  import { sharedImageSets, sharedVisuals } from '../state/shared.svelte'

  interface Props {
    value: string
    onChange: (v: string) => void
    /** Import a file for this reference (the page's Add image dialog); missing = no Import button. */
    onImport?: () => void
    /** Offer the mod's visuals too (SF_Layer swaps, cards). */
    visuals?: boolean
    placeholder?: string
  }
  let { value, onChange, onImport, visuals = false, placeholder = 'illustrations:key or graphics/…' }: Props = $props()

  const ids = $derived(new Set([...(project.m?.visuals ?? []).map((v) => v.id), ...sharedVisuals().map((x) => x.def.id)]))
  const ref = $derived(parseImageRef(value, visuals ? ids : undefined))
  const kind = $derived(ref.kind === 'person' || ref.kind === 'item' || ref.kind === 'ship' || ref.kind === 'visual' || ref.kind === 'crop' ? ref.kind : 'image')
  /** Images › Original: the mod's crops, "original/crop". */
  const cropOpts = $derived((project.m?.originals ?? []).flatMap((o) => o.crops.map((c) => ({ id: `${o.id}/${c.id}`, name: `${o.name || o.id}: ${c.id}` }))))
  const cropOf = $derived(ref.kind === 'crop' ? `${ref.original}/${ref.crop}` : '')
  const cropMissing = $derived(ref.kind === 'crop' && !cropOpts.some((o) => o.id === cropOf))
  const m = $derived(project.m)
  const people = $derived([{ id: 'player', name: 'the player (their portrait)' }, ...(m?.people.map((p) => ({ id: p.id, name: fullName(p.name) })) ?? []), ...(app.index?.people ?? [])])
  const items = $derived([...(m?.items.map((i) => ({ id: i.id, name: i.name })) ?? []), ...(app.index?.items ?? [])])
  const ships = $derived(app.index?.variants ?? [])
  const visualOpts = $derived([...(m?.visuals ?? []).map((v) => ({ id: v.id, name: v.name || v.id })), ...sharedVisuals().map((x) => ({ id: x.def.id, name: `${x.def.name || x.def.id} · from ${x.fromName}` }))])
  // image sets (the mod's and other mods'): set:<id>/<key> suggestions
  const setOpts = $derived([...(m?.imageSets ?? []).map((s) => ({ id: s.id, from: '' })), ...sharedImageSets().map((s) => ({ id: s.id, from: s.fromName }))])
  const listId = `sets-${Math.random().toString(36).slice(2, 8)}`
  const idOf = $derived(ref.kind === 'person' || ref.kind === 'item' || ref.kind === 'ship' || ref.kind === 'visual' ? ref.id : '')

  function setKind(k: string) {
    if (k === kind) return
    if (k === 'image') onChange('')
    else if (k === 'visual') onChange(visualOpts[0]?.id ?? '')
    else if (k === 'crop') onChange(cropOpts[0] ? `crop:${cropOpts[0].id}` : 'crop:')
    else onChange(`${k}:`)
  }
  async function pickIll() { const [k] = await chooseImages('illustration', { current: ref.kind === 'illustration' ? ref.key : undefined }); if (k) onChange(`illustrations:${k}`) }
  async function pickFile() { const [p] = await chooseImages('visualImage', { current: ref.kind === 'file' ? ref.path : undefined }); if (p) onChange(p) }
</script>

<span class="ri">
  <select class="k" value={kind} onchange={(e) => setKind(e.currentTarget.value)} title="What kind of picture">
    <option value="image">picture</option><option value="crop">crop</option><option value="person">portrait</option><option value="item">item icon</option><option value="ship">ship</option>
    {#if visuals}<option value="visual">a visual</option>{/if}
  </select>
  {#if kind === 'image'}
    <input type="text" class="mono" {value} {placeholder} list={setOpts.length ? listId : undefined} onchange={(e) => onChange(e.currentTarget.value.trim())} />
    {#if setOpts.length}<datalist id={listId}>{#each setOpts as s (s.id)}<option value={`set:${s.id}/`}>{s.from ? `image set from ${s.from}` : 'image set'}</option>{/each}</datalist>{/if}
    <button class="mini" onclick={pickIll} title="A settings.json illustration: vanilla's, an installed mod's or this mod's (by its picture)">Illustration…</button>
    <button class="mini" onclick={pickFile} title="An image of this mod in graphics/visuals (loaded by its path), or one of the game's">Image…</button>
    {#if onImport}<button class="mini" onclick={onImport} title="Import a picture, a layer (transparent edges checked) or a GIF (made a sprite sheet)">Import…</button>{/if}
  {:else if kind === 'crop'}
    {#if cropOpts.length}
      <select class="mono" value={cropOf} onchange={(e) => onChange(`crop:${e.currentTarget.value}`)} title="A crop of one of the mod's originals (Images › Original): Export writes it as a part of the file it is built into">
        {#if cropMissing}<option value={cropOf}>{cropOf || '(pick a crop)'} (not found)</option>{/if}
        {#each cropOpts as o (o.id)}<option value={o.id}>{o.name}</option>{/each}
      </select>
      {#if ref.kind === 'crop' && ref.original}<button class="mini" onclick={() => { app.go('images'); app.selected.images = ref.kind === 'crop' ? `original:${ref.original}#${ref.crop}` : null }} title="Open its original's crops editor">Edit…</button>{/if}
    {:else}<span class="muted small">No crops yet: make them on Images › Original.</span>{/if}
  {:else if kind === 'person'}
    <IdInput value={idOf} options={people} width="220px" placeholder="person id" onCommit={(v) => onChange(`person:${v}`)} />
  {:else if kind === 'item'}
    <IdInput value={idOf} options={items} width="220px" placeholder="commodity or special item" onCommit={(v) => onChange(`item:${v}`)} />
  {:else if kind === 'ship'}
    <IdInput value={idOf} options={ships} width="220px" placeholder="variant or hull id" onCommit={(v) => onChange(`ship:${v}`)} />
  {:else}
    <IdInput value={idOf} options={visualOpts} strict width="220px" placeholder="visual id" onCommit={(v) => onChange(v)} />
  {/if}
</span>

<style>
  .ri { display: inline-flex; gap: 4px; align-items: center; flex-wrap: wrap; min-width: 0; }
  .ri input[type='text'] { flex: 1; min-width: 160px; }
  .k { font-size: 11px; padding: 1px 4px; }
  .mini { padding: 0 6px; font-size: 11px; }
</style>
