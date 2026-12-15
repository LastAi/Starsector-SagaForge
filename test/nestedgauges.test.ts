// SagaLib 1.5 nested visuals (a layer showing another visual, with args), the free format, and
// gauges (bars, icon rows): checks and export (2026-12-01).
import { describe, it, expect } from 'vitest'
import type { ImageOriginal } from '../src/shared/originals'
import { nestingProblems, runtimeVisual, visualCrops, type VisualDef } from '../src/shared/visuals'
import { cropResolver } from '../src/shared/optimize'
import { emptyModel, type ModModel } from '../src/shared/serialize'
import { visualProblems } from '../src/shared/checks/visuals'
import { testModState, type TestModDef } from './fixtures/testmod'
import type { GameIndex } from '../src/shared/api'
import type { CheckContext } from '../src/shared/checks'

const DEF: TestModDef = { id: 'NestMod', name: 'Nest Mod', prefix: 'nm_', version: '0.1.0', description: 'test', model: () => emptyModel('nm_') }
const index = { sources: [], factions: [], people: [], markets: [], systems: [], items: [], hulls: [], weapons: [], hullmods: [], industries: [], variants: [], codeSystems: [], places: [], illustrations: [] } as unknown as GameIndex
const icons: ImageOriginal = { id: 'nm_icons', file: 'sagaforge/originals/nm_icons.png', w: 64, h: 32, hash: 'h', credit: { own: true }, crops: [{ id: 'star', x: 0, y: 0, w: 32, h: 32 }, { id: 'star_empty', x: 32, y: 0, w: 32, h: 32 }] }
const model = (visuals: VisualDef[]): ModModel => ({ ...emptyModel('nm_'), originals: [icons], visuals })
const problems = (m: ModModel) => visualProblems({ model: m, index, defs: {} as never, loaded: testModState(DEF, m, {}), rules: null, styleChecks: false } as CheckContext)

const seat: VisualDef = { id: 'nm_seat', format: 'free', width: 300, height: 120, layers: [{ id: 'name', type: 'text', text: '{$arg.name}' }] }
const table: VisualDef = { id: 'nm_table', format: 'banner', height: 248, image: 'a/b.png', layers: [{ id: 'n1', type: 'visual', visual: 'nm_seat', width: 240, args: { name: '$global.nm_n1_name', stars: 4 } }] }

describe('nested visuals', () => {
  it('nesting problems match SagaLib: unknown, inside itself, too deep', () => {
    const badge: VisualDef = { id: 'nm_badge', format: 'free', width: 40, height: 40, layers: [{ type: 'visual', visual: 'nm_dot' }] }
    const dot: VisualDef = { id: 'nm_dot', format: 'free', width: 8, height: 8, image: 'a/dot.png' }
    const deep: VisualDef = { ...seat, layers: [...seat.layers!, { id: 'b', type: 'visual', visual: 'nm_badge' }] }
    const loop1: VisualDef = { id: 'nm_l1', format: 'free', width: 9, height: 9, layers: [{ type: 'visual', visual: 'nm_l2' }] }
    const loop2: VisualDef = { id: 'nm_l2', format: 'free', width: 9, height: 9, layers: [{ type: 'visual', visual: 'nm_l1' }] }
    const ghost: VisualDef = { id: 'nm_g', format: 'free', width: 9, height: 9, layers: [{ type: 'visual', visual: 'nm_nowhere' }] }
    const p = nestingProblems([table, deep, badge, dot, loop1, loop2, ghost]).map((x) => `${x.visual}: ${x.message}`)
    expect(p).toContain('nm_table: "nm_seat" nests deeper than 2 (a visual, one inside it, one inside that); what is too deep isn\'t drawn')
    expect(p.filter((x) => x.includes('inside itself'))).toHaveLength(2)
    expect(p.some((x) => x.startsWith('nm_g: shows visual "nm_nowhere"'))).toBe(true)
    expect(p.some((x) => x.startsWith('nm_seat') || x.startsWith('nm_badge'))).toBe(false)
  })

  it('Problems: a free visual shown on its own by a node, or without a size; a nested one is not "unused"', () => {
    const m = model([seat, table, { id: 'nm_nosize', format: 'free', image: 'a/b.png' }])
    const p = problems(m)
    expect(p.some((x) => x.key === 'visfree:nm_nosize')).toBe(true)
    expect(p.some((x) => x.key === 'visunused:nm_seat')).toBe(false)
    expect(p.some((x) => x.key === 'visunused:nm_table')).toBe(true)
  })

  it('preview values are the editor\'s: never exported', () => {
    const j = runtimeVisual({ ...table, preview: { scenarios: [{ name: 'Flop', values: { '$global.nm_n1_name': 'Mara' } }] } })
    expect(j).not.toHaveProperty('preview')
    expect(JSON.stringify(j)).not.toContain('Flop')
  })

  it('exports the layer with its args as written', () => {
    const j = runtimeVisual(table) as { layers: Record<string, unknown>[] }
    expect(j.layers[0]).toMatchObject({ id: 'n1', type: 'visual', visual: 'nm_seat', width: 240, args: { name: '$global.nm_n1_name', stars: 4 } })
    expect(runtimeVisual(seat)).toMatchObject({ format: 'free', width: 300, height: 120 })
  })
})

describe('gauges', () => {
  const card: VisualDef = {
    id: 'nm_card', format: 'free', width: 300, height: 450, image: 'a/b.png', layers: [
      { id: 'hp', type: 'bar', value: '$global.nm_hp', max: 100, shape: 'pill', border: 2, fillColor: [60, 90, 220], direction: 'left' },
      { id: 'stars', type: 'icons', value: '{$global.nm_stars}', max: 4, fillImage: 'crop:nm_icons/star', emptyImage: 'crop:nm_icons/star_empty' },
      { id: 'bad', type: 'bar', value: '$bad key', max: 'lots' },
      { id: 'many', type: 'icons', max: 50 }
    ]
  }

  it('Problems: bad values, too many icons; fill images are checked like any image', () => {
    const p = problems(model([{ ...card, layers: [...card.layers!, { id: 'gone', type: 'icons', fillImage: 'crop:nm_icons/nope' }] }]))
    expect(p.filter((x) => x.key?.startsWith('visgauge:nm_card:2')).map((x) => x.key)).toEqual(['visgauge:nm_card:2:value', 'visgauge:nm_card:2:max'])
    expect(p.some((x) => x.key === 'visicons:nm_card:3')).toBe(true)
    expect(p.some((x) => x.key === 'viscrop:nm_card:crop:nm_icons/nope')).toBe(true)
    expect(p.some((x) => x.key?.startsWith('vislayer:nm_card'))).toBe(false)
  })

  it('export writes fill images that are crops as views; the crops count as used', () => {
    const j = runtimeVisual(card, cropResolver([icons], undefined)) as { layers: Record<string, string>[] }
    expect(j.layers[1].fillImage).toMatch(/^graphics\/sagaforge\/nm_icons_[a-z0-9_]+\.png#/)
    expect(j.layers[1].emptyImage).toMatch(/#/)
    expect(j.layers[0]).toMatchObject({ type: 'bar', value: '$global.nm_hp', max: 100, shape: 'pill' })
    expect(visualCrops({ visuals: [card] }).map((c) => c.crop)).toEqual(['star', 'star_empty'])
  })
})
