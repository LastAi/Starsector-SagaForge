// #98 (S2): a Dialog node's presentation: layouts (SF_Layout), the AddText rule, clearing, the drawer,
// option colours and tooltip pictures, prompt text, sliders; the checks; Play's engine; the
// game's backslash escapes in rule lines.
import { describe, it, expect } from 'vitest'
import { newQuest, newNode } from '../src/shared/quest'
import { compileQuest, nodeRuleId, visualLines } from '../src/shared/export/questrules'
import { compileRules, Engine, newContext } from '../src/shared/rules/engine'
import { quoteArg, tokenize } from '../src/shared/rules/parse'
import { tokenizeRules, detokenizeRows } from '../src/shared/export/texttokens'
import { changesTextWidth, layoutLines, optionRoom, textGeometry } from '../src/shared/layouts'
import { presentationProblems } from '../src/shared/checks/presentation'
import type { DialogNode, QuestPlan } from '../src/shared/model'
import type { VisualDef } from '../src/shared/visuals'

/** offer --wide--> page (its own layout) --back--> offer; offer --leave--> menu. */
function conv(fn?: (offer: DialogNode, page: DialogNode, q: QuestPlan) => void): QuestPlan {
  const q = newQuest('lay_t', 'Layouts', 'dialog')
  q.start = { kind: 'option', trigger: 'PopulateOptions', conditions: ['$id == lay_station'], optionText: 'Layouts' }
  const offer = q.nodes.find((n) => n.id === 'offer') as DialogNode
  offer.text = '"Look," she says. The Kestrel waits.\n\nThe pay is 60,000 credits.'
  offer.highlights = ['Kestrel', '60,000']
  offer.options = [{ id: 'go', text: 'Read the letter' }, { id: 'leave', text: 'Leave', shortcut: 'ESC' }]
  const page = newNode('dialog', 'page', 300, 0) as DialogNode
  page.title = 'Letter'
  page.text = 'The letter says "come alone".\n\nIt is signed by Kestrel.'
  page.highlights = ['Kestrel']
  page.options = [{ id: 'back', text: 'Put it away' }]
  page.layout = { preset: 'wide' }
  const menu = newNode('link', 'menu', 300, 200)
  if (menu.type === 'link') menu.mode = 'menu'
  q.nodes.push(page, menu)
  q.edges.push({ id: 'e1', from: 'offer', handle: 'go', to: 'page' }, { id: 'e2', from: 'page', handle: 'back', to: 'offer' }, { id: 'e3', from: 'offer', handle: 'leave', to: 'menu' })
  fn?.(offer, page, q)
  return q
}
const compile = (q: QuestPlan, visuals?: VisualDef[]) => compileQuest(q, { sagalib: true, phrases: [], visuals })
const row = (c: ReturnType<typeof compile>, id: string) => c.rows.find((r) => r.id === id)!
const lines = (c: ReturnType<typeof compile>, id: string) => row(c, id).script.split('\n')

