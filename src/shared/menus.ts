/**
 * Task #100 (S4 of mods/SagaLib/docs/PRESENTATION.md "Saga Forge: the final list", E5 and E8): the
 * mod's special menus, SagaLib 1.5's full-screen panels over the dialog (docs/FORMAT.md "Menus"):
 *
 * - an **exchange**: offers bought with a currency (credits, an item, or a $global number), items,
 *   or both; "redeem" offers that give currency; a stock per playthrough;
 * - a **document**: pages of text and pictures (a datapad, a letter, a log) with Previous / Next.
 *
 * The plan file sagaforge/menus.json holds them as SagaLib reads them plus editor-only fields (notes,
 * inactive). Export writes data/sagaforge/menus/<id>.json and a content.csv row (type `menu`) each.
 * A quest opens one with the "Open menu" node (SF_Menu <id> <quest>_<node>_closed): its outputs are
 * "Took an offer" ($sagaforge_menu_taken > 0) and "Closed".
 *
 * Pure (tested in test/menus100.test.ts); the page draws its preview in renderer/src/menus/.
 */
import type { ModModel } from './serialize'
import type { ActionOp, QuestPlan } from './model'
import { EVENT_OPS, quietOps } from './export/events'

export const MENUS_PLAN = 'sagaforge/menus.json'
export const MENUS_DIR = 'data/sagaforge/menus'
export const menuFile = (id: string) => `${MENUS_DIR}/${id}.json`

export type MenuType = 'exchange' | 'document'
export type CurrencyKind = 'credits' | 'item' | 'variable'

export interface MenuOffer {
  id: string
  name: string
  text?: string
  /** An image reference or one of the mod's visuals; none = the first item's icon (SagaLib). */
  image?: string
  /** Currency it costs. */
  price?: number
  /** Currency it gives (a "redeem" offer). */
  gain?: number
  /** Items it takes, "item:qty". */
  cost?: string[]
  /** Items it gives, "item:qty". */
  give?: string[]
  /** Blueprints it gives, "ship:<hull>", "weapon:<weapon>", "fighter:<wing>" (vanilla's blueprint items). */
  blueprints?: string[]
  /** Ship variants it gives. */
  ships?: string[]
  /** Times it can be taken per playthrough (0 or none = no limit). */
  stock?: number
}

export interface MenuPage {
  /** #100: names the page in its memory keys and translation keys (letters, digits, _); missing: its position. */
  id?: string
  title?: string
  image?: string
  text?: string
  /** #100: what the page gives, once per playthrough. */
  gift?: PageGift
  /** #100: steps SagaLib runs the first time the page is shown (once per playthrough), as world events run theirs. */
  read?: ActionOp[]
}

/** #100: a page's gift: blueprints, items, ships, credits; taken with a button on the page, or given on reading. */
export interface PageGift {
  /** "ship:<hull>", "weapon:<weapon>", "fighter:<wing>": vanilla's blueprint items. */
  blueprints?: string[]
  items?: string[]
  ships?: string[]
  credits?: number
  /** button (default) or read (given when the page is first shown). */
  how?: 'button' | 'read'
  /** The button's words (default: the label "extract"), and after taking it (default "extracted"). */
  button?: string
  taken?: string
}
export const BLUEPRINT_KINDS = ['ship', 'weapon', 'fighter'] as const
/** The steps a page can run while the menu is open (SagaLib's quiet ops: no script lines, no dialog). */
export const pageOps = (): ActionOp['op'][] => EVENT_OPS.filter((o) => o !== 'line')

export interface MenuDef {
  id: string
  type: MenuType
  title: string
  text?: string
  image?: string
  width?: number
  height?: number
  currency?: { kind: CurrencyKind; id?: string; name?: string }
  offers: MenuOffer[]
  pages: MenuPage[]
  /** The menu's own words (buttons, balance, offer lines) where the author changed them. */
  labels?: Partial<Record<MenuLabel, string>>
  /** Editor only. */
  notes?: string
  inactive?: boolean
}

