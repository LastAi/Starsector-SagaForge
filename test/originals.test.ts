import { describe, it, expect } from 'vitest'
import zlib from 'node:zlib'
import {
  wantedScale, targetDetail, screenOf, regionOf, newCrop, fitShape, boxLayout, packLayout, suggestBatches, batchesOf, costOptions,
  buildJobs, cropSlice, creditsText, isOurCredits, originalChange, originalHints, imageDims, mayBuild, isThirdParty, batchPath, shelfPack,
  detailOf, detailGrade, PIXEL_DETAIL, CREDITS_HEAD, sameProportions, scaleToFile, type ImageOriginal, type ImageCrop
} from '../src/shared/originals'
import { decodePng, encodePng, readStamp, resample, composeJob, type Rgba } from '../src/shared/imagebuild'
import { imageExportPlan } from '../src/shared/originals'
import { originalProblems } from '../src/shared/checks/originals'
import { indexReads } from '../src/main/modproject'
import { emptyModel, planTexts, type ModModel } from '../src/shared/serialize'
import { planExport } from '../src/shared/export'
import { testModState, type TestModDef } from './fixtures/testmod'
import type { GameIndex } from '../src/shared/api'
import type { CheckContext } from '../src/shared/checks'

const inflate = (b: Uint8Array) => new Uint8Array(zlib.inflateSync(b))
const deflate = (b: Uint8Array) => new Uint8Array(zlib.deflateSync(b))

/** The user's bar picture (assets/Bartender…_2K.jpg): 2752 × 1536. */
const bar = (crops: ImageCrop[] = [], extra: Partial<ImageOriginal> = {}): ImageOriginal => ({
  id: 'ilab_bar', file: 'sagaforge/originals/ilab_bar.jpg', w: 2752, h: 1536, hash: 'h1', credit: { own: true, author: 'LastAi' }, crops, ...extra
})
const banner4: ImageCrop = { id: 'banner4', shape: 'banner248', x: 0, y: 380, w: 2752, h: 688 }
const banner6: ImageCrop = { id: 'banner6', shape: 'banner165', x: 0, y: 560, w: 2752, h: 459 }
const square: ImageCrop = { id: 'square', shape: 'square', x: 2100, y: 900, w: 560, h: 560 }

describe('crops: screen size and sharpness', () => {
  it('a banner crop shows at its shape\'s size and wants its chosen size\'s detail', () => {
    expect(screenOf(banner4)).toEqual([990, 248])
    expect(targetDetail(banner4)).toBeCloseTo(detailOf(1980, 496, 990, 248), 5)
    expect(targetDetail(banner4)).toBeCloseTo(1.37, 2)
    // 2752 wide stored at ~1980: about 0.72 of the original's pixels
    expect(wantedScale(banner4)).toBeCloseTo(0.72, 2)
  })
  it('a free crop uses its own screen width and detail 1.00', () => {
    const c: ImageCrop = { id: 'free', x: 0, y: 0, w: 1000, h: 500, screenW: 400 }
    expect(screenOf(c)).toEqual([400, 200])
    expect(targetDetail(c)).toBe(1)
  })
  it('slack and parallax widen the region it needs, inside the image', () => {
    const r = regionOf({ ...square, slack: 10, parallax: 6 }, bar())
    // 16 UI pixels on a 300-wide square of 560 original pixels: about 30 pixels each side
    expect(r.x).toBe(2070)
    expect(r.w).toBe(560 + 60)
    expect(regionOf({ ...banner4, slack: 20 }, bar()).x).toBe(0)
  })
  it('a new crop is as large as fits, centred, with a free id', () => {
    const o = bar([{ ...banner4, id: 'banner248' }])
    const c = newCrop(o, 'banner248')
    expect(c.id).toBe('banner2482')
    expect(c.w).toBe(2752)
    expect(c.h).toBe(Math.round(2752 * 248 / 990))
    const sq = newCrop(o, 'square')
    expect([sq.w, sq.h]).toEqual([1536, 1536])
    expect(fitShape({ ...sq, w: 900, h: 300 }, o).h).toBe(900)
  })
})

