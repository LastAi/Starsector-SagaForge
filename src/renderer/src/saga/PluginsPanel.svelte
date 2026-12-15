<script lang="ts">
  /**
   * #97 milestone 5: Saga › Plugins. Each of the mod's plugin classes described once: the args it
   * reads (with the values they take), the results it returns, and the memory keys it writes (their
   * type, a sample value, what they mean). Plugin nodes and "Run a plugin" offer the args as fields
   * (dropdowns where there are choices) and the results as outputs; the flags registry counts the keys
   * as set where a node runs it; the Visuals page fills preview values with the samples. Export
   * writes them to data/sagaforge/plugins.json, so mods that use these plugins get the same help.
   * Shared plugins (2026-12-14): other mods' descriptions show read-only, "from <mod>".
   */
  import { project } from '../state/project.svelte'
  import { app } from '../state/app.svelte'
  import { newPluginDef, pluginClassChoices, PLUGIN_KEY_RE, PLUGIN_RESULT_RE, type PluginDef, type PluginKeyDef } from '../../../shared/plugins'
  import { buildRegistry } from '../../../shared/flags'
  import { listedMod, sharedPlugins } from '../state/shared.svelte'
  import IdInput from '../ui/IdInput.svelte'

  const m = $derived(project.m!)
  const list = $derived(m.plugins ?? [])
  let sel = $state<string | null>(null)
  const ed = (fn: (p: PluginDef) => void) => { const id = cur?.className; project.change((mm) => { const p = mm.plugins?.find((x) => x.className === id); if (p) fn(p) }) }

  // ---- the jars' classes and how the mod calls them
  const jarChoices = $derived(pluginClassChoices(project.loaded?.jars))
  interface Call { where: string; quest?: string; node?: string; className: string; args: string[]; results: string[] }
  const calls = $derived.by((): Call[] => {
    const out: Call[] = []
    for (const q of m.quests) for (const n of q.nodes) {
      if (n.type === 'plugin') out.push({ where: `${q.title || q.id} › ${n.title || n.id}`, quest: q.id, node: n.id, className: n.className, args: n.args.map((a) => a.key), results: n.results })
      else if (n.type === 'action') for (const op of n.ops) if (op.op === 'plugin') out.push({ where: `${q.title || q.id} › ${n.title || n.id} (action)`, quest: q.id, node: n.id, className: op.className, args: op.args.map((a) => a.key), results: [] })
    }
    // world events and progress stages: any "Run a plugin" in their actions
    const walk = (o: unknown, where: string) => {
      if (!o || typeof o !== 'object') return
      if (Array.isArray(o)) { for (const x of o) walk(x, where); return }
      const r = o as Record<string, unknown>
      if (r.op === 'plugin' && typeof r.className === 'string') out.push({ where, className: r.className, args: ((r.args as { key: string }[]) ?? []).map((a) => a.key), results: [] })
      for (const v of Object.values(r)) walk(v, where)
    }
    for (const e of m.events ?? []) walk(e, `event ${(e as { name?: string; id: string }).name || e.id}`)
    for (const p of m.progress ?? []) walk(p, `progress ${(p as { name?: string; id: string }).name || p.id}`)
    return out.filter((c) => c.className.trim())
  })
  const usedClasses = $derived([...new Set(calls.map((c) => c.className.trim()))])
  // shared plugins: other mods' described plugins this mod can use (its listed mods) or runs
  const sharedList = $derived(sharedPlugins().filter((d) => !list.some((p) => p.className === d.className) && (listedMod(d.from) || usedClasses.includes(d.className))))
  const cur = $derived(list.find((p) => p.className === sel) ?? (sel && sharedList.some((p) => p.className === sel) ? null : list[0] ?? null))
  const curShared = $derived(cur ? null : sharedList.find((p) => p.className === sel) ?? (list.length ? null : sharedList[0] ?? null))
  const callsOfShared = $derived(curShared ? calls.filter((c) => c.className.trim() === curShared.className) : [])
  /** Classes the mod runs or its jars hold that have no description yet. */
  const undescribed = $derived([...new Set([...usedClasses, ...jarChoices.filter((c) => c.name.startsWith('plugin')).map((c) => c.id)])].filter((c) => !list.some((p) => p.className === c) && !sharedList.some((p) => p.className === c)))
  const callsOf = $derived(cur ? calls.filter((c) => c.className.trim() === cur.className) : [])

  let typed = $state('')
  function describe(className: string) {
    const c = className.trim()
    if (!c || list.some((p) => p.className === c)) { sel = c; return }
    const d = newPluginDef(c)
    // what the nodes already pass and expect
    for (const call of calls.filter((x) => x.className.trim() === c)) {
      for (const k of call.args) if (k && !d.args.some((a) => a.key === k)) d.args.push({ key: k })
      for (const r of call.results) if (r && !d.results.some((x) => x.id === r)) d.results.push({ id: r })
    }
    project.change((mm) => { (mm.plugins ??= [], mm.plugins).push(d) })
    sel = c
    typed = ''
  }
  function remove() {
    if (!cur || !confirm(`Remove the description of ${cur.className}? The class and the nodes that run it stay as they are.`)) return
    const id = cur.className
    project.change((mm) => { mm.plugins = (mm.plugins ?? []).filter((p) => p.className !== id) })
    sel = null
  }
  /** Adds what the nodes pass and expect that the description lacks. */
  function fromNodes() {
    ed((p) => {
      for (const call of callsOf) {
        for (const k of call.args) if (k && !p.args.some((a) => a.key === k)) p.args.push({ key: k })
        for (const r of call.results) if (r && !p.results.some((x) => x.id === r)) p.results.push({ id: r })
      }
    })
  }
  const missingFromNodes = $derived(cur ? callsOf.some((c) => c.args.some((k) => k && !cur.args.some((a) => a.key === k)) || c.results.some((r) => !cur.results.some((x) => x.id === r))) : false)
  /** The flags registry's keys read by the mod (suggestions for "writes"). */
  const readKeys = $derived.by(() => {
    const out = new Set<string>()
    for (const v of m.visuals ?? []) for (const s of v.preview?.scenarios ?? []) for (const k of Object.keys(s.values)) if (k.startsWith('$global.')) out.add(k)
    return [...out].sort().map((k) => ({ id: k, name: '' }))
  })
  /**
   * Keys the mod reads that nothing sets (the flags registry, without rules.csv by hand: the editor's
   * own plans), each with a sample from the visuals' scenarios: what a plugin most likely writes.
   */
  const unsetKeys = $derived.by(() => {
    const samples: Record<string, unknown> = {}
    for (const v of m.visuals ?? []) for (const s of v.preview?.scenarios ?? []) for (const [k, val] of Object.entries(s.values)) if (!(k in samples)) samples[k] = val
    const reg = buildRegistry($state.snapshot(m) as typeof m, [], [], [], sharedPlugins())
    return [...reg.values()].filter((e) => e.readBy.length && !e.setBy.length && !e.external && !e.generated && e.key.startsWith('$global.'))
      .filter((e) => !(cur?.writes ?? []).some((w) => w.key === e.key))
      .map((e) => ({ key: e.key, where: e.readBy[0].where, sample: samples[e.key] }))
      .sort((a, b) => a.key.localeCompare(b.key))
  })
  const keyDef = (k: { key: string; sample: unknown }): PluginKeyDef => {
    const s = k.sample
    const type = typeof s === 'boolean' ? 'bool' : typeof s === 'number' ? 'number' : s === undefined ? undefined : 'string'
    return { key: k.key, ...(type ? { type } : {}), ...(s !== undefined ? { sample: String(s) } : {}) } as PluginKeyDef
  }
  const addKeys = (ks: { key: string; sample: unknown }[]) => ed((p) => { for (const k of ks) if (!p.writes.some((w) => w.key === k.key)) p.writes.push(keyDef(k)) })
  let showUnset = $state(false)
  const choicesText = (c: string[] | undefined) => (c ?? []).join(', ')
  const parseChoices = (s: string) => s.split(',').map((x) => x.trim()).filter(Boolean)
