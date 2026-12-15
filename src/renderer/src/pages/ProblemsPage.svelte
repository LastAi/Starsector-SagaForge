<script lang="ts">
  /** Problems (PLAN.md §6, mock-up problems.html): live problems, Check mod results, fixes, ignore with a reason. */
  import type { Problem, ProblemLevel } from '../../../shared/api'
  import { app, type PageId } from '../state/app.svelte'
  import { project } from '../state/project.svelte'
  import { problems, applyProblemFix } from '../state/problems.svelte'
  import { groupProblems } from '../../../shared/problemgroups'

  const LEVELS: { id: ProblemLevel; label: string; cls: string }[] = [
    { id: 'error', label: 'Errors', cls: 'e' }, { id: 'todo', label: 'To do', cls: 't' }, { id: 'warning', label: 'Warnings', cls: 'w' }, { id: 'save', label: 'Save warnings', cls: 's' },
    { id: 'style', label: 'Style', cls: 'st' }, { id: 'info', label: 'Info', cls: 'i' }
  ]
  let show = $state<Record<ProblemLevel, boolean>>({ error: true, todo: true, warning: true, save: true, style: true, info: app.smokeModal === 'info' })
  let filter = $state('')
  let sel = $state<Problem | null>(null)
  // walk F30: most severe first (errors, to-dos, warnings…), otherwise in the order the checks found them
  const rank = (l: ProblemLevel) => LEVELS.findIndex((x) => x.id === l)
  const list = $derived(problems.all.filter((p) => show[p.level] && (!filter || `${p.area} ${p.message}`.toLowerCase().includes(filter.toLowerCase())))
    .map((p, i) => ({ p, i })).sort((a, b) => rank(a.p.level) - rank(b.p.level) || a.i - b.i).map((x) => x.p))
  const ignored = $derived(project.m?.project.ignores ?? [])

  function open(p: Problem) {
    const r = p.ref
    if (!r) return
    if (r.page === 'index') return
    app.go(r.page as PageId, r.id ?? null)
    if (r.page === 'quests') app.selected.questNode = r.sub?.split('/')[0] ?? null
    if (r.page === 'saga' && r.id === 'flags') app.selected.sagaTab = 'flags'
    if (r.page === 'saga' && r.id === 'mods') { app.selected.sagaTab = 'mods'; app.selected.sagaOpen = 'mods' }
    if (r.page === 'saga' && r.id === 'pools') { app.selected.sagaTab = 'pools'; app.selected.pool = r.sub ?? null }
    if (r.page === 'saga' && r.id === 'scatter') app.selected.sagaTab = 'scatter'
    if (r.page === 'saga' && r.id === 'settings') { app.selected.sagaTab = 'settings'; app.selected.sagaOpen = 'settings'; app.selected.setting = r.sub ?? null }
    if (r.page === 'saga' && r.id === 'progress') { app.selected.sagaTab = 'progress'; app.selected.progressEvent = r.sub ?? null }
    if (r.page === 'saga' && r.id === 'events') { app.selected.sagaTab = 'events'; app.selected.eventScheduler = r.sub ?? null }
    // #65
    if (r.page === 'saga' && r.id === 'achievements') { app.selected.sagaTab = 'achievements'; app.selected.sagaOpen = 'achievements'; app.selected.achievement = r.sub ?? null }
    if (r.page === 'saga' && r.id === 'research') { app.selected.sagaTab = 'research'; app.selected.sagaOpen = 'research'; app.selected.researchTech = r.sub ?? null }
    if (r.page === 'saga' && r.id === 'questskip') { app.selected.sagaTab = 'questskip'; app.selected.sagaOpen = 'questskip'; app.selected.skipChain = r.sub?.split(':')[0] ?? null; app.selected.skipQuest = r.sub?.split(':')[1] ?? null }
  }

  function fix(p: Problem, action: string, arg: unknown) {
    if (!applyProblemFix(action, arg)) open(p)
  }

  async function ignore(p: Problem) {
    if (!p.key) return
    const reason = await app.ask('Why can this be ignored? (kept in sagaforge/project.json, so it travels with the mod)', '', 'Ignore')
    if (reason === null) return
    project.change((m) => { m.project.ignores.push({ key: p.key!, reason: reason || '(no reason given)' }) })
  }
  const level = (l: ProblemLevel) => LEVELS.find((x) => x.id === l)!
  const icon = (l: ProblemLevel) => (l === 'error' ? '!' : l === 'todo' ? '✎' : l === 'save' ? 'S' : l === 'style' ? '¶' : l === 'info' ? 'i' : '?')
  // #97 M6: three or more alike (the same but for the names in them) are one row, opened on a click
  const rows = $derived(groupProblems(list))
  let openGroups = $state<Record<string, boolean>>({})
  async function ignoreAll(ps: Problem[]) {
    const reason = await app.ask(`Why can these ${ps.length} be ignored? (kept in sagaforge/project.json, one entry each)`, '', 'Ignore all')
    if (reason === null) return
    project.change((m) => { for (const p of ps) if (p.key && !m.project.ignores.some((g) => g.key === p.key)) m.project.ignores.push({ key: p.key, reason: reason || '(no reason given)' }) })
  }
</script>

