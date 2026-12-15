/**
 * Shared plugins (2026-12-14): test/fixtures/scratch101.ts applied to the mods as they are on disk,
 * with Saga Forge's own Save and Export (write guard, backups in sagaforge/backups):
 *
 * 1. CardTableLab: PokerTable described (Saga › Plugins), saved; of its export only
 *    data/sagaforge/plugins.json is written (its crop files are built by the app's Export).
 * 2. EditorScratchpadMod: CardTableLab optional, the visual edi_101_table and Test 101, saved and
 *    exported in full (the game index now reads CardTableLab's plugins.json and visuals).
 *
 * Run from tools/saga-forge with Saga Forge closed (or without these mods open):
 *   npx jiti scripts/scratch101.ts            apply, save, export
 *   npx jiti scripts/scratch101.ts --dry      only print what would change
 */
import path from 'node:path'
import { readFileSync } from 'node:fs'
import { writeFiles, loadProject } from '../src/main/modproject'
import { buildIndex, detectInstall } from '../src/main/gameindex'
import { modelFromProject, modelToWrites, type ModModel } from '../src/shared/serialize'
import { planExport } from '../src/shared/export'
import { checkModel } from '../src/shared/checks'
import { defsFor } from '../src/shared/defs'
import { SHARED_PLUGINS_FILE } from '../src/shared/plugins'
import type { ValidInstall } from '../src/shared/api'
import type { QuestPlan } from '../src/shared/model'
import { addPokerDef, addTest101, CTL_ID, QUEST101, TABLE101 } from '../test/fixtures/scratch101'
import { autoLayout } from '../src/renderer/src/graph/layout'
import { parseFnt } from '../src/shared/bmfont'
import { withDefaultScenarios } from '../src/shared/visdefaults'

const ROOT = path.resolve(__dirname, '..', '..', '..')
const MODS = path.join(ROOT, 'mods')
const GAME = process.env.STARSECTOR_DIR ?? 'D:/Starsector'
const rules = { modsRoot: MODS, gameRoot: GAME, gameMods: false }
const dry = process.argv.includes('--dry')

async function layOut(q: QuestPlan) {
  const size = (n: QuestPlan['nodes'][number]) => n.type === 'dialog' ? { width: 230, height: 78 + 17 * n.options.length } : { width: 200, height: 60 + 17 * (n.type === 'branch' ? n.cases.length + 1 : 1) }
  const pos = await autoLayout(q.nodes.map((n) => ({ id: n.id, ...size(n), ports: q.edges.filter((e) => e.from === n.id).map((e) => e.handle) })), q.edges.map((e) => ({ id: e.id, from: e.from, to: e.to, port: e.handle })))
  for (const n of q.nodes) { const at = pos.get(n.id); if (at) { n.x = Math.round(at.x); n.y = Math.round(at.y) } }
}

async function state(modId: string, dir: string) {
  const install = detectInstall(GAME) as ValidInstall
  const cache = await buildIndex(install, { mode: 'workspace', workspaceDir: MODS, activeModDir: dir })
  const src = cache.sources.find((s) => s.id === modId)
  if (!src) throw new Error(`no source ${modId}`)
  return { install, cache, loaded: await loadProject(cache, src) }
}

function report(st: Awaited<ReturnType<typeof state>>, m: ModModel, mine: (p: { ref?: unknown; message: string }) => boolean) {
  const probs = checkModel({ model: m, index: st.cache.index, defs: defsFor(st.install.gameVersion), loaded: st.loaded, rules: st.cache.rules, styleChecks: false, fonts: { title: parseFnt(readFileSync(`${GAME}/starsector-core/graphics/fonts/orbitron12condensed.fnt`, 'utf8')), text: parseFnt(readFileSync(`${GAME}/starsector-core/graphics/fonts/insignia15LTaa.fnt`, 'utf8')) } })
  for (const p of probs.filter(mine)) console.log(`  ${p.level}: ${p.message}`)
  const errors = probs.filter((p) => p.level === 'error')
  if (errors.length) { for (const e of errors) console.error(`  error: ${e.message}`); throw new Error('errors: nothing written') }
}

