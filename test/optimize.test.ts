import { describe, it, expect } from 'vitest'
import { allBuildJobs, allCreditsText, applyEstimate, builtMb, cropSliceIn, effectiveFiles, estimatePacking, planOriginals, type OptimizedPlan } from '../src/shared/optimize'
import { composeJob, type Rgba } from '../src/shared/imagebuild'
import { originalProblems } from '../src/shared/checks/originals'
import { emptyModel, planTexts, type ModModel } from '../src/shared/serialize'
import { testModState, type TestModDef } from './fixtures/testmod'
import type { ImageCrop, ImageOriginal } from '../src/shared/originals'
import type { GameIndex } from '../src/shared/api'

// Crops that want more pixels than their originals have are stored 1:1, so their file sizes are exact:
// a 700 × 700 (a 1024 × 1024 texture, 4 MB) and a 300 × 1000 (512 × 1024, 2 MB) fit together in 1024 × 1024.
const own = (id: string, w: number, h: number, crops: ImageCrop[], extra: Partial<ImageOriginal> = {}): ImageOriginal => ({ id, file: `sagaforge/originals/${id}.png`, w, h, hash: `${id}-h`, credit: { own: true }, crops, ...extra })
const big: ImageCrop = { id: 'big', x: 10, y: 10, w: 700, h: 700, screenW: 700 }
const tall: ImageCrop = { id: 'tall', x: 0, y: 0, w: 300, h: 1000, screenW: 300 }
const A = () => own('ilab_a', 800, 800, [big])
const B = () => own('ilab_b', 400, 1100, [tall])

