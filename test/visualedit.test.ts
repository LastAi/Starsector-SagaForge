// #97 milestone 2: editing layers in the Visuals preview (select, move with snapping, resize by a
// corner, turn by the handle) and the free format pick (2026-12-01).
import { describe, it, expect } from 'vitest'
import { applyPatch, condText, handleAt, handlesOf, hitAt, moved, parseCond, resized, toCanvas, toLocal, turnedTo } from '../src/renderer/src/visuals/edit'
import type { LayerHit } from '../src/renderer/src/visuals/draw'
import { applyPick, freedWidth, newVisual, pickOf, type VisualDef, type VisualLayer } from '../src/shared/visuals'

const box = { x: 0, y: 0, w: 480, h: 300 }
const hit = (r: { x: number; y: number; w: number; h: number }, rotation = 0, i = 0): LayerHit => ({ i, r, rotation, box, k: 1 })
const near = (a: number, b: number) => expect(Math.abs(a - b)).toBeLessThan(1e-6)

describe('hit-testing', () => {
  it('local and canvas frames are inverse, turned counter-clockwise like the game', () => {
    const h = hit({ x: 100, y: 100, w: 80, h: 40 }, 30)
    const p = { x: 150, y: 90 }
    const back = toCanvas(h, toLocal(h, p))
    near(back.x, p.x); near(back.y, p.y)
    // turned 90° counter-clockwise, the layer's top points left
    const top = toCanvas(hit({ x: 0, y: 0, w: 20, h: 20 }, 90), { x: 0, y: -10 })
    near(top.x, 0); near(top.y, 10)
  })
  it('picks the topmost layer under the point, turned layers by their turned shape', () => {
    const back = hit({ x: 0, y: 0, w: 480, h: 300 }, 0, 0), card = hit({ x: 200, y: 100, w: 100, h: 20 }, 90, 1)
    expect(hitAt([back, card], { x: 250, y: 110 })?.i).toBe(1)
    // a point beside the unturned card is outside the turned one (now 20 wide, 100 tall)
    expect(hitAt([back, card], { x: 290, y: 110 })?.i).toBe(0)
    expect(hitAt([back, card], { x: 250, y: 155 })?.i).toBe(1)
    expect(hitAt([card], { x: 10, y: 10 })).toBeNull()
  })
  it('handles: four corners and a turn handle above the top edge', () => {
    const h = hit({ x: 100, y: 100, w: 80, h: 40 })
    const hs = handlesOf(h)
    expect(hs.find((x) => x.id === 'nw')!.p).toEqual({ x: 100, y: 100 })
    expect(hs.find((x) => x.id === 'se')!.p).toEqual({ x: 180, y: 140 })
    expect(hs.find((x) => x.id === 'rotate')!.p).toEqual({ x: 140, y: 78 })
    expect(handleAt(h, { x: 181, y: 139 })).toBe('se')
    expect(handleAt(h, { x: 140, y: 120 })).toBe('move')
    expect(handleAt(h, { x: 300, y: 300 })).toBeNull()
  })
})

describe('moving', () => {
  const l: VisualLayer = { x: 0.3, y: 0.3 }
  const h = hit({ x: 124, y: 80, w: 40, h: 20 })
  it('writes x and y as fractions of the frame', () => {
    expect(moved(h, l, 48, 30, 0)).toEqual({ x: 0.4, y: 0.4 })
  })
  it('snaps an edge or the centre to the frame\'s edges and middle', () => {
    // the centre (144) is 96 short of the middle (240): a drag of 93 snaps to 96
    expect(moved(h, l, 93, 0, 6).x).toBe(0.5)
    // the left edge (124) to 0: a drag of −121 snaps to −124
    expect(moved(h, l, -121, 0, 6).x).toBe(0.0417)
    // Alt (no snapping) keeps the drag as it is
    expect(moved(h, l, 93, 0, 0).x).toBe(0.4938)
  })
})

describe('turning', () => {
  const h = hit({ x: 90, y: 90, w: 20, h: 20 })
  it('points the top at the handle: left is 90° counter-clockwise, right −90°', () => {
    expect(turnedTo(h, { x: 0, y: 100 }, false)).toEqual({ rotation: 90 })
    expect(turnedTo(h, { x: 200, y: 100 }, false)).toEqual({ rotation: -90 })
    expect(turnedTo(h, { x: 100, y: 0 }, false)).toEqual({ rotation: undefined })
  })
  it('snaps near 45° steps; Shift: 15° steps', () => {
    // 43° from up, to the left
    const a = (43 * Math.PI) / 180, p = { x: 100 - 50 * Math.sin(a), y: 100 - 50 * Math.cos(a) }
    expect(turnedTo(h, p, false)).toEqual({ rotation: 45 })
    const b = (35 * Math.PI) / 180, q = { x: 100 - 50 * Math.sin(b), y: 100 - 50 * Math.cos(b) }
    expect(turnedTo(h, q, false)).toEqual({ rotation: 35 })
    expect(turnedTo(h, q, true)).toEqual({ rotation: 30 })
  })
})

