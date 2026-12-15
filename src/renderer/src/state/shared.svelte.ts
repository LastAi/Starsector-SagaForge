/**
 * Shared plugins (2026-12-14): what other installed Saga Forge mods share with this one, read from
 * their exported files by the game index: plugin descriptions (data/sagaforge/plugins.json), visuals
 * and image sets (their visuals file). Read-only here; the mod's own come first everywhere.
 */
import { allPluginDefs, type PluginDef, type SharedPluginDef } from '../../../shared/plugins'
import type { ImageSetDef, VisualDef } from '../../../shared/visuals'
import { app } from './app.svelte'
import { project } from './project.svelte'

const notMine = <T extends { from: string }>(l: T[] | undefined): T[] => (l ?? []).filter((x) => x.from !== project.loaded?.sourceId)

/** Other mods' described plugins. */
export const sharedPlugins = (): SharedPluginDef[] => notMine(app.index?.sagaPlugins)

/** Every plugin description the mod can use: its own, then other mods'. */
export const pluginDefsNow = (): PluginDef[] => allPluginDefs(project.m?.plugins, sharedPlugins())

/** The plugin descriptions whose samples count here: the mod's own and those of the mods in Saga › Mods (Play's memory, preview values). */
export const listedPluginDefs = (): PluginDef[] => allPluginDefs(project.m?.plugins, sharedPlugins().filter((d) => listedMod(d.from)))

/** Whether a mod is in Saga › Mods (required or optional). */
export const listedMod = (id: string): boolean => !!project.m?.project.mods?.some((x) => x.id === id && x.use !== 'incompatible')

/** Other mods' visuals (as SagaLib reads them) the mod may nest or show. */
export const sharedVisuals = (): { def: VisualDef; from: string; fromName: string }[] => notMine(app.index?.sagaVisuals).filter((v) => !project.m?.visuals?.some((x) => x.id === v.def.id))

/** Other mods' image sets. */
export const sharedImageSets = (): (ImageSetDef & { from: string; fromName: string })[] => notMine(app.index?.sagaImageSets).filter((s) => !project.m?.imageSets?.some((x) => x.id === s.id))

/** A visual by id: the mod's own, else another mod's. */
export const anyVisual = (id: string): VisualDef | undefined => project.m?.visuals?.find((v) => v.id === id) ?? sharedVisuals().find((v) => v.def.id === id)?.def

/** An image set by id: the mod's own, else another mod's. */
export const anyImageSet = (id: string): ImageSetDef | undefined => project.m?.imageSets?.find((s) => s.id === id) ?? sharedImageSets().find((s) => s.id === id)

/** The mod that shares a visual or image set (null = the mod's own or unknown). */
export const sharedFrom = (kind: 'visual' | 'set', id: string): string | null =>
  (kind === 'visual' ? sharedVisuals().find((v) => v.def.id === id) : sharedImageSets().find((s) => s.id === id))?.fromName ?? null
