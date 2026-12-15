/**
 * #98 (S2, SagaLib 1.5 SF_Layout): a Dialog node's stage layout: what it writes, whether it changes
 * the text's width (then the node's text is written as AddText after it: the game adds a rule's text
 * before its script, and a paragraph keeps the width it was added at), how many options fit, and
 * the mock-up's geometry. In-game facts: mods/SagaLib/docs/PRESENTATION.md (runs 1–15, (h)).
 */
import type { NodeLayout } from './model'

export const LAYOUT_PRESETS: { id: NodeLayout['preset']; label: string; help: string }[] = [
  { id: 'keep', label: 'Keep the layout in force', help: 'Whatever layout the dialog has now (a new picture that sets no layout puts the game\'s back).' },
  { id: 'default', label: "The game's layout", help: "The game's own sizes, font and picture again (SF_Layout default)." },
  { id: 'wide', label: 'Wide (no picture)', help: 'The picture is hidden and the text runs into its room, keeping its left edge (990 wide).' },
  { id: 'focus', label: 'Focus (text in the middle)', help: 'The picture is hidden and the text moves towards the middle of the screen: letters, logs, terminals.' },
  { id: 'tall', label: 'Tall text', help: 'The text panel up to 150 taller, growing upward: the options stay where they are. On small screens it grows less (100 at 1280 × 800), as there is less room above.' },
  { id: 'cinema', label: 'Cinema (short text band)', help: 'The text panel at 60% of its height, the picture shown: a short band of text under a scene.' },
  { id: 'custom', label: 'Custom size', help: 'Your own text panel size and place, in the words SF_Layout reads: 600, more200, less50, x1.5, base (the default), same (as now).' }
]

export const LAYOUT_FONTS: { id: NonNullable<NodeLayout['font']>; label: string }[] = [
  { id: 'insignia', label: 'Insignia (the options\' font)' }, { id: 'orbitron', label: 'Orbitron (machines, signage)' },
  { id: 'victor', label: 'Victor (a terminal)' }, { id: 'small', label: 'Small (notes, logs)' }, { id: 'large', label: 'Large' }
]

/** The dialog's own text panel (in game, 0.98a, any resolution: dev log run 1) and the room the picture column takes beside it. */
export const TEXT_W = 500, TEXT_H = 400, COLUMN_ROOM = 490

/** A size word SF_Layout reads (operators like + or = would stop the game loading the rules). */
export const SIZE_WORD = /^(-?\d+(\.\d+)?|more\d+(\.\d+)?|less\d+(\.\d+)?|x\d+(\.\d+)?|same|base)$/

/**
 * The layout's SF_Layout lines, after the node's picture. Every layout but `keep` starts from the
 * game's (the export writes `SF_Layout default` before the picture), so presets and custom sizes are
 * whole layouts and `default` writes nothing more here. Empty: nothing to write.
 */
export function layoutLines(l: NodeLayout | undefined): string[] {
  if (!l) return []
  const out: string[] = []
  switch (l.preset) {
    case 'wide': case 'focus': case 'tall': case 'cinema': out.push(`SF_Layout ${l.preset}`); break
    case 'custom': {
      // the text panel and the picture (x and y only together: SF_Layout reads them in that order)
      const t = l.text ?? {}
      const w = word(t.w, 'base'), h = word(t.h, 'base')
      const xy = t.x?.trim() || t.y?.trim() ? [word(t.x, 'base'), word(t.y, 'base')] : []
      out.push(['SF_Layout text', w, h, ...xy].join(' '))
      if (l.picture === 'hide') out.push('SF_Layout novisual')
      break
    }
  }
  if (l.font) out.push(`SF_Layout font ${l.font}`)
  if (l.static) out.push('SF_Layout static')
  return out
}
const word = (s: string | undefined, d: string) => (s?.trim() ? s.trim() : d)

/** Words in a custom layout SF_Layout can't read (the game would stop loading the rules on a sign). */
export function badWords(l: NodeLayout | undefined): string[] {
  if (l?.preset !== 'custom') return []
  return Object.values(l.text ?? {}).map((s) => s?.trim() ?? '').filter((s) => s && !SIZE_WORD.test(s))
}

