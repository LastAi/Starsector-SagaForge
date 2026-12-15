/**
 * Task #97 (Visuals page): the in-game check for visuals made in Saga Forge, added to
 * mods\EditorScratchpadMod (the user's place for checks Heliopolis doesn't cover) next to the #96
 * hand-written demo, which stays. Prefix edi_ (visuals edi_97_*), at Waypoint 67 in Test Range 67:
 * "Test 97 - visuals made in Saga Forge". Its images are the #96 demo's (graphics/sagalib96) plus a
 * sprite sheet made from a GIF (graphics/visuals/edi_97_radar.png, by scripts/scratch97.ts with the
 * Visuals page's own decoder and layout).
 *
 * Applied by scripts/scratch97.ts to the mod as it is on disk (Saga Forge's own save and export, so
 * the #96 demo's hand-written rules and files stay); test/visuals97.test.ts exports it too.
 */
import type { ModModel } from '../../src/shared/serialize'
import type { DialogNode, Display, QEdge, QNode, QuestPlan } from '../../src/shared/model'
import type { VisualAnimation, VisualDef } from '../../src/shared/visuals'
import { newQuest } from '../../src/shared/quest'

export const QUEST97 = 'edi_97'
export const RADAR = 'graphics/visuals/edi_97_radar.png'
const S = 'graphics/sagalib96'

/** The visuals, made as the Visuals page makes them (format picks, frames, layers back to front). */
export function visuals97(radar: VisualAnimation): VisualDef[] {
  return [
    { id: 'edi_97_home', name: '97 home', image: 'illustrations:space_bar', frame: ['rounded', 'border'] },
    // formats: the user's picks
    { id: 'edi_97_fmt_a', name: '97 A standard', image: `${S}/edi96_size_a.png`, frame: 'border' },
    { id: 'edi_97_fmt_b', name: '97 B square 300', format: 'square', image: `${S}/edi96_size_b.png`, frame: 'border' },
    { id: 'edi_97_fmt_c23', name: '97 C portrait 2:3', format: 'portrait', image: `${S}/edi96_size_c23.png`, frame: 'border' },
    { id: 'edi_97_fmt_c58', name: '97 C portrait 5:8, outer, wider text', format: 'portrait', width: 300, height: 480, align: 'outer', widenText: true, image: `${S}/edi96_size_c58.png`, frame: 'border' },
    { id: 'edi_97_fmt_e248', name: '97 E banner 248', format: 'banner', height: 248, image: `${S}/edi96_size_e248.png`, frame: 'border' },
    { id: 'edi_97_fmt_e165', name: '97 E banner 165', format: 'banner', height: 165, image: `${S}/edi96_size_e165.png`, frame: 'border' },
    { id: 'edi_97_fmt_f', name: '97 F column', format: 'column', image: `${S}/edi96_size_f.png`, frame: 'border' },
    { id: 'edi_97_fmt_g', name: '97 G strip', format: 'strip', image: `${S}/edi96_size_g.png`, frame: 'border' },
    // frames and references
    { id: 'edi_97_soft', name: '97 soft and tinted', image: 'illustrations:teahouse', frame: ['soft', 'tint'] },
    { id: 'edi_97_gold', name: '97 rounded, gold border', image: 'illustrations:teahouse', frame: ['rounded', 'border'], radius: 28, border: 3, borderColor: '#d8c070' },
    { id: 'edi_97_contain', name: '97 contain a wide picture', image: 'illustrations:credits_banner', fit: 'contain', frame: 'border' },
    { id: 'edi_97_face', name: '97 a portrait in the text', format: 'square', width: 160, height: 160, image: 'person:edi_broker', frame: ['rounded', 'border'] },
    { id: 'edi_97_item', name: '97 an item icon', format: 'square', image: 'item:hand_weapons', fit: 'contain', frame: 'border' },
    // a layered scene: back to front by depth, the room sized to cover the frame with its parallax, depth of field following the mouse
    {
      id: 'edi_97_bar', name: '97 the bar (layers, depth of field)', image: `${S}/edi96_bar_back.png`, parallax: 4, frame: 'border',
      depthOfField: { focus: 'officer', blur: 0.5, max: 5, follow: [{ x: -1, focus: 'room' }, { x: 0, focus: 'background' }, { x: 1, focus: 'officer' }] },
      layers: [
        { id: 'room', image: `${S}/edi96_bar_room.png`, width: 567, height: 316, parallax: 8 },
        { id: 'glow', image: `${S}/edi96_glow.png`, x: 0.45, y: 0.3, scale: 0.9, blend: 'additive', opacity: 0.8, tint: [255, 190, 110, 255], parallax: 10, animation: { type: 'pulse', seconds: 2.2, depth: 0.5 } },
        { id: 'officer', image: `${S}/edi96_officer_full.png`, x: 0.8, y: 1.05, anchor: 'bottom', width: 173, height: 310, parallax: 14 }
      ]
    },
    // animations: a GIF made a sprite sheet, a pan, a slideshow
    { id: 'edi_97_radar', name: '97 radar (a GIF made a sprite sheet)', format: 'square', image: RADAR, frame: ['rounded', 'border'], animation: radar },
    { id: 'edi_97_pan', name: '97 a slow pan', image: 'illustrations:industrial_megafacility', frame: 'border', animation: { type: 'pan', seconds: 10, zoom: 1.25, x: 0.8, y: -0.3 } },
    { id: 'edi_97_slides', name: '97 a slideshow', image: 'illustrations:urban00', images: ['illustrations:urban01', 'illustrations:urban02'], frame: 'border', animation: { type: 'slideshow', hold: 3, fade: 1.2 } }
  ]
}

