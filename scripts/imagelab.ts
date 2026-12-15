/**
 * Images plan (docs/IMAGES-PLAN.md): sets up mods\ImageLabMod for trying originals, crops and batches,
 * the way the app's Save and Export would (Saga Forge's own serialize/export code and write guard):
 *   - the user's bar picture (D:\ModTools\assets, our own art) as an original, with the crops of the
 *     user's sketch (2026-11-30): 4:1 and 6:1 banners (the 6:1 inside the 4:1), a square, a portrait;
 *   - the card sheet (assets, ours) with four aces, small crops for packing across originals;
 *   - vanilla's raid_covert_result used where it is (never copied), with a crop of its top part.
 * Originals added in the app are kept.
 * Export's credits record is written here; the image files themselves are built by the app's Export
 * (JPEG decoding is Chromium's), so run Export once in Saga Forge after this.
 *
 * Run from tools/saga-forge with Saga Forge closed (or without ImageLabMod open):
 *   npx jiti scripts/imagelab.ts            apply, save, export
 *   npx jiti scripts/imagelab.ts --dry      only print what would change
 */
import fs from 'node:fs'
import path from 'node:path'
import crypto from 'node:crypto'
import { writeFiles, loadProject } from '../src/main/modproject'
import { buildIndex, detectInstall } from '../src/main/gameindex'
import { modelFromProject, modelToWrites } from '../src/shared/serialize'
import { planExport } from '../src/shared/export'
import { checkModel } from '../src/shared/checks'
import { defsFor } from '../src/shared/defs'
import type { ValidInstall } from '../src/shared/api'
import { imageDims, type ImageOriginal } from '../src/shared/originals'

const ROOT = path.resolve(__dirname, '..', '..', '..')
const MODS = path.join(ROOT, 'mods')
const MOD_DIR = path.join(MODS, 'ImageLabMod')
const BAR = path.join(ROOT, 'assets', fs.readdirSync(path.join(ROOT, 'assets')).find((f) => f.startsWith('Bartender_')) ?? 'missing.jpg')
const BAR_TO = 'sagaforge/originals/ilab_bar.jpg'
const GAME = process.env.STARSECTOR_DIR ?? 'D:/Starsector'
const rules = { modsRoot: MODS, gameRoot: GAME, gameMods: false }

async function state() {
  const install = detectInstall(GAME) as ValidInstall
  const cache = await buildIndex(install, { mode: 'workspace', workspaceDir: MODS, activeModDir: MOD_DIR })
  const src = cache.sources.find((s) => s.id === 'ImageLabMod')
  if (!src) throw new Error('no source ImageLabMod')
  return { install, cache, loaded: await loadProject(cache, src) }
}

