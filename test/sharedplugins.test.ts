/**
 * Shared plugins (2026-12-14): a mod uses another mod's SagaLib plugin (CardTableLab's PokerTable).
 * The provider's Export ships its plugin descriptions (data/sagaforge/plugins.json); the game index
 * reads them and its visuals and image sets; the consumer's nodes, checks, flags and export use them.
 */
import { describe, expect, it } from 'vitest'
import { allPluginDefs, readSharedPlugins, sharedPluginsJson, SHARED_PLUGINS_FILE, isShared, pluginClassChoices, type SharedPluginDef } from '../src/shared/plugins'
import { referencedImageCredits, visualsWithShared, visualsRuntime, type VisualDef } from '../src/shared/visuals'
import { buildRegistry, flagProblems } from '../src/shared/flags'
import { modProblems } from '../src/shared/checks/mods'
import { pluginProblems } from '../src/shared/checks/plugins'
import { visualProblems } from '../src/shared/checks/visuals'
import { effectiveConds, modUses } from '../src/shared/moduses'
import { gateJson } from '../src/shared/modlist'
import { compileQuest } from '../src/shared/export/questrules'
import { planExport } from '../src/shared/export'
import { emptyModel, planTexts, type ModModel } from '../src/shared/serialize'
import { newQuest } from '../src/shared/quest'
import { defsFor } from '../src/shared/defs'
import { testModState } from './fixtures/testmod'
import { pokerDef, POKER, table101 } from './fixtures/scratch101'
import type { DialogNode, ModsCondition, QuestPlan } from '../src/shared/model'
import type { GameIndex, SourceInfo } from '../src/shared/api'
import type { CheckContext } from '../src/shared/checks'

const CTL = 'CardTableLab'
const src = (id: string, extra: Partial<SourceInfo> = {}): SourceInfo => ({ id, name: id, version: '1.0', folder: id, dir: '', realDir: '', isCore: id === 'starsector-core', enabled: true, isLink: false, writable: false, writeDir: '', inGameMods: true, dependencies: [], gameVersion: '', utility: false, sortString: '', ...extra })
const shared: SharedPluginDef[] = readSharedPlugins(sharedPluginsJson([pokerDef()], CTL), CTL, 'Card Table Lab')
const seat: VisualDef = { id: 'ctl_seat', format: 'free', width: 240, height: 230, layers: [{ id: 'c1', image: 'set:ctl_deck/{$arg.show1}' }, { id: 'f', image: '{$arg.portrait}' }] } as VisualDef
const hand: VisualDef = { id: 'ctl_hand', format: 'strip', layers: [{ id: 'c1', image: 'set:ctl_deck/{$global.ctl_p_c1}' }] } as VisualDef
const deck = { id: 'ctl_deck', images: { h_a: 'graphics/sagaforge/ctl_deck_cards.png#0,0,92,145', back: 'graphics/sagaforge/ctl_back_back.png#0,0,93,145' } }

function index(): GameIndex {
  return {
    sources: [src('starsector-core'), src(CTL, { name: 'Card Table Lab', author: 'LastAi', sagaforge: true }), src('lastai_sagalib', { name: 'SagaLib' }), src('edi', { name: 'Scratchpad', writable: true })],
    activeSourceId: 'edi', factions: [], people: [], markets: [], systems: [], items: [], industries: [], conditions: [], submarkets: [], hulls: [], wings: [], weapons: [], hullmods: [], variants: [],
    illustrations: [{ id: 'pirate_bar', key: 'pirate_bar', category: 'illustrations', path: 'graphics/illustrations/pirate_bar.jpg', definedBy: 'starsector-core', changedBy: [] }], portraits: [], customEntityTypes: [], planetTypes: [], sounds: [], music: [], ruleCounts: {},
    sagaPlugins: shared, sagaVisuals: [seat, hand].map((def) => ({ def, from: CTL, fromName: 'Card Table Lab' })), sagaImageSets: [{ ...deck, from: CTL, fromName: 'Card Table Lab' }],
    ui: { colors: {}, fonts: {} }, problems: [], stats: { filesRead: 0, ms: 0 }, extensions: [], ext: {}, install: { ok: true, root: '', coreDir: '', modsDir: null, gameVersion: '0.98a-RC8' }, modsMode: 'workspace', workspaceDir: null, modsRoot: null
  } as unknown as GameIndex
}

