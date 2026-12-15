/**
 * Task #99 (S3 of mods/SagaLib/docs/PRESENTATION.md "Saga Forge: the final list", sections 1c, E3,
 * E11): a Dialog node's options as cards or an icon bar (SagaLib 1.5 SF_Cards), and card dialogs
 * (one-off dialogs: replace mode, a card stage, locked cards, hover detail and hover scene, face-down
 * cards with the result in memory).
 *
 * The node holds the set's settings (`cards`) and each option its card (`card`); Export writes the set
 * into the mod's visuals file (`cards`, as SagaLib reads it) and `SF_Cards <set> <where>` after the
 * node's options. Everything here is pure: sizes as SagaLib lays the cards out (ui/CardsPanel,
 * rulecmd/SF_Cards), card text measured in the game's fonts (E11), and the reveal as Play runs it.
 */
import type { BMFont } from './bmfont'
import { labelWidth } from './bmfont'
import type { DialogNode, NodeCards, OptionCard, OptionDef, QuestPlan } from './model'

/** SagaLib CardsPanel: the gap between cards, the detail line's height, the title box's inset. */
/**
 * PARA_PAD: what a paragraph label in a tooltip keeps clear on each side, at most (in game before #99, a
 * 96-px title box: "Six of Hearts", 86 by the game's measure, on one line; "Illicit little lilies", 97,
 * wrapped; so 0 to 5): the detail line is one. TITLE_PAD: SagaLib's default titlePad (it wraps card titles
 * itself since #99, one label a line).
 */
export const CARD_GAP = 8, LABEL_H = 22, TITLE_INSET = 8, PARA_PAD = 5, TITLE_PAD = 4
/** SagaLib Formats: the dialog's text panel (500), the gap, the picture column (480): a stage is all three wide. */
export const STAGE_W = 500 + 10 + 480, COLUMN_W = 480

export const CARD_PLACES: { id: NonNullable<NodeCards['where']>; label: string; help: string }[] = [
  { id: 'visual', label: 'Right: in the picture column', help: "The cards take the picture's place on the right while the node shows (the default). The option list stays as it is." },
  { id: 'column', label: 'Under a banner, in its empty side', help: 'Under a banner shown by this node or before: in the side its text leaves empty (the picture column, or the left with "text on the right"). Without a banner, or with the text across: the picture column.' },
  { id: 'text', label: 'In the text', help: 'In the text, after the node\'s text. A panel can\'t be taken out of the text, so after a pick an empty frame stays there, and earlier sets stay in the text history.' },
  { id: 'stage', label: 'Card stage (card dialog)', help: 'A card dialog: the cards across the dialog under a banner, on a backdrop that covers the text. Needs a banner shown by this node or before; the next node shows the text again.' }
]

/** A set's defaults as SagaLib reads them (VisualsDef.cardSet). */
export function setDefaults(nc: NodeCards): Required<Pick<NodeCards, 'width' | 'height' | 'size' | 'radius' | 'textHeight' | 'fit'>> {
  const icons = nc.style === 'icons'
  const size = nc.size ?? 64
  return { width: nc.width ?? 480, height: nc.height ?? (icons ? size + 26 : 300), size, radius: nc.radius ?? (icons ? 6 : 10), textHeight: nc.textHeight ?? 64, fit: nc.fit ?? 'cover' }
}

/** Where the cards go: the editor always writes it (SagaLib's own default for icons is the text; Saga Forge's is the right side). */
export const placeOf = (nc: NodeCards): NonNullable<NodeCards['where']> => nc.where ?? 'visual'

/** The options that have a card, in order. */
export const cardOptions = (n: Pick<DialogNode, 'options'>): OptionDef[] => n.options.filter((o) => !!o.card)

/** A card's title: its own, or the option's text. */
export const cardTitle = (o: OptionDef): string => (o.card?.title?.trim() ? o.card.title.trim() : o.text)

