/**
 * Task #97 (S1, mods/SagaLib/docs/PRESENTATION.md "Saga Forge: the final list"): the Visuals page's
 * pure parts: format picks, image references, depth order and full-frame sizes, animation timing (the
 * same maths as SagaLib's core/Anim), size advice from the density table, the GIF decoder and sprite
 * sheet layout, the transparent-edge check and clean, the runtime JSON, the export (visuals file,
 * content.csv, SF_Visual / SF_Show visual / SF_Layer / SF_Focus lines, SagaLib 1.5.0), the checks and
 * Play's engine.
 */
import { describe, expect, it } from 'vitest'
import {
  applyPick, coverShortfall, depthBlur, depthOf, depthOrderBreaks, fitLayerToFrame, followBlur, followPoints, frameSize, frameValues, isFullFrame, newVisual, parseImageRef,
  pickOf, refText, runtimeVisual, setFrame, sortByDepth, animFrame, sheetCell, slide, pingPong, visualUsers, visualsRuntime, type VisualDef, FORMAT_PICKS, layerSize, designWidth
} from '../src/shared/visuals'
import { baseDensitySize, detail, fpsOf, justOver, overLimit, pot, sheetLayout, sizeAdvice, texture } from '../src/shared/visualsizes'
import { decodeGif, isGif } from '../src/shared/gif'
import { cleanEdges, edgeReport, needsCleaning } from '../src/shared/edges'
import { emptyModel, modelToWrites, planTexts, type ModModel } from '../src/shared/serialize'
import { planExport } from '../src/shared/export'
import { compileQuest, displayLines, visualLines } from '../src/shared/export/questrules'
import { CONTENT_CSV } from '../src/shared/export/runtime'
import { testModState, type TestModDef } from './fixtures/testmod'
import { newQuest } from '../src/shared/quest'
import type { DialogNode } from '../src/shared/model'
import type { GameIndex } from '../src/shared/api'
import { visualProblems } from '../src/shared/checks/visuals'
import type { CheckContext } from '../src/shared/checks'
import { compileRules, Engine, newContext } from '../src/shared/rules/engine'
import { newSimState, sagaHooks } from '../src/shared/play'
import { imageUses, repointImage } from '../src/shared/imageuses'
import { imagePaths } from '../src/shared/checks/items'

const DEF: TestModDef = { id: 'vis97', name: 'Visuals 97', prefix: 'vis_', version: '0.1.0', description: 'test', model: () => emptyModel('vis_') }
const index = { sources: [], factions: [], people: [{ id: 'vanilla_guy', name: 'A Guy', faction: 'independent', market: '', portrait: 'graphics/portraits/x.png', kind: 'code', definedBy: 'starsector-core', changedBy: [] }], markets: [], systems: [], items: [{ id: 'fuel', name: 'Fuel', kind: 'commodity', icon: 'graphics/icons/cargo/fuel.png', tags: [], basePrice: 25, desc: '', definedBy: 'starsector-core', changedBy: [] }], hulls: [], weapons: [], hullmods: [], industries: [], variants: [], codeSystems: [], places: [], illustrations: [{ id: 'illustrations/space_bar', category: 'illustrations', key: 'space_bar', path: 'graphics/illustrations/space_bar.jpg', definedBy: 'starsector-core', changedBy: [] }] } as unknown as GameIndex

const bar = (): VisualDef => ({
  id: 'vis_bar', name: 'The bar', image: 'graphics/visuals/vis_bar_back.png', parallax: 4, frame: ['rounded', 'border'],
  depthOfField: { focus: 'officer', blur: 0.5, max: 5, follow: [{ x: -1, focus: 'room' }, { x: 0, focus: 'background' }, { x: 1, focus: 'officer' }] },
  layers: [
    { id: 'room', image: 'graphics/visuals/vis_bar_room.png', width: 574, height: 320, parallax: 8 },
    { id: 'officer', image: 'person:vis_officer', x: 0.8, y: 1.05, anchor: 'bottom', width: 173, height: 310, parallax: 14 }
  ]
})

