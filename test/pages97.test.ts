// #97 M6: a dialog node's options in pages (SagaLib 1.5 SF_Pages): export, the option-count checks
// (in game #96: past 7 the list scrolls under vanilla's fade, the 10th option shows "null."), Play.
import { describe, it, expect } from 'vitest'
import { pluginConversation } from './fixtures/seventynine'
import { compileQuest, nodeRuleId, pagePlan } from '../src/shared/export/questrules'
import { parsePagesArgs, showPage, turnPage, newSimState } from '../src/shared/play'
import { compileRules, Engine, newContext } from '../src/shared/rules/engine'
import type { DialogNode, QuestPlan } from '../src/shared/model'

const offerOf = (q: QuestPlan) => q.nodes.find((n) => n.id === 'offer') as DialogNode
const compiled = (fn: (n: DialogNode) => void) => { const q = pluginConversation(); fn(offerOf(q)); return { q, c: compileQuest(q, { sagalib: true, phrases: [] }) } }

describe('options in pages', () => {
  it('exports SF_Pages with every option, the "always" ones last and Esc as escape; no options column', () => {
    const { q, c } = compiled((n) => { n.pages = { perPage: 4, always: ['leave'] } })
    const row = c.rows.find((r) => r.id === nodeRuleId(q, 'offer'))!
    expect(row.options).toBe('')
    const line = row.script.split('\n').find((l) => l.startsWith('SF_Pages'))!
    expect(line.startsWith('SF_Pages 4 "(a) Flip a coin')).toBe(true)
    expect(line).toMatch(/ always "Leave" pga_test_leave escape pga_test_leave$/)
    expect(line.match(/pga_test_/g)!.length).toBe(8)
  })
  it('refuses options with conditions (pages list them all) and warns about what pages drop', () => {
    const a = compiled((n) => { n.pages = {}; n.options[1].showIf = ['$global.x'] }).c.problems
    expect(a.some((p) => p.key === 'pagescond:pga_test:offer' && p.level === 'error')).toBe(true)
    const b = compiled((n) => { n.pages = {}; n.options[0].tooltip = 'hi' }).c.problems
    expect(b.find((p) => p.key === 'pageslost:pga_test:offer')?.message).toContain('"(a) Flip a coin')
  })
  it('counts: 7 a hint, 8–9 a warning, 10 and more an error; each offers pages; none with pages on', () => {
    const level = (n: number, pages = false) => compiled((d) => { while (d.options.length < n) d.options.push({ id: `x${d.options.length}`, text: `Extra ${d.options.length}` }); d.options.length = n; if (pages) d.pages = {} }).c.problems.find((p) => p.key === 'optcount:pga_test:offer')
    expect(level(6)).toBeUndefined()
    expect(level(7)?.level).toBe('info')
    expect(level(8)?.level).toBe('warning')
    expect(level(10)?.level).toBe('error')
    expect(level(10)?.fixes?.[0].action).toBe('pagesOn')
    expect(level(12, true)).toBeUndefined()
  })
  it('in game (user): 9 options, 4 on every page, 5 a page = one page with no Previous / Next: warned, and the page count checked', () => {
    const n = { options: Array.from({ length: 9 }, (_, i) => ({ id: `o${i}`, text: `O${i}` })), pages: { perPage: 5, always: ['o5', 'o6', 'o7', 'o8'] } } as unknown as DialogNode
    expect(pagePlan(n)).toMatchObject({ paged: 5, always: 4, turns: false, shown: 9 })
    n.pages!.always = ['o8']
    expect(pagePlan(n)).toMatchObject({ paged: 8, turns: true, shown: 8, pages: [['O0', 'O1', 'O2', 'O3', 'O4'], ['O5', 'O6', 'O7']] })
    const probs = (fn: (d: DialogNode) => void) => compiled((d) => { while (d.options.length < 9) d.options.push({ id: `x${d.options.length}`, text: `Extra ${d.options.length}` }); fn(d) }).c.problems
    const a = probs((d) => { d.pages = { perPage: 5, always: d.options.slice(5).map((o) => o.id) } })
    expect(a.find((p) => p.key === 'pagesnone:pga_test:offer')?.level).toBe('warning')
    expect(a.find((p) => p.key === 'pagecount:pga_test:offer')?.level).toBe('warning')
    const b = probs((d) => { d.pages = { perPage: 3, always: ['leave'] } })
    expect(b.some((p) => /^page(snone|count):/.test(p.key ?? ''))).toBe(false)
    const c = probs((d) => { d.pages = { perPage: 7, always: ['leave'] } })
    expect(c.find((p) => p.key === 'pagecount:pga_test:offer')?.level).toBe('error')
  })
})