describe('layouts (SF_Layout)', () => {
  it('a wide node: the game\'s layout, the preset, then its text as AddText (quotes kept) with each paragraph\'s highlights', () => {
    const c = compile(conv())
    const r = row(c, nodeRuleId(conv(), 'page'))
    expect(r.text).toBe('')
    expect(lines(c, 'lay_t_page')).toEqual([
      'SF_Layout default', 'SF_Layout wide',
      'AddText "The letter says \\"come alone\\"."',
      'AddText "It is signed by Kestrel."', 'SetTextHighlights "Kestrel"'
    ])
    expect(c.usesSagaLib).toBe(true)
  })
  it('the node it goes back to writes the game\'s layout and, in a quest where the width changes, its text after it too', () => {
    const c = compile(conv((o) => { o.visual = { kind: 'illustration', category: 'illustrations', key: 'space_bar' } }))
    const l = lines(c, 'lay_t_offer')
    expect(l.slice(0, 2)).toEqual(['SF_Layout default', 'ShowImageVisual space_bar'])
    expect(l).toContain('AddText "\\"Look,\\" she says. The Kestrel waits."')
    expect(l[l.indexOf('AddText "\\"Look,\\" she says. The Kestrel waits."') + 1]).toBe('SetTextHighlights "Kestrel"')
    expect(row(c, 'lay_t_offer').text).toBe('')
  })
  it('tall or cinema alone keep the text in the text column (no width changes in the quest)', () => {
    const c = compile(conv((_o, p) => { p.layout = { preset: 'tall' } }))
    expect(row(c, 'lay_t_page').text).toContain('come alone')
    expect(lines(c, 'lay_t_page')).toEqual(['SF_Layout default', 'SF_Layout tall', 'SetTextHighlights "Kestrel"'])
  })
  it('a font writes the text after it even without a width change; keep + font writes no default', () => {
    const c = compile(conv((_o, p) => { p.layout = { preset: 'keep', font: 'victor' } }))
    expect(lines(c, 'lay_t_page').slice(0, 2)).toEqual(['SF_Layout font victor', 'AddText "The letter says \\"come alone\\"."'])
  })
  it('custom: whole layout from the default, sizes as words, the picture hidden', () => {
    expect(layoutLines({ preset: 'custom', text: { w: 'more200', h: 'base' }, picture: 'hide' })).toEqual(['SF_Layout text more200 base', 'SF_Layout novisual'])
    expect(layoutLines({ preset: 'custom', text: { w: '700', h: 'x1.2', x: 'more100', y: '-20' } })).toEqual(['SF_Layout text 700 x1.2 more100 -20'])
    expect(changesTextWidth({ preset: 'custom', text: { w: 'base' } })).toBe(false)
    expect(changesTextWidth({ preset: 'custom', text: { w: 'more200' } })).toBe(true)
    expect(textGeometry({ preset: 'wide' })).toMatchObject({ w: 990, dx: 0, picture: false })
    expect(textGeometry({ preset: 'tall' })).toMatchObject({ h: 550, dy: -150 })
  })
  it('the way out: the game\'s layout before going back to the menu (other mods\' markets look as their mod made them)', () => {
    const c = compile(conv())
    expect(lines(c, 'lay_t_leave_go')).toEqual(['SF_ClearText all', 'SF_Layout default', 'SF_BackToMenu'])
    // a last page (no options) after a layout gets a Continue of its own, so its text is read before
    // it is cleared and the menu comes back (in game #98, 19)
    const c2 = compile(conv((_o, p, q) => { p.options = []; q.edges = q.edges.filter((e) => e.from !== 'page') }))
    expect(lines(c2, 'lay_t_page')).not.toContain('SF_BackToMenu')
    expect(row(c2, 'lay_t_page').options).toBe('1:lay_t_page_continue:Continue')
    expect(lines(c2, 'lay_t_page_continue_go')).toEqual(['SF_ClearText all', 'SF_Layout default', 'SF_BackToMenu'])
  })
  it('a bar scene goes back to the bar with the layout put back, straight to the bar\'s options; a quest without layouts writes none', () => {
    const c = compile(conv((_o, p, q) => { q.start = { kind: 'barScene', conditions: [], optionText: 'A stranger', blurb: 'Someone waves.' }; p.options = []; q.edges = q.edges.filter((e) => e.from !== 'page') }))
    expect(lines(c, 'lay_t_page_continue_go')).toEqual(['SF_ClearText all', 'SF_Layout default', 'BarCMD returnFromEvent false'])
    // an option back to the bar after a layout: vanilla's way without a Continue page
    const viaOption = compile(conv((_o, _p, q) => { q.start = { kind: 'barScene', conditions: [], optionText: 'A stranger', blurb: 'Someone waves.' } }))
    expect(lines(viaOption, 'lay_t_leave_go').at(-1)).toBe('BarCMD returnFromEvent false')
    // without layouts the bar's Continue stays (the last text can be read)
    const plainBar = compile(conv((_o, p, q) => { delete p.layout; q.start = { kind: 'barScene', conditions: [], optionText: 'A stranger', blurb: 'Someone waves.' } }))
    expect(lines(plainBar, 'lay_t_leave_go')).toEqual(['BarCMD returnFromEvent true'])
    const plain = compile(conv((_o, p) => { delete p.layout }))
    expect(c.rows.length).toBeGreaterThan(0)
    expect(plain.rows.some((r) => r.script.includes('SF_Layout'))).toBe(false)
  })
  it('only nodes the dialog reaches after a layout reset it or write their text after it (Heliopolis: a font in another dialog of the quest changed nothing here)', () => {
    const c = compile(conv((o, p, q) => { o.visual = { kind: 'illustration', category: 'illustrations', key: 'space_bar' }; q.edges.find((e) => e.id === 'e2')!.to = 'menu' }))
    expect(lines(c, 'lay_t_offer')[0]).toBe('ShowImageVisual space_bar')
    expect(row(c, 'lay_t_offer').text).toContain('Kestrel waits')
    // the Link both reach is after the layout, so either way into it puts the game's back
    expect(lines(c, 'lay_t_back_go')).toEqual(['SF_ClearText all', 'SF_Layout default', 'SF_BackToMenu'])
    // a Wait starts a new dialog: what follows it isn't after the layout
    const w = compile(conv((_o, p, q) => {
      const wait = newNode('wait', 'later', 0, 0)
      const next = newNode('dialog', 'next', 0, 0) as DialogNode
      next.text = 'Later.'; next.visual = { kind: 'illustration', category: 'illustrations', key: 'space_bar' }
      q.nodes.push(wait, next)
      q.edges.find((e) => e.id === 'e2')!.to = 'later'
      q.edges.push({ id: 'e9', from: 'later', handle: 'next', to: 'next' })
      void p
    }))
    expect(lines(w, 'lay_t_next')[0]).toBe('ShowImageVisual space_bar')
  })
  it('the banner (bannerText wide) counts as a width change; a kept banner node keeps its text in the column', () => {
    const banner: VisualDef = { id: 'lay_banner', image: 'illustrations:space_bar', format: 'banner', height: 165, bannerText: 'wide' } as VisualDef
    const c = compile(conv((o, p) => { delete p.layout; p.visual = { kind: 'visual', visual: 'lay_banner' }; o.visual = { kind: 'keep' } }), [banner])
    // coming round again (page, offer, page) the banner's own layout is in force: the game's first
    expect(lines(c, 'lay_t_page').slice(0, 2)).toEqual(['SF_Layout default', 'SF_Visual lay_banner'])
    expect(lines(c, 'lay_t_page')).toContain('AddText "It is signed by Kestrel."')
    expect(row(c, 'lay_t_offer').text).toContain('Kestrel waits')
  })
  it('a banner after another banner puts the game\'s layout back first (in game #98, 3: "right" after "wide" stayed wide); the first banner writes none', () => {
    const wide: VisualDef = { id: 'lay_wide', image: 'illustrations:space_bar', format: 'banner', height: 165, bannerText: 'wide' } as VisualDef
    const right: VisualDef = { id: 'lay_right', image: 'illustrations:space_bar', format: 'banner', height: 165, bannerText: 'right' } as VisualDef
    const c = compile(conv((o, p, q) => {
      delete p.layout
      o.visual = { kind: 'visual', visual: 'lay_wide' }
      p.visual = { kind: 'visual', visual: 'lay_right' }
      q.edges.find((e) => e.id === 'e2')!.to = 'menu'
    }), [wide, right])
    expect(lines(c, 'lay_t_offer')[0]).toBe('SF_Visual lay_wide')
    expect(lines(c, 'lay_t_page').slice(0, 2)).toEqual(['SF_Layout default', 'SF_Visual lay_right'])
  })
})