/** SagaLib's MenuDef.LABELS: the default words, by key (placeholders in braces). */
export const MENU_LABELS = {
  close: 'Close',
  previous: 'Previous',
  next: 'Next',
  page: 'Page {page} of {pages}',
  balance: 'You have {amount} {currency}',
  free: 'Free',
  costs: 'Costs {cost}',
  gives: 'for {gain}',
  left: '({left} left)',
  take: 'Take',
  takeOffer: 'Take this offer',
  soldOut: 'Sold out',
  notEnough: 'Not enough {currency}',
  missingItems: 'Missing items',
  holds: 'On this page: {gift}',
  extract: 'Extract',
  extracted: 'Extracted',
  recovered: 'Recovered: {gift}'
} as const
export type MenuLabel = keyof typeof MENU_LABELS
/** The labels each type shows (the page lists only these). */
export const LABELS_OF: Record<MenuType, MenuLabel[]> = {
  exchange: ['close', 'balance', 'free', 'costs', 'gives', 'left', 'take', 'takeOffer', 'soldOut', 'notEnough', 'missingItems'],
  document: ['close', 'previous', 'next', 'page', 'holds', 'extract', 'extracted', 'recovered']
}
/** The placeholders a label must keep (a translation or an edit that drops one loses that value). */
export const LABEL_PLACEHOLDERS: Partial<Record<MenuLabel, string[]>> = {
  page: ['page', 'pages'], balance: ['amount'], costs: ['cost'], gives: ['gain'], left: ['left'], notEnough: ['currency'], holds: ['gift'], recovered: ['gift']
}

/** SagaLib's defaults: width 1000, height 650. */
export const MENU_SIZE = { width: 1000, height: 650 }
/** The smallest the game's screen gets (1280 × 768 less the dialog's margins): bigger menus are cut off. */
export const MENU_MAX = { width: 1200, height: 700 }

export function newMenu(id: string, type: MenuType): MenuDef {
  return type === 'exchange'
    ? { id, type, title: 'Exchange', text: '', currency: { kind: 'credits' }, offers: [{ id: 'supplies', name: 'Supplies', price: 500, give: ['supplies:20'] }], pages: [] }
    : { id, type, title: 'Document', offers: [], pages: [{ id: 'page1', title: 'Page 1', text: '' }] }
}

/** The label as the menu shows it, placeholders filled (SagaLib's MenuDef.label). */
export function menuLabel(m: Pick<MenuDef, 'labels'>, key: MenuLabel, fill: Record<string, string | number> = {}): string {
  let s: string = m.labels?.[key]?.trim() || MENU_LABELS[key]
  for (const [k, v] of Object.entries(fill)) s = s.split(`{${k}}`).join(String(v))
  return s
}

/** The currency's name as SagaLib shows it (credits, else the name, else the id). */
export function currencyName(m: Pick<MenuDef, 'currency'>): string {
  const c = m.currency
  if (!c || c.kind === 'credits') return c?.name?.trim() || 'credits'
  return c.name?.trim() || c.id || 'credits'
}

/** "item:qty" → [item, qty] (qty 1 when missing, as SagaLib reads it). */
export function itemEntry(s: string): [string, number] {
  const t = s.trim()
  const i = t.lastIndexOf(':')
  if (i <= 0) return [t, 1]
  return [t.slice(0, i), Number(t.slice(i + 1))]
}

/** The $global key counting how often an offer was taken (SagaLib's MenuDef.takenKey). */
export const takenKey = (menu: string, offer: string) => `$global.sagaforge_menu_${menu}_${offer}_taken`
/** Set in the dialog's local memory when a menu closes (for that step only). */
export const MENU_TAKEN = '$sagaforge_menu_taken'
export const MENU_ID = '$sagaforge_menu'

/** The trigger an Open menu node's menu fires on closing (SF_Menu's second argument). */
export const menuClosedTrigger = (quest: string, node: string) => `${quest}_${node}_closed`
export const menuLine = (menu: string, trigger?: string) => `SF_Menu ${menu}${trigger ? ` ${trigger}` : ''}`

/** The player's side in Play and the preview (SagaLib's Exchange.Wallet). */
export interface Wallet {
  currency(): number
  addCurrency(d: number): void
  items(id: string): number
  changeItems(id: string, qty: number): void
  addShip(variant: string): void
  /** A blueprint item: ship, weapon or fighter, and the id. */
  addBlueprint(kind: string, id: string): void
  taken(key: string): number
  setTaken(key: string, n: number): void
}

/** Null when the offer can be taken, else the reason on its button (SagaLib's Exchange.blocked). */
export function offerBlocked(m: MenuDef, o: MenuOffer, w: Wallet): string | null {
  if ((o.stock ?? 0) > 0 && w.taken(takenKey(m.id, o.id)) >= (o.stock ?? 0)) return menuLabel(m, 'soldOut')
  if ((o.price ?? 0) > 0 && w.currency() < (o.price ?? 0)) return menuLabel(m, 'notEnough', { currency: currencyName(m) })
  for (const c of o.cost ?? []) { const [id, q] = itemEntry(c); if (w.items(id) < q) return menuLabel(m, 'missingItems') }
  return null
}