/** A size word against the default (500 wide, 400 high), for the mock-up and checks; same = the default here. */
export function sizeOf(s: string | undefined, base: number): number {
  const t = s?.trim() ?? ''
  if (!t || t === 'base' || t === 'same') return base
  let m: RegExpExecArray | null
  if ((m = /^more(\d+(?:\.\d+)?)$/.exec(t))) return base + Number(m[1])
  if ((m = /^less(\d+(?:\.\d+)?)$/.exec(t))) return base - Number(m[1])
  if ((m = /^x(\d+(?:\.\d+)?)$/.exec(t))) return base * Number(m[1])
  if ((m = /^-(\d+(?:\.\d+)?)$/.exec(t))) return base - Number(m[1])
  const n = Number(t)
  return Number.isFinite(n) ? n : base
}

/** The text panel a layout gives, against the game's: width, height, where its left edge and top move, the picture. */
export interface TextGeometry { w: number; h: number; dx: number; dy: number; picture: boolean }
export function textGeometry(l: NodeLayout | undefined): TextGeometry | null {
  if (!l || l.preset === 'keep' || l.preset === 'default') return null
  switch (l.preset) {
    // wide: width and x offset +490: the text keeps its left edge
    case 'wide': return { w: TEXT_W + COLUMN_ROOM, h: TEXT_H, dx: 0, dy: 0, picture: false }
    // focus: width x1.1, x +250 (a wider panel grows to the left: the left edge moves 250 - 50)
    case 'focus': return { w: TEXT_W * 1.1, h: TEXT_H, dx: 250 - TEXT_W * 0.1, dy: 0, picture: false }
    // tall (#98, in game): up to 150 taller, all of it upward (SagaLib keeps the options where they are)
    case 'tall': return { w: TEXT_W, h: TEXT_H + 150, dx: 0, dy: -150, picture: true }
    case 'cinema': return { w: TEXT_W, h: TEXT_H * 0.6, dx: 0, dy: (TEXT_H * 0.4) / 2, picture: true }
    case 'custom': {
      const t = l.text ?? {}
      const w = Math.max(100, sizeOf(t.w, TEXT_W)), h = Math.max(60, sizeOf(t.h, TEXT_H))
      // without an x the panel stays centred where the default was; an x offset moves it all right
      // (the offsets are against the dialog's own, so a number is shown as a move from 0)
      const dx = t.x?.trim() ? sizeOf(t.x, 0) - (w - TEXT_W) : -(w - TEXT_W) / 2
      const dy = -(h - TEXT_H) / 2 - (t.y?.trim() ? sizeOf(t.y, 0) : 0)
      return { w, h, dx, dy, picture: l.picture !== 'hide' }
    }
  }
  return null
}

/** Whether the layout changes the text's width (or its font): the node's text then has to come after it. */
export function changesTextWidth(l: NodeLayout | undefined): boolean {
  if (!l) return false
  if (l.font) return true
  if (l.preset === 'wide' || l.preset === 'focus') return true
  if (l.preset === 'custom') { const w = l.text?.w?.trim(); return !!w && w !== 'base' && w !== 'same' && sizeOf(w, TEXT_W) !== TEXT_W }
  return false
}

/** Hides the picture (a picture on the same node wouldn't show). */
export const hidesPicture = (l: NodeLayout | undefined) => !!l && (l.preset === 'wide' || l.preset === 'focus' || (l.preset === 'custom' && l.picture === 'hide'))

/**
 * How many options fit at 1280 × 800 (in game #96: about 7; Tall grows upward since #98, so it keeps
 * the room), with the reason. A slider takes about two options' room.
 */
export function optionRoom(l: NodeLayout | undefined): { max: number; why: string } {
  if (l?.preset === 'custom') {
    const g = textGeometry(l)!
    // the text's bottom (where the options start) moves down by half the extra height, less the y offset
    const lost = Math.max(0, Math.round(g.h - TEXT_H + g.dy))
    if (lost >= 30) return { max: Math.max(2, 7 - Math.ceil(lost / 25)), why: `with this custom layout (the options move down about ${lost})` }
  }
  return { max: 7, why: 'at 1280 × 800' }
}

/** The line above the options the game shows unless a rule sets another (vanilla resets to it the same way). */
export const PROMPT_DEFAULT = 'You decide to...'