describe('optimized packing across originals', () => {
  it('the estimate packs the two originals\' files into one: 6 MB → 4 MB', () => {
    const est = estimatePacking([A(), B()], ['ilab_a', 'ilab_b'], 'ilab_')
    expect(est.perImage).toEqual({ files: 2, mb: 6 })
    expect(est.optimized.files).toBe(1)
    expect(est.optimized.mb).toBe(4)
    expect(est.plan).toHaveLength(1)
    expect(est.plan[0].id).toBe('ilab_packed1')
    expect(est.plan[0].units.map((u) => u.original)).toEqual(['ilab_a', 'ilab_b'])
  })
  it('only the mod\'s own files take part; files that gain nothing stay per image', () => {
    const theirs: ImageOriginal = { id: 'ilab_v', ref: { path: 'graphics/x.png', source: 'starsector-core' }, w: 480, h: 300, credit: { own: false }, crops: [{ id: 'c', x: 0, y: 0, w: 100, h: 100 }] }
    const sq = own('ilab_sq', 600, 600, [{ id: 'sq', shape: 'square', x: 0, y: 0, w: 512, h: 512 }])
    const est = estimatePacking([A(), B(), theirs, sq], ['ilab_a', 'ilab_b', 'ilab_v', 'ilab_sq'], 'ilab_')
    expect(est.skipped.map((s) => s.id)).toEqual(['ilab_v'])
    // the square (512 × 512, nothing wasted) stays on its own
    expect(est.optimized.alone).toBe(1)
    expect(est.plan.flatMap((f) => f.units.map((u) => u.original))).not.toContain('ilab_sq')
  })
  it('Export builds the active plan: one shared file with parts from both originals', () => {
    const est = estimatePacking([A(), B()], ['ilab_a', 'ilab_b'], 'ilab_')
    const plan = applyEstimate(undefined, est)
    expect(plan.active).toBe(true)
    const jobs = allBuildJobs([A(), B()], plan)
    expect(jobs.map((j) => j.path)).toEqual(['graphics/sagaforge/ilab_packed1.png'])
    expect(new Set(jobs[0].parts.map((p) => p.original))).toEqual(new Set(['sagaforge/originals/ilab_a.png', 'sagaforge/originals/ilab_b.png']))
    expect(builtMb([A(), B()], plan)).toBe(4)
    const s = cropSliceIn([A(), B()], plan, 'ilab_b', 'tall')!
    expect(s.path).toBe('graphics/sagaforge/ilab_packed1.png')
    // per image (the switch off): each original's own file again, and the plan is kept
    const off: OptimizedPlan = { ...plan, active: false }
    expect(allBuildJobs([A(), B()], off).map((j) => j.path)).toEqual(['graphics/sagaforge/ilab_a_big.png', 'graphics/sagaforge/ilab_b_tall.png'])
    expect(builtMb([A(), B()], off)).toBe(6)
    expect(planOriginals(off)).toEqual(['ilab_a', 'ilab_b'])
  })
  it('a changed crop makes its shared file fall back to per image (with the reason); a new crop gets its own file', () => {
    const plan = applyEstimate(undefined, estimatePacking([A(), B()], ['ilab_a', 'ilab_b'], 'ilab_'))
    const moved = [own('ilab_a', 800, 800, [{ ...big, x: 20 }]), B()]
    const eff = effectiveFiles(moved, plan)
    expect(eff.shared).toEqual([])
    expect(eff.stale[0].why).toEqual(['ilab_a: big changed'])
    expect(allBuildJobs(moved, plan).map((j) => j.path)).toEqual(['graphics/sagaforge/ilab_a_big.png', 'graphics/sagaforge/ilab_b_tall.png'])
    // the original's file replaced (same size): its checksum changed
    expect(effectiveFiles([A(), B()], plan, { 'sagaforge/originals/ilab_a.png': { w: 800, h: 800, hash: 'new' }, 'sagaforge/originals/ilab_b.png': { w: 400, h: 1100, hash: 'ilab_b-h' } }).stale[0].why).toEqual(["ilab_a's file changed"])
    // a new crop: the shared file stays, the new crop gets a file of its own
    const more = [own('ilab_a', 800, 800, [big, { id: 'extra', x: 0, y: 0, w: 50, h: 50, screenW: 50 }]), B()]
    expect(allBuildJobs(more, plan).map((j) => j.path).sort()).toEqual(['graphics/sagaforge/ilab_a_extra.png', 'graphics/sagaforge/ilab_packed1.png'])
    // re-optimizing replaces the plan's files for those originals
    const again = applyEstimate(plan, estimatePacking(moved, ['ilab_a', 'ilab_b'], 'ilab_'))
    expect(effectiveFiles(moved, again).stale).toEqual([])
    expect(again.files).toHaveLength(1)
  })
  it('Problems warns while the active plan has fallen back', () => {
    const DEF: TestModDef = { id: 'ImageLabMod', name: 'Image Lab Mod', prefix: 'ilab_', version: '0.1.0', description: 'test', model: () => emptyModel('ilab_') }
    const plan = applyEstimate(undefined, estimatePacking([A(), B()], ['ilab_a', 'ilab_b'], 'ilab_'))
    const m: ModModel = { ...emptyModel('ilab_'), originals: [own('ilab_a', 800, 800, [{ ...big, y: 30 }]), B()], optimized: plan }
    const ctx = { model: m, index: {} as GameIndex, defs: {} as never, loaded: testModState(DEF, m, {}), rules: null, styleChecks: false }
    expect(originalProblems(ctx).some((p) => p.level === 'warning' && /ilab_packed1 has fallen back to per image \(ilab_a: big changed\)/.test(p.message))).toBe(true)
    m.optimized = { ...plan, active: false }
    expect(originalProblems(ctx).some((p) => /fallen back/.test(p.message))).toBe(false)
    // saved with the originals
    expect(JSON.parse(planTexts({ ...m, optimized: plan })['sagaforge/originals.json']).optimized.files[0].id).toBe('ilab_packed1')
  })
  it('credits: a shared file is listed only when it holds someone else\'s image (copied with permission)', () => {
    const theirsB = (): ImageOriginal => ({ ...B(), credit: { own: false, author: 'Someone', source: 'Other mod', permission: true, permissionNote: 'asked' } })
    const plan = applyEstimate(undefined, estimatePacking([A(), theirsB()], ['ilab_a', 'ilab_b'], 'ilab_'))
    const t = allCreditsText([A(), theirsB()], plan, 'Image Lab Mod', 'LastAi')!
    expect(t).toContain('graphics/sagaforge/ilab_packed1.png,ilab_b.png,Other mod,Someone,,ilab_b: permission: asked')
    expect(t).not.toContain('ilab_a.png')
    // only the author's own: nothing to credit
    expect(allCreditsText([A(), B()], applyEstimate(undefined, estimatePacking([A(), B()], ['ilab_a', 'ilab_b'], 'ilab_')), 'x', 'y')).toBeNull()
  })
  it('a shared file is composed from several originals', () => {
    const solid = (w: number, h: number, v: number): Rgba => ({ w, h, data: new Uint8Array(w * h * 4).map((_, i) => (i % 4 === 3 ? 255 : v)) })
    const srcs: Record<string, Rgba> = { a: solid(4, 4, 10), b: solid(4, 4, 200) }
    const out = composeJob((o) => srcs[o ?? 'a'], { w: 8, h: 4, pad: 0, parts: [{ crop: 'x', src: { x: 0, y: 0, w: 4, h: 4 }, dst: { x: 0, y: 0, w: 4, h: 4 }, original: 'a' }, { crop: 'y', src: { x: 0, y: 0, w: 4, h: 4 }, dst: { x: 4, y: 0, w: 4, h: 4 }, original: 'b' }] })
    expect(out.data[0]).toBe(10)
    expect(out.data[4 * 4]).toBe(200)
  })
})
