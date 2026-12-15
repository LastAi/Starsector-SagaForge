/**
 * #67 U38 (user, 2026-11-22): where an image of the mod is used, so deleting it can warn first.
 * Looks for the image's path (or, for an illustration, its key) in every part of the mod's plan.
 */
import type { ModModel } from './serialize'

const PART: Record<string, string> = {
  quests: 'Quest', people: 'Person', items: 'Item', systems: 'System', encounters: 'Encounter', factions: 'Faction',
  types: 'Locations › types', fleets: 'Fleets', pools: 'Saga › Pools', events: 'Saga › Events', progress: 'Saga › Progress',
  scatter: 'Saga › Scatter', bounties: 'Bounty', research: 'Saga › Research', descriptions: 'Descriptions', factionsRuntime: 'Factions', visuals: 'Visual', menus: 'Menu'
}

const label = (x: Record<string, unknown>): string => {
  const n = x.name
  const name = n && typeof n === 'object' ? [(n as { first?: string }).first, (n as { last?: string }).last].filter(Boolean).join(' ') : n
  return String(name || x.title || x.id || x.factionId || '')
}

/** "Person "John Starsector"", "Quest "The Other Captain"", … for every part that names the image. */
export function imageUses(m: ModModel, path: string): string[] {
  const out: string[] = []
  const ill = Object.entries(m.project.illustrations ?? {}).find(([, p]) => p === path)?.[0]
  // #97: a visual names an illustration as "illustrations:<key>"
  const needles = [JSON.stringify(path), ...(ill ? [JSON.stringify(ill), JSON.stringify(`illustrations:${ill}`)] : [])]
  const has = (x: unknown) => { const s = JSON.stringify(x) ?? ''; return needles.some((n) => s.includes(n)) }
  for (const [k, v] of Object.entries(m)) {
    if (k === 'project' || v == null) continue
    const what = PART[k] ?? k
    if (Array.isArray(v)) { for (const x of v) if (x && typeof x === 'object' && has(x)) out.push(`${what} "${label(x as Record<string, unknown>)}"`) }
    else if (has(v)) out.push(what)
  }
  // the mod's own settings (mod icon, achievements, …), not its list of illustrations or image groups
  const { illustrations: _i, imageGroups: _g, ...rest } = m.project as unknown as Record<string, unknown>
  if (has(rest)) out.push('Saga (mod icon, achievements or settings)')
  return [...new Set(out)]
}

/**
 * #67 U56 (user, 2026-11-25): an image's new name, in the plan: every use follows it, an
 * illustration's key becomes the new file's name, and its image groups keep it. (The file itself is
 * moved on Save.) Returns how many uses changed.
 */
export function renameImageUses(m: ModModel, from: string, to: string, newKey?: string): number {
  const ills = ((m.project.illustrations ??= {}), m.project.illustrations)
  const oldKey = Object.entries(ills).find(([, v]) => v === from)?.[0]
  if (oldKey && newKey) ills[newKey] = to
  const n = repointImage(m, from, to)
  if (oldKey && newKey && oldKey !== newKey) delete ills[oldKey]
  for (const list of Object.values(m.project.imageGroups ?? {})) for (const g of list) g.images = g.images.map((x) => (x === from ? to : x))
  return n
}

/**
 * #67 U55 (user, 2026-11-25): point every use of an image at another image of the same kind (the old
 * file stays in the mod). Paths are replaced wherever a value is exactly the old path; an
 * illustration's key only where a picture is shown by key (a visual, a display, a variant), never
 * in ids that happen to match it (a quest can share its name with its picture). Rule lines typed by
 * hand are not changed. Returns how many places changed; the model is changed in place.
 */
export function repointImage(m: ModModel, from: string, to: string): number {
  if (!from || !to || from === to) return 0
  const ills = m.project.illustrations ?? {}
  const keyOf = (p: string) => Object.entries(ills).find(([, v]) => v === p)?.[0]
  const kFrom = keyOf(from)
  const kTo = keyOf(to)
  let n = 0
  const isShownByKey = (o: Record<string, unknown>) => (o.kind === 'illustration' || o.kind === 'image') && (o.category == null || o.category === 'illustrations')
  const walk = (x: unknown): void => {
    if (Array.isArray(x)) { for (let i = 0; i < x.length; i++) { if (x[i] === from) { x[i] = to; n++ } else if (kFrom && kTo && x[i] === `illustrations:${kFrom}`) { x[i] = `illustrations:${kTo}`; n++ } else walk(x[i]) } return }
    if (!x || typeof x !== 'object') return
    const o = x as Record<string, unknown>
    if (kFrom && kTo && isShownByKey(o)) {
      if (o.key === kFrom) { o.key = kTo; n++ }
      const fem = o.female as Record<string, unknown> | undefined
      if (fem && typeof fem === 'object' && fem.key === kFrom && (fem.category == null || fem.category === 'illustrations')) { fem.key = kTo; n++ }
    }
    for (const k of Object.keys(o)) {
      if (o[k] === from) { o[k] = to; n++ }
      // #97: a visual's "illustrations:<key>" reference
      else if (kFrom && kTo && o[k] === `illustrations:${kFrom}`) { o[k] = `illustrations:${kTo}`; n++ }
      else walk(o[k])
    }
  }
  for (const [k, v] of Object.entries(m)) if (k !== 'project') walk(v)
  // the mod's own settings (mod icon, achievements, …), not its list of illustrations or image groups
  for (const [k, v] of Object.entries(m.project as unknown as Record<string, unknown>)) {
    if (k === 'illustrations' || k === 'imageGroups') continue
    if (v === from) { (m.project as unknown as Record<string, unknown>)[k] = to; n++ } else walk(v)
  }
  return n
}
