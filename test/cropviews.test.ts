/**
 * Visuals showing crops (docs/IMAGES-PLAN.md, SagaLib 1.5.0 views): `crop:<original>/<crop>` in the
 * editor, written by Export as `file#x,y,w,h` of the file the crop is built into (its own file, a
 * shared file of the optimized plan, or the game's own file for an image used where it is).
 */
import { describe, it, expect } from 'vitest'
import { batchesOf, cropSlice, layoutOf, type ImageCrop, type ImageOriginal } from '../src/shared/originals'
import { cropResolver, cropView, estimatePacking, applyEstimate, viewRef } from '../src/shared/optimize'
import { parseImageRef, refText, renameCropUses, runtimeVisual, visualsRuntime, visualCrops, type VisualDef } from '../src/shared/visuals'
import { displayLines } from '../src/shared/export/questrules'
import { emptyModel, type ModModel } from '../src/shared/serialize'
import { planExport } from '../src/shared/export'
import { visualProblems } from '../src/shared/checks/visuals'
import { testModState, type TestModDef } from './fixtures/testmod'
import type { GameIndex } from '../src/shared/api'
import type { CheckContext } from '../src/shared/checks'

const bar = (crops: ImageCrop[]): ImageOriginal => ({ id: 'ilab_bar', file: 'sagaforge/originals/ilab_bar.jpg', w: 1376, h: 768, hash: 'h1', credit: { own: true }, crops })
const banner4: ImageCrop = { id: 'banner4', shape: 'banner248', x: 0, y: 359, w: 1376, h: 345 }
const banner6: ImageCrop = { id: 'banner6', shape: 'banner165', x: 0, y: 406, w: 1376, h: 229 }
const bartender: ImageCrop = { id: 'bartender', shape: 'portrait23', x: 459, y: 268, w: 332, h: 498 }
const raid: ImageOriginal = { id: 'ilab_raid', ref: { path: 'graphics/illustrations/covert_squad.jpg', source: 'starsector-core' }, w: 480, h: 300, credit: { own: false, author: 'Fractal Softworks', source: 'Starsector', sourceMod: 'starsector-core' }, crops: [{ id: 'top', shape: 'banner165', x: 0, y: 10, w: 480, h: 80 }] }