function scene(): ModModel {
  const m = emptyModel('vis_')
  m.people.push({ id: 'vis_officer', name: { first: 'Ana', last: 'Kade' }, gender: 'FEMALE', faction: 'independent', rank: 'citizen', post: 'agent', portrait: 'graphics/portraits/portrait12.png', placement: { at: 'none' }, tags: [], phrases: [] })
  m.visuals = [bar(), { id: 'vis_banner', image: 'illustrations:space_bar', format: 'banner', height: 165, frame: 'border' }, { id: 'vis_strip', image: 'graphics/visuals/vis_strip.png', format: 'strip' }]
  const q = newQuest('vis_talk', 'Talk', 'dialog')
  q.start = { kind: 'option', trigger: 'PopulateOptions', conditions: ['$id == vis_station'], optionText: 'Talk' }
  const offer = q.nodes.find((n) => n.id === 'offer') as DialogNode
  offer.visual = { kind: 'visual', visual: 'vis_bar' }
  offer.displays = [
    { kind: 'visual', visual: 'vis_strip' },
    { kind: 'layer', visual: 'vis_bar', layer: 'officer', to: 'hide', seconds: 0.5 },
    { kind: 'focus', visual: 'vis_bar', target: 'room', seconds: 2 }
  ]
  q.nodes.push({ id: 'menu', type: 'link', x: 600, y: 40, mode: 'menu', target: '' })
  q.edges.push({ id: 'e1', from: 'offer', handle: 'leave', to: 'menu' })
  m.quests.push(q)
  return m
}

describe('#97 formats: the user\'s picks', () => {
  it('offers standard, square 300, portrait 2:3 and 5:8, banners 248 / 165 / 300 (little text), column, strip; letterbox dropped; free (inside visuals)', () => {
    const offered = FORMAT_PICKS.filter((p) => !p.dropped).map((p) => p.id)
    expect(offered).toEqual(['standard', 'square', 'portrait23', 'portrait58', 'banner248', 'banner165', 'banner300', 'column', 'strip', 'free'])
    expect(FORMAT_PICKS.find((p) => p.id === 'banner300')!.littleText).toBe(true)
    expect(FORMAT_PICKS.find((p) => p.id === 'letterbox')!.dropped).toBe(true)
  })
  it('a pick sets the format and size SagaLib reads, and reads back', () => {
    const v = newVisual('vis_a', 'A')
    expect(pickOf(v)!.id).toBe('standard')
    expect(v.format).toBeUndefined()
    applyPick(v, 'portrait58')
    expect([v.format, v.width, v.height]).toEqual(['portrait', 300, 480])
    expect(pickOf(v)!.id).toBe('portrait58')
    applyPick(v, 'portrait23')
    expect([v.format, v.width, v.height]).toEqual(['portrait', undefined, undefined])
    expect(pickOf(v)!.id).toBe('portrait23')
    applyPick(v, 'banner165')
    expect([v.format, v.height, frameSize(v)]).toEqual(['banner', 165, [990, 165]])
    expect(pickOf({ format: 'banner' })!.id).toBe('banner300')
    expect(pickOf({ format: 'square' })!.id).toBe('square')
    expect(frameSize({ format: 'square' })).toEqual([300, 300])
    expect(pickOf({ format: 'standard', width: 240, height: 150 })).toBeNull()
    expect(frameSize({ width: 240, height: 150 })).toEqual([240, 150])
    // layers are measured in the visual's own width (banner and strip: screen pixels)
    expect(designWidth({ format: 'banner' })).toBe(0)
    expect(designWidth({ format: 'portrait', width: 300 })).toBe(300)
  })
  it('frames: names give SagaLib\'s defaults, exact values win', () => {
    const v: VisualDef = { id: 'x', image: 'a', frame: ['rounded', 'soft', 'tint'] }
    expect(frameValues(v)).toEqual({ radius: 16, soft: 24, border: 0, tint: [225, 205, 165, 255] })
    v.radius = 28
    expect(frameValues(v).radius).toBe(28)
    setFrame(v, 'rounded', false)
    expect(v.frame).toEqual(['soft', 'tint'])
    expect(v.radius).toBeUndefined()
    setFrame(v, 'soft', false); setFrame(v, 'tint', false)
    expect(v.frame).toBeUndefined()
    setFrame(v, 'border', true)
    expect(v.frame).toBe('border')
  })
})

