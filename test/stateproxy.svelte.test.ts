/**
 * #67 (found by the user, 2026-11-21): edits run on Svelte state in the app. A list created on the
 * state with `(x ??= []).push(...)` was lost (the push went into the plain array, not the state's
 * copy), so an item's first version vanished. These run the edits on real $state (a tiny module
 * compiled with Svelte's compiler, as the app's are).
 */
import fs from 'node:fs'
import path from 'node:path'
import { pathToFileURL } from 'node:url'
import { compileModule } from 'svelte/compiler'
import { beforeAll, describe, expect, it } from 'vitest'
import { editInVersion, resolveItem } from '../src/shared/itemversions'
import { addToGroup, groupsOf } from '../src/shared/imagegroups'

let state: <T>(v: T) => T
let snapshot: <T>(v: T) => T
beforeAll(async () => {
  const js = compileModule('export const state = (v) => { const s = $state(v); return s }\nexport const snapshot = (v) => $state.snapshot(v)\n', { generate: 'client', filename: 'stateproxy.svelte.js' }).js.code
  const dir = path.resolve('.userdata', 'test-tmp')
  fs.mkdirSync(dir, { recursive: true })
  const file = path.join(dir, 'stateproxy.mjs')
  fs.writeFileSync(file, js)
  ;({ state, snapshot } = await import(pathToFileURL(file).href))
})

describe('edits on Svelte state', () => {
  it("an item's first version is kept", () => {
    const p = state<any>({ id: 'vgc_tyger', name: { first: '', last: 'Tyger' }, gender: 'FEMALE' })
    editInVersion(p, ['aotd_vok'], (x: any) => { x.name = { first: '', last: 'Tiger' } })
    editInVersion(p, ['aotd_vok'], (x: any) => { x.gender = 'MALE' })
    expect(snapshot(p).versions).toEqual([{ mods: ['aotd_vok'], set: { 'name.last': 'Tiger', gender: 'MALE' } }])
    expect(resolveItem(p, []).value.gender).toBe('FEMALE')
  })
  it("a kind's first image group is kept", () => {
    const proj = state<any>({})
    addToGroup(proj, 'portrait', 'Cats', ['graphics/portraits/a.png'])
    expect(groupsOf(proj, 'portrait').map((g) => g.images)).toEqual([['graphics/portraits/a.png']])
  })
  it('the old pattern loses the first element (why the fix is needed)', () => {
    const o = state<any>({})
    ;(o.list ??= []).push(1)
    expect(snapshot(o).list).toEqual([])
  })
  // #97 (user, 2026-12-01): "+ Image…" on a visual with no layers added nothing (the same pattern)
  it("a visual's first layer and its Default scenario are kept", async () => {
    const { ensureDefault, fillNewKeys, readSet } = await import('../src/shared/visdefaults')
    const m = state<any>({ visuals: [{ id: 'v1' }] })
    const v = m.visuals[0]
    const find = (id: string) => m.visuals.find((x: any) => x.id === id)
    const before = readSet(v, find)
    ;((v.layers ??= []), v.layers).push({ id: 'l1', type: 'text', text: '{$global.x}' })
    fillNewKeys(v, find, before, {})
    expect(snapshot(m).visuals[0].layers.map((l: any) => l.id)).toEqual(['l1'])
    expect(snapshot(m).visuals[0].preview.scenarios[0]).toEqual({ name: 'Default', values: { '$global.x': 'x' } })
    const w = state<any>({ id: 'w' })
    ensureDefault(w, () => undefined, {})
    expect(snapshot(w).preview.scenarios.map((s: any) => s.name)).toEqual(['Default'])
  })
})

/** The editor's edits run on Svelte state: `(x ??= []).push(…)` must re-read the list, as `((x ??= []), x)`. */
describe('no lost first element in the editor code', () => {
  it('the renderer has no `(x ??= [])` or `(x ??= {…})` used without reading x again', () => {
    const root = path.resolve('src/renderer/src')
    const files: string[] = []
    const walk = (d: string) => { for (const e of fs.readdirSync(d, { withFileTypes: true })) { const p = path.join(d, e.name); if (e.isDirectory()) walk(p); else if (/\.(svelte|ts)$/.test(e.name)) files.push(p) } }
    walk(root)
    const risky = /\(([A-Za-z_$][\w$.]*(?:\[[\w$.]+\])?) \?\?= (?:\[\]|\{[^(){}]*\})\)(?!, \1\))/g
    const found: string[] = []
    for (const f of files) {
      fs.readFileSync(f, 'utf8').split('\n').forEach((line, i) => {
        for (const mt of line.matchAll(risky)) {
          const after = line.slice((mt.index ?? 0) + mt[0].length)
          // the safe forms: ((x ??= []), x) and (x ??= [], x)
          if (after.startsWith(`, ${mt[1]})`)) continue
          found.push(`${path.relative(root, f)}:${i + 1}: ${mt[0]}`)
        }
      })
    }
    expect(found).toEqual([])
  })
})

describe('renaming a setting on Svelte state', () => {
  it('reaches version tokens and keys', async () => {
    const { renameSetting } = await import('../src/shared/settings')
    const m = state<any>({ project: { settings: [{ id: 'a_x' }] }, people: [{ id: 'p', versions: [{ mods: ['setting:a_x=on'], set: { gender: 'MALE' } }] }], testProfiles: [{ flags: { '$global.a_x': 'true' } }] })
    renameSetting(m, 'a_x', 'a_y')
    expect(snapshot(m).people[0].versions[0].mods).toEqual(['setting:a_y=on'])
    expect(snapshot(m).testProfiles[0].flags).toEqual({ '$global.a_y': 'true' })
  })
})