describe('clearing the text', () => {
  it('keeps the node\'s own text (SF_ClearText) when it is in the text column, clears all when its text comes after', () => {
    const c = compile(conv((o, p) => { o.clearText = true; p.clearText = true; delete p.layout }))
    expect(lines(c, 'lay_t_offer')[0]).toBe('SF_ClearText')
    const c2 = compile(conv((_o, p) => { p.clearText = true }))
    expect(lines(c2, 'lay_t_page').slice(0, 4)).toEqual(['SF_ClearText all', 'SF_Layout default', 'SF_Layout wide', 'AddText "The letter says \\"come alone\\"."'])
  })
  it('an Action node\'s Clear the text', () => {
    const c = compile(conv((_o, _p, q) => { const a = newNode('action', 'wipe', 0, 0); if (a.type === 'action') a.ops = [{ op: 'clearText' }]; q.nodes.push(a); q.edges.find((e) => e.id === 'e1')!.to = 'wipe'; q.edges.push({ id: 'e4', from: 'wipe', handle: 'next', to: 'page' }) }))
    expect(lines(c, 'lay_t_wipe')[0]).toBe('SF_ClearText all')
  })
  it('Play: SF_ClearText keeps the last paragraph the game added (a rule\'s whole text), all clears it', () => {
    const e = new Engine(compileRules([
      { id: 'a', trigger: 'go', conditions: '', script: 'AddText "Earlier"', text: '', options: '', notes: '', sourceId: 't', file: 't', line: 1 },
      { id: 'b', trigger: 'go2', conditions: '', script: 'SF_ClearText', text: 'One.\n\nTwo.', options: '', notes: '', sourceId: 't', file: 't', line: 2 }
    ]), newContext())
    e.fireBest('go'); e.fireBest('go2')
    expect(e.view.paragraphs.map((p) => p.text)).toEqual(['One.', 'Two.'])
  })
})