describe('#97 image references', () => {
  it('reads every kind SagaLib reads', () => {
    expect(parseImageRef('illustrations:space_bar')).toEqual({ kind: 'illustration', category: 'illustrations', key: 'space_bar' })
    expect(parseImageRef('characters:x')).toEqual({ kind: 'illustration', category: 'characters', key: 'x' })
    expect(parseImageRef('space_bar')).toEqual({ kind: 'illustration', category: 'illustrations', key: 'space_bar' })
    expect(parseImageRef('graphics/visuals/a.png')).toEqual({ kind: 'file', path: 'graphics/visuals/a.png' })
    expect(parseImageRef('person:player')).toEqual({ kind: 'person', id: 'player' })
    expect(parseImageRef('item:fuel')).toEqual({ kind: 'item', id: 'fuel' })
    expect(parseImageRef('ship:hound_Standard')).toEqual({ kind: 'ship', id: 'hound_Standard' })
    expect(parseImageRef('vis_bar', new Set(['vis_bar']))).toEqual({ kind: 'visual', id: 'vis_bar' })
    expect(refText(parseImageRef('space_bar'))).toBe('illustrations:space_bar')
  })
})

describe('#97 layers: depth order and full-frame sizes', () => {
  it('layers listed back to front must grow in parallax (camera style); still layers are left out', () => {
    const v = bar()
    expect(depthOrderBreaks(v)).toEqual([])
    v.layers = [v.layers![1], v.layers![0]]
    expect(depthOrderBreaks(v)).toEqual([1])
    expect(sortByDepth(v.layers).map((l) => l.id)).toEqual(['room', 'officer'])
    // a layer moving less than the background, in camera style
    expect(depthOrderBreaks({ ...bar(), parallax: 10 })).toEqual([0])
    expect(depthOrderBreaks({ ...bar(), parallax: 10, parallaxStyle: 'pivot' })).toEqual([])
    expect(depthOrderBreaks({ id: 'x', layers: [{ image: 'a', parallax: 0 }, { image: 'b', parallax: 5 }, { image: 'c' }] })).toEqual([])
  })
  it('a full-frame layer must be its parallax larger than the frame on every side', () => {
    const v = bar()
    const room = v.layers![0]
    const size = layerSize(room, { w: 1376, h: 768 })
    expect(size).toEqual([574, 320])
    expect(isFullFrame(v, room, size)).toBe(true)
    expect(coverShortfall(v, room, size)).toBeNull()
    room.width = 490; room.height = 306
    expect(coverShortfall(v, room, layerSize(room, null))).toEqual([496, 316])
    fitLayerToFrame(v, room, { w: 1376, h: 768 })
    expect([room.width, room.height, room.x, room.y]).toEqual([567, 316, 0.5, 0.5])
    expect(coverShortfall(v, room, layerSize(room, null))).toBeNull()
    // the officer (anchored at the bottom, off-centre) isn't a full-frame layer
    expect(isFullFrame(v, v.layers![1], [173, 310])).toBe(false)
  })
  it('depth of field: focus by layer, background or number; follow points cross-fade the blur (SagaLib Formats)', () => {
    const v = bar()
    expect(depthOf(v, 'officer')).toBe(14)
    expect(depthOf(v, 'background')).toBe(4)
    expect(depthOf(v, 6)).toBe(6)
    expect(depthOf(v, 'nobody')).toBeNaN()
    expect(depthBlur(14, 4, 0.5, 5)).toBe(5)
    expect(depthBlur(14, 8, 0.5, 5)).toBe(3)
    expect(depthBlur(NaN, 8, 0.5, 5, 1)).toBe(1)
    const [xs, ds] = followPoints(v)
    expect(xs).toEqual([-1, 0, 1])
    expect(ds).toEqual([8, 4, 14])
    // at the middle the background (4) is sharp; half-way to the right the room is half of its two blurs
    expect(followBlur(0, xs, ds, 4, 0.5, 5)).toBe(0)
    expect(followBlur(0.5, xs, ds, 8, 0.5, 5)).toBeCloseTo((2 + 3) / 2)
  })
})

