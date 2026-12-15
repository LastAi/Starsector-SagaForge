// #99 (S3): option cards and card dialogs (SagaLib 1.5 SF_Cards): the card set written to the visuals
// file, SF_Cards after the options, the text shown again after a card stage, the checks (story and
// disable-able options, a Back/Leave kept in the list, a stage under a banner), card text measured in
// the game's fonts (E11), the reveal as Play runs it, and the #96 card game rebuilt (test 99).
import { describe, it, expect } from 'vitest'
import { existsSync, readFileSync } from 'node:fs'
import path from 'node:path'
import { newQuest, newNode } from '../src/shared/quest'
import { compileQuest, nodeRuleId } from '../src/shared/export/questrules'
import { compileRules, Engine, newContext } from '../src/shared/rules/engine'
import { cardProblems } from '../src/shared/checks/cards'
import { addResultBranch, cardArea, cardTextIssues, cardWidthOf, gameWidth, gameWrap, PARA_PAD, revealPick, runtimeCardSet, titleLayout, titleRoomToFit, type CardFonts } from '../src/shared/cards'
import { parseFnt } from '../src/shared/bmfont'
import { cropUses } from '../src/shared/cropuses'
import { visualFiles, visualUsers } from '../src/shared/visuals'
import type { DialogNode, NodeCards, QuestPlan } from '../src/shared/model'
import type { VisualDef } from '../src/shared/visuals'
import { quest99, visuals99, deck99 } from './fixtures/scratch99'

const compile = (q: QuestPlan, visuals: VisualDef[] = visuals99()) => compileQuest(q, { sagalib: true, phrases: [], visuals })
const row = (c: ReturnType<typeof compile>, id: string) => c.rows.find((r) => r.id === id)!
const lines = (c: ReturnType<typeof compile>, id: string) => row(c, id).script.split('\n')
const node = (q: QuestPlan, id: string) => q.nodes.find((n) => n.id === id) as DialogNode

/** A small card dialog: pick → (three cards and Leave) → done. */
function small(fn?: (pick: DialogNode, q: QuestPlan) => void): QuestPlan {
  const q = newQuest('cd_t', 'Cards', 'dialog')
  q.start = { kind: 'option', trigger: 'PopulateOptions', conditions: ['$id == cd_station'], optionText: 'Cards' }
  const pick = q.nodes.find((n) => n.id === 'offer') as DialogNode
  pick.text = 'Pick one.'
  pick.options = [{ id: 'a', text: 'Alpha', card: { image: 'graphics/a.png' } }, { id: 'b', text: 'Beta', card: { image: 'graphics/b.png', detail: 'The second one' } }, { id: 'leave', text: 'Leave', shortcut: 'ESC' }]
  pick.cards = { where: 'visual' }
  const done = newNode('dialog', 'done', 300, 0) as DialogNode
  done.text = 'Done.'
  const menu = newNode('link', 'menu', 300, 200)
  q.nodes.push(done, menu)
  q.edges.push({ id: 'e1', from: 'offer', handle: 'a', to: 'done' }, { id: 'e2', from: 'offer', handle: 'b', to: 'done' }, { id: 'e3', from: 'offer', handle: 'leave', to: 'menu' })
  fn?.(pick, q)
  return q
}
const msgs = (c: { problems: { message: string; level: string }[] }, level?: string) => c.problems.filter((p) => !level || p.level === level).map((p) => p.message)

