<script lang="ts">
  /**
   * #99 (S3, SagaLib 1.5 SF_Cards): a Dialog node's options as cards or an icon bar, and card dialogs
   * (one-off dialogs: replace mode, a card stage, locked cards, hover detail and scene, face-down cards
   * with the result in memory). The set's settings live on the node (`cards`), each card on its option.
   * The titles are measured in the game's fonts at the card's width (E11) and drawn at their real size.
   */
  import { onMount } from 'svelte'
  import type { CardReveal, DeckCard, DialogNode, NodeCards, OptionCard, OptionDef, QuestPlan } from '../../../shared/model'
  import { addResultBranch, cardArea, cardDialogFeatures, cardOptions, cardsLine, cardTextIssues, cardTitle, cardWidthOf, CARD_PLACES, gameWrap, placeOf, revealMemory, rowOverflow, setDefaults, TEXT_FONT, TITLE_FONT, TITLE_ALIGNS, titleLayout, titleRoomToFit, TITLE_PAD } from '../../../shared/cards'
  import { visualById } from '../../../shared/visuals'
  import { editNode } from './edit'
  import { project } from '../state/project.svelte'
  import { problems } from '../state/problems.svelte'
  import { app, loadFont } from '../state/app.svelte'
  import Field from '../ui/Field.svelte'
  import RefButton from '../ui/RefButton.svelte'
  import IdInput from '../ui/IdInput.svelte'
  import ImageRefInput from '../visuals/ImageRefInput.svelte'
  import RefThumb from '../visuals/RefThumb.svelte'
  import { makeFont, drawLine, lineHeight, textWidth, type GameFont } from '../dialog/fontdraw'
  import { sharedVisuals } from '../state/shared.svelte'

  interface Props { quest: QuestPlan; node: DialogNode }
  let { quest, node }: Props = $props()
  const qid = $derived(quest.id)
  const nid = $derived(node.id)
  const m = $derived(project.m!)
  const ed = (fn: (n: DialogNode, q: QuestPlan) => void) => editNode<DialogNode>(qid, nid, fn)
  const nc = $derived(node.cards)
  const setCards = (fn: (c: NodeCards) => void) => ed((n) => { if (n.cards) fn(n.cards) })
  const edCard = (oid: string, fn: (c: OptionCard, o: OptionDef) => void) => ed((n) => { const o = n.options.find((x) => x.id === oid); if (o?.card) fn(o.card, o) })
  const edReveal = (fn: (r: CardReveal) => void) => setCards((c) => { if (c.reveal) fn(c.reveal) })
  const num = (v: string): number | undefined => (v.trim() === '' || !Number.isFinite(Number(v)) ? undefined : Number(v))

  function turnOn(on: boolean) {
    ed((n) => {
      if (!on) { delete n.cards; for (const o of n.options) delete o.card; return }
      n.cards = { where: 'visual' }
      // every option a card except the way back (Esc), which stays in the list
      for (const o of n.options) if (o.shortcut !== 'ESC' && !o.story && !o.disabledIf && !o.card) o.card = {}
    })
  }
  const visualOpts = $derived([...(m.visuals ?? []).filter((v) => !v.inactive).map((v) => ({ id: v.id, name: v.name || v.id })), ...sharedVisuals().map((x) => ({ id: x.def.id, name: `${x.def.name || x.def.id} · from ${x.fromName}` }))])
  const layerOpts = (vid: string) => (visualById(m, vid)?.layers ?? []).filter((l) => l.id).map((l) => ({ id: l.id!, name: l.hidden ? 'hidden at first' : '' }))
  const carded = $derived(cardOptions(node))
  const feats = $derived(cardDialogFeatures(node))
  const d = $derived(nc ? setDefaults(nc) : null)
  const area = $derived(nc ? cardArea(nc) : { w: 0, h: 0 })
  const cw = $derived(nc ? cardWidthOf(nc, carded.length) : { card: 0, title: 0 })
  const issues = $derived(nc && problems.fonts ? cardTextIssues(node, problems.fonts) : [])
  /** The title room every title fits in, when the set's is too small. */
  const fitRoom = $derived(nc && problems.fonts ? titleRoomToFit(node, problems.fonts) : null)
  const listed = $derived(node.options.filter((o) => !o.card))
  // screenshot mode (the user guide): "card=<option id>" opens that card's settings and scrolls to them
  let openCard = $state<string | null>(app.smokeModal?.startsWith('card=') ? app.smokeModal.slice(5) : null)
  if (app.smokeModal?.startsWith('card=')) setTimeout(() => document.querySelector('table.opts .grid2.sub')?.scrollIntoView({ block: 'center' }), 1300)

  function addDeckCard() { edReveal((r) => { r.deck.push({ image: '', title: '', value: r.deck.length + 1 }) }) }
  const edDeck = (i: number, fn: (d: DeckCard) => void) => edReveal((r) => { const x = r.deck[i]; if (x) fn(x) })
  /** Paste a deck as lines "image | title | value" (e.g. from a sheet cut into crops). */
  let deckText = $state('')
  let showDeckText = $state(false)
  function applyDeckText() {
    const rows = deckText.split(/\r?\n/).map((l) => l.split('|').map((x) => x.trim())).filter((r) => r[0])
    edReveal((r) => { r.deck = rows.map((x, i) => ({ image: x[0], title: x[1] ?? '', value: Number.isFinite(Number(x[2])) && x[2] !== undefined && x[2] !== '' ? Number(x[2]) : i + 1 })) })
    showDeckText = false
  }
  /** A Branch on the result beside this node (Win, Tie, otherwise Lose), the cards without a link linked to it. */
  function resultBranch() { editNode<DialogNode>(qid, nid, (n, q) => { addResultBranch(q, n) }) }

  // ---- the titles at their real size, in the game's title font (E11)
  let tfont = $state<GameFont | null>(null)
  let tcanvas = $state<HTMLCanvasElement | null>(null)
  let xfont = $state<GameFont | null>(null)
  onMount(async () => { tfont = await makeFont(await loadFont(TITLE_FONT), 'cardTitle', 12); xfont = await makeFont(await loadFont(TEXT_FONT), 'defaultFont', 15) })
  /** Every title a card can show: the cards' own, and (face-down cards) the deck's longest by lines then width. */
  const titles = $derived.by((): { label: string; title: string; text?: string }[] => {
    if (!nc) return []
    const own = carded.map((o) => ({ label: o.card!.faceDown ? 'face down' : o.id, title: o.card!.faceDown ? (o.card!.title?.trim() || 'Face down') : cardTitle(o), text: o.card!.text }))
    const deck = carded.some((o) => o.card!.faceDown) ? (nc.reveal?.deck ?? []).filter((x) => x.title) : []
    let worst: DeckCard | null = null
    if (tfont?.fnt) for (const x of deck) {
      const a = gameWrap(tfont.fnt, x.title, cw.title), b = worst ? gameWrap(tfont.fnt, worst.title, cw.title) : []
      if (!worst || a.length > b.length || (a.length === b.length && x.title.length > worst.title.length)) worst = x
    }
    return [...own, ...(worst ? [{ label: 'deck, longest', title: worst.title }] : [])]
  })
  $effect(() => {
    const cv = tcanvas, f = tfont, xf = xfont
    void titles
    if (!cv || !f?.fnt || !xf?.fnt || !d || !nc || nc.style === 'icons') return
    const fonts = { title: f.fnt, text: xf.fnt }
    const w = Math.max(20, Math.round(cw.card)), room = d.textHeight
    const lays = titles.map((t) => titleLayout(fonts, nc, w, t.title, t.text))
    // room above and below each row for titles that run past their room
    const up = Math.max(0, ...lays.flatMap((l) => l.lines.map((x) => -x.y)))
    const down = Math.max(0, ...lays.flatMap((l) => l.lines.map((x) => x.y + (x.font === 'title' ? lineHeight(f) : lineHeight(xf)) - room)))
    const per = Math.max(1, Math.floor(560 / (w + 8)))
    const rows = Math.ceil(titles.length / per), rowH = up + room + down + 16
    cv.width = per * (w + 8) + 8
    cv.height = rows * rowH + 8
    const ctx = cv.getContext('2d')!
    ctx.imageSmoothingEnabled = false
    ctx.fillStyle = '#000'; ctx.fillRect(0, 0, cv.width, cv.height)
    titles.forEach((t, i) => {
      // the room under the picture (outlined) and the title as SagaLib lays it out; lines outside the room in red
      const x = 8 + (i % per) * (w + 8), y = 8 + up + Math.floor(i / per) * rowH
      const lay = lays[i]
      ctx.strokeStyle = lay.over ? '#ff6b6b' : '#3a6f7f'
      ctx.strokeRect(x + 0.5, y + 0.5, w - 1, room - 1)
      for (const l of lay.lines) {
        const fnt = l.font === 'title' ? f : xf
        const out = l.y < 0 || l.y + lineHeight(fnt) > room
        drawLine(ctx, fnt, l.text, x + l.x, y + l.y, () => (out ? 'rgba(255,107,107,0.9)' : l.font === 'title' ? 'rgb(255,210,0)' : 'rgb(220,220,220)'))
      }
      ctx.fillStyle = '#8ab'; ctx.font = '10px sans-serif'; ctx.fillText(t.label.slice(0, 18), x, y + room + down + 12)
    })
  })