/** How many are left (−1 = no limit). */
export function offerLeft(m: MenuDef, o: MenuOffer, w: Wallet): number {
  if (!((o.stock ?? 0) > 0)) return -1
  return Math.max(0, (o.stock ?? 0) - w.taken(takenKey(m.id, o.id)))
}

/** Takes the offer if it can be taken (SagaLib's Exchange.take); true if it was. */
export function takeOffer(m: MenuDef, o: MenuOffer, w: Wallet): boolean {
  if (offerBlocked(m, o, w) !== null) return false
  if ((o.price ?? 0) > 0) w.addCurrency(-(o.price ?? 0))
  for (const c of o.cost ?? []) { const [id, q] = itemEntry(c); w.changeItems(id, -q) }
  for (const g of o.give ?? []) { const [id, q] = itemEntry(g); w.changeItems(id, q) }
  for (const b of clean(o.blueprints)) w.addBlueprint(bpKind(b), bpId(b))
  for (const s of o.ships ?? []) w.addShip(s)
  if ((o.gain ?? 0) > 0) w.addCurrency(o.gain ?? 0)
  const k = takenKey(m.id, o.id)
  w.setTaken(k, w.taken(k) + 1)
  return true
}

/** The offer's grey line: "Costs 2 scrip, 10 × Supplies for 20 × Supplies  (3 left)" (SagaLib's MenuPanel.offer). */
export function offerLine(m: MenuDef, o: MenuOffer, name: (item: string) => string, ship: (variant: string) => string, left = -1, blueprint: (kind: string, id: string) => string = (_k, id) => `${id} blueprint`): string {
  const cur = currencyName(m)
  const terms = [...((o.price ?? 0) > 0 ? [`${(o.price ?? 0).toLocaleString('en-US')} ${cur}`] : []), ...(o.cost ?? []).map((c) => { const [id, q] = itemEntry(c); return `${q} × ${name(id)}` })]
  const gets = [...(o.give ?? []).map((g) => { const [id, q] = itemEntry(g); return `${q} × ${name(id)}` }), ...clean(o.blueprints).map((b) => blueprint(bpKind(b), bpId(b))), ...(o.ships ?? []).map(ship), ...((o.gain ?? 0) > 0 ? [`${(o.gain ?? 0).toLocaleString('en-US')} ${cur}`] : [])]
  let line = terms.length ? menuLabel(m, 'costs', { cost: terms.join(', ') }) : menuLabel(m, 'free')
  if (gets.length) line += ` ${menuLabel(m, 'gives', { gain: gets.join(', ') })}`
  if (left >= 0) line += `  ${menuLabel(m, 'left', { left })}`
  return line
}

/** The button's words when the offer can be taken. */
export const takeLabel = (m: MenuDef, o: MenuOffer) => menuLabel(m, (o.price ?? 0) > 0 || !!o.cost?.length ? 'takeOffer' : 'take')

/** Document paragraphs: blank lines split them (SagaLib splits the text at "\n\n"). */
export const paragraphsOf = (text: string | undefined) => (text ?? '').split('\n\n')

const clean = (l: string[] | undefined) => (l ?? []).map((x) => x.trim()).filter(Boolean)
/** The kind and the id of a "kind:id" blueprint entry (SagaLib's MenuDef.blueprintKind / blueprintId). */
export const bpKind = (b: string) => b.slice(0, b.indexOf(':'))
export const bpId = (b: string) => b.slice(b.indexOf(':') + 1)

/** #100: a gift as SagaLib reads it; null when it gives nothing. */
export function giftRuntime(g: PageGift): Record<string, unknown> | null {
  const x: Record<string, unknown> = {}
  if (clean(g.blueprints).length) x.blueprints = clean(g.blueprints)
  if (clean(g.items).length) x.items = clean(g.items)
  if (clean(g.ships).length) x.ships = clean(g.ships)
  if ((g.credits ?? 0) > 0) x.credits = g.credits
  if (!Object.keys(x).length) return null
  if (g.how === 'read') x.how = 'read'
  if (g.button?.trim()) x.button = g.button.trim()
  if (g.taken?.trim()) x.taken = g.taken.trim()
  return x
}
export const giftEmpty = (g: PageGift | undefined) => !g || !giftRuntime(g)

