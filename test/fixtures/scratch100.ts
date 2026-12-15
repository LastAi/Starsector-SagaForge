/**
 * Task #100 (S4, the Menus page): the #96 exchange and log (EditorScratchpadMod `edi96_shop` and
 * `edi96_log`, written by hand) made with Saga Forge: two menus on the Menus page and a conversation
 * with Open menu nodes, as the task's "done when". Prefix edi_, at Waypoint 67 in Test Range 67:
 * "Test 100 - menus (made in Saga Forge)". The hand-written menus stay next to them (Test Range 67's
 * "Menus" option) for a side-by-side check.
 *
 * What it covers beyond #96: one Open menu node with both outputs (took an offer / closed without),
 * one with only "Closed" (a document), one with neither (the dialog keeps its options), the menu's
 * own words changed on the log (button texts), and a sold-out offer.
 *
 * Applied by scripts/scratch100.ts to the mod as it is on disk (Saga Forge's own save and export).
 */
import type { ModModel } from '../../src/shared/serialize'
import type { ActionOp, BranchNode, DialogNode, MenuNode, OptionDef, QEdge, QNode, QuestPlan } from '../../src/shared/model'
import type { MenuDef } from '../../src/shared/menus'
import { newQuest } from '../../src/shared/quest'

export const QUEST100 = 'edi_100'
export const SHOP100 = 'edi_100_shop'
export const LOG100 = 'edi_100_log'
const SCRIP = '$global.edi_100_scrip'
const GIVEN = '$global.edi_100_scrip_given'
export const COORDS = '$global.edi_100_coords'

/** The #96 exchange: the station's own scrip, a redeem offer, stock, an offer costing scrip and fuel. */
export function shop100(): MenuDef {
  return {
    id: SHOP100, type: 'exchange', title: 'Test Range Exchange (made in Saga Forge)', image: 'edi_97_slides',
    text: 'Station scrip only, $playerName. Hand in supplies for scrip, or spend it on the stock below.',
    currency: { kind: 'variable', id: SCRIP, name: 'scrip' },
    offers: [
      { id: 'redeem', name: 'Hand in supplies', text: '10 supplies buys you one scrip.', cost: ['supplies:10'], gain: 1 },
      { id: 'supplies', name: 'Ration crates', text: 'Three lots only.', price: 2, give: ['supplies:20'], stock: 3 },
      { id: 'guns', name: 'Light machine guns', price: 1, give: ['lightmg:2'] },
      { id: 'hound', name: 'A used Hound', text: 'One owner, mostly careful.', price: 4, ships: ['hound_Standard'], stock: 1 },
      { id: 'harpoons', name: 'Harpoon pods', text: 'Costs scrip and fuel.', price: 1, cost: ['fuel:20'], give: ['harpoon:1'], image: 'illustrations:raid_prepare' },
      // Test 100 (j): blueprints for sale, once only (added after run 1)
      { id: 'plans', name: 'Salvaged schematics', text: 'A one-time sale: the plans for a hull and a fighter wing.', price: 3, blueprints: ['ship:enforcer', 'fighter:broadsword_wing'], stock: 1 }
    ],
    pages: []
  }
}

/** The #96 log: three pages (a portrait, an illustration, none), its buttons in the menu's own words. */
export function log100(): MenuDef {
  return {
    id: LOG100, type: 'document', title: 'Recovered log: Test Range 67 (made in Saga Forge)', width: 900, height: 560, offers: [],
    pages: [
      { id: 'day1', title: 'Day 1', image: 'edi_97_officer', text: 'The station\'s quartermaster logged the first arrivals of the season.\n\nNothing unusual, save for a captain who claimed to know $playerName.' },
      // Test 100 (g): schematics behind a button, once per playthrough
      { id: 'schematic', title: 'Day 12', image: 'illustrations:abandoned_station2', text: 'Power dropped twice. The sweep array kept running on its own cells.\n\nA second paragraph, to check that paragraphs split on blank lines.',
        gift: { blueprints: ['ship:paragon', 'weapon:hellbore'], button: 'Extract the schematics', taken: 'Schematics extracted' } },
      // Test 100 (h): coordinates: a flag set and credits given the first time the page is read
      { id: 'coords', title: 'Day 30', text: 'A page without a picture: the text takes the whole width.\n\nThe last entry is a set of coordinates and an account number. Use the arrow keys or the buttons. Escape closes the log.',
        gift: { credits: 5000, how: 'read' }, read: [{ op: 'set', key: COORDS, value: 'true' }] }
    ],
    // Test 100 (d): the menu's own words (a translation changes these the same way)
    labels: { previous: '< Back a day', next: 'Next day >', page: 'Entry {page} / {pages}', close: 'Put it away' }
  }
}