describe('Save and the game index', () => {
  it('re-indexes only when a file the index reads was written', () => {
    expect(indexReads('sagaforge/originals.json')).toBe(false)
    expect(indexReads('sagaforge/quests/x.quest.json')).toBe(false)
    expect(indexReads('sagaforge/originals/ilab_bar.jpg')).toBe(false)
    expect(indexReads('IMAGE_CREDITS.csv')).toBe(false)
    expect(indexReads('sagaforge/project.json')).toBe(true)
    expect(indexReads('data/campaign/rules.csv')).toBe(true)
    expect(indexReads('graphics/illustrations/x.png')).toBe(true)
    expect(indexReads('data\\config\\settings.json')).toBe(true)
  })
})

describe('detail grades', () => {
  it('green at the 819 × 512 target (1.00+), red below vanilla 480 × 300 (~0.34), yellow between', () => {
    expect(PIXEL_DETAIL).toBeCloseTo(detailOf(480, 300, 480, 300), 6)
    expect(PIXEL_DETAIL).toBeCloseTo(0.343, 3)
    expect(detailGrade(detailOf(819, 512, 480, 300))).toBe('good')
    expect(detailGrade(1.4)).toBe('good')
    expect(detailGrade(0.66)).toBe('mid')
    expect(detailGrade(detailOf(480, 300, 480, 300))).toBe('mid')
    expect(detailGrade(0.31)).toBe('low')
  })
})

describe('batches and costs (the 4:1 → 6:1 scenario)', () => {
  it('the 4:1 banner alone is 1982 × 495: a 2048 × 512 texture, 4 MB', () => {
    const l = boxLayout(bar([banner4]), [banner4], 'banner4')
    expect([l.w, l.h]).toEqual([1982, 495])
    expect(l.tex).toMatchObject({ texW: 2048, texH: 512, mb: 4 })
  })
  it('a 6:1 inside the 4:1 shares its file: a slice at the same sharpness, no extra memory', () => {
    const o = bar([banner4, banner6])
    const sug = suggestBatches(o)
    expect(sug).toEqual([{ id: 'banner4_banner6', crops: ['banner4', 'banner6'], mode: 'box' }])
    const l = boxLayout(o, [banner4, banner6], 'x')
    expect(l.tex.mb).toBe(4)
    const s6 = l.slices.find((s) => s.crop === 'banner6')!
    expect(s6.rect.y).toBeCloseTo((560 - 380) * (495 / 688), 3)
    // the 6:1 is stored at the 4:1's scale: sharper than it asks for
    expect(s6.detail).toBeGreaterThan(s6.wanted)
  })
  it('a square far from the banners gets its own file (a shared box would be 16 MB)', () => {
    const o = bar([banner4, banner6, square])
    const sug = suggestBatches(o)
    expect(sug.map((b) => b.crops)).toEqual([['banner4', 'banner6'], ['square']])
    const opts = costOptions(o)
    const by = Object.fromEntries(opts.map((x) => [x.id, x]))
    expect(by.suggested.mb).toBe(5)
    // the 6:1 alone wants 1536 × 256 (2048 × 256, 2 MB)
    expect(by.single.mb).toBe(4 + 2 + 1)
    // the whole image at the square's scale: 2515 × 1404, a 4096 × 2048 texture
    expect(by.whole.mb).toBe(32)
    expect(boxLayout(o, [banner4, square], 'x').tex.mb).toBe(16)
  })
  it('packing puts crops side by side, each at its own scale, padded', () => {
    const a: ImageCrop = { id: 'a', shape: 'square', x: 0, y: 0, w: 512, h: 512 }
    const b: ImageCrop = { id: 'b', shape: 'square', x: 2200, y: 1000, w: 512, h: 512 }
    const o = bar([a, b])
    const p = packLayout(o, [a, b], 'ab')
    expect(p.parts).toHaveLength(2)
    expect(p.tex.texW * p.tex.texH).toBeLessThanOrEqual(2048 * 1024)
    // a gap of 2 × 2 pixels between neighbours, none at the file's own edges
    const [l, r] = [...p.parts].sort((x, y) => x.dst.x - y.dst.x || x.dst.y - y.dst.y)
    expect(Math.max(r.dst.x - (l.dst.x + l.dst.w), r.dst.y - (l.dst.y + l.dst.h))).toBeGreaterThanOrEqual(4)
    expect(Math.min(...p.parts.map((x) => x.dst.x))).toBe(0)
    // no padding at the file's edges: a 512 and a 500 share a 1024 × 512 texture (512 + 4 + 500)
    const b500: ImageCrop = { ...b, w: 500, h: 500 }
    expect(packLayout(bar([a, b500]), [a, b500], 'ab').tex.mb).toBe(2)
    expect(p.tex.mb).toBeLessThan(boxLayout(o, [a, b], 'ab').tex.mb)
    expect(shelfPack([{ w: 600, h: 600 }], 512, 512)).toBeNull()
  })
  it('the author\'s own grouping: crops left out get a file each', () => {
    const o = bar([banner4, banner6, square], { batches: [{ id: 'mine', crops: ['banner4', 'square'], mode: 'pack' }] })
    expect(batchesOf(o).map((b) => b.id)).toEqual(['mine', 'banner6'])
    expect(costOptions(o).some((x) => x.id === 'yours')).toBe(true)
  })
})