/** A conversation: an option to a PokerTable node, its your_turn to a dialog showing the table visual and CardTableLab's hand strip. */
function quest(guard?: ModsCondition): QuestPlan {
  const q = newQuest('edi_t', 'Table', 'dialog')
  q.start = { kind: 'option', trigger: 'PopulateOptions', conditions: ['$id == edi_station'], optionText: 'Table' }
  const offer = q.nodes.find((n) => n.id === 'offer') as DialogNode
  offer.options = [{ id: 'play', text: 'Play', ...(guard ? { mods: guard } : {}) }, { id: 'leave', text: 'Leave', shortcut: 'ESC' }]
  const table: DialogNode = { ...offer, id: 'table', title: 'Table', text: 'Hand $global.ctl_hand_no.', visual: { kind: 'visual', visual: 'edi_101_table' }, displays: [{ kind: 'visual', visual: 'ctl_hand' }], options: [{ id: 'bye', text: 'Leave' }] }
  q.nodes.push({ id: 'sit', type: 'plugin', x: 0, y: 0, className: POKER, args: [{ key: 'action', value: 'sit' }, { key: 'n1_style', value: 'reckless' }], results: ['your_turn'] }, table)
  q.edges.push({ id: 'e1', from: 'offer', handle: 'play', to: 'sit' }, { id: 'e2', from: 'sit', handle: 'your_turn', to: 'table' })
  return q
}

function model(use?: 'required' | 'optional', guard?: ModsCondition): ModModel {
  const m = emptyModel('edi_')
  if (use) m.project.mods = [{ id: CTL, name: 'Card Table Lab', use }]
  m.quests.push(quest(guard))
  m.visuals = [table101()]
  return m
}
const DEF = { id: 'edi', name: 'Scratchpad', prefix: 'edi_', version: '1.0', model: () => emptyModel('edi_') } as never
function ctx(m: ModModel): CheckContext {
  return { model: m, index: index(), defs: defsFor('0.98a-RC8'), loaded: testModState(DEF, m, planTexts(m)), rules: null, styleChecks: false }
}

describe('the provider ships its descriptions', () => {
  it('Export writes data/sagaforge/plugins.json (no content.csv row: the game never reads it)', () => {
    const m = emptyModel('ctl_')
    m.plugins = [pokerDef()]
    const plan = planExport(m, testModState(DEF, m, planTexts(m)), index(), null, {})
    const w = plan.writes.find((x) => x.path === SHARED_PLUGINS_FILE)!
    expect(JSON.parse(w.text).plugins[0].className).toBe(POKER)
    expect(plan.writes.find((x) => x.path === 'data/config/sagaforge/content.csv')?.text ?? '').not.toContain('plugins.json')
  })

  it('reads them back (bad entries skipped), tagged with the mod', () => {
    expect(shared[0]).toMatchObject({ className: POKER, from: CTL, fromName: 'Card Table Lab' })
    expect(shared[0].args.find((a) => a.key === 'n1_style')?.choices).toEqual(['cautious', 'loose', 'bold'])
    expect(readSharedPlugins({ plugins: [{ className: 'not a class' }, { name: 'no class' }, 3] }, 'x', 'X')).toEqual([])
    expect(isShared(shared[0])).toBe(true)
  })

  it("the mod's own description of a class wins over another mod's", () => {
    const own = { className: POKER, name: 'mine', args: [], results: [], writes: [] }
    expect(allPluginDefs([own], shared).filter((d) => d.className === POKER)).toEqual([own])
  })

  it('the class picker lists them "from <mod>", unlisted mods marked', () => {
    const c = pluginClassChoices([], shared, () => false)
    expect(c[0]).toEqual({ id: POKER, name: 'Poker table · from Card Table Lab (not in Saga › Mods)' })
  })
})