describe('#97 animation timing (SagaLib core/Anim)', () => {
  it('frames, loops, sheet cells, pan and slideshow', () => {
    expect(animFrame(0.55, 10, 4, 'loop')).toBe(1)
    expect(animFrame(1, 4, 3, 'once')).toBe(2)
    expect([0, 1, 2, 3, 4, 5].map((i) => animFrame(i, 1, 3, 'pingpong'))).toEqual([0, 1, 2, 1, 0, 1])
    expect(sheetCell(5, 4, 2)).toEqual([0.25, 0.5, 0.5, 1])
    expect(pingPong(0, 10)).toBe(0)
    expect(pingPong(10, 10)).toBe(1)
    expect(slide(4.5, 4, 1, 3, false)).toEqual([0, 1, 0.5])
    expect(slide(100, 4, 1, 3, true)).toEqual([2, 2, 0])
  })
})

describe('#97 size advice (the density table)', () => {
  it('powers of two, memory, waste and detail as PRESENTATION.md has them', () => {
    expect(pot(819)).toBe(1024)
    expect(texture(819, 512)).toMatchObject({ texW: 1024, texH: 512, mb: 2 })
    expect(Math.round(texture(819, 512).waste * 100)).toBe(20)
    expect(detail(819, 512, 480, 300)).toBeCloseTo(1)
    expect(detail(512, 512, 300, 300)).toBeCloseTo(1, 1)
    expect(detail(1536, 256, 990, 165)).toBeCloseTo(0.83, 2)
    expect(baseDensitySize(1376, 768, 480, 300)).toEqual([867, 484])
    expect(overLimit(1376, 768, 480, 300)).toBe(true)
    expect(overLimit(960, 600, 480, 300)).toBe(false)
    expect(justOver(1030)).toBe(1024)
    expect(justOver(1200)).toBeNull()
  })
  it('advises: over the 2× limit, soft, just over a power of two, the chosen size', () => {
    const big = sizeAdvice(1376, 768, 480, 300, [819, 512])
    expect(big[0].text).toMatch(/2048 × 1024 texture, 8 MB/)
    expect(big.some((n) => n.level === 'warning' && /2 × limit/.test(n.text))).toBe(true)
    expect(sizeAdvice(480, 300, 480, 300, [819, 512]).some((n) => /Softer|chosen size/.test(n.text))).toBe(true)
    expect(sizeAdvice(819, 512, 480, 300, [819, 512]).filter((n) => n.level !== 'ok')).toEqual([])
    expect(sizeAdvice(530, 520, 300, 300).some((n) => /just over 512/.test(n.text))).toBe(true)
  })
  it('lays GIF frames out in the sheet with the least texture memory', () => {
    const s = sheetLayout(8, 100, 100)!
    expect(s.columns * s.rows).toBeGreaterThanOrEqual(8)
    expect(s.tex.mb).toBeLessThanOrEqual(texture(800, 100).mb)
    expect(sheetLayout(6, 160, 120)).toMatchObject({ columns: 3, rows: 2 })
    expect(sheetLayout(400, 300, 300, 2048)).toBeNull()
    expect(fpsOf([100, 100, 100])).toBe(10)
    expect(fpsOf([0, 0])).toBe(10)
    expect(fpsOf([40])).toBe(25)
  })
})

/** A tiny GIF: 4 colours, each pixel its own LZW code after a clear code (so the code size stays 3 bits). */
function makeGif(w: number, h: number, frames: { px: number[]; delay: number; transparent?: number; disposal?: number }[]): Uint8Array {
  const out: number[] = [...'GIF89a'].map((c) => c.charCodeAt(0))
  out.push(w & 255, w >> 8, h & 255, h >> 8, 0xf1, 0, 0)
  out.push(255, 0, 0, 0, 255, 0, 0, 0, 255, 255, 255, 255) // red, green, blue, white
  out.push(0x21, 0xff, 11, ...[...'NETSCAPE2.0'].map((c) => c.charCodeAt(0)), 3, 1, 0, 0, 0)
  for (const f of frames) {
    const tr = f.transparent ?? -1
    out.push(0x21, 0xf9, 4, ((f.disposal ?? 0) << 2) | (tr >= 0 ? 1 : 0), (f.delay / 10) & 255, 0, tr >= 0 ? tr : 0, 0)
    out.push(0x2c, 0, 0, 0, 0, w & 255, w >> 8, h & 255, h >> 8, 0)
    const codes: number[] = []
    for (const p of f.px) codes.push(4, p)
    codes.push(5)
    const bytes: number[] = []
    let acc = 0, bits = 0
    for (const c of codes) { acc |= c << bits; bits += 3; while (bits >= 8) { bytes.push(acc & 255); acc >>= 8; bits -= 8 } }
    if (bits) bytes.push(acc & 255)
    out.push(2)
    for (let i = 0; i < bytes.length; i += 255) { const part = bytes.slice(i, i + 255); out.push(part.length, ...part) }
    out.push(0)
  }
  out.push(0x3b)
  return new Uint8Array(out)
}