describe('crop references', () => {
  it('parse and print; a crop: reference is not a file path even though it has a /', () => {
    expect(parseImageRef('crop:ilab_bar/banner4')).toEqual({ kind: 'crop', original: 'ilab_bar', crop: 'banner4' })
    expect(refText(parseImageRef('crop:ilab_bar/banner4'))).toBe('crop:ilab_bar/banner4')
    expect(parseImageRef('graphics/x.png#0,0,10,10').kind).toBe('file')
  })

  it("resolve to the crop's built file and its rectangle there", () => {
    const o = bar([banner4, banner6])
    const b = batchesOf(o)[0]
    const s = layoutOf(o, b).slices.find((x) => x.crop === 'banner6')!
    const res = cropResolver([o], undefined)
    expect(res('crop:ilab_bar/banner6')).toBe(viewRef(cropSlice(o, 'banner6')!.path, s.rect))
    expect(res('crop:ilab_bar/banner6')).toMatch(/^graphics\/sagaforge\/ilab_bar_[a-z0-9_]+\.png#[\d.]+,[\d.]+,[\d.]+,[\d.]+$/)
    // others are left as they are; an unknown crop too (Problems reports it)
    expect(res('illustrations:hel_sunspot')).toBe('illustrations:hel_sunspot')
    expect(res('crop:ilab_bar/nope')).toBe('crop:ilab_bar/nope')
  })

  it("a game image used where it is: a part of the game's own file, never a copy", () => {
    expect(cropResolver([raid], undefined)('crop:ilab_raid/top')).toBe('graphics/illustrations/covert_squad.jpg#0,10,480,80')
  })

  it("the optimized plan: a crop packed into a shared file points there, and back to its own file when the plan falls back", () => {
    const cards: ImageOriginal = { id: 'ilab_cards', file: 'sagaforge/originals/ilab_cards.jpg', w: 1376, h: 768, hash: 'h2', credit: { own: true }, crops: [{ id: 'ace', x: 44, y: 591, w: 92, h: 146, screenW: 92 }] }
    const all = [bar([banner4, bartender]), cards]
    const e = estimatePacking(all, ['ilab_bar', 'ilab_cards'], 'ilab_')
    expect(e.optimized.shared.length).toBeGreaterThan(0)
    const plan = applyEstimate(undefined, e)
    const packed = e.optimized.shared[0].placed.flatMap((p) => p.unit.crops.map((c) => `${p.unit.original}/${c}`))
    const one = packed[0]
    const [oid, cid] = one.split('/')
    const v = cropView(all, plan, oid, cid)!
    expect(v.path).toMatch(/^graphics\/sagaforge\/ilab_packed\d+\.png$/)
    // the crop changed: its shared file falls back to per image, and so does the view
    const moved = all.map((o) => (o.id === oid ? { ...o, crops: o.crops.map((c) => (c.id === cid ? { ...c, y: c.y - 2 } : c)) } : o))
    expect(cropView(moved, plan, oid, cid)!.path).not.toMatch(/packed/)
  })

  it('visuals: Export writes the background, background images and layers as views', () => {
    const o = bar([banner4, bartender])
    const v: VisualDef = { id: 'ilab_scene', image: 'crop:ilab_bar/banner4', layers: [{ id: 'man', image: 'crop:ilab_bar/bartender' }, { id: 'raid', images: ['crop:ilab_raid/top', 'illustrations:x'] }] }
    const res = cropResolver([o, raid], undefined)
    const r = runtimeVisual(v, res) as { image: string; layers: { image?: string; images?: string[] }[] }
    expect(r.image).toMatch(/\.png#/)
    expect(r.layers[0].image).toMatch(/\.png#/)
    expect(r.layers[1].images).toEqual(['graphics/illustrations/covert_squad.jpg#0,10,480,80', 'illustrations:x'])
    // without a resolver (old callers) nothing changes
    expect((runtimeVisual(v) as { image: string }).image).toBe('crop:ilab_bar/banner4')
    expect(visualCrops({ visuals: [v] }).map((c) => `${c.original}/${c.crop}`)).toEqual(['ilab_bar/banner4', 'ilab_bar/bartender', 'ilab_raid/top'])
    expect((visualsRuntime({ visuals: [v] }, res).visuals as { image: string }[])[0].image).toMatch(/\.png#/)
  })

  it('SF_Layer to a crop is written as a view', () => {
    const res = cropResolver([raid], undefined)
    expect(displayLines({ kind: 'layer', visual: 'ilab_scene', layer: 'man', to: 'crop:ilab_raid/top', seconds: 1 }, undefined, res)).toEqual(['SF_Layer ilab_scene man graphics/illustrations/covert_squad.jpg#0,10,480,80 1'])
    expect(displayLines({ kind: 'layer', visual: 'ilab_scene', layer: 'man', to: 'hide' }, undefined, res)).toEqual(['SF_Layer ilab_scene man hide'])
  })

  it('renaming a crop carries its visuals and SF_Layer swaps along', () => {
    const m = { visuals: [{ id: 'ilab_scene', image: 'crop:ilab_bar/banner4', layers: [{ id: 'a', images: ['crop:ilab_bar/banner4', 'crop:ilab_bar/square'] }] }] as VisualDef[], quests: [{ id: 'q', nodes: [{ type: 'dialog', id: 'n', displays: [{ kind: 'layer', visual: 'ilab_scene', layer: 'a', to: 'crop:ilab_bar/banner4' }] }] }] } as unknown as Pick<ModModel, 'visuals' | 'quests'>
    expect(renameCropUses(m, 'ilab_bar', 'banner4', 'ilab_bar', 'wide')).toBe(3)
    expect(m.visuals![0].image).toBe('crop:ilab_bar/wide')
    expect(m.visuals![0].layers![0].images).toEqual(['crop:ilab_bar/wide', 'crop:ilab_bar/square'])
    expect((m.quests[0].nodes[0] as unknown as { displays: { to: string }[] }).displays[0].to).toBe('crop:ilab_bar/wide')
  })
})

describe('Export and Problems', () => {
  const DEF: TestModDef = { id: 'ImageLabMod', name: 'Image Lab Mod', prefix: 'ilab_', version: '0.1.0', description: 'test', model: () => emptyModel('ilab_') }
  const index = { sources: [], factions: [], people: [], markets: [], systems: [], items: [], hulls: [], weapons: [], hullmods: [], industries: [], variants: [], codeSystems: [], places: [], illustrations: [] } as unknown as GameIndex
  const model = (visuals: VisualDef[]): ModModel => ({ ...emptyModel('ilab_'), originals: [bar([banner4, bartender]), raid], visuals })

  it("Export's visuals file has the views", () => {
    const m = model([{ id: 'ilab_scene', format: 'banner', height: 248, image: 'crop:ilab_bar/banner4', layers: [{ id: 'man', image: 'crop:ilab_bar/bartender' }] }])
    const plan = planExport(m, testModState(DEF, m, {}), index, null, {})
    const w = plan.writes.find((x) => /data\/sagaforge\/visuals\/.+_visuals\.json$/.test(x.path))!
    const j = JSON.parse(w.text) as { visuals: { image: string; layers: { image: string }[] }[] }
    expect(j.visuals[0].image).toMatch(/^graphics\/sagaforge\/ilab_bar_[a-z0-9_]+\.png#/)
    expect(j.visuals[0].layers[0].image).toMatch(/^graphics\/sagaforge\/ilab_bar_[a-z0-9_]+\.png#/)
    expect(w.text).not.toContain('crop:')
  })

  it('Problems: an unknown original or crop', () => {
    const m = model([{ id: 'ilab_scene', image: 'crop:ilab_nope/a', layers: [{ id: 'x', image: 'crop:ilab_bar/gone' }, { id: 'y', image: 'crop:ilab_bar/banner4' }] }])
    const ctx: CheckContext = { model: m, index, defs: {} as never, loaded: testModState(DEF, m, {}), rules: null, styleChecks: false }
    const p = visualProblems(ctx).filter((x) => /crop|original/.test(x.message))
    expect(p.map((x) => x.level)).toEqual(['error', 'error'])
    expect(p[0].message).toMatch(/no original "ilab_nope"/)
    expect(p[1].message).toMatch(/has no crop "gone"/)
  })
})