describe('licensing, build jobs and credits', () => {
  const vanilla: ImageOriginal = { id: 'ilab_raid', ref: { path: 'graphics/illustrations/raid_covert_result.jpg', source: 'starsector-core' }, w: 480, h: 300, credit: { own: false, author: 'Fractal Softworks', source: 'Starsector', sourceMod: 'starsector-core' }, crops: [{ id: 'top', shape: 'banner165', x: 0, y: 0, w: 480, h: 80 }] }
  it('someone else\'s image is used in place: no build, a slice of the game\'s file', () => {
    expect(isThirdParty(vanilla)).toBe(true)
    expect(mayBuild(vanilla)).toBe(false)
    expect(buildJobs([vanilla])).toEqual([])
    expect(cropSlice(vanilla, 'top')).toMatchObject({ path: 'graphics/illustrations/raid_covert_result.jpg', rect: { x: 0, y: 0, w: 480, h: 80 } })
  })
  it('a copy of someone else\'s image is an error unless permitted', () => {
    const copied: ImageOriginal = { ...bar([banner4]), credit: { own: false, author: 'Someone', source: 'Other mod' } }
    expect(mayBuild(copied)).toBe(false)
    expect(originalHints(copied).some((h) => h.level === 'error' && /no copies/.test(h.text))).toBe(true)
    const ok = { ...copied, credit: { ...copied.credit, permission: true, permissionNote: 'asked on the forum, 2026-11-30' } }
    expect(mayBuild(ok)).toBe(true)
    expect(buildJobs([ok])).toHaveLength(1)
  })
  it('build jobs: one per batch, with a key that follows the pixels', () => {
    const o = bar([banner4, banner6])
    const [j] = buildJobs([o])
    expect(j.path).toBe('graphics/sagaforge/ilab_bar_banner4_banner6.png')
    expect([j.w, j.h]).toEqual([1982, 495])
    const moved = bar([banner4, { ...banner6, y: 561 }])
    expect(buildJobs([moved])[0].key).toBe(j.key)
    const changed = bar([{ ...banner4, y: 381 }, banner6])
    expect(buildJobs([changed])[0].key).not.toBe(j.key)
    expect(buildJobs([o], { 'sagaforge/originals/ilab_bar.jpg': { w: 2752, h: 1536, hash: 'h2' } })[0].key).not.toBe(j.key)
    // the file is gone: nothing is built from it
    expect(buildJobs([o], { other: { w: 1, h: 1, hash: '' } })).toEqual([])
    expect(cropSlice(o, 'banner6')!.path).toBe(batchPath(o, { id: 'banner4_banner6' }))
  })
  it('the credits record lists others\' images only: used in place, or copied with permission (the author\'s own are left out)', () => {
    const permitted = bar([banner4], { id: 'ilab_theirs', credit: { own: false, author: 'Someone', source: 'Other mod', permission: true, permissionNote: 'asked on the forum' } })
    const noted = { ...vanilla, credit: { ...vanilla.credit, permissionNote: 'test' } }
    const t = creditsText([bar([banner4]), noted, bar([], { id: 'ilab_unused' }), permitted], 'Image Lab Mod', 'LastAi')!
    const lines = t.trim().split('\n')
    expect(lines[0]).toBe(CREDITS_HEAD)
    expect(lines[1]).toBe('file,original,source,author,licence,permission')
    expect(lines[2]).toContain('(in place) graphics/illustrations/raid_covert_result.jpg')
    expect(lines[2]).toContain('Fractal Softworks')
    expect(lines[2]).toContain('"used in place, not copied; test"')
    expect(lines[3]).toBe('graphics/sagaforge/ilab_theirs_banner4.png,ilab_bar.jpg,Other mod,Someone,,permission: asked on the forum')
    expect(lines).toHaveLength(4)
    expect(creditsText([bar([banner4])], 'x', 'y')).toBeNull()
    expect(isOurCredits(t)).toBe(true)
    expect(isOurCredits('file,author\n')).toBe(false)
    expect(creditsText([], 'x', 'y')).toBeNull()
  })
})