/** Card-dialog features in use (the one-off kind the editor warns about), in words. */
export function cardDialogFeatures(n: Pick<DialogNode, 'options' | 'cards'>): string[] {
  const nc = n.cards
  if (!nc) return []
  const cs = cardOptions(n).map((o) => o.card!)
  return [
    ...(nc.replace ? ['replace mode'] : []),
    ...(placeOf(nc) === 'stage' ? ['a card stage'] : []),
    ...(nc.reveal || cs.some((c) => c.faceDown) ? ['face-down cards'] : []),
    ...(cs.some((c) => c.requires?.trim()) ? ['locked cards'] : []),
    ...(cs.some((c) => c.hover?.visual) ? ['a hover that changes the scene'] : [])
  ]
}
/** A card dialog: a set with any of the one-off features. */
export const isCardDialog = (n: Pick<DialogNode, 'options' | 'cards'>): boolean => cardDialogFeatures(n).length > 0

/** The set's id in the visuals file (the quest id carries the mod's prefix). */
export const cardSetId = (q: Pick<QuestPlan, 'id'>, n: Pick<DialogNode, 'id'>): string => `${q.id}_${n.id}_cards`
/** Where a reveal's outcome goes (`<key>_value`, `_title`, `_result`). */
export const revealMemory = (q: Pick<QuestPlan, 'id'>, n: Pick<DialogNode, 'id' | 'cards'>): string => n.cards?.reveal?.memory?.trim() || `$global.${q.id}_${n.id}`

/** A card set as the visuals file holds it (SagaLib VisualsDef.CardSet). */
export interface RuntimeCard { option: string; title?: string; text?: string; image?: string; detail?: string; requires?: string; locked?: string; hover?: { visual: string; layer: string; to?: string }; faceDown?: boolean; value?: number }
export interface RuntimeCardSet {
  id: string; style?: 'icons'; width?: number; height?: number; size?: number; radius?: number; cardWidth?: number; textHeight?: number; deal?: number
  replace?: boolean; detailLine?: boolean; fit?: string
  titleAlign?: string; titlePad?: number; detailAlign?: string
  reveal?: { back: string; memory?: string; showAll?: boolean; hold?: number; say?: string; sayOthers?: string; deck: { image: string; title: string; value: number }[] }
  cards: RuntimeCard[]
}

type Res = (ref: string) => string
const same: Res = (r) => r
const put = (o: Record<string, unknown>, k: string, v: unknown) => { if (v !== undefined && v !== null && v !== '' && v !== false) o[k] = v }

/** A card as SagaLib reads it. */
function runtimeCard(oid: string, o: OptionDef, c: OptionCard, res: Res): RuntimeCard {
  const out: Record<string, unknown> = { option: oid }
  put(out, 'title', c.faceDown ? (c.title?.trim() || 'Face down') : cardTitle(o))
  put(out, 'text', c.text?.trim())
  if (c.image?.trim()) out.image = res(c.image.trim())
  put(out, 'detail', c.detail?.trim())
  put(out, 'requires', c.requires?.trim())
  put(out, 'locked', c.requires?.trim() ? c.locked?.trim() : undefined)
  if (c.hover?.visual?.trim() && c.hover.layer?.trim()) { const to = c.hover.to?.trim() || 'show'; out.hover = { visual: c.hover.visual.trim(), layer: c.hover.layer.trim(), to: /^(show|hide)$/.test(to) ? to : res(to) } }
  if (c.faceDown) out.faceDown = true
  else if (c.value != null && Number.isFinite(c.value)) out.value = c.value
  return out as unknown as RuntimeCard
}

/**
 * The node's card set as SagaLib reads it (the visuals file's `cards`). `optId`: the option's exported
 * id; `res`: how image references are written (crops as views).
 */
