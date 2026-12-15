<script lang="ts">
  /**
   * The in-game dialog mock-up (PLAN.md §5, "Dialog mock-up"): visual panel on the left, text with
   * highlights and "Gained" lines, numbered options, drawn with the game's bitmap fonts and colors
   * from settings.json at the game's dialog size, with a ruler for overflow.
   */
  import { onMount } from 'svelte'
  import type { DialogView, Para, ViewOption, VisualState } from '../../../shared/rules/engine'
  import { highlightRanges } from '../../../shared/bmfont'
  import { app, loadFont, images } from '../state/app.svelte'
  import { makeFont, drawLine, lineHeight, wrapText, textWidth, type GameFont } from './fontdraw'
  import { onDestroy } from 'svelte'
  import { project } from '../state/project.svelte'
  import { drawVisual, ease, followsMouse, isAnimated, type DrawState } from '../visuals/draw'
  import { ImageStore, refPath } from '../visuals/refs'
  import { formatPlace, frameSize, type VisualDef } from '../../../shared/visuals'
  import { LiveVisual } from '../../../shared/visplay'
  import { mapMemory, type LiveMemory } from '../../../shared/vislive'
  import { drawEnv, liveKeyOf } from '../visuals/env'
  import { pluginSamples } from '../../../shared/plugins'
  import { anyVisual, pluginDefsNow } from '../state/shared.svelte'
  import { LAYOUT_FONTS, LAYOUT_PRESETS, PROMPT_DEFAULT, textGeometry, TEXT_H } from '../../../shared/layouts'
  import { cardArea, cardOptions, cardSetId, cardTitle, CARD_GAP, titleLayout, PARA_PAD, LABEL_H, placeOf, setDefaults, STAGE_W, TITLE_FONT } from '../../../shared/cards'
  import type { NodeCards, OptionCard, OptionDef } from '../../../shared/model'

  export interface PersonLook { name: string; rank: string; faction: string; factionColor?: number[]; portrait: string; crest?: string }

  interface Props {
    view: DialogView
    /** Who a person id on the visual panel is. */
    person: (id: string) => PersonLook | null
    /** Icon game path for a "Gained" line's item id. */
    icon?: (id: string) => string | null
    /** Illustration path for a category/key. */
    illustration?: (category: string, key: string) => string | null
    onSelect?: (id: string) => void
    /** #99: a card clicked (Play: a reveal is dealt and scored); missing = onSelect. */
    onCard?: (id: string) => void
    /** #98: a slider moved (Play: its memory key gets the value). */
    onSlide?: (key: string, value: number) => void
    scale?: number
    /** #97: memory as the visuals read it (a play session's); keys it lacks come from each visual's first preview scenario. */
    memory?: LiveMemory
  }
  let { view, person, icon = () => null, illustration = () => null, onSelect, onCard, onSlide, scale = 1, memory }: Props = $props()

  let canvas = $state<HTMLCanvasElement | null>(null)
  let textFont = $state<GameFont | null>(null)
  let optFont = $state<GameFont | null>(null)
  /** #99: card titles (TooltipMaker's Orbitron: orbitron12condensed). */
  let titleFont = $state<GameFont | null>(null)
  let cardHover = $state<string | null>(null)
  /** #99: card hit boxes in canvas pixels. */
  let cardBoxes: { x: number; y: number; w: number; h: number; option: string; locked: boolean }[] = []
  let imgs = $state<Record<string, HTMLImageElement | null>>({})
  let hover = $state<number>(-1)
  let tip = $state<{ x: number; y: number; text: string; picture?: { src: string | null; label: string; w?: number } } | null>(null)
  let overflow = $state(0)
  /** Canvas size in use (full window, or compact: narrow visual column and no empty gap). */
  let CW = $state(1000)
  let CH = $state(650)
  let boxW = $state(0)
  let boxH = $state(0)
  let exact = $state(false)
  const fitScale = $derived(exact ? 1 : Math.max(0.35, Math.min(1, (boxW - 4) / CW)))
  // #97 (SagaLib 1.5): the mod's visuals: their images, a clock that starts when one appears, the mouse
  const vstore = new ImageStore(() => draw())
  const venv = drawEnv(vstore, () => draw())
  const visualDef = (id: string): VisualDef | undefined => anyVisual(id)
  let vClock = new Map<string, number>()
  let mouse = { x: 0, y: 0 }
  let mouseTarget = { x: 0, y: 0 }
  let raf = 0
  let lastT = performance.now()
  /** The visuals on screen now (picture and inline), to know whether to keep redrawing. */
  let live: VisualDef[] = []
  /** Each visual's live state (memory, changes, reactions), as on the Visuals page; refreshed when the view changes. */
  const lives = new Map<string, { key: string; live: LiveVisual }>()
  let lastView: DialogView | null = null
  let freshView = false
  let lastSig = ""
  function tick(now: number) {
    raf = 0
    const dt = Math.min(0.1, (now - lastT) / 1000)
    lastT = now
    mouse = { x: ease(mouse.x, mouseTarget.x, dt), y: ease(mouse.y, mouseTarget.y, dt) }
    for (const e of lives.values()) e.live.tick(dt)
    draw()
  }
  function schedule() { if (!raf && (live.some((v) => isAnimated(v) || followsMouse(v)) || live.some((v) => lives.get(v.id)?.live.busy()))) { lastT = performance.now(); raf = requestAnimationFrame(tick) } }
  onDestroy(() => { if (raf) cancelAnimationFrame(raf) })
  function liveFor(v: VisualDef): LiveVisual {
    const key = liveKeyOf(v)
    // play memory first; what nothing in the editor sets (a plugin writes it) from the first scenario
    // (its own first, then the other visuals' first scenarios: a plugin's keys are usually sampled on one of them)
    const sample = mapMemory($state.snapshot(Object.assign({}, pluginSamples(pluginDefsNow()), ...(project.m?.visuals ?? []).filter((x) => x.id !== v.id).map((x) => x.preview?.scenarios[0]?.values ?? {}), v.preview?.scenarios[0]?.values ?? {})))
    const mem: LiveMemory = memory ? { get: (k) => memory.get(k) ?? sample.get(k) } : sample
    let e = lives.get(v.id)
    if (!e || e.key !== key) {
      e = { key, live: new LiveVisual($state.snapshot(v) as VisualDef, (id) => $state.snapshot(visualDef(id)) as VisualDef | undefined) }
      e.live.refresh(mem, true)
      lives.set(v.id, e)
    } else if (freshView) e.live.refresh(mem, false)
    return e.live
  }
  function visualState(v: VisualDef): DrawState {
    const now = performance.now()
    if (!vClock.has(v.id)) vClock.set(v.id, now)
    const mods = view.visualMods?.[v.id]
    // #99: hovering a card can swap a layer of the visual shown (leaving undoes it)
    const hc = cardHover ? shownCards()?.cards.find((c) => c.id === cardHover && !c.locked)?.card.hover : undefined
    const swaps = hc && hc.visual === v.id && hc.layer ? { ...(mods?.layers ?? {}), [hc.layer]: hc.to || 'show' } : mods?.layers
    return { t: (now - vClock.get(v.id)!) / 1000, mx: mouse.x, my: mouse.y, swaps, focus: mods?.focus, live: liveFor(v) }
  }
  function drawSf(ctx: CanvasRenderingContext2D, v: VisualDef, box: { x: number; y: number; w: number; h: number }) {
    live.push(v)
    ctx.save()
    ctx.imageSmoothingEnabled = true
    drawVisual(ctx, v, box, visualState(v), venv)
    ctx.restore()
  }
  /** Option hit boxes in canvas pixels. */
  let boxes: { x: number; y: number; w: number; h: number; o: ViewOption }[] = []
  /** #98: slider bars in canvas pixels. */
  let bars: { x: number; y: number; w: number; h: number; key: string; min: number; max: number }[] = []
  let dragging: (typeof bars)[number] | null = null

  const D = $derived(app.defs.dialog)
  const W = $derived(D.width)
  const H = $derived(D.height)
  const col = (k: string, d: number[]) => app.index?.ui.colors[k] ?? d
  const rgba = (c: number[], a = 1) => `rgba(${c[0]},${c[1]},${c[2]},${((c[3] ?? 255) / 255) * a})`
  const C = $derived({
    text: col('standardTextColor', [220, 220, 220, 255]),
    h: col('hColor', [255, 210, 0, 255]),
    btn: col('buttonText', [170, 222, 255, 255]),
    btnBg: col('buttonBg', [70, 222, 255, 255]),
    btnDark: col('buttonBgDark', [31, 94, 112, 175]),
    key: col('buttonShortcut', [255, 210, 0, 255]),
    story: col('storyOptionColor', [163, 239, 128, 255]),
    good: col('textFriendColor', [155, 255, 0, 255]),
    bad: col('textEnemyColor', [255, 100, 0, 255]),
    gray: col('textGrayColor', [175, 175, 175, 180])
  })

  onMount(async () => {
    textFont = await makeFont(await loadFont('defaultFont'), 'defaultFont', 15)
    optFont = await makeFont(await loadFont('graphics/fonts/insignia21LTaa.fnt'), 'options', 17)
    titleFont = await makeFont(await loadFont(TITLE_FONT), 'cardTitle', 12)
  })

  function needImage(path: string | null | undefined) {
    if (!path || path in imgs) return
    imgs[path] = null
    images.url(path).then((u) => {
      if (!u) return
      const im = new Image()
      im.onload = () => { imgs[path] = im }
      im.src = u
    })
  }

  function colorOf(p: Para): number[] {
    const c = p.color
    if (Array.isArray(c)) return c
    switch (c) {
      case 'h': case 'highlight': return C.h
      case 'good': return C.good
      case 'bad': return C.bad
      case 'gray': case 'grey': return C.gray
      case 'story': return C.story
      case 'option': return C.btn
    }
    // AddText may name any settings.json color (textGrayColor, ...)
    if (typeof c === 'string' && app.index?.ui.colors[c]) return app.index.ui.colors[c]
    return C.text
  }

  /**
   * #99 (SF_Cards): the card set shown now, from the node that has it: its settings and the cards whose
   * option the dialog has (SagaLib shows a card only for an option in the dialog), locked or not.
   */
  function shownCards(): { nc: NodeCards; cards: { id: string; o: OptionDef; card: OptionCard; title: string; locked: boolean }[] } | null {
    const vc = view.cards
    if (!vc) return null
    const on = (k: string) => { const x = memory?.get(k); return x !== undefined && x !== false && x !== 0 && x !== '' && x !== 'false' }
    for (const q of project.m?.quests ?? []) for (const n of q.nodes) {
      if (n.type !== 'dialog' || !n.cards || cardSetId(q, n) !== vc.set) continue
      const cards = cardOptions(n).map((o) => ({ id: `${q.id}_${o.id}`, o, card: o.card!, title: o.card!.faceDown ? (o.card!.title?.trim() || 'Face down') : cardTitle(o), locked: !!o.card!.requires?.trim() && !on(o.card!.requires.trim()) }))
      return { nc: { ...n.cards, where: (vc.where as NodeCards['where']) ?? placeOf(n.cards) }, cards: cards.filter((c) => view.options.some((x) => x.id === c.id)) }
    }
    return null
  }

  /** #99: a card's picture: one of the mod's visuals whole, or an image with the set's corners and fit. */
  function drawCardPicture(ctx: CanvasRenderingContext2D, ref: string, nc: NodeCards, box: { x: number; y: number; w: number; h: number }) {
    const named = visualDef(ref)
    const d = setDefaults(nc)
    const v: VisualDef = named ?? ({ id: `__card_${ref}`, format: 'free', width: Math.round(box.w), height: Math.round(box.h), image: ref, fit: nc.style === 'icons' ? 'contain' : d.fit, radius: d.radius } as VisualDef)
    drawSf(ctx, v, box)
  }

  /** #99: the cards (or icons) in an area, as SagaLib's CardsPanel lays them out; the detail line under them. */
  function drawCards(ctx: CanvasRenderingContext2D, sc: NonNullable<ReturnType<typeof shownCards>>, x: number, y: number, w: number, h: number) {
    const { nc, cards } = sc
    const d = setDefaults(nc)
    const hovered = cards.find((c) => c.id === cardHover)
    if (nc.style === 'icons') {
      const size = Math.min(d.size, Math.max(16, h - LABEL_H))
      cards.forEach((c, i) => {
        const bx = x + i * (size + CARD_GAP)
        if (bx + size > x + w) return
        ctx.globalAlpha = c === hovered ? 1 : 0.85
        if (c.card.image?.trim()) drawCardPicture(ctx, c.card.image.trim(), nc, { x: bx + 3, y: y + 3, w: size - 6, h: size - 6 })
        else { ctx.strokeStyle = rgba(C.btnDark); ctx.strokeRect(bx + 3.5, y + 3.5, size - 7, size - 7) }
        ctx.globalAlpha = 1
        cardBoxes.push({ x: bx, y, w: size, h: size, option: c.id, locked: c.locked })
      })
      if (hovered && textFont) { const t = hovered.card.text?.trim() ? `${hovered.title}: ${hovered.card.text.trim()}` : hovered.title; drawLine(ctx, textFont, t, x, y + h - LABEL_H + 4, () => rgba(C.gray)) }
      return
    }
    const n = Math.max(1, cards.length)
    const bottom = nc.detailLine ? LABEL_H : 0
    const cw = nc.cardWidth && nc.cardWidth > 0 ? nc.cardWidth : (w - CARD_GAP * (n - 1)) / n
    const x0 = nc.cardWidth && nc.cardWidth > 0 ? Math.max(0, (w - (n * cw + (n - 1) * CARD_GAP)) / 2) : 0
    const ch = h - bottom
    cards.forEach((c, i) => {
      const cx = x + x0 + i * (cw + CARD_GAP)
      const lift = c === hovered && !c.locked ? -6 : 0
      const ph = Math.max(1, ch - d.textHeight - 8)
      ctx.globalAlpha = c.locked ? 0.45 : c === hovered ? 1 : 0.85
      const ref = c.card.faceDown ? nc.reveal?.back?.trim() ?? '' : c.card.image?.trim() ?? ''
      if (ref) drawCardPicture(ctx, ref, nc, { x: cx + 4, y: y + 4 + lift, w: cw - 8, h: ph })
      else { ctx.strokeStyle = rgba(C.btnDark); ctx.strokeRect(cx + 4.5, y + 4.5 + lift, cw - 9, ph - 1) }
      // the title (Orbitron, highlight colour) and its line as SagaLib lays them out (one label a line, each
      // aligned; the lines at the room's top, middle or bottom, past it when too long)
      if (d.textHeight > 0 && titleFont?.fnt && textFont?.fnt) {
        const lay = titleLayout({ title: titleFont.fnt, text: textFont.fnt }, nc, cw, c.title, c.card.text)
        const roomTop = y + ch - 4 - d.textHeight + lift
        for (const l of lay.lines) { const fnt = l.font === 'title' ? titleFont : textFont; drawLine(ctx, fnt, l.text, cx + 4 + l.x, roomTop + l.y, () => rgba(l.font === 'title' ? C.h : C.text)) }
      }
      ctx.globalAlpha = 1
      cardBoxes.push({ x: cx, y, w: cw, h: ch, option: c.id, locked: c.locked })
    })
    if (nc.detailLine && hovered && textFont) {
      const why = hovered.card.requires?.trim() && hovered.locked ? (hovered.card.locked?.trim() || 'locked') : hovered.card.detail?.trim()
      const t = why ? `${hovered.title}: ${why}` : hovered.title
      const tw0 = textWidth(ctx, textFont, t), da = nc.detailAlign ?? 'center'
      drawLine(ctx, textFont, t, x + (da === 'left' ? PARA_PAD : da === 'right' ? Math.max(0, w - PARA_PAD - tw0) : Math.max(0, (w - tw0) / 2)), y + h - LABEL_H + 4, () => rgba(C.gray))
    }
  }

  function draw() {
    const cv = canvas
    if (!cv || !textFont || !optFont) return
    const ctx = cv.getContext('2d')!
    // The game's interaction dialog (0.98a screenshot): the text column on the LEFT, the visual on
    // the RIGHT, no frame; options are plain numbered lines under "You decide to...".
    const pad = 12
    const compact = !exact
    // #98 (SF_Layout): the text panel the layout gives (its width, where its left edge moves, its height; the picture hidden)
    const lg = textGeometry(view.layout)
    const tx = pad + Math.max(0, lg?.dx ?? 0)
    const tw = lg ? Math.round(lg.w * (D.textWidth / 500)) : D.textWidth
    const gap = 14
    live = []
    // a new step of the dialog: the visuals read memory again (their changes and reactions play)
    const sig = `${view.paragraphs.length}|${view.options.map((o) => o.id).join(",")}`
    freshView = view !== lastView || sig !== lastSig
    lastView = view
    lastSig = sig
    // #97: one of the mod's visuals: a banner goes across the top (the text moves down), a column takes the column's height
    const sv = view.visual.kind === 'sfvisual' ? visualDef(view.visual.id) ?? null : null
    const svPlace = sv ? formatPlace(sv.format) : null
    const banner = sv && svPlace === 'banner' ? frameSize(sv)[1] : 0
    // #99 (SF_Cards): the cards shown now and where; in the picture column they take the picture's place
    const sc = shownCards()
    const cWhere = sc && sc.cards.length ? placeOf(sc.nc) : null
    const cArea = sc ? cardArea(sc.nc) : { w: 0, h: 0 }
    const cardsRight = cWhere === 'visual' || (cWhere === 'column') || (cWhere === 'stage' && !banner)
    cardBoxes = []
    const pictureShown = !lg || lg.picture
    const hasPicture = cardsRight || pictureShown && (view.visual.kind === 'image' || view.visual.kind === 'planet' || view.visual.kind === 'fleets' || view.visual.kind === 'ship' || (!!sv && svPlace !== 'banner'))
    const vw = banner ? D.visualWidth : !pictureShown ? 0 : compact && view.visual.kind === 'none' ? 0 : compact && !hasPicture ? 180 : D.visualWidth
    const vx = tx + tw + gap

    // ---- measure
    const lh = lineHeight(textFont)
    const olh = lineHeight(optFont)
    const laid: { para: Para; lines: string[]; h: number }[] = []
    for (const p of view.paragraphs) {
      const pl = p.placeholder ? [] : wrapText(ctx, textFont, p.text, tw)
      laid.push({ para: p, lines: pl, h: p.placeholder ? p.placeholder.height : Math.max(lh, pl.length * lh) })
    }
    const pgap = Math.round(lh * 0.6)
    const inTextH = cWhere === 'text' ? cArea.h + pgap : 0
    const total = laid.reduce((a, b) => a + b.h + pgap, 0) + inTextH
    // #99: in replace mode the cards' options left the list (the numbers follow what is left)
    const opts = view.options.filter((o) => !o.inCards)
    const sels = view.selectors ?? []
    const oh = olh + 4
    const selH = 2 * oh
    const optsH = opts.length || sels.length ? olh + 8 + opts.length * oh + sels.length * selH : 0
    // a taller or shorter text panel (tall, cinema, a custom height) has that much more or less room
    const avail = D.height - 2 * pad - optsH - 16 - (banner ? banner + 10 : 0) + (lg ? lg.h - TEXT_H : 0)
    const currentH = laid.filter((x) => !x.para.previous).reduce((a, b) => a + b.h + pgap, 0) + inTextH
    overflow = Math.max(0, currentH - avail)
    // #99: a card stage covers the text panel down to the options: the text room is at least the stage's
    const textH = Math.max(Math.min(avail, total), cWhere === 'stage' && banner ? cArea.h : 0)
    const visualH0 = view.visual.kind === 'person' ? 210 : sv && svPlace === 'column' ? D.height - 2 * pad : sv && hasPicture ? frameSize(sv)[1] + 20 : hasPicture ? 320 : 0
    // #99: cards on the right take their set's height
    const visualH = Math.max(visualH0, cardsRight ? cArea.h + 10 : 0)
    CW = Math.max(compact ? vx + vw + pad : pad + tw + gap + D.visualWidth + pad, tx + tw + pad)
    CH = compact ? Math.max(pad + (banner ? banner + 10 : 0) + textH + 16 + optsH + pad, visualH + 2 * pad) : D.height
    cv.width = CW
    cv.height = CH
    ctx.setTransform(1, 0, 0, 1, 0, 0)
    ctx.imageSmoothingEnabled = false
    ctx.fillStyle = '#000'
    ctx.fillRect(0, 0, CW, CH)

    // ---- visual (right); #97: a banner across the top, over the text and the picture column
    const top = pad + (banner ? banner + 10 : 0)
    if (sv && banner) drawSf(ctx, sv, { x: tx, y: pad, w: Math.min(frameSize(sv)[0], vx + D.visualWidth - tx), h: banner })
    else if (vw && !(cardsRight && cWhere !== 'column')) drawPanel(ctx, view.visual, vx, top, vw, CH - top - pad)
    // #99: cards on the right (the picture column, or under the banner in its empty side)
    if (sc && cardsRight) { const w = cWhere === 'column' && banner ? Math.min(cArea.w, 480) : cArea.w; drawCards(ctx, sc, vx + (cWhere === 'column' && banner ? (480 - w) / 2 : 0), top, w, cArea.h) }
    // #98: SF_Layout static: the comm link's flicker, as a few bands of noise over the picture
    if (view.layout?.static && vw) {
      ctx.save()
      for (let k = 0; k < 14; k++) { ctx.fillStyle = `rgba(200,220,255,${0.05 + ((k * 37) % 10) / 80})`; ctx.fillRect(vx, top + ((k * 53) % Math.max(1, CH - top - pad)), vw, 2 + (k % 3)) }
      ctx.restore()
    }

    // ---- text (left, from the top; when longer than the area, the latest text stays visible)
    const area = compact ? textH : avail
    let y = top + Math.min(0, area - total)
    ctx.save()
    ctx.beginPath(); ctx.rect(tx, top, tw + 4, area + 2); ctx.clip()
    for (const blk of laid) {
      const p = blk.para
      ctx.globalAlpha = p.previous ? 0.45 : 1
      const iv = p.visual ? visualDef(p.visual) : undefined
      if (p.placeholder && iv) {
        const [fw, fh] = frameSize(iv)
        const k = Math.min(1, tw / fw)
        drawSf(ctx, iv, { x: tx, y, w: fw * k, h: Math.min(p.placeholder.height, fh * k) })
        y += p.placeholder.height + pgap
        continue
      }
      if (p.placeholder) {
        ctx.strokeStyle = 'rgba(120,140,160,0.6)'; ctx.setLineDash([4, 3])
        ctx.strokeRect(tx + 0.5, y + 0.5, tw - 1, p.placeholder.height - 1); ctx.setLineDash([])
        drawLine(ctx, textFont, p.placeholder.label, tx + 8, y + (p.placeholder.height - lh) / 2, () => rgba(C.gray))
        y += p.placeholder.height + pgap
        continue
      }
      const base = colorOf(p)
      const ranges = highlightRanges(p.text, p.highlights)
      const hcols = p.highlightColors
      let offs = 0
      for (const s of blk.lines) {
        const lineStart = p.text.indexOf(s, offs)
        offs = lineStart >= 0 ? lineStart + s.length : offs
        drawLine(ctx, textFont, s, tx, y, (i) => {
          const at = (lineStart >= 0 ? lineStart : 0) + i
          const r = ranges.findIndex(([a, b]) => at >= a && at < b)
          if (r < 0) return rgba(base)
          const hc = hcols?.[r]
          return hc === 'good' ? rgba(C.good) : hc === 'bad' ? rgba(C.bad) : rgba(C.h)
        })
        y += lh
      }
      if (!blk.lines.length) y += lh
      y += pgap
    }
    // #99: cards in the text, after it (an empty frame stays there after a pick, in game)
    if (sc && cWhere === 'text') { drawCards(ctx, sc, tx, y, Math.min(cArea.w, tw), cArea.h); y += inTextH }
    ctx.restore()
    ctx.globalAlpha = 1

    // ---- options under the text: "You decide to..." then "1. Text [Esc]"
    boxes = []
    bars = []
    if (opts.length || sels.length) {
      let oy = compact ? top + textH + 16 : CH - pad - optsH
      drawLine(ctx, optFont, view.prompt ?? PROMPT_DEFAULT, tx, oy, () => rgba(C.text))
      oy += olh + 8
      // #98: sliders sorted in among the options by their order (as the game does); the rest after
      const drawSlider = (sl: (typeof sels)[number]) => {
        const ox = tx + 18
        drawLine(ctx, optFont!, `${sl.text}: ${sl.value}`, ox, oy, () => rgba(optionColour(sl.color ?? '') ?? C.btn))
        const by = oy + oh + 4, bw = 250, bh = 8
        ctx.fillStyle = rgba(C.btnDark); ctx.fillRect(ox, by, bw, bh)
        const f = sl.max > sl.min ? (sl.value - sl.min) / (sl.max - sl.min) : 0
        ctx.fillStyle = rgba(C.btnBg, 0.8); ctx.fillRect(ox, by, bw * Math.max(0, Math.min(1, f)), bh)
        ctx.strokeStyle = rgba(C.btn, 0.6); ctx.strokeRect(ox + 0.5, by + 0.5, bw - 1, bh - 1)
        bars.push({ x: ox, y: by - 6, w: bw, h: bh + 12, key: sl.key, min: sl.min, max: sl.max })
        oy += selH
      }
      const pending = [...sels].sort((a, b) => (a.order ?? 0) - (b.order ?? 0))
      opts.forEach((o, i) => {
        while (pending.length && pending[0].order !== undefined && pending[0].order < o.order) drawSlider(pending.shift()!)
        const hov = i === hover && o.enabled
        const own = o.color && o.color !== 'story' ? optionColour(o.color) : null
        const textCol = !o.enabled ? rgba(C.gray, 0.8) : o.story || o.color === 'story' ? rgba(C.story) : hov ? 'rgb(235,250,255)' : own ? rgba(own) : rgba(C.btn)
        const num = i < 9 ? `${i + 1}. ` : i === 9 ? '0. ' : ''
        const ox = tx + 18
        const nw = textWidth(ctx, optFont!, num)
        drawLine(ctx, optFont!, num, ox, oy, () => (o.enabled ? rgba(C.key) : textCol))
        let label = o.text + (o.story ? ` [${o.story.cost} story point${o.story.cost === 1 ? '' : 's'}]` : '')
        const sc = o.shortcut ? (o.shortcut === 'ESCAPE' || o.shortcut === 'ESC' ? 'Esc' : o.shortcut) : ''
        drawLine(ctx, optFont!, label, ox + nw, oy, () => textCol)
        let w = nw + textWidth(ctx, optFont!, label)
        if (sc) {
          label = ` [${sc}]`
          drawLine(ctx, optFont!, label, ox + w, oy, (k) => (k === 1 || k === label.length - 1 ? textCol : rgba(C.key)))
          w += textWidth(ctx, optFont!, label)
        }
        boxes.push({ x: ox, y: oy, w: Math.max(w, 40), h: oh, o })
        oy += oh
      })
      // #98 (AddSelector): the sliders after the options (vanilla's is 250 wide)
      for (const sl of pending) drawSlider(sl)
    }

    // #99: a card stage: an opaque backdrop over the text under the banner, the cards across at its top
    if (sc && cWhere === 'stage' && banner) {
      const full = Math.min(STAGE_W, vx + D.visualWidth - tx)
      const sh = Math.max(cArea.h, area)
      ctx.fillStyle = '#000'; ctx.fillRect(tx, top, full, sh)
      const w = Math.min(cArea.w, full)
      drawCards(ctx, sc, tx + (full - w) / 2, top, w, cArea.h)
    }

    // ---- ruler: the right edge of the text column, red when the text is too long for the window
    ctx.strokeStyle = overflow ? 'rgba(255,107,107,0.9)' : 'rgba(80,90,130,0.5)'
    ctx.setLineDash([3, 3])
    ctx.beginPath(); ctx.moveTo(tx + tw + 4.5, top); ctx.lineTo(tx + tw + 4.5, top + area); ctx.stroke()
    ctx.setLineDash([])
    schedule()
  }

  /** #98: an option's colour as SetOptionColor reads it (vanilla Token.getColor): a name, "r,g,b,a" or a settings colour. */
  function optionColour(c: string): number[] | null {
    switch (c) {
      case 'bad': return C.bad
      case 'good': return C.good
      case 'highlight': case 'h': return C.h
      case 'gray': case 'grey': return C.gray
      case 'story': return C.story
      case '': return null
    }
    const n = c.split(',').map((x) => Number(x.trim()))
    if (n.length === 4 && n.every((x) => Number.isFinite(x))) return n
    return app.index?.ui.colors[c] ?? null
  }

  /** #98 (SF_OptionPicture): the picture an option's tooltip shows: a game path to draw, or a label for what can't be drawn here. */
  function tipPicture(ref: string): { src: string | null; label: string } {
    const r = ref.replace(/#.*$/, '')
    if (r.startsWith('person:')) return { src: person(r.slice(7))?.portrait ?? null, label: r }
    if (r.startsWith('item:')) return { src: icon(r.slice(5)), label: r }
    if (r.startsWith('ship:')) return { src: refPath(r), label: `ship ${r.slice(5)}` }
    if (r.includes('/')) return { src: r, label: r }
    if (visualDef(r)) return { src: null, label: `visual ${r} (its first frame in game)` }
    const [cat, key] = r.includes(':') ? r.split(':') : ['illustrations', r]
    return { src: illustration(cat, key), label: r }
  }
  let tipUrls = $state<Record<string, string | null>>({})
  function tipUrl(path: string | null): string | null {
    if (!path) return null
    if (!(path in tipUrls)) { tipUrls[path] = null; images.url(path).then((u) => { tipUrls[path] = u ?? null }) }
    return tipUrls[path]
  }

  function drawPanel(ctx: CanvasRenderingContext2D, v: VisualState, x: number, y: number, w: number, h: number) {
    if (v.kind === 'sfvisual') {
      const def = visualDef(v.id)
      if (!def) { if (textFont) drawLine(ctx, textFont, `visual ${v.id} (not in the mod)`, x + 8, y + 8, () => rgba(C.gray)); return }
      // the picture column is 480 wide; narrower pictures sit by their align, pictures hang from its top
      const k = w / 480
      const [fw, fh] = frameSize(def)
      const pw = Math.min(w, fw * k), ph = formatPlace(def.format) === 'column' && !def.height ? h : fh * k
      const px = pw >= w || def.align === 'inner' ? x : def.align === 'outer' ? x + w - pw : x + (w - pw) / 2
      drawSf(ctx, def, { x: px, y, w: pw, h: ph })
      return
    }
    const people = v.kind === 'person' ? [v.person, v.second, v.third].filter(Boolean) as string[] : []
    if (people.length) {
      const size = people.length > 1 ? 96 : 128
      people.forEach((id, i) => {
        const look = person(id)
        const px = x + 8 + i * (size + 10)
        needImage(look?.portrait)
        const im = look?.portrait ? imgs[look.portrait] : null
        ctx.strokeStyle = 'rgba(58,111,127,1)'
        ctx.strokeRect(px + 0.5, y + 0.5, size, size)
        if (im) ctx.drawImage(im, px + 1, y + 1, size - 1, size - 1)
        else { ctx.fillStyle = '#0d1820'; ctx.fillRect(px + 1, y + 1, size - 1, size - 1) }
        if (i === 0 && look && textFont) {
          let ty = y + size + 8
          drawLine(ctx, textFont, look.name, px, ty, () => rgba(C.text)); ty += lineHeight(textFont) + 2
          if (look.rank) { for (const l of wrapText(ctx, textFont, look.rank, w - 16)) { drawLine(ctx, textFont, l, px, ty, () => rgba(C.gray)); ty += lineHeight(textFont) } }
          if (look.faction) {
            needImage(look.crest)
            const cr = look.crest ? imgs[look.crest] : null
            if (cr) ctx.drawImage(cr, px, ty + 2, 16, 16)
            drawLine(ctx, textFont, look.faction, px + 22, ty + 3, () => rgba(look.factionColor ?? C.btn))
          }
        }
      })
      return
    }
    const label = (s: string) => { if (textFont) drawLine(ctx, textFont, s, x + 8, y + 8, () => rgba(C.gray)) }
    if (v.kind === 'image') {
      const p = illustration(v.category, v.key)
      needImage(p)
      const im = p ? imgs[p] : null
      if (im) { const s = Math.min(w / im.width, (h * 0.75) / im.height); ctx.drawImage(im, x, y, im.width * s, im.height * s) }
      else label(`illustration ${v.key}${p ? '' : ' (not found)'}`)
    } else if (v.kind === 'planet') {
      const r = Math.min(w, h) * 0.32
      const g = ctx.createRadialGradient(x + w / 2 - r / 3, y + r * 1.2 - r / 3, r / 6, x + w / 2, y + r * 1.2, r)
      g.addColorStop(0, '#5a7d8c'); g.addColorStop(1, '#0d1a22')
      ctx.fillStyle = g; ctx.beginPath(); ctx.arc(x + w / 2, y + r * 1.2, r, 0, Math.PI * 2); ctx.fill()
      label(`${v.entity}${v.info ? ' · planet info' : ''}`)
    } else if (v.kind !== 'none') {
      ctx.strokeStyle = 'rgba(120,140,160,0.5)'; ctx.setLineDash([4, 3]); ctx.strokeRect(x + 0.5, y + 0.5, w - 1, 200); ctx.setLineDash([])
      label(v.kind === 'mapMarker' ? `map marker: ${v.entity}` : v.kind === 'fleets' ? `fleets: ${v.key}` : v.kind === 'ship' ? `ship: ${v.variant}` : 'default visual (the entity)')
    }
  }

  // #97: a visual's clock starts when it appears (a new SF_Visual or picture)
  $effect(() => {
    const ids = new Set<string>([...(view.visual.kind === 'sfvisual' ? [view.visual.id] : []), ...view.paragraphs.filter((p) => p.visual).map((p) => p.visual!)])
    for (const k of [...vClock.keys()]) if (!ids.has(k)) vClock.delete(k)
  })
  $effect(() => {
    // redraw when anything drawn changes
    void [view, view.paragraphs.length, view.options.length, textFont, optFont, imgs, hover, scale, W, H, exact, project.m?.visuals]
    JSON.stringify(view)
    draw()
  })

  function canvasAt(e: MouseEvent): { x: number; y: number } {
    const r = canvas!.getBoundingClientRect()
    return { x: ((e.clientX - r.left) / r.width) * CW, y: ((e.clientY - r.top) / r.height) * CH }
  }
  function at(e: MouseEvent): number {
    const { x, y } = canvasAt(e)
    return boxes.findIndex((b) => x >= b.x && x <= b.x + b.w && y >= b.y && y <= b.y + b.h)
  }
  /** #98: a slider under the mouse, and the value there. */
  function barAt(e: MouseEvent, b?: (typeof bars)[number]): { bar: (typeof bars)[number]; value: number } | null {
    const { x, y } = canvasAt(e)
    const bar = b ?? bars.find((k) => x >= k.x - 4 && x <= k.x + k.w + 4 && y >= k.y && y <= k.y + k.h)
    if (!bar) return null
    const f = Math.max(0, Math.min(1, (x - bar.x) / bar.w))
    return { bar, value: Math.round(bar.min + f * (bar.max - bar.min)) }
  }
  function down(e: MouseEvent) {
    const hit = onSlide ? barAt(e) : null
    if (hit) { dragging = hit.bar; onSlide!(hit.bar.key, hit.value) }
  }
  function move(e: MouseEvent) {
    const r = canvas!.getBoundingClientRect()
    mouseTarget = { x: Math.max(-1, Math.min(1, ((e.clientX - r.left) / r.width) * 2 - 1)), y: Math.max(-1, Math.min(1, -(((e.clientY - r.top) / r.height) * 2 - 1))) }
    schedule()
    if (dragging && onSlide) { const hit = barAt(e, dragging); if (hit) onSlide(hit.bar.key, hit.value); return }
    // #99: a card under the mouse (it lifts; its detail shows; its hover may change the scene)
    const cp = canvasAt(e)
    const cb = cardBoxes.find((b) => cp.x >= b.x && cp.x <= b.x + b.w && cp.y >= b.y && cp.y <= b.y + b.h)
    if ((cb?.option ?? null) !== cardHover) { cardHover = cb?.option ?? null; draw() }
    const i = cb ? -1 : at(e)
    hover = i
    const o = boxes[i]?.o
    const pic = o?.picture ? { ...tipPicture(o.picture), w: o.pictureW } : undefined
    tip = o?.tooltip || pic ? { x: e.offsetX + 12, y: e.offsetY - 10, text: o?.tooltip ?? '', picture: pic } : null
  }
  function click(e: MouseEvent) {
    if (dragging) { dragging = null; return }
    const cp = canvasAt(e)
    const cb = cardBoxes.find((b) => cp.x >= b.x && cp.x <= b.x + b.w && cp.y >= b.y && cp.y <= b.y + b.h)
    // a locked card can't be picked (SagaLib shows why on its detail line)
    if (cb) { if (!cb.locked) (onCard ?? onSelect)?.(cb.option); return }
    const i = at(e)
    const o = boxes[i]?.o
    if (o?.enabled && onSelect) onSelect(o.id)
  }
  function key(e: KeyboardEvent) {
    if (!onSelect) return
    const n = e.key === '0' ? 9 : Number(e.key) - 1
    const o = view.options.filter((x) => !x.inCards)[n]
    if (o?.enabled) onSelect(o.id)
    if (e.key === 'Escape') { const esc = view.options.find((x) => x.shortcut === 'ESCAPE' || x.shortcut === 'ESC'); if (esc?.enabled) onSelect(esc.id) }
  }
</script>

<div class="wrap">
  <!-- svelte-ignore a11y_no_noninteractive_tabindex, a11y_no_noninteractive_element_interactions -->
  <div class="cv" tabindex="0" role="application" aria-label="Dialog preview" onkeydown={key} bind:clientWidth={boxW} bind:clientHeight={boxH}>
    <canvas bind:this={canvas} style="width:{CW * fitScale * scale}px;height:{CH * fitScale * scale}px" class:click={!!onSelect && (hover >= 0 || !!cardHover)}
      onmousemove={move} onmouseleave={() => { hover = -1; tip = null; dragging = null; cardHover = null }} onmousedown={down} onclick={click}></canvas>
    {#if tip}<div class="tip" style="left:{tip.x}px;top:{tip.y}px">{#if tip.text}<div>{tip.text}</div>{/if}{#if tip.picture}{@const u = tipUrl(tip.picture.src)}{#if u}<img src={u} alt={tip.picture.label} style="max-width:{Math.min(300, tip.picture.w ?? 300)}px" />{:else}<div class="tipic">{tip.picture.label}</div>{/if}{/if}</div>{/if}
  </div>
  <div class="status">
    <span>{textFont?.fallback ? 'game font missing: system font (line breaks may differ)' : 'game font'} · dialog {W}×{H}</span>
    {#if view.layout}<span title="SF_Layout: the stage layout in force">layout: {LAYOUT_PRESETS.find((x) => x.id === view.layout?.preset)?.label ?? view.layout.preset}{view.layout.font ? ` · font ${LAYOUT_FONTS.find((f) => f.id === view.layout?.font)?.label ?? view.layout.font} (drawn in the default font here)` : ''}{view.layout.static ? ' · comm static' : ''}</span>{/if}<button class="lnk" onclick={() => (exact = !exact)}>{exact ? 'compact' : 'whole window 1:1'}</button><span>{Math.round(fitScale * 100)}%</span>
    {#if overflow}<span class="bad">text overflows the window by {Math.round(overflow)} px</span>{/if}
    {#if view.options.length > 10}<span class="warn">{view.options.length} options: only the first 10 get a number key</span>{/if}
  </div>
</div>

<style>
  .wrap { display: flex; flex-direction: column; height: 100%; min-height: 0; }
  .cv { position: relative; overflow: auto; flex: 1; min-height: 0; background: #000; outline: none; }
  canvas { display: block; image-rendering: pixelated; }
  canvas.click { cursor: pointer; }
  .tip img { display: block; margin-top: 4px; }
  .tipic { margin-top: 4px; padding: 10px; border: 1px dashed #3a6f7f; color: #8ab; font-size: 11px; }
  .tip { position: absolute; max-width: 280px; background: #0d1a20; border: 1px solid #3a6f7f; padding: 6px 8px; font-size: 12px; color: #dce; pointer-events: none; z-index: 2; }
  .status { display: flex; gap: 12px; font-size: 11px; color: var(--muted); padding: 2px 8px; background: var(--panel); border-top: 1px solid var(--border); }
  .bad { color: var(--bad); }
  .lnk { border: none; background: none; padding: 0; font-size: 11px; color: var(--accent); }
  .warn { color: var(--warn); }
</style>