describe('#97 GIF to sprite sheet: the decoder', () => {
  it('reads frames, delays, transparency and disposal', () => {
    const g = makeGif(2, 2, [{ px: [0, 1, 2, 3], delay: 100 }, { px: [3, 3, 3, 0], delay: 50, transparent: 3 }])
    expect(isGif(g)).toBe(true)
    const d = decodeGif(g)
    expect([d.width, d.height, d.frames.length, d.loops]).toEqual([2, 2, 2, true])
    expect([...d.frames[0].rgba.slice(0, 8)]).toEqual([255, 0, 0, 255, 0, 255, 0, 255])
    expect(d.frames[0].delayMs).toBe(100)
    // the second frame's transparent pixels keep the first frame's (disposal 0: left in place)
    expect([...d.frames[1].rgba.slice(0, 4)]).toEqual([255, 0, 0, 255])
    expect([...d.frames[1].rgba.slice(12, 16)]).toEqual([255, 0, 0, 255])
    expect(d.frames[1].delayMs).toBe(50)
    const cleared = decodeGif(makeGif(1, 1, [{ px: [1], delay: 10, disposal: 2 }, { px: [3], delay: 10, transparent: 3 }]))
    expect(cleared.frames[1].rgba[3]).toBe(0)
    expect(() => decodeGif(new Uint8Array([1, 2, 3]))).toThrow(/not a GIF/)
  })
})

describe('#97 transparent edges (run 5\'s fringe)', () => {
  const img = (w: number, h: number, alpha: (x: number, y: number) => number) => {
    const a = new Uint8ClampedArray(w * h * 4)
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const o = (y * w + x) * 4; a[o] = 40; a[o + 1] = 30; a[o + 2] = 20; a[o + 3] = alpha(x, y) }
    return a
  }
  it('finds a semi-transparent fringe and cleans it as CleanEdge.java did', () => {
    const fringe = img(40, 40, (x, y) => (x === 0 ? 137 : x < 20 && y > 2 ? 255 : 0))
    const r = edgeReport(fringe, 40, 40)
    expect(r.transparent).toBe(true)
    expect(r.fringe).toBe(40)
    expect(r.maxAlpha).toBe(137)
    expect(needsCleaning(r, 40, 40)).toBe(true)
    const c = cleanEdges(fringe, 40, 40)
    expect(c.edge).toBe(40)
    expect(edgeReport(c.rgba, 40, 40).fringe).toBe(0)
    // the opaque inside is untouched
    expect(c.rgba[(10 * 40 + 10) * 4 + 3]).toBe(255)
  })
  it('an opaque picture never needs it; faint noise is cleared everywhere', () => {
    expect(needsCleaning(edgeReport(img(20, 20, () => 255), 20, 20), 20, 20)).toBe(false)
    const noisy = img(20, 20, (x, y) => (x === 10 && y === 10 ? 3 : 0))
    expect(cleanEdges(noisy, 20, 20).faint).toBe(1)
  })
})

