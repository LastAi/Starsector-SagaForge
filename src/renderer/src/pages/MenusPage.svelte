<script lang="ts">
  /**
   * #100 (S4 of mods/SagaLib/docs/PRESENTATION.md "Saga Forge: the final list", E5): the mod's
   * special menus, full-screen panels SagaLib opens over the dialog (docs/FORMAT.md "Menus"): an
   * exchange (currency, offers, stock) or a document (pages). A quest opens one with the "Open menu"
   * node. The preview is drawn as SagaLib lays the menu out; "Try it" plays it with a wallet.
   */
  import { app } from '../state/app.svelte'
  import { project } from '../state/project.svelte'
  import { problems } from '../state/problems.svelte'
  import Field from '../ui/Field.svelte'
  import IdInput from '../ui/IdInput.svelte'
  import Modal from '../ui/Modal.svelte'
  import ImageRefInput from '../visuals/ImageRefInput.svelte'
  import MenuPreview from '../menus/MenuPreview.svelte'
  import { blueprintName, itemName, itemOptions, shipName, uniqueIds } from '../menus/names'
  import OpsEditor from '../saga/OpsEditor.svelte'
  import { slug } from '../../../shared/quest'
  import { bpId, bpKind, giftEmpty, giftText, menuLabel, newPageId, pageIdOf, pageKey, pageOps, globalKey, itemEntry, LABEL_PLACEHOLDERS, LABELS_OF, MENU_LABELS, MENU_MAX, MENU_SIZE, menuConditionTemplates, menuUses, newMenu, takeOffer, takenKey, type CurrencyKind, type MenuDef, type MenuLabel, type MenuOffer, type MenuPage, type MenuType, type Wallet } from '../../../shared/menus'

  const m = $derived(project.m)
  const sel = $derived(app.selected.menus ?? null)
  const md = $derived(m?.menus?.find((x) => x.id === sel) ?? null)
  const edM = (fn: (x: MenuDef) => void) => { const id = sel; project.change((mm) => { const x = mm.menus?.find((y) => y.id === id); if (x) fn(x) }) }
  const edO = (i: number, fn: (o: MenuOffer) => void) => edM((x) => { const o = x.offers[i]; if (o) fn(o) })
  const edP = (i: number, fn: (p: MenuPage) => void) => edM((x) => { const p = x.pages[i]; if (p) fn(p) })
  const myProblems = $derived(md ? problems.all.filter((p) => p.ref?.page === 'menus' && p.ref.id === md.id && p.level !== 'info') : [])

  // ---- new menu
  let showNew = $state<MenuType | null>(app.smokeModal === 'new' ? 'exchange' : null)
  let newName = $state('')
  const newId = $derived(newName.trim() ? project.prefix + slug(newName).replace(new RegExp(`^${project.prefix}`), '') : '')
  let copying = $state(false)
  function create() {
    const id = newId
    if (!id || !m || !showNew) return
    if (m.menus?.some((x) => x.id === id)) { app.error = `A menu "${id}" exists already.`; return }
    const from = copying ? md : null
    const made: MenuDef = from ? { ...JSON.parse(JSON.stringify($state.snapshot(from))), id, title: newName.trim(), inactive: undefined } : { ...newMenu(id, showNew), title: newName.trim() }
    project.change((mm) => { mm.menus = [...(mm.menus ?? []), made] })
    showNew = null
    copying = false
    newName = ''
    app.selected.menus = id
  }
  function remove() {
    if (!md) return
    const uses = menuUses(m?.quests ?? [], md.id)
    if (!confirm(`Delete the menu "${md.title || md.id}"?${uses.length ? ` ${uses.length} Open menu node${uses.length === 1 ? '' : 's'} use${uses.length === 1 ? 's' : ''} it (Problems will report them).` : ''}`)) return
    const id = md.id
    project.change((mm) => { mm.menus = (mm.menus ?? []).filter((x) => x.id !== id) })
    app.selected.menus = null
  }

  // ---- offers and pages
  let openOffer = $state<number | null>(null)
  function addOffer() {
    if (!md) return
    const taken = new Set(md.offers.map((o) => o.id))
    let id = 'offer'
    for (let k = 2; taken.has(id); k++) id = `offer${k}`
    edM((x) => { x.offers.push({ id, name: 'New offer', price: 1 }) })
    openOffer = md.offers.length
  }
  const move = <T,>(list: T[], i: number, d: number) => { const j = i + d; if (j < 0 || j >= list.length) return; const [x] = list.splice(i, 1); list.splice(j, 0, x) }
  const OFFER_ID = /^[a-z0-9_]+$/

  // ---- preview: Try it (a wallet of its own, nothing saved)
  let trying = $state(false)
  let purse = $state(10)
  let everyItem = $state(true)
  let tried = $state<Record<string, number>>({})
  let got = $state<string[]>([])
  let tick = $state(0)
  let page = $state(0)
  $effect(() => { void sel; trying = false; page = 0; tried = {}; got = []; gifts = {} })
  const wallet: Wallet = {
    currency: () => purse,
    addCurrency: (d) => { purse += d },
    items: (id) => (everyItem ? 9999 : tried[`item:${id}`] ?? 0),
    changeItems: (id, q) => { tried[`item:${id}`] = (tried[`item:${id}`] ?? 0) + q; got = [...got, `${q > 0 ? 'Gained' : 'Lost'} ${Math.abs(q)} × ${itemName(id)}`] },
    addShip: (v) => { got = [...got, `Gained ${shipName(v)}`] },
    addBlueprint: (k, id) => { got = [...got, `Gained ${blueprintName(k, id)}`] },
    taken: (k) => tried[k] ?? 0,
    setTaken: (k, n) => { tried[k] = n }
  }
  function take(o: MenuOffer) { if (md && takeOffer(md, o, wallet)) tick++ }
  // #100: a document in Try it: gifts taken (by page), lines of what it gave
  let gifts = $state<Record<number, boolean>>({})
  const tryDoc = {
    got: (pi: number) => !!gifts[pi],
    take: (pi: number) => {
      const g = md?.pages[pi]?.gift
      if (!md || !g || giftEmpty(g) || gifts[pi]) return
      gifts[pi] = true
      got = [...got, `Gained ${giftText(g, { item: itemName, ship: shipName, blueprint: blueprintName })}`]
      tick++
    },
    seen: (pi: number) => { const pg = md?.pages[pi]; if (pg?.gift?.how === 'read') tryDoc.take(pi); if (pg?.read?.length && !gifts[-1 - pi]) { gifts[-1 - pi] = true; got = [...got, `Page ${pi + 1} read: its ${pg.read.length} step${pg.read.length === 1 ? '' : 's'} run (in game)`] } }
  }
  // blueprints: the kind picked for the next one, and its ids
  let bpPick = $state<'ship' | 'weapon' | 'fighter'>('ship')
  const bpOptions = (k: string) => uniqueIds(k === 'ship' ? (app.index?.hulls ?? []).map((h) => ({ id: h.id, name: h.name, definedBy: h.definedBy })) : k === 'weapon' ? (app.index?.weapons ?? []).map((w) => ({ id: w.id, name: w.name, definedBy: w.definedBy })) : (app.index?.wings ?? []).map((w) => ({ id: w.id, name: w.name, definedBy: w.definedBy })))

  const kindHelp: Record<CurrencyKind, string> = {
    credits: "The player's credits.",
    item: 'A commodity or special item in the cargo (e.g. a token item of the mod).',
    variable: 'A number in memory, $global.<name>: your own currency (scrip, tokens). Set or add to it in rules (Action › Set or Add to a number).'
  }