describe('the drawer (More... / Back)', () => {
  const q = () => conv((o) => { o.options = [{ id: 'go', text: 'Read the letter' }, { id: 'ask', text: 'Ask about the weather', drawer: true }, { id: 'ask2', text: 'Ask about the dock', drawer: true }, { id: 'leave', text: 'Leave', shortcut: 'ESC' }] ; o.drawer = { more: 'More questions...' } })
  it('writes two option sets in plain rules', () => {
    const c = compile(q())
    expect(row(c, 'lay_t_offer').options).toBe('')
    expect(lines(c, 'lay_t_offer')).toContain('FireAll lay_t_offer_options')
    const opts = c.rows.filter((r) => r.trigger === 'lay_t_offer_options').map((r) => r.options)
    expect(opts).toEqual(['1:lay_t_go:Read the letter', '2:lay_t_leave:Leave', '3:lay_t_offer_more:More questions...'])
    expect(c.rows.filter((r) => r.trigger === 'lay_t_offer_drawer').map((r) => r.options)).toEqual(['1:lay_t_ask:Ask about the weather', '2:lay_t_ask2:Ask about the dock', '3:lay_t_offer_less:Back'])
    expect(lines(c, 'lay_t_offer_more_go')).toEqual(['FireAll lay_t_offer_drawer'])
    expect(row(c, 'lay_t_offer_oless').script).toBe('SetShortcut lay_t_offer_less "ESCAPE"')
    expect(row(c, 'lay_t_offer_omore').script).toBe('SetOptionColor lay_t_offer_more gray')
  })
  it('Play: More... opens the drawer, Back shows the first set again', () => {
    const qq = q()
    qq.edges.push({ id: 'e5', from: 'offer', handle: 'ask', to: 'menu' }, { id: 'e6', from: 'offer', handle: 'ask2', to: 'menu' })
    const c = compile(qq)
    const e = new Engine(compileRules(c.rows), newContext())
    e.ctx.memory.set('$id', 'lay_station')
    e.fireAll('PopulateOptions')
    e.select('lay_t_start')
    expect(e.view.options.map((o) => o.text)).toEqual(['Read the letter', 'Leave', 'More questions...'])
    e.select('lay_t_offer_more')
    expect(e.view.options.map((o) => o.text)).toEqual(['Ask about the weather', 'Ask about the dock', 'Back'])
    e.select('lay_t_offer_less')
    expect(e.view.options.map((o) => o.text)).toEqual(['Read the letter', 'Leave', 'More questions...'])
  })
})

