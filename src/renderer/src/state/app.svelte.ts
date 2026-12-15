/** App-wide UI state: the game index, settings, the current page and lazily loaded game data. */
import type { AppSettings, GameIndex, ImageData, FontData, UserDefinitions, VersionState } from '../../../shared/api'
import type { RuleRow } from '../../../shared/rules/types'
import { compileRules, type RuleSet } from '../../../shared/rules/engine'
import { defsFor } from '../../../shared/defs'
import { indexView } from '../../../shared/indexview'
import type { GameDefinitions } from '../../../shared/defs/types'

export type PageId = 'saga' | 'factions' | 'people' | 'items' | 'quests' | 'locations' | 'encounters' | 'fleets' | 'images' | 'visuals' | 'menus' | 'dialog' | 'problems' | 'translation'

export const PAGES: { id: PageId; label: string }[] = [
  { id: 'saga', label: 'Saga' },
  { id: 'factions', label: 'Factions' },
  { id: 'people', label: 'People' },
  { id: 'items', label: 'Items' },
  { id: 'quests', label: 'Quests' },
  { id: 'locations', label: 'Locations' },
  { id: 'encounters', label: 'Encounters' },
  { id: 'fleets', label: 'Fleets' },
  { id: 'images', label: 'Images' },
  // #97 (SagaLib 1.5): the mod's visuals for dialog nodes
  { id: 'visuals', label: 'Visuals' },
  // #100 (SagaLib 1.5): exchanges and documents opened over the dialog
  { id: 'menus', label: 'Menus' },
  { id: 'dialog', label: 'Dialog' },
  { id: 'problems', label: 'Problems' }
]

class AppState {
  /** The game index as read: every installed mod (main/gameindex.ts). */
  rawIndex = $state.raw<GameIndex | null>(null)
  /**
   * #67 U33: the sources that count for the active mod (vanilla, the mod, its listed mods); set by
   * mods.svelte.ts, which knows the mod's list.
   */
  visibleOf = $state<(raw: GameIndex) => Set<string>>(() => new Set(['starsector-core']))
  /** #67 U33: the index as the active mod's game has it (indexview.ts): what every page reads. */
  private view = $derived(this.rawIndex ? indexView(this.rawIndex, this.visibleOf(this.rawIndex)) : null)
  get index(): GameIndex | null { return this.view }
  set index(v: GameIndex | null) { this.rawIndex = v }
  /** #47: the main and migration installs and the target (null until startup). */
  versions = $state.raw<VersionState | null>(null)
  /** #47: the other install's index and vanilla rule ids, for the version comparison (lazy). */
  otherIndex = $state.raw<GameIndex | null>(null)
  otherRuleIds = $state.raw<string[] | null>(null)
  settings = $state<AppSettings>({ styleChecks: false, extensions: {}, releasesDir: '', releasesDirChosen: false, nodeGroupsDir: '', nodeGroupsDirChosen: false })
  definitions = $state.raw<UserDefinitions | null>(null)
  page = $state<PageId>((localStorage.getItem('sf.page') as PageId) || 'factions')
  /** Selection per page (id of the open object), remembered while the app runs. */
  selected = $state<Record<string, string | null>>({})
  error = $state<string | null>(null)
  notice = $state<string | null>(null)
  smoke = $state<string | null>(null)
  /** Extra argument for screenshot mode (e.g. a tab to open). */
  smokeArg = $state<string | null>(null)
  /** Screenshot mode: a dialog or panel to open ("page:id:arg:<modal>", e.g. new, change, export, stages). */
  smokeModal = $state<string | null>(null)
  rules = $state.raw<RuleRow[] | null>(null)
  private rulesPromise: Promise<RuleRow[]> | null = null
  /** Every rule of the game and all mods, compiled for the engine (lazy). */
  ruleSet = $state.raw<RuleSet | null>(null)

  async loadRuleSet(): Promise<RuleSet> {
    if (this.ruleSet) return this.ruleSet
    const rows = await this.loadRules()
    this.ruleSet = compileRules(rows)
    return this.ruleSet
  }

