/**
 * Card Table Lab (mods\CardTableLab, prefix ctl_): the prototype of SagaLib's dynamic visuals, a
 * simplified Texas Hold'em table (the player and two random NPCs) at The Green Table in the Felt
 * system, between Corvus and Valhalla. The game is the mod's own plugin (src/lastai/cardtable/
 * PokerTable.java): it keeps the table in global memory ($global.ctl_*) and the visuals show it.
 *
 * What it exercises (docs/PRESENTATION.md, "Dynamic visuals"):
 *   - text layers with memory ({$key:format}), alignment, fonts, shadow and outline, the game's
 *     labels and (one layer) LazyLib's fonts; a clock that counts while the screen stays open
 *   - an image set (ctl_deck: 52 crops of the card template + the back) and images from memory
 *     (set:ctl_deck/{$...}, a portrait path a plugin wrote)
 *   - changes when memory changes: cards that flip, board cards that slide in, texts that fade
 *   - show conditions (folded, winner, the clock), rotation (fanned cards), flip (a mirrored portrait)
 *   - the Plugin node round trip (action=sit|call|raise|fold|next|cashout|tick)
 *
 * Applied by scripts/cardtable.ts (Save only: the crop files are built by the app's Export).
 */
import type { ModModel } from '../../src/shared/serialize'
import type { DialogNode, Display, QEdge, QNode, QuestPlan } from '../../src/shared/model'
import type { ImageSetDef, VisualDef, VisualLayer } from '../../src/shared/visuals'
import type { ImageCrop, ImageOriginal } from '../../src/shared/originals'
import { newQuest } from '../../src/shared/quest'
import { newEntity, newMarket, newSystem } from '../../src/shared/locations'

export const QUEST = 'ctl_poker'
export const STATION = 'ctl_green_table'
const PLUGIN = 'lastai.cardtable.PokerTable'

// ---------------------------------------------------------------- the originals and the deck

/** The card template's grid (assets\Simple_card_deck_template, 1376 × 768): rows h, d, c, s; columns A, 2..10, J, Q, K. */
const LEFTS = [46, 147, 246, 346, 446, 545, 644, 743, 842, 941, 1040, 1140, 1240]
const TOPS = [80, 252, 423, 593]
const SUITS = ['h', 'd', 'c', 's']
const RANKS = ['a', '2', '3', '4', '5', '6', '7', '8', '9', '10', 'j', 'q', 'k']

export function deckCrops(): ImageCrop[] {
  const out: ImageCrop[] = []
  SUITS.forEach((s, row) => RANKS.forEach((r, col) => out.push({ id: `${s}_${r}`, x: LEFTS[col] - 1, y: TOPS[row] - 1, w: 92, h: 145 })))
  return out
}

export function originals(hash: Record<string, string>): ImageOriginal[] {
  const own = { own: true, author: 'LastAi' }
  return [
    {
      id: 'ctl_bar', name: 'The bar', file: 'sagaforge/originals/ctl_bar.jpg', w: 1376, h: 768, hash: hash.ctl_bar, credit: own,
      crops: [
        { id: 'table', shape: 'banner248', x: 0, y: 359, w: 1376, h: 345 },
        { id: 'room', shape: 'standard', x: 330, y: 200, w: 720, h: 450 }
      ]
    },
    {
      id: 'ctl_deck', name: 'Card template (52)', file: 'sagaforge/originals/ctl_deck.jpg', w: 1376, h: 768, hash: hash.ctl_deck, credit: own,
      crops: deckCrops(), batches: [{ id: 'cards', crops: deckCrops().map((c) => c.id), mode: 'pack' }]
    },
    { id: 'ctl_back', name: 'Card back', file: 'sagaforge/originals/ctl_back.png', w: 93, h: 145, hash: hash.ctl_back, credit: own, crops: [{ id: 'back', x: 0, y: 0, w: 93, h: 145 }] }
  ]
}

/** ctl_deck: every card by its key (h_9, s_a, ...) and the back, as the plugin names them. */
export function deckSet(): ImageSetDef {
  const images: Record<string, string> = {}
  for (const c of deckCrops()) images[c.id] = `crop:ctl_deck/${c.id}`
  images.back = 'crop:ctl_back/back'
  return { id: 'ctl_deck', name: 'Playing cards', notes: 'Keys as PokerTable writes them: suit h/d/c/s + _ + rank 2..10, j, q, k, a; back.', images }
}

