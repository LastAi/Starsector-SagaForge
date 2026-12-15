<script lang="ts">
  /**
   * #98: a small picture of an image reference (an illustration, a file, a portrait, an item's icon,
   * a ship's sprite, a crop of an original or a view of a file), e.g. under an option's tooltip picture;
   * a label for what can't be drawn here (one of the mod's visuals, an unknown key).
   */
  import { images } from '../state/app.svelte'
  import { ImageStore, refPath } from './refs'

  interface Props { value: string; max?: number }
  let { value, max = 160 }: Props = $props()

  /** A crop (`crop:<original>/<crop>`) or a view (`file#x,y,w,h`): cut from its file as the Visuals preview does. */
  const isCut = $derived(/^crop:/.test(value.trim()) || /#\d/.test(value))
  const path = $derived(value.trim() && !isCut ? refPath(value.trim()) : null)
  let url = $state<string | null>(null)
  let loaded = $state(0)
  const store = new ImageStore(() => loaded++)
  $effect(() => {
    if (isCut) return
    const p = path
    url = null
    if (p) images.url(p).then((u) => { if (p === path) url = u ?? null })
  })
  $effect(() => {
    void loaded
    if (!isCut) return
    const c = store.ref(value.trim())
    url = c instanceof HTMLCanvasElement ? c.toDataURL() : null
  })
</script>

{#if value.trim()}
  <div class="thumb" style="max-width:{max}px">
    {#if url}<img src={url} alt={value} style="max-width:{max}px;max-height:{max}px" />
    {:else}<span class="lbl">{path || isCut ? 'loading…' : `${value.trim()}: no picture here (shown in game)`}</span>{/if}
  </div>
{/if}

<style>
  .thumb { margin-top: 4px; padding: 4px; border: 1px dashed var(--border, #444); border-radius: 4px; display: inline-block; background: #000; }
  img { display: block; object-fit: contain; }
  .lbl { font-size: 11px; color: var(--muted, #999); }
</style>
