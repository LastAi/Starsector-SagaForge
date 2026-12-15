/**
 * Task #99 (S3, option cards and card dialogs): the #96 card game ("High card against the house",
 * EditorScratchpadMod `edi96cg_*`, written by hand) rebuilt with Saga Forge's own nodes, as the
 * task's "done when": it plays the same. Prefix edi_, at Waypoint 67 in Test Range 67: "Test 99 - card
 * game (made in Saga Forge)". The hand-written game stays next to it for a side-by-side check.
 *
 * Everything is made as the app makes it: a banner visual (Visuals page), Dialog nodes with a card set
 * (Cards: a card stage in replace mode, face-down cards from a deck, a locked ace with a hover scene),
 * "+ Branch on the result", Action steps and a Link. One more node checks card titles at their real size
 * (E11): a title the editor expects on two lines, one it expects cut after two.
 *
 * Applied by scripts/scratch99.ts to the mod as it is on disk (Saga Forge's own save and export).
 */
import type { ModModel } from '../../src/shared/serialize'
import type { ActionOp, DeckCard, DialogNode, NodeCards, OptionDef, QEdge, QNode, QuestPlan } from '../../src/shared/model'
import type { VisualDef } from '../../src/shared/visuals'
import { newQuest } from '../../src/shared/quest'
import { addResultBranch } from '../../src/shared/cards'

export const QUEST99 = 'edi_99'
const S = 'graphics/sagalib96'
const C = `${S}/cards`
const SLEEVE = '$global.edi_99_sleeve'

/** The bartender's table: a banner 165 with a red glow (hidden) the ace's hover shows. */
export function visuals99(): VisualDef[] {
  return [{
    id: 'edi_99_table', name: '99 the card table (banner 165)', format: 'banner', height: 165, image: `${S}/edi96_size_e165.png`, frame: 'border',
    layers: [{ id: 'eyes', image: `${S}/edi96_glow.png`, x: 0.45, y: 0.3, width: 120, height: 120, blend: 'additive', opacity: 0.9, tint: [255, 60, 50, 255], hidden: true }]
  }] as VisualDef[]
}

const NAMES: [string, string, number][] = [['a', 'Ace', 14], ['2', 'Two', 2], ['3', 'Three', 3], ['4', 'Four', 4], ['5', 'Five', 5], ['6', 'Six', 6], ['7', 'Seven', 7], ['8', 'Eight', 8], ['9', 'Nine', 9], ['10', 'Ten', 10], ['j', 'Jack', 11], ['q', 'Queen', 12], ['k', 'King', 13]]
/** The #96 deck: the hearts and the spades but the Ace of Spades (that one is up the sleeve). */
export function deck99(): DeckCard[] {
  return [
    ...NAMES.map(([k, n, v]) => ({ image: `${C}/edi96cg_h_${k}.png`, title: `${n} of Hearts`, value: v })),
    ...NAMES.filter(([k]) => k !== 'a').map(([k, n, v]) => ({ image: `${C}/edi96cg_s_${k}.png`, title: `${n} of Spades`, value: v }))
  ]
}

type Spec = { title: string; text: string; visual?: DialogNode['visual']; cards?: NodeCards }
class G {
  nodes: QNode[] = [{ id: 'start', type: 'start', x: 0, y: 0 }]
  edges: QEdge[] = []
  private y = 0
  say(id: string, s: Spec, options: (OptionDef & { to?: string })[], next?: string): this {
    const n: DialogNode = { id, type: 'dialog', x: 300, y: (this.y += 140), title: s.title, visual: s.visual ?? { kind: 'keep' }, displays: [], text: s.text, highlights: [], conditions: [], script: [], phrases: [], options: options.map(({ to: _t, ...o }) => o) }
    if (s.cards) n.cards = s.cards
    this.nodes.push(n)
    for (const o of options) if (o.to) this.e(id, o.id, o.to)
    if (next) this.e(id, 'next', next)
    return this
  }
  act(id: string, title: string, ops: ActionOp[], next: string): this { this.nodes.push({ id, type: 'action', x: 600, y: (this.y += 140), title, ops }); this.e(id, 'next', next); return this }
  link(id: string): this { this.nodes.push({ id, type: 'link', x: 900, y: (this.y += 140), mode: 'menu', target: '' }); return this }
  e(from: string, handle: string, to: string): this { this.edges.push({ id: `e_${from}_${handle}`, from, handle, to }); return this }
}
const o = (id: string, text: string, to: string | undefined, more: Partial<OptionDef> = {}): OptionDef & { to?: string } => ({ id, text, to, ...more })
const table: DialogNode['visual'] = { kind: 'visual', visual: 'edi_99_table' }
const DETAIL = 'Pick a card. The highest of the three wins.'