describe('the original changed on disk', () => {
  it('same size: rebuilt; another size: a warning when the crops fit, an error when not', () => {
    const o = bar([banner4, square])
    expect(originalChange(o, { w: 2752, h: 1536, hash: 'h1' })).toEqual({ kind: 'same' })
    expect(originalChange(o, { w: 2752, h: 1536, hash: 'h9' })).toEqual({ kind: 'content' })
    expect(originalChange(o, { w: 2800, h: 1600, hash: 'h9' })).toEqual({ kind: 'size', fits: true, outside: [] })
    expect(originalChange(o, { w: 2000, h: 1536, hash: 'h9' })).toEqual({ kind: 'size', fits: false, outside: ['banner4', 'square'] })
    expect(originalChange(o, undefined)).toEqual({ kind: 'missing' })
  })
  it('the same picture at another size: the crops scale to frame the same parts (the 2752 upscale → its 1376 × 768 source)', () => {
    const o = bar([banner4, banner6, square])
    const small = { w: 1376, h: 768, hash: 'src' }
    expect(sameProportions(o, small)).toBe(true)
    expect(sameProportions(o, { w: 1376, h: 1376 })).toBe(false)
    const n = scaleToFile(o, small)
    expect([n.w, n.h, n.hash]).toEqual([1376, 768, 'src'])
    expect(n.crops.find((c) => c.id === 'square')).toMatchObject({ x: 1050, y: 450, w: 280, h: 280 })
    // shapes stay exact, inside the image
    const b4 = n.crops.find((c) => c.id === 'banner4')!
    expect(b4.w).toBe(1376)
    expect(b4.h).toBe(Math.round(1376 * 248 / 990))
    expect(originalChange(n, small)).toEqual({ kind: 'same' })
    // the honest sharpness: the real picture can't give the banner its chosen size
    // (0.66: under the 1.00 target, still sharper than vanilla's 480 × 300 illustrations)
    expect(originalHints(n).some((h) => h.crop === 'banner4' && /reaches 0\.66, sharper than vanilla's illustrations \(0\.34\)/.test(h.text))).toBe(true)
    // Problems points at the scaling
    const DEF2: TestModDef = { id: 'ImageLabMod', name: 'Image Lab Mod', prefix: 'ilab_', version: '0.1.0', description: 'test', model: () => emptyModel('ilab_') }
    const m: ModModel = { ...emptyModel('ilab_'), originals: [o] }
    const probs = originalProblems({ model: m, index: {} as GameIndex, defs: {} as never, loaded: { ...testModState(DEF2, m, {}), originalFiles: { [o.file!]: small } }, rules: null, styleChecks: false })
    expect(probs.some((p) => p.level === 'error' && /Scale the crops to it/.test(p.message))).toBe(true)
  })
  it('hints: a sharper crop sharing a box is only mentioned when splitting saves memory', () => {
    expect(originalHints(bar([banner4, banner6])).some((h) => /shares the box/.test(h.text))).toBe(false)
    // a large square wanting little detail, boxed with the sharp banner: stored far sharper than it needs
    const far: ImageCrop = { id: 'far', shape: 'square', x: 0, y: 0, w: 1000, h: 1000, detail: 0.3 }
    const mine = bar([banner4, far], { batches: [{ id: 'both', crops: ['banner4', 'far'], mode: 'box' }] })
    expect(originalHints(mine).some((h) => /"far" is stored/.test(h.text) && /would take/.test(h.text))).toBe(true)
  })
  it('hints: a crop the original can\'t make sharp enough', () => {
    const small: ImageCrop = { id: 'tiny', shape: 'banner248', x: 0, y: 0, w: 800, h: 200 }
    expect(originalHints(bar([small])).some((h) => h.crop === 'tiny' && /softer than vanilla/.test(h.text))).toBe(true)
  })
})

describe('image file headers', () => {
  it('reads PNG, GIF and JPEG sizes', () => {
    const png = encodePng({ w: 3, h: 2, data: new Uint8Array(24).fill(255) }, deflate)
    expect(imageDims(png)).toEqual({ w: 3, h: 2 })
    expect(imageDims(new Uint8Array([0x47, 0x49, 0x46, 0x38, 0x39, 0x61, 10, 0, 20, 0, 0]))).toEqual({ w: 10, h: 20 })
    const jpg = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0, 4, 0, 0, 0xff, 0xc0, 0, 11, 8, 0x06, 0x00, 0x0a, 0xc0, 3, 0, 0, 0, 0, 0])
    expect(imageDims(jpg)).toEqual({ w: 2752, h: 1536 })
  })
})