// ---------------------------------------------------------------- the visuals

const SHADOW = true
const GOLD: [number, number, number, number] = [255, 226, 140, 255]
const BLUE: [number, number, number, number] = [150, 215, 255, 255]

const text = (id: string, t: string, x: number, y: number, extra: Partial<VisualLayer> = {}): VisualLayer => ({ id, type: 'text', text: t, x, y, size: 17, shadow: SHADOW, change: { type: 'fade', seconds: 0.3 }, ...extra })
const card = (id: string, key: string, x: number, y: number, w: number, h: number, extra: Partial<VisualLayer> = {}): VisualLayer =>
  ({ id, image: `set:ctl_deck/{$global.${key}}`, x, y, width: w, height: h, ...extra })

/**
 * One NPC's seat, a visual of its own (format free) shown twice on the table with args (SagaLib 1.5
 * nested visuals): portrait, two cards, FOLDED and WINNER, name, chips and last action. The args
 * name the seat's memory keys; `side` picks the mirrored portrait for the right-hand seat.
 */
export const SEAT_W = 240, SEAT_H = 230
const nestCard = (id: string, arg: string, x: number, rotation: number): VisualLayer =>
  ({ id, image: `set:ctl_deck/{$arg.${arg}}`, x, y: 0.3, width: 48, height: 75, rotation, change: { type: 'flip', seconds: 0.5 } })
function seatVisual(): VisualDef {
  const face = (side: 'left' | 'right'): VisualLayer => ({ id: `face_${side}`, image: '{$arg.portrait}', x: 0.27, y: 0.3, width: 96, height: 96, border: 1, ...(side === 'right' ? { flip: 'x' as const } : {}), show: ['$global.ctl_seated', `$arg.side == ${side}`] })
  return {
    id: 'ctl_seat', name: 'A seat at the table (inside the banner)', format: 'free', width: SEAT_W, height: SEAT_H,
    notes: 'Args: side (left/right), seat (n1/n2), name, chips, action, portrait, show1, show2, folded, winner.',
    layers: [
      face('left'), face('right'),
      nestCard('c1', 'show1', 0.62, 8), nestCard('c2', 'show2', 0.8, -4),
      text('folded', 'FOLDED', 0.71, 0.3, { font: 'orbitron', size: 20, bold: true, color: [255, 95, 80, 255], outline: true, shadow: false, rotation: 12, show: ['$arg.folded'] }),
      text('won', 'WINNER', 0.27, 0.05, { font: 'orbitron', size: 16, bold: true, color: GOLD, outline: true, show: ['$arg.winner == $arg.seat'] }),
      text('name', '{$arg.name}', 0.5, 0.67),
      text('chips', '{$arg.chips:number} chips', 0.5, 0.78, { size: 15, color: GOLD }),
      text('action', '{$arg.action}', 0.5, 0.89, { size: 15, color: BLUE })
    ]
  }
}

/** The table's layer showing seat `n` (n1 left, n2 right) with its memory keys as args. */
function seat(n: 'n1' | 'n2', side: 'left' | 'right'): VisualLayer {
  const k = (f: string) => `$global.ctl_${n}_${f}`
  return {
    id: n, type: 'visual', visual: 'ctl_seat', x: side === 'left' ? 0 : 1, y: 0.04, anchor: side === 'left' ? 'topleft' : 'topright', width: SEAT_W,
    args: { side, seat: n, name: k('name'), chips: k('chips'), action: k('action'), portrait: k('portrait'), show1: k('show1'), show2: k('show2'), folded: k('folded'), winner: '$global.ctl_winner' }
  }
}

