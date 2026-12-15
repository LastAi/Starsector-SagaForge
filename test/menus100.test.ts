// #100 (S4, E5 and E8): the Menus page's model (SagaLib 1.5 menus): the runtime JSON (the #96 exchange
// and log rebuilt as Test 100), the Open menu node's rules (its own close trigger, "Took an offer" and
// "Closed"), Play opening the menu, taking offers and closing it, the checks, and the translation
// entries of menus and card sets.
import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import path from 'node:path'
import { compileQuest, nodeRuleId } from '../src/shared/export/questrules'
import { compileRules, Engine, newContext } from '../src/shared/rules/engine'
import { closeMenu, menuGift, menuPageSeen, newSimState, sagaHooks, takeMenuOffer, type SimWorld } from '../src/shared/play'
import { menuConditionTemplates, menuImageBoxes, menuLabel, menuRuntime, offerBlocked, offerLine, takeOffer, takenKey, type Wallet } from '../src/shared/menus'
import { translationEntries, contextOf } from '../src/shared/translate'
import { handlesOf } from '../src/shared/quest'
import { emptyModel } from '../src/shared/serialize'
import { menuProblems } from '../src/shared/checks/menus'
import { inactiveProblems } from '../src/shared/inactive'
import { cropUses } from '../src/shared/cropuses'
import { startOptionId } from '../src/shared/export/questrules'
import type { GameIndex } from '../src/shared/api'
import { quest100, shop100, log100, QUEST100, SHOP100, LOG100, COORDS } from './fixtures/scratch100'

const HAND = path.resolve(__dirname, '..', '..', '..', 'mods', 'EditorScratchpadMod', 'data', 'sagaforge', 'menus')
const hand = (f: string) => JSON.parse(readFileSync(path.join(HAND, f), 'utf8')) as Record<string, unknown>

/** A wallet like SagaLib's test FakeWallet. */
function fake(money = 0): Wallet & { money: number; cargo: Record<string, number>; counters: Record<string, number>; ships: string[] } {
  const w = {
    money, cargo: {} as Record<string, number>, counters: {} as Record<string, number>, ships: [] as string[],
    currency: () => w.money, addCurrency: (d: number) => { w.money += d },
    items: (i: string) => w.cargo[i] ?? 0, changeItems: (i: string, q: number) => { w.cargo[i] = (w.cargo[i] ?? 0) + q },
    addShip: (v: string) => { w.ships.push(v) }, addBlueprint: (k: string, id: string) => { w.cargo[`${k}_bp:${id}`] = (w.cargo[`${k}_bp:${id}`] ?? 0) + 1 }, taken: (k: string) => w.counters[k] ?? 0, setTaken: (k: string, n: number) => { w.counters[k] = n }
  }
  return w
}

describe('the #96 menus made in the editor (Test 100)', () => {
  it('the exchange exports as the hand-written one: the same currency and offers', () => {
    const want = hand('edi96_shop.json')
    const got = menuRuntime(shop100())
    // the blueprint offer came after #96 (Test 100 j)
    expect((got.offers as { id: string }[]).filter((o) => o.id !== 'plans')).toEqual(want.offers)
    expect(got.type).toBe('exchange')
    expect((got.currency as Record<string, string>).kind).toBe('variable')
    expect((got.currency as Record<string, string>).name).toBe('scrip')
    expect(got.text).toBe(want.text)
    expect(got.labels).toBeUndefined()
  })
  it('the log exports its pages as the hand-written one (blank lines split paragraphs), plus its own button texts', () => {
    const want = hand('edi96_log.json') as { pages: { title: string; text: string; image?: string }[]; width: number; height: number }
    const got = menuRuntime(log100()) as { pages: { title: string; text: string; image?: string }[]; width: number; height: number; labels: Record<string, string> }
    expect(got.pages.map((p) => p.title)).toEqual(want.pages.map((p) => p.title))
    expect(got.pages.slice(1).map((p) => p.image)).toEqual(want.pages.slice(1).map((p) => p.image))
    expect(got.pages[1].text.startsWith(want.pages[1].text)).toBe(true)
    expect(got.pages[2].image).toBeUndefined()
    expect([got.width, got.height]).toEqual([want.width, want.height])
    expect(got.labels).toEqual({ close: 'Put it away', previous: '< Back a day', next: 'Next day >', page: 'Entry {page} / {pages}' })
    expect(menuLabel(log100(), 'page', { page: 2, pages: 3 })).toBe('Entry 2 / 3')
  })
  it('a translatable mod writes every button text of the menu\'s type (the translator gets them all)', () => {
    const l = menuRuntime(shop100(), undefined, true).labels as Record<string, string>
    expect(Object.keys(l)).toEqual(['close', 'balance', 'free', 'costs', 'gives', 'left', 'take', 'takeOffer', 'soldOut', 'notEnough', 'missingItems'])
    expect(l.balance).toBe('You have {amount} {currency}')
    expect(Object.keys(menuRuntime(log100(), undefined, true).labels as object)).toEqual(['close', 'previous', 'next', 'page', 'holds', 'extract', 'extracted', 'recovered'])
  })
})

