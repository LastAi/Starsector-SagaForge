// #97 (user, 2026-12-01): every visual has a Default preview scenario; a parent starts from its inner visuals' Defaults.
import { describe, expect, it } from 'vitest'
import { DEFAULT_SCENARIO, defaultOf, ensureDefault, fillNewKeys, innerSamples, readSet, withDefaultScenarios } from '../src/shared/visdefaults'
import type { VisualDef } from '../src/shared/visuals'
import type { ModModel } from '../src/shared/serialize'

const seat = (): VisualDef => ({
  id: 'seat', format: 'free', width: 240, height: 230,
  layers: [{ id: 'name', type: 'text', text: '{$arg.name}' }, { id: 'chips', type: 'text', text: '{$arg.chips} chips' }, { id: 'tick', type: 'text', text: '{$global.tick}' }],
  preview: { scenarios: [{ name: DEFAULT_SCENARIO, values: { '$arg.name': 'Mara', '$arg.chips': 930, '$global.tick': 3 } }] }
} as VisualDef)
const table = (args: Record<string, string> = {}): VisualDef => ({ id: 'table', layers: [{ id: 'n1', type: 'visual', visual: 'seat', args }] } as VisualDef)

describe('Default preview scenarios', () => {
  it('a parent gets the inner Default through its args; direct memory reads pass through', () => {
    const s = seat()
    const find = (id: string) => (id === 'seat' ? s : undefined)
    expect(innerSamples(table({ name: '$global.n1_name', chips: '$global.n1_chips', side: 'left' }), find)).toEqual({ '$global.n1_name': 'Mara', '$global.n1_chips': 930, '$global.tick': 3 })
  })

  it('ensureDefault makes one first, from the old first scenario over samples, and moves a misplaced one', () => {
    const t = table({ name: '$global.n1_name' })
    t.preview = { scenarios: [{ name: 'The flop', values: { '$global.n1_name': 'Ravi' } }] }
    const s = seat()
    expect(ensureDefault(t, (id) => (id === 'seat' ? s : undefined), {})).toBe(true)
    expect(t.preview.scenarios.map((x) => x.name)).toEqual([DEFAULT_SCENARIO, 'The flop'])
    expect(defaultOf(t)).toEqual({ '$global.n1_name': 'Ravi', '$global.tick': 3 })
    expect(ensureDefault(t, () => undefined, {})).toBe(false)
    const u = { id: 'u', preview: { scenarios: [{ name: 'A', values: {} }, { name: DEFAULT_SCENARIO, values: { x: 1 } }] } } as unknown as VisualDef
    ensureDefault(u, () => undefined, {})
    expect(u.preview!.scenarios.map((x) => x.name)).toEqual([DEFAULT_SCENARIO, 'A'])
  })

  it('withDefaultScenarios does inner visuals first, so a parent listed before them still starts from them', () => {
    const s = seat(); delete s.preview
    const m = { visuals: [table({ chips: '$global.n1_chips' }), s] } as unknown as ModModel
    withDefaultScenarios(m)
    expect(defaultOf(m.visuals![1])!['$arg.chips']).toBe(1)
    expect(defaultOf(m.visuals![0])!['$global.n1_chips']).toBe(1)
  })

  it('fillNewKeys fills only keys the edit made the visual read, never ones the author cleared', () => {
    const s = seat()
    const t = table()
    const find = (id: string) => (id === 'seat' ? s : undefined)
    ensureDefault(t, find, {})
    delete t.preview!.scenarios[0].values['$global.tick'] // cleared by the author
    const before = readSet(t, find)
    ;(t.layers![0] as { args?: Record<string, string> }).args = { name: '$global.n1_name' }
    fillNewKeys(t, find, before, {})
    expect(defaultOf(t)).toEqual({ '$global.n1_name': 'Mara' })
  })
})