/** Preview values (editor only): the table on the flop, as PokerTable writes it. */
const FLOP: Record<string, string | number | boolean> = {
  '$global.ctl_seated': true, '$global.ctl_street': 'flop', '$global.ctl_pot': 150, '$global.ctl_cur': 20, '$global.ctl_tick_on': false,
  '$global.ctl_n1_name': 'Mara Okonkwo', '$global.ctl_n1_chips': 930, '$global.ctl_n1_action': 'calls 20', '$global.ctl_n1_portrait': 'graphics/portraits/portrait12.png', '$global.ctl_n1_show1': 'back', '$global.ctl_n1_show2': 'back', '$global.ctl_n1_folded': false,
  '$global.ctl_n2_name': 'Ravi Teller', '$global.ctl_n2_chips': 910, '$global.ctl_n2_action': 'raises to 40', '$global.ctl_n2_portrait': 'graphics/portraits/portrait12.png', '$global.ctl_n2_show1': 'back', '$global.ctl_n2_show2': 'back', '$global.ctl_n2_folded': false,
  '$global.ctl_b1': 'h_9', '$global.ctl_b2': 'd_q', '$global.ctl_b3': 's_2', '$global.ctl_b4': '', '$global.ctl_b5': '',
  '$global.ctl_p_c1': 'h_a', '$global.ctl_p_c2': 'h_k', '$global.ctl_p_best': 'ace high', '$global.ctl_p_chips': 950, '$global.ctl_p_name': 'Player', '$global.ctl_winner': '', '$global.ctl_result_short': ''
}

export function visuals(): VisualDef[] {
  const board: VisualLayer[] = [1, 2, 3, 4, 5].map((i) => card(`b${i}`, `ctl_b${i}`, 0.5 + (i - 3) * 0.062, 0.47, 54, 84, { change: { type: 'slide', seconds: 0.45, from: [0, -0.6] } }))
  // your seat, bottom centre: on the banner so the text scrolling on doesn't take your cards away
  const you: VisualLayer[] = [
    card('you_c1', 'ctl_p_c1', 0.455, 0.84, 44, 69, { rotation: 5, change: { type: 'flip', seconds: 0.5 } }),
    card('you_c2', 'ctl_p_c2', 0.495, 0.84, 44, 69, { rotation: -4, change: { type: 'flip', seconds: 0.5 } }),
    text('you_best', '{$global.ctl_p_best}', 0.53, 0.79, { align: 'left', size: 15, color: GOLD }),
    text('you_chips', '{$global.ctl_p_chips:number} chips, {$global.ctl_p_name}', 0.53, 0.9, { align: 'left', size: 15 })
  ]
  return [
    { id: 'ctl_room', name: 'The room (intro)', image: 'crop:ctl_bar/room', frame: ['rounded', 'border'] },
    seatVisual(),
    {
      id: 'ctl_table', name: 'The table (banner)', format: 'banner', height: 248, image: 'crop:ctl_bar/table', parallax: 3, frame: 'border', clearText: 'keep',
      preview: { scenarios: [{ name: 'The flop', values: FLOP }, { name: 'Showdown', values: { ...FLOP, '$global.ctl_street': 'showdown', '$global.ctl_b4': 'c_9', '$global.ctl_b5': 's_k', '$global.ctl_n2_show1': 's_9', '$global.ctl_n2_show2': 'c_4', '$global.ctl_n1_folded': true, '$global.ctl_n1_show1': '', '$global.ctl_n1_show2': '', '$global.ctl_winner': 'n2', '$global.ctl_result_short': 'Ravi wins 240 with three nines', '$global.ctl_pot': 240, '$global.ctl_n1_action': 'folds' } }] },
      layers: [
        text('pot', 'pot {$global.ctl_pot:number}', 0.5, 0.08, { font: 'orbitron', size: 24, bold: true, color: GOLD }),
        text('street', '{$global.ctl_street:upper}', 0.62, 0.08, { align: 'left', size: 15, color: BLUE, show: ['$global.ctl_street != showdown'] }),
        // the LazyLib renderer (where LazyLib is installed; else the game's labels): any size, here 19
        text('bet', 'to match: {$global.ctl_cur:number}', 0.5, 0.19, { size: 19, renderer: 'lazylib', show: ['$global.ctl_street != showdown'] }),
        text('result', '{$global.ctl_result_short}', 0.5, 0.19, { font: 'orbitron', size: 20, bold: true, color: GOLD, outline: true, show: ['$global.ctl_street == showdown'] }),
        text('clock', 'clock {$global.ctl_tick_value:int}', 0.38, 0.08, { align: 'right', size: 15, color: BLUE, show: ['$global.ctl_tick_on'], change: { type: 'none' } }),
        seat('n1', 'left'),
        seat('n2', 'right'),
        ...board,
        ...you
      ]
    },
    {
      id: 'ctl_hand', name: 'Your hand (in the text)', format: 'strip',
      layers: [
        // rotated cards kept inside the strip: a corner past its edge is cut (layers are clipped to the visual)
        card('c1', 'ctl_p_c1', 0.09, 0.5, 62, 97, { rotation: 6, change: { type: 'flip', seconds: 0.5 } }),
        card('c2', 'ctl_p_c2', 0.18, 0.5, 62, 97, { rotation: -5, change: { type: 'flip', seconds: 0.5 } }),
        text('title', 'Your hand', 0.27, 0.22, { align: 'left', size: 30 }),  // insignia 25 scaled 1.2: how a scaled label looks
        text('best', '{$global.ctl_p_best}', 0.27, 0.5, { align: 'left', color: GOLD }),
        text('chips', '{$global.ctl_p_chips:number} chips, {$global.ctl_p_name}', 0.27, 0.78, { align: 'left', size: 15 })
      ]
    }
  ]
}