describe('a card set on a node', () => {
  it('SF_Cards after the options, the set in the compiled quest (titles from the options, sizes left to SagaLib)', () => {
    const c = compile(small(), [])
    expect(lines(c, nodeRuleId(small(), 'offer')).at(-1)).toBe('SF_Cards cd_t_offer_cards visual')
    expect(c.cardSets).toEqual([{ id: 'cd_t_offer_cards', cards: [{ option: 'cd_t_a', title: 'Alpha', image: 'graphics/a.png' }, { option: 'cd_t_b', title: 'Beta', image: 'graphics/b.png', detail: 'The second one' }] }])
    expect(c.usesSagaLib).toBe(true)
    expect(msgs(c, 'error')).toEqual([])
  })
  it('a story-point or disable-able option can\'t be a card; a drawer or pages don\'t go with cards', () => {
    const c = compile(small((p) => { p.options[0].story = { cost: 1 }; p.options[1].disabledIf = [] }), [])
    expect(msgs(c, 'error').join('\n')).toMatch(/story-point option: a card would skip the confirmation/)
    expect(msgs(c, 'error').join('\n')).toMatch(/can be disabled/)
    const d = compile(small((p) => { p.pages = { perPage: 2 } }), [])
    expect(msgs(d, 'error').join('\n')).toMatch(/shown in pages/)
  })
  it('replace mode keeps a Back or Leave in the list: an error without one, a warning when it has no Esc', () => {
    const all = compile(small((p) => { p.cards!.replace = true; p.options[2].card = {} }), [])
    expect(msgs(all, 'error').join('\n')).toMatch(/every option is a card, so the option list is empty/)
    const noEsc = compile(small((p) => { p.cards!.replace = true; delete p.options[2].shortcut }), [])
    expect(msgs(noEsc, 'warning').join('\n')).toMatch(/give the way back \(Back, Leave, Fold\) the Esc shortcut/)
    const ok = compile(small((p) => { p.cards!.replace = true }), [])
    expect(msgs(ok, 'error')).toEqual([])
  })
  it('in replace mode the cards\' options don\'t count against the list\'s room', () => {
    const q = small((p) => { p.cards!.replace = true; for (let i = 0; i < 8; i++) p.options.unshift({ id: `x${i}`, text: `Card ${i}`, card: {} }) })
    for (let i = 0; i < 8; i++) q.edges.push({ id: `ex${i}`, from: 'offer', handle: `x${i}`, to: 'done' })
    expect(compile(q, []).problems.filter((p) => p.key?.startsWith('optcount:'))).toEqual([])
  })
  it('a locked card in plain mode warns that its option stays pickable in the list', () => {
    const c = compile(small((p) => { p.options[0].card!.requires = '$global.key' }), [])
    expect(msgs(c, 'warning').join('\n')).toMatch(/stays pickable in the list/)
    expect(msgs(compile(small((p) => { p.options[0].card!.requires = 'key' }), []), 'error').join('\n')).toMatch(/memory key/)
  })
  it('face-down cards need a deck, a back and replace mode', () => {
    const c = compile(small((p) => { p.options[0].card!.faceDown = true; p.options[1].card!.faceDown = true; p.cards!.reveal = { back: '', deck: [{ image: 'graphics/x.png', title: 'X', value: 1 }] } }), [])
    const e = msgs(c, 'error').join('\n')
    expect(e).toMatch(/need replace mode/)
    expect(e).toMatch(/no back picture/)
    expect(e).toMatch(/2 cards are dealt face down from a deck of 1/)
  })
  it('a hover names a visual and a layer the mod has', () => {
    const c = compile(small((p) => { p.options[0].card!.hover = { visual: 'edi_99_table', layer: 'nope' } }))
    expect(msgs(c, 'error').join('\n')).toMatch(/has no layer with that id/)
  })
})

describe('card checks across nodes', () => {
  it('cards in the text warn about the empty frame; a stage needs a banner', () => {
    const q = small((p) => { p.cards!.where = 'text' })
    expect(cardProblems(q, { visuals: [] }).map((p) => p.message).join('\n')).toMatch(/empty frame stays there/)
    const s = small((p) => { p.cards!.where = 'stage'; p.cards!.replace = true })
    expect(cardProblems(s, { visuals: [] }).find((p) => p.key?.startsWith('cardstage:'))?.level).toBe('error')
    const ok = small((p) => { p.cards!.where = 'stage'; p.cards!.replace = true; p.visual = { kind: 'visual', visual: 'edi_99_table' } })
    expect(cardProblems(ok, { visuals: visuals99() }).filter((p) => p.key?.startsWith('cardstage:'))).toEqual([])
    // and the one-off note
    expect(cardProblems(ok, { visuals: visuals99() }).find((p) => p.key?.startsWith('carddialog:'))?.message).toMatch(/replace mode, a card stage/)
  })
  it('a banner kept from the node before counts, also round a loop (the #96 game: menu ⇄ hand)', () => {
    const q = quest99()
    node(q, 'hand').visual = { kind: 'keep' }
    expect(cardProblems(q, { visuals: visuals99() }).filter((p) => p.key?.startsWith('cardstage:'))).toEqual([])
  })
})

describe('after a card stage the text comes back', () => {
  it('a node that keeps the picture writes the game\'s layout and the banner again (the #96 Fold)', () => {
    const q = quest99()
    const c = compile(q)
    expect(lines(c, nodeRuleId(q, 'fold')).slice(0, 2)).toEqual(['SF_Layout default', 'SF_Visual edi_99_table'])
    // through the result branch too
    expect(lines(c, nodeRuleId(q, 'win')).slice(0, 2)).toEqual(['SF_Layout default', 'SF_Visual edi_99_table'])
    // the menu after a result: no stage right before it, nothing extra
    expect(row(c, nodeRuleId(q, 'menu')).script).not.toMatch(/SF_Visual/)
  })
  it('leaving puts the place\'s picture back (in game, run 2: the banner stayed over the station\'s menu)', () => {
    const q = quest99()
    const c = compile(q)
    expect(row(c, 'edi_99_leave_go').script.split('\n')).toEqual(['SF_Layout default', 'SF_Visual restore', 'SF_BackToMenu'])
  })
  it('cards in the picture panel alone also put the picture back on the way out', () => {
    const q = small()
    const c = compile(q)
    const leave = c.rows.find((r) => r.script.includes('SF_BackToMenu'))!
    expect(leave.script).toMatch(/SF_Visual restore/)
  })
})

