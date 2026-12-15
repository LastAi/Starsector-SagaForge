<script lang="ts">
  /**
   * #100: a menu as SagaLib draws it (ui/MenuPanel.java): the title and the balance on top; an
   * exchange's picture and text on the left (36 %) and its offers on the right (icon 48, name, text,
   * the grey "Costs … for …" line, the button with its reason); a document's picture (42 %) and the
   * page's title and paragraphs; Close (and Previous / Next / "Page n of m") at the bottom.
   *
   * With a wallet it plays (Play mode, the page's "Try it"): Take buttons take offers through it.
   */
  import { images } from '../state/app.svelte'
  import { project } from '../state/project.svelte'
  import { refPath } from '../visuals/refs'
  import VisualCanvas from '../visuals/VisualCanvas.svelte'
  import { bpKind, currencyName, giftEmpty, giftText, itemEntry, menuLabel, MENU_SIZE, offerBlocked, offerLeft, offerLine, paragraphsOf, takeLabel, type MenuDef, type MenuOffer, type Wallet } from '../../../shared/menus'
  import { blueprintName, itemName, shipName } from './names'
  import { anyVisual } from '../state/shared.svelte'

  interface Props {
    menu: MenuDef
    /** Display width in CSS pixels; the menu is drawn at its game size and scaled. */
    width?: number
    wallet?: Wallet | null
    /** Fill $tokens (Play); missing = shown as written. */
    fill?: (s: string) => string
    onTake?: (o: MenuOffer) => void
    onClose?: () => void
    /** Bumped by the caller after the wallet changed (redraws counts and reasons). */
    tick?: number
    page?: number
    /**
     * #100: a document's pages in play (Play, Try it): whether a page's gift was taken, take it (its
     * button), and a page shown (its first sight runs its steps and an automatic gift). Missing: the
     * preview shows every gift as not taken yet.
     */
    doc?: { got: (page: number) => boolean; take: (page: number) => void; seen: (page: number) => void } | null
  }
  let { menu, width = 700, wallet = null, fill = (s) => s, onTake, onClose, tick = 0, page = $bindable(0), doc = null }: Props = $props()
  // #100: tell the caller which page is shown (SagaLib runs a page's first-sight steps when it is laid out)
  $effect(() => { if (menu.type === 'document' && doc) doc.seen(Math.max(0, Math.min(page, menu.pages.length - 1))) })
  const giftWords = (g: NonNullable<MenuDef['pages'][number]['gift']>) => giftText(g, { item: itemName, ship: shipName, blueprint: blueprintName })

  const W = $derived(menu.width || MENU_SIZE.width)
  const H = $derived(menu.height || MENU_SIZE.height)
  const scale = $derived(Math.min(1, width / W))
  const PAD = 10, HEADER = 40, FOOTER = 40
  const bodyH = $derived(H - HEADER - FOOTER - 2 * PAD)

  // a preview without a wallet: the player has nothing, nothing was taken (every reason shows as in a first visit with no money)
  const none: Wallet = { currency: () => 0, addCurrency: () => {}, items: () => 0, changeItems: () => {}, addShip: () => {}, addBlueprint: () => {}, taken: () => 0, setTaken: () => {} }
  const w = $derived(wallet ?? none)
  /** Reads `tick` so the wallet's numbers are redrawn after a change the wallet itself doesn't signal. */
  const track = <T,>(_t: unknown, x: T): T => x
  const balance = $derived(track(tick, w.currency()))

  const visualOf = (ref: string | undefined) => (ref ? anyVisual(ref.trim()) : undefined)
  /** The offer's icon: its image, else the first item's icon, the first blueprint's or the first ship's sprite (SagaLib's iconOf). */
  const iconRef = (o: MenuOffer) => o.image?.trim() || (o.give?.length ? `item:${itemEntry(o.give[0])[0]}` : o.blueprints?.length ? `item:${bpKind(o.blueprints[0])}_bp` : o.ships?.length ? `ship:${o.ships[0]}` : '')
  // pictures are loaded by an effect (the template only reads them)
  let urls = $state<Record<string, string | null>>({})
  const wanted = $derived([menu.image, ...menu.offers.map(iconRef), ...menu.pages.map((p) => p.image)].map((r) => r?.trim() ?? '').filter((r) => r && !visualOf(r)))
  $effect(() => {
    for (const r of wanted) {
      if (r in urls) continue
      urls[r] = null
      const p = refPath(r)
      if (p) images.url(p).then((u) => { urls[r] = u ?? null })
    }
  })
  const url = (ref: string | undefined): string | null => { const r = ref?.trim(); return r ? urls[r] ?? null : null }
  const pg = $derived(menu.pages.length ? menu.pages[Math.max(0, Math.min(page, menu.pages.length - 1))] : null)