</script>

{#snippet bpList(help: string, list: string[] | undefined, set: (l: string[]) => void)}
  <Field label="Blueprints" {help}>
    <div class="chips">
      {#each list ?? [] as b, k (k)}<span class="chip">{blueprintName(bpKind(b), bpId(b))}<span class="muted small">{bpKind(b)}</span><button class="x" onclick={() => set((list ?? []).filter((_, j) => j !== k))}>✕</button></span>{/each}
      <select class="kind" bind:value={bpPick}><option value="ship">ship</option><option value="weapon">weapon</option><option value="fighter">fighter</option></select>
      <IdInput value="" options={bpOptions(bpPick)} strict width="200px" placeholder="+ blueprint" clearOnCommit onCommit={(v) => { if (v) set([...(list ?? []), `${bpPick}:${v}`]) }} />
    </div>
  </Field>
{/snippet}

{#snippet itemList(label: string, help: string, list: string[] | undefined, set: (l: string[]) => void)}
  <Field {label} {help}>
    <div class="chips">
      {#each list ?? [] as it, k (k)}
        {@const [id, q] = itemEntry(it)}
        <span class="chip"><input type="number" min="1" class="qty" value={q} onchange={(e) => { const n = Math.max(1, Math.round(Number(e.currentTarget.value) || 1)); const l = [...(list ?? [])]; l[k] = `${id}:${n}`; set(l) }} /> × <span title={id}>{itemName(id)}</span><button class="x" onclick={() => set((list ?? []).filter((_, j) => j !== k))}>✕</button></span>
      {/each}
      <IdInput value="" options={itemOptions()} width="200px" placeholder="+ item" clearOnCommit onCommit={(v) => { if (v) set([...(list ?? []), `${v}:1`]) }} />
    </div>
  </Field>
{/snippet}

<div class="page">
  <aside class="left">
    <div class="sect">Menus <span><button onclick={() => (showNew = 'exchange')} disabled={!m}>+ Exchange</button> <button onclick={() => (showNew = 'document')} disabled={!m}>+ Document</button></span></div>
    <ul class="list">
      {#each m?.menus ?? [] as x (x.id)}
        <li class:on={sel === x.id} class:inactive={x.inactive}><button class="li" onclick={() => (app.selected.menus = x.id)}>{x.title || x.id}{#if x.inactive} <span class="muted">[Inactive]</span>{/if}<span class="sub">{x.type === 'exchange' ? `${x.offers.length} offer${x.offers.length === 1 ? '' : 's'}` : `${x.pages.length} page${x.pages.length === 1 ? '' : 's'}`}</span></button></li>
      {:else}<li class="muted small pad">None yet.</li>{/each}
    </ul>
    <p class="muted small pad">A menu opens over the dialog as a full-screen panel (SagaLib 1.5): an <b>exchange</b> trades offers for a currency, a <b>document</b> shows pages (a log, a letter, a datapad). Open one from a quest with the <b>Open menu</b> node.</p>
  </aside>

  <section class="main">
    {#if md}
      {@const uses = menuUses(m?.quests ?? [], md.id)}
      <div class="head"><h2>{md.title || md.id}</h2><span class="mono muted">{md.id}</span><span class="muted small">{md.type}</span>{#if md.inactive}<span class="muted small">[Inactive]</span>{/if}<span class="spacer"></span>
        <label class="chk" title="Planned but not ready: not exported, so not in the game; an Open menu node that uses it is flagged in Problems."><input type="checkbox" checked={!!md.inactive} onchange={(e) => { const v = e.currentTarget.checked; edM((x) => { if (v) x.inactive = true; else delete x.inactive }) }} /> Inactive</label>
        <button class="mini" onclick={() => { copying = true; newName = `${md.title || md.id} copy`; showNew = md.type }}>Copy…</button>
        <button class="mini danger" onclick={remove}>Delete</button></div>
      {#each myProblems as p, i (i)}<div class="prob {p.level}">{p.message}</div>{/each}
      <div class="cols">
        <div class="form">
          <div class="grid2">
            <Field label="Title" for="mn-t" help="At the top of the menu. Takes $tokens.">
              <input id="mn-t" type="text" value={md.title} onchange={(e) => { const v = e.currentTarget.value; edM((x) => { x.title = v }) }} />
            </Field>
            {#if md.type === 'exchange'}
              <Field label="Text" for="mn-x" help="Under the picture, left of the offers. Takes $tokens.">
                <textarea id="mn-x" rows="3" value={md.text ?? ''} onchange={(e) => { const v = e.currentTarget.value; edM((x) => { x.text = v || undefined }) }}></textarea>
              </Field>
              <Field label="Picture" help="Left of the offers (36 % of the width): an image, a crop, a portrait, an item's icon, or one of the mod's visuals (it keeps its frame, layers and animation).">
                <ImageRefInput value={md.image ?? ''} visuals onChange={(v) => edM((x) => { x.image = v || undefined })} />
              </Field>
            {/if}
            <Field label="Size" help="The panel in game pixels (SagaLib's default 1000 × 650). The smallest screen the game runs on fits about {MENU_MAX.width} × {MENU_MAX.height}.">
              <span class="row"><input type="number" min="400" max={MENU_MAX.width} step="10" class="num" value={md.width ?? MENU_SIZE.width} onchange={(e) => { const v = Math.round(Number(e.currentTarget.value) || MENU_SIZE.width); edM((x) => { x.width = v === MENU_SIZE.width ? undefined : v }) }} /> × <input type="number" min="300" max={MENU_MAX.height} step="10" class="num" value={md.height ?? MENU_SIZE.height} onchange={(e) => { const v = Math.round(Number(e.currentTarget.value) || MENU_SIZE.height); edM((x) => { x.height = v === MENU_SIZE.height ? undefined : v }) }} /></span>
            </Field>
          </div>

          {#if md.type === 'exchange'}
            {@const cur = md.currency ?? { kind: 'credits' as CurrencyKind }}
            <div class="sect2">Currency</div>
            <div class="grid2">
              <Field label="Paid in" for="mn-ck" help={kindHelp[cur.kind]}>
                <select id="mn-ck" value={cur.kind} onchange={(e) => { const k = e.currentTarget.value as CurrencyKind; edM((x) => { x.currency = { kind: k, ...(k === 'variable' ? { id: globalKey(`${project.prefix}${slug(x.title || 'scrip')}`), name: 'scrip' } : {}) } }) }}>
                  <option value="credits">credits</option><option value="item">an item</option><option value="variable">a number in memory (own currency)</option>
                </select>
              </Field>
              {#if cur.kind === 'item'}
                <Field label="Item" help="The commodity or special item that is the money.">
                  <IdInput value={cur.id ?? ''} options={itemOptions()} strict onCommit={(v) => edM((x) => { x.currency = { ...cur, id: v } })} />
                </Field>
              {:else if cur.kind === 'variable'}
                <Field label="Memory key" for="mn-cv" help="A $global number; SagaLib reads and changes it. Give the player some in rules (an Action before the menu opens).">
                  <input id="mn-cv" type="text" class="mono" value={cur.id ?? ''} onchange={(e) => { const v = globalKey(e.currentTarget.value); edM((x) => { x.currency = { ...cur, id: v } }) }} />
                </Field>
              {/if}
              {#if cur.kind !== 'credits'}
                <Field label="Name" for="mn-cn" help="How the menu names it: &quot;You have 3 scrip&quot;, &quot;Costs 2 scrip&quot;.">
                  <input id="mn-cn" type="text" value={cur.name ?? ''} placeholder={cur.id} onchange={(e) => { const v = e.currentTarget.value.trim(); edM((x) => { x.currency = { ...cur, name: v || undefined } }) }} />
                </Field>
              {/if}
            </div>

            <div class="sect2">Offers <button class="mini" onclick={addOffer}>+ Offer</button></div>
            <table class="t">
              <thead><tr><th>Offer</th><th title="Currency it costs">Price</th><th title="Times it can be taken per playthrough (empty: no limit)">Stock</th><th>Gives</th><th></th></tr></thead>
              <tbody>
                {#each md.offers as o, i (i)}
                  <tr class:open={openOffer === i}>
                    <td><button class="linkish" onclick={() => (openOffer = openOffer === i ? null : i)}>{openOffer === i ? '▾' : '▸'} {o.name || o.id}</button> <span class="mono muted small">{o.id}</span></td>
                    <td><input type="number" min="0" class="num" value={o.price ?? 0} onchange={(e) => { const v = Math.max(0, Math.round(Number(e.currentTarget.value) || 0)); edO(i, (x) => { x.price = v || undefined }) }} /></td>
                    <td><input type="number" min="0" class="num" value={o.stock ?? ''} placeholder="∞" onchange={(e) => { const v = Math.max(0, Math.round(Number(e.currentTarget.value) || 0)); edO(i, (x) => { x.stock = v || undefined }) }} /></td>
                    <td class="small">{[...(o.give ?? []).map((g) => { const [id, q] = itemEntry(g); return `${q} × ${itemName(id)}` }), ...(o.blueprints ?? []).map((b) => blueprintName(bpKind(b), bpId(b))), ...(o.ships ?? []).map(shipName), ...((o.gain ?? 0) > 0 ? [`${o.gain} ${md.currency?.name || 'currency'}`] : [])].join(', ') || '—'}</td>
                    <td class="nowrap"><button class="mini" title="Up" onclick={() => edM((x) => move(x.offers, i, -1))}>↑</button><button class="mini" title="Down" onclick={() => edM((x) => move(x.offers, i, 1))}>↓</button><button class="mini" onclick={() => { edM((x) => { x.offers.splice(i, 1) }); openOffer = null }}>✕</button></td>
                  </tr>
                  {#if openOffer === i}
                    <tr class="detail"><td colspan="5">
                      <div class="grid2">
                        <Field label="Id" for="of-id" help="Letters, digits and _: counted in $global.sagaforge_menu_{md.id}_&lt;id&gt;_taken. Changing it after release resets the stock in existing saves.">
                          <input id="of-id" type="text" class="mono" value={o.id} onchange={(e) => { const v = e.currentTarget.value.trim().toLowerCase(); if (!OFFER_ID.test(v) || md.offers.some((x, j) => j !== i && x.id === v)) { app.error = `"${v}" can't be this offer's id: use letters, digits and _, unique in the menu.`; e.currentTarget.value = o.id; return } edO(i, (x) => { x.id = v }) }} />
                        </Field>
                        <Field label="Name" for="of-n" help="In yellow, the offer's first line. Takes $tokens.">
                          <input id="of-n" type="text" value={o.name} onchange={(e) => { const v = e.currentTarget.value; edO(i, (x) => { x.name = v }) }} />
                        </Field>
                        <Field label="Text" for="of-t" help="Under the name. Takes $tokens.">
                          <input id="of-t" type="text" value={o.text ?? ''} onchange={(e) => { const v = e.currentTarget.value; edO(i, (x) => { x.text = v || undefined }) }} />
                        </Field>
                        <Field label="Icon" help="48 × 48 beside the offer. Empty: the first item's icon, the blueprint's, or the first ship's sprite.">
                          <ImageRefInput value={o.image ?? ''} visuals onChange={(v) => edO(i, (x) => { x.image = v || undefined })} />
                        </Field>
                        {@render itemList('Also costs', 'Items it takes from the cargo, besides the price (a "redeem" offer takes only items).', o.cost, (l) => edO(i, (x) => { x.cost = l.length ? l : undefined }))}
                        {@render itemList('Gives items', 'Items it puts in the cargo (with vanilla\'s "Gained" line in the dialog under the menu).', o.give, (l) => edO(i, (x) => { x.give = l.length ? l : undefined }))}
                        {@render bpList("Vanilla's blueprint items (as found in salvage) it puts in the cargo: the player learns them by using the item. Give it a stock of 1 to sell a blueprint once.", o.blueprints, (l) => edO(i, (x) => { x.blueprints = l.length ? l : undefined }))}
                        <Field label="Gives ships" help="Ship variants added to the fleet.">
                          <div class="chips">{#each o.ships ?? [] as v, k (k)}<span class="chip">{shipName(v)}<button class="x" onclick={() => edO(i, (x) => { x.ships = (x.ships ?? []).filter((_, j) => j !== k); if (!x.ships.length) x.ships = undefined })}>✕</button></span>{/each}
                            <IdInput value="" options={uniqueIds((app.index?.variants ?? []).map((v) => ({ id: v.id, name: shipName(v.id), definedBy: v.definedBy })))} strict width="200px" placeholder="+ variant" clearOnCommit onCommit={(v) => { if (v) edO(i, (x) => { x.ships = [...(x.ships ?? []), v] }) }} /></div>
                        </Field>
                        <Field label="Gives currency" for="of-g" help="Currency it gives: a &quot;redeem&quot; offer (hand in items for scrip).">
                          <input id="of-g" type="number" min="0" class="num" value={o.gain ?? 0} onchange={(e) => { const v = Math.max(0, Math.round(Number(e.currentTarget.value) || 0)); edO(i, (x) => { x.gain = v || undefined }) }} />
                        </Field>
                      </div>
                    </td></tr>
                  {/if}
                {:else}<tr><td colspan="5" class="muted small">No offers yet.</td></tr>{/each}
              </tbody>
            </table>
          {:else}
            <div class="sect2">Pages <button class="mini" onclick={() => edM((x) => { x.pages.push({ id: newPageId(x), title: `Page ${x.pages.length + 1}`, text: '' }) })}>+ Page</button></div>
            {#each md.pages as p, i (i)}
              <div class="pagebox">
                <div class="pghead"><b>Page {i + 1}</b><span class="spacer"></span><button class="mini" onclick={() => (page = i)}>Show</button><button class="mini" title="Up" onclick={() => edM((x) => move(x.pages, i, -1))}>↑</button><button class="mini" title="Down" onclick={() => edM((x) => move(x.pages, i, 1))}>↓</button><button class="mini" onclick={() => edM((x) => { x.pages.splice(i, 1) })}>✕</button></div>
                <div class="grid2">
                  <Field label="Title" for="pg-t{i}" help="Above the page's text, in the title font. Takes $tokens.">
                    <input id="pg-t{i}" type="text" value={p.title ?? ''} onfocus={() => (page = i)} onchange={(e) => { const v = e.currentTarget.value; edP(i, (x) => { x.title = v }) }} />
                  </Field>
                  <Field label="Picture" help="Left of the text (42 % of the width). Empty: the text takes the whole width.">
                    <ImageRefInput value={p.image ?? ''} visuals onChange={(v) => edP(i, (x) => { x.image = v || undefined })} />
                  </Field>
                  <Field label="Text" for="pg-x{i}" help="A blank line starts a new paragraph. Takes $tokens. Long text scrolls.">
                    <textarea id="pg-x{i}" rows="5" value={p.text ?? ''} onfocus={() => (page = i)} onchange={(e) => { const v = e.currentTarget.value; edP(i, (x) => { x.text = v }) }}></textarea>
                  </Field>
                  <Field label="Id" for="pg-id{i}" help="Names the page in its memory ({pageKey(md.id, pageIdOf(md, i), 'read')}, …_gift) and in translations. Needed once the page gives something or runs steps; don't change it after release.">
                    <input id="pg-id{i}" type="text" class="mono" value={p.id ?? ''} placeholder={String(i + 1)} onchange={(e) => { const v = e.currentTarget.value.trim().toLowerCase(); edP(i, (x) => { x.id = v || undefined }) }} />
                  </Field>
                </div>
                <!-- #100: what the page gives (once per playthrough) and the steps it runs when first read -->
                {#if p.gift}
                  {@const g = p.gift}
                  <div class="sub">Gives <span class="muted small">once per playthrough</span><button class="mini" onclick={() => edP(i, (x) => { delete x.gift })}>Remove</button></div>
                  <div class="grid2">
                    <Field label="How" for="pg-how{i}" help="A button on the page the player presses (they see what it holds first), or given the first time the page is shown (a &quot;Recovered: …&quot; line on the page after).">
                      <select id="pg-how{i}" value={g.how ?? 'button'} onchange={(e) => { const v = e.currentTarget.value as 'button' | 'read'; edP(i, (x) => { if (x.gift) x.gift.how = v === 'read' ? 'read' : undefined }) }}><option value="button">a button on the page</option><option value="read">when the page is first read</option></select>
                    </Field>
                    {#if (g.how ?? 'button') === 'button'}
                      <Field label="Button" for="pg-btn{i}" help="The button's words. Empty: the menu's &quot;Extract&quot; (Button texts).">
                        <input id="pg-btn{i}" type="text" value={g.button ?? ''} placeholder={menuLabel(md, 'extract')} onchange={(e) => { const v = e.currentTarget.value.trim(); edP(i, (x) => { if (x.gift) x.gift.button = v || undefined }) }} />
                      </Field>
                      <Field label="Once taken" for="pg-tkn{i}" help="The button's words after taking it (greyed). Empty: the menu's &quot;Extracted&quot;.">
                        <input id="pg-tkn{i}" type="text" value={g.taken ?? ''} placeholder={menuLabel(md, 'extracted')} onchange={(e) => { const v = e.currentTarget.value.trim(); edP(i, (x) => { if (x.gift) x.gift.taken = v || undefined }) }} />
                      </Field>
                    {/if}
                    {@render bpList("Vanilla's blueprint items (as found in salvage): the player learns them by using the item.", g.blueprints, (l) => edP(i, (x) => { if (x.gift) x.gift.blueprints = l.length ? l : undefined }))}
                    {@render itemList('Items', 'Items it puts in the cargo.', g.items, (l) => edP(i, (x) => { if (x.gift) x.gift.items = l.length ? l : undefined }))}
                    <Field label="Ships" help="Ship variants added to the fleet.">
                      <div class="chips">{#each g.ships ?? [] as v, k (k)}<span class="chip">{shipName(v)}<button class="x" onclick={() => edP(i, (x) => { if (x.gift) x.gift.ships = (x.gift.ships ?? []).filter((_, j) => j !== k) })}>✕</button></span>{/each}
                        <IdInput value="" options={uniqueIds((app.index?.variants ?? []).map((v) => ({ id: v.id, name: shipName(v.id), definedBy: v.definedBy })))} strict width="200px" placeholder="+ variant" clearOnCommit onCommit={(v) => { if (v) edP(i, (x) => { if (x.gift) x.gift.ships = [...(x.gift.ships ?? []), v] }) }} /></div>
                    </Field>
                    <Field label="Credits" for="pg-cr{i}" help="Credits it gives.">
                      <input id="pg-cr{i}" type="number" min="0" class="num" value={g.credits ?? 0} onchange={(e) => { const v = Math.max(0, Math.round(Number(e.currentTarget.value) || 0)); edP(i, (x) => { if (x.gift) x.gift.credits = v || undefined }) }} />
                    </Field>
                  </div>
                {/if}
                {#if p.read}
                  <div class="sub">When first read <span class="muted small">once per playthrough, while the menu is open</span><button class="mini" onclick={() => edP(i, (x) => { delete x.read })}>Remove</button></div>
                  <p class="muted small">SagaLib runs these when the page is first shown: start a quest (its journal entry is the intel), set a flag, place an object (the treasure site), reputation, items… Their "Gained" lines show in the dialog under the menu. To say something or offer options, use a flag and branch after the menu closes.</p>
                  <OpsEditor ops={p.read} allowed={pageOps()} label="When first read" edit={(fn) => edP(i, (x) => { x.read ??= []; fn(x.read) })} />
                {/if}
                <div class="adds">
                  {#if !p.gift}<button class="mini" onclick={() => edP(i, (x) => { x.gift = {}; x.id ??= newPageId(md) })}>+ Gives something</button>{/if}
                  {#if !p.read}<button class="mini" onclick={() => edP(i, (x) => { x.read = []; x.id ??= newPageId(md) })}>+ When first read…</button>{/if}
                </div>
              </div>
            {:else}<p class="muted small">No pages yet.</p>{/each}
          {/if}

          <details class="labels">
            <summary>Button texts <span class="muted small">({LABELS_OF[md.type].filter((k) => md.labels?.[k]?.trim()).length} changed)</span></summary>
            <p class="muted small">The menu's own words. Empty: SagaLib's. A translation translates these too (the export writes them all when the mod is translatable). Keep the words in braces: they are filled in.</p>
            <div class="grid2">
              {#each LABELS_OF[md.type] as k (k)}
                <Field label={k} for="lb-{k}" help={`Default: "${MENU_LABELS[k]}"${LABEL_PLACEHOLDERS[k] ? `; keep ${LABEL_PLACEHOLDERS[k]!.map((x) => `{${x}}`).join(' and ')}` : ''}.`}>
                  <input id="lb-{k}" type="text" value={md.labels?.[k] ?? ''} placeholder={MENU_LABELS[k]} onchange={(e) => { const v = e.currentTarget.value.trim(); edM((x) => { const l = { ...(x.labels ?? {}) } as Record<MenuLabel, string>; if (v) l[k] = v; else delete l[k]; x.labels = Object.keys(l).length ? l : undefined }) }} />
                </Field>
              {/each}
            </div>
          </details>

          <div class="sect2">Notes</div>
          <textarea rows="2" class="notes" value={md.notes ?? ''} placeholder="For you; not exported" onchange={(e) => { const v = e.currentTarget.value; edM((x) => { x.notes = v || undefined }) }}></textarea>

          <div class="sect2">Opened by</div>
          {#if uses.length}<div>{#each uses as u, i (`${u.quest}/${u.node}`)}{i ? ', ' : ''}<button class="linkish" onclick={() => { app.go('quests', u.quest) }}>{m?.quests.find((q) => q.id === u.quest)?.title || u.quest} › {u.node}</button>{/each}</div>
          {:else}<p class="muted small">No quest opens it yet: add an <b>Open menu</b> node to a quest or conversation (Quests page).</p>{/if}
          <details class="labels">
            <summary>Conditions for what follows</summary>
            <p class="muted small">After the menu closes, the dialog's memory has <span class="mono">$sagaforge_menu_taken</span> (offers taken this visit) for that step; each offer's count over the playthrough is kept in <span class="mono">{takenKey(md.id, '<offer>')}</span>. These are in the condition templates of Branch nodes and options.</p>
            <ul class="small mono">{#each menuConditionTemplates(md) as t, i (i)}<li>{t.line} <span class="muted">— {t.label}</span></li>{/each}</ul>
          </details>
        </div>

        <div class="preview">
          <div class="pvhead">
            <span class="muted small">Preview (as SagaLib lays it out)</span><span class="spacer"></span>
            <label class="chk small" title="Play the menu: take offers or a page's gift (nothing is saved)"><input type="checkbox" bind:checked={trying} onchange={() => { tried = {}; got = []; gifts = {}; tick++ }} /> Try it</label>
            {#if md.type === 'exchange'}
              {#if trying}
                <label class="small">wallet <input type="number" class="num" bind:value={purse} onchange={() => tick++} /></label>
                <label class="chk small" title="Off: the cargo starts empty (offers that cost items show Missing items)"><input type="checkbox" bind:checked={everyItem} onchange={() => tick++} /> has the items</label>
                <button class="mini" onclick={() => { tried = {}; got = []; purse = 10; tick++ }}>Reset</button>
              {/if}
            {/if}
          </div>
          <MenuPreview menu={md} width={560} wallet={trying ? wallet : null} {tick} bind:page onTake={take} onClose={() => { trying = false }} doc={trying && md.type === 'document' ? tryDoc : null} />
          {#if trying && got.length}<div class="got small">{#each got.slice(-6) as g, i (i)}<div class:good={g.startsWith('Gained')} class:bad={g.startsWith('Lost')}>{g}</div>{/each}</div>{/if}
          <p class="muted small">Fonts and spacing are approximate; sizes and the layout follow SagaLib's menu. {md.type === 'exchange' ? 'Without Try it, buttons show what a first visit with an empty wallet shows.' : 'Previous / Next and the arrow keys turn the pages in game; Escape closes.'}</p>
        </div>
      </div>
    {:else}
      <div class="center muted">Pick a menu, or make an exchange or a document.</div>
    {/if}
  </section>
</div>

{#if showNew}
  <Modal title={copying && md ? `Copy of ${md.title || md.id}` : showNew === 'exchange' ? 'New exchange' : 'New document'} onClose={() => { showNew = null; copying = false }}>
    <div class="grid2 modal">
      <Field label="Title" for="nm-n" help="At the top of the menu; the id is made from it with the mod's prefix."><input id="nm-n" type="text" bind:value={newName} placeholder={showNew === 'exchange' ? 'e.g. Station Exchange' : 'e.g. Recovered log'} /></Field>
      <Field label="Id" help="Open menu nodes refer to it by id; it names the export file."><span class="mono">{newId || '—'}</span></Field>
    </div>
    {#snippet actions()}<button onclick={() => { showNew = null; copying = false }}>Cancel</button><button class="primary" disabled={!newId} onclick={create}>{copying ? 'Copy' : 'Create'}</button>{/snippet}
  </Modal>
{/if}

<style>
  .page { display: grid; grid-template-columns: 240px minmax(0, 1fr); height: 100%; min-height: 0; }
  .left { background: var(--panel); overflow: auto; border-right: 1px solid var(--border); }
  .main { overflow: auto; padding: 12px 16px; }
  .sect { padding: 8px 10px 4px; font-size: 11px; text-transform: uppercase; letter-spacing: .06em; color: var(--muted); display: flex; flex-wrap: wrap; gap: 4px; justify-content: space-between; align-items: center; }
  .sect button { padding: 1px 6px; font-size: 11px; text-transform: none; white-space: nowrap; }
  .sect2 { font-size: 11px; text-transform: uppercase; letter-spacing: .06em; color: var(--muted); margin: 14px 0 4px; display: flex; gap: 10px; align-items: center; }
  .sect2 button { text-transform: none; }
  .list { list-style: none; margin: 0; padding: 0 4px; }
  .list li.on { background: #1f2a38; outline: 1px solid var(--accent-2); border-radius: 4px; }
  .list li.inactive { opacity: .5; }
  .li { display: flex; gap: 6px; width: 100%; border: none; background: none; padding: 3px 8px; text-align: left; }
  .li .sub { color: var(--muted); font-size: 11px; margin-left: auto; }
  .pad { padding: 4px 10px; }
  .head { display: flex; align-items: center; gap: 8px; padding: 8px 12px; margin: -12px -16px 10px; border-bottom: 1px solid var(--border); background: var(--panel); }
  .head h2 { margin: 0; font-size: 15px; }
  .head .chk { display: inline-flex; gap: 4px; align-items: center; font-size: 12px; }
  .spacer { flex: 1; }
  .cols { display: flex; gap: 18px; align-items: flex-start; flex-wrap: wrap; }
  .form { flex: 1 1 520px; min-width: 0; max-width: 760px; }
  .preview { flex: 0 0 572px; position: sticky; top: 0; }
  .pvhead { display: flex; gap: 8px; align-items: center; margin-bottom: 4px; }
  .grid2 { display: grid; grid-template-columns: 120px minmax(0, 1fr); gap: 2px 10px; align-items: center; }
  .grid2.modal { width: 440px; }
  .grid2 input:not([type='checkbox']):not(.num):not(.qty), .grid2 select:not(.kind), .grid2 textarea { width: 100%; }
  .num { width: 80px; }
  .qty { width: 46px; }
  .row { display: inline-flex; gap: 6px; align-items: center; }
  table.t { border-collapse: collapse; font-size: 12px; width: 100%; }
  table.t th { text-align: left; color: var(--muted); font-weight: normal; border-bottom: 1px solid var(--border); padding: 4px 6px; }
  table.t td { border-bottom: 1px solid #1e242c; padding: 3px 6px; vertical-align: middle; }
  tr.detail td { background: #151a21; padding: 6px 10px 10px; }
  .nowrap { white-space: nowrap; }
  .chips { display: flex; flex-wrap: wrap; gap: 4px; align-items: center; }
  .chip { display: inline-flex; gap: 4px; align-items: center; border: 1px solid var(--border); border-radius: 10px; padding: 1px 6px; font-size: 12px; }
  .chip .x { border: none; background: none; padding: 0 2px; color: var(--muted); }
  .pagebox { border: 1px solid var(--border); border-radius: 6px; padding: 6px 10px; margin-bottom: 8px; background: #161a20; }
  .pghead { display: flex; gap: 4px; align-items: center; margin-bottom: 4px; }
  .labels { margin-top: 12px; }
  .sub { font-size: 11px; text-transform: uppercase; letter-spacing: .05em; color: var(--muted); margin: 8px 0 2px; display: flex; gap: 8px; align-items: center; }
  .sub button { text-transform: none; margin-left: auto; }
  .adds { display: flex; gap: 6px; margin-top: 6px; }
  .labels summary { cursor: pointer; font-size: 12px; color: var(--muted); }
  .notes { width: 100%; max-width: 760px; }
  .prob { font-size: 12px; padding: 3px 8px; border-radius: 4px; margin-bottom: 4px; }
  .prob.error { background: #2a1414; color: var(--bad); }
  .prob.warning { background: #2a1f10; color: var(--warn); }
  .prob.info { color: var(--muted); }
  .got { margin-top: 6px; }
  .good { color: var(--good); }
  .bad { color: var(--bad); }
  .center { display: grid; place-items: center; height: 100%; }
  .mini { padding: 0 8px; font-size: 11px; }
  .danger:hover { border-color: var(--bad); color: var(--bad); }
  .linkish { border: none; background: none; color: var(--accent); padding: 0; text-align: left; }
  .chk { display: inline-flex; gap: 4px; align-items: center; }
  .small { font-size: 12px; }
</style>