class G {
  nodes: QNode[] = [{ id: 'start', type: 'start', x: 0, y: 0 }]
  edges: QEdge[] = []
  private y = 0
  say(id: string, title: string, text: string, options: (OptionDef & { to?: string })[], next?: string): this {
    const n: DialogNode = { id, type: 'dialog', x: 300, y: (this.y += 140), title, visual: { kind: 'keep' }, displays: [], text, highlights: [], conditions: [], script: [], phrases: [], options: options.map(({ to: _t, ...o }) => o) }
    this.nodes.push(n)
    for (const o of options) if (o.to) this.e(id, o.id, o.to)
    if (next) this.e(id, 'next', next)
    return this
  }
  menu(id: string, title: string, menu: string, taken?: string, closed?: string): this {
    const n: MenuNode = { id, type: 'menu', x: 600, y: (this.y += 140), title, menu }
    this.nodes.push(n)
    if (taken) this.e(id, 'taken', taken)
    if (closed) this.e(id, 'closed', closed)
    return this
  }
  act(id: string, title: string, ops: ActionOp[], next: string): this { this.nodes.push({ id, type: 'action', x: 600, y: (this.y += 140), title, ops }); this.e(id, 'next', next); return this }
  branch(id: string, title: string, cases: { id: string; label: string; conditions: string[]; to: string }[], otherwise: string): this {
    const n: BranchNode = { id, type: 'branch', x: 450, y: (this.y += 140), title, cases: cases.map(({ to: _t, ...c }) => c) }
    this.nodes.push(n)
    for (const c of cases) this.e(id, c.id, c.to)
    this.e(id, 'else', otherwise)
    return this
  }
  link(id: string): this { this.nodes.push({ id, type: 'link', x: 900, y: (this.y += 140), mode: 'menu', target: '' }); return this }
  e(from: string, handle: string, to: string): this { this.edges.push({ id: `e_${from}_${handle}`, from, handle, to }); return this }
}
const o = (id: string, text: string, to: string | undefined, more: Partial<OptionDef> = {}): OptionDef & { to?: string } => ({ id, text, to, ...more })

export function quest100(): QuestPlan {
  const q = newQuest(QUEST100, 'Test 100 - menus (made in Saga Forge)', 'dialog')
  q.start = { kind: 'option', trigger: 'PopulateOptions', conditions: ['$id == edi_station'], optionText: 'Test 100 - menus (made in Saga Forge)' }
  const g = new G()
  g.e('start', 'next', 'hub')
  g.say('hub', 'Menus', 'Test 100: the #96 exchange and log, made in Saga Forge. Full-screen menus over the dialog, built from the game\'s own buttons and lists.', [
    o('shop', 'Exchange menu', 'first'),
    o('log', 'Document reader', 'read'),
    o('log_keep', 'Document reader (no way on)', 'read_keep'),
    o('scrip', 'Fill my scrip up to 10 (a test helper)', 'topup'),
    o('coords', 'Follow the coordinates from the log', 'follow', { showIf: [COORDS] }),
    o('leave', 'Back', 'out', { shortcut: 'ESC' })])
  // the first visit gives 3 scrip, as #96 did
  g.branch('first', 'First visit?', [{ id: 'new', label: 'First visit', conditions: [`!${GIVEN}`], to: 'give' }], 'open_shop')
  g.act('give', 'Give 3 scrip', [{ op: 'set', key: SCRIP, value: '3' }, { op: 'set', key: GIVEN, value: 'true' }], 'given')
  g.say('given', 'Scrip given', 'You are given 3 scrip to start with.', [], 'open_shop')
  // both outputs: an offer taken, or closed without
  g.menu('open_shop', 'The exchange', SHOP100, 'took', 'none')
  g.say('took', 'Took something', 'You leave the exchange. Offers taken this visit: $sagaforge_menu_taken. Scrip left: $global.edi_100_scrip.', [], 'hub')
  g.say('none', 'Took nothing', 'You leave the exchange without taking anything. Scrip left: $global.edi_100_scrip.', [], 'hub')
  // a document: "Closed" only
  g.menu('read', 'The log', LOG100, undefined, 'put_away')
  g.say('put_away', 'Log put away', 'You put the log away.', [], 'hub')
  // neither output connected: the dialog keeps the options it had (the hub's)
  g.menu('read_keep', 'The log (no way on)', LOG100)
  g.act('topup', 'Scrip up to 10', [{ op: 'set', key: SCRIP, value: '10' }, { op: 'set', key: GIVEN, value: 'true' }], 'topped')
  g.say('topped', 'Scrip filled', 'Your scrip is now $global.edi_100_scrip.', [], 'hub')
  g.say('follow', 'The coordinates', 'Test 100 (h): the log\'s last page set $global.edi_100_coords when you first read it. Somewhere out there, a pirate\'s cache is waiting.', [], 'hub')
  g.link('out')
  q.nodes = g.nodes
  q.edges = g.edges
  return q
}

export function addTest100(m: ModModel): string[] {
  m.menus = [...(m.menus ?? []).filter((x) => !x.id.startsWith('edi_100_')), shop100(), log100()]
  m.quests = [...m.quests.filter((q) => q.id !== QUEST100), quest100()]
  return [`menus ${SHOP100} (exchange) and ${LOG100} (document)`, `conversation ${QUEST100} at Waypoint 67 (the #96 exchange and log, made in Saga Forge)`]
}
