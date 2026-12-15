/**
 * Shared plugins (2026-12-14): a mod uses another mod's SagaLib plugin.
 *
 * - CardTableLab (the provider) gets its plugin described on Saga › Plugins: PokerTable's args (with
 *   the new sit args: fresh, buyin, n1_/n2_ person, name, portrait, style), results and the $ctl_* keys
 *   it writes, with samples. Export ships it as data/sagaforge/plugins.json.
 * - EditorScratchpadMod (the consumer) lists CardTableLab as optional and plays "Test 101 - a borrowed
 *   card table" at Waypoint 67: CardTableLab's quest rebuilt on its Plugin nodes, with its own banner
 *   (edi_101_table: a vanilla bar picture, CardTableLab's seats nested, its cards from set:ctl_deck), a
 *   named opponent (Captain Vey, sit args), CardTableLab's own ctl_hand strip shown as it is, and the
 *   sit option guarded "Only with CardTableLab" (a second option, "Only without", says the table is
 *   closed).
 *
 * Applied by scripts/scratch101.ts to both mods as they are on disk (Saga Forge's own save and export).
 */
import type { ModModel } from '../../src/shared/serialize'
import type { DialogNode, PluginNode, QuestPlan } from '../../src/shared/model'
import type { PluginDef } from '../../src/shared/plugins'
import type { VisualDef, VisualLayer } from '../../src/shared/visuals'

export const POKER = 'lastai.cardtable.PokerTable'
export const CTL_ID = 'CardTableLab'
export const QUEST101 = 'edi_101'
export const TABLE101 = 'edi_101_table'

const seatArgs = ['side', 'seat']
/** The keys PokerTable writes that a table's visual and dialog read, with a sample each (a hand on the flop). */
const WRITES: [string, 'number' | 'string' | 'bool', string, string][] = [
  ['seated', 'bool', 'true', 'the player sits at the table (sit sets it, cashout clears it)'],
  ['status', 'string', 'your_turn', 'the last result (your_turn, hand_over, short, done)'],
  ['hand_no', 'number', '3', 'the hand number since sitting down'],
  ['buyin', 'number', '1000', 'the buy-in of the game at the table'],
  ['street', 'string', 'flop', 'preflop, flop, turn, river or showdown'],
  ['pot', 'number', '150', 'chips in the pot'],
  ['cur', 'number', '20', 'the bet to match this round'],
  ['b1', 'string', 'h_9', 'board card 1 (a key of the image set ctl_deck; empty: not dealt)'],
  ['b2', 'string', 'd_q', 'board card 2'],
  ['b3', 'string', 's_2', 'board card 3'],
  ['b4', 'string', '', 'board card 4 (the turn)'],
  ['b5', 'string', '', 'board card 5 (the river)'],
  ['p_name', 'string', 'Player', "the player's first name"],
  ['p_chips', 'number', '950', "the player's chips"],
  ['p_c1', 'string', 'h_a', "the player's first card (ctl_deck key)"],
  ['p_c2', 'string', 'h_k', "the player's second card"],
  ['p_best', 'string', 'ace high', "the player's best hand so far, in words"],
  ['call_label', 'string', 'Call 20', 'the text for a Call option'],
  ['raise_label', 'string', 'Raise to 40', 'the text for a Raise option'],
  ['winner', 'string', '', 'the seat that won the last hand (p, n1, n2)'],
  ['result_short', 'string', '', 'who won and with what, one line (at the showdown)'],
  ['tick_on', 'bool', 'false', 'the test clock runs'],
  ['tick_value', 'number', '0', 'the test clock'],
  ...(['n1', 'n2'] as const).flatMap((n, i): [string, 'number' | 'string' | 'bool', string, string][] => [
    [`${n}_name`, 'string', i ? 'Ravi Teller' : 'Mara Okonkwo', `seat ${n}: the opponent's name`],
    [`${n}_portrait`, 'string', 'graphics/portraits/portrait12.png', `seat ${n}: the opponent's portrait (a sprite path)`],
    [`${n}_chips`, 'number', i ? '910' : '930', `seat ${n}: chips`],
    [`${n}_action`, 'string', i ? 'raises to 40' : 'calls 20', `seat ${n}: what they did last`],
    [`${n}_folded`, 'bool', 'false', `seat ${n}: folded this hand`],
    [`${n}_show1`, 'string', 'back', `seat ${n}: the first card as shown (back until the showdown)`],
    [`${n}_show2`, 'string', 'back', `seat ${n}: the second card as shown`]
  ])
]