export function runtimeCardSet(q: Pick<QuestPlan, 'id'>, n: DialogNode, optId: (o: OptionDef) => string, res: Res = same): RuntimeCardSet | null {
  const nc = n.cards
  if (!nc) return null
  const out: Record<string, unknown> = { id: cardSetId(q, n) }
  if (nc.style === 'icons') out.style = 'icons'
  for (const k of ['width', 'height', 'size', 'radius', 'cardWidth', 'textHeight', 'deal'] as const) if (nc[k] != null && Number.isFinite(nc[k])) out[k] = nc[k]
  if (nc.replace) out.replace = true
  if (nc.detailLine) out.detailLine = true
  if (nc.fit && nc.fit !== 'cover') out.fit = nc.fit
  // #99: the titles' and the detail line's alignment (SagaLib's defaults: center, 4, center)
  if (nc.titleAlign && nc.titleAlign !== 'center') out.titleAlign = nc.titleAlign
  if (nc.titlePad != null && Number.isFinite(nc.titlePad) && nc.titlePad !== TITLE_PAD) out.titlePad = nc.titlePad
  if (nc.detailAlign && nc.detailAlign !== 'center') out.detailAlign = nc.detailAlign
  const r = nc.reveal
  if (r) {
    const rv: Record<string, unknown> = { back: r.back?.trim() ? res(r.back.trim()) : '', memory: revealMemory(q, n) }
    if (r.showAll === false) rv.showAll = false
    if (r.hold != null && Number.isFinite(r.hold)) rv.hold = r.hold
    // SagaLib's own defaults name "the %s"; an empty line in the editor means none
    if (r.say !== undefined) rv.say = r.say
    if (r.sayOthers !== undefined) rv.sayOthers = r.sayOthers
    rv.deck = r.deck.filter((d) => d.image?.trim()).map((d) => ({ image: res(d.image.trim()), title: d.title, value: d.value }))
    out.reveal = rv
  }
  out.cards = cardOptions(n).map((o) => runtimeCard(optId(o), o, o.card!, res))
  return out as unknown as RuntimeCardSet
}

/** The SF_Cards line the node writes after its options. */
export const cardsLine = (q: Pick<QuestPlan, 'id'>, n: DialogNode): string => `SF_Cards ${cardSetId(q, n)} ${placeOf(n.cards!)}`

// ---------------------------------------------------------------- sizes (SagaLib SF_Cards, CardsPanel)

/**
 * The area the cards are laid out in, as SF_Cards places the set: the picture column and the text take
 * the set's width; under a banner at most the column's 480; a stage at most the whole dialog (990).
 */
export function cardArea(nc: NodeCards): { w: number; h: number } {
  const d = setDefaults(nc)
  switch (placeOf(nc)) {
    case 'column': return { w: Math.min(d.width, COLUMN_W), h: d.height }
    case 'stage': return { w: Math.min(d.width, STAGE_W), h: d.height }
    default: return { w: d.width, h: d.height }
  }
}

/** Each card's width for `count` cards (fixed, or the area shared out), and the room its title wraps in. */
export function cardWidthOf(nc: NodeCards, count: number): { card: number; title: number } {
  const { w } = cardArea(nc)
  const n = Math.max(1, count)
  const card = nc.cardWidth && nc.cardWidth > 0 ? nc.cardWidth : (w - CARD_GAP * (n - 1)) / n
  return { card, title: card - TITLE_INSET - 2 * titlePadOf(nc, card) }
}

/** The room kept clear on each side of a title (SagaLib: titlePad, at most a quarter of the title box). */
export const titlePadOf = (nc: NodeCards, card: number): number => Math.max(0, Math.min(nc.titlePad ?? TITLE_PAD, (card - TITLE_INSET) / 4))

export const TITLE_ALIGNS = ['left', 'center', 'right'] as const

/** The row of fixed-width cards is wider than its area (SagaLib centres it and lets it run over). */
export function rowOverflow(nc: NodeCards, count: number): number {
  if (!nc.cardWidth || nc.cardWidth <= 0) return 0
  const n = Math.max(1, count)
  return Math.max(0, n * nc.cardWidth + (n - 1) * CARD_GAP - cardArea(nc).w)
}

