// The preview's ports of SagaLib 1.5 (core/Tokens, ShowIf, ArgMemory, FontPick, Gauge): the same
// expectations as SagaLib's PresentationTests, so the preview reads and draws what the game does.
import { describe, it, expect } from 'vitest'
import { argMemory, fillTokens, formatValue, keysRead, liveNumber, mapMemory, pickFont, reactValue, showAll, showOne } from '../src/shared/vislive'
import { area2, gaugeFraction, gaugeOutline, iconFills, offsetOutline } from '../src/shared/gauge'
import { GAUGE_SHAPES, type VisualDef } from '../src/shared/visuals'

describe('memory in visuals (SagaLib Tokens, ShowIf, ArgMemory)', () => {
  const m = mapMemory({ '$global.pot': 12345.6, '$global.who': 'Felix', '$share': 0.25, '$global.n1_chips': 990, '$global.n1_name': 'Mara', '$global.dealt': true, '$global.money': 500 })

  it('fills tokens with formats; unset is empty', () => {
    expect(fillTokens('pot: {$global.pot:number}', m)).toBe('pot: 12,346')
    expect(fillTokens('{$global.pot:credits}', m)).toBe('12,346¢')
    expect(fillTokens('{$global.who:upper} has {$share:percent}', m)).toBe('FELIX has 25%')
    expect(fillTokens('bet: {$global.bet}', m)).toBe('bet: ')
    expect(formatValue(-1500, 'number')).toBe('-1,500')
    expect(formatValue(2, undefined)).toBe('2')
  })

  it('show conditions: $key, !$key, comparisons, another $key', () => {
    expect(showAll(['$global.dealt', '$global.money < 1000'], m)).toBe(true)
    expect(showOne('!$global.dealt', m)).toBe(false)
    expect(showOne('$global.n1_name == Mara', m)).toBe(true)
    expect(showOne('$global.money >= $global.n1_chips', m)).toBe(false)
    expect(showOne('$a or $b', m)).toBe(false)
  })

  it('args read through to the parent, fill tokens, or are literals; nested args pass on', () => {
    const a = argMemory(m, { chips: '$global.n1_chips', title: 'Seat of {$global.n1_name}', stars: 4, folded: 'false' })
    expect(a.get('$arg.chips')).toBe(990)
    expect(a.get('$arg.title')).toBe('Seat of Mara')
    expect(a.get('$arg.stars')).toBe(4)
    expect(a.get('$arg.folded')).toBe(false)
    expect(a.get('$arg.nothing')).toBeUndefined()
    expect(a.get('$global.n1_name')).toBe('Mara')
    expect(fillTokens('{$arg.chips:int} chips', a)).toBe('990 chips')
    expect(showAll(['$arg.stars >= 3', '!$arg.folded'], a)).toBe(true)
    expect(argMemory(a, { money: '$arg.chips' }).get('$arg.money')).toBe(990)
  })

  it('gauge values and delays; reaction triggers', () => {
    expect(liveNumber('$global.money', m)).toBe(500)
    expect(liveNumber('{$global.money}', m)).toBe(500)
    expect(liveNumber(0.9, m)).toBe(0.9)
    expect(liveNumber('$global.who', m)).toBeNaN()
    expect(reactValue('$global.money', m)).toBe('500')
    expect(reactValue('{$global.who}!', m)).toBe('Felix!')
  })

  it('fonts: the nearest file, bold where the key has one, scaled to the size', () => {
    expect(pickFont('insignia', 30, false)).toEqual({ path: 'graphics/fonts/insignia25LTaa.fnt', fileSize: 25, scale: 1.2 })
    expect(pickFont('orbitron', 24, true).path).toBe('graphics/fonts/orbitron24aabold.fnt')
    expect(pickFont('victor', 16, true).path).toBe('graphics/fonts/victor16.fnt')
    expect(pickFont('insignia', 19, false).path).toBe('graphics/fonts/insignia21LTaa.fnt')
    expect(pickFont('graphics/fonts/my.fnt', 20, false)).toEqual({ path: 'graphics/fonts/my.fnt', fileSize: 20, scale: 1 })
  })

  it('lists what a visual reads, args apart', () => {
    const v: VisualDef = {
      id: 'x_seat', format: 'free', width: 300, height: 100, layers: [
        { id: 'name', type: 'text', text: '{$arg.name} ({$global.pot:number})' },
        { id: 'hp', type: 'bar', value: '$arg.hp', max: 100, change: { delay: '$arg.delay' } },
        { id: 'c1', image: 'set:deck/{$arg.card}', show: ['$global.dealt', '$arg.side == left'], react: { type: 'shake', to: '$global.hits' } },
        { id: 'inner', type: 'visual', visual: 'x_badge', args: { n: '$global.n1_name', t: 'Hi {$global.who}', k: 3 } }
      ]
    }
    const r = keysRead(v)
    expect(r.filter((x) => !x.arg).map((x) => x.key)).toEqual(['$global.dealt', '$global.hits', '$global.n1_name', '$global.pot', '$global.who'])
    expect(r.filter((x) => x.arg).map((x) => x.key)).toEqual(['$arg.card', '$arg.delay', '$arg.hp', '$arg.name', '$arg.side'])
    expect(r.find((x) => x.key === '$global.hits')!.where).toEqual(['layer c1 (shake)'])
  })
})

describe('gauges (SagaLib core/Gauge)', () => {
  const polyArea = (p: number[]) => area2(p) / 2
  it('every shape is counter-clockwise and inside its box', () => {
    for (const s of GAUGE_SHAPES) {
      const o = gaugeOutline(s, 40, 30)
      expect(polyArea(o), s).toBeGreaterThan(0)
      for (let i = 0; i < o.length; i += 2) { expect(Math.abs(o[i])).toBeLessThanOrEqual(20.01); expect(Math.abs(o[i + 1])).toBeLessThanOrEqual(15.01) }
    }
  })
  it('a border insets evenly; a 3 px border on a small heart or star stays clean', () => {
    const r = gaugeOutline('rect', 40, 30)
    expect(polyArea(offsetOutline(r, -2))).toBeCloseTo(36 * 26, 3)
    expect(polyArea(offsetOutline(r, 1))).toBeCloseTo(42 * 32, 3)
    for (const s of ['heart', 'star']) expect(polyArea(offsetOutline(gaugeOutline(s, 27, 25), -3)), s).toBeGreaterThan(0)
  })
  it('fills', () => {
    expect(iconFills(3.5, 5)).toEqual([1, 1, 1, 0.5, 0])
    expect(gaugeFraction(25, 100)).toBe(0.25)
    expect(gaugeFraction(150, 100)).toBe(1)
    expect(gaugeFraction(5, 0)).toBe(0)
  })
})