{#snippet prow(p: Problem, inGroup: boolean)}
  {@const l = level(p.level)}
  <div class="prow" class:on={sel === p} class:sub={inGroup}>
    <span class="ico {l.cls}">{icon(p.level)}</span>
    <span class="area">{p.area}</span>
    <div>
      <div>{p.message}</div>
      <div class="fix">
        {#each p.fixes ?? [] as f, j (j)}<button class="mini" onclick={() => fix(p, f.action, f.arg)}>{f.label}</button>{/each}
        {#if p.ref && p.ref.page !== 'index'}<button class="mini" onclick={() => { sel = p; open(p) }}>Open</button>{/if}
        {#if p.key && p.level !== 'error'}<button class="mini" onclick={() => ignore(p)}>Ignore…</button>{/if}
      </div>
    </div>
    <span class="place muted mono">{p.file ?? (p.ref ? `${p.ref.page}${p.ref.id ? ` · ${p.ref.id}` : ''}${p.ref.sub ? ` · ${p.ref.sub}` : ''}` : '')}</span>
  </div>
{/snippet}

<div class="page">
  <div class="toolbar">
    {#each LEVELS as l (l.id)}
      <label class="lv"><input type="checkbox" bind:checked={show[l.id]} /> <span class="ico {l.cls}">{l.id === 'error' ? '!' : l.id === 'todo' ? '✎' : l.id === 'save' ? 'S' : l.id === 'style' ? '¶' : l.id === 'info' ? 'i' : '?'}</span> {l.label} ({problems.counts[l.id]})</label>
    {/each}
    <input type="search" placeholder="Filter…" bind:value={filter} />
    <span class="spacer"></span>
    {#if problems.full}<span class="muted small">Showing Check mod results (game + every installed mod). They refresh when you run it again.</span><button class="mini" onclick={() => (problems.full = null)}>Show live only</button>{/if}
    <button class="primary" onclick={() => problems.checkMod()} disabled={!project.m || problems.checking}>{problems.checking ? 'Checking…' : 'Check mod'}</button>
  </div>
  <div class="scroll">
    {#each rows as row, ri (ri)}
      {#if row.kind === 'one'}
        {@render prow(row.p, false)}
      {:else}
        {@const l = level(row.items[0].level)}
        {@const gk = `${row.items[0].level}|${row.items[0].area}|${row.shape}`}
        <div class="prow grp">
          <span class="ico {l.cls}">{icon(row.items[0].level)}</span>
          <span class="area">{row.items[0].area}</span>
          <div>
            <div><button class="linkish" onclick={() => (openGroups = { ...openGroups, [gk]: !openGroups[gk] })}>{openGroups[gk] ? '▾' : '▸'} {row.items.length} alike</button> {row.items[0].message}{row.items.length > 1 ? ' …' : ''}</div>
            <div class="fix">
              {#if row.items.every((p) => p.key) && row.items[0].level !== 'error'}<button class="mini" onclick={() => ignoreAll(row.items)}>Ignore all {row.items.length}…</button>{/if}
            </div>
          </div>
          <span class="place muted mono">{row.items.length} problems</span>
        </div>
        {#if openGroups[gk]}{#each row.items as p, k (k)}{@render prow(p, true)}{/each}{/if}
      {/if}
    {:else}
      <div class="empty muted">{project.m ? 'No problems.' : 'No active mod.'} Errors block Export; warnings, save warnings and style notes don't.</div>
    {/each}
    {#if ignored.length}
      <details class="ign"><summary class="muted">{ignored.length} ignored</summary>
        {#each ignored as g, i (g.key)}<div class="row"><span class="mono small">{g.key}</span><span class="muted">— {g.reason}</span><button class="mini" onclick={() => project.change((m) => { m.project.ignores.splice(i, 1) })}>Stop ignoring</button></div>{/each}
      </details>
    {/if}
  </div>
</div>

<style>
  .page { display: grid; grid-template-rows: auto minmax(0, 1fr); height: 100%; }
  .toolbar { display: flex; align-items: center; gap: 12px; padding: 6px 10px; background: var(--panel); border-bottom: 1px solid var(--border); font-size: 12px; flex-wrap: wrap; }
  .lv { display: flex; align-items: center; gap: 4px; }
  .spacer { flex: 1; }
  .scroll { overflow: auto; }
  .prow { display: grid; grid-template-columns: 22px 110px minmax(0, 1fr) 260px; gap: 8px; padding: 6px 10px; border-bottom: 1px solid #1e242c; align-items: start; font-size: 12px; }
  .prow.on { background: #1f2a38; }
  .prow.grp { background: #151a20; }
  .prow.sub { padding-left: 28px; background: #12161b; }
  .linkish { border: none; background: none; color: var(--accent); padding: 0; font-size: 12px; }
  .area { color: var(--muted); }
  .place { font-size: 11px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .fix { display: flex; gap: 6px; flex-wrap: wrap; margin-top: 4px; }
  .ico { width: 16px; height: 16px; border-radius: 50%; display: inline-grid; place-items: center; font-size: 10px; font-weight: 700; color: #000; }
  .ico.e { background: var(--bad); color: #fff; } .ico.t { background: #e8a83c; color: #000; } .ico.w { background: var(--warn); } .ico.s { background: #4fb3ff; } .ico.st { background: #c9a0ff; } .ico.i { background: var(--muted); }
  .mini { padding: 1px 8px; font-size: 11px; }
  .empty { padding: 20px; }
  .ign { padding: 10px; font-size: 12px; }
  .row { display: flex; gap: 8px; align-items: center; margin: 3px 0; }
  .small { font-size: 11px; }
</style>
