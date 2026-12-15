<script lang="ts">
  /** A crop of an original, shown inside a w × h box (the original's picture, cut to the crop). */
  import type { Rect } from '../../../shared/originals'

  interface Props { url: string | null; ow: number; oh: number; rect: Rect; w: number; h: number }
  let { url, ow, oh, rect, w, h }: Props = $props()
  const k = $derived(rect.w > 0 && rect.h > 0 ? Math.min(w / rect.w, h / rect.h) : 0)
</script>

<span class="box" style="width:{w}px;height:{h}px">
  {#if url && k}
    <span class="cut" style="width:{Math.round(rect.w * k)}px;height:{Math.round(rect.h * k)}px">
      <img src={url} alt="" draggable="false" style="width:{ow * k}px;height:{oh * k}px;left:{-rect.x * k}px;top:{-rect.y * k}px" />
    </span>
  {:else}<span class="muted small">…</span>{/if}
</span>

<style>
  .box { display: inline-grid; place-items: center; background: #0b0e12; border: 1px solid var(--border); overflow: hidden; flex: none; }
  .cut { position: relative; overflow: hidden; display: block; }
  img { position: absolute; max-width: none; }
</style>