describe('the exchange\'s rules (SagaLib core.Exchange)', () => {
  it('blocks, takes, pays, counts the stock, as SagaLib\'s test', () => {
    const m = { ...shop100(), currency: { kind: 'item' as const, id: 'hel_purr_token', name: 'Purr Tokens' }, offers: [{ id: 'a', name: 'A', price: 5, give: ['supplies:20'], ships: ['hound_Standard'], stock: 2 }, { id: 'b', name: 'B', cost: ['hel_sunleaf:3'], gain: 1 }] }
    const w = fake()
    const [a, b] = m.offers
    expect(offerBlocked(m, a, w)).toBe('Not enough Purr Tokens')
    expect(offerBlocked(m, b, w)).toBe('Missing items')
    w.money = 12
    expect(takeOffer(m, a, w)).toBe(true)
    expect([w.money, w.cargo.supplies, w.ships.length]).toEqual([7, 20, 1])
    expect(takeOffer(m, a, w)).toBe(true)
    expect(offerBlocked(m, a, w)).toBe('Sold out')
    expect(takeOffer(m, a, w)).toBe(false)
    expect(w.money).toBe(2)
    w.cargo.hel_sunleaf = 4
    expect(takeOffer(m, b, w)).toBe(true)
    expect([w.cargo.hel_sunleaf, w.money]).toEqual([1, 3])
    expect(w.counters[takenKey('edi_100_shop', 'a')]).toBe(2)
  })
  it('sells blueprints: written as SagaLib reads them, given as blueprint items, named in the grey line', () => {
    const m = shop100()
    const plans = m.offers.find((o) => o.id === 'plans')!
    expect((menuRuntime(m).offers as Record<string, unknown>[]).find((o) => o.id === 'plans')).toEqual({ id: 'plans', name: 'Salvaged schematics', text: 'A one-time sale: the plans for a hull and a fighter wing.', price: 3, blueprints: ['ship:enforcer', 'fighter:broadsword_wing'], stock: 1 })
    const w = fake(5)
    expect(takeOffer(m, plans, w)).toBe(true)
    expect([w.money, w.cargo['ship_bp:enforcer'], w.cargo['fighter_bp:broadsword_wing']]).toEqual([2, 1, 1])
    expect(offerBlocked(m, plans, w)).toBe('Sold out')
    expect(offerLine(m, plans, (i) => i, (v) => v, 0, (k, id) => `${id} (${k}) blueprint`)).toBe('Costs 3 scrip for enforcer (ship) blueprint, broadsword_wing (fighter) blueprint  (0 left)')
  })
  it('the grey line and the reasons in the menu\'s own words', () => {
    const m = shop100()
    const name = (id: string) => ({ supplies: 'Supplies', fuel: 'Fuel', harpoon: 'Harpoon MRM' } as Record<string, string>)[id] ?? id
    expect(offerLine(m, m.offers[0], name, (v) => v)).toBe('Costs 10 × Supplies for 1 scrip')
    expect(offerLine(m, m.offers[1], name, (v) => v, 3)).toBe('Costs 2 scrip for 20 × Supplies  (3 left)')
    expect(offerLine(m, m.offers[4], name, (v) => v)).toBe('Costs 1 scrip, 20 × Fuel for 1 × Harpoon MRM')
    const de = { ...m, labels: { notEnough: 'Zu wenig {currency}', costs: 'Kostet {cost}', gives: 'für {gain}' } }
    expect(offerBlocked(de, de.offers[1], fake())).toBe('Zu wenig scrip')
    expect(offerLine(de, de.offers[1], name, (v) => v)).toBe('Kostet 2 scrip für 20 × Supplies')
  })
})