const dlg = (id: string, x: number, y: number, title: string, text: string, visual: DialogNode['visual'], options: { id: string; text: string; shortcut?: string }[], displays: Display[] = []): DialogNode =>
  ({ id, type: 'dialog', x, y, title, visual, displays, highlights: [], conditions: [], script: [], phrases: [], text, options })
const vis = (id: string): DialogNode['visual'] => ({ kind: 'visual', visual: id })
const keep: DialogNode['visual'] = { kind: 'keep' }

/** The conversation: an option in Waypoint 67's menu; every part leads back to its hub; Leave goes back to the station's menu. */
export function quest97(): QuestPlan {
  const q = newQuest(QUEST97, 'Test 97 - visuals', 'dialog')
  q.start = { kind: 'option', trigger: 'PopulateOptions', conditions: ['$id == edi_station'], optionText: 'Test 97 - visuals made in Saga Forge' }
  const nodes: QNode[] = [{ id: 'start', type: 'start', x: 0, y: 0 }]
  const edges: QEdge[] = []
  const e = (from: string, handle: string, to: string) => edges.push({ id: `e_${from}_${handle}`, from, handle, to })
  nodes.push(dlg('offer', 240, 0, 'Hub', 'Test 97 (a): visuals made on Saga Forge\'s Visuals page, exported to data/sagaforge/visuals. Pick a part.', vis('edi_97_home'), [
    { id: 'formats', text: 'Formats' }, { id: 'frames', text: 'Frames and pictures' }, { id: 'scene', text: 'A layered scene' },
    { id: 'anims', text: 'Animations' }, { id: 'inline', text: 'Visuals in the text' }, { id: 'leave', text: 'Leave', shortcut: 'ESC' }]))
  e('start', 'next', 'offer')
  nodes.push({ id: 'menu', type: 'link', x: 1400, y: 0, mode: 'menu', target: '' })
  e('offer', 'leave', 'menu')

  // (b) formats
  const fmts: [string, string, string, string][] = [
    ['fmt_b', 'B square 300', 'edi_97_fmt_b', 'Test 97 (b) B: a square, 300 x 300, centred in the picture column.'],
    ['fmt_c23', 'C portrait 2 to 3', 'edi_97_fmt_c23', 'Test 97 (b) C: a 2 to 3 portrait, 320 x 480.'],
    ['fmt_c58', 'C portrait 5 to 8, outer edge, wider text', 'edi_97_fmt_c58', 'Test 97 (b) C: a 5 to 8 portrait, 300 x 480, against the outer edge; the text takes the 180 pixels it leaves. This paragraph wraps at the old width (the game adds it before the picture changes the layout); the next one is wider.'],
    ['fmt_e248', 'E banner 248', 'edi_97_fmt_e248', 'Test 97 (b) E: a banner 248 high across the top; about 7 lines of text fit under it. The options stay where they were.'],
    ['fmt_e165', 'E banner 165', 'edi_97_fmt_e165', 'Test 97 (b) E: a banner 165 high; about 12 lines of text fit under it.'],
    ['fmt_f', 'F column', 'edi_97_fmt_f', 'Test 97 (b) F: the picture column\'s whole height, from its top to the dialog\'s bottom.']
  ]
  nodes.push(dlg('formats', 520, -300, 'Formats', 'Test 97 (b) A: the standard format, 480 x 300, an 819 x 512 file. Pick another format; each comes back here with Back.', vis('edi_97_fmt_a'),
    [...fmts.map(([id, label]) => ({ id, text: label })), { id: 'formats_back', text: 'Back', shortcut: 'ESC' }]))
  e('offer', 'formats', 'formats')
  e('formats', 'formats_back', 'offer')
  fmts.forEach(([id, , v, text], i) => {
    const extra = id === 'fmt_c58' ? [{ kind: 'text', text: 'Test 97 (b) C: this paragraph came after the picture, so it uses the wider text.' } as Display] : []
    nodes.push(dlg(id, 820, -500 + i * 120, id, text, vis(v), [{ id: `${id}_back`, text: 'Back', shortcut: 'ESC' }], extra))
    e('formats', id, id)
    e(id, `${id}_back`, 'formats')
  })

  // (c) frames and references
  const frames: [string, string, string, string][] = [
    ['gold', 'Rounded corners, a gold border', 'edi_97_gold', 'Test 97 (c): rounded corners (radius 28) and a 3 pixel gold border.'],
    ['contain', 'A wide picture, contained', 'edi_97_contain', 'Test 97 (c): the whole wide picture, its shape kept (fit contain), with a border.'],
    ['item', 'An item icon', 'edi_97_item', 'Test 97 (c): item:hand_weapons, contained in a 300 square.']
  ]
  nodes.push(dlg('frames', 520, 300, 'Frames', 'Test 97 (c): a soft edge and the memory tint. Pick another frame.', vis('edi_97_soft'),
    [...frames.map(([id, label]) => ({ id, text: label })), { id: 'frames_back', text: 'Back', shortcut: 'ESC' }]))
  e('offer', 'frames', 'frames')
  e('frames', 'frames_back', 'offer')
  frames.forEach(([id, , v, text], i) => {
    nodes.push(dlg(id, 820, 260 + i * 120, id, text, vis(v), [{ id: `${id}_back`, text: 'Back', shortcut: 'ESC' }]))
    e('frames', id, id)
    e(id, `${id}_back`, 'frames')
  })

  // (d) a layered scene: SF_Layer and SF_Focus as node displays
  nodes.push(dlg('scene', 520, 700, 'Scene', 'Test 97 (d): the bar in three depths (background 4, room 8, officer 14) and a pulsing light. Move the mouse left and right: the scene moves, and the focus follows (left the room, middle the dock, right the officer).', vis('edi_97_bar'), [
    { id: 'away', text: 'The officer steps away' }, { id: 'room_focus', text: 'Look at the room' }, { id: 'scene_back', text: 'Back', shortcut: 'ESC' }]))
  e('offer', 'scene', 'scene')
  e('scene', 'scene_back', 'offer')
  nodes.push(dlg('away', 820, 640, 'Away', 'Test 97 (d): she steps away (SF_Layer edi_97_bar officer hide, cross-faded over half a second).', keep, [{ id: 'comes_back', text: 'She comes back' }], [{ kind: 'layer', visual: 'edi_97_bar', layer: 'officer', to: 'hide', seconds: 0.5 }]))
  nodes.push(dlg('comes_back', 1100, 640, 'Back again', 'Test 97 (d): she is back (SF_Layer edi_97_bar officer show).', keep, [{ id: 'back_scene', text: 'Back to the scene' }], [{ kind: 'layer', visual: 'edi_97_bar', layer: 'officer', to: 'show', seconds: 0.5 }]))
  nodes.push(dlg('room_focus', 820, 780, 'Room', 'Test 97 (d): the focus glides to the room over two seconds (SF_Focus edi_97_bar room 2); the mouse no longer moves it.', keep, [{ id: 'mouse_focus', text: 'Let the mouse decide again' }], [{ kind: 'focus', visual: 'edi_97_bar', target: 'room', seconds: 2 }]))
  nodes.push(dlg('mouse_focus', 1100, 780, 'Mouse', 'Test 97 (d): the mouse drives the focus again (SF_Focus edi_97_bar mouse).', keep, [{ id: 'back_scene2', text: 'Back to the scene' }], [{ kind: 'focus', visual: 'edi_97_bar', target: 'mouse' }]))
  e('scene', 'away', 'away'); e('away', 'comes_back', 'comes_back'); e('comes_back', 'back_scene', 'scene')
  e('scene', 'room_focus', 'room_focus'); e('room_focus', 'mouse_focus', 'mouse_focus'); e('mouse_focus', 'back_scene2', 'scene')

  // (e) animations
  const anims: [string, string, string, string][] = [
    ['pan', 'A slow pan', 'edi_97_pan', 'Test 97 (e): a slow pan and zoom of a still, back and forth.'],
    ['slides', 'A slideshow', 'edi_97_slides', 'Test 97 (e): three pictures, cross-faded.']
  ]
  nodes.push(dlg('anims', 520, 1000, 'Animations', 'Test 97 (e): a GIF made a sprite sheet on the Visuals page (12 frames, a radar sweep).', vis('edi_97_radar'),
    [...anims.map(([id, label]) => ({ id, text: label })), { id: 'anims_back', text: 'Back', shortcut: 'ESC' }]))
  e('offer', 'anims', 'anims')
  e('anims', 'anims_back', 'offer')
  anims.forEach(([id, , v, text], i) => {
    nodes.push(dlg(id, 820, 960 + i * 120, id, text, vis(v), [{ id: `${id}_back`, text: 'Back', shortcut: 'ESC' }]))
    e('anims', id, id)
    e(id, `${id}_back`, 'anims')
  })

  // (f) in the text: a strip (SF_Visual of a strip goes in the text) and a portrait (SF_Show visual)
  nodes.push(dlg('inline', 520, 1300, 'In the text', 'Test 97 (f): a strip in the text, then the broker\'s portrait as a visual (person:edi_broker) after this paragraph.', keep, [{ id: 'inline_back', text: 'Back', shortcut: 'ESC' }],
    [{ kind: 'visual', visual: 'edi_97_fmt_g', at: -1 }, { kind: 'visual', visual: 'edi_97_face' }]))
  e('offer', 'inline', 'inline')
  e('inline', 'inline_back', 'offer')

  q.nodes = nodes
  q.edges = edges
  return q
}

/** Adds the #97 content to the scratchpad's model (replacing an earlier copy of it). */
export function addTest97(m: ModModel, radar: VisualAnimation): string[] {
  m.visuals = [...(m.visuals ?? []).filter((v) => !v.id.startsWith('edi_97_') && !v.id.startsWith('edi97_')), ...visuals97(radar)]
  m.quests = [...m.quests.filter((q) => q.id !== QUEST97 && q.id !== 'edi97_visuals'), quest97()]
  return [`${visuals97(radar).length} visuals edi_97_*`, `conversation ${QUEST97} at Waypoint 67`]
}