// ---------------------------------------------------------------- card text length (E11)

/** The fonts a card's text is drawn in: the title (TooltipMaker setParaFontOrbitron = orbitron12condensed) and the line and detail (defaultFont, insignia15LTaa). */
export const TITLE_FONT = 'graphics/fonts/orbitron12condensed.fnt'
export const TEXT_FONT = 'defaultFont'
export interface CardFonts { title: BMFont; text: BMFont }

/**
 * A line's width as the game's labels measure it (LabelAPI.computeTextWidth): each glyph's xoffset plus
 * xadvance, with kerning (bmfont `labelWidth`). Since #99 SagaLib wraps card titles itself with that
 * measure, to the title box less titlePad (4) on each side. Test 99 (e) run 2 (2026-12-04): "Ace of
 * Spades" (87 by advances, 98 by this) wrapped in a 88-px title box, so advances alone were too short.
 */
export function gameWidth(f: BMFont, s: string): number {
  return labelWidth(f, s)
}

/** Word-wraps a text as the game's labels do (at spaces; a word longer than the width on a line of its own). */
export function gameWrap(f: BMFont, text: string, width: number): string[] {
  const out: string[] = []
  for (const hard of text.split('\n')) {
    let line = ''
    for (const w of hard.split(/ +/).filter(Boolean)) {
      const cand = line ? `${line} ${w}` : w
      if (!line || gameWidth(f, cand) <= width) line = cand
      else { out.push(line); line = w }
    }
    out.push(line)
  }
  return out
}

export interface CardTextIssue {
  /** The option the issue is on (empty: the set's own). */
  option?: string
  level: 'warning' | 'info'
  message: string
  /** A title too long for the set's title room (titleRoomToFit grows it). */
  room?: boolean
}

export interface TitleLine { text: string; font: 'title' | 'text'; w: number; /** From the title box's left. */ x: number; /** From the room's top (negative: above it, on the picture). */ y: number }

/**
 * SagaLib's layout of a card's title and its line (CardsPanel.titleBox, core/TextWrap, since #99): wrapped
 * with the font's measure to the title box less titlePad on each side, one label a line, each line left,
 * center or right; the lines from the room's top, a title too long running down past the card (#99 run 3:
 * vertical placements dropped, so a row's titles all start on one line).
 */
export function titleLayout(f: CardFonts, nc: NodeCards, card: number, title: string, text?: string): { lines: TitleLine[]; height: number; room: number; over: number } {
  const room = setDefaults(nc).textHeight
  const pad = titlePadOf(nc, card), inner = Math.max(8, card - TITLE_INSET - 2 * pad)
  const raw: Omit<TitleLine, 'x'>[] = []
  let y = 0
  for (const l of title ? gameWrap(f.title, title, inner) : []) { raw.push({ text: l, font: 'title', w: gameWidth(f.title, l), y }); y += f.title.lineHeight }
  if (text?.trim()) { y += 2; for (const l of gameWrap(f.text, text.trim(), inner)) { raw.push({ text: l, font: 'text', w: gameWidth(f.text, l), y }); y += f.text.lineHeight } }
  const align = nc.titleAlign ?? 'center'
  return { lines: raw.map((r) => ({ ...r, x: pad + (align === 'left' ? 0 : align === 'right' ? inner - r.w : (inner - r.w) / 2), y: r.y })), height: y, room, over: Math.max(0, y - room) }
}

/** Where a title too long for its room goes (SagaLib: always from the room's top). */
const OVERFLOW = "it runs down past the card's bottom"

/**
 * The title room every title of the set fits in (each card's title and line, and for face-down cards the
 * deck's titles), at the cards' width; null if the set shows no titles or the room is big enough already.
 * Titles with $tokens are filled in by the game: not counted.
 */