describe('#97 runtime JSON and export', () => {
  it('a visual as SagaLib reads it: editor fields and empty values left out', () => {
    const v: VisualDef = { ...bar(), notes: 'n', inactive: false, format: 'standard', images: [], animation: { type: 'none' }, widenText: false }
    const r = runtimeVisual(v)
    expect(r).not.toHaveProperty('name')
    expect(r).not.toHaveProperty('notes')
    expect(r).not.toHaveProperty('format')
    expect(r).not.toHaveProperty('images')
    expect(r).not.toHaveProperty('animation')
    expect(r).not.toHaveProperty('widenText')
    expect((r.layers as unknown[]).length).toBe(2)
    expect(r.depthOfField).toEqual(bar().depthOfField)
    expect(visualsRuntime({ visuals: [bar(), { id: 'off', image: 'a', inactive: true }] }).visuals).toHaveLength(1)
  })
  it('node pictures and displays become SagaLib\'s rule commands, written without operators', () => {
    expect(visualLines({ kind: 'visual', visual: 'vis_bar' })).toEqual(['SF_Visual vis_bar'])
    expect(displayLines({ kind: 'visual', visual: 'vis_strip' })).toEqual(['SF_Show visual vis_strip'])
    expect(displayLines({ kind: 'layer', visual: 'vis_bar', layer: 'officer', to: 'person:vis_officer', seconds: 0.5 })).toEqual(['SF_Layer vis_bar officer person:vis_officer 0.5'])
    expect(displayLines({ kind: 'focus', visual: 'vis_bar', target: 'mouse' })).toEqual(['SF_Focus vis_bar mouse'])
    const c = compileQuest(scene().quests[0], { sagalib: true, phrases: [], sourceId: 'vis97' })
    expect(c.usesSagaLib).toBe(true)
    const row = c.rows.find((r) => r.script.includes('SF_Visual'))!
    expect(row.script.split('\n')).toEqual(expect.arrayContaining(['SF_Visual vis_bar', 'SF_Show visual vis_strip', 'SF_Layer vis_bar officer hide 0.5', 'SF_Focus vis_bar room 2']))
    for (const l of row.script.split('\n')) expect(l).not.toMatch(/[=<>!+]/)
  })
  it('a banner moves the text: SF_Layout default before another picture and when the dialog goes back to the menu', () => {
    const m = scene()
    const q = m.quests[0]
    const offer = q.nodes.find((n) => n.id === 'offer') as DialogNode
    offer.visual = { kind: 'visual', visual: 'vis_banner' }
    offer.options.push({ id: 'look', text: 'Look around' })
    q.nodes.push({ ...offer, id: 'room', visual: { kind: 'visual', visual: 'vis_bar' }, displays: [], options: [{ id: 'back', text: 'Back' }] } as DialogNode)
    q.edges.push({ id: 'e2', from: 'offer', handle: 'look', to: 'room' }, { id: 'e3', from: 'room', handle: 'back', to: 'menu' })
    const rows = compileQuest(q, { sagalib: true, phrases: [], sourceId: 'vis97', visuals: m.visuals }).rows
    const script = (has: string) => rows.find((r) => r.script.includes(has))!.script.split('\n')
    // the banner itself sets its layout (SF_Visual runs SF_Layout banner)
    expect(script('SF_Visual vis_banner')).not.toContain('SF_Layout default')
    // the standard picture after it puts the game's layout back first
    const room = script('SF_Visual vis_bar')
    expect(room.indexOf('SF_Layout default')).toBeLessThan(room.indexOf('SF_Visual vis_bar'))
    expect(room.indexOf('SF_Layout default')).toBeGreaterThanOrEqual(0)
    // leaving for the menu too
    for (const r of rows.filter((x) => x.script.includes('SF_BackToMenu'))) expect(r.script.split('\n')[0]).toBe('SF_Layout default')
    // a quest without such a visual gets none
    expect(compileQuest(scene().quests[0], { sagalib: true, phrases: [], visuals: scene().visuals }).rows.some((r) => r.script.includes('SF_Layout'))).toBe(false)
  })
  it('export: the plan file, data/sagaforge/visuals/<mod>_visuals.json, its content.csv row and SagaLib 1.5.0', () => {
    const m = scene()
    expect(planTexts(m)['sagaforge/visuals.json']).toContain('"vis_bar"')
    const plan = planExport(m, testModState(DEF, m, {}), index, null, { addDependency: true })
    const vf = plan.writes.find((w) => w.path === 'data/sagaforge/visuals/vis97_visuals.json')!
    const json = JSON.parse(vf.text)
    expect(json._sagaforge.generated).toMatch(/Saga Forge/)
    expect(json.visuals.map((v: { id: string }) => v.id)).toEqual(['vis_bar', 'vis_banner', 'vis_strip'])
    expect(json.visuals[0]).not.toHaveProperty('name')
    const csv = plan.writes.find((w) => w.path === CONTENT_CSV)!.text
    expect(csv).toContain('vis97_visuals,visuals,data/sagaforge/visuals/vis97_visuals.json,vis97')
    const info = JSON.parse(plan.writes.find((w) => w.path === 'mod_info.json')!.text)
    expect(info.dependencies).toEqual([{ id: 'lastai_sagalib', name: 'SagaLib', version: '1.5.0' }])
  })
  it('keeps content.csv rows of hand-written SagaLib files (the #96 demo), drops its own stale ones', () => {
    const m = scene()
    const hand = '{"format": 1, "visuals": []}\n'
    const files = {
      [CONTENT_CSV]: 'id,type,path,mod\nedi96_visuals,visuals,data/sagaforge/visuals/edi96_visuals.json,vis97\nedi96_shop,menu,data/sagaforge/menus/edi96_shop.json,vis97\nold_q,quest,data/sagaforge/quests/old_q.json,vis97\n',
      'data/sagaforge/visuals/edi96_visuals.json': hand,
      'data/sagaforge/menus/edi96_shop.json': hand,
      'data/sagaforge/quests/old_q.json': '{\n  "_sagaforge": {"hash": "x"},\n  "format": 1\n}\n',
      'data/sagaforge/visuals/vis97_old.json': '{\n  "_sagaforge": {"hash": "x"},\n  "format": 1\n}\n'
    }
    const plan = planExport(m, testModState(DEF, m, files), index, null, {})
    const csv = plan.writes.find((w) => w.path === CONTENT_CSV)!.text
    expect(csv).toContain('edi96_visuals,visuals,data/sagaforge/visuals/edi96_visuals.json,vis97')
    expect(csv).toContain('edi96_shop,menu,data/sagaforge/menus/edi96_shop.json,vis97')
    expect(csv).not.toContain('old_q')
    // its own old visuals file goes; the hand-written one stays
    expect(plan.writes.some((w) => w.path === 'data/sagaforge/visuals/vis97_old.json' && w.remove)).toBe(true)
    expect(plan.writes.some((w) => w.path === 'data/sagaforge/visuals/edi96_visuals.json')).toBe(false)
  })
  it('saving keeps the plan file; a mod without visuals has none', () => {
    const m = scene()
    const writes = modelToWrites(m, testModState(DEF, m, {}))
    expect(writes.some((w) => w.path === 'sagaforge/visuals.json')).toBe(true)
    const none = emptyModel('vis_')
    expect(planTexts(none)['sagaforge/visuals.json']).toBeUndefined()
  })
})