// ---------------------------------------------------------------- the conversation

const dlg = (id: string, x: number, y: number, title: string, body: string, visual: DialogNode['visual'], options: { id: string; text: string; shortcut?: string }[], displays: Display[] = []): DialogNode =>
  ({ id, type: 'dialog', x, y, title, visual, displays, highlights: [], conditions: [], script: [], phrases: [], text: body, options })
const vis = (id: string): DialogNode['visual'] => ({ kind: 'visual', visual: id })
const keep: DialogNode['visual'] = { kind: 'keep' }

/** The betting options of a dialog (option ids belong to the quest: each dialog gets its own, `p` + _call ...). */
const PLAY = (p: string) => [
  { id: `${p}_call`, text: '$global.ctl_call_label' },
  { id: `${p}_raise`, text: '$global.ctl_raise_label' },
  { id: `${p}_fold`, text: 'Fold' },
  { id: `${p}_clock`, text: '(test) Start or stop the clock' }
]

export function quest(): QuestPlan {
  const q = newQuest(QUEST, 'The card table', 'dialog')
  q.start = { kind: 'option', trigger: 'PopulateOptions', conditions: [`$id == ${STATION}`], optionText: 'Sit down at the card table' }
  const nodes: QNode[] = [{ id: 'start', type: 'start', x: 0, y: 0 }]
  const edges: QEdge[] = []
  const e = (from: string, handle: string, to: string) => edges.push({ id: `e_${from}_${handle}`, from, handle, to })
  const plugin = (id: string, x: number, y: number, action: string, results: Record<string, string>, next: string) => {
    nodes.push({ id, type: 'plugin', x, y, title: action, className: PLUGIN, args: [{ key: 'action', value: action }], results: Object.keys(results) })
    for (const [r, to] of Object.entries(results)) e(id, r, to)
    e(id, 'next', next)
  }
  nodes.push({ id: 'menu', type: 'link', x: 1800, y: 0, mode: 'menu', target: '' })

  nodes.push(dlg('intro', 240, 0, 'The table', 'A felt-topped table under a cone of light. A dealer droid shuffles without looking; two players wait for a third.\n\nTexas Hold\'em, the house way: no blinds, an ante of 10 a hand, bets of 20 before the turn and 40 after, at most four bets a round. The buy-in is 1,000 credits.', vis('ctl_room'),
    [{ id: 'buyin', text: 'Buy in (1,000 credits)' }, { id: 'leave', text: 'Leave', shortcut: 'ESC' }]))
  e('start', 'next', 'intro')
  e('intro', 'leave', 'menu')
  e('intro', 'buyin', 'p_sit')
  plugin('p_sit', 520, 0, 'sit', { your_turn: 'deal', broke: 'broke', done: 'menu' }, 'intro')
  nodes.push(dlg('broke', 520, 200, 'Broke', 'You don\'t have 1,000 credits. The droid goes back to shuffling.', keep, [{ id: 'broke_back', text: 'Back', shortcut: 'ESC' }]))
  e('broke', 'broke_back', 'intro')

  // a new hand: the table shown fresh (clearing the text), your cards in the text
  nodes.push(dlg('deal', 820, -200, 'A new hand', 'Hand $global.ctl_hand_no. Everyone antes 10; the droid deals two cards each.', vis('ctl_table'), PLAY('d'),
    [{ kind: 'visual', visual: 'ctl_hand' }]))
  // the table goes on: the plugin's lines are the text
  nodes.push(dlg('turn', 820, 100, 'Your move', 'Your move.', keep, PLAY('t')))
  for (const from of ['deal', 'turn']) {
    e(from, `${from[0]}_call`, 'p_call')
    e(from, `${from[0]}_raise`, 'p_raise')
    e(from, `${from[0]}_fold`, 'p_fold')
    e(from, `${from[0]}_clock`, 'p_tick')
  }
  const after = { your_turn: 'turn', hand_over: 'over', done: 'menu' }
  plugin('p_call', 1120, -100, 'call', after, 'turn')
  plugin('p_raise', 1120, 0, 'raise', after, 'turn')
  plugin('p_fold', 1120, 100, 'fold', after, 'turn')
  plugin('p_tick', 1120, 200, 'tick', {}, 'turn')

  nodes.push(dlg('over', 1420, 0, 'Hand over', 'The droid sweeps the cards together.', keep, [{ id: 'again', text: 'Next hand' }, { id: 'cash', text: 'Cash out', shortcut: 'ESC' }]))
  plugin('p_next', 1420, -200, 'next', { your_turn: 'deal', short: 'short', done: 'menu' }, 'deal')
  e('over', 'again', 'p_next')
  e('over', 'cash', 'p_cash')
  nodes.push(dlg('short', 1700, -200, 'Short', 'You don\'t have enough chips for another hand (a hand can cost up to 490).', keep, [{ id: 'short_cash', text: 'Cash out', shortcut: 'ESC' }]))
  e('short', 'short_cash', 'p_cash')
  plugin('p_cash', 1700, 100, 'cashout', { done: 'bye' }, 'bye')
  nodes.push(dlg('bye', 1980, 100, 'Cashed out', 'The droid counts out your chips and nods you away from the table.', vis('ctl_room'), [{ id: 'bye_leave', text: 'Leave', shortcut: 'ESC' }]))
  e('bye', 'bye_leave', 'menu')

  q.nodes = nodes
  q.edges = edges
  return q
}

