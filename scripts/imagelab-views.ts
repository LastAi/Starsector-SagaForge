/**
 * Visuals showing crops: adds the in-game check (test/fixtures/imagelabViews.ts) to mods\ImageLabMod as
 * it is on disk, with Saga Forge's own Save (backups in sagaforge/backups). It doesn't export: the crop
 * files are built from the JPEG originals by the app's Export (Chromium decodes them), so open the mod
 * in Saga Forge and Export… afterwards.
 *
 * Run from tools/saga-forge with Saga Forge closed (or without ImageLabMod open):
 *   npx jiti scripts/imagelab-views.ts          apply and save
 *   npx jiti scripts/imagelab-views.ts --dry    only print what would change
 */
import path from 'node:path'
import { writeFiles, loadProject } from '../src/main/modproject'
import { buildIndex, detectInstall } from '../src/main/gameindex'
import { modelFromProject, modelToWrites } from '../src/shared/serialize'
import { checkModel } from '../src/shared/checks'
import { defsFor } from '../src/shared/defs'
import type { ValidInstall } from '../src/shared/api'
import { addViews } from '../test/fixtures/imagelabViews'

const ROOT = path.resolve(__dirname, '..', '..', '..')
const MODS = path.join(ROOT, 'mods')
const MOD_DIR = path.join(MODS, 'ImageLabMod')
const GAME = process.env.STARSECTOR_DIR ?? 'D:/Starsector'
const rules = { modsRoot: MODS, gameRoot: GAME, gameMods: false }

async function main() {
  const dry = process.argv.includes('--dry')
  const install = detectInstall(GAME) as ValidInstall
  const cache = await buildIndex(install, { mode: 'workspace', workspaceDir: MODS, activeModDir: MOD_DIR })
  const src = cache.sources.find((s) => s.id === 'ImageLabMod')
  if (!src) throw new Error('no source ImageLabMod')
  const loaded = await loadProject(cache, src)
  const m = modelFromProject(loaded)
  for (const l of addViews(m)) console.log(`  ${l}`)
  const problems = checkModel({ model: m, index: cache.index, defs: defsFor(install.gameVersion), loaded, rules: cache.rules, styleChecks: false })
  for (const p of problems.filter((x) => x.level !== 'info')) console.log(`  ${p.level}: ${p.message}`)
  if (problems.some((p) => p.level === 'error')) throw new Error('errors: nothing written')
  const saves = modelToWrites(m, loaded)
  console.log(`plan files to save: ${saves.map((w) => w.path).join(', ') || 'none'}`)
  if (dry) return
  const saved = await writeFiles(MOD_DIR, { writes: saves, backup: true }, rules)
  if (saved.conflicts.length) throw new Error(`conflicts: ${saved.conflicts.join(', ')}`)
  console.log(`saved ${saved.written.length} plan files${saved.backupDir ? `; backups in ${saved.backupDir}` : ''}. Now open ImageLabMod in Saga Forge and Export….`)
}

main().catch((e) => { console.error(e); process.exit(1) })