/** CardTableLab's description of its plugin (Saga › Plugins). */
export function pokerDef(): PluginDef {
  const seat = (n: string): PluginDef['args'] => [
    { key: `${n}_person`, help: `sit: seat ${n} is this person (their name and portrait; a person id)` },
    { key: `${n}_name`, help: `sit: seat ${n}'s name (over a random one)` },
    { key: `${n}_portrait`, help: `sit: seat ${n}'s portrait, a sprite path (graphics/portraits/…)` },
    { key: `${n}_style`, choices: ['cautious', 'loose', 'bold'], help: `sit: how seat ${n} plays` }
  ]
  return {
    className: POKER,
    name: 'Poker table',
    notes: "A simplified Texas Hold'em table: the player and two opponents, an automatic dealer, an ante of 10, fixed-limit bets of 20 and 40. The whole table is in $global.ctl_* keys: they belong to Card Table Lab, and every mod that runs this plugin shares them (one table at a time; sit with fresh=true starts a new game if one was left open). Show it with the visual ctl_table, or your own visual with ctl_seat inside and cards from the image set ctl_deck.",
    args: [
      { key: 'action', choices: ['sit', 'call', 'raise', 'fold', 'next', 'cashout', 'tick'], default: 'sit', help: 'what happens: sit down, act in a hand, deal the next hand, cash out, or the test clock' },
      { key: 'fresh', choices: ['true'], help: 'sit: cash out a game left open first (another table, or the player left without cashing out)' },
      { key: 'buyin', help: 'sit: the buy-in in chips (at least 490; default 1000)' },
      ...seat('n1'), ...seat('n2')
    ],
    results: [
      { id: 'your_turn', help: 'the player acts (show the table and Call / Raise / Fold)' },
      { id: 'hand_over', help: 'the hand is decided (result_short says who won)' },
      { id: 'broke', help: 'sit: not enough credits for the buy-in' },
      { id: 'short', help: 'next: not enough chips for another hand' },
      { id: 'done', help: 'cashed out, or not seated' }
    ],
    writes: WRITES.map(([k, type, sample, help]) => ({ key: `$global.ctl_${k}`, type, sample, help }))
  }
}

/** CardTableLab: the description (replacing an older one). */
export function addPokerDef(m: ModModel): string[] {
  m.plugins = [...(m.plugins ?? []).filter((d) => d.className !== POKER), pokerDef()]
  return [`plugin description ${POKER} (${pokerDef().args.length} args, ${pokerDef().results.length} results, ${pokerDef().writes.length} keys)`]
}

const text = (id: string, x: number, y: number, t: string, extra: Partial<VisualLayer> = {}): VisualLayer =>
  ({ id, type: 'text', text: t, x, y, size: 15, shadow: true, change: { type: 'fade', seconds: 0.3 }, ...extra } as VisualLayer)
const card = (id: string, x: number, y: number, key: string, w: number, h: number, extra: Partial<VisualLayer> = {}): VisualLayer =>
  ({ id, image: `set:ctl_deck/{$global.ctl_${key}}`, x, y, width: w, height: h, ...extra } as VisualLayer)

/** The consumer's own table: a vanilla bar picture, CardTableLab's seats nested, its cards from ctl_deck. */
export function table101(): VisualDef {
  const seat = (n: 'n1' | 'n2', side: 'left' | 'right'): VisualLayer => ({
    id: n, type: 'visual', visual: 'ctl_seat', x: side === 'left' ? 0 : 1, y: 0.06, anchor: side === 'left' ? 'topleft' : 'topright', width: 220,
    args: { [seatArgs[0]]: side, [seatArgs[1]]: n, name: `$global.ctl_${n}_name`, chips: `$global.ctl_${n}_chips`, action: `$global.ctl_${n}_action`, portrait: `$global.ctl_${n}_portrait`, show1: `$global.ctl_${n}_show1`, show2: `$global.ctl_${n}_show2`, folded: `$global.ctl_${n}_folded`, winner: '$global.ctl_winner' }
  } as VisualLayer)
  const slide = { change: { type: 'slide', seconds: 0.45, from: [0, -0.6] } } as Partial<VisualLayer>
  return {
    id: TABLE101, name: "Vey's table (CardTableLab's seats and cards)", format: 'banner', height: 248, image: 'illustrations:pirate_bar', frame: 'border', clearText: 'keep',
    notes: 'Test 101 (shared plugins): only the picture and layout are this mod\'s; the seats (ctl_seat) and the cards (ctl_deck) are Card Table Lab\'s, referenced.',
    layers: [
      text('title', 0.5, 0.07, "THE CAPTAIN'S TABLE", { size: 17, font: 'orbitron', bold: true, color: [255, 140, 90, 255] } as Partial<VisualLayer>),
      text('pot', 0.5, 0.18, 'pot {$global.ctl_pot:number}', { size: 20, color: [255, 226, 140, 255] } as Partial<VisualLayer>),
      text('result', 0.5, 0.29, '{$global.ctl_result_short}', { size: 17, color: [255, 226, 140, 255], show: ['$global.ctl_street == showdown'] } as Partial<VisualLayer>),
      seat('n1', 'left'), seat('n2', 'right'),
      ...[1, 2, 3, 4, 5].map((i) => card(`b${i}`, 0.376 + (i - 1) * 0.062, 0.5, `b${i}`, 52, 81, slide)),
      card('you_c1', 0.465, 0.85, 'p_c1', 42, 66, { rotation: 4, change: { type: 'flip', seconds: 0.5 } } as Partial<VisualLayer>),
      card('you_c2', 0.505, 0.85, 'p_c2', 42, 66, { rotation: -4, change: { type: 'flip', seconds: 0.5 } } as Partial<VisualLayer>),
      text('you', 0.54, 0.86, '{$global.ctl_p_chips:number} chips · {$global.ctl_p_best}', { align: 'left' } as Partial<VisualLayer>)
    ]
  } as VisualDef
}