export function titleRoomToFit(n: Pick<DialogNode, 'options' | 'cards'>, f: CardFonts): number | null {
  const nc = n.cards
  if (!nc || nc.style === 'icons') return null
  const opts = cardOptions(n)
  if (!opts.length) return null
  const d = setDefaults(nc)
  if (d.textHeight <= 0) return null
  const { title: tw } = cardWidthOf(nc, opts.length)
  const tokens = (s: string) => /\$[A-Za-z]/.test(s)
  let need = 0
  for (const o of opts) {
    const c = o.card!
    const t = c.faceDown ? (c.title?.trim() || 'Face down') : cardTitle(o)
    if (!tokens(t) && !tokens(c.text ?? '')) need = Math.max(need, titleFit(f, t, c.text, tw, d.textHeight).height)
  }
  if (opts.some((o) => o.card!.faceDown)) for (const dc of nc.reveal?.deck ?? []) if (dc.title && !tokens(dc.title)) need = Math.max(need, titleFit(f, dc.title, undefined, tw, d.textHeight).height)
  return need > d.textHeight ? Math.ceil(need) : null
}

/** A card's title and line in its room (`textHeight`): the lines each takes and whether they fit. */
export function titleFit(f: CardFonts, title: string, text: string | undefined, width: number, room: number): { lines: string[]; textLines: string[]; height: number; fits: boolean; widest: number } {
  const lines = title ? gameWrap(f.title, title, width) : []
  const textLines = text?.trim() ? gameWrap(f.text, text.trim(), width) : []
  // SagaLib: the title in orbitron (its line height), then the line in the default font 2 px under it
  const height = lines.length * f.title.lineHeight + (textLines.length ? 2 + textLines.length * f.text.lineHeight : 0)
  const widest = Math.max(0, ...lines.map((l) => gameWidth(f.title, l)))
  return { lines, textLines, height, fits: height <= room, widest }
}

/**
 * E11: every title a card of the set can show, measured at the card's width in the game's fonts: each
 * card's own, and for face-down cards every title of the deck (the longest one counts: any card may be
 * dealt); then the detail line (the title and the detail or the lock's reason on one line, cut at the
 * set's width), and an icon bar's line. Titles with $tokens are filled in by the game: not measured.
 */
