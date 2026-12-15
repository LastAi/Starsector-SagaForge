<script lang="ts">
  /**
   * #97 (docs/VISUALS-EDITOR-PLAN.md, milestone 3): the memory a visual reads, for the preview. Every
   * key the visual (and the visuals inside it) reads is listed with where; values are kept in named
   * scenarios on the visual (editor only, never exported). Switching scenario changes the values at
   * once, so the preview plays the changes and reactions as the game would.
   */
  import type { VisualDef, PreviewScenario } from '../../../shared/visuals'
  import { keysRead, sampleFor, type ReadKey } from '../../../shared/vislive'
  import { pluginSamples } from '../../../shared/plugins'
  import { pluginDefsNow } from '../state/shared.svelte'
  import { project } from '../state/project.svelte'
  import { literal } from '../../../shared/rules/engine'
  import { DEFAULT_SCENARIO } from '../../../shared/visdefaults'

  interface Props {
    visual: VisualDef
    /** Another visual by id (what nested visuals read). */
    find: (id: string) => VisualDef | undefined
    /** Change the visual (the scenarios live on it). */
    onEdit: (fn: (v: VisualDef) => void) => void
    /** The scenario shown (a viewing choice: not saved, so switching doesn't mark the mod changed). */
    current: number
    onPick: (i: number) => void
  }
  let { visual, find, onEdit, current, onPick }: Props = $props()

  const keys = $derived(keysRead(visual, find))
  const memKeys = $derived(keys.filter((k) => !k.arg))
  // a visual that only goes inside others reads its args: the preview needs them too
  const argKeys = $derived(keys.filter((k) => k.arg))
  const scenarios = $derived(visual.preview?.scenarios ?? [])
  const cur = $derived(Math.min(current, Math.max(0, scenarios.length - 1)))
  const values = $derived(scenarios[cur]?.values ?? {})
  /** #97 (user): the Default (first) is what placing shows and where a parent starts from; it stays. */
  const isDefault = $derived(cur === 0 && scenarios[0]?.name === DEFAULT_SCENARIO)

  /** The scenario being edited (made the first time a value is set). */
  function edit(fn: (s: PreviewScenario) => void) {
    onEdit((v) => {
      const p = (v.preview ??= { scenarios: [] }, v.preview)
      if (!p.scenarios.length) p.scenarios.push({ name: DEFAULT_SCENARIO, values: {} })
      fn(p.scenarios[Math.min(cur, p.scenarios.length - 1)])
    })
  }
  function setValue(key: string, s: string) {
    edit((sc) => { if (s.trim() === '') delete sc.values[key]; else sc.values[key] = literal(s) })
  }
  const shown = (v: string | number | boolean | undefined) => (v === undefined ? '' : String(v))
  function fillSamples() {
    // the described plugins' samples first (Saga › Plugins), else a guess from the key and where it is read
    const fromPlugins = pluginSamples(pluginDefsNow())
    edit((sc) => { for (const k of [...memKeys, ...argKeys]) if (sc.values[k.key] === undefined) sc.values[k.key] = fromPlugins[k.key] ?? sampleFor(k) })
  }

  let naming = $state<'new' | 'rename' | null>(null)
  let nameText = $state('')
  function commitName() {
    const n = nameText.trim()
    if (!n) { naming = null; return }
    if (naming === 'new') {
      const at = scenarios.length
      onEdit((v) => { const p = (v.preview ??= { scenarios: [] }, v.preview); const from = p.scenarios[Math.min(cur, p.scenarios.length - 1)]; p.scenarios.push({ name: n, values: { ...(from?.values ?? {}) } }) })
      onPick(at)
    } else if (n !== DEFAULT_SCENARIO) onEdit((v) => { const p = v.preview; if (p?.scenarios[cur]) p.scenarios[cur].name = n })
    naming = null
  }
  function removeScenario() {
    const at = cur
    onEdit((v) => { const p = v.preview; if (!p) return; p.scenarios.splice(at, 1); if (!p.scenarios.length) delete v.preview })
    onPick(Math.max(0, at - 1))
  }
  const whereText = (k: ReadKey) => k.where.join('; ')
</script>

<div class="pv">
  <div class="bar">
    <select title="Scenarios: sets of values. Switching plays the changes and reactions as the game would." value={String(cur)} disabled={!scenarios.length} onchange={(e) => onPick(Number(e.currentTarget.value))}>
      {#each scenarios as s, i (i)}<option value={String(i)}>{s.name}</option>{:else}<option value="0">(no scenario yet)</option>{/each}
    </select>
    {#if naming}
      <!-- svelte-ignore a11y_autofocus -->
      <input class="nm" type="text" bind:value={nameText} placeholder="scenario name" autofocus onkeydown={(e) => { if (e.key === 'Enter') commitName(); if (e.key === 'Escape') naming = null }} />
      <button class="mini" onclick={commitName}>OK</button>
    {:else}
      <button class="mini" title="A new scenario starting from these values" onclick={() => { naming = 'new'; nameText = '' }}>+ Scenario</button>
      <button class="mini" disabled={!scenarios.length || isDefault} title={isDefault ? 'The Default keeps its name' : 'Rename this scenario'} onclick={() => { naming = 'rename'; nameText = scenarios[cur]?.name ?? '' }}>Rename</button>
      <button class="mini" disabled={!scenarios.length || isDefault} title={isDefault ? 'Every visual keeps its Default' : 'Delete this scenario'} onclick={removeScenario}>✕</button>
    {/if}
    <span class="sp"></span>
    <button class="mini" disabled={!memKeys.length && !argKeys.length} onclick={fillSamples} title="Give every empty key a sample value">Fill samples</button>
  </div>
  {#if !memKeys.length && !argKeys.length}
    <p class="muted small">This visual reads no memory: it looks the same every time.</p>
  {:else}
    <table>
      <tbody>
        {#if argKeys.length}<tr><td colspan="2" class="grp">Args (what the visual it goes inside passes)</td></tr>{/if}
        {#each argKeys as k (k.key)}
          <tr title={whereText(k)}><td class="mono k">{k.key}</td><td><input type="text" value={shown(values[k.key])} placeholder="unset" onchange={(e) => setValue(k.key, e.currentTarget.value)} /></td></tr>
        {/each}
        {#if argKeys.length && memKeys.length}<tr><td colspan="2" class="grp">Memory</td></tr>{/if}
        {#each memKeys as k (k.key)}
          <tr title={whereText(k)}><td class="mono k">{k.key}</td><td><input type="text" value={shown(values[k.key])} placeholder="unset" onchange={(e) => setValue(k.key, e.currentTarget.value)} /></td></tr>
        {/each}
      </tbody>
    </table>
    <p class="f-help">Empty is unset, as in game before anything sets it. Numbers, true / false and text as rules.csv writes them. Hover a key to see where the visual reads it. Values are saved with the visual for the editor only.</p>
  {/if}
</div>

<style>
  .pv { display: grid; gap: 4px; }
  .bar { display: flex; gap: 4px; align-items: center; flex-wrap: wrap; }
  .sp { flex: 1; }
  .nm { width: 140px; }
  table { border-collapse: collapse; width: 100%; font-size: 12px; }
  td { padding: 1px 4px; }
  td input { width: 100%; }
  .k { white-space: nowrap; color: var(--muted); max-width: 220px; overflow: hidden; text-overflow: ellipsis; }
  .grp { font-size: 10px; text-transform: uppercase; letter-spacing: .06em; color: var(--muted); padding-top: 6px; }
  .mini { padding: 0 6px; font-size: 11px; }
  .small { font-size: 11px; }
</style>
