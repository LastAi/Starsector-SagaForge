// The preview's port of SagaLib's VisualState: changes, delays, gauge glides, reactions, nested
// visuals with args (the monster battle's setups, played in game 2026-12-01).
import { describe, it, expect } from 'vitest'
import { LiveVisual, changeAt, glide, layerDynamic, reactionsAt } from '../src/shared/visplay'
import { mapMemory } from '../src/shared/vislive'
import type { VisualDef } from '../src/shared/visuals'

const status: VisualDef = {
  id: 'b_status', format: 'free', width: 300, height: 92, layers: [
    { id: 'name', type: 'text', text: '{$arg.name}' },
    { id: 'hp', type: 'bar', value: '$arg.hp', max: '$arg.hp_max', change: { seconds: 0.6, delay: '$arg.delay' } }
  ]
}
const arena: VisualDef = {
  id: 'b_arena', format: 'banner', height: 300, image: 'a.png', layers: [
    { id: 'enemy', image: 'f.png', show: ['$global.e_hp > 0'], change: { type: 'fade', seconds: 0.8, delay: 0.6 },
      react: [{ type: 'enter', to: '$global.battle_no', first: true, from: [0.45, 0] }, { type: 'shake', to: '$global.e_hits', delay: 0.25 }] },
    { id: 'pop', type: 'text', text: '{$global.e_dmg}', change: { type: 'none' }, react: { type: 'pop', to: '$global.e_pops', delay: 0.25, amount: 40 } },
    { id: 'st', type: 'visual', visual: 'b_status', args: { name: '$global.e_name', hp: '$global.e_hp', hp_max: 80, delay: 0.25 } },
    { id: 'ghost', type: 'visual', visual: 'nowhere' },
    { id: 'still', image: 'x.png' }
  ]
}
const find = (id: string) => [status, arena].find((v) => v.id === id)

describe('the live state (SagaLib VisualState)', () => {
  it('knows which layers follow memory', () => {
    expect(arena.layers!.map(layerDynamic)).toEqual([true, true, true, true, false])
  })

  it('a first look: no transitions, entrances play, texts and args filled, gauges set', () => {
    const vals: Record<string, string | number> = { '$global.e_hp': 70, '$global.battle_no': 1, '$global.e_name': 'Wild Capelet', '$global.e_hits': 0, '$global.e_pops': 0, '$global.e_dmg': '' }
    const lv = new LiveVisual(arena, find)
    lv.refresh(mapMemory(vals), true)
    const [enemy, pop, st, ghost] = lv.layers
    expect(enemy.hidden).toBe(false)
    expect(enemy.since).toBe(-1)
    expect(enemy.reactSince).toEqual([0, -1])
    expect(reactionsAt(enemy, 0.0, { w: 990, h: 300 }, 1).alpha).toBe(0)
    expect(reactionsAt(pop, 0.0, { w: 990, h: 300 }, 1).hidden).toBe(true)
    expect(st.child!.layers[0].text).toBe('Wild Capelet')
    expect(st.child!.gaugeNow(st.child!.layers[1])).toBe(70)
    expect(st.child!.layers[1].gaugeMax).toBe(80)
    expect(ghost.child).toBeNull()
    expect(ghost.problem).toContain("doesn't exist")
  })

  it('a hit: reactions and the bar wait their delays, the pop plays, then the enemy faints after 0.6 s', () => {
    const vals: Record<string, string | number> = { '$global.e_hp': 70, '$global.battle_no': 1, '$global.e_name': 'W', '$global.e_hits': 0, '$global.e_pops': 0, '$global.e_dmg': '' }
    const lv = new LiveVisual(arena, find)
    lv.refresh(mapMemory(vals), true)
    lv.tick(1)
    Object.assign(vals, { '$global.e_hp': 52, '$global.e_hits': 1, '$global.e_pops': 1, '$global.e_dmg': '-18' })
    lv.refresh(mapMemory(vals), false)
    const [enemy, pop, st] = lv.layers
    expect(enemy.reactSince[1]).toBeCloseTo(1.25)
    expect(pop.text).toBe('-18')
    expect(reactionsAt(pop, 1.1, { w: 990, h: 300 }, 1).hidden).toBe(true)
    const r = reactionsAt(pop, 1.5, { w: 990, h: 300 }, 1)
    expect(r.hidden).toBe(false)
    expect(r.dy).toBeLessThan(0)
    const bar = st.child!.layers[1]
    expect(bar.gaugeSince).toBeCloseTo(1.25)
    expect(st.child!.gaugeNow(bar)).toBe(70)
    st.child!.tick(1)
    expect(st.child!.gaugeNow(bar)).toBe(52)
    // fainting: hidden, the change starts 0.6 s later
    vals['$global.e_hp'] = 0
    lv.refresh(mapMemory(vals), false)
    expect(lv.layers[0].hidden).toBe(true)
    expect(lv.layers[0].prevHidden).toBe(false)
    expect(lv.layers[0].since).toBeCloseTo(lv.time + 0.6)
  })

  it('transitions and glides match SagaLib', () => {
    expect(changeAt('flip', 0.25)).toEqual([1, 0.5, 0, 0, 0])
    expect(changeAt('flip', 0.75)).toEqual([0, 0, 1, 0.5, 0])
    expect(changeAt('fade', 0.5)).toEqual([0.5, 1, 0.5, 1, 0])
    expect(changeAt('none', 0)).toEqual([0, 1, 1, 1, 0])
    expect(glide(0, 10, -1, 1)).toBe(0)
    expect(glide(0, 10, 0.5, 1)).toBe(5)
    expect(glide(0, 10, 2, 1)).toBe(10)
  })

  it('a visual inside itself is refused', () => {
    const loop: VisualDef = { id: 'l1', format: 'free', width: 9, height: 9, layers: [{ type: 'visual', visual: 'l1' }] }
    const lv = new LiveVisual(loop, (id) => (id === 'l1' ? loop : undefined))
    expect(lv.layers[0].child).toBeNull()
    expect(lv.layers[0].problem).toContain('inside itself')
  })
})