async function main() {
  const dry = process.argv.includes('--dry')
  const bytes = fs.readFileSync(BAR)
  const dims = imageDims(new Uint8Array(bytes))
  if (!dims) throw new Error(`can't read ${BAR}`)
  const hash = crypto.createHash('sha1').update(bytes).digest('hex')

  let { install, cache, loaded } = await state()
  const m = modelFromProject(loaded)
  m.project.prefix = 'ilab_'
  const raid = cache.index.illustrations?.find((i) => i.key === 'raid_covert_result')
  if (!raid) throw new Error('vanilla raid_covert_result not in the index')
  const bar: ImageOriginal = {
    id: 'ilab_bar', name: 'The bar', file: BAR_TO, w: dims.w, h: dims.h, hash,
    credit: { own: true, author: 'LastAi' },
    crops: [
      // as in the user's sketch of this picture (2026-11-30), in its pixels
      { id: 'banner4', shape: 'banner248', x: 0, y: 692, w: 2752, h: 689 },
      { id: 'banner6', shape: 'banner165', x: 0, y: 832, w: 2752, h: 459 },
      { id: 'square', shape: 'square', x: 2120, y: 880, w: 575, h: 575 },
      { id: 'bartender', shape: 'portrait23', x: 917, y: 535, w: 663, h: 995 }
    ]
  }
  const rv: ImageOriginal = {
    id: 'ilab_raid', name: 'Vanilla: raid, covert', ref: { path: raid.path, source: raid.definedBy }, w: 0, h: 0,
    credit: { own: false, author: 'Fractal Softworks', source: 'Starsector', sourceMod: 'starsector-core' },
    crops: [{ id: 'top', shape: 'banner165', x: 0, y: 0, w: 480, h: 80 }]
  }
  const rawBytes = fs.readFileSync(path.join(cache.sources.find((s) => s.id === raid.definedBy)!.dir, ...raid.path.split('/')))
  const rd = imageDims(new Uint8Array(rawBytes))!
  rv.w = rd.w; rv.h = rd.h
  // the card sheet (assets\, our own art): four aces, small free-shape crops for packing across originals
  const CARDS = path.join(ROOT, 'assets', fs.readdirSync(path.join(ROOT, 'assets')).find((f) => f.startsWith('Simple_card_deck')) ?? 'missing.jpg')
  const cardBytes = fs.readFileSync(CARDS)
  const cd = imageDims(new Uint8Array(cardBytes))!
  const ace = (id: string, y: number) => ({ id, x: 44, y, w: 92, h: 146 })
  const cards: ImageOriginal = {
    id: 'ilab_cards', name: 'Card sheet', file: 'sagaforge/originals/ilab_cards.jpg', w: cd.w, h: cd.h, hash: crypto.createHash('sha1').update(cardBytes).digest('hex'),
    credit: { own: true, author: 'LastAi' },
    crops: [ace('ace_hearts', 78), ace('ace_diamonds', 249), ace('ace_clubs', 421), ace('ace_spades', 591)]
  }
  // the author's own originals (added in the app) stay; these three are set as above
  const mine = new Set([bar.id, rv.id, cards.id])
  m.originals = [...(m.originals ?? []).filter((o) => !mine.has(o.id)), bar, rv, cards]
  console.log(`original ${bar.id}: ${bar.w}x${bar.h}, ${bar.crops.length} crops; ${cards.id}: ${cards.w}x${cards.h}, ${cards.crops.length} crops; ${rv.id}: ${raid.path} ${rv.w}x${rv.h} (used where it is)`)

  const errors = checkModel({ model: m, index: cache.index, defs: defsFor(install.gameVersion), loaded, rules: cache.rules, styleChecks: false }).filter((p) => p.level === 'error')
  if (errors.length) { for (const e of errors) console.error(`  error: ${e.message}`); throw new Error('errors: nothing written') }
  const saves = modelToWrites(m, loaded)
  console.log(`plan files to save: ${saves.map((w) => w.path).join(', ') || 'none'}`)
  if (dry) return
  const saved = await writeFiles(MOD_DIR, { writes: saves, backup: true, copies: [{ from: BAR, to: BAR_TO, replace: true }, { from: CARDS, to: cards.file!, replace: true }] }, rules)
  if (saved.conflicts.length) throw new Error(`conflicts: ${saved.conflicts.join(', ')}`)
  ;({ cache, loaded } = await state())
  const plan = planExport(modelFromProject(loaded), loaded, cache.index, cache.rules, { addDependency: true, addRequired: true })
  const expErrors = plan.problems.filter((p) => p.level === 'error')
  if (expErrors.length) { for (const e of expErrors) console.error(`  export error: ${e.message}`); throw new Error('export errors') }
  const exported = await writeFiles(MOD_DIR, { writes: plan.writes, backup: true }, rules)
  if (exported.conflicts.length) throw new Error(`conflicts: ${exported.conflicts.join(', ')}`)
  console.log(`saved ${saved.written.length} files, exported ${exported.written.length}; now Export in Saga Forge builds the images`)
  for (const w of plan.writes) console.log(`  ${w.remove ? 'removed' : 'wrote'} ${w.path}`)
}

main().catch((e) => { console.error(e); process.exit(1) })