export function cardTextIssues(n: Pick<DialogNode, 'options' | 'cards'>, f: CardFonts): CardTextIssue[] {
  const nc = n.cards
  if (!nc) return []
  const out: CardTextIssue[] = []
  const opts = cardOptions(n)
  if (!opts.length) return out
  const d = setDefaults(nc)
  const area = cardArea(nc)
  const icons = nc.style === 'icons'
  const tokens = (s: string) => /\$[A-Za-z]/.test(s)
  const linesWord = (k: number) => `${k} line${k === 1 ? '' : 's'}`
  if (!icons && d.textHeight > 0) {
    const { card, title: tw } = cardWidthOf(nc, opts.length)
    const roomLines = Math.floor(d.textHeight / f.title.lineHeight)
    for (const o of opts) {
      const c = o.card!
      const t = c.faceDown ? (c.title?.trim() || 'Face down') : cardTitle(o)
      if (tokens(t) || tokens(c.text ?? '')) continue
      const fit = titleFit(f, t, c.text, tw, d.textHeight)
      if (!fit.fits) out.push({ option: o.id, level: 'warning', room: true, message: `the card "${t}" needs ${linesWord(fit.lines.length)} of title${fit.textLines.length ? ` and ${linesWord(fit.textLines.length)} of text` : ''} (${fit.height} px) at ${Math.round(card)} px wide: the room under the picture is ${d.textHeight} px (about ${linesWord(roomLines)} of title), so ${OVERFLOW}. Grow the room (Title room › Fit), widen the cards, or shorten it.` })
    }
    // a face-down card shows the deck's titles once turned: the longest one counts
    if (opts.some((o) => o.card!.faceDown) && nc.reveal?.deck.length) {
      let worst: { t: string; fit: ReturnType<typeof titleFit> } | null = null
      for (const dc of nc.reveal.deck) {
        if (!dc.title || tokens(dc.title)) continue
        const fit = titleFit(f, dc.title, undefined, tw, d.textHeight)
        if (!worst || fit.height > worst.fit.height || (fit.height === worst.fit.height && fit.widest > worst.fit.widest)) worst = { t: dc.title, fit }
      }
      if (worst && !worst.fit.fits) out.push({ level: 'warning', room: true, message: `the deck's longest title, "${worst.t}", needs ${linesWord(worst.fit.lines.length)} (${worst.fit.height} px) at ${Math.round(card)} px wide, and a face-down card shows it once turned: the room is ${d.textHeight} px (about ${linesWord(roomLines)}), so ${OVERFLOW}. Grow the room (Title room › Fit), widen the cards, or shorten the deck's titles.` })
    }
  }
  // the detail line (cards) or the icon bar's line: one line across the set, cut at its width
  if (icons || nc.detailLine) {
    // a one-line label across the set, with the same padding as the titles
    const w = area.w - 2 * PARA_PAD
    for (const o of opts) {
      const c = o.card!
      const t = c.faceDown ? (c.title?.trim() || 'Face down') : cardTitle(o)
      const said = [icons ? c.text?.trim() : c.detail?.trim(), c.requires?.trim() ? (c.locked?.trim() || 'locked') : undefined].filter((x): x is string => !!x)
      for (const s of said) {
        const line = `${t}: ${s}`
        if (tokens(line)) continue
        const lw = gameWidth(f.text, line)
        if (lw > w) out.push({ option: o.id, level: 'warning', message: `the line under the cards for "${t}" ("${line}") is ${lw} px wide in the game's font, and the line is one line ${Math.round(w)} px wide: the end is cut off. Shorten its ${icons ? 'text' : s === c.detail?.trim() ? 'detail' : 'lock reason'}.` })
      }
    }
  }
  return out
}

// ---------------------------------------------------------------- the reveal (Play)

export interface RevealOutcome { value: number; title: string; result: 'win' | 'tie' | 'lose'; others: string[] }

/**
 * A pick in a reveal set as SagaLib scores it (CardsPanel.deal / score): the deck shuffled, a card dealt
 * to each face-down card; the picked card's value (dealt, or a face-up card's own) against the best of
 * the other dealt cards. `shown`: the set's cards whose option is in the dialog, in order.
 */
export function revealPick(nc: NodeCards, shown: { option: string; card: OptionCard; title: string }[], picked: string, random: () => number = Math.random): RevealOutcome | null {
  const r = nc.reveal
  if (!r) return null
  const deck = r.deck.filter((d) => d.image?.trim())
  for (let i = deck.length - 1; i > 0; i--) { const j = Math.floor(random() * (i + 1)); [deck[i], deck[j]] = [deck[j], deck[i]] }
  let next = 0
  const dealt = shown.map((s) => (s.card.faceDown && next < deck.length ? deck[next++] : null))
  const i = shown.findIndex((s) => s.option === picked)
  if (i < 0) return null
  const mine = dealt[i] ? dealt[i]!.value : (shown[i].card.value ?? 0)
  const title = dealt[i] ? dealt[i]!.title : shown[i].title
  let best = -Infinity
  const others: string[] = []
  dealt.forEach((d, k) => { if (k !== i && d) { best = Math.max(best, d.value); others.push(d.title) } })
  return { value: mine, title, result: best === -Infinity || mine > best ? 'win' : mine === best ? 'tie' : 'lose', others }
}