/** #100: a page's id as SagaLib uses it (its own, else its position from 1). */
export const pageIdOf = (m: Pick<MenuDef, 'pages'>, i: number) => m.pages[i]?.id?.trim() || String(i + 1)
/** #100: a page's $global key: read (its steps ran) or gift (its gift was taken). */
export const pageKey = (menu: string, page: string, what: 'read' | 'gift') => `$global.sagaforge_menu_${menu}_${page}_${what}`
/** #100: a fresh page id (page1, page2, …). */
export function newPageId(m: Pick<MenuDef, 'pages'>): string {
  const used = new Set(m.pages.map((p, i) => pageIdOf(m, i)))
  for (let k = m.pages.length + 1; ; k++) if (!used.has(`page${k}`)) return `page${k}`
}

/** "Paragon blueprint, 20 × Supplies, Hound (Standard), 5,000 credits" (SagaLib's giftText). */
export function giftText(g: PageGift, name: { item: (id: string) => string; ship: (v: string) => string; blueprint: (kind: string, id: string) => string }): string {
  return [
    ...clean(g.blueprints).map((b) => name.blueprint(bpKind(b), bpId(b))),
    ...clean(g.items).map((it) => { const [id, q] = itemEntry(it); return `${q} × ${name.item(id)}` }),
    ...clean(g.ships).map(name.ship),
    ...((g.credits ?? 0) > 0 ? [`${(g.credits ?? 0).toLocaleString('en-US')} credits`] : [])
  ].join(', ')
}

/**
 * A menu as SagaLib reads it. `res`: how image references are written (crops as views).
 * `allLabels`: write every label of its type (a translatable mod: the translator gets them all).
 */
export function menuRuntime(m: MenuDef, res: (ref: string) => string = (r) => r, allLabels = false, itemKind?: (id: string) => string | undefined): Record<string, unknown> {
  const out: Record<string, unknown> = { format: 1, id: m.id, type: m.type, title: m.title ?? '' }
  if (m.text?.trim()) out.text = m.text
  if (m.image?.trim()) out.image = res(m.image.trim())
  if (m.width && m.width !== MENU_SIZE.width) out.width = m.width
  if (m.height && m.height !== MENU_SIZE.height) out.height = m.height
  if (m.type === 'exchange') {
    const c = m.currency ?? { kind: 'credits' }
    if (c.kind !== 'credits' || c.name?.trim()) {
      const id = c.kind === 'variable' ? globalKey(c.id ?? '') : (c.id ?? '').trim()
      out.currency = { kind: c.kind, ...(c.kind !== 'credits' ? { id } : {}), ...(c.name?.trim() ? { name: c.name.trim() } : {}) }
    }
    out.offers = m.offers.map((o) => {
      const x: Record<string, unknown> = { id: o.id, name: o.name || o.id }
      if (o.text?.trim()) x.text = o.text
      if (o.image?.trim()) x.image = res(o.image.trim())
      if ((o.price ?? 0) > 0) x.price = o.price
      if (clean(o.cost).length) x.cost = clean(o.cost)
      if (clean(o.give).length) x.give = clean(o.give)
      if (clean(o.blueprints).length) x.blueprints = clean(o.blueprints)
      if (clean(o.ships).length) x.ships = clean(o.ships)
      if ((o.gain ?? 0) > 0) x.gain = o.gain
      if ((o.stock ?? 0) > 0) x.stock = o.stock
      return x
    })
  } else {
    out.pages = m.pages.map((p) => {
      const g = p.gift && giftRuntime(p.gift)
      // #100: the steps as SagaLib runs them itself (checks/menus.ts reports steps it can't run)
      const read = p.read?.length ? quietOps(p.read, itemKind as never) : null
      return { ...(p.id?.trim() ? { id: p.id.trim() } : {}), title: p.title ?? '', ...(p.image?.trim() ? { image: res(p.image.trim()) } : {}), text: p.text ?? '', ...(g ? { gift: g } : {}), ...(read?.length ? { read } : {}) }
    })
  }
  const labels: Record<string, string> = {}
  for (const k of LABELS_OF[m.type]) {
    const own = m.labels?.[k]?.trim()
    if (own) labels[k] = own
    else if (allLabels) labels[k] = MENU_LABELS[k]
  }
  if (Object.keys(labels).length) out.labels = labels
  return out
}

