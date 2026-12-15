// #97 the clock (user, 2026-12-02): pivots, turn and grow from memory, dial hands, faces at an angle.
// The same cases as SagaLib's PoseTests, plus the preview's live state and the checks.
import { describe, expect, it } from 'vitest'
import { aim, handTurn, planeFrom, planeMatrix, wrap180 } from '../src/shared/pose'
import { LiveVisual, layerDynamic } from '../src/shared/visplay'
import { mapMemory } from '../src/shared/vislive'
import { cropUses } from '../src/shared/cropuses'
import { isPosed, type VisualDef } from '../src/shared/visuals'

describe('pose maths (SagaLib core/Pose)', () => {
  it('turns go their way', () => {
    expect(wrap180(190)).toBe(-170)
    expect(wrap180(-180)).toBe(180)
    expect(aim(10, 350, 'short')).toBe(-10)
    expect(aim(10, 350, 'counter')).toBe(350)
    expect(aim(10, 350, 'clockwise')).toBe(-10)
    expect(aim(0, 10, 'clockwise')).toBe(-350)
    expect(aim(5, 365, 'clockwise')).toBe(5)
    expect(aim(-10, -370, 'exact')).toBe(-370)
  })

  it('hands read the dial', () => {
    expect(handTurn(3, 12, 0, 360, 0)).toBe(-90)
    expect(handTurn(0, 12, 0, 360, 180)).toBe(180)
    expect(handTurn(3, 12, 0, 360, 180)).toBe(90)
    expect(handTurn(15, 12, 0, 360, 0)).toBe(handTurn(3, 12, 0, 360, 0) - 360)
    expect(handTurn(-5, 100, -120, 240, 0)).toBe(120)
    expect(handTurn(150, 100, -120, 240, 0)).toBe(-120)
    expect(handTurn(5, 0, 0, 360, 0) + 0).toBe(0)
  })

  it('a plane lays a flat hand on the face', () => {
    const m = planeMatrix([0, -100], [50, 0])!
    const at = (x: number, y: number) => [m[0] * x + m[2] * y, m[1] * x + m[3] * y].map((n) => Math.round(n * 1000) / 1000 + 0)
    expect(at(0, -80)).toEqual([0, -80])
    expect(at(80, 0)).toEqual([40, 0])
    expect(planeMatrix([0, 0], [50, 0])).toBeNull()
    expect(planeMatrix([0, -100], [0, 50])).toBeNull()
    expect(planeFrom([100, 100], [92, -50], [210, 120])).toEqual({ up: [-8, -150], right: [110, 20] })
  })
})

describe('posed layers in the preview (SagaLib VisualState.refreshPose)', () => {
  const clock = (extra: Partial<NonNullable<VisualDef['layers']>[number]> = {}): VisualDef => ({
    id: 'clock', format: 'portrait', image: 'a/b.png',
    layers: [{ id: 'hour', type: 'hand', image: 'a/hand.png', value: '$global.hour', max: 12, points: 180, origin: [0.5, 0.12], ...extra }]
  })

  it('a hand starts at its value, then glides to a new one the short way', () => {
    const v = new LiveVisual(clock(), () => undefined)
    v.refresh(mapMemory({ '$global.hour': 3 }), true)
    const l = v.layers[0]
    expect(isPosed(l.def) && layerDynamic(l.def)).toBe(true)
    expect(v.angleNow(l)).toBe(90)
    // 3 → 11: the short way is back through 12 (counter-clockwise on the dial: the angle grows)
    v.refresh(mapMemory({ '$global.hour': 11 }), false)
    expect(l.angTo).toBe(90 + 120)
    v.tick(0.2)
    expect(v.angleNow(l)).toBeGreaterThan(90)
    expect(v.busy()).toBe(true)
    v.tick(0.3)
    expect(v.angleNow(l)).toBe(210)
  })

  it('clockwise always goes forward', () => {
    const v = new LiveVisual(clock({ turnWay: 'clockwise' }), () => undefined)
    v.refresh(mapMemory({ '$global.hour': 3 }), true)
    v.refresh(mapMemory({ '$global.hour': 11 }), false)
    // 3 → 11 clockwise: 8 hours forward = 240 degrees clockwise (the angle falls)
    expect(v.layers[0].angTo).toBe(90 - 240)
  })

  it('turn and grow read memory; no ease jumps', () => {
    const v = new LiveVisual({ id: 'g', layers: [{ image: 'a/g.png', rotation: 10, turn: '$global.t', grow: '{$global.s}', ease: 0 }] }, () => undefined)
    v.refresh(mapMemory({ '$global.t': 20, '$global.s': 2 }), true)
    expect([v.angleNow(v.layers[0]), v.growNow(v.layers[0])]).toEqual([30, 2])
    v.refresh(mapMemory({ '$global.t': 50, '$global.s': 'x' }), false)
    expect([v.angleNow(v.layers[0]), v.growNow(v.layers[0])]).toEqual([60, 1])
  })
})

describe('crop uses count the Default grow', () => {
  it('a grow of 2 in Default draws it twice as large', () => {
    const v: VisualDef = { id: 'v', preview: { scenarios: [{ name: 'Default', values: { '$global.s': 2 } }] }, layers: [{ image: 'crop:o/c', width: 50, height: 40, grow: '$global.s' }] }
    expect(cropUses({ visuals: [v] }, 'o', 'c', [100, 80])[0].drawn).toEqual([100, 80])
  })
})