/** SagaLib's own lines for a reveal (VisualsDef.Reveal), when the set doesn't give its own. */
export const SAY_DEFAULT = 'You turn over the %s.', SAY_OTHERS_DEFAULT = 'The other cards: %s.'
/** The others named as SagaLib joins them: "a, b and c". */
export const joinTitles = (ts: string[]): string => ts.map((t, i) => (i === 0 ? '' : i === ts.length - 1 ? ' and ' : ', ') + t).join('')

// ---------------------------------------------------------------- the images card sets use

export interface CardImageUse {
  quest: QuestPlan
  node: DialogNode
  /** The option whose card shows it; empty: the reveal's back or deck. */
  option?: string
  what: 'card' | 'back' | 'deck'
  /** Where, for lists: "card Ace of Spades", "the back", "deck: Two of Hearts". */
  label: string
  /** The image reference as written (an image, a crop, or a visual's id). */
  get: () => string
  set: (ref: string) => void
}

/** Every image reference of the mod's card sets (cards, a reveal's back and deck), with a setter (renames). */
export function cardImageUses(quests: QuestPlan[]): CardImageUse[] {
  const out: CardImageUse[] = []
  for (const q of quests) for (const n of q.nodes) {
    if (n.type !== 'dialog' || !n.cards) continue
    for (const o of cardOptions(n)) {
      const c = o.card!
      if (c.image?.trim()) out.push({ quest: q, node: n, option: o.id, what: 'card', label: `card ${cardTitle(o)}`, get: () => c.image ?? '', set: (r) => { c.image = r } })
    }
    const r = n.cards.reveal
    if (r?.back?.trim()) out.push({ quest: q, node: n, what: 'back', label: 'the back', get: () => r.back, set: (x) => { r.back = x } })
    for (const d of r?.deck ?? []) if (d.image?.trim()) out.push({ quest: q, node: n, what: 'deck', label: `deck: ${d.title || d.image}`, get: () => d.image, set: (x) => { d.image = x } })
  }
  return out
}

/**
 * The size a card's picture is drawn at (UI pixels), as CardsPanel.render lays it out: the card less a
 * 4-px pad each side, its height less the title room and the detail line. Icons: the icon less 3 px.
 */
export function cardPictureSize(nc: NodeCards, count: number): [number, number] {
  const d = setDefaults(nc)
  const { h } = cardArea(nc)
  if (nc.style === 'icons') { const s = Math.min(d.size, Math.max(16, h - LABEL_H)); return [s - 6, s - 6] }
  const { card } = cardWidthOf(nc, count)
  const ch = h - (nc.detailLine ? LABEL_H : 0)
  return [Math.max(1, card - 8), Math.max(1, ch - d.textHeight - 8)]
}

/**
 * #99 (simpler for the author, design principles): a Branch on a reveal's result right after the card
 * dialog: Win (`<memory>_result == win`), Tie, and otherwise Lose; every card of the set without a link
 * yet leads to it (SagaLib scores any card picked in a reveal set). Returns the Branch's id.
 */
export function addResultBranch(q: QuestPlan, n: DialogNode): string {
  const taken = new Set(q.nodes.map((x) => x.id))
  let id = `${n.id}_result`
  for (let k = 2; taken.has(id); k++) id = `${n.id}_result_${k}`
  const mem = revealMemory(q, n)
  q.nodes.push({ id, type: 'branch', x: n.x + 340, y: n.y, title: 'The cards', cases: [
    { id: 'win', label: 'Win', conditions: [`${mem}_result == win`] },
    { id: 'tie', label: 'Tie', conditions: [`${mem}_result == tie`] }
  ] })
  const edgeIds = new Set(q.edges.map((e) => e.id))
  for (const o of cardOptions(n)) {
    if (q.edges.some((e) => e.from === n.id && e.handle === o.id)) continue
    let eid = `e_${n.id}_${o.id}`
    for (let k = 2; edgeIds.has(eid); k++) eid = `e_${n.id}_${o.id}_${k}`
    edgeIds.add(eid)
    q.edges.push({ id: eid, from: n.id, handle: o.id, to: id })
  }
  return id
}