describe('option colours, tooltip pictures, prompt, sliders', () => {
  it('writes SetOptionColor and SF_OptionPicture with the option; story options keep their colour', () => {
    const c = compile(conv((o) => { o.options[0].color = 'bad'; o.options[0].picture = { image: 'item:supplies', width: 64 }; o.options[1].color = 'gray'; o.options[1].story = { cost: 1 } }))
    const l = lines(c, 'lay_t_offer')
    expect(l).toContain('SetOptionColor lay_t_go bad')
    expect(l).toContain('SF_OptionPicture lay_t_go item:supplies 64')
    expect(l.some((x) => x.startsWith('SetOptionColor lay_t_leave'))).toBe(false)
  })
  it('a prompt on one node: the others and the way out set the game\'s back', () => {
    const c = compile(conv((o) => { o.prompt = 'Your answer is...' }))
    expect(lines(c, 'lay_t_offer')).toContain('SetPromptText "Your answer is..."')
    expect(lines(c, 'lay_t_page')).toContain('SetPromptText "You decide to..."')
    expect(lines(c, 'lay_t_leave_go')).toEqual(['SF_ClearText all', 'SF_Layout default', 'SetPromptText "You decide to..."', 'SF_BackToMenu'])
  })
  it('a slider after the options (in the rule that adds them, or a rule of its own with option rules); Play sets its key', () => {
    const c = compile(conv((o) => { o.selectors = [{ key: '$lay_t_crew', text: 'Crew to send', min: 1, max: 20 }] }))
    expect(lines(c, 'lay_t_offer')).toContain('AddSelector 3 $lay_t_crew "Crew to send" buttonText 1 20')
    const c2 = compile(conv((o) => { o.selectors = [{ key: '$lay_t_crew', text: 'Crew', min: 1, max: 20 }]; o.options[0].showIf = ['$global.x'] }))
    expect(row(c2, 'lay_t_offer_sliders').script).toBe('AddSelector 3 $lay_t_crew "Crew" buttonText 1 20')
    expect(row(c2, 'lay_t_offer_sliders').trigger).toBe('lay_t_offer_options')
    const e = new Engine(compileRules(c.rows), newContext())
    e.ctx.memory.set('$id', 'lay_station')
    e.fireAll('PopulateOptions')
    e.select('lay_t_start')
    expect(e.view.selectors).toMatchObject([{ key: '$lay_t_crew', min: 1, max: 20, value: 1 }])
    expect(e.get('$lay_t_crew')).toBe(1)
    e.select('lay_t_go')
    expect(e.view.selectors).toBeUndefined()
  })
  it('a slider above a chosen option: that node\'s options go 10, 20… and the slider takes the order before its option', () => {
    const c = compile(conv((o) => { o.selectors = [{ key: '$lay_t_crew', text: 'Crew', min: 1, max: 20, before: 'go' }] }))
    expect(row(c, 'lay_t_offer').options).toBe('10:lay_t_go:Read the letter\n20:lay_t_leave:Leave')
    expect(lines(c, 'lay_t_offer')).toContain('AddSelector 5 $lay_t_crew "Crew" buttonText 1 20')
    // with option rules (a show condition) the same orders
    const c2 = compile(conv((o) => { o.selectors = [{ key: '$lay_t_crew', text: 'Crew', min: 1, max: 20, before: 'leave' }]; o.options[0].showIf = ['$global.x'] }))
    expect(row(c2, 'lay_t_offer_sliders').script).toBe('AddSelector 15 $lay_t_crew "Crew" buttonText 1 20')
    expect(row(c2, 'lay_t_offer_o2').options).toBe('20:lay_t_leave:Leave')
    // Play keeps the order, so the preview draws it in its place
    const e = new Engine(compileRules(c.rows), newContext())
    e.ctx.memory.set('$id', 'lay_station')
    e.fireAll('PopulateOptions')
    e.select('lay_t_start')
    expect(e.view.selectors?.[0].order).toBe(5)
    expect(e.view.options[0].order).toBe(10)
  })
  it('room for options: 7 at 1280 x 800, Tall too (it grows upward since the in-game run), fewer with a custom panel growing down; a slider takes two', () => {
    expect(optionRoom(undefined).max).toBe(7)
    expect(optionRoom({ preset: 'tall' }).max).toBe(7)
    expect(optionRoom({ preset: 'custom', text: { h: 'more200' } }).max).toBe(3)
    const probs = compile(conv((_o, p) => { p.layout = { preset: 'custom', text: { h: 'more200' } }; p.options = Array.from({ length: 5 }, (_, i) => ({ id: `p${i}`, text: `P${i}` })) })).problems
    expect(probs.find((x) => x.key === 'optcount:lay_t:page')?.message).toContain('with this custom layout')
    const sl = compile(conv((o) => { o.options = Array.from({ length: 6 }, (_, i) => ({ id: `p${i}`, text: `P${i}` })); o.selectors = [{ key: '$x', text: 'X', min: 0, max: 5 }] })).problems
    expect(sl.find((x) => x.key === 'optcount:lay_t:offer')?.level).toBe('warning')
  })
})

