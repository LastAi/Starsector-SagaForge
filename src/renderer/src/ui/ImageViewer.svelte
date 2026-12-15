<script lang="ts">
  /**
   * #67 U55 (user, 2026-11-25): the Images page's viewer. One image large over the page (fit to the
   * window, or 100% to check a crop's sharpness), ← / → through the shown images, its size and file,
   * where the mod uses it, and what to do with it: Replace… (a new picture under the same name, so
   * every use shows it), Point uses at… (every use shows another image), Make a game image… (an
   * original), Rename… (#67 U56), Delete…, Show in folder.
   */
  import { untrack } from 'svelte'
  import { images, app, imageBytes } from '../state/app.svelte'
  import { project } from '../state/project.svelte'
  import { imageUses, repointImage } from '../../../shared/imageuses'
  import type { ImageKind } from '../../../shared/imagekinds'

  interface Props {
    files: { path: string; pending: boolean }[]
    start: string
    kind: ImageKind
    original: boolean
    onClose: () => void
    onReplace: (path: string) => void
    onRename: (path: string) => void
    onMakeGame: (path: string) => void
    onDelete: (path: string) => void
  }
  let { files, start, kind, original, onClose, onReplace, onRename, onMakeGame, onDelete }: Props = $props()

  let idx = $state(untrack(() => Math.max(0, files.findIndex((f) => f.path === start))))
  const cur = $derived(files[Math.min(idx, files.length - 1)])
  const name = $derived(cur?.path.replace(/^.*\//, '') ?? '')
  /** Fit to the window, or the image's own pixels. Remembered. */
  let fit = $state(localStorage.getItem('sf.viewfit') !== '100')
  $effect(() => { try { localStorage.setItem('sf.viewfit', fit ? 'fit' : '100') } catch { /* ignore */ } })
  /** The same backgrounds as Import's preview (and the same remembered choice). */
  const BACKGROUNDS = { black: '#000', grey: '#7d7d7d', checkers: 'repeating-conic-gradient(#a8a8a8 0% 25%, #e2e2e2 0% 50%) 0 0 / 14px 14px' } as const
  type Bg = keyof typeof BACKGROUNDS
  let bg = $state<Bg>((localStorage.getItem('sf.imgbg') as Bg) in BACKGROUNDS ? (localStorage.getItem('sf.imgbg') as Bg) : 'black')
  $effect(() => { try { localStorage.setItem('sf.imgbg', bg) } catch { /* ignore */ } })

  let url = $state<string | null>(null)
  let nat = $state<{ w: number; h: number } | null>(null)
  let bytes = $state<number | null>(null)
  $effect(() => {
    const p = cur?.path
    url = null; nat = null; bytes = null
    if (!p) return
    const pending = project.pendingCopies.find((c) => c.to === p && !c.remove)
    const req = pending?.bytes ? Promise.resolve(URL.createObjectURL(new Blob([pending.bytes as BlobPart], { type: 'image/png' })))
      : pending?.from ? images.picked(pending.from) : images.url(p, project.loaded?.sourceId)
    req.then((u) => {
      if (cur?.path !== p) return
      url = u
      bytes = pending?.bytes ? pending.bytes.length : imageBytes(u)
    })
  })
  // Fit: the largest size that fits the stage (small images are enlarged too)
  let sw = $state(0)
  let sh = $state(0)
  const shown = $derived.by(() => {
    if (!nat) return null
    if (!fit) return { w: nat.w, h: nat.h }
    const sc = Math.min((sw - 24) / nat.w, (sh - 24) / nat.h)
    return sc > 0 ? { w: Math.floor(nat.w * sc), h: Math.floor(nat.h * sc) } : null
  })
  const kb = (n: number) => (n >= 1024 * 1024 ? `${(n / 1024 / 1024).toFixed(1)} MB` : `${Math.max(1, Math.round(n / 1024))} KB`)
  const offSize = $derived(!original && !!nat && (nat.w !== kind.w || nat.h !== kind.h))

  // where the mod uses it, read again after a change (Point uses at…)
  let changed = $state(0)
  const uses = $derived.by(() => { void changed; return project.m && cur ? imageUses(project.m, cur.path) : [] })
  const others = $derived(files.filter((f) => f.path !== cur?.path))
  function pointAt(to: string) {
    if (!to || !cur || !project.m) return
    const from = cur.path
    const short = (p: string) => p.replace(/^.*\//, '')
    if (!confirm(`Point every use of ${short(from)} at ${short(to)}?\n\n${uses.map((u) => `  ${u}`).join('\n')}\n\n${short(from)} stays in the mod (Delete it afterwards if nothing needs it). Rule lines you typed by hand (e.g. ShowImageVisual) are not changed.`)) return
    let n = 0
    project.change((m) => { n = repointImage(m, from, to) })
    changed++
    app.flash(n ? `${n} place${n === 1 ? '' : 's'} now use${n === 1 ? 's' : ''} ${short(to)}.` : 'Nothing to change.')
  }
  function showInFolder() {
    if (!cur) return
    const pending = project.pendingCopies.find((c) => c.to === cur.path && !c.remove)
    const dir = (project.loaded?.modDir ?? '').replace(/\\/g, '/')
    window.api.showInFolder(pending?.from ?? `${dir}/${cur.path}`)
  }
  const go = (d: number) => { if (files.length) idx = (idx + d + files.length) % files.length }
  function key(e: KeyboardEvent) {
    const t = e.target as HTMLElement | null
    if (t && /^(INPUT|SELECT|TEXTAREA)$/.test(t.tagName)) return
    if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); onClose() }
    else if (e.key === 'ArrowRight') { e.preventDefault(); go(1) }
    else if (e.key === 'ArrowLeft') { e.preventDefault(); go(-1) }
    else if (e.key === 'f' || e.key === 'F') fit = !fit
  }
</script>

<svelte:window onkeydown={key} />

<div class="viewer" role="dialog" aria-modal="true" aria-label="Image viewer">
  <div class="bar">
    <span class="mono nm" title={cur?.path}>{name}</span>
    <span class="muted small">{idx + 1} of {files.length}</span>
    <span class="spacer"></span>
    <span class="seg" role="group" aria-label="Zoom"><button class="mini" class:on={fit} onclick={() => (fit = true)} title="Fit the window (F)">Fit</button><button class="mini" class:on={!fit} onclick={() => (fit = false)} title="The image's own pixels, to check sharpness (F)">100%</button></span>
    <span class="seg" role="group" aria-label="Background">{#each Object.keys(BACKGROUNDS) as k (k)}<button class="mini" class:on={bg === k} onclick={() => (bg = k as Bg)} title="Only for looking: transparent parts stay transparent">{k}</button>{/each}</span>
    <button class="mini" onclick={onClose} title="Close (Esc)">✕ Close</button>
  </div>
  <div class="body">
    <button class="nav" onclick={() => go(-1)} title="Previous (←)" disabled={files.length < 2}>‹</button>
    <div class="stage" class:fit style="--imgbg: {BACKGROUNDS[bg]}" bind:clientWidth={sw} bind:clientHeight={sh}>
      {#if url}{#key cur?.path}<img src={url} alt={name} style={shown ? `width:${shown.w}px;height:${shown.h}px` : 'visibility:hidden'} onload={(e) => { const i = e.currentTarget as HTMLImageElement; nat = { w: i.naturalWidth, h: i.naturalHeight } }} />{/key}{:else}<span class="muted">Reading…</span>{/if}
    </div>
    <button class="nav" onclick={() => go(1)} title="Next (→)" disabled={files.length < 2}>›</button>
    <aside class="side">
      <div class="sect">Image</div>
      <dl>
        <dt>Size</dt><dd>{nat ? `${nat.w}×${nat.h}` : '…'}{#if offSize}<span class="warn"> (the game shows it scaled to {kind.w}×{kind.h})</span>{/if}</dd>
        <dt>File</dt><dd>{bytes != null ? kb(bytes) : '…'}{cur?.pending ? ' · waiting for Save' : ''}</dd>
        <dt>Path</dt><dd class="mono path">{cur?.path}</dd>
      </dl>
      <div class="sect">Used in</div>
      {#if original}
        <p class="muted small">Originals are never in the game. Make a game image from it (cropped and resized for a kind); the original stays.</p>
      {:else if uses.length}
        <ul class="uses">{#each uses as u (u)}<li>{u}</li>{/each}</ul>
      {:else}
        <p class="muted small">Nothing in the mod uses it yet.</p>
      {/if}
      <div class="sect">Do</div>
      <div class="acts">
        {#if original}
          <button class="primary" onclick={() => cur && onMakeGame(cur.path)} title="Import › From Originals with this picture: crop and resize it for a kind">Make a game image…</button>
        {:else}
          <button class="primary" onclick={() => cur && onReplace(cur.path)} title="A new picture under this name: every use shows it (the old file goes to sagaforge/backups on Save)">Replace…</button>
          {#if uses.length && others.length}
            <select value="" onchange={(e) => { const v = e.currentTarget.value; e.currentTarget.value = ''; pointAt(v) }} title="Every use of this image shows another image of this kind instead">
              <option value="">Point uses at…</option>
              {#each others as o (o.path)}<option value={o.path}>{o.path.replace(/^.*\//, '')}</option>{/each}
            </select>
          {/if}
        {/if}
        <button onclick={() => cur && onRename(cur.path)} title="A new file name (the mod's prefix is kept); every use follows it. The file moves on Save.">Rename…</button>
        <button onclick={showInFolder}>Show in folder</button>
        <button class="danger" onclick={() => cur && onDelete(cur.path)} title="Delete it from the mod on Save (kept in sagaforge/backups)">Delete…</button>
      </div>
      <p class="muted small keys">← → next image · F fit / 100% · Esc close</p>
    </aside>
  </div>
</div>

<style>
  .viewer { position: fixed; inset: 0; z-index: 55; /* under dialogs (60): Rename asks over it */ background: rgba(5, 7, 10, .94); display: flex; flex-direction: column; }
  .bar { display: flex; align-items: center; gap: 10px; padding: 6px 12px; border-bottom: 1px solid var(--border); background: var(--panel); }
  .nm { font-size: 13px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .spacer { flex: 1; }
  .seg { display: inline-flex; gap: 2px; }
  .mini { padding: 1px 8px; font-size: 11px; }
  .mini.on { background: #1f2a38; border-color: var(--accent); }
  .body { flex: 1; min-height: 0; display: grid; grid-template-columns: 36px minmax(0, 1fr) 36px 300px; }
  .nav { border: none; background: none; font-size: 30px; color: var(--muted); }
  .nav:hover:not(:disabled) { color: var(--text, #fff); background: #ffffff0d; }
  .stage { min-width: 0; min-height: 0; overflow: auto; display: grid; place-items: center; padding: 12px; }
  .stage img { background: var(--imgbg, #000); box-shadow: 0 0 0 1px var(--border); }
  .stage.fit { overflow: hidden; }
  .side { border-left: 1px solid var(--border); background: var(--panel); overflow: auto; padding-bottom: 12px; }
  .sect { padding: 10px 12px 4px; font-size: 11px; text-transform: uppercase; letter-spacing: .06em; color: var(--muted); }
  dl { display: grid; grid-template-columns: 44px minmax(0, 1fr); gap: 3px 8px; margin: 0; padding: 0 12px; font-size: 12px; }
  dt { color: var(--muted); }
  dd { margin: 0; }
  .path { word-break: break-all; font-size: 11px; }
  .uses { margin: 0; padding: 0 12px 0 28px; font-size: 12px; }
  .uses li { margin: 2px 0; }
  .acts { display: flex; flex-direction: column; gap: 6px; padding: 4px 12px; }
  .danger { color: var(--bad); border-color: var(--bad); }
  .warn { color: var(--warn); }
  .small { font-size: 11px; }
  .muted.small { padding: 0 12px; }
  .keys { margin-top: 14px; }
</style>