/**
 * The consumer: CardTableLab optional, the table visual, and Test 101 rebuilt from CardTableLab's own
 * quest plan (`ctl`, its sagaforge/quests/ctl_poker.quest.json) so the flow is the same.
 */
export function addTest101(m: ModModel, ctl: QuestPlan): string[] {
  const mods = (m.project.mods ??= [])
  if (!mods.some((x) => x.id === CTL_ID)) mods.push({ id: CTL_ID, name: 'Card Table Lab', use: 'optional' })

  m.visuals = [...(m.visuals ?? []).filter((v) => v.id !== TABLE101), table101()]

  const q = JSON.parse(JSON.stringify(ctl)) as QuestPlan
  q.id = QUEST101
  q.title = 'Test 101 - a borrowed card table (CardTableLab)'
  q.start = { kind: 'option', trigger: 'PopulateOptions', conditions: ['$id == edi_station'], optionText: 'Test 101 - a borrowed card table (CardTableLab)' }
  const dlg = (id: string) => q.nodes.find((n) => n.id === id) as DialogNode
  const intro = dlg('intro')
  intro.visual = { kind: 'illustration', category: 'illustrations', key: 'pirate_bar' }
  intro.text = 'A pirate captain with a scarred jaw has a card table set up in the back. "Captain Vey," she says. "Sit, if you have 490 to lose."\n\nThe dealer droid and the cards come from Card Table Lab. This conversation only borrows them: its own picture and layout, Card Table Lab\'s plugin.'
  const buy = intro.options.find((o) => o.id === 'buyin')!
  buy.text = 'Sit down with Captain Vey (490 chips)'
  buy.mods = { with: [CTL_ID] }
  intro.options.splice(intro.options.indexOf(buy) + 1, 0, { id: 'nodeal', text: 'The dealer droid is missing (Card Table Lab isn\'t enabled)', mods: { without: [CTL_ID] } } as never)
  q.nodes.push({ id: 'closed', type: 'dialog', x: 0, y: 0, title: 'Closed', visual: { kind: 'keep' }, displays: [], highlights: [], conditions: [], script: [], phrases: [], text: '"No droid, no game," Vey shrugs. Enable Card Table Lab to play here.', options: [{ id: 'closed_back', text: 'Leave' }] } as never)
  q.edges.push({ id: 'e_nodeal', from: 'intro', handle: 'nodeal', to: 'closed' } as never)
  const leaveTo = q.edges.find((e) => e.from === 'intro' && e.handle === 'leave')?.to
  if (leaveTo) q.edges.push({ id: 'e_closed_back', from: 'closed', handle: 'closed_back', to: leaveTo } as never)

  const sit = q.nodes.find((n) => n.id === 'p_sit') as PluginNode
  sit.args = [
    { key: 'action', value: 'sit' }, { key: 'fresh', value: 'true' }, { key: 'buyin', value: '490' },
    { key: 'n1_name', value: 'Captain Vey' }, { key: 'n1_portrait', value: 'graphics/portraits/portrait_pirate02.png' }, { key: 'n1_style', value: 'bold' }
  ]
  dlg('broke').text = 'You don\'t have 490 credits. Vey laughs.'
  const deal = dlg('deal')
  deal.visual = { kind: 'visual', visual: TABLE101 }
  deal.text = 'Hand $global.ctl_hand_no. Vey deals with one hand and keeps the other under the table.'
  // CardTableLab's own strip of your hand, shown as it is (another mod's whole visual)
  deal.displays = [{ kind: 'visual', visual: 'ctl_hand' }]
  // a test of the shared state: leave a game open (no cash out), then sit at Card Table Lab's own table
  // (it continues this game) or here again (sit fresh=true cashes it out first)
  const over = dlg('over')
  if (!over.options.some((o) => o.id === 'walk')) over.options.push({ id: 'walk', text: '(test) Walk away without cashing out' } as never)
  q.edges = q.edges.filter((e) => !(e.from === 'over' && e.handle === 'walk'))
  q.edges.push({ id: 'e_walk', from: 'over', handle: 'walk', to: 'intro' } as never)
  const bye = dlg('bye')
  bye.visual = { kind: 'illustration', category: 'illustrations', key: 'pirate_bar' }
  bye.text = 'Vey pushes your chips back across the felt. "Come back when you feel lucky."'

  m.quests = [...m.quests.filter((x) => x.id !== QUEST101), q]
  return [`CardTableLab in Saga › Mods (optional)`, `visual ${TABLE101} (nests ctl_seat, shows ctl_deck)`, `conversation ${QUEST101} at Waypoint 67 (${q.nodes.length} nodes)`]
}
