/**
 * #97 milestone 2: what drawing a visual needs from the app, shared by the Visuals page's preview
 * and the dialog mock-up so both draw the same: images (image sets resolved), the game's fonts (text
 * layers), other visuals by id (nested), the player's UI and text colours.
 */
import { parseImageRef, type VisualDef } from '../../../shared/visuals'
import { makeFont, type GameFont } from '../dialog/fontdraw'
import { app, loadFont } from '../state/app.svelte'
import { project } from '../state/project.svelte'
import type { DrawEnv } from './draw'
import type { ImageStore } from './refs'
import { anyImageSet, anyVisual } from '../state/shared.svelte'

/** The game's fonts by .fnt path, loaded once for the whole app; null while loading or missing. */
const fonts = new Map<string, GameFont | null>()
const waiting = new Set<() => void>()
function font(path: string, onLoad: () => void): GameFont | null {
  if (fonts.has(path)) return fonts.get(path) ?? null
  fonts.set(path, null)
  waiting.add(onLoad)
  loadFont(path).then((d) => makeFont(d, path, 16)).then((f) => { fonts.set(path, f) }).catch(() => {}).finally(() => { for (const w of [...waiting]) w(); waiting.clear() })
  return null
}

/** A visual by id: the mod's own, else another installed mod's (shared plugins: nested or shown as it is). */
export const visualOf = (id: string): VisualDef | undefined => anyVisual(id)

/** The drawing environment over an image store; `redraw` runs when a font arrives. */
export function drawEnv(store: ImageStore, redraw: () => void, uiColor?: number[]): DrawEnv {
  return {
    image(r: string) {
      const p = parseImageRef(r)
      if (p.kind === 'set') {
        const to = anyImageSet(p.set)?.images[p.key]
        return to ? store.ref(to) : null
      }
      return store.ref(r)
    },
    visual: visualOf,
    get uiColor() { return uiColor ?? app.index?.ui.colors.buttonText ?? [170, 222, 255, 255] },
    labels: true,
    font: (path) => font(path, redraw),
    get textColor() { return app.index?.ui.colors.standardTextColor ?? undefined }
  }
}

/** Where a layer sits and its look don't touch the live state: moving one doesn't restart the clock. */
const PLACE = new Set(['x', 'y', 'width', 'height', 'rotation', 'scale', 'anchor', 'parallax', 'opacity', 'blur', 'border', 'borderColor', 'tint', 'blend'])
const stateKey = (v: VisualDef) => JSON.stringify({ ...v, layers: v.layers?.map((l) => Object.fromEntries(Object.entries(l).filter(([k]) => !PLACE.has(k)))), parallax: 0, blur: 0, depthOfField: 0, notes: 0, name: 0, preview: 0 })
/** A key that changes when a visual's live state (shared/visplay LiveVisual) must be rebuilt: it, or a visual inside it, changed in what it shows. */
export const liveKeyOf = (v: VisualDef): string =>
  `${stateKey(v)}|${JSON.stringify((v.layers ?? []).flatMap((l) => { const x = l.visual ? anyVisual(l.visual) : undefined; return x ? [stateKey(x)] : [] }))}`