describe('pixels', () => {
  const solid = (w: number, h: number, rgba: number[]): Rgba => { const d = new Uint8Array(w * h * 4); for (let i = 0; i < w * h; i++) d.set(rgba, i * 4); return { w, h, data: d } }
  it('PNG round trip, with the stamp', () => {
    const img = solid(5, 4, [10, 200, 30, 128])
    img.data.set([255, 0, 0, 255], 0)
    const png = encodePng(img, deflate, 'abc123')
    expect(readStamp(png)).toBe('abc123')
    const back = decodePng(png, inflate)
    expect(back.w).toBe(5)
    expect(Array.from(back.data)).toEqual(Array.from(img.data))
    expect(readStamp(encodePng(img, deflate))).toBeNull()
    // opaque images are written as RGB
    const op = encodePng(solid(2, 2, [1, 2, 3, 255]), deflate)
    expect(op[25]).toBe(2)
    expect(Array.from(decodePng(op, inflate).data.subarray(0, 4))).toEqual([1, 2, 3, 255])
  })
  it('area-average downscale; transparent pixels don\'t darken', () => {
    const c = solid(4, 2, [0, 0, 0, 255])
    for (let x = 0; x < 4; x += 2) for (let y = 0; y < 2; y++) c.data.set([255, 255, 255, 255], (y * 4 + x) * 4)
    const g = resample(c, { x: 0, y: 0, w: 4, h: 2 }, 2, 1)
    expect(Array.from(g.data.subarray(0, 4))).toEqual([128, 128, 128, 255])
    const half = solid(2, 1, [200, 100, 50, 255])
    half.data.set([0, 0, 0, 0], 4)
    const h = resample(half, { x: 0, y: 0, w: 2, h: 1 }, 1, 1)
    expect(Array.from(h.data)).toEqual([200, 100, 50, 128])
  })
  it('a packed job places parts and repeats their edges into the padding', () => {
    const src = solid(8, 8, [0, 0, 255, 255])
    for (let y = 0; y < 8; y++) for (let x = 4; x < 8; x++) src.data.set([255, 0, 0, 255], (y * 8 + x) * 4)
    const out = composeJob(src, { w: 12, h: 8, pad: 2, parts: [{ crop: 'a', src: { x: 0, y: 0, w: 4, h: 4 }, dst: { x: 2, y: 2, w: 4, h: 4 } }, { crop: 'b', src: { x: 4, y: 0, w: 4, h: 4 }, dst: { x: 8, y: 2, w: 2, h: 2 } }] })
    const px = (x: number, y: number) => Array.from(out.data.subarray((y * 12 + x) * 4, (y * 12 + x) * 4 + 4))
    expect(px(2, 2)).toEqual([0, 0, 255, 255])
    expect(px(0, 0)).toEqual([0, 0, 255, 255])
    expect(px(8, 2)).toEqual([255, 0, 0, 255])
    expect(px(11, 3)).toEqual([255, 0, 0, 255])
  })
})