describe('the #96 card game rebuilt (test 99)', () => {
  const q = quest99()
  const c = compile(q)
  it('compiles without errors or warnings of its own', () => {
    expect(msgs(c, 'error')).toEqual([])
    expect(cardProblems(q, { visuals: visuals99() }).filter((p) => p.level !== 'info')).toEqual([])
  })
  it('the hand writes what the hand-written game wrote: the game\'s layout, the banner, the stage', () => {
    expect(lines(c, nodeRuleId(q, 'hand'))).toEqual(['SF_Layout default', 'SF_Visual edi_99_table', 'SetShortcut edi_99_fold "ESCAPE"', 'SF_Cards edi_99_hand_cards stage'])
    expect(row(c, nodeRuleId(q, 'hand')).options).toBe('1:edi_99_c1:The left card\n2:edi_99_c2:The middle card\n3:edi_99_c3:The right card\n4:edi_99_ace:Play the ace up your sleeve\n5:edi_99_fold:Fold')
  })
  it('its card set is the hand-written one (edi96cg_cards.json) with this quest\'s ids', () => {
    const file = path.resolve(__dirname, '../../../mods/EditorScratchpadMod/data/sagaforge/visuals/edi96cg_cards.json')
    if (!existsSync(file)) return
    const hand = JSON.parse(readFileSync(file, 'utf8')).cards[0]
    const ours = JSON.parse(JSON.stringify(c.cardSets[0]).replaceAll('edi_99_hand_cards', 'edi96cg_hand').replaceAll('edi_99_table', 'edi96cg_table').replaceAll('$global.edi_99_sleeve', '$global.edi96cg_sleeve').replaceAll('$global.edi_99', '$global.edi96cg').replaceAll('edi_99_', 'edi96cg_'))
    expect(ours).toEqual(hand)
  })
  it('the result branch reads the reveal\'s memory', () => {
    const br = q.nodes.find((n) => n.type === 'branch')!
    expect(br.type === 'branch' && br.cases.map((x) => x.conditions[0])).toEqual(['$global.edi_99_result == win', '$global.edi_99_result == tie'])
    expect(q.edges.filter((e) => e.to === br.id).map((e) => e.handle).sort()).toEqual(['c1', 'c2', 'c3'])
  })
  it('Play: SF_Cards in replace mode takes the cards\' options out of the list; Fold stays', () => {
    const rs = compileRules(c.rows)
    const set = c.cardSets[0]
    const e = new Engine(rs, newContext(), { cardSet: (id) => (id === set.id ? { replace: !!set.replace, options: set.cards.map((x) => x.option) } : undefined) })
    e.apply(rs.byId.get(nodeRuleId(q, 'hand'))!)
    expect(e.view.cards).toEqual({ set: 'edi_99_hand_cards', where: 'stage' })
    expect(e.view.options.filter((o) => !o.inCards).map((o) => o.id)).toEqual(['edi_99_fold'])
  })
})

describe('the reveal', () => {
  const nc = { reveal: { back: 'b.png', deck: [{ image: 'x', title: 'Two', value: 2 }, { image: 'y', title: 'Nine', value: 9 }, { image: 'z', title: 'King', value: 13 }] } }
  const shown = ['c1', 'c2', 'c3'].map((option) => ({ option, card: { faceDown: true }, title: 'Face down' }))
  // random() = 0.999…: the shuffle leaves the deck in order (Two, Nine, King)
  const keep = () => 0.9999
  it('the picked card against the best of the other dealt cards', () => {
    expect(revealPick(nc, shown, 'c3', keep)).toEqual({ value: 13, title: 'King', result: 'win', others: ['Two', 'Nine'] })
    expect(revealPick(nc, shown, 'c1', keep)?.result).toBe('lose')
  })
  it('a face-up card counts its own value (the ace up the sleeve beats the deck)', () => {
    const r = revealPick(nc, [...shown, { option: 'ace', card: { value: 15 }, title: 'Ace of Spades' }], 'ace', keep)
    expect(r).toEqual({ value: 15, title: 'Ace of Spades', result: 'win', others: ['Two', 'Nine', 'King'] })
  })
  it('+ Branch on the result: Win, Tie, otherwise Lose; only cards without a link are linked', () => {
    const q = small((p) => { p.cards!.reveal = { back: 'b', deck: [] } })
    q.edges = q.edges.filter((e) => e.handle !== 'b')
    const id = addResultBranch(q, node(q, 'offer'))
    expect(id).toBe('offer_result')
    expect(q.edges.filter((e) => e.to === id).map((e) => e.handle)).toEqual(['b'])
  })
})