  get defs(): GameDefinitions { return defsFor(this.index?.install.gameVersion) }

  go(page: PageId, id?: string | null): void {
    this.page = page
    try { localStorage.setItem('sf.page', page) } catch { /* ignore */ }
    if (id !== undefined) this.selected[page] = id
  }

  async loadRules(): Promise<RuleRow[]> {
    if (this.rules) return this.rules
    this.rulesPromise ??= window.api.getRules().then((r) => (this.rules = r))
    return this.rulesPromise
  }

  resetGameData(): void {
    this.rules = null
    this.rulesPromise = null
    this.ruleSet = null
    this.otherIndex = null
    this.otherRuleIds = null
    images.clear()
  }

  /** #47: load the other install's index and rule ids (once both installs are set). */
  async loadOther(): Promise<void> {
    if (!this.versions?.migration?.ok) { this.otherIndex = null; this.otherRuleIds = null; return }
    if (!this.otherIndex) this.otherIndex = await window.api.getOtherIndex()
    if (!this.otherRuleIds) this.otherRuleIds = await window.api.getOtherRuleIds()
  }

  /** A one-line question (Electron has no window.prompt()); Shell draws it. Resolves to the text, or null on Cancel. */
  asking = $state<{ question: string; value: string; label: string; done: (v: string | null) => void } | null>(null)
  ask(question: string, value = '', label = 'OK'): Promise<string | null> {
    this.asking?.done(null)
    return new Promise((resolve) => { this.asking = { question, value, label, done: (v) => { this.asking = null; resolve(v) } } })
  }

  flash(msg: string): void {
    this.notice = msg
    setTimeout(() => { if (this.notice === msg) this.notice = null }, 4000)
  }
}

export const app = new AppState()

/** Images from the game (read-only), as blob URLs, cached. */
const imageCache = new Map<string, Promise<string | null>>()
export const images = {
  clear(): void {
    for (const p of imageCache.values()) p.then((u) => u && URL.revokeObjectURL(u))
    imageCache.clear()
  },
  /**
   * #67 U33: the sources that count changed: look pictures and fonts up again, but keep the URLs of
   * pictures already on screen (revoking them broke the images being shown).
   */
  refresh(): void {
    imageCache.clear()
    fontCache.clear()
  },
  url(gamePath: string | null | undefined, sourceId?: string): Promise<string | null> {
    if (!gamePath) return Promise.resolve(null)
    const key = `${sourceId ?? ''}|${gamePath}`
    let p = imageCache.get(key)
    if (!p) {
      p = window.api.loadImage(gamePath, sourceId).then(toUrl).catch(() => null)
      imageCache.set(key, p)
    }
    return p
  },
  picked(abs: string): Promise<string | null> {
    const key = `picked|${abs}`
    let p = imageCache.get(key)
    if (!p) { p = window.api.readPickedImage(abs).then(toUrl).catch(() => null); imageCache.set(key, p) }
    return p
  }
}

/** #67 U55: each image URL's file size (the Images viewer shows it; the page's CSP doesn't let it fetch blob: URLs). */
const urlBytes = new Map<string, number>()
export const imageBytes = (url: string | null | undefined): number | null => (url ? urlBytes.get(url) ?? null : null)
function toUrl(d: ImageData | null): string | null {
  if (!d) return null
  const url = URL.createObjectURL(new Blob([d.bytes as BlobPart], { type: d.mime }))
  urlBytes.set(url, (d.bytes as { byteLength?: number; length?: number }).byteLength ?? (d.bytes as { length?: number }).length ?? 0)
  return url
}

const fontCache = new Map<string, Promise<FontData | null>>()
export function loadFont(key: string): Promise<FontData | null> {
  let p = fontCache.get(key)
  if (!p) { p = window.api.loadFont(key).catch(() => null); fontCache.set(key, p) }
  return p
}

export const cleanError = (e: unknown) => String((e as Error)?.message ?? e).replace(/^Error invoking remote method '[^']+': (Error: )?/, '')