describe('the Open menu node', () => {
  const c = compileQuest(quest100(), { sagalib: true, phrases: [], menus: [shop100(), log100()] })
  const row = (id: string) => c.rows.find((r) => r.id === id)
  it('opens the menu with its own close trigger; "Took an offer" is the rule with the condition', () => {
    expect(row(nodeRuleId(quest100(), 'open_shop'))!.script.split('\n').at(-1)).toBe(`SF_Menu ${SHOP100} edi_100_open_shop_closed`)
    const taken = row(`${nodeRuleId(quest100(), 'open_shop')}_taken`)!
    expect([taken.trigger, taken.conditions]).toEqual(['edi_100_open_shop_closed', '$sagaforge_menu_taken > 0'])
    const closed = row(`${nodeRuleId(quest100(), 'open_shop')}_closed`)!
    expect([closed.trigger, closed.conditions]).toEqual(['edi_100_open_shop_closed', ''])
    expect(c.usesSagaLib).toBe(true)
    expect(c.problems.filter((p) => p.level === 'error')).toEqual([])
  })
  it('a node with neither output writes no closing rule: the dialog keeps its options', () => {
    expect(row(nodeRuleId(quest100(), 'read_keep'))!.script).toContain(`SF_Menu ${LOG100} edi_100_read_keep_closed`)
    expect(c.rows.filter((r) => r.trigger === 'edi_100_read_keep_closed')).toEqual([])
  })
  it('outputs, and the problems: a missing menu, "Took an offer" on a document', () => {
    expect(handlesOf(quest100().nodes.find((n) => n.id === 'read')!).map((h) => h.id)).toEqual(['taken', 'closed'])
    const q = quest100()
    q.edges.push({ id: 'x', from: 'read', handle: 'taken', to: 'hub' })
    const n = q.nodes.find((x) => x.id === 'read_keep')!
    if (n.type === 'menu') n.menu = 'edi_nope'
    const plain = { ...log100(), pages: log100().pages.map(({ gift: _g, ...p }) => p) }
    const d = compileQuest(q, { sagalib: true, phrases: [], menus: [shop100(), plain] })
    const msgs = d.problems.map((p) => p.message).join('\n')
    expect(msgs).toMatch(/no menu "edi_nope"/)
    expect(msgs).toMatch(/is a document whose pages give nothing/)
  })
  it('conditions for what follows: the visit, each offer, sold out', () => {
    const lines = menuConditionTemplates(shop100()).map((t) => t.line)
    expect(lines).toContain('$sagaforge_menu_taken > 0')
    expect(lines).toContain('$global.sagaforge_menu_edi_100_shop_hound_taken >= 1')
    expect(lines).toContain('$global.sagaforge_menu_edi_100_shop_supplies_taken >= 3')
  })
})

describe('Play', () => {
  const q = quest100()
  const c = compileQuest(q, { sagalib: true, phrases: [], menus: [shop100(), log100()] })
  const w: SimWorld = { quests: [q], phrases: new Map(), menus: [shop100(), log100()] }
  const start = () => {
    const sim = newSimState()
    const e = new Engine(compileRules(c.rows), newContext(), sagaHooks(w, sim))
    e.set('$option', startOptionId(q))
    e.fireBest('DialogOptionSelected')
    return { e, sim }
  }
  const text = (e: Engine) => e.view.paragraphs.filter((p) => !p.previous).map((p) => p.text).join(' ')
  it('opens the exchange (3 scrip on the first visit), takes offers through the player\'s cargo, and goes on at "Took an offer"', () => {
    const { e, sim } = start()
    e.select(e.view.options.find((o) => o.text === 'Exchange menu')!.id)
    expect(sim.menu).toEqual({ id: SHOP100, trigger: 'edi_100_open_shop_closed', taken: 0 })
    expect(e.get('$global.edi_100_scrip')).toBe(3)
    e.ctx.player.cargo.supplies = 25
    expect(takeMenuOffer(e, sim, w, 'redeem')).toBe(true)
    expect(e.get('$global.edi_100_scrip')).toBe(4)
    expect(e.ctx.player.cargo.supplies).toBe(15)
    expect(takeMenuOffer(e, sim, w, 'hound')).toBe(true)
    expect(e.ctx.player.ships).toContain('hound_Standard')
    expect(takeMenuOffer(e, sim, w, 'hound')).toBe(false)
    closeMenu(e, sim)
    expect(sim.menu).toBeNull()
    expect(e.get('$sagaforge_menu_taken')).toBe(2)
    expect(text(e)).toContain('Offers taken this visit: 2. Scrip left: 0.')
  })
  it('closed without taking anything: "Closed"; the log closes into its own node; with no way on the options stay', () => {
    const { e, sim } = start()
    e.select(e.view.options.find((o) => o.text === 'Exchange menu')!.id)
    closeMenu(e, sim)
    expect(text(e)).toContain('without taking anything')
    e.select(e.view.options.find((o) => o.text === 'Document reader')!.id)
    expect(sim.menu?.id).toBe(LOG100)
    closeMenu(e, sim)
    expect(text(e)).toContain('You put the log away.')
    const before = e.view.options.map((o) => o.id)
    e.select(e.view.options.find((o) => o.text === 'Document reader (no way on)')!.id)
    closeMenu(e, sim)
    expect(e.view.options.map((o) => o.id)).toEqual(before)
  })
})