/** A variable currency's key as SagaLib wants it: "$global.<name>" (what it would use anyway). */
export function globalKey(s: string): string {
  const t = s.trim()
  if (!t) return ''
  return t.startsWith('$global.') ? t : `$global.${t.replace(/^\$/, '')}`
}

export const activeMenus = (m: Pick<ModModel, 'menus'>): MenuDef[] => (m.menus ?? []).filter((x) => !x.inactive)

/** The Open menu nodes that open a menu (where it is used). */
export function menuUses(quests: QuestPlan[], menu: string): { quest: string; node: string }[] {
  const out: { quest: string; node: string }[] = []
  for (const q of quests) for (const n of q.nodes) if (n.type === 'menu' && n.menu === menu) out.push({ quest: q.id, node: n.id })
  return out
}

/** Every image reference a menu uses (for credits and "where used"): the menu's, the offers', the pages'. */
export function menuImages(m: MenuDef): { ref: string; where: string }[] {
  const out: { ref: string; where: string }[] = []
  if (m.image?.trim()) out.push({ ref: m.image.trim(), where: `menu ${m.id}` })
  if (m.type === 'exchange') for (const o of m.offers) if (o.image?.trim()) out.push({ ref: o.image.trim(), where: `menu ${m.id} › offer ${o.id}` })
  if (m.type === 'document') m.pages.forEach((p, i) => { if (p.image?.trim()) out.push({ ref: p.image.trim(), where: `menu ${m.id} › page ${i + 1}` }) })
  return out
}

/**
 * Each picture of a menu with the box SagaLib draws it in (UI pixels; MenuPanel): the exchange's picture
 * (36 % of the width less padding, 16:10), an offer's icon (48), a page's picture (42 %, 16:10, no taller
 * than the body). For crop sizes and sharpness.
 */
export function menuImageBoxes(m: MenuDef): { ref: string; where: string; box: [number, number] }[] {
  const W = m.width || MENU_SIZE.width, H = m.height || MENU_SIZE.height
  const PAD = 10, body = H - 40 - 40 - 2 * PAD
  const out: { ref: string; where: string; box: [number, number] }[] = []
  if (m.type === 'exchange') {
    const lw = (W - 3 * PAD) * 0.36
    if (m.image?.trim()) out.push({ ref: m.image.trim(), where: `Menu ${m.title || m.id} › picture`, box: [lw, lw * 0.625] })
    for (const o of m.offers) if (o.image?.trim()) out.push({ ref: o.image.trim(), where: `Menu ${m.title || m.id} › ${o.name || o.id} (icon)`, box: [48, 48] })
  } else {
    const pw = (W - 3 * PAD) * 0.42
    m.pages.forEach((p, i) => { if (p.image?.trim()) out.push({ ref: p.image.trim(), where: `Menu ${m.title || m.id} › page ${i + 1}`, box: [pw, Math.min(body, pw * 0.625)] }) })
  }
  return out
}

/** Condition lines an author picks after a menu (Branch, show-if): the local count and each offer's counter. */
export function menuConditionTemplates(m: MenuDef): { label: string; line: string }[] {
  const out = [
    { label: `${m.title || m.id}: took an offer this visit`, line: `${MENU_TAKEN} > 0` },
    { label: `${m.title || m.id}: took nothing this visit`, line: `${MENU_TAKEN} == 0` }
  ]
  if (m.type === 'exchange') for (const o of m.offers) {
    out.push({ label: `${m.title || m.id}: "${o.name || o.id}" taken at least once`, line: `${takenKey(m.id, o.id)} >= 1` })
    // a stock of 1: sold out is "taken at least once"
    if ((o.stock ?? 0) > 1) out.push({ label: `${m.title || m.id}: "${o.name || o.id}" sold out`, line: `${takenKey(m.id, o.id)} >= ${o.stock}` })
  }
  if (m.type === 'document') m.pages.forEach((p, i) => {
    const id = pageIdOf(m, i), name = p.title?.trim() || `page ${i + 1}`
    if (p.read?.length) out.push({ label: `${m.title || m.id}: "${name}" was read`, line: pageKey(m.id, id, 'read') })
    if (!giftEmpty(p.gift)) out.push({ label: `${m.title || m.id}: "${name}"'s gift was taken`, line: pageKey(m.id, id, 'gift') })
  })
  if (m.type === 'exchange' && m.currency?.kind === 'variable' && m.currency.id) out.push({ label: `${m.title || m.id}: has ${currencyName(m)}`, line: `${globalKey(m.currency.id)} >= 1` })
  return out
}