describe('Export and Problems', () => {
  const DEF: TestModDef = { id: 'ImageLabMod', name: 'Image Lab Mod', prefix: 'ilab_', version: '0.1.0', description: 'test', model: () => emptyModel('ilab_') }
  const index = { sources: [], factions: [], people: [], markets: [], systems: [], items: [], hulls: [], weapons: [], hullmods: [], industries: [], variants: [], codeSystems: [], places: [], illustrations: [] } as unknown as GameIndex
  const model = (originals: ImageOriginal[]): ModModel => ({ ...emptyModel('ilab_'), originals })
  const ctx = (m: ModModel, files?: Record<string, { w: number; h: number; hash: string }>): CheckContext => ({ model: m, index, defs: {} as never, loaded: { ...testModState(DEF, m, {}), ...(files ? { originalFiles: files } : {}) }, rules: null, styleChecks: false })

  it('the plan file holds the originals', () => {
    const t = planTexts(model([bar([banner4])]))['sagaforge/originals.json']
    expect(JSON.parse(t).originals[0].crops[0].id).toBe('banner4')
    expect(planTexts(model([]))['sagaforge/originals.json']).toBeUndefined()
  })
  it('Export writes the credits record, and leaves a hand-made one alone', () => {
    const vanilla: ImageOriginal = { id: 'ilab_raid', ref: { path: 'graphics/illustrations/x.jpg', source: 'starsector-core' }, w: 480, h: 300, credit: { own: false, author: 'Fractal Softworks', source: 'Starsector' }, crops: [{ id: 'top', x: 0, y: 0, w: 480, h: 80 }] }
    const m = model([bar([banner4]), vanilla])
    const plan = planExport(m, testModState(DEF, m, {}), index, null, {})
    const w = plan.writes.find((x) => x.path === 'IMAGE_CREDITS.csv')!
    expect(w.text).toContain('(in place) graphics/illustrations/x.jpg')
    expect(w.text).not.toContain('ilab_bar_banner4')
    // only the author's own images: no credits file
    expect(planExport(model([bar([banner4])]), testModState(DEF, model([bar([banner4])]), {}), index, null, {}).writes.some((x) => x.path === 'IMAGE_CREDITS.csv')).toBe(false)
    const hand = planExport(m, testModState(DEF, m, { 'IMAGE_CREDITS.csv': 'my own credits\n' }), index, null, {})
    expect(hand.writes.some((x) => x.path === 'IMAGE_CREDITS.csv')).toBe(false)
    expect(hand.problems.some((p) => /written by hand/.test(p.message))).toBe(true)
  })
  it('what Export does with built files: build, keep, remove, never overwrite a hand-made file', () => {
    const jobs = buildJobs([bar([banner4, banner6, square])])
    const [a, b] = jobs
    const plan = imageExportPlan(jobs, [{ path: a.path, stamp: a.key }, { path: b.path, stamp: null }, { path: 'graphics/sagaforge/old.png', stamp: 'x' }, { path: 'graphics/sagaforge/mine.png', stamp: null }])
    expect(plan.same.map((j) => j.path)).toEqual([a.path])
    expect(plan.blocked).toEqual([b.path])
    expect(plan.remove).toEqual(['graphics/sagaforge/old.png'])
    expect(imageExportPlan(jobs, [{ path: a.path, stamp: 'stale' }]).build.map((j) => j.path)).toEqual(jobs.map((j) => j.path))
  })
  it('Problems: a changed size, a crop outside, a copy without permission, another mod not a dependency', () => {
    const o = bar([banner4, square])
    const same = originalProblems(ctx(model([o]), { [o.file!]: { w: 2752, h: 1536, hash: 'h1' } }))
    expect(same.filter((p) => p.level === 'error' || p.level === 'warning')).toEqual([])
    const bigger = originalProblems(ctx(model([o]), { [o.file!]: { w: 3000, h: 1700, hash: 'h2' } }))
    expect(bigger.some((p) => p.level === 'warning' && /still fits/.test(p.message))).toBe(true)
    const smaller = originalProblems(ctx(model([o]), { [o.file!]: { w: 2000, h: 1536, hash: 'h2' } }))
    expect(smaller.some((p) => p.level === 'error' && /banner4, square lie outside/.test(p.message))).toBe(true)
    expect(originalProblems(ctx(model([o]), {})).some((p) => /isn't in the mod/.test(p.message))).toBe(true)
    const copy = { ...o, credit: { own: false, source: 'Other mod', author: 'X' } }
    expect(originalProblems(ctx(model([copy]))).some((p) => p.level === 'error' && /no copies/.test(p.message))).toBe(true)
    const theirs: ImageOriginal = { id: 'ilab_theirs', ref: { path: 'graphics/x.png', source: 'other_mod' }, w: 100, h: 100, credit: { own: false, author: 'X', source: 'Other', sourceMod: 'other_mod' }, crops: [{ id: 'a', x: 0, y: 0, w: 50, h: 50 }] }
    expect(originalProblems(ctx(model([theirs]))).some((p) => /dependencies/.test(p.message))).toBe(true)
    expect(originalProblems(ctx(model([{ ...o, id: 'bar' }]))).some((p) => /prefix/.test(p.message))).toBe(true)
  })
})