describe('Play: SF_Pages', () => {
  it('reads the line and turns pages as vanilla does', () => {
    const p = parsePagesArgs(['2', 'A', 'a', 'B', 'b', 'C', 'c', 'always', 'Leave', 'leave', 'escape', 'leave'])
    expect(p).toEqual({ per: 2, items: [{ text: 'A', id: 'a' }, { text: 'B', id: 'b' }, { text: 'C', id: 'c' }], always: [{ text: 'Leave', id: 'leave' }] })
    const e = new Engine(compileRules([]), newContext())
    const sim = newSimState()
    sim.pages = { ...p, page: 0 }
    showPage(e, sim)
    // both buttons always (the one that can't turn greyed out); a short page padded with blank spacers
    const shown = () => e.view.options.map((o) => `${o.text}${o.enabled ? '' : ' (off)'}`)
    expect(shown()).toEqual(['A', 'B', 'Previous page (off)', 'Next page', 'Leave'])
    turnPage(e, sim, '__sf_page|next')
    expect(shown()).toEqual(['C', ' (off)', 'Previous page', 'Next page (off)', 'Leave'])
  })
})

describe('Add to a number (SagaLib 1.5 SF_Add)', () => {
  it('exports SF_Add with its limits, needs SagaLib 1.5, counts as setting the key', async () => {
    const { addLine } = await import('../src/shared/export/questrules')
    const { usesAddOp } = await import('../src/shared/visuals')
    const { buildRegistry } = await import('../src/shared/flags')
    const { emptyModel } = await import('../src/shared/serialize')
    expect(addLine({ key: '$global.hp', by: '-2', min: '0', max: '$global.hp_max' })).toBe('SF_Add $global.hp -2 min 0 max $global.hp_max')
    expect(addLine({ key: '$global.n', by: '' })).toBe('SF_Add $global.n 1')
    // the chart's few words: a quest variable by its name
    const { addText } = await import('../src/shared/export/questrules')
    expect(addText({ key: '$global.edi_97_hearts', by: '2', min: '0', max: '5' }, 'edi_97')).toBe('hearts + 2 (0–5)')
    expect(addText({ key: '$global.hp', by: '-3', min: '0' }, 'edi_97')).toBe('$global.hp − 3 (≥ 0)')
    const q = pluginConversation()
    q.nodes.push({ id: 'hit', type: 'action', x: 0, y: 0, ops: [{ op: 'add', key: '$global.pga_hp', by: '-1', min: '0', max: '$global.pga_hp_max' }] })
    const m = emptyModel('pga_'); m.quests.push(q)
    expect(usesAddOp(m)).toBe(true)
    const rows = compileQuest(q, { sagalib: true, phrases: [] }).rows
    expect(rows.some((r) => r.script.includes('SF_Add $global.pga_hp -1 min 0 max $global.pga_hp_max'))).toBe(true)
    const reg = buildRegistry(m, [])
    expect(reg.get('$global.pga_hp')?.setBy.length).toBe(1)
    expect(reg.get('$global.pga_hp_max')?.readBy.length).toBe(1)
  })
  it('Play adds and keeps it between the limits, as core.AddOp', async () => {
    const { sagaHooks } = await import('../src/shared/play')
    const sim = newSimState()
    const e = new Engine(compileRules([]), newContext(), sagaHooks({ quests: [], phrases: new Map() }, sim))
    const run = (line: string) => e.hooks.command?.(e, line.split(' ')[0], line.split(' ').slice(1), null as never)
    e.set('$global.max', 5)
    run('SF_Add $global.hp 4 min 0 max $global.max'); expect(e.get('$global.hp')).toBe(4)
    run('SF_Add $global.hp 4 min 0 max $global.max'); expect(e.get('$global.hp')).toBe(5)
    run('SF_Add $global.hp -9 min 0'); expect(e.get('$global.hp')).toBe(0)
  })
})