async function provider() {
  const dir = path.join(MODS, CTL_ID)
  console.log('CardTableLab:')
  let st = await state(CTL_ID, dir)
  const m = modelFromProject(st.loaded)
  for (const l of addPokerDef(m)) console.log(`  ${l}`)
  report(st, m, (p) => /PokerTable|Plugins/.test(p.message))
  const saves = modelToWrites(m, st.loaded)
  console.log(`  plan files to save: ${saves.map((w) => w.path).join(', ') || 'none'}`)
  if (dry) return
  const saved = await writeFiles(dir, { writes: saves, backup: true }, rules)
  if (saved.conflicts.length) throw new Error(`conflicts: ${saved.conflicts.join(', ')}`)
  st = await state(CTL_ID, dir)
  const plan = planExport(modelFromProject(st.loaded), st.loaded, st.cache.index, st.cache.rules, { addDependency: true, addRequired: true })
  const w = plan.writes.filter((x) => x.path === SHARED_PLUGINS_FILE)
  if (!w.length) {
    if (!plan.files.some((f) => f.path === SHARED_PLUGINS_FILE && f.state === 'same')) throw new Error(`the export has no ${SHARED_PLUGINS_FILE}`)
    console.log(`  ${SHARED_PLUGINS_FILE} unchanged`)
    return
  }
  const out = await writeFiles(dir, { writes: w, backup: true }, rules)
  if (out.conflicts.length) throw new Error(`conflicts: ${out.conflicts.join(', ')}`)
  console.log(`  wrote ${w.map((x) => x.path).join(', ')} (the rest of its export is left to the app)`)
}

async function consumer() {
  const dir = path.join(MODS, 'EditorScratchpadMod')
  console.log('EditorScratchpadMod:')
  let st = await state('EditorScratchpadMod', dir)
  if (!dry && !(st.cache.index.sagaPlugins ?? []).some((d) => d.from === CTL_ID)) throw new Error("the index doesn't see CardTableLab's plugins.json")
  const m = modelFromProject(st.loaded)
  const ctl = JSON.parse(readFileSync(path.join(MODS, CTL_ID, 'sagaforge', 'quests', 'ctl_poker.quest.json'), 'utf8')) as QuestPlan
  for (const l of addTest101(m, ctl)) console.log(`  ${l}`)
  for (const q of m.quests.filter((x) => x.id === QUEST101)) await layOut(q)
  // the visual's Default preview scenario, as the app makes it (CardTableLab's samples through its nested seats)
  for (const v of m.visuals ?? []) if (v.id === TABLE101) delete v.preview
  withDefaultScenarios(m, { plugins: (st.cache.index.sagaPlugins ?? []).filter((d) => d.from !== 'EditorScratchpadMod'), visuals: (st.cache.index.sagaVisuals ?? []).filter((v) => v.from !== 'EditorScratchpadMod') })
  report(st, m, (p) => JSON.stringify(p.ref ?? '').includes(QUEST101) || JSON.stringify(p.ref ?? '').includes(TABLE101) || /CardTableLab|Card Table Lab|ctl_/.test(p.message))
  const saves = modelToWrites(m, st.loaded)
  console.log(`  plan files to save: ${saves.map((w) => w.path).join(', ') || 'none'}`)
  if (dry) return
  const saved = await writeFiles(dir, { writes: saves, backup: true }, rules)
  if (saved.conflicts.length) throw new Error(`conflicts: ${saved.conflicts.join(', ')}`)
  st = await state('EditorScratchpadMod', dir)
  const plan = planExport(modelFromProject(st.loaded), st.loaded, st.cache.index, st.cache.rules, { addDependency: true, addRequired: true })
  const expErrors = plan.problems.filter((p) => p.level === 'error')
  if (expErrors.length) { for (const e of expErrors) console.error(`  export error: ${e.message}`); throw new Error('export errors') }
  const exported = await writeFiles(dir, { writes: plan.writes, backup: true }, rules)
  if (exported.conflicts.length) throw new Error(`conflicts: ${exported.conflicts.join(', ')}`)
  console.log(`  saved ${saved.written.length} plan files, exported ${exported.written.length} files`)
  for (const x of plan.writes) console.log(`    ${x.remove ? 'removed' : 'wrote'} ${x.path}`)
}

async function main() {
  await provider()
  await consumer()
}

main().catch((e) => { console.error(e); process.exit(1) })