</script>

<div class="split">
  <aside class="side">
    <div class="sect">Plugins <span class="muted">{list.length}</span></div>
    <ul class="list">
      {#each list as p (p.className)}
        <li class:on={cur?.className === p.className}><button class="li" onclick={() => (sel = p.className)}><span class="nm">{p.name || p.className.replace(/^.*\./, '')}</span><span class="sub mono">{p.className}</span><span class="sub">{p.args.length} args · {p.results.length} results · {p.writes.length} keys</span></button></li>
      {:else}<li class="muted small pad">None described yet.</li>{/each}
    </ul>
    {#if sharedList.length}
      <div class="sect">From other mods</div>
      <ul class="list">
        {#each sharedList as p (p.className)}
          <li class:on={curShared?.className === p.className}><button class="li" onclick={() => (sel = p.className)}><span class="nm">{p.name || p.className.replace(/^.*\./, '')}</span><span class="sub mono">{p.className}</span><span class="sub">from {p.fromName}{listedMod(p.from) ? '' : ' (not in Saga › Mods)'}</span></button></li>
        {/each}
      </ul>
    {/if}
    {#if undescribed.length}
      <div class="sect">Not described</div>
      <ul class="list">
        {#each undescribed as c (c)}<li><button class="li" onclick={() => describe(c)} title="Describe it: the args, results and keys the nodes already use are filled in"><span class="nm mono">{c.replace(/^.*\./, '')}</span><span class="sub mono">{c}</span><span class="sub">{usedClasses.includes(c) ? `run by ${calls.filter((x) => x.className.trim() === c).length} node(s)` : 'in the jar'} · + Describe</span></button></li>{/each}
      </ul>
    {/if}
    <div class="pad"><IdInput value={typed} options={jarChoices.map((c) => ({ id: c.id, name: c.name }))} width="100%" placeholder="+ a class by its name" clearOnCommit onCommit={(v) => describe(v)} /></div>
  </aside>

  <div class="scroll pad">
    <p class="muted small">A plugin is a class in the mod's own jar that a Plugin node (or "Run a plugin") runs through SagaLib: the game logic lives there (a card game's rules, a dice roll), the editor only calls it. Describe each once: nodes then offer its args and results, the flags registry knows the keys it writes, and the Visuals page uses their samples as preview values. Export writes the descriptions to data/sagaforge/plugins.json: a mod that lists this one in Saga › Mods can run its plugins with the same help. Plugins of the mods in your list show under "From other mods", read-only.</p>
    {#if curShared}
      {@const d = curShared}
      <div class="head"><h3>{d.name || d.className.replace(/^.*\./, '')}</h3><span class="mono muted">{d.className}</span><span class="spacer"></span><span class="tag">from {d.fromName}</span></div>
      <p class="f-help">Described by {d.fromName}; read-only here (it changes when that mod exports a new description). Its jar must be there in game: {#if listedMod(d.from)}{d.fromName} is {project.m?.project.mods?.find((x) => x.id === d.from)?.use} in Saga › Mods{project.m?.project.mods?.find((x) => x.id === d.from)?.use === 'optional' ? '; guard what runs it with "Only with ' + d.fromName + '"' : ''}.{:else}add {d.fromName} to Saga › Mods (Problems offers it).{/if} The keys it writes belong to {d.fromName}: every mod that runs it shares them.</p>
      {#if d.notes}<p>{d.notes}</p>{/if}
      <div class="sect2">Args</div>
      {#if d.args.length}<div class="tbl ro args3"><span class="th">key</span><span class="th">values</span><span class="th">default</span><span class="th">meaning</span>{#each d.args as a (a.key)}<span class="mono">{a.key}</span><span>{choicesText(a.choices) || 'any'}</span><span class="mono">{a.default ?? ''}</span><span>{a.help ?? ''}</span>{/each}</div>{:else}<p class="f-help">None.</p>{/if}
      <div class="sect2">Results</div>
      {#if d.results.length}<div class="tbl ro res2"><span class="th">id</span><span class="th">meaning</span>{#each d.results as r (r.id)}<span class="mono">{r.id}</span><span>{r.help ?? ''}</span>{/each}</div>{:else}<p class="f-help">None.</p>{/if}
      <div class="sect2">Memory it writes</div>
      {#if d.writes.length}<div class="tbl ro keys2"><span class="th">key</span><span class="th">type</span><span class="th">sample</span><span class="th">meaning</span>{#each d.writes as k (k.key)}<span class="mono">{k.key}</span><span>{k.type ?? ''}</span><span class="mono">{k.sample ?? ''}</span><span>{k.help ?? ''}</span>{/each}</div>{:else}<p class="f-help">None listed.</p>{/if}
      <div class="sect2">Run by</div>
      {#if callsOfShared.length}
        <ul class="users">{#each callsOfShared as c, i (i)}<li>{#if c.quest}<button class="linkish" onclick={() => { app.go('quests', c.quest); if (c.node) app.selected.questNode = c.node }}>{c.where}</button>{:else}{c.where}{/if}</li>{/each}</ul>
      {:else}<p class="muted small">No node runs it yet: add a Plugin node to a quest and pick it (listed as "from {d.fromName}").</p>{/if}
    {:else if cur}
      <div class="head"><h3>{cur.name || cur.className.replace(/^.*\./, '')}</h3><span class="mono muted">{cur.className}</span><span class="spacer"></span>
        {#if missingFromNodes}<button class="mini" onclick={fromNodes} title="Add the args and results the nodes use that this description lacks">Fill from the nodes</button>{/if}
        <button class="mini danger" onclick={remove}>Remove</button></div>
      <div class="grid2">
        <span class="lab">Name</span><input type="text" value={cur.name ?? ''} placeholder="editor only, e.g. Poker table" onchange={(e) => { const v = e.currentTarget.value.trim(); ed((p) => { p.name = v || undefined }) }} />
        <span class="lab">Notes</span><textarea rows="2" value={cur.notes ?? ''} placeholder="what it does, for you and other authors" onchange={(e) => { const v = e.currentTarget.value.trim(); ed((p) => { p.notes = v || undefined }) }}></textarea>
      </div>

      <div class="sect2">Args <span class="muted">what it reads from its run() map</span><button class="mini" onclick={() => ed((p) => p.args.push({ key: '' }))}>+ arg</button></div>
      {#if cur.args.length}
        <div class="tbl args"><span class="th">key</span><span class="th">values it takes (comma-separated; empty: any)</span><span class="th">default</span><span class="th">meaning</span><span></span>
          {#each cur.args as a, i (i)}
            <input class="mono" class:bad={!!a.key && !PLUGIN_KEY_RE.test(a.key)} type="text" value={a.key} placeholder="action" onchange={(e) => { const v = e.currentTarget.value.trim(); ed((p) => { p.args[i].key = v }) }} />
            <input type="text" value={choicesText(a.choices)} placeholder="sit, call, raise, fold" onchange={(e) => { const v = parseChoices(e.currentTarget.value); ed((p) => { if (v.length) p.args[i].choices = v; else delete p.args[i].choices }) }} />
            <input type="text" value={a.default ?? ''} onchange={(e) => { const v = e.currentTarget.value; ed((p) => { if (v) p.args[i].default = v; else delete p.args[i].default }) }} />
            <input type="text" value={a.help ?? ''} onchange={(e) => { const v = e.currentTarget.value.trim(); ed((p) => { if (v) p.args[i].help = v; else delete p.args[i].help }) }} />
            <button class="mini" onclick={() => ed((p) => { p.args.splice(i, 1) })}>✕</button>
          {/each}
        </div>
      {:else}<p class="f-help">None: it reads nothing from the node.</p>{/if}

      <div class="sect2">Results <span class="muted">the ids it may return: a Plugin node's outputs</span><button class="mini" onclick={() => ed((p) => p.results.push({ id: '' }))}>+ result</button></div>
      {#if cur.results.length}
        <div class="tbl res"><span class="th">id</span><span class="th">meaning</span><span></span>
          {#each cur.results as r, i (i)}
            <input class="mono" class:bad={!!r.id && !PLUGIN_RESULT_RE.test(r.id)} type="text" value={r.id} placeholder="your_turn" onchange={(e) => { const v = e.currentTarget.value.trim(); ed((p) => { p.results[i].id = v }) }} />
            <input type="text" value={r.help ?? ''} onchange={(e) => { const v = e.currentTarget.value.trim(); ed((p) => { if (v) p.results[i].help = v; else delete p.results[i].help }) }} />
            <button class="mini" onclick={() => ed((p) => { p.results.splice(i, 1) })}>✕</button>
          {/each}
        </div>
      {:else}<p class="f-help">None: the node always goes on at its one output.</p>{/if}

      <div class="sect2">Memory it writes <span class="muted">keys the dialog, conditions and visuals read</span><button class="mini" onclick={() => ed((p) => p.writes.push({ key: '$global.' }))}>+ key</button></div>
      {#if cur.writes.length}
        <div class="tbl keys"><span class="th">key</span><span class="th">type</span><span class="th">sample</span><span class="th">meaning</span><span></span>
          {#each cur.writes as k, i (i)}
            <IdInput value={k.key} options={readKeys} width="100%" placeholder="$global.x" onCommit={(v) => ed((p) => { p.writes[i].key = v.trim() })} />
            <select value={k.type ?? ''} onchange={(e) => { const v = e.currentTarget.value; ed((p) => { if (v) p.writes[i].type = v as 'number'; else delete p.writes[i].type }) }}><option value="">—</option><option value="number">number</option><option value="string">text</option><option value="bool">true / false</option></select>
            <input type="text" value={k.sample ?? ''} placeholder="a value for previews" onchange={(e) => { const v = e.currentTarget.value; ed((p) => { if (v !== '') p.writes[i].sample = v; else delete p.writes[i].sample }) }} />
            <input type="text" value={k.help ?? ''} onchange={(e) => { const v = e.currentTarget.value.trim(); ed((p) => { if (v) p.writes[i].help = v; else delete p.writes[i].help }) }} />
            <button class="mini" onclick={() => ed((p) => { p.writes.splice(i, 1) })}>✕</button>
          {/each}
        </div>
        <p class="f-help">Where a node runs it, these keys count as set (no "nothing sets it" in Problems). The samples fill the Visuals page's preview values and the dialog mock-up where nothing in the editor sets the key.</p>
      {:else}<p class="f-help">None listed. A key the plugin writes that a visual or a condition reads: add it here so the editor knows it is set.</p>{/if}
      {#if unsetKeys.length}
        <div class="unset">
          <span class="row"><button class="mini" onclick={() => (showUnset = !showUnset)}>{showUnset ? "▾" : "▸"} {unsetKeys.length} key{unsetKeys.length === 1 ? " is" : "s are"} read but nothing sets {unsetKeys.length === 1 ? "it" : "them"}</button>{#if showUnset}<button class="mini" onclick={() => addKeys(unsetKeys)} title="Add them all to what this plugin writes, with the samples the visuals' scenarios have">+ all</button>{/if}</span>
          {#if showUnset}{#each unsetKeys as k (k.key)}<span class="row small"><button class="mini" onclick={() => addKeys([k])}>+</button><span class="mono">{k.key}</span><span class="muted">{k.sample !== undefined ? `= ${String(k.sample)}` : ""} · read by {k.where}</span></span>{/each}{/if}
        </div>
      {/if}

      <div class="sect2">Run by</div>
      {#if callsOf.length}
        <ul class="users">{#each callsOf as c, i (i)}<li>{#if c.quest}<button class="linkish" onclick={() => { app.go('quests', c.quest); if (c.node) app.selected.questNode = c.node }}>{c.where}</button>{:else}{c.where}{/if}</li>{/each}</ul>
      {:else}<p class="muted small">No node runs it yet: add a Plugin node to a quest and pick it.</p>{/if}
    {:else}
      <p class="muted">Describe a plugin: pick one under "Not described", or type a class name.</p>
    {/if}
  </div>
</div>

<style>
  .split { display: grid; grid-template-columns: 260px 1fr; min-height: 0; height: 100%; }
  .side { background: var(--panel); border-right: 1px solid var(--border); overflow: auto; }
  .sect { padding: 8px 10px 4px; font-size: 11px; text-transform: uppercase; letter-spacing: .06em; color: var(--muted); display: flex; justify-content: space-between; align-items: center; }
  .sect2 { font-size: 11px; text-transform: uppercase; letter-spacing: .06em; color: var(--muted); margin: 16px 0 4px; display: flex; gap: 8px; align-items: center; }
  .sect2 .muted, .sect2 button { text-transform: none; letter-spacing: 0; }
  .list { list-style: none; margin: 0; padding: 0 4px; }
  .list li.on { background: #1f2a38; outline: 1px solid var(--accent-2); border-radius: 4px; }
  .li { width: 100%; text-align: left; border: none; background: none; padding: 4px 8px; display: flex; flex-direction: column; }
  .sub { font-size: 10px; color: var(--muted); }
  .scroll { overflow: auto; min-height: 0; }
  .pad { padding: 10px 14px; }
  .head { display: flex; align-items: center; gap: 8px; margin: 8px 0; }
  .head h3 { margin: 0; font-size: 15px; }
  .spacer { flex: 1; }
  .grid2 { display: grid; grid-template-columns: 70px minmax(0, 520px); gap: 4px 10px; align-items: center; }
  .lab { font-size: 12px; color: var(--muted); }
  .tbl { display: grid; gap: 3px 6px; align-items: center; max-width: 1100px; }
  .tbl.args { grid-template-columns: 140px minmax(0, 1.4fr) 100px minmax(0, 1.6fr) auto; }
  .tbl.res { grid-template-columns: 160px minmax(0, 1fr) auto; max-width: 760px; }
  .tbl.keys { grid-template-columns: 240px 110px 140px minmax(0, 1fr) auto; }
  .tbl.ro { font-size: 12px; }
  .tbl.args3 { grid-template-columns: 140px minmax(0, 1.4fr) 100px minmax(0, 1.6fr); }
  .tbl.res2 { grid-template-columns: 160px minmax(0, 1fr); max-width: 760px; }
  .tbl.keys2 { grid-template-columns: 240px 80px 140px minmax(0, 1fr); }
  .tag { font-size: 11px; padding: 1px 8px; border-radius: 10px; background: var(--panel-2); border: 1px solid var(--border); }
  .th { font-size: 10px; color: var(--muted); }
  .bad { border-color: var(--bad); }
  .mini { padding: 0 6px; font-size: 11px; }
  .small { font-size: 11px; }
  .danger:hover { border-color: var(--bad); color: var(--bad); }
  .users { margin: 0; padding-left: 16px; font-size: 12px; }
  .unset { display: grid; gap: 2px; margin-top: 6px; }
  .row { display: flex; gap: 6px; align-items: center; flex-wrap: wrap; }
  .linkish { border: none; background: none; color: var(--accent); padding: 0; text-align: left; }
  textarea { width: 100%; }
</style>
