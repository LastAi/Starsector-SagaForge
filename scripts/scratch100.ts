/**
 * Task #100: adds the menus made in Saga Forge (test/fixtures/scratch100.ts) to
 * mods\EditorScratchpadMod as it is on disk, the way the app's Save and Export would (Saga Forge's own
 * serialize/export code and write guard, backups in sagaforge/backups), so the #96 hand-written menus
 * (edi96_shop, edi96_log), the #97 visuals and Tests 98 and 99 stay.
 *
 * Run from tools/saga-forge with Saga Forge closed (or without the scratchpad open):
 *   npx jiti scripts/scratch100.ts            apply, save, export
 *   npx jiti scripts/scratch100.ts --dry      only print what would change
 */
import path from 'node:path'
import { writeFiles, loadProject } from '../src/main/modproject'
import { buildIndex, detectInstall } from '../src/main/gameindex'
import { modelFromProject, modelToWrites } from '../src/shared/serialize'
import { planExport } from '../src/shared/export'
import { checkModel } from '../src/shared/checks'
import { defsFor } from '../src/shared/defs'
import type { ValidInstall } from '../src/shared/api'
import { addTest100, QUEST100 } from '../test/fixtures/scratch100'
import { autoLayout } from '../src/renderer/src/graph/layout'
import type { QuestPlan } from '../src/shared/model'
import { readFileSync } from 'node:fs'
import { parseFnt } from '../src/shared/bmfont'

/** The chart laid out as the app's Auto-layout does (node sizes estimated from their text and options). */
async function layOut(q: QuestPlan) {
  const size = (n: QuestPlan['nodes'][number]) => n.type === 'dialog' ? { width: 230, height: 78 + 17 * n.options.length } : { width: 200, height: 60 + 17 * (n.type === 'branch' ? n.cases.length + 1 : 1) }
  const pos = await autoLayout(q.nodes.map((n) => ({ id: n.id, ...size(n), ports: q.edges.filter((e) => e.from === n.id).map((e) => e.handle) })), q.edges.map((e) => ({ id: e.id, from: e.from, to: e.to, port: e.handle })))
  for (const n of q.nodes) { const at = pos.get(n.id); if (at) { n.x = Math.round(at.x); n.y = Math.round(at.y) } }
}

const ROOT = path.resolve(__dirname, '..', '..', '..')
const MODS = path.join(ROOT, 'mods')
const MOD_DIR = path.join(MODS, 'EditorScratchpadMod')
const GAME = process.env.STARSECTOR_DIR ?? 'D:/Starsector'
const rules = { modsRoot: MODS, gameRoot: GAME, gameMods: false }

async function state() {
  const install = detectInstall(GAME) as ValidInstall
  const cache = await buildIndex(install, { mode: 'workspace', workspaceDir: MODS, activeModDir: MOD_DIR })
  const src = cache.sources.find((s) => s.id === 'EditorScratchpadMod')
  if (!src) throw new Error('no source EditorScratchpadMod')
  return { install, cache, loaded: await loadProject(cache, src) }
}

async function main() {
  const dry = process.argv.includes('--dry')
  let { install, cache, loaded } = await state()
  const m = modelFromProject(loaded)
  for (const l of addTest100(m)) console.log(`  ${l}`)
  for (const q of m.quests.filter((x) => x.id === QUEST100)) await layOut(q)
  const probs = checkModel({ model: m, index: cache.index, defs: defsFor(install.gameVersion), loaded, rules: cache.rules, styleChecks: false, fonts: { title: parseFnt(readFileSync(`${GAME}/starsector-core/graphics/fonts/orbitron12condensed.fnt`, 'utf8')), text: parseFnt(readFileSync(`${GAME}/starsector-core/graphics/fonts/insignia15LTaa.fnt`, 'utf8')) } })
  for (const p of probs.filter((x) => x.ref && 'id' in x.ref && String((x.ref as { id?: string }).id).startsWith('edi_100'))) console.log(`  ${p.level}: ${p.message}`)
  const errors = probs.filter((p) => p.level === 'error')
  if (errors.length) { for (const e of errors) console.error(`  error: ${e.message}`); throw new Error('errors: nothing written') }
  const saves = modelToWrites(m, loaded)
  console.log(`plan files to save: ${saves.map((w) => w.path).join(', ') || 'none'}`)
  if (dry) return
  const saved = await writeFiles(MOD_DIR, { writes: saves, backup: true }, rules)
  if (saved.conflicts.length) throw new Error(`conflicts: ${saved.conflicts.join(', ')}`)
  ;({ cache, loaded } = await state())
  const plan = planExport(modelFromProject(loaded), loaded, cache.index, cache.rules, { addDependency: true, addRequired: true })
  const expErrors = plan.problems.filter((p) => p.level === 'error')
  if (expErrors.length) { for (const e of expErrors) console.error(`  export error: ${e.message}`); throw new Error('export errors') }
  const exported = await writeFiles(MOD_DIR, { writes: plan.writes, backup: true }, rules)
  if (exported.conflicts.length) throw new Error(`conflicts: ${exported.conflicts.join(', ')}`)
  console.log(`saved ${saved.written.length} plan files, exported ${exported.written.length} files${saved.backupDir ? `; backups in ${saved.backupDir}` : ''}`)
  for (const w of plan.writes) console.log(`  ${w.remove ? 'removed' : 'wrote'} ${w.path}`)
}

main().catch((e) => { console.error(e); process.exit(1) })