</script>

<div class="sect cards-sect">Cards <span class="muted">options as cards (SagaLib)</span><RefButton ref="quests-cards" title="Cards and card dialogs: opens the reference" />
  <label class="chk"><input type="checkbox" checked={!!nc} disabled={!node.options.length} onchange={(e) => turnOn(e.currentTarget.checked)} /> show options as cards</label>
</div>
{#if !nc}
  <p class="f-help">Shows chosen options as clickable cards or an icon bar beside the option list (SagaLib SF_Cards). The options stay in the list (keys, read-aloud and other mods' options keep working) unless the node is made a card dialog.</p>
{:else}
  <div class="grid2">
    <Field label="Style" help="Cards: a picture with its title and a line under it, side by side. Icon bar: small pictures in a row; the hovered one's title and line show under them.">
      <select value={nc.style ?? 'cards'} onchange={(e) => { const v = e.currentTarget.value; setCards((c) => { if (v === 'icons') c.style = 'icons'; else delete c.style }) }}><option value="cards">cards</option><option value="icons">icon bar</option></select>
    </Field>
    <Field label="Where" help={CARD_PLACES.find((p) => p.id === placeOf(nc))?.help ?? ''}>
      <select value={placeOf(nc)} onchange={(e) => { const v = e.currentTarget.value as NonNullable<NodeCards['where']>; setCards((c) => { c.where = v }) }}>{#each CARD_PLACES as p (p.id)}<option value={p.id}>{p.label}</option>{/each}</select>
    </Field>
    <Field label="Size" help={`The set's area in UI pixels (SagaLib's default ${nc.style === 'icons' ? `480 × the icon + 26` : '480 × 300'}; under a banner at most 480 wide, a stage at most 990). Now ${Math.round(area.w)} × ${Math.round(area.h)}.`}>
      <span class="row"><input type="number" min="60" placeholder={String(d?.width)} title="Width" value={nc.width ?? ''} onchange={(e) => { const v = num(e.currentTarget.value); setCards((c) => { c.width = v }) }} /> × <input type="number" min="40" placeholder={String(d?.height)} title="Height" value={nc.height ?? ''} onchange={(e) => { const v = num(e.currentTarget.value); setCards((c) => { c.height = v }) }} /></span>
    </Field>
    {#if nc.style === 'icons'}
      <Field label="Icon size" help="Each icon's size (default 64).">
        <input type="number" min="16" placeholder="64" value={nc.size ?? ''} onchange={(e) => { const v = num(e.currentTarget.value); setCards((c) => { c.size = v }) }} />
      </Field>
    {:else}
      <Field label="Card width" help="Empty: the area shared out between the cards. A fixed width centres the cards as a row (playing cards: 104).">
        <input type="number" min="24" placeholder={`shared (${Math.round(cw.card)})`} value={nc.cardWidth ?? ''} onchange={(e) => { const v = num(e.currentTarget.value); setCards((c) => { c.cardWidth = v }) }} />
      </Field>
      <Field label="Title room" help="The room under each picture for the title and its line (default 64). A title line is 15 px, so 40 holds two lines; a longer title runs down past the card. Fit grows it to the longest title the set can show (the deck's too, for face-down cards).">
        <span class="row"><input type="number" min="0" placeholder="64" value={nc.textHeight ?? ''} onchange={(e) => { const v = num(e.currentTarget.value); setCards((c) => { c.textHeight = v }) }} />
        {#if fitRoom}<button class="mini" onclick={() => { const v = fitRoom; setCards((c) => { c.textHeight = v ?? c.textHeight }) }} title={`Grow the title room to ${fitRoom} px, so every title the set can show fits`}>Fit ({fitRoom})</button>{/if}</span>
      </Field>
      <Field label="Fit" help="How a picture fills its card: cover (crops to fill), contain (whole, with bars), stretch (playing cards, so they can turn over).">
        <select value={nc.fit ?? 'cover'} onchange={(e) => { const v = e.currentTarget.value as NodeCards['fit']; setCards((c) => { if (v === 'cover') delete c.fit; else c.fit = v }) }}><option>cover</option><option>contain</option><option>stretch</option></select>
      </Field>
      <Field label="Detail line" help="A line under the cards with the hovered card's title and detail (or why it is locked).">
        <label class="chk"><input type="checkbox" checked={!!nc.detailLine} onchange={(e) => { const c0 = e.currentTarget.checked; setCards((c) => { if (c0) c.detailLine = true; else delete c.detailLine }) }} /> show the hovered card's detail</label>
      </Field>
      <Field label="Titles" help="How each card's title and line sit under its picture (SagaLib lays them out one line at a time): each line left, centred or right, from the top of the title room, so every title in a row starts on the same line. A title too long for its room runs down past the card. The margin is kept clear on each side (default 4).">
        <span class="row"><select title="Each line" value={nc.titleAlign ?? 'center'} onchange={(e) => { const v = e.currentTarget.value as NodeCards['titleAlign']; setCards((c) => { if (v === 'center') delete c.titleAlign; else c.titleAlign = v }) }}>{#each TITLE_ALIGNS as a (a)}<option value={a}>{a}</option>{/each}</select>
        <input type="number" min="0" max="30" placeholder={String(TITLE_PAD)} title="Margin each side (px)" value={nc.titlePad ?? ''} onchange={(e) => { const v = num(e.currentTarget.value); setCards((c) => { c.titlePad = v }) }} /></span>
      </Field>
      {#if nc.detailLine}
        <Field label="Detail align" help="The detail line under the cards: left, centred or right.">
          <select value={nc.detailAlign ?? 'center'} onchange={(e) => { const v = e.currentTarget.value as NodeCards['detailAlign']; setCards((c) => { if (v === 'center') delete c.detailAlign; else c.detailAlign = v }) }}>{#each TITLE_ALIGNS as a (a)}<option value={a}>{a}</option>{/each}</select>
        </Field>
      {/if}
    {/if}
    <Field label="Corners, deal" help="The pictures' corner radius (cards 10, icons 6), and the seconds between cards as they are dealt in (0: all at once).">
      <span class="row"><input type="number" min="0" placeholder={String(d?.radius)} title="Corner radius" value={nc.radius ?? ''} onchange={(e) => { const v = num(e.currentTarget.value); setCards((c) => { c.radius = v }) }} /><input type="number" min="0" step="0.05" placeholder="0 s" title="Seconds between cards" value={nc.deal ?? ''} onchange={(e) => { const v = num(e.currentTarget.value); setCards((c) => { c.deal = v }) }} /></span>
    </Field>
    <Field label="Card dialog" help="Replace mode: the cards' options leave the option list and the cards stand in for them; the list keeps the rest (Back, Leave, Fold, other mods' options). No number keys or read-aloud for the cards' choices. A one-off for a card game or a draw, not everyday dialog.">
      <label class="chk"><input type="checkbox" checked={!!nc.replace} onchange={(e) => { const c0 = e.currentTarget.checked; setCards((c) => { if (c0) c.replace = true; else delete c.replace }) }} /> replace mode (the cards' options leave the list)</label>
    </Field>
  </div>
  {#if placeOf(nc) === 'text'}<div class="warn small">In the text, the cards leave an empty frame behind after a pick, and each visit adds another to the text history. The right side is the default.</div>{/if}
  {#if feats.length}<div class="warn small">A card dialog ({feats.join(', ')}): meant as a one-off.{nc.replace ? ` The list keeps ${listed.map((o) => `"${o.text}"`).join(', ') || 'nothing (add a Back or Leave without a card)'}; the cards' choices get no number keys and aren't read aloud.` : ''}</div>{/if}
  {#if rowOverflow(nc, carded.length) > 0}<div class="warn small">{carded.length} cards {nc.cardWidth} wide are {Math.round(rowOverflow(nc, carded.length))} px wider than their room.</div>{/if}

  <!-- face-down cards (a reveal) -->
  <div class="pages">
    <label class="chk"><input type="checkbox" checked={!!nc.reveal} onchange={(e) => { const c0 = e.currentTarget.checked; setCards((c) => { if (c0) c.reveal = { back: '', deck: [] }; else { delete c.reveal; } }) }} /> Face-down cards (a reveal)</label>
    {#if nc.reveal}
      {@const r = nc.reveal}
      <div class="f-help">Cards ticked "face down" are dealt from this deck, shuffled each time. Picking one turns it over (the others too), and after a moment its option goes on, with <span class="mono">{revealMemory(quest, node)}_value</span>, <span class="mono">_title</span> and <span class="mono">_result</span> (win, tie or lose against the other face-down cards) in memory. A face-up card in the set can have a value of its own (a trump).</div>
      <div class="grid2">
        <Field label="Back" help="The picture on the back of the face-down cards.">
          <span class="row"><ImageRefInput value={r.back} onChange={(v) => edReveal((x) => { x.back = v })} />{#if r.back}<RefThumb value={r.back} max={40} />{/if}</span>
        </Field>
        <Field label="Result in" help="The memory key the outcome goes to (with _value, _title, _result). Empty: one of its own for this node.">
          <input type="text" class="mono" placeholder={revealMemory(quest, { id: nid, cards: { reveal: { back: '', deck: [] } } })} value={r.memory ?? ''} onchange={(e) => { const v = e.currentTarget.value.trim(); edReveal((x) => { x.memory = v || undefined }) }} />
        </Field>
        <Field label="Lines" help="Lines added to the text after the reveal; %s is the card (or the others), highlighted. Empty: none. Untouched: SagaLib's own (&quot;You turn over the %s.&quot;).">
          <span class="row"><input type="text" placeholder="You turn over the %s." value={r.say ?? ''} onchange={(e) => { const v = e.currentTarget.value; edReveal((x) => { x.say = v }) }} /><input type="text" placeholder="The other cards: %s." value={r.sayOthers ?? ''} onchange={(e) => { const v = e.currentTarget.value; edReveal((x) => { x.sayOthers = v }) }} /></span>
        </Field>
        <Field label="Timing" help="Seconds from the pick until its option goes on (time to see the cards; default 1.8), and whether the other face-down cards turn over too.">
          <span class="row"><input type="number" min="0" step="0.1" placeholder="1.8 s" value={r.hold ?? ''} onchange={(e) => { const v = num(e.currentTarget.value); edReveal((x) => { x.hold = v }) }} /><label class="chk"><input type="checkbox" checked={r.showAll !== false} onchange={(e) => { const c0 = e.currentTarget.checked; edReveal((x) => { if (c0) delete x.showAll; else x.showAll = false }) }} /> turn the others over</label></span>
        </Field>
      </div>
      <div class="sub">Deck <span class="muted">{r.deck.length} card{r.deck.length === 1 ? '' : 's'}</span> <button class="mini" onclick={addDeckCard}>+ card</button> <button class="mini" onclick={() => { deckText = r.deck.map((x) => `${x.image} | ${x.title} | ${x.value}`).join('\n'); showDeckText = !showDeckText }} title="Edit the deck as lines: image | title | value">as text…</button>
        <button class="mini" onclick={resultBranch} title="A Branch right after this node on the result (Win, Tie, otherwise Lose), with every card that leads nowhere yet linked to it">+ Branch on the result</button></div>
      {#if showDeckText}
        <textarea rows="6" class="mono" bind:value={deckText} placeholder={'graphics/cards/h_a.png | Ace of Hearts | 14\ncrop:deck/card_2 | Two of Hearts | 2'}></textarea>
        <button class="mini" onclick={applyDeckText}>Use these lines</button>
      {:else}
        <div class="deck">
          {#each r.deck as dc, i (i)}
            <div class="disp">
              <ImageRefInput value={dc.image} onChange={(v) => edDeck(i, (x) => { x.image = v })} />
              <input type="text" placeholder="title" value={dc.title} onchange={(e) => { const v = e.currentTarget.value; edDeck(i, (x) => { x.title = v }) }} />
              <input type="number" title="Value (higher wins)" value={dc.value} onchange={(e) => { const v = Number(e.currentTarget.value) || 0; edDeck(i, (x) => { x.value = v }) }} />
              <button class="mini" onclick={() => edReveal((x) => { x.deck.splice(i, 1) })}>✕</button>
            </div>
          {/each}
        </div>
      {/if}
    {/if}
  </div>

  <!-- the cards, one per option -->
  <table class="opts">
    <tbody>
      {#each node.options as o (o.id)}
        {@const c = o.card}
        <tr>
          <td><label class="chk" title={o.story ? 'A story-point option can\'t be a card (its confirmation would be skipped)' : o.disabledIf ? 'An option that can be disabled can\'t be a card (the card can\'t see it)' : 'Show this option as a card'}><input type="checkbox" checked={!!c} disabled={!c && (!!o.story || !!o.disabledIf)} onchange={(e) => { const c0 = e.currentTarget.checked; ed((n) => { const x = n.options.find((y) => y.id === o.id); if (!x) return; if (c0) x.card = {}; else delete x.card }) }} /></label></td>
          <td>{#if c}<input type="text" placeholder={c.faceDown ? 'Face down' : o.text} title="The card's title (empty: the option's text)" value={c.title ?? ''} onchange={(e) => { const v = e.currentTarget.value; edCard(o.id, (x) => { x.title = v || undefined }) }} />{:else}<span class="muted">{o.text} <i>(in the list)</i></span>{/if}</td>
          <td class="pic">{#if c?.faceDown}<span class="muted small">face down</span>{:else if c?.image}<RefThumb value={c.image} max={36} />{/if}</td>
          <td class="btns">{#if c}<button class="mini" onclick={() => (openCard = openCard === o.id ? null : o.id)} title="The card's picture, line, detail, lock and hover">⋯</button>{/if}</td>
        </tr>
        {#if c && openCard === o.id}
          <tr><td></td><td colspan="3">
            <div class="grid2 sub">
              <Field label="Picture" help="An image, a crop, an item's icon, a portrait, or one of the mod's visuals (it keeps its frame, layers and animation).">
                <ImageRefInput value={c.image ?? ''} visuals onChange={(v) => edCard(o.id, (x) => { x.image = v || undefined })} />
              </Field>
              {#if nc.style !== 'icons'}
                <Field label="Line" help="A line of text under the title, on the card.">
                  <input type="text" value={c.text ?? ''} onchange={(e) => { const v = e.currentTarget.value; edCard(o.id, (x) => { x.text = v || undefined }) }} />
                </Field>
                <Field label="Detail" help="Shown on the detail line under the cards while this card is hovered (turn on Detail line).">
                  <input type="text" value={c.detail ?? ''} onchange={(e) => { const v = e.currentTarget.value; edCard(o.id, (x) => { x.detail = v || undefined }) }} />
                </Field>
              {:else}
                <Field label="Line" help="Shown under the icons while this icon is hovered.">
                  <input type="text" value={c.text ?? ''} onchange={(e) => { const v = e.currentTarget.value; edCard(o.id, (x) => { x.text = v || undefined }) }} />
                </Field>
              {/if}
              <Field label="Locked unless" help="A memory key that must be set (true, a number other than 0, a text), or the card shows greyed and can't be picked; the reason shows on the detail line. In replace mode its option isn't in the list either.">
                <span class="row"><input type="text" class="mono" placeholder="$global.has_key" value={c.requires ?? ''} onchange={(e) => { const v = e.currentTarget.value.trim(); edCard(o.id, (x) => { x.requires = v || undefined }) }} /><input type="text" placeholder="why (e.g. you'd need a key)" value={c.locked ?? ''} disabled={!c.requires} onchange={(e) => { const v = e.currentTarget.value; edCard(o.id, (x) => { x.locked = v || undefined }) }} /></span>
              </Field>
              <Field label="Hover scene" help="Hovering the card changes a layer of a visual shown in the dialog (as Swap a layer): shows it (or hides it, or shows another picture); moving off puts it back.">
                <span class="row"><IdInput value={c.hover?.visual ?? ''} options={visualOpts} strict width="130px" placeholder="visual" onCommit={(v) => edCard(o.id, (x) => { x.hover = v ? { visual: v, layer: x.hover?.layer ?? '' } : undefined })} />
                {#if c.hover}<IdInput value={c.hover.layer} options={layerOpts(c.hover.visual)} strict width="100px" placeholder="layer id" onCommit={(v) => edCard(o.id, (x) => { if (x.hover) x.hover.layer = v })} />
                  <select value={c.hover.to ?? 'show'} onchange={(e) => { const v = e.currentTarget.value; edCard(o.id, (x) => { if (x.hover) x.hover.to = v === 'show' ? undefined : v }) }}><option value="show">shown</option><option value="hide">hidden</option></select>{/if}</span>
              </Field>
              {#if nc.reveal}
                <Field label="Face down" help="Dealt face down from the deck; picking it turns it over. A face-up card can carry a value (e.g. a trump that beats the deck).">
                  <span class="row"><label class="chk"><input type="checkbox" checked={!!c.faceDown} onchange={(e) => { const c0 = e.currentTarget.checked; edCard(o.id, (x) => { if (c0) { x.faceDown = true; delete x.value } else delete x.faceDown }) }} /> face down</label>
                  {#if !c.faceDown}<input type="number" placeholder="value" title="Its value in the reveal" value={c.value ?? ''} onchange={(e) => { const v = num(e.currentTarget.value); edCard(o.id, (x) => { x.value = v }) }} />{/if}</span>
                </Field>
              {/if}
            </div>
          </td></tr>
        {/if}
      {/each}
    </tbody>
  </table>
  {#if nc.style !== 'icons' && d && d.textHeight > 0}
    <div class="sub">Titles at their real size <span class="muted">{Math.round(cw.card)} px cards, {d.textHeight} px of room, the game's title font</span></div>
    {#if tfont?.fallback}<div class="muted small">The game's title font wasn't found: the titles can't be measured.</div>{:else}<canvas bind:this={tcanvas} class="titles"></canvas>{/if}
  {/if}
  {#each issues as i (i.message)}<div class="warn small">{i.option ? `Card "${cardTitle(node.options.find((o) => o.id === i.option)!)}": ` : ''}{i.message}</div>{/each}
  <div class="f-help">Writes: <span class="mono">{carded.length ? cardsLine(quest, node) : 'nothing (no option has a card)'}</span>{carded.length ? ` after the options; the set goes in the mod's visuals file.` : ''}</div>
{/if}

<style>
  .sect { display: flex; justify-content: space-between; align-items: center; gap: 6px; font-size: 11px; text-transform: uppercase; letter-spacing: .05em; color: var(--muted); margin: 10px 0 4px; }
  .sect .chk { text-transform: none; letter-spacing: 0; }
  .grid2 { display: grid; grid-template-columns: 84px minmax(0, 1fr); gap: 2px 8px; align-items: center; margin-bottom: 6px; }
  .grid2.sub { margin: 4px 0 6px; }
  .grid2 input, .grid2 select { width: 100%; padding: 3px 6px; }
  .grid2 input[type='checkbox'] { width: auto; padding: 0; }
  .row { display: flex; gap: 4px; align-items: center; }
  .row input[type='number'] { width: 70px; }
  .chk { display: flex; gap: 4px; align-items: center; font-size: 11px; color: var(--muted); }
  .warn { color: var(--warn); }
  .small { font-size: 11px; }
  .mini { padding: 0 6px; font-size: 11px; }
  .pages { display: grid; gap: 4px; margin: 6px 0; padding: 6px 8px; border: 1px solid var(--border); border-radius: 5px; font-size: 12px; }
  .sub { font-size: 11px; color: var(--muted); margin: 4px 0 2px; display: flex; gap: 6px; align-items: center; flex-wrap: wrap; }
  .disp { display: flex; gap: 4px; align-items: center; margin-bottom: 3px; font-size: 11px; }
  .disp input[type='number'] { width: 56px; }
  .disp input[type='text'] { flex: 1; min-width: 80px; }
  .opts { width: 100%; border-collapse: collapse; font-size: 12px; }
  .opts td { padding: 2px 3px; vertical-align: middle; }
  .opts input[type='text'] { width: 100%; padding: 2px 6px; }
  .pic { width: 40px; }
  .btns { width: 30px; }
  textarea { width: 100%; resize: vertical; }
  canvas.titles { display: block; image-rendering: pixelated; margin: 2px 0 4px; max-width: 100%; }
</style>
