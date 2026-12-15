/**
 * Card Table Lab: adds the card table (test/fixtures/cardtable.ts) to mods\CardTableLab as it is on
 * disk, with Saga Forge's own Save (backups in sagaforge/backups). It doesn't export: the crop files
 * are built from the JPEG originals by the app's Export (Chromium decodes them).
 *
 * Run from tools/saga-forge with Saga Forge closed (or without CardTableLab open):
 *   npx jiti scripts/cardtable.ts          apply and save
 *   npx jiti scripts/cardtable.ts --dry    only print what would change
 */
import fs from 'node:fs'
import path from 'node:path'
import crypto from 'node:crypto'
import { writeFiles, loadProject } from '../src/main/modproject'
import { buildIndex, detectInstall } from '../src/main/gameindex'
import { modelFromProject, modelToWrites } from '../src/shared/serialize'
import { checkModel } from '../src/shared/checks'
import { defsFor } from '../src/shared/defs'
import type { ValidInstall } from '../src/shared/api'
import { addCardTable } from '../test/fixtures/cardtable'

const ROOT = path.resolve(__dirname, '..', '..', '..')
const MODS = path.join(ROOT, 'mods')
const MOD_DIR = path.join(MODS, 'CardTableLab')
const GAME = process.env.STARSECTOR_DIR ?? 'D:/Starsector'
const rules = { modsRoot: MODS, gameRoot: GAME, gameMods: false }

async function main() {
  const dry = process.argv.includes('--dry')
  const install = detectInstall(GAME) as ValidInstall
  const cache = await buildIndex(install, { mode: 'workspace', workspaceDir: MODS, activeModDir: MOD_DIR })
  const src = cache.sources.find((s) => s.id === 'CardTableLab')
  if (!src) throw new Error('no source CardTableLab')
  const loaded = await loadProject(cache, src)
  const m = modelFromProject(loaded)
  const hash: Record<string, string> = {}
  for (const f of ['ctl_bar.jpg', 'ctl_deck.jpg', 'ctl_back.png']) hash[f.replace(/\..*$/, '')] = crypto.createHash('sha1').update(fs.readFileSync(path.join(MOD_DIR, 'sagaforge', 'originals', f))).digest('hex')
  for (const l of addCardTable(m, hash)) console.log(`  ${l}`)
  const problems = checkModel({ model: m, index: cache.index, defs: defsFor(install.gameVersion), loaded, rules: cache.rules, styleChecks: false })
  for (const p of problems.filter((x) => x.level !== 'info')) console.log(`  ${p.level}: ${p.message}`)
  if (problems.some((p) => p.level === 'error')) throw new Error('errors: nothing written')
  const saves = modelToWrites(m, loaded)
  console.log(`plan files to save: ${saves.map((w) => w.path).join(', ') || 'none'}`)
  if (dry) return
  const saved = await writeFiles(MOD_DIR, { writes: saves, backup: true }, rules)
  if (saved.conflicts.length) throw new Error(`conflicts: ${saved.conflicts.join(', ')}`)
  console.log(`saved ${saved.written.length} plan files. Now open CardTableLab in Saga Forge and Export….`)
}

main().catch((e) => { console.error(e); process.exit(1) })
