<script lang="ts">
  /**
   * Images plan, optimized packing (the user, 2026-11-30): the chosen originals' per-image files against
   * packing them across originals, with each shared file drawn as its parts. "Use this" saves it as the
   * optimized plan (the per-image files stay as the fallback; the Images page's switch picks which one
   * Export builds).
   */
  import Modal from '../ui/Modal.svelte'
  import { project } from '../state/project.svelte'
  import { app } from '../state/app.svelte'
  import { applyEstimate, estimatePacking, type Estimate } from '../../../shared/optimize'
  import { sizedOriginals } from '../../../shared/cropuses'
  import { layoutText } from '../../../shared/originals'
  import { fmtMb } from '../../../shared/visualsizes'
  import { cropColour } from './colours'

  interface Props { ids: string[]; onClose: () => void }
  let { ids, onClose }: Props = $props()

  const est = $derived.by((): Estimate | null => {
    const m = project.m
    if (!m) return null
    const these = new Set(ids)
    const taken = (m.optimized?.files ?? []).filter((f) => !f.units.some((u) => these.has(u.original))).map((f) => f.id)
    return estimatePacking(sizedOriginals($state.snapshot(m) as typeof m), ids, m.project.prefix ?? '', taken, project.loaded?.originalFiles ?? {})
  })
  const saves = $derived(est ? est.perImage.mb - est.optimized.mb : 0)
  const colourOf = (id: string) => cropColour(Math.max(0, (est?.originals ?? []).indexOf(id)))

  function use() {
    if (!est) return
    project.change((m) => { m.optimized = applyEstimate(m.optimized, est) })
    app.flash(est.plan.length ? `Optimized plan saved (${est.plan.length} shared file${est.plan.length === 1 ? '' : 's'}); Export builds it while "optimized" is on.` : 'Nothing to pack: the per-image files stay.')
    onClose()
  }
  const SCALE = 200
</script>

<Modal title="Pack estimate" {onClose} width={760}>
  {#if !est}
    <p class="muted">No active mod.</p>
  {:else}
    <p class="muted small">The per-image files of {est.originals.length} original{est.originals.length === 1 ? '' : 's'} ({est.originals.join(', ')}), packed across originals where that takes less video memory. Files that gain nothing stay per image. The per-image setup is kept: the switch on the Images page picks which one Export builds.</p>
    {#if est.skipped.length}<p class="small warn">Left out: {est.skipped.map((s) => `${s.id} (${s.why})`).join('; ')}.</p>{/if}
    <table class="costs">
      <thead><tr><th></th><th>files</th><th>video memory</th></tr></thead>
      <tbody>
        <tr><td>Per image</td><td>{est.perImage.files}</td><td>{fmtMb(est.perImage.mb)}</td></tr>
        <tr class="on"><td>Optimized</td><td>{est.optimized.files}{est.optimized.shared.length ? ` (${est.optimized.shared.length} shared)` : ''}</td><td>{fmtMb(est.optimized.mb)}{saves > 1e-9 ? ` · saves ${fmtMb(saves)}` : ''}</td></tr>
      </tbody>
    </table>
    {#if !est.plan.length}
      <p class="small">Packing these across originals saves nothing: their per-image files already use their textures well.</p>
    {:else}
      <p class="small warn">A shared file loads whole, the first time any crop in it is shown, and stays loaded for the session: crops of different scenes load together.</p>
      <div class="files">
        {#each est.optimized.shared as s (s.file.id)}
          {@const k = SCALE / Math.max(s.tex.texW, s.tex.texH)}
          <div class="file">
            <div class="mono small">{s.file.id}.png</div>
            <div class="small muted">{layoutText(s)} · {[...new Set(s.placed.map((p) => p.unit.original))].length} originals</div>
            <div class="tex" style="width:{s.tex.texW * k}px;height:{s.tex.texH * k}px">
              {#each s.placed as p, i (i)}
                <div class="part" style="left:{p.x * k}px;top:{p.y * k}px;width:{p.layout.w * k}px;height:{p.layout.h * k}px;border-color:{colourOf(p.unit.original)}" title="{p.unit.original}: {p.unit.crops.join(', ')}"><span style="color:{colourOf(p.unit.original)}">{p.unit.crops.join(', ')}</span></div>
              {/each}
            </div>
          </div>
        {/each}
      </div>
      <p class="muted small">The dark area is the texture the game makes (powers of two); the frames are the per-image files placed in it, coloured by original.</p>
    {/if}
  {/if}
  {#snippet actions()}
    <button onclick={onClose}>Close</button>
    <button class="primary" disabled={!est || !est.plan.length} onclick={use}>Use this as the optimized plan</button>
  {/snippet}
</Modal>

<style>
  .costs { border-collapse: collapse; font-size: 12px; margin: 6px 0; }
  .costs th { text-align: left; font-weight: normal; color: var(--muted); font-size: 11px; padding: 0 12px 0 0; }
  .costs td { padding: 2px 12px 2px 0; }
  .costs tr.on td { color: var(--good); }
  .files { display: flex; flex-wrap: wrap; gap: 12px; margin-top: 6px; }
  .file { display: flex; flex-direction: column; gap: 3px; }
  .tex { position: relative; background: #0b0d10; border: 1px solid var(--border); }
  .part { position: absolute; border: 1px solid; box-sizing: border-box; background: rgba(255, 255, 255, 0.05); overflow: hidden; }
  .part span { font: 9px var(--mono); padding: 1px 2px; display: block; white-space: nowrap; }
  .small { font-size: 12px; }
  .warn { color: var(--warn); }
</style>