</script>

{#snippet picture(ref: string | undefined, pw: number, ph: number)}
  {@const vd = visualOf(ref)}
  {#if vd}
    <div class="pic" style="width:{pw}px"><VisualCanvas visual={vd} width={pw} /></div>
  {:else if ref?.trim()}
    {@const u = url(ref)}
    <div class="pic" style="width:{pw}px;height:{ph}px">{#if u}<img src={u} alt={ref} />{:else}<span class="muted small">{ref}</span>{/if}</div>
  {/if}
{/snippet}

<div class="outer" style="width:{W * scale}px;height:{H * scale}px">
  <div class="menu" style="width:{W}px;height:{H}px;transform:scale({scale})">
    <div class="head" style="left:{PAD}px;top:{PAD}px;width:{W - 2 * PAD}px">
      <span class="title">{fill(menu.title || '')}</span>
      {#if menu.type === 'exchange'}
        {@const parts = menuLabel(menu, 'balance', { currency: currencyName(menu) }).split('{amount}')}
        <span class="bal">{parts[0]}<b>{balance.toLocaleString('en-US')}</b>{parts.slice(1).join('')}</span>
      {/if}
    </div>
    {#if menu.type === 'exchange'}
      {@const leftW = (W - 3 * PAD) * 0.36}
      {@const rightW = W - 3 * PAD - leftW}
      <div class="col" style="left:{PAD}px;top:{HEADER + PAD}px;width:{leftW}px;height:{bodyH}px">
        {@render picture(menu.image, leftW, leftW * 0.625)}
        {#if menu.text?.trim()}<p class="para">{fill(menu.text)}</p>{/if}
      </div>
      <div class="col list" style="left:{2 * PAD + leftW}px;top:{HEADER + PAD}px;width:{rightW}px;height:{bodyH}px">
        {#each menu.offers as o (o.id)}
          {@const why = track(tick, offerBlocked(menu, o, w))}
          {@const left = track(tick, offerLeft(menu, o, w))}
          {@const ic = url(iconRef(o))}
          <div class="offer">
            <div class="orow">
              {#if iconRef(o)}<div class="icon">{#if visualOf(o.image)}<VisualCanvas visual={visualOf(o.image)!} width={48} />{:else if ic}<img src={ic} alt="" />{/if}</div>{/if}
              <div class="otext">
                <div class="oname">{fill(o.name || o.id)}</div>
                {#if o.text?.trim()}<div class="para">{fill(o.text)}</div>{/if}
                <div class="grey">{offerLine(menu, o, itemName, shipName, left, blueprintName)}</div>
              </div>
            </div>
            <button class="gbtn" disabled={why !== null || !wallet} title={wallet ? '' : 'Shown as on a first visit with nothing in the wallet; Try it plays the menu'} onclick={() => onTake?.(o)}>{why ?? takeLabel(menu, o)}</button>
          </div>
        {/each}
      </div>
    {:else}
      {@const pic = !!pg?.image?.trim()}
      {@const picW = pic ? (W - 3 * PAD) * 0.42 : 0}
      {#if pic}
        <div class="col" style="left:{PAD}px;top:{HEADER + PAD}px;width:{picW}px;height:{bodyH}px">{@render picture(pg?.image, picW, Math.min(bodyH, picW * 0.625))}</div>
      {/if}
      <div class="col list" style="left:{PAD + (pic ? picW + PAD : 0)}px;top:{HEADER + PAD}px;width:{W - 2 * PAD - (pic ? picW + PAD : 0)}px;height:{bodyH}px">
        {#if pg?.title?.trim()}<div class="ptitle">{fill(pg.title)}</div>{/if}
        {#each paragraphsOf(fill(pg?.text ?? '')) as p, i (i)}<p class="para">{p}</p>{/each}
        {#if pg?.gift && !giftEmpty(pg.gift)}
          {@const pi = Math.max(0, Math.min(page, menu.pages.length - 1))}
          {@const got = track(tick, doc?.got(pi) ?? false)}
          {#if (pg.gift.how ?? 'button') === 'button'}
            <p class="grey gift">{menuLabel(menu, 'holds', { gift: giftWords(pg.gift) })}</p>
            <button class="gbtn" disabled={got || !doc} title={doc ? '' : 'Try it (or Play) takes it'} onclick={() => doc?.take(pi)}>{got ? (pg.gift.taken?.trim() ? fill(pg.gift.taken) : menuLabel(menu, 'extracted')) : (pg.gift.button?.trim() ? fill(pg.gift.button) : menuLabel(menu, 'extract'))}</button>
          {:else if got}
            <p class="grey gift">{menuLabel(menu, 'recovered', { gift: giftWords(pg.gift) })}</p>
          {:else if !doc}
            <p class="grey gift">(given when the page is first read: {giftWords(pg.gift)})</p>
          {/if}
        {/if}
      </div>
    {/if}
    <div class="foot" style="left:{PAD}px;bottom:{PAD}px;width:{W - 2 * PAD}px">
      {#if menu.type === 'document' && menu.pages.length > 1}
        <button class="gbtn" disabled={page <= 0} onclick={() => (page = Math.max(0, page - 1))}>{menuLabel(menu, 'previous')}</button>
        <button class="gbtn" disabled={page >= menu.pages.length - 1} onclick={() => (page = Math.min(menu.pages.length - 1, page + 1))}>{menuLabel(menu, 'next')}</button>
        <span class="grey pg">{menuLabel(menu, 'page', { page: Math.min(page, menu.pages.length - 1) + 1, pages: menu.pages.length })}</span>
      {/if}
      <span class="spacer"></span>
      <button class="gbtn" onclick={() => onClose?.()}>{menuLabel(menu, 'close')}</button>
    </div>
  </div>
</div>

<style>
  .outer { position: relative; overflow: hidden; flex: none; }
  .menu { position: absolute; left: 0; top: 0; transform-origin: 0 0; background: rgba(0, 0, 0, 0.92); border: 1px solid #1d4a5c; font-family: 'Insignia', 'Segoe UI', sans-serif; font-size: 15px; color: #c8d3d9; box-sizing: border-box; }
  .head { position: absolute; height: 30px; display: flex; align-items: flex-start; }
  .title { font-family: 'Orbitron', 'Segoe UI', sans-serif; font-size: 16px; letter-spacing: .04em; color: #4dc0e8; flex: 1; }
  .bal { color: #c8d3d9; }
  .bal b { color: #ffd700; font-weight: normal; }
  .col { position: absolute; overflow: hidden; }
  .list { overflow-y: auto; }
  .pic { overflow: hidden; display: grid; place-items: center; background: #000; }
  .pic img { width: 100%; height: 100%; object-fit: contain; }
  .para { margin: 10px 0 0; white-space: pre-wrap; line-height: 1.3; }
  .offer { margin-bottom: 10px; }
  .orow { display: flex; gap: 8px; }
  .icon { width: 48px; height: 48px; flex: none; display: grid; place-items: center; }
  .icon img { max-width: 48px; max-height: 48px; }
  .oname { color: #ffd700; }
  .otext .para { margin-top: 2px; }
  .grey { color: #8a949a; margin-top: 2px; }
  .gift { margin-top: 20px; }
  .ptitle { font-family: 'Orbitron', 'Segoe UI', sans-serif; color: #ffd700; font-size: 15px; }
  .gbtn { width: 220px; height: 24px; margin-top: 4px; background: #0f2a36; border: 1px solid #2b7a9a; color: #c8e6f2; border-radius: 2px; font: inherit; font-size: 14px; }
  .foot .gbtn { width: 140px; height: 26px; margin: 0; }
  .gbtn:disabled { color: #6c7a80; border-color: #24414d; background: #0b1a21; }
  .foot { position: absolute; height: 28px; display: flex; gap: 10px; align-items: center; }
  .pg { margin: 0 0 0 10px; }
  .spacer { flex: 1; }
  .small { font-size: 11px; }
  .muted { color: #777; }
</style>