describe('sizes as SagaLib lays the cards out', () => {
  it('the area by place, the card width shared out or fixed', () => {
    expect(cardArea({ where: 'stage', width: 2000, height: 220 })).toEqual({ w: 990, h: 220 })
    expect(cardArea({ where: 'column' })).toEqual({ w: 480, h: 300 })
    expect(cardWidthOf({ where: 'visual' }, 3).card).toBeCloseTo((480 - 16) / 3)
    expect(cardWidthOf({ cardWidth: 104 }, 4)).toEqual({ card: 104, title: 88 })
    expect(cardWidthOf({ cardWidth: 104, titlePad: 0 }, 4).title).toBe(96)
  })
})

// E11: in the game's fonts (read from the install; skipped without it)
const FONTS = 'D:/Starsector/starsector-core/graphics/fonts'
const fonts: CardFonts | null = existsSync(`${FONTS}/orbitron12condensed.fnt`) ? { title: parseFnt(readFileSync(`${FONTS}/orbitron12condensed.fnt`, 'utf8')), text: parseFnt(readFileSync(`${FONTS}/insignia15LTaa.fnt`, 'utf8')) } : null
describe.skipIf(!fonts)('card text length (E11)', () => {
  it('the game measures a glyph as xoffset + xadvance (Test 99 (e) run 2: "Ace of Spades" wrapped at 88)', () => {
    expect(gameWidth(fonts!.title, 'Ace of Spades')).toBe(98)
    expect(gameWidth(fonts!.title, 'The Seven of')).toBe(88)
    expect(gameWidth(fonts!.title, 'Six of Hearts')).toBe(86)
  })
  it('a paragraph label wrapped at most 5 px inside its box (seen in game before #99: run 14, Test 99 (e))', () => {
    const w = (t: string) => gameWrap(fonts!.title, t, 96 - 2 * PARA_PAD)
    expect(w('Illicit little lilies')).toEqual(['Illicit little', 'lilies'])
    expect(w('Six of Hearts')).toEqual(['Six of Hearts'])
    expect(w('Ace of Spades')).toEqual(['Ace of', 'Spades'])
    expect(w('Five of Spades')).toEqual(['Five of', 'Spades'])
  })
  it('SagaLib lays titles out itself: wrapped at the box less 4 each side, each line aligned, from the top of the room', () => {
    const f = fonts!
    const c = (more: Partial<NodeCards> = {}) => titleLayout(f, { cardWidth: 104, textHeight: 40, ...more }, 104, 'The Seven of Spades, well thumbed')
    expect(c().lines.map((l) => l.text)).toEqual(['The Seven of', 'Spades, well', 'thumbed'])
    expect(c().over).toBe(5)
    // run 3: always from the top (a title too long runs down), whatever the horizontal alignment
    expect(c().lines.map((l) => l.y)).toEqual([0, 15, 30])
    expect(c({ titleAlign: 'right' }).lines[0].y).toBe(0)
    // left at the margin, right against it, centre between
    const one = (a: NodeCards['titleAlign']) => titleLayout(f, { textHeight: 40, titleAlign: a }, 104, 'Ace of Spades').lines[0]
    expect(one('left').x).toBe(4)
    expect(one('right').x + one('right').w).toBe(92)
    expect(one('center').x).toBeCloseTo(4 + (88 - one('center').w) / 2)
    // as in game (run 2): "Ace of Spades" (98) is wider than the 88 a 104 card leaves, so two lines and its text: 47 in 40
    const ace = titleLayout(f, { textHeight: 40 }, 104, 'Ace of Spades', 'a spade')
    expect(ace.lines.map((l) => l.text)).toEqual(['Ace of', 'Spades', 'a spade'])
    expect(ace.lines.map((l) => l.font)).toEqual(['title', 'title', 'text'])
    // 98 needs a 114 card at the default margin (114 - 8 - 2 * 4)
    expect(titleLayout(f, { textHeight: 40 }, 114, 'Ace of Spades').lines.map((l) => l.text)).toEqual(['Ace of Spades'])
    expect(titleLayout(f, { textHeight: 40 }, 113, 'Ace of Spades').lines.map((l) => l.text)).toEqual(['Ace of', 'Spades'])
  })
  it('the #96 game fits; the long titles of test (e) run down past their room, and Fit grows it so all fit', () => {
    const q = quest99()
    expect(cardTextIssues(node(q, 'hand'), fonts!)).toEqual([])
    expect(titleRoomToFit(node(q, 'hand'), fonts!)).toBeNull()
    const t = cardTextIssues(node(q, 'titles'), fonts!)
    expect(t.map((i) => i.option)).toEqual(['t1', 't3'])
    expect(t.every((i) => i.room)).toBe(true)
    expect(t[1].message).toMatch(/needs 3 lines of title.*runs down past the card's bottom/)
    expect(titleRoomToFit(node(q, 'titles'), fonts!)).toBe(47)
    // the fourth set has the fitted room: no warnings
    expect(cardTextIssues(node(q, 'titles_fit'), fonts!)).toEqual([])
    // Problems offers the fix on the title warnings
    const probs = cardProblems(q, { visuals: visuals99() }, fonts).filter((p) => p.key?.startsWith('cardtitle:') && p.key.includes(':titles:'))
    expect(probs.length).toBe(2)
    expect(probs[0].fixes).toEqual([{ label: 'Grow the title room to 47 px', action: 'titleRoom', arg: { quest: q.id, node: 'titles', room: 47 } }])
  })
  it('the deck\'s titles count for Fit too', () => {
    const q = quest99()
    const h = node(q, 'hand')
    h.cards!.reveal!.deck = [...deck99(), { image: 'x', title: 'The Seventeenth of Spades of Old Terra', value: 1 }]
    expect(titleRoomToFit(h, fonts!)).toBeGreaterThan(h.cards!.textHeight ?? 64)
  })
  it('the deck\'s longest title counts for face-down cards', () => {
    const q = quest99()
    const h = node(q, 'hand')
    h.cards!.reveal!.deck = [...deck99(), { image: 'x', title: 'The Seventeenth of Spades of Old Terra', value: 1 }]
    expect(cardTextIssues(h, fonts!).map((i) => i.message).join('\n')).toMatch(/deck's longest title, "The Seventeenth of Spades of Old Terra"/)
  })
  it('the detail line is one line across the set', () => {
    const q = small((p) => { p.cards!.detailLine = true; p.cards!.width = 300; p.options[1].card!.detail = 'A detail far too long to fit on the one line that runs under the cards of this set' })
    expect(cardTextIssues(node(q, 'offer'), fonts!).map((i) => i.message).join('\n')).toMatch(/the end is cut off/)
  })
})

describe('the images card sets use', () => {
  it('count as the mod\'s files, as a visual\'s users, and size crops', () => {
    const q = small((p) => { p.options[0].card!.image = 'crop:sheet/one'; p.options[1].card!.hover = { visual: 'edi_99_table', layer: 'eyes' } })
    const m = { quests: [quest99(), q], visuals: visuals99() }
    expect(visualFiles(m)).toContain('graphics/sagalib96/cards/edi96cg_back.png')
    expect(visualUsers(m, 'edi_99_table').some((u) => u.how === "a card's hover")).toBe(true)
    const uses = cropUses(m, 'sheet', 'one', [200, 300])
    expect(uses.length).toBe(1)
    expect(uses[0].visual).toBe('cd_t_offer_cards')
  })
  it('a runtime set writes crops as the resolver gives them', () => {
    const q = small((p) => { p.options[0].card!.image = 'crop:sheet/one' })
    expect(runtimeCardSet(q, node(q, 'offer'), (o) => o.id, (r) => r.replace('crop:', 'view:'))!.cards[0].image).toBe('view:sheet/one')
  })
})

describe('the flags registry and a reveal', () => {
  it("counts the reveal's _value, _title and _result as set by SagaLib (no \"read but nothing sets it\" for + Branch on the result)", async () => {
    const { buildRegistry, flagProblems } = await import('../src/shared/flags')
    const { emptyModel } = await import('../src/shared/serialize')
    const m = emptyModel('edi_')
    m.quests.push(quest99())
    const reg = buildRegistry(m, [])
    const e = reg.get('$global.edi_99_result')
    expect(e?.readBy.length).toBeGreaterThan(0)
    expect(e?.setBy.some((u) => /face-down card/.test(u.detail))).toBe(true)
    expect(flagProblems(reg, 'edi_').some((p) => p.message.includes('edi_99_result'))).toBe(false)
  })
})