describe('resizing', () => {
  it('by a corner: the opposite corner stays, the shape is kept, the anchor follows', () => {
    const l: VisualLayer = { x: 0.5, y: 0.5, width: 100, height: 50 }
    const h = hit({ x: 190, y: 125, w: 100, h: 50 })
    const p = resized(h, l, 'se', { x: 390, y: 225 }, false)
    expect(p).toMatchObject({ width: 200, height: 100 })
    // the top-left stays at (190, 125): the centre moves to (290, 175)
    expect(p.x).toBe(0.6042); expect(p.y).toBe(0.5833)
  })
  it('Shift: free shape; sizes are the visual\'s own pixels (the preview\'s zoom and the scale taken out)', () => {
    const l: VisualLayer = { x: 0.5, y: 0.5, scale: 2 }
    const h: LayerHit = { i: 0, r: { x: 0, y: 0, w: 200, h: 100 }, rotation: 0, box, k: 2 }
    expect(resized(h, l, 'se', { x: 400, y: 100 }, true)).toMatchObject({ width: 100, height: 25 })
  })
  it('a turned layer: the opposite corner stays where it is on screen', () => {
    const l: VisualLayer = { x: 0.5, y: 0.5, width: 100, height: 50, rotation: 90 }
    const h = hit({ x: 190, y: 125, w: 100, h: 50 }, 90)
    const opp = toCanvas(h, { x: -50, y: -25 })
    const corner = toCanvas(h, { x: 200, y: 100 }, opp) // twice the size, from the opposite corner
    const p = resized(h, l, 'se', corner, false)
    expect(p).toMatchObject({ width: 200, height: 100 })
    const h2 = hit({ x: p.x! * 480 - 100, y: p.y! * 300 - 50, w: 200, h: 100 }, 90)
    const opp2 = toCanvas(h2, { x: -100, y: -50 })
    expect(Math.abs(opp2.x - opp.x)).toBeLessThan(0.5); expect(Math.abs(opp2.y - opp.y)).toBeLessThan(0.5)
  })
  it('icons per icon, bars as a whole, text only its width', () => {
    const h = hit({ x: 0, y: 0, w: 100, h: 20 })
    expect(resized(h, { type: 'icons', width: 20, height: 20 }, 'se', { x: 200, y: 40 }, false)).toMatchObject({ width: 40, height: 40 })
    expect(resized(h, { type: 'bar' }, 'se', { x: 150, y: 20 }, true)).toMatchObject({ width: 300, height: 16 })
    const t = resized(h, { type: 'text', size: 21 }, 'se', { x: 150, y: 80 }, false)
    expect(t.width).toBe(150); expect(t).not.toHaveProperty('height')
  })
  it('a patch removes what it sets to undefined', () => {
    const l: VisualLayer = { rotation: 30, x: 0.1 }
    applyPatch(l, { rotation: undefined, x: 0.2 })
    expect(l).toEqual({ x: 0.2 })
  })
})

describe('the free format', () => {
  it('is a pick: a new free visual is 300 × 300; switching keeps the size and drops the dialog-slot settings', () => {
    const n = newVisual('x_seat', 'Seat', 'free')
    expect(n).toMatchObject({ format: 'free', width: 300, height: 300 })
    expect(pickOf(n)?.id).toBe('free')
    const v: VisualDef = { id: 'x_v', format: 'square', width: 240, height: 150, image: 'a.png', align: 'outer', widenText: true, clearText: 'keep' }
    applyPick(v, 'free')
    expect(v).toEqual({ id: 'x_v', format: 'free', width: 240, height: 150, image: 'a.png' })
    expect(freedWidth(v)).toBe(0)
  })
})

describe('shows when', () => {
  it('reads and writes the three forms SagaLib takes', () => {
    expect(parseCond('$global.x')).toEqual({ key: '$global.x', op: 'set', value: '' })
    expect(parseCond('!$global.folded')).toEqual({ key: '$global.folded', op: 'unset', value: '' })
    expect(parseCond('$arg.stars >= 3')).toEqual({ key: '$arg.stars', op: '>=', value: '3' })
    expect(parseCond('$global.a==$global.b')).toEqual({ key: '$global.a', op: '==', value: '$global.b' })
    for (const s of ['$global.x', '!$global.folded', '$arg.stars >= 3']) expect(condText(parseCond(s))).toBe(s)
  })
})

describe('"change": "none" (the shorthand)', () => {
  it('a gauge jumps at once, as SagaLib does', async () => {
    const { LiveVisual } = await import('../src/shared/visplay')
    const v = { id: 'x_v', format: 'free', width: 100, height: 20, layers: [{ type: 'bar', value: '$global.hp', max: 100, change: 'none' }] } as unknown as VisualDef
    const live = new LiveVisual(v, () => undefined)
    live.refresh({ get: () => 80 }, true)
    live.refresh({ get: () => 20 }, false)
    expect(live.gaugeNow(live.layers[0])).toBe(20)
  })
})

describe('reaching past the edge', () => {
  it('measures at rest, turned corners included; a full-frame layer is meant to', async () => {
    const { overflowOf, overflowText } = await import('../src/renderer/src/visuals/edit')
    const inside = hit({ x: 10, y: 10, w: 50, h: 50 })
    expect(overflowOf(inside)).toBeNull()
    const off = hit({ x: 450, y: -6, w: 60, h: 40 })
    expect(overflowOf(off)).toEqual({ left: 0, right: 30, top: 6, bottom: 0 })
    expect(overflowText(overflowOf(off)!)).toBe('30 px past the right edge, 6 px past the top')
    // a square turned 45° near the corner: its corner pokes out though its box doesn't
    const turnedSq = hit({ x: 400, y: 10, w: 60, h: 60 }, 45)
    expect(overflowOf(turnedSq)!.top).toBeGreaterThan(1)
    // the parallax moved it, but at rest it is inside
    expect(overflowOf({ ...hit({ x: -8, y: 10, w: 50, h: 50 }), rest: { x: 2, y: 10, w: 50, h: 50 } })).toBeNull()
    // covers the frame: no warning; measured in the visual's own pixels
    expect(overflowOf(hit({ x: -20, y: -20, w: 520, h: 340 }))).toBeNull()
    expect(overflowOf({ ...hit({ x: 460, y: 0, w: 40, h: 10 }), k: 2 })).toEqual({ left: 0, right: 10, top: 0, bottom: 0 })
  })
})
