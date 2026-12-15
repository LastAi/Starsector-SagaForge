/**
 * Visuals showing crops (SagaLib 1.5.0 views): the in-game check in mods\ImageLabMod. Its visuals use
 * the crops of its originals (Images › Original): ilab_bar (the bar picture), ilab_cards (four aces)
 * and ilab_raid (vanilla's covert squad, used where it is: never copied). An option at Waypoint 67
 * (EditorScratchpadMod's station, Test Range 67): "Image lab - crops in visuals".
 *
 * Added by scripts/imagelab-views.ts (Save only: the crop files are built by the app's Export, which
 * decodes the JPEG originals).
 */
import type { ModModel } from '../../src/shared/serialize'
import type { DialogNode, Display, QEdge, QNode, QuestPlan } from '../../src/shared/model'
import type { VisualDef } from '../../src/shared/visuals'
import { newQuest } from '../../src/shared/quest'

export const QUEST_VIEWS = 'ilab_views'

export function viewVisuals(): VisualDef[] {
  return [
    { id: 'ilab_v_banner4', name: 'Bar, banner 248 (crop banner4)', format: 'banner', height: 248, image: 'crop:ilab_bar/banner4', frame: 'border' },
    { id: 'ilab_v_banner6', name: 'Bar, banner 165 (crop banner6, inside banner4\'s file)', format: 'banner', height: 165, image: 'crop:ilab_bar/banner6', frame: 'border' },
    { id: 'ilab_v_square', name: 'Bar, square (crop square)', format: 'square', image: 'crop:ilab_bar/square', frame: ['rounded', 'border'] },
    { id: 'ilab_v_bartender', name: 'Bar, portrait 2:3 (crop bartender)', format: 'portrait', image: 'crop:ilab_bar/bartender', frame: 'border' },
    { id: 'ilab_v_raid', name: 'Vanilla raid, banner 165 (a part of the game\'s file)', format: 'banner', height: 165, image: 'crop:ilab_raid/top', frame: 'border' },
    // the user's scenario 1: a banner background with an image on each side (zoomed to fit)
    {
      id: 'ilab_v_scene', name: 'Banner scene: the bar with two aces', format: 'banner', height: 248, image: 'crop:ilab_bar/banner4', parallax: 4, frame: 'border',
      layers: [
        { id: 'left', image: 'crop:ilab_cards/ace_hearts', x: 0.1, y: 0.5, height: 210, width: 132, parallax: 10 },
        { id: 'right', image: 'crop:ilab_cards/ace_spades', x: 0.9, y: 0.5, height: 210, width: 132, parallax: 10 }
      ]
    }
  ]
}

const dlg = (id: string, x: number, y: number, title: string, text: string, visual: DialogNode['visual'], options: { id: string; text: string; shortcut?: string }[], displays: Display[] = []): DialogNode =>
  ({ id, type: 'dialog', x, y, title, visual, displays, highlights: [], conditions: [], script: [], phrases: [], text, options })
const vis = (id: string): DialogNode['visual'] => ({ kind: 'visual', visual: id })
const keep: DialogNode['visual'] = { kind: 'keep' }

export function viewsQuest(): QuestPlan {
  const q = newQuest(QUEST_VIEWS, 'Image lab - crops in visuals', 'dialog')
  q.start = { kind: 'option', trigger: 'PopulateOptions', conditions: ['$id == edi_station'], optionText: 'Image lab - crops in visuals' }
  const nodes: QNode[] = [{ id: 'start', type: 'start', x: 0, y: 0 }]
  const edges: QEdge[] = []
  const e = (from: string, handle: string, to: string) => edges.push({ id: `e_${from}_${handle}`, from, handle, to })
  const parts: [string, string, string, string][] = [
    ['banner6', 'Banner 165', 'ilab_v_banner6', 'Image lab (b): crop banner6, a 6:1 inside the 4:1 banner. It shares banner4\'s file: the same texture, another rectangle of it.'],
    ['square', 'Square', 'ilab_v_square', 'Image lab (c): crop square, in a square 300 with rounded corners.'],
    ['bartender', 'Portrait', 'ilab_v_bartender', 'Image lab (d): crop bartender, a 2:3 portrait.'],
    ['raid', 'Vanilla\'s raid, in place', 'ilab_v_raid', 'Image lab (e): a strip of vanilla\'s covert squad illustration, shown from the game\'s own file (no copy in the mod). It is softer than vanilla (detail 0.08: a 480 x 80 strip stretched across the banner).']
  ]
  nodes.push(dlg('hub', 240, 0, 'Hub', 'Image lab (a): crop banner4 of the bar picture as a banner 248. Saga Forge built one file for the bar\'s crops; this banner is a rectangle of it (a SagaLib view). Pick a part.', vis('ilab_v_banner4'),
    [...parts.map(([id, label]) => ({ id, text: label })), { id: 'scene', text: 'A banner scene with two cards' }, { id: 'leave', text: 'Leave', shortcut: 'ESC' }]))
  e('start', 'next', 'hub')
  nodes.push({ id: 'menu', type: 'link', x: 1200, y: 0, mode: 'menu', target: '' })
  e('hub', 'leave', 'menu')
  parts.forEach(([id, , v, text], i) => {
    nodes.push(dlg(id, 560, -300 + i * 120, id, text, vis(v), [{ id: `${id}_back`, text: 'Back', shortcut: 'ESC' }]))
    e('hub', id, id)
    e(id, `${id}_back`, 'hub')
  })
  nodes.push(dlg('scene', 560, 300, 'Scene', 'Image lab (f): the bar banner with an ace on each side, each a crop of the card sheet, layered over it (parallax: move the mouse).', vis('ilab_v_scene'),
    [{ id: 'swap', text: 'Swap the left card' }, { id: 'scene_back', text: 'Back', shortcut: 'ESC' }]))
  nodes.push(dlg('swap', 860, 300, 'Swapped', 'Image lab (f): the left card is now the ace of diamonds (SF_Layer to a crop, cross-faded over a second).', keep,
    [{ id: 'swap_back', text: 'Back to the hub', shortcut: 'ESC' }], [{ kind: 'layer', visual: 'ilab_v_scene', layer: 'left', to: 'crop:ilab_cards/ace_diamonds', seconds: 1 }]))
  e('hub', 'scene', 'scene'); e('scene', 'scene_back', 'hub'); e('scene', 'swap', 'swap'); e('swap', 'swap_back', 'hub')
  q.nodes = nodes
  q.edges = edges
  return q
}

/** Adds the content to ImageLabMod's model (replacing an earlier copy of it). */
export function addViews(m: ModModel): string[] {
  m.visuals = [...(m.visuals ?? []).filter((v) => !v.id.startsWith('ilab_v_')), ...viewVisuals()]
  m.quests = [...m.quests.filter((q) => q.id !== QUEST_VIEWS), viewsQuest()]
  return [`${viewVisuals().length} visuals ilab_v_*`, `conversation ${QUEST_VIEWS} at Waypoint 67 (EditorScratchpadMod)`]
}