describe('the consumer', () => {
  it('an unlisted provider is an error, with the fixes', () => {
    const p = modProblems(ctx(model())).find((x) => x.key === `modunlisted:${CTL}`)!
    expect(p.level).toBe('error')
    expect(p.message).toContain(POKER)
    expect(p.fixes?.map((f) => f.label)).toEqual(['Add as required', 'Add as optional'])
  })

  it('optional and unguarded: a warning on the plugin node; the "Only with" option clears it', () => {
    const keys = (m: ModModel) => modProblems(ctx(m)).filter((x) => x.key?.startsWith('modunguarded:')).map((x) => x.key)
    expect(keys(model('optional'))).toContain(`modunguarded:edi_t:sit:${POKER}`)
    expect(keys(model('optional', { with: [CTL] }))).toEqual([])
    expect(keys(model('required'))).toEqual([])
  })

  it('no jar warnings for another mod\'s class; its described values are checked', () => {
    const p = pluginProblems(ctx(model('required')))
    expect(p.some((x) => x.key?.startsWith('pluginclass:') || x.key === 'pluginnojar')).toBe(false)
    expect(p.find((x) => x.key?.startsWith('pluginargval:'))?.message).toContain('"reckless" isn\'t one of the values')
  })

  it('the keys it writes count as set (no "nothing sets it")', () => {
    const m = model('required')
    const unset = (sh: SharedPluginDef[]) => flagProblems(buildRegistry(m, [], [], [], sh), 'edi_').filter((p) => p.key?.startsWith('flagunset:')).map((p) => p.key)
    expect(unset([])).toContain('flagunset:$global.ctl_hand_no')
    expect(unset(shared)).not.toContain('flagunset:$global.ctl_hand_no')
    expect(unset(shared)).not.toContain('flagunset:$global.ctl_pot')
    expect(buildRegistry(m, [], [], [], shared).get('$global.ctl_pot')!.setBy[0].detail).toContain('described by Card Table Lab')
  })

  it("another mod's visuals and image sets pass the visual checks", () => {
    const p = visualProblems(ctx(model('required')))
    expect(p.filter((x) => /ctl_seat|ctl_deck|ctl_hand/.test(x.message))).toEqual([])
  })

  it('uses: the plugin, the nested visual, the image set and the shown visual are the provider\'s', () => {
    const m = model('optional', { with: [CTL] })
    const uses = modUses(m, index(), { sourceId: 'edi' })
    expect([...new Set((uses.get(CTL) ?? []).map((u) => `${u.kind}:${u.id}`))].sort()).toEqual(['imageSet:ctl_deck', 'plugin:' + POKER, 'visual:ctl_hand', 'visual:ctl_seat'])
  })

  it('a visual made with an optional mod\'s parts gets its modsWith (SagaLib leaves it out without it); required: none', () => {
    const gate = (m: ModModel) => { const eff = effectiveConds(m, index(), 'edi'); return (visualsRuntime(m, undefined, (id) => gateJson(eff.get(`visual:${id}`)?.eff)).visuals as Record<string, unknown>[])[0] }
    expect(gate(model('optional', { with: [CTL] }))).toMatchObject({ id: 'edi_101_table', modsWith: [CTL] })
    expect(gate(model('required'))).not.toHaveProperty('modsWith')
  })

  it('credits: the provider\'s images the visuals show, referenced, never copied', () => {
    const m = model('required')
    const rows = referencedImageCredits(m, { visuals: index().sagaVisuals, sets: index().sagaImageSets }, (id) => (id === CTL ? 'LastAi' : undefined))
    expect(rows.map((r) => r[0])).toEqual(['(referenced) graphics/sagaforge/ctl_back_back.png', '(referenced) graphics/sagaforge/ctl_deck_cards.png'])
    expect(rows[0].slice(2, 4)).toEqual(['Card Table Lab', 'LastAi'])
    expect(rows[0][5]).toContain('not copied; shown by edi_101_table')
  })

  it('the export finds the shown visual\'s format among the shared ones', () => {
    expect(visualsWithShared([table101()], index().sagaVisuals).map((v) => v.id)).toEqual(['edi_101_table', 'ctl_seat', 'ctl_hand'])
  })

  it("(in game, Test 101) the place's picture is saved before the conversation shows its own, and put back on the way out", () => {
    const q = quest()
    const offer = q.nodes.find((n) => n.id === 'offer') as DialogNode
    offer.visual = { kind: 'illustration', category: 'illustrations', key: 'pirate_bar' }
    const rows = compileQuest(q, { sagalib: true, phrases: [], visuals: visualsWithShared([table101()], index().sagaVisuals) }).rows
    const script = rows.find((r) => r.id === 'edi_t_offer')!.script.split(/\n/)
    expect(script.indexOf('SF_Visual save')).toBeGreaterThanOrEqual(0)
    expect(script.indexOf('SF_Visual save')).toBeLessThan(script.indexOf('ShowImageVisual pirate_bar'))
    // without SagaLib panels: the game's own commands only
    const plain = quest(); plain.nodes = plain.nodes.filter((n) => n.id !== 'table'); plain.edges = plain.edges.filter((e) => e.to !== 'table')
    ;(plain.nodes.find((n) => n.id === 'offer') as DialogNode).visual = { kind: 'illustration', category: 'illustrations', key: 'pirate_bar' }
    expect(compileQuest(plain, { sagalib: true, phrases: [] }).rows.some((r) => r.script.includes('SF_Visual save'))).toBe(false)
  })
})
