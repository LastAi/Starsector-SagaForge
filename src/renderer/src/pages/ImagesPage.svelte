<script lang="ts">
  /**
   * The mod's images (R5; docs/DESIGN-PHASE1.md §3): by kind, as thumbnails with their size, a badge
   * when the size isn't vanilla's for that kind, and Import… (files or a folder; crop, resize, PNG,
   * the mod's prefix). Images waiting for Save are shown too.
   */
  import { IMAGE_KINDS, imageKind, isOriginal, kindSize, importName, kindPath, illustrationKey, type ImageKindId } from '../../../shared/imagekinds'
  import { imageUses, renameImageUses } from '../../../shared/imageuses'
  import { app } from '../state/app.svelte'
  import { project } from '../state/project.svelte'
  import { images } from '../state/app.svelte'
  import ImageView from '../ui/ImageView.svelte'
  import ImportImages from '../ui/ImportImages.svelte'
  import ImageViewer from '../ui/ImageViewer.svelte'
  import { loadImage } from '../ui/imageops'
  import { addGroup, addToGroup, deleteGroup, groupsOf, groupsWith, inFilter, removeFromGroup, renameGroup, UNGROUPED } from '../../../shared/imagegroups'
  import OriginalEditor from '../images/OriginalEditor.svelte'
  import { addGameImageRecord, addOriginalRecord } from '../images/records'
  import { chooseImages } from '../state/imagepicker.svelte'
  import { isThirdParty, mayBuild } from '../../../shared/originals'
  import { builtMb, effectiveFiles, planOriginals } from '../../../shared/optimize'
  import { sizedOriginals } from '../../../shared/cropuses'
  import PackEstimate from '../images/PackEstimate.svelte'
  import CropsView from '../images/CropsView.svelte'
  import { fmtMb } from '../../../shared/visualsizes'

  /** Kinds › Crops: every original's crops, read only (CropsView). Screenshot mode: "images:crops". */
  let showCrops = $state(app.smoke && app.smokeArg === 'crops')
  let kindId = $state<ImageKindId>(app.smoke && app.smokeArg === 'crops' ? 'original' : ((app.smoke ? (app.smokeArg as ImageKindId) : null) ?? 'portrait'))
  const kind = $derived(imageKind(kindId))
  const own = $derived(project.loaded?.sourceId ?? '')
  let files = $state<{ path: string; pending: boolean; size?: { w: number; h: number } }[]>([])
  let loading = $state(false)
  /** #67 U38: the mod's images already written (deleting one of these waits for Save). */
  let onDisk = $state<Set<string>>(new Set())
  // screenshot mode: "images:::import=<path>;<path>" opens the import dialog with these files (| stands for :)
  const smokeFiles = app.smokeModal?.startsWith('import=') ? app.smokeModal.slice(7).split(';').map((p) => p.split('|').join(':')) : []
  let importing = $state(app.smokeModal === 'import' || smokeFiles.length > 0)
  /** #67 U55: Import… opened from the viewer: Replace… (the file's name) or Make a game image… (an original). */
  let importFor = $state<{ kind: ImageKindId; replaceName?: string; originals?: { abs: string; name: string }[] } | null>(null)

  /**
   * #67 U55 (user, 2026-11-25): the viewer (double-click a picture, or Space for the last one clicked)
   * and the thumbnails' size (S / M / L, remembered per kind). Screenshot mode: "view=<n>" opens the
   * viewer on the n-th image, "size=s|m|l" sets the size.
   */
  const smokeView = app.smokeModal?.match(/view=(\d+)/)?.[1]
  let viewing = $state<string | null>(null)
  let lastClicked = $state<string | null>(null)
  type TileSize = 's' | 'm' | 'l'
  const SCALE: Record<TileSize, number> = { s: 0.75, m: 1, l: 2 }
  const smokeSize = app.smokeModal?.match(/size=([sml])/)?.[1] as TileSize | undefined
  const sizeKey = (k: string) => `sf.imgtile.${k}`
  const readSize = (k: string): TileSize => smokeSize ?? ((localStorage.getItem(sizeKey(k)) as TileSize) in SCALE ? (localStorage.getItem(sizeKey(k)) as TileSize) : 'm')
  let tileSize = $state<TileSize>('m')
  function setSize(v: TileSize) { tileSize = v; try { localStorage.setItem(sizeKey(kindId), v) } catch { /* ignore */ } }
  $effect(() => { tileSize = readSize(kindId) })
  const tileW = $derived(Math.round((isOriginal(kind) ? 140 : kind.w >= kind.h ? 140 : Math.round(110 * kind.w / kind.h)) * SCALE[tileSize]))
  const tileH = $derived(Math.round((isOriginal(kind) ? 110 : kind.w >= kind.h ? Math.round(140 * kind.h / kind.w) : 110) * SCALE[tileSize]))
  function pageKey(e: KeyboardEvent) {
    if (showCrops || viewing || importing || importFor || e.key !== ' ') return
    const t = e.target as HTMLElement | null
    if (t && /^(INPUT|SELECT|TEXTAREA)$/.test(t.tagName)) return
    const p = lastClicked && shownFiles.some((f) => f.path === lastClicked) ? lastClicked : shownFiles[0]?.path
    if (p) { e.preventDefault(); viewing = p }
  }
  function makeGame(path: string) {
    const dir = (project.loaded?.modDir ?? '').replace(/\\/g, '/')
    const pending = project.pendingCopies.find((c) => c.to === path && !c.remove)
    viewing = null
    importFor = { kind: 'illustration', originals: [{ abs: pending?.from ?? `${dir}/${path}`, name: path.replace(/^.*\//, '').replace(/\.[^.]+$/, '') }] }
  }
  /** #67 U56 (user, 2026-11-25): rename an image; every use, its groups and an illustration's key follow. */
  let reopen: string | null = null
  async function renameImage(path: string) {
    if (!project.m) return
    const short = path.replace(/^.*\//, '')
    const oldName = short.replace(/\.[^.]+$/, '')
    const typed = (await app.ask(`Rename ${short}`, oldName, 'Rename'))?.trim()
    if (!typed) return
    const name = importName(kind, typed, project.prefix)
    const to = kindPath(kind, name, path)
    if (to === path) return
    const taken = files.some((x) => x.path === to) || !!(await window.api.filesExist([to]))[to]
    if (taken) { app.flash(`${to.replace(/^.*\//, '')} is already in the mod: pick another name.`); return }
    const wasViewing = viewing === path
    project.renameImage(path, to, onDisk)
    let n = 0
    project.change((m) => { n = renameImageUses(m, path, to, kindId === 'illustration' ? illustrationKey(to) : undefined); for (const o of m.originals ?? []) if (o.file === path) o.file = to })
    selected = selected.map((x) => (x === path ? to : x))
    if (lastClicked === path) lastClicked = to
    if (wasViewing) { viewing = null; reopen = to }
    app.flash(`Renamed to ${to.replace(/^.*\//, '')} (on Save)${n ? `; ${n} use${n === 1 ? '' : 's'} follow${n === 1 ? 's' : ''} it` : ''}.`)
  }
  function replace(path: string) {
    viewing = null
    importFor = { kind: kindId, replaceName: path.replace(/^.*\//, '').replace(/\.[^.]+$/, '') }
  }

  /**
   * Images plan (docs/IMAGES-PLAN.md): an original opens its crops editor (double-click, or Crops…);
   * Problems open one with "original:<id>". A game image can be used where it is (never copied).
   */
  let editing = $state<string | null>(null)
  /** The crop to select when the editor opens (from Kinds › Crops). */
  let editCrop = $state<string | undefined>(undefined)
  $effect(() => {
    const s = app.selected.images
    // "original:<id>" or "original:<id>#<crop>" (that crop selected)
    if (s?.startsWith('original:')) { const [id, crop] = s.slice(9).split('#'); showCrops = false; kindId = 'original'; editCrop = crop || undefined; editing = id; app.selected.images = null }
  })
  function openCrop(original: string, crop: string) { showCrops = false; kindId = 'original'; editCrop = crop; editing = original }
  $effect(() => { if (kindId !== 'original') editing = null })
  const records = $derived(project.m?.originals ?? [])
  const recordOf = (path: string) => records.find((o) => o.file === path)
  const refOriginals = $derived(records.filter((o) => o.ref))
  /** A game image used where it is, in the selection: "ref:<its id>" (it has no file of the mod). */
  const isRefKey = (k: string) => k.startsWith('ref:')
  async function openOriginal(path: string) {
    editCrop = undefined
    if (isRefKey(path)) { editing = path.slice(4); return }
    const pending = project.pendingCopies.find((c) => c.to === path && !c.remove)
    const id = recordOf(path)?.id ?? (await addOriginalRecord(path, pending?.from ?? null, { own: true }))
    if (id) editing = id
    else app.flash(`${path.replace(/^.*\//, '')} can't be read.`)
  }
  async function useGameImage() {
    const [key] = await chooseImages('illustration', { title: 'An image to use where it is (vanilla\'s or another mod\'s: nothing is copied)' })
    if (!key) return
    const mine = project.m?.project.illustrations?.[key]
    const ill = app.index?.illustrations?.find((i) => i.category === 'illustrations' && i.key === key)
    if (mine) { app.flash(`${key} is this mod's own illustration: import its file as an original to crop it.`); return }
    if (!ill) return
    const id = await addGameImageRecord(ill.path, ill.definedBy)
    if (id) editing = id
    else app.flash(`${key} can't be read.`)
  }
  const cropNote = (n: number) => `${n} crop${n === 1 ? '' : 's'}`

  /** Flags and crests share graphics/factions: a file is a crest when its name says so. */
  const belongs = (p: string) => (kindId === 'crest' ? /crest/i.test(p) : kindId === 'flag' ? !/crest/i.test(p) : true)

  async function load() {
    if (!project.loaded) { files = []; return }
    loading = true
    const found = (await window.api.listImages(kind.folder)).filter((f) => f.sourceId === own).map((f) => f.path)
    const pending = project.pendingCopies.filter((c) => !c.remove && c.to.startsWith(`${kind.folder}/`)).map((c) => c.to)
    // #67 U38: deleted images (waiting for Save) are gone from the page
    const gone = new Set(project.pendingCopies.filter((c) => c.remove).map((c) => c.to))
    onDisk = new Set(found)
    files = [...new Set([...pending, ...found])].filter((p) => belongs(p) && !gone.has(p)).sort().map((p) => ({ path: p, pending: pending.includes(p) }))
    loading = false
    if (smokeView != null && files[+smokeView] && viewing == null) viewing = files[+smokeView].path
    if (reopen && files.some((x) => x.path === reopen)) { viewing = reopen; reopen = null }
    // sizes, read from the images themselves
    for (const f of files) {
      const c = project.pendingCopies.find((x) => x.to === f.path && !x.remove)
      const url = c?.bytes ? URL.createObjectURL(new Blob([c.bytes as BlobPart], { type: 'image/png' })) : c?.from ? await images.picked(c.from) : await images.url(f.path, own)
      if (!url) continue
      try { const img = await loadImage(url); f.size = { w: img.naturalWidth, h: img.naturalHeight }; files = [...files] } catch { /* unreadable: no size */ }
    }
  }
  $effect(() => { void kindId; void project.pendingCopies.length; void project.loaded; load() })
  const original = $derived(isOriginal(kind))
  const offSize = (f: { size?: { w: number; h: number } }) => !original && !!f.size && (f.size.w !== kind.w || f.size.h !== kind.h)
  const counts = $derived(files.filter(offSize).length)

  // #67 U21: the user's own groups for this kind (project.json), a filter, and a selection to sort into them
  const groups = $derived(project.m ? groupsOf(project.m.project, kindId) : [])
  let group = $state('')
  /** The "+ a new group…" entry of "Add to group…" (no group name can be it). */
  const NEW_GROUP = '\u0001new'
  let selected = $state<string[]>([])
  $effect(() => { void kindId; group = ''; selected = [] })
  $effect(() => { if (group && group !== UNGROUPED && !groups.some((g) => g.name === group)) group = '' })
  const shownFiles = $derived(project.m ? files.filter((f) => inFilter(project.m!.project, kindId, group, f.path)) : files)
  const count = (name: string) => (project.m ? files.filter((f) => inFilter(project.m!.project, kindId, name, f.path)).length : 0)
  const toggle = (p: string) => (selected = selected.includes(p) ? selected.filter((x) => x !== p) : [...selected, p])
  const editProject = (fn: (p: NonNullable<typeof project.m>['project']) => void) => project.change((mm) => fn(mm.project))
  async function newGroup(withSelected: boolean) {
    const name = (await app.ask(`A new group for ${kind.label.toLowerCase()} images`, '', 'Add group'))?.trim()
    if (!name) return
    editProject((p) => { if (withSelected) addToGroup(p, kindId, name, selected.filter((k) => !isRefKey(k))); else addGroup(p, kindId, name) })
    if (withSelected) selected = []
  }
  async function rename(from: string) {
    const to = (await app.ask('Rename the group', from, 'Rename'))?.trim()
    if (to && to !== from) { editProject((p) => { renameGroup(p, kindId, from, to) }); if (group === from) group = to }
  }
  /**
   * Optimized packing (the user, 2026-11-30): the per-image files are always kept; an optimized plan packs
   * several originals' files together. The switch says which one Export builds; Pack estimate… makes one.
   */
  let estimating = $state<string[] | null>(null)
  const plan = $derived(project.m?.optimized)
  // as Export builds them: free crops sized for their uses
  const sized = $derived(project.m ? sizedOriginals(project.m) : [])
  const perImageMb = $derived(builtMb(sized, plan ? { ...plan, active: false } : undefined))
  const optimizedMb = $derived(plan?.files.length ? builtMb(sized, { ...plan, active: true }) : null)
  const staleCount = $derived(plan?.active ? effectiveFiles(sized, plan, project.loaded?.originalFiles ?? {}).stale.length : 0)
  const setActive = (on: boolean) => project.change((m) => { if (m.optimized) { if (on) m.optimized.active = true; else delete m.optimized.active } })
  /** The selected originals of the mod (by record id), for Pack estimate…. */
  const selectedIds = $derived(selected.map((k) => (isRefKey(k) ? k.slice(4) : recordOf(k)?.id)).filter((x): x is string => !!x))
  async function packEstimate() {
    // originals selected without a record yet get one first
    const ids: string[] = []
    for (const k of selected) {
      if (isRefKey(k)) { ids.push(k.slice(4)); continue }
      const pending = project.pendingCopies.find((c) => c.to === k && !c.remove)
      const id = recordOf(k)?.id ?? (await addOriginalRecord(k, pending?.from ?? null, { own: true }))
      if (id) ids.push(id)
    }
    estimating = ids
  }
  /** #67 U38 (user, 2026-11-22): delete the selected images on Save; ask first when something still uses one. */
  function del(only?: string) {
    if (only) selected = [only]
    if (!project.m || !selected.length) return
    // images plan: game images used where they are ("ref:<id>") only lose their record: nothing was copied, nothing is deleted
    const refs = selected.filter(isRefKey).map((k) => k.slice(4))
    if (refs.length) {
      const withCrops = refs.map((id) => records.find((o) => o.id === id)).filter((o) => o?.crops.length)
      const what = refs.length === 1 ? refs[0] : `these ${refs.length} game images`
      if (!confirm(`Remove ${what} from the originals?${withCrops.length ? ` ${withCrops.map((o) => `${o!.id} has ${cropNote(o!.crops.length)}`).join('; ')}: they go too.` : ''} The game's own file stays as it is (it was never copied).`)) { if (only) selected = []; return }
      project.change((m) => { if (m.originals) m.originals = m.originals.filter((o) => !refs.includes(o.id)) })
      app.flash(`${refs.length} game image${refs.length === 1 ? '' : 's'} removed from the originals.`)
      selected = selected.filter((k) => !isRefKey(k))
      if (!selected.length) return
    }
    const uses = selected.flatMap((p) => [...imageUses(project.m!, p), ...(recordOf(p)?.crops.length ? [`its ${cropNote(recordOf(p)!.crops.length)} (and the files built from them)`] : [])].map((u) => `  ${p.replace(/^.*\//, '')}: ${u}`))
    const what = selected.length === 1 ? selected[0].replace(/^.*\//, '') : `these ${selected.length} images`
    const msg = uses.length
      ? `${what} ${selected.length === 1 ? 'is' : 'are'} still used:\n${uses.join('\n')}\n\nDelete anyway? Those places will point at a missing image (Problems lists them). The files are deleted on Save and kept in sagaforge/backups.`
      : `Delete ${what}? The file${selected.length === 1 ? ' is' : 's are'} deleted on Save and kept in sagaforge/backups.`
    if (!confirm(msg)) { if (only) selected = []; return }
    viewing = null
    const gone = new Set(selected)
    project.deleteImages(selected, onDisk)
    // its groups and an illustration's key go with it
    editProject((p) => {
      for (const list of Object.values(p.imageGroups ?? {})) for (const g of list) g.images = g.images.filter((x) => !gone.has(x))
      for (const [k, v] of Object.entries(p.illustrations ?? {})) if (gone.has(v)) delete p.illustrations![k]
    })
    // images plan: an original's record (and its crops) goes with its file; its built files go on the next Export
    project.change((m) => { if (m.originals) m.originals = m.originals.filter((o) => !o.file || !gone.has(o.file)) })
    app.flash(`${selected.length} image${selected.length === 1 ? '' : 's'} deleted (on Save).`)
    selected = []
  }
  function remove(name: string) {
    if (!confirm(`Delete the group "${name}"? Its images stay in the mod.`)) return
    editProject((p) => deleteGroup(p, kindId, name))
  }
</script>

<div class="page">
  <aside class="left">
    <div class="sect">Kinds</div>
    <ul class="list">
      {#each IMAGE_KINDS as k (k.id)}<li class:on={!showCrops && k.id === kindId}><button class="li" onclick={() => { showCrops = false; kindId = k.id }}><span>{k.label}</span><span class="sub">{kindSize(k)}</span></button></li>{/each}
      <li class:on={showCrops}><button class="li" onclick={() => { showCrops = true; editing = null }} title="Every original's crops in one list (read only)"><span>Crops (of originals)</span><span class="sub">{records.reduce((a, o) => a + o.crops.length, 0)} · read only</span></button></li>
    </ul>
    {#if project.m && !showCrops}
      <!-- #67 U21: the user's groups for this kind -->
      <div class="sect row2">Groups <button class="mini" onclick={() => newGroup(false)} title="A group to sort this kind's images into (only for you: never exported)">+ Group</button></div>
      <ul class="list">
        <li class:on={group === ''}><button class="li" onclick={() => (group = '')}><span>All</span><span class="sub">{files.length}</span></button></li>
        {#each groups as g (g.name)}
          <li class:on={group === g.name} class="grp"><button class="li" onclick={() => (group = g.name)}><span>{g.name}</span><span class="sub">{count(g.name)}</span></button>
            <span class="gtools"><button class="x" title="Rename" onclick={() => rename(g.name)}>✎</button><button class="x" title="Delete the group (not its images)" onclick={() => remove(g.name)}>✕</button></span></li>
        {/each}
        {#if groups.length}<li class:on={group === UNGROUPED}><button class="li" onclick={() => (group = UNGROUPED)}><span class="muted">In no group</span><span class="sub">{count(UNGROUPED)}</span></button></li>{/if}
      </ul>
    {/if}
    <p class="muted small pad">Images live in the mod's <span class="mono">graphics/</span> folders. Import… crops and resizes them to the size vanilla uses for each kind, converts them to PNG and adds the mod's prefix to the name. They are written on Save. Groups are only for you: click images to select them, then add them to a group (or Delete them); the image pickers can show one group. Originals (not in the game) keep your source images as they are, for Import… › From Originals.</p>
  </aside>
  <section class="main">
    {#if showCrops}
      {#if project.m}<CropsView onOpen={openCrop} />{:else}<div class="center muted">Pick an active mod first.</div>{/if}
    {:else}
    <div class="head">
      <h2>{kind.label}</h2><span class="muted small">{kind.help} {original ? 'Kept as they are' : `${kind.w}×${kind.h} PNG`} in <span class="mono">{kind.folder}/</span></span>
      <span class="spacer"></span>
      {#if project.m && files.length}<span class="seg" role="group" aria-label="Thumbnail size" title="Thumbnail size (remembered for each kind). Double-click a picture, or press Space, to see it large.">{#each ['s', 'm', 'l'] as const as z (z)}<button class="mini" class:on={tileSize === z} onclick={() => setSize(z)}>{z.toUpperCase()}</button>{/each}</span>{/if}
      {#if original && project.m}
        {#if records.length}
          <span class="build nowrap" title="Which files Export builds from originals. Per image: each original's own files (always kept). Optimized: the saved plan that packs several originals' files together (Pack estimate… makes it). Once shown in game, a file stays in video memory for the session.">
            <span class="muted small">Build</span>
            <span class="seg"><button class="mini" class:on={!plan?.active} onclick={() => setActive(false)}>per image {fmtMb(perImageMb)}</button><button class="mini" class:on={!!plan?.active} disabled={optimizedMb == null} onclick={() => setActive(true)} title={optimizedMb == null ? 'No optimized plan yet: select originals, then Pack estimate…' : ''}>optimized{optimizedMb != null ? ` ${fmtMb(optimizedMb)}` : ''}</button></span>
            {#if plan?.files.length}<button class="mini" class:warnb={staleCount > 0} onclick={() => (estimating = planOriginals(plan))} title="Pack the plan's originals again, as they are now">{staleCount ? `Re-optimize (${staleCount} fell back)` : 'Re-optimize…'}</button>{/if}
          </span>
        {/if}
        <button class="nowrap" onclick={useGameImage} title="Crop a vanilla or another mod's illustration without copying it: each crop is a part of the game's own file">+ Use a game image…</button>
      {/if}
      <button class="primary" disabled={!project.m} onclick={() => (importing = true)}>Import…</button>
    </div>
    {#if original && editing && project.m}
      {#key `${editing}/${editCrop ?? ''}`}<OriginalEditor id={editing} crop={editCrop} onBack={() => { editing = null; editCrop = undefined }} />{/key}
    {:else if !project.m}
      <div class="center muted">Pick an active mod first.</div>
    {:else if loading && !files.length}
      <div class="center muted">Reading…</div>
    {:else if !files.length && !(original && refOriginals.length)}
      <div class="center muted">No {kind.label.toLowerCase()} images in this mod yet. Import… brings your own in.{#if original} Or + Use a game image… crops vanilla's or another mod's without copying it.{/if}</div>
    {:else}
      {#if counts}<p class="warn small pad">{counts} image{counts === 1 ? '' : 's'} not at {kind.w}×{kind.h}: the game shows {counts === 1 ? 'it' : 'them'} scaled. Re-import to fix (tick "replace").</p>{/if}
      {#if selected.length}
        <div class="selbar">
          <span>{selected.length} selected</span>
          <select value="" onchange={(e) => { const v = e.currentTarget.value; e.currentTarget.value = ''; if (v === NEW_GROUP) newGroup(true); else if (v) { editProject((p) => addToGroup(p, kindId, v, selected.filter((k) => !isRefKey(k)))); selected = [] } }}>
            <option value="">Add to group…</option>{#each groups as g (g.name)}<option value={g.name}>{g.name}</option>{/each}<option value={NEW_GROUP}>+ a new group…</option>
          </select>
          {#if group && group !== UNGROUPED}<button class="mini" onclick={() => { editProject((p) => removeFromGroup(p, kindId, group, selected.filter((k) => !isRefKey(k)))); selected = [] }}>Remove from "{group}"</button>{/if}
          {#if selected.length === 1 && !isRefKey(selected[0])}<button class="mini" onclick={() => renameImage(selected[0])} title="A new file name; every use follows it">Rename…</button>{/if}
          {#if selected.length === 1 && original}<button class="mini" onclick={() => openOriginal(selected[0])} title="Its crops and the files Export builds from it">Crops…</button>{/if}
          {#if original}<button class="mini" disabled={!selectedIds.length && !selected.some((k) => !isRefKey(k))} onclick={packEstimate} title="Pack the selected originals' files together where that takes less video memory (the mod's own images only)">Pack estimate…</button>{/if}
          <button class="mini" onclick={() => (selected = [...shownFiles.map((f) => f.path), ...(original ? refOriginals.map((o) => `ref:${o.id}`) : [])])}>Select all shown</button>
          <button class="mini" onclick={() => (selected = [])}>Clear</button>
          <button class="mini danger" onclick={() => del()} title="Delete the selected images from the mod on Save (kept in sagaforge/backups)">Delete…</button>
        </div>
      {/if}
      <div class="grid" style="--tile: {tileW + 20}px">
        {#each shownFiles as f (f.path)}
          {@const gs = project.m ? groupsWith(project.m.project, kindId, f.path) : []}
          {@const rec = original ? recordOf(f.path) : undefined}
          <button class="tile" class:bad={offSize(f)} class:sel={selected.includes(f.path)} onclick={() => { toggle(f.path); lastClicked = f.path }} ondblclick={() => { if (original) openOriginal(f.path); else viewing = f.path }} title={gs.length ? `Groups: ${gs.join(', ')}. Click to select, double-click to see it large.` : 'In no group. Click to select, double-click to see it large.'}>
            <ImageView path={f.path} w={tileW} h={tileH} />
            <span class="mono name" title={f.path}>{f.path.replace(/^.*\//, '')}</span>
            <span class="small">{f.size ? `${f.size.w}×${f.size.h}` : ''}{f.pending ? ' · waiting for Save' : ''}</span>
            {#if gs.length}<span class="gchips">{#each gs as g (g)}<span class="gchip">{g}</span>{/each}</span>{/if}
            {#if original}<span class="small" class:warnt={rec && isThirdParty(rec) && !mayBuild(rec)}>{rec ? `${cropNote(rec.crops.length)}${isThirdParty(rec) ? (rec.credit.permission ? ' · with permission' : " · someone else's") : ''}` : 'double-click to crop'}</span>{/if}
          </button>
        {/each}
        {#if original}
          {#each refOriginals as o (o.id)}
            <button class="tile ref" class:sel={selected.includes(`ref:${o.id}`)} onclick={() => toggle(`ref:${o.id}`)} ondblclick={() => { editCrop = undefined; editing = o.id }} title="{o.ref!.path} ({o.credit.source}): used where it is, never copied. Click to select it, double-click to crop it.">
              <ImageView path={o.ref!.path} sourceId={o.ref!.source} w={tileW} h={tileH} />
              <span class="mono name">{o.id}</span>
              <span class="small">{o.w}×{o.h} · {cropNote(o.crops.length)}</span>
              <span class="small muted">{o.credit.source || o.ref!.source}'s, used where it is</span>
            </button>
          {/each}
        {/if}
      </div>
    {/if}
    {/if}
  </section>
</div>

{#if importing}
  <ImportImages kind={kindId} files={smokeFiles} onClose={() => (importing = false)} onDone={() => { importing = false; load() }} />
{/if}
{#if importFor}
  <ImportImages kind={importFor.replaceName ? importFor.kind : undefined} startKind={importFor.kind} replaceName={importFor.replaceName} originals={importFor.originals} onClose={() => (importFor = null)} onDone={() => { importFor = null; load() }} />
{/if}
{#if estimating}
  <PackEstimate ids={estimating} onClose={() => (estimating = null)} />
{/if}
{#if viewing}
  <ImageViewer files={shownFiles} start={viewing} {kind} {original} onClose={() => (viewing = null)} onReplace={replace} onRename={renameImage} onMakeGame={makeGame} onDelete={(p) => del(p)} />
{/if}
<svelte:window onkeydown={pageKey} />

<style>
  .page { display: grid; grid-template-columns: 260px minmax(0, 1fr); height: 100%; min-height: 0; }
  .left { background: var(--panel); border-right: 1px solid var(--border); overflow: auto; }
  .sect { padding: 8px 10px 4px; font-size: 11px; text-transform: uppercase; letter-spacing: .06em; color: var(--muted); }
  .list { list-style: none; margin: 0; padding: 0 4px; }
  .list li.on { background: #1f2a38; outline: 1px solid var(--accent-2); border-radius: 4px; }
  .li { display: flex; gap: 8px; width: 100%; border: none; background: none; padding: 4px 8px; text-align: left; }
  .li .sub { color: var(--muted); font-size: 11px; margin-left: auto; }
  .main { display: flex; flex-direction: column; min-height: 0; }
  .head { display: flex; align-items: center; gap: 10px; padding: 8px 12px; border-bottom: 1px solid var(--border); background: var(--panel); }
  .head h2 { margin: 0; font-size: 15px; }
  .spacer { flex: 1; }
  .grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(max(160px, var(--tile, 160px)), 1fr)); gap: 8px; padding: 12px; overflow: auto; }
  .tile { display: flex; flex-direction: column; align-items: center; gap: 3px; padding: 6px; border: 1px solid var(--border); border-radius: 6px; background: #161a20; min-width: 0; }
  .tile.bad { border-color: var(--warn); }
  button.tile { color: inherit; cursor: pointer; }
  .tile.sel { border-color: var(--accent); background: #1f2a38; box-shadow: 0 0 0 1px var(--accent); }
  .gchips { display: flex; flex-wrap: wrap; gap: 3px; justify-content: center; }
  .gchip { font-size: 10px; padding: 0 6px; border-radius: 8px; background: #2a3a4c; }
  .selbar { display: flex; gap: 8px; align-items: center; padding: 6px 12px; border-bottom: 1px solid var(--border); background: #121a24; font-size: 12px; }
  .row2 { display: flex; justify-content: space-between; align-items: center; }
  .grp { position: relative; }
  .gtools { position: absolute; right: 34px; top: 3px; display: none; }
  .grp:hover .gtools { display: inline-flex; }
  .x { border: none; background: none; padding: 0 3px; font-size: 11px; color: var(--muted); }
  .mini { padding: 1px 8px; font-size: 11px; }
  .seg { display: inline-flex; gap: 2px; }
  .mini.on { background: #1f2a38; border-color: var(--accent); }
  .danger { color: var(--bad); border-color: var(--bad); }
  .name { font-size: 11px; max-width: 100%; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .center { display: grid; place-items: center; flex: 1; padding: 20px; text-align: center; }
  .small { font-size: 11px; }
  .pad { padding: 6px 12px; }
  .warn { color: var(--warn); }
  .warnt { color: var(--warn); }
  .tile.ref { border-style: dashed; }
  .nowrap { white-space: nowrap; flex: none; }
  .build { display: inline-flex; gap: 6px; align-items: center; }
  .warnb { color: var(--warn); border-color: var(--warn); }
</style>