describe('checks', () => {
  const index = { items: [{ id: 'supplies' }, { id: 'fuel' }], weapons: [{ id: 'lightmg' }, { id: 'harpoon' }, { id: 'hellbore' }], wings: [{ id: 'broadsword_wing' }], variants: [{ id: 'hound_Standard' }], hulls: [{ id: 'paragon' }, { id: 'enforcer' }], illustrations: [], people: [] } as unknown as GameIndex
  const ctx = (menus = [shop100(), log100()]) => { const m = emptyModel(); m.project.prefix = 'edi_'; m.menus = menus; m.quests = [quest100()]; return { model: m, index } as never }
  it('the Test 100 menus have no errors or warnings', () => {
    expect(menuProblems(ctx()).filter((p) => p.level !== 'info').map((p) => p.message).join('\n')).toBe('')
  })
  it('unknown items and ships, a bad quantity, a nameless key currency, a lost placeholder, an offer that gives nothing', () => {
    const s = shop100()
    s.currency = { kind: 'variable', id: 'edi_scrip' }
    s.offers.push({ id: 'bad', name: 'Bad', price: 1, give: ['nothing_here:2', 'supplies:0'], ships: ['no_variant'], blueprints: ['weapon:no_gun'] }, { id: 'empty', name: 'Empty', price: 1 })
    s.labels = { notEnough: 'Short of money' }
    const msgs = menuProblems(ctx([s])).map((p) => p.message).join('\n')
    expect(msgs).toMatch(/memory key "\$global\.<name>"/)
    expect(msgs).toMatch(/"nothing_here", which isn't an item/)
    expect(msgs).toMatch(/"supplies:0": the quantity must be a whole number above 0/)
    expect(msgs).toMatch(/"no_variant", which isn't a variant/)
    expect(msgs).toMatch(/lost \{currency\}/)
    expect(msgs).toMatch(/"Empty" gives nothing/)
    expect(msgs).toMatch(/no weapon "no_gun" for a blueprint/)
  })
  it('an Open menu node with an inactive menu is flagged', () => {
    const m = emptyModel(); m.menus = [{ ...log100(), inactive: true }, shop100()]; m.quests = [quest100()]
    expect(inactiveProblems(m).map((p) => p.message).join('\n')).toMatch(/opens the menu edi_100_log, which is inactive/)
  })
  it('a crop in a menu is sized by its box (the exchange\'s picture, 36 % of the width at 16:10)', () => {
    const s = { ...shop100(), image: 'crop:shopfront/main' }
    expect(menuImageBoxes(s)[0].box.map(Math.round)).toEqual([349, 218])
    const uses = cropUses({ menus: [s] }, 'shopfront', 'main', [700, 438])
    expect(uses.map((u) => u.where)).toEqual(['Menu Test Range Exchange (made in Saga Forge) › picture'])
  })
})

describe('translations (E8)', () => {
  it('a menu\'s texts: title, text, currency name, offers by id, pages by position, button texts', () => {
    const entries = translationEntries([{ id: SHOP100, type: 'menu', json: menuRuntime(shop100(), undefined, true) }, { id: LOG100, type: 'menu', json: menuRuntime(log100()) }])
    const keys = entries.map((x) => x.key)
    expect(keys).toContain(`${SHOP100}/title`)
    expect(keys).toContain(`${SHOP100}/currency.name`)
    expect(keys).toContain(`${SHOP100}/offers[hound].name`)
    expect(keys).toContain(`${SHOP100}/offers[hound].text`)
    expect(keys).toContain(`${SHOP100}/labels.soldOut`)
    expect(keys).toContain(`${LOG100}/pages[coords].text`)
    expect(keys).toContain(`${LOG100}/labels.page`)
    // ids, kinds, item lists and images aren't texts
    expect(keys.some((k) => /currency\.(id|kind)|\.id$|\.cost\[|\.give\[|\.ships\[|\.image$|\/type$/.test(k))).toBe(false)
    expect(contextOf('menu', LOG100, 'pages[2].text')).toBe(`Menu ${LOG100} › page 3 › text (a blank line starts a paragraph)`)
  })
  it('card sets\' texts: titles, lines, details, lock reasons, the reveal\'s lines and the deck\'s titles', () => {
    const json = { format: 1, visuals: [], cards: [{ id: 'q_hand', reveal: { back: 'a.png', say: 'Your card: %s.', deck: [{ image: 'h.png', title: 'Ace of Hearts', value: 14 }] }, cards: [{ option: 'q_c1', title: 'Face down', detail: 'Pick one.', image: 'x.png' }] }] }
    const keys = translationEntries([{ id: 'edi_visuals', type: 'visuals', json }]).map((x) => x.key)
    expect(keys).toEqual(['edi_visuals/cards[q_hand].reveal.say', 'edi_visuals/cards[q_hand].reveal.deck[0].title', 'edi_visuals/cards[q_hand].cards[0].title', 'edi_visuals/cards[q_hand].cards[0].detail'])
  })
  it('the keys are SagaLib\'s (test/textkeys.json has a menu and a card set)', () => {
    const shared = JSON.parse(readFileSync(path.resolve(__dirname, '..', '..', '..', 'mods', 'SagaLib', 'test', 'textkeys.json'), 'utf8')) as { cases: { id: string }[] }
    expect(shared.cases.map((x) => x.id)).toEqual(expect.arrayContaining(['vgc_shop', 'vgc_visuals']))
  })
  it(`${QUEST100} keeps working with the menus' ids`, () => { expect(quest100().nodes.filter((n) => n.type === 'menu').length).toBe(3) })
})

describe('translated card titles (E11 for E8)', () => {
  it('a translation too long for its card is flagged at the card\'s width in the game\'s title font', async () => {
    const { parseFnt } = await import('../src/shared/bmfont')
    const { cardTitleProblems } = await import('../src/shared/translate')
    const font = (f: string) => parseFnt(readFileSync(`D:/Starsector/starsector-core/graphics/fonts/${f}`, 'utf8'))
    const fonts = { title: font('orbitron12condensed.fnt'), text: font('insignia15LTaa.fnt') }
    const json = { format: 1, visuals: [], cards: [{ id: 's', cardWidth: 104, textHeight: 40, cards: [{ option: 'a', title: 'Ace of Spades' }, { option: 'b', title: 'Face down', faceDown: true }], reveal: { back: 'x.png', deck: [{ image: 'h.png', title: 'Ace of Hearts', value: 14 }] } }] }
    const lines = [
      { key: 'edi_visuals/cards[s].cards[0].title', translation: 'Pik-Ass' },
      { key: 'edi_visuals/cards[s].reveal.deck[0].title', translation: 'Das Ass der Herzen, gut abgegriffen und alt' }
    ]
    const p = cardTitleProblems([{ id: 'edi_visuals', type: 'visuals', json }], lines, fonts)
    expect(p.has('edi_visuals/cards[s].cards[0].title')).toBe(false)
    expect(p.get('edi_visuals/cards[s].reveal.deck[0].title')?.[0]).toMatch(/too long for its card: \d lines/)
    expect(cardTitleProblems([], lines, null).size).toBe(0)
  })
})

describe('log pages that give and act (the pirate captain\'s log)', () => {
  it('export: page ids, the gift as SagaLib reads it, the first-read steps as SagaLib\'s quiet ops', () => {
    const pages = (menuRuntime(log100()) as { pages: Record<string, unknown>[] }).pages
    expect(pages.map((p) => p.id)).toEqual(['day1', 'schematic', 'coords'])
    expect(pages[1].gift).toEqual({ blueprints: ['ship:paragon', 'weapon:hellbore'], button: 'Extract the schematics', taken: 'Schematics extracted' })
    expect(pages[2].gift).toEqual({ credits: 5000, how: 'read' })
    expect(pages[2].read).toEqual([{ op: 'set', key: COORDS, value: 'true' }])
    expect(pages[0].gift).toBeUndefined()
  })
  it('Play: the coordinates page sets its flag and gives its credits once; the schematics come with the button, once', () => {
    const q = quest100()
    const c = compileQuest(q, { sagalib: true, phrases: [], menus: [shop100(), log100()] })
    const w: SimWorld = { quests: [q], phrases: new Map(), menus: [shop100(), log100()], blueprintName: (k, id) => `${id} (${k}) blueprint` }
    const sim = newSimState()
    const e = new Engine(compileRules(c.rows), newContext(), sagaHooks(w, sim))
    e.set('$option', startOptionId(q))
    e.fireBest('DialogOptionSelected')
    expect(e.view.options.some((o) => o.text.startsWith('Follow the coordinates'))).toBe(false)
    e.select(e.view.options.find((o) => o.text === 'Document reader')!.id)
    const credits = e.ctx.player.credits
    expect(menuPageSeen(e, sim, w, 2)).toBe(true)
    expect(e.get(COORDS)).toBe(true)
    expect(e.ctx.player.credits).toBe(credits + 5000)
    expect(menuPageSeen(e, sim, w, 2)).toBe(false)
    expect(e.ctx.player.credits).toBe(credits + 5000)
    expect(menuPageSeen(e, sim, w, 1)).toBe(false) // a button gift isn't given by reading
    expect(menuGift(e, sim, w, 1)).toBe(true)
    expect(menuGift(e, sim, w, 1)).toBe(false)
    expect(e.view.paragraphs.map((p) => p.text)).toContain('Gained 1× paragon (ship) blueprint')
    closeMenu(e, sim)
    expect(e.get('$sagaforge_menu_taken')).toBe(2)
    expect(e.view.options.some((o) => o.text.startsWith('Follow the coordinates'))).toBe(true)
  })
  it('checks: an unknown blueprint, a script line SagaLib can\'t run in a menu, ids, an empty gift', () => {
    const index = { items: [], weapons: [{ id: 'hellbore' }], wings: [], variants: [], hulls: [{ id: 'paragon' }], illustrations: [], people: [] } as unknown as GameIndex
    const l = log100()
    expect(menuProblems({ model: Object.assign(emptyModel(), { menus: [l], quests: [quest100()], project: { ...emptyModel().project, prefix: 'edi_' } }), index } as never).filter((p) => p.level === 'error')).toEqual([])
    l.pages[1].gift!.blueprints = ['ship:nope', 'tank:x']
    l.pages[2].read = [{ op: 'line', line: 'AddText "hi"' }]
    l.pages[0].id = 'coords'
    l.pages.push({ title: 'Empty gift', text: 'x', gift: {} })
    const msgs = menuProblems({ model: Object.assign(emptyModel(), { menus: [l], quests: [] }), index } as never).map((p) => p.message).join('\n')
    expect(msgs).toMatch(/no ship "nope" for a blueprint/)
    expect(msgs).toMatch(/"tank:x" should be ship:<hull>/)
    expect(msgs).toMatch(/a step SagaLib can't run while the menu is open/)
    expect(msgs).toMatch(/another page has the id "coords"/)
    expect(msgs).toMatch(/its gift has nothing in it/)
  })
  it('translations: page keys by id, the gift\'s button words', () => {
    const keys = translationEntries([{ id: LOG100, type: 'menu', json: menuRuntime(log100()) }]).map((x) => x.key)
    expect(keys).toContain(`${LOG100}/pages[schematic].gift.button`)
    expect(keys).toContain(`${LOG100}/pages[coords].text`)
    expect(contextOf('menu', LOG100, 'pages[schematic].gift.button')).toBe(`Menu ${LOG100} › page schematic › the gift's button`)
  })
})
