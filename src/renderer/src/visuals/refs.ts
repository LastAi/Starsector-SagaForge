/**
 * #97: images of visuals for the canvas: an image reference (illustrations:key, a path, person:,
 * item:, ship:) → the game path the editor can load, and a cache of loaded images that redraws
 * when one arrives. Images imported on the Visuals page and not saved yet are drawn from their bytes.
 */
import { app, images } from '../state/app.svelte'
import { project } from '../state/project.svelte'
import { parseImageRef, type VisualAnimation } from '../../../shared/visuals'
import { cropView } from '../../../shared/optimize'
import { sizedOriginals } from '../../../shared/cropuses'

/** What the Add a picture / layer dialog added: the file in the mod, its size, and a GIF's sheet animation. */
export interface AddedImage { path: string; w: number; h: number; animation?: VisualAnimation }

/** A stand-in for the player's portrait (the mock-up has no player). */
export const PLAYER_PORTRAIT = 'graphics/portraits/portrait12.png'

/** The game path an image reference stands for, or null (unknown keys). */
export function refPath(ref: string): string | null {
  const r = parseImageRef(ref)
  const m = project.m
  switch (r.kind) {
    case 'file': return r.path.includes('#') ? r.path.slice(0, r.path.lastIndexOf('#')) : r.path
    case 'illustration': {
      if (r.category === 'illustrations' && m?.project.illustrations?.[r.key]) return m.project.illustrations[r.key]
      return app.index?.illustrations.find((i) => i.category === r.category && i.key === r.key)?.path ?? null
    }
    case 'person': {
      if (r.id === 'player') return PLAYER_PORTRAIT
      return m?.people.find((p) => p.id === r.id)?.portrait || app.index?.people.find((p) => p.id === r.id)?.portrait || null
    }
    case 'item': return m?.items.find((i) => i.id === r.id)?.icon || app.index?.items.find((i) => i.id === r.id)?.icon || null
    // #98: a variant's hull (or a hull id) → its sprite (.ship spriteName)
    case 'ship': {
      const hull = app.index?.variants.find((v) => v.id === r.id)?.hull ?? r.id
      return app.index?.hulls.find((h) => h.id === hull)?.sprite ?? null
    }
    default: return null
  }
}

export type Drawable = HTMLImageElement | HTMLCanvasElement | ImageBitmap

/**
 * Loaded images by game path. `get` starts a load the first time and returns null until it is
 * there; `onLoad` is called whenever one arrives (the canvas redraws).
 */
export class ImageStore {
  private map = new Map<string, Drawable | null | 'missing'>()
  private cuts = new Map<string, HTMLCanvasElement>()
  constructor(private onLoad: () => void) {}
  /** An image by game path (`source`: the mod or game that has it; default the active mod, then the game). */
  get(path: string | null, source?: string): Drawable | null {
    if (!path) return null
    const key = source ? `${source}|${path}` : path
    const have = this.map.get(key)
    if (have === 'missing') return null
    if (have !== undefined) return have
    this.map.set(key, null)
    this.load(path, source).then((im) => { this.map.set(key, im ?? 'missing'); this.onLoad() })
    return null
  }
  /**
   * The image an image reference shows: a picture by its path, or a part of one: a crop of an
   * original (`crop:<original>/<crop>`, cut at the size of its built file, as the game measures it)
   * or a SagaLib view (`file#x,y,w,h`).
   */
  ref(ref: string): Drawable | null {
    const cut = cutOf(ref)
    if (!cut) return this.get(refPath(ref))
    const src = this.get(cut.path, cut.source)
    if (!src) return null
    const key = `${ref}|${cut.rect.join(',')}|${cut.out.join(',')}`
    let c = this.cuts.get(key)
    if (!c) {
      const nw = (src as HTMLImageElement).naturalWidth || src.width, nh = (src as HTMLImageElement).naturalHeight || src.height
      // a crop made on another size of the file (Problems says so): the same part of the file as it is now
      const kx = cut.basis ? nw / cut.basis[0] : 1, ky = cut.basis ? nh / cut.basis[1] : 1
      c = document.createElement('canvas')
      c.width = Math.max(1, Math.round(cut.out[0])); c.height = Math.max(1, Math.round(cut.out[1]))
      const g = c.getContext('2d')!
      g.imageSmoothingQuality = 'high'
      g.drawImage(src, cut.rect[0] * kx, cut.rect[1] * ky, cut.rect[2] * kx, cut.rect[3] * ky, 0, 0, c.width, c.height)
      this.cuts.set(key, c)
    }
    return c
  }
  /** The size an image reference shows at (a crop: its built file's), or null while loading. */
  refSize(ref: string): { w: number; h: number } | null {
    const cut = cutOf(ref)
    if (!cut) return this.size(refPath(ref))
    return this.get(cut.path, cut.source) ? { w: Math.round(cut.out[0]), h: Math.round(cut.out[1]) } : null
  }
  /** Whether a path was looked for and isn't anywhere. */
  missing(path: string | null): boolean { return !!path && this.map.get(path) === 'missing' }
  /** Size of a loaded image, or null. */
  size(path: string | null): { w: number; h: number } | null {
    const im = path ? this.map.get(path) : null
    if (!im || im === 'missing') return null
    return { w: (im as HTMLImageElement).naturalWidth || im.width, h: (im as HTMLImageElement).naturalHeight || im.height }
  }
  forget(path: string): void { this.map.delete(path) }
  private async load(path: string, source?: string): Promise<Drawable | null> {
    const pend = source ? undefined : project.pendingCopies.find((c) => c.to === path && !c.remove)
    const url = pend?.bytes ? URL.createObjectURL(new Blob([pend.bytes as BlobPart], { type: 'image/png' })) : pend?.from ? await images.picked(pend.from) : await images.url(path, source ?? project.loaded?.sourceId)
    if (!url) return null
    return new Promise((resolve) => { const im = new Image(); im.onload = () => resolve(im); im.onerror = () => resolve(null); im.src = url })
  }
}

/** What to cut for a crop or view reference: the file, the rectangle in it, the size drawn, and the size the rectangle was measured on. */
interface Cut { path: string; source?: string; rect: [number, number, number, number]; out: [number, number]; basis?: [number, number] }

function cutOf(ref: string): Cut | null {
  const r = parseImageRef(ref)
  if (r.kind === 'crop') {
    const m = project.m
    const o = m?.originals?.find((x) => x.id === r.original)
    const c = o?.crops.find((x) => x.id === r.crop)
    if (!o || !c) return null
    // the editor draws from the original itself (always there, even before Export), sized as built
    const built = cropView(sizedOriginals(m!), m!.optimized, o.id, c.id, project.loaded?.originalFiles ?? {})
    const out: [number, number] = built && !o.ref ? [built.rect.w, built.rect.h] : [c.w, c.h]
    const path = o.ref ? o.ref.path : o.file
    if (!path) return null
    return { path, source: o.ref?.source, rect: [c.x, c.y, c.w, c.h], out, basis: [o.w, o.h] }
  }
  if (r.kind === 'file' && r.path.includes('#')) {
    const i = r.path.lastIndexOf('#')
    const v = r.path.slice(i + 1).split(',').map(Number)
    if (v.length !== 4 || v.some((n) => !Number.isFinite(n)) || v[2] <= 0 || v[3] <= 0) return null
    return { path: r.path.slice(0, i), rect: [v[0], v[1], v[2], v[3]], out: [v[2], v[3]] }
  }
  return null
}