export function quest99(): QuestPlan {
  const q = newQuest(QUEST99, 'Test 99 - card game (made in Saga Forge)', 'dialog')
  q.start = { kind: 'option', trigger: 'PopulateOptions', conditions: ['$id == edi_station'], optionText: 'Test 99 - card game (made in Saga Forge)' }
  const g = new G()
  g.e('start', 'next', 'go')
  g.say('go', { title: 'At the table', visual: table, text: 'Test 99: the #96 card game, made in Saga Forge. You take a seat at the bartender\'s table. "High card, three face down," he says. "You pick one. Beat the other two and the drink is on me."' }, [], 'menu')
  g.say('menu', { title: 'The table\'s menu', text: '' }, [
    o('deal', 'Deal a hand', 'hand'),
    o('sleeve', 'Slip an ace up your sleeve', 'sleeve', { showIf: [`!${SLEEVE}`] }),
    o('unsleeve', 'Put the ace back', 'unsleeve', { showIf: [SLEEVE] }),
    o('titles', 'Card titles (a check)', 'titles'),
    o('leave', 'Leave the table', 'out', { shortcut: 'ESC' })])
  // the card dialog: a stage under the banner, the three face-down cards and the ace replace their options; Fold stays in the list
  g.say('hand', {
    title: 'The hand', visual: table, text: 'The bartender shuffles and deals three cards face down.',
    cards: {
      where: 'stage', replace: true, width: 990, height: 220, cardWidth: 104, textHeight: 40, radius: 6, fit: 'stretch', deal: 0.18, detailLine: true,
      reveal: { back: `${C}/edi96cg_back.png`, memory: '$global.edi_99', hold: 2.2, say: 'Your card: %s.', sayOthers: 'The house turns over %s.', deck: deck99() }
    }
  }, [
    o('c1', 'The left card', undefined, { card: { faceDown: true, title: 'Face down', detail: DETAIL } }),
    o('c2', 'The middle card', undefined, { card: { faceDown: true, title: 'Face down', detail: DETAIL } }),
    o('c3', 'The right card', undefined, { card: { faceDown: true, title: 'Face down', detail: DETAIL } }),
    o('ace', 'Play the ace up your sleeve', 'ace', { card: { image: `${C}/edi96cg_s_a.png`, title: 'Ace of Spades', value: 15, detail: 'Play the Ace of Spades you palmed. Beats anything, if nobody notices.', requires: SLEEVE, locked: "you'd need an ace up your sleeve first", hover: { visual: 'edi_99_table', layer: 'eyes' } } }),
    o('fold', 'Fold', 'fold', { shortcut: 'ESC' })])
  // the results keep the banner: the export shows the text again after the stage (SF_Layout default + the banner)
  g.say('win', { title: 'Win', text: 'The bartender grunts and slides a glass across the table. "On the house."' }, [], 'menu')
  g.say('lose', { title: 'Lose', text: 'He sweeps the cards back into the deck. "Better luck next hand."' }, [], 'menu')
  g.say('tie', { title: 'Tie', text: '"A draw," he says, and gathers the cards.' }, [], 'menu')
  g.say('ace', { title: 'The ace', text: 'He looks at your ace for a long moment, then at the deck. "Funny. I don\'t remember dealing that one." He pours the drink anyway, and keeps his eyes on your hands.' }, [], 'ace_off')
  g.act('ace_off', 'The ace is spent', [{ op: 'set', key: SLEEVE, value: 'false' }], 'menu')
  g.say('fold', { title: 'Fold', text: 'You push the cards back across the table.' }, [], 'menu')
  g.say('sleeve', { title: 'Up the sleeve', text: 'While he looks away you palm the Ace of Spades from a spare deck. Your sleeve feels heavier.' }, [], 'sleeve_on')
  g.act('sleeve_on', 'The ace is up the sleeve', [{ op: 'set', key: SLEEVE, value: 'true' }], 'menu')
  g.say('unsleeve', { title: 'Ace back', text: 'You slip the ace back where it came from.' }, [], 'sleeve_off')
  g.act('sleeve_off', 'The ace is put back', [{ op: 'set', key: SLEEVE, value: 'false' }], 'menu')
  // E11 and the title alignments (SagaLib lays titles out one line at a time since #99): three cards 104
  // wide, 40 px of room (two lines), wrapped at 88 (the box less 4 each side) by the game's measure
  // (xoffset + xadvance: "Ace of Spades" is 98, so it wraps, as run 2 showed). The lines always start at
  // the top of their room (run 3: middle and bottom dropped). The same three cards in four sets: centre
  // (the default), left, right (the detail line likewise), then centre again with the room grown by Fit (47).
  const titleCards = (p: string): (OptionDef & { to?: string })[] => [
    o(`${p}1`, 'Ace of Spades (card 1)', 'titles_seen', { card: { image: `${C}/edi96cg_s_a.png`, title: 'Ace of Spades', text: 'a spade', detail: 'one line and a text line' } }),
    o(`${p}2`, 'Illicit little lilies (card 2)', 'titles_seen', { card: { image: `${C}/edi96cg_h_q.png`, title: 'Illicit little lilies', detail: 'two lines' } }),
    o(`${p}3`, 'The long title (card 3)', 'titles_seen', { card: { image: `${C}/edi96cg_s_7.png`, title: 'The Seven of Spades, well thumbed', detail: 'too long' } })]
  const set = (more: Partial<NodeCards>): NodeCards => ({ where: 'column', width: 360, height: 222, cardWidth: 104, textHeight: 40, radius: 6, fit: 'stretch', detailLine: true, ...more })
  const expect = 'The editor expects: "Ace of / Spades" with "a spade" under it, three lines in a room for two; "Illicit little / lilies", which fits; "The Seven of / Spades, well / thumbed", three lines (the editor warns about the first and the third). Every title starts on the same line, just under the pictures; the first and third run down past the cards.'
  g.say('titles', { title: 'Card titles: centre', visual: table, cards: set({}),
    text: `Test 99 (e) 1 of 4: each line centred (the default), the detail line centred. ${expect}` }, [
    ...titleCards('t'), o('titles_next', 'Next - left', 'titles_lt'), o('titles_back', 'Back to the table', 'menu', { shortcut: 'ESC' })])
  g.say('titles_lt', { title: 'Card titles: left', visual: table, cards: set({ titleAlign: 'left', detailAlign: 'left' }),
    text: `Test 99 (e) 2 of 4: each line at the left, the detail line at the left. ${expect}` }, [
    ...titleCards('u'), o('titles_lt_next', 'Next - right', 'titles_rb'), o('titles_lt_back', 'Back to the table', 'menu', { shortcut: 'ESC' })])
  g.say('titles_rb', { title: 'Card titles: right', visual: table, cards: set({ titleAlign: 'right', detailAlign: 'right' }),
    text: `Test 99 (e) 3 of 4: each line at the right, the detail line at the right. ${expect}` }, [
    ...titleCards('v'), o('titles_rb_next', 'Next - the room fitted', 'titles_fit'), o('titles_rb_back', 'Back to the table', 'menu', { shortcut: 'ESC' })])
  g.say('titles_fit', { title: 'Card titles: room fitted', visual: table, cards: set({ textHeight: 47 }),
    text: 'Test 99 (e) 4 of 4: centred, with the title room grown by Title room › Fit (47 px). The same three cards; every title starts on the same line and ends inside its card, and the editor warns about none.' }, [
    ...titleCards('w'), o('titles_fit_back', 'Back to the table', 'menu', { shortcut: 'ESC' })])
  g.say('titles_seen', { title: 'A title card picked', visual: table, text: 'Test 99 (e): you picked a card; its title was printed as the pick. Back to the table.' }, [], 'menu')
  g.link('out')
  q.nodes = g.nodes
  q.edges = g.edges
  // the reveal's result: "+ Branch on the result" (Win, Tie, otherwise Lose), the face-down cards linked to it
  const hand = q.nodes.find((n) => n.id === 'hand') as DialogNode
  const br = addResultBranch(q, hand)
  q.edges.push({ id: `e_${br}_win`, from: br, handle: 'win', to: 'win' }, { id: `e_${br}_tie`, from: br, handle: 'tie', to: 'tie' }, { id: `e_${br}_else`, from: br, handle: 'else', to: 'lose' })
  return q
}

export function addTest99(m: ModModel): string[] {
  m.visuals = [...(m.visuals ?? []).filter((v) => !v.id.startsWith('edi_99_')), ...visuals99()]
  m.quests = [...m.quests.filter((q) => q.id !== QUEST99), quest99()]
  return [`${visuals99().length} visual edi_99_table`, `conversation ${QUEST99} at Waypoint 67 (the #96 card game, made in Saga Forge)`]
}
