// #97 (user, 2026-12-02): a free-shape crop lists where it is used, with its drawn size and sharpness there (Default scenario).
import { describe, expect, it } from 'vitest'
import { cropUses, sizedOriginal, sizedOriginals, useDetail, useScreen } from '../src/shared/cropuses'
import { PIXEL_DETAIL, newCrop } from '../src/shared/originals'
import type { ImageSetDef, VisualDef } from '../src/shared/visuals'

const REF = 'crop:ilab_bar/officer'
const stored: [number, number] = [384, 688]

describe('cropUses', () => {
  it('a sized layer in a standard visual: its width and height in UI pixels', () => {
    const v: VisualDef = { id: 'bar', name: '97 the bar', layers: [{ id: 'officer', image: REF, width: 173, height: 310 }] }
    const us = cropUses({ visuals: [v] }, 'ilab_bar', 'officer', stored)
    expect(us).toHaveLength(1)
    expect(us[0].where).toBe('97 the bar › officer')
    expect(us[0].drawn).toEqual([173, 310])
    expect(us[0].natural).toBe(false)
    // 384 × 688 in 173 × 310: about 4.9 pixels per UI pixel by area, /2.91 for the base
    expect(useDetail(stored, us[0])).toBeCloseTo((384 * 688) / (173 * 310) * PIXEL_DETAIL, 5)
  })

  it('a layer with no size is drawn at its file size times its scale (its own size)', () => {
    const v: VisualDef = { id: 'bar', layers: [{ image: REF, scale: 0.5 }] }
    const [u] = cropUses({ visuals: [v] }, 'ilab_bar', 'officer', stored)
    expect(u.drawn).toEqual([192, 344])
    expect(u.natural).toBe(true)
    expect(u.where).toBe('bar › layer 1')
  })

  it('a layer of a visual with its own design width is scaled to the frame', () => {
    // a square visual 300 wide designed at 600: layer pixels are half a UI pixel
    const v: VisualDef = { id: 'sq', format: 'square', width: 600, height: 600, layers: [{ image: REF, width: 200, height: 200 }] }
    const [u] = cropUses({ visuals: [v] }, 'ilab_bar', 'officer', stored)
    // designWidth 600, frame 600 (own width): k = 1
    expect(u.drawn).toEqual([200, 200])
  })

  it('inside a free visual: reached through its parent, scaled by the nested layer', () => {
    const seat: VisualDef = { id: 'seat', name: 'Seat', format: 'free', width: 240, height: 230, layers: [{ id: 'face', image: REF, width: 120, height: 120 }] }
    const table: VisualDef = { id: 'table', name: 'Table', layers: [{ id: 's1', type: 'visual', visual: 'seat', width: 120 }, { id: 's2', type: 'visual', visual: 'seat', width: 240, hidden: true }] }
    const us = cropUses({ visuals: [seat, table] }, 'ilab_bar', 'officer', stored)
    expect(us.map((u) => u.where)).toEqual(['Table › s1 (Seat) › face', 'Table › s2 (Seat) › face'])
    expect(us[0].drawn).toEqual([60, 60])
    expect(us[1].drawn).toEqual([120, 120])
    expect(us.every((u) => u.visual === 'table')).toBe(true)
    // s2 is hidden until SF_Layer shows it: still a use, marked
    expect([us[0].hidden, us[1].hidden]).toEqual([undefined, true])
  })

  it('a background covers the frame (and zooms for its parallax)', () => {
    const v: VisualDef = { id: 'bg', image: REF }
    const [u] = cropUses({ visuals: [v] }, 'ilab_bar', 'officer', [960, 300])
    // 960 × 300 covering 480 × 300: scale 1 (height), drawn 960 × 300
    expect(u.drawn).toEqual([960, 300])
    expect(u.where).toBe('bg › background')
    const [p] = cropUses({ visuals: [{ ...v, parallax: 15 }] }, 'ilab_bar', 'officer', [960, 300])
    expect(p.drawn[1]).toBeCloseTo(330, 5)
  })

  it('a set read from memory counts every entry; a {$key} reference is filled from the Default scenario', () => {
    const sets: ImageSetDef[] = [{ id: 'faces', images: { a: REF, b: 'crop:ilab_bar/other' } }]
    const deck: VisualDef = { id: 'deck', layers: [{ id: 'card', image: 'set:faces/{$global.card}', width: 100, height: 140 }] }
    const mem: VisualDef = {
      id: 'mem', preview: { scenarios: [{ name: 'Default', values: { '$global.who': 'officer' } }] },
      layers: [{ id: 'who', image: 'crop:ilab_bar/{$global.who}', width: 50, height: 90, show: ['$global.away'] }]
    }
    const us = cropUses({ visuals: [deck, mem], imageSets: sets }, 'ilab_bar', 'officer', stored)
    expect(us.map((u) => u.where)).toEqual(['deck › card (set faces: a)', 'mem › who'])
    expect(us[1].hidden).toBe(true)
  })

  it('inactive visuals and free visuals on their own are not uses', () => {
    const vs: VisualDef[] = [
      { id: 'off', inactive: true, layers: [{ image: REF, width: 10, height: 10 }] },
      { id: 'lone', format: 'free', width: 100, height: 100, layers: [{ image: REF, width: 10, height: 10 }] }
    ]
    expect(cropUses({ visuals: vs }, 'ilab_bar', 'officer', stored)).toEqual([])
  })
})

describe('a free crop is stored for its largest use (user, 2026-12-02)', () => {
  const o = { id: 'ilab_bar', w: 1000, h: 1000, credit: {}, crops: [{ id: 'officer', x: 0, y: 0, w: 384, h: 688 }] }
  const bar = (w: number, h: number, more: VisualDef['layers'] = []): VisualDef => ({ id: 'bar', layers: [{ image: REF, width: w, height: h }, ...more] })

  it('the largest sized use sets its size, in the crop\'s proportions', () => {
    const v = bar(173, 310, [{ image: REF, width: 50, height: 90 }, { image: REF, scale: 4 }])
    const s = useScreen({ visuals: [v] }, 'ilab_bar', o.crops[0])!
    // 173 x 310 has the largest area; a layer at the file's own size doesn't count
    expect(s.use.drawn).toEqual([173, 310])
    expect(s.w * s.h).toBeGreaterThan(173 * 310 * 0.97)
    expect(s.w / s.h).toBeCloseTo(384 / 688, 1)
  })

  it('sizedOriginal gives the file that size; its own size wins; unused stays as it is', () => {
    const m = { visuals: [bar(173, 310)] }
    expect(sizedOriginal(m, o).crops[0].screenW).toBe(useScreen(m, 'ilab_bar', o.crops[0])!.w)
    const own = { ...o, crops: [{ ...o.crops[0], screenW: 90 }] }
    expect(sizedOriginal(m, own)).toBe(own)
    expect(sizedOriginal({ visuals: [] }, o)).toBe(o)
    expect(sizedOriginals({ visuals: [bar(173, 310)], originals: [o] })[0].crops[0].screenW).toBeGreaterThan(0)
  })

  it('a new free crop has no size of its own', () => {
    expect(newCrop({ w: 100, h: 50, crops: [] }, undefined).screenW).toBeUndefined()
  })
})