describe('checks', () => {
  it('a node after a wider layout without clearing: a warning with the fix', () => {
    const p = presentationProblems(conv((o) => { o.visual = { kind: 'illustration', category: 'illustrations', key: 'space_bar' } }), { visuals: [] })
    const w = p.find((x) => x.key === 'widecut:lay_t:offer')
    expect(w?.fixes?.[0].action).toBe('clearTextOn')
    expect(presentationProblems(conv((o) => { o.visual = { kind: 'illustration', category: 'illustrations', key: 'space_bar' }; o.clearText = true }), { visuals: [] }).some((x) => x.key?.startsWith('widecut'))).toBe(false)
  })
  it('a layout hiding the node\'s picture; colours; a crop in a tooltip; slider keys; hand-written exits', () => {
    const p = presentationProblems(conv((o, pg) => {
      pg.visual = { kind: 'illustration', category: 'illustrations', key: 'space_bar' }
      o.options[0].color = '120,200,255'
      o.options[1].picture = { image: 'crop:bar/left' }
      o.selectors = [{ key: 'crew', text: 'Crew', min: 5, max: 5 }]
      pg.script = ['EndConversation']
    }), { visuals: [] })
    const keys = p.map((x) => x.key)
    expect(keys).toEqual(expect.arrayContaining(['layouthide:lay_t:page', 'optcolour:lay_t:offer:go', 'optpiccrop:lay_t:offer:leave', 'selkey:lay_t:offer:crew', 'selrange:lay_t:offer:crew', 'layoutexit:lay_t:page']))
  })
})

describe('Play: the engine', () => {
  const r = (id: string, trigger: string, script: string, text = '') => ({ id, trigger, conditions: '', script, text, options: '', notes: '', sourceId: 't', file: 't', line: 1 })
  it('SetTextHighlights marks the last paragraph the game added (vanilla highlightInLastPara)', () => {
    const e = new Engine(compileRules([r('a', 'go', 'AddText "Kestrel one"\nAddText "Kestrel two"\nSetTextHighlights "Kestrel"', 'Kestrel zero')]), newContext())
    e.fireBest('go')
    expect(e.view.paragraphs.map((p) => p.highlights.length)).toEqual([0, 0, 1])
  })
  it('SF_Layout, SetPromptText and SF_OptionPicture change the view', () => {
    const e = new Engine(compileRules([r('a', 'go', 'SF_Layout wide\nSF_Layout font victor\nSetPromptText "Choose."', 'x')]), newContext())
    e.fireBest('go')
    expect(e.view.layout).toEqual({ preset: 'wide', font: 'victor' })
    expect(e.view.prompt).toBe('Choose.')
    e.fireBest('go')
    const e2 = new Engine(compileRules([r('b', 'go', 'SF_Layout default\nSetPromptText "You decide to..."')]), newContext())
    e2.view.layout = { preset: 'wide' }; e2.view.prompt = 'x'
    e2.fireBest('go')
    expect(e2.view.layout).toBeUndefined()
    expect(e2.view.prompt).toBeUndefined()
  })
  it('SF_Visual keeps a visual already shown (its swaps too) unless restart', () => {
    const e = new Engine(compileRules([r('a', 'go', 'SF_Visual v'), r('b', 'restart', 'SF_Visual v restart')]), newContext(), { visualInfo: () => ({ format: 'standard', w: 480, h: 300 }) })
    e.fireBest('go')
    e.view.visualMods = { v: { layers: { a: 'hide' } } }
    e.fireBest('go')
    expect(e.view.visualMods?.v?.layers).toEqual({ a: 'hide' })
    e.fireBest('restart')
    expect(e.view.visualMods?.v).toBeUndefined()
    expect(visualLines({ kind: 'visual', visual: 'v' }, true)).toEqual(['SF_Visual v restart'])
  })
})

describe('the game\'s backslash escapes', () => {
  it('tokenize reads \\" as a quote, as Misc.tokenize; quoteArg writes it', () => {
    expect(tokenize('AddText "\\"Excellent. Thank you.\\"" good')).toEqual(['AddText', '"Excellent. Thank you."', 'good'])
    expect(tokenize(`AddText ${quoteArg('He said "go" \\ now')}`)).toEqual(['AddText', 'He said "go" \\ now'])
  })
  it('translation tokens keep the text without escapes and put them back', () => {
    const rows = [{ id: 'x', trigger: 't', conditions: '', script: `AddText ${quoteArg('"Hi," she says.')}`, text: '', options: '', notes: '', sourceId: 's', file: 'f', line: 1 }]
    const { rows: out, strings } = tokenizeRules(rows)
    expect(strings.x.a1).toBe('"Hi," she says.')
    expect(detokenizeRows(out, strings)[0].script).toBe(rows[0].script)
  })
})
