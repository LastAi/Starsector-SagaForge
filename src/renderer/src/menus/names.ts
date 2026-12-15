/** #100: names of items and ships as a menu shows them (SagaLib's MenuPanel.itemName / shipName). */
import { app } from '../state/app.svelte'
import { project } from '../state/project.svelte'

export function itemName(id: string): string {
  const own = project.m?.items.find((i) => i.id === id)
  if (own) return own.name || id
  const ix = app.index
  return ix?.items.find((i) => i.id === id)?.name ?? ix?.weapons.find((w) => w.id === id)?.name ?? ix?.wings.find((w) => w.id === id)?.name ?? id
}

/** "Hound (Standard)": the variant's hull and its name, as the game's full designation roughly reads. */
export function shipName(variant: string): string {
  const v = app.index?.variants.find((x) => x.id === variant)
  if (!v) return variant
  const hull = app.index?.hulls.find((h) => h.id === v.hull)
  return `${hull?.name ?? v.hull ?? variant}${v.displayName ? ` (${v.displayName})` : ''}`
}

/** Item, weapon and wing ids for the offers' pickers (the mod's items first). */
export function itemOptions(): { id: string; name: string; definedBy?: string }[] {
  const ix = app.index
  return uniqueIds([
    ...(project.m?.items ?? []).map((i) => ({ id: i.id, name: i.name })),
    ...(ix?.items ?? []).map((i) => ({ id: i.id, name: i.name, definedBy: i.definedBy })),
    ...(ix?.weapons ?? []).map((w) => ({ id: w.id, name: `${w.name} (weapon)`, definedBy: w.definedBy })),
    ...(ix?.wings ?? []).map((w) => ({ id: w.id, name: `${w.name} (fighter wing)`, definedBy: w.definedBy }))
  ])
}

/** The first entry of each id (the mod's own items are in the index too; lists are keyed by id). */
export function uniqueIds<T extends { id: string }>(list: T[]): T[] {
  const seen = new Set<string>()
  return list.filter((x) => (seen.has(x.id) ? false : (seen.add(x.id), true)))
}

/** Is it an item the game knows (the mod's, a commodity or special item, a weapon, a wing)? */
export function knownItem(id: string): boolean {
  const ix = app.index
  return !!project.m?.items.some((i) => i.id === id) || !!ix?.items.some((i) => i.id === id) || !!ix?.weapons.some((w) => w.id === id) || !!ix?.wings.some((w) => w.id === id)
}

/** #100: "Paragon blueprint" (SagaLib's MenuPanel.blueprintName): the hull, weapon or wing's name. */
export function blueprintName(kind: string, id: string): string {
  const ix = app.index
  const name = kind === 'ship' ? ix?.hulls.find((h) => h.id === id)?.name : kind === 'weapon' ? ix?.weapons.find((w) => w.id === id)?.name : ix?.wings.find((w) => w.id === id)?.name
  return `${name ?? id} blueprint`
}