/** Adds the whole table to the mod's model (replacing an earlier copy). */
export function addCardTable(m: ModModel, hash: Record<string, string>): string[] {
  const sys = newSystem('ctl_felt', 'Felt', 1200, -6400)
  sys.star = { type: 'star_yellow', radius: 500, corona: 250 }
  // a test mod: also built into saves made before it was enabled
  sys.addToExistingSaves = true
  const station = Object.assign(newEntity('station', STATION, 'The Green Table', 'star', 2400, 45), { type: 'station_side02' })
  station.market = { ...newMarket(STATION, 'The Green Table', 'independent'), size: 3, conditions: ['population_3'], industries: ['population', 'spaceport'], submarkets: ['open_market', 'storage'], freePort: true }
  sys.entities.push(station, newEntity('jumpPoint', 'ctl_felt_jp', 'Felt Jump-point', 'star', 3200, 200))
  m.systems = [...m.systems.filter((s) => s.id !== sys.id), sys]
  m.descriptions[`CUSTOM:${STATION}`] = { text1: 'A small casino station between Corvus and Valhalla. Most of it is a bar; the rest is one card table that never closes.' }
  m.originals = [...(m.originals ?? []).filter((o) => !o.id.startsWith('ctl_')), ...originals(hash)]
  m.imageSets = [...(m.imageSets ?? []).filter((s) => s.id !== 'ctl_deck'), deckSet()]
  m.visuals = [...(m.visuals ?? []).filter((v) => !v.id.startsWith('ctl_')), ...visuals()]
  m.quests = [...m.quests.filter((q) => q.id !== QUEST), quest()]
  // LazyLib: optional (one text layer asks for its fonts)
  m.project.mods = [...(m.project.mods ?? []).filter((x) => x.id !== 'lw_lazylib'), { id: 'lw_lazylib', name: 'LazyLib', use: 'optional' }]
  return [`system Felt with The Green Table at (1200, -6400), between Corvus and Valhalla`, `${originals(hash).length} originals (${deckCrops().length + 3} crops)`, `image set ctl_deck (${Object.keys(deckSet().images).length})`, `${visuals().length} visuals`, `conversation ${QUEST}`]
}