describe('#97 uses: nodes, images, Check mod\'s files', () => {
  it('finds the nodes that show a visual and the images a visual uses', () => {
    const m = scene()
    expect(visualUsers(m, 'vis_bar').map((u) => u.how)).toEqual(['the picture', 'layer officer', 'focus'])
    expect(visualUsers(m, 'vis_strip').map((u) => u.how)).toEqual(['in the text'])
    expect(imagePaths(m)).toEqual(expect.arrayContaining(['graphics/visuals/vis_bar_back.png', 'graphics/visuals/vis_bar_room.png']))
    expect(imageUses(m, 'graphics/visuals/vis_bar_room.png')).toEqual(['Visual "The bar"'])
    m.project.illustrations = { vis_sky: 'graphics/illustrations/vis_sky.png', vis_sky2: 'graphics/illustrations/vis_sky2.png' }
    m.visuals![1].image = 'illustrations:vis_sky'
    expect(imageUses(m, 'graphics/illustrations/vis_sky.png')).toEqual(['Visual "vis_banner"'])
    expect(repointImage(m, 'graphics/illustrations/vis_sky.png', 'graphics/illustrations/vis_sky2.png')).toBe(1)
    expect(m.visuals![1].image).toBe('illustrations:vis_sky2')
  })
})

describe('#97 checks', () => {
  const ctx = (m: ModModel): CheckContext => ({ model: m, index, defs: {} as never, loaded: testModState(DEF, m, {}), rules: null, styleChecks: false })
  it('a clean scene has no problems', () => {
    expect(visualProblems(ctx(scene())).filter((p) => p.level === 'error' || p.level === 'warning')).toEqual([])
  })
  it('reports missing pictures, unknown references, layers out of depth order, bad focus, dropped formats and node references', () => {
    const m = scene()
    m.visuals!.push(
      { id: 'vis_empty' },
      { id: 'vis_refs', image: 'illustrations:no_such', layers: [{ id: 'a', image: 'person:nobody', parallax: 9 }, { id: 'a', image: 'item:nothing', parallax: 3 }] },
      { id: 'vis_dof', image: 'space_bar', depthOfField: { focus: 'nobody' }, format: 'letterbox' },
      { id: 'vis_anim', images: ['space_bar'], animation: { type: 'slideshow' } },
      { id: 'vis_sheet', image: 'space_bar', animation: { type: 'sheet', columns: 2, rows: 2, frames: 9 } },
      { id: 'other_prefix', image: 'space_bar' },
      { id: 'vis_wide', image: 'space_bar', widenText: true, bannerText: 'wide' }
    )
    const offer = m.quests[0].nodes.find((n) => n.id === 'offer') as DialogNode
    offer.displays.push({ kind: 'layer', visual: 'vis_bar', layer: 'nobody', to: 'hide' }, { kind: 'visual', visual: 'vis_none' })
    const msgs = visualProblems(ctx(m)).map((p) => `${p.level}: ${p.message}`)
    const has = (re: RegExp) => expect(msgs.some((x) => re.test(x)), `${re} in\n${msgs.join('\n')}`).toBe(true)
    has(/error: .*vis_empty.*no picture/)
    has(/no_such.*isn't an illustration/)
    has(/person "nobody"/)
    has(/item "nothing"/)
    has(/two layers "a"/)
    has(/warning: .*vis_refs.*depth order/)
    has(/focus "nobody"/)
    has(/letterbox.*dropped/)
    has(/slideshow.*two or more/)
    has(/9 frames.*2 × 2/)
    has(/other_prefix.*prefix/)
    has(/widenText.*standard/)
    has(/bannerText.*only.*banner/)
    has(/layer "nobody"/)
    has(/vis_none.*no visual/)
  })
  it('an unused visual is an info; one only an inactive quest uses is a warning', () => {
    const m = scene()
    m.visuals!.push({ id: 'vis_spare', image: 'space_bar' })
    expect(visualProblems(ctx(m)).some((p) => p.level === 'info' && /vis_spare/.test(p.message))).toBe(true)
    m.visuals![0].inactive = true
    expect(visualProblems(ctx(m)).some((p) => p.level === 'warning' && /vis_bar.*Inactive/.test(p.message))).toBe(true)
  })
})

describe('#97 Play and the mock-up: the engine', () => {
  it('SF_Visual sets the picture, a strip or SF_Show visual goes in the text, SF_Layer / SF_Focus are kept per visual', () => {
    const m = scene()
    const c = compileQuest(m.quests[0], { sagalib: true, phrases: [], sourceId: 'vis97' })
    const rs = compileRules(c.rows)
    const e = new Engine(rs, newContext(), sagaHooks({ quests: m.quests, phrases: new Map(), visuals: m.visuals }, newSimState()))
    const rule = rs.all.find((r) => r.row.script.includes('SF_Visual'))!
    e.runScript(rule)
    expect(e.view.visual).toEqual({ kind: 'sfvisual', id: 'vis_bar' })
    const inline = e.view.paragraphs.find((p) => p.visual === 'vis_strip')!
    expect(inline.placeholder!.height).toBe(130)
    expect(e.view.visualMods?.vis_bar).toEqual({ layers: { officer: 'hide' }, focus: 'room' })
  })
})

describe('#97 the in-game check content (EditorScratchpadMod, scripts/scratch97.ts)', () => {
  it('exports without errors and every node\'s visual exists', async () => {
    const { addTest97 } = await import('./fixtures/scratch97')
    const m = emptyModel('edi_')
    m.people.push({ id: 'edi_broker', name: { first: 'Cal', last: 'Broker' }, gender: 'MALE', faction: 'independent', rank: 'citizen', post: 'agent', portrait: 'graphics/portraits/portrait_mercenary03.png', placement: { at: 'none' }, tags: [], phrases: [] })
    addTest97(m, { type: 'sheet', columns: 4, rows: 3, frames: 12, fps: 12.5 })
    const plan = planExport(m, testModState({ ...DEF, id: 'EditorScratchpadMod', prefix: 'edi_' }, m, {}), index, null, { addDependency: true })
    expect(plan.problems.filter((p) => p.level === 'error')).toEqual([])
    const probs = visualProblems({ model: m, index, defs: {} as never, loaded: testModState(DEF, m, {}), rules: null, styleChecks: false }).filter((p) => p.level === 'error' || (p.level === 'warning' && /prefix|no visual|no layer/.test(p.message)))
    expect(probs).toEqual([])
  })
})
