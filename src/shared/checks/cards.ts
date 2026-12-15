/**
 * #99 (S3): checks of a quest's card sets that look across nodes or need the game's fonts. What a
 * single node can't do (story or disable-able options as cards, the Back/Leave kept in the list, the
 * reveal's deck) is checked by the export itself (export/questrules.ts cardChecks).
 */
import type { Problem } from '../api'
import type { DialogNode, QuestPlan } from '../model'
import type { ModModel } from '../serialize'
import { visualById } from '../visuals'
import { cardDialogFeatures, cardOptions, cardTextIssues, placeOf, rowOverflow, titleRoomToFit, type CardFonts } from '../cards'

export function cardProblems(q: QuestPlan, m: { visuals?: ModModel['visuals'] }, fonts?: CardFonts | null): Problem[] {
  const out: Problem[] = []
  const ref = (node: string, opt?: string) => ({ page: 'quests' as const, id: q.id, sub: opt ? `${node}/${opt}` : node })
  const byId = new Map(q.nodes.map((n) => [n.id, n]))
  // the Dialog nodes right before a node (through Action, Branch… nodes, not through a Wait)
  const before = (id: string): DialogNode[] => {
    const seen = new Set<string>(), found: DialogNode[] = []
    const todo = [id]
    while (todo.length) {
      const cur = todo.pop()!
      for (const e of q.edges) {
        if (e.to !== cur || seen.has(e.from)) continue
        seen.add(e.from)
        const src = byId.get(e.from)
        if (!src || src.type === 'note' || src.type === 'start' || src.type === 'wait') continue
        if (src.type === 'dialog') found.push(src)
        else todo.push(src.id)
      }
    }
    return found
  }
  const isBanner = (n: DialogNode) => n.visual.kind === 'visual' && visualById(m, n.visual.visual)?.format === 'banner'
  /** A banner on screen at the node: its own, or one shown before it and kept (every way in). */
  // (a loop back to a node already asked about adds nothing: it is null and left out)
  const bannerAt = (n: DialogNode, seen = new Set<string>()): 'yes' | 'no' | 'some' | null => {
    if (n.visual.kind === 'visual') return isBanner(n) ? 'yes' : 'no'
    if (n.visual.kind !== 'keep' && n.visual.kind !== 'none') return 'no'
    if (seen.has(n.id)) return null
    seen.add(n.id)
    const r = before(n.id).map((b) => bannerAt(b, seen)).filter((x): x is 'yes' | 'no' | 'some' => x !== null)
    if (!r.length) return seen.size > 1 ? null : 'no'
    return r.every((x) => x === 'yes') ? 'yes' : r.some((x) => x !== 'no') ? 'some' : 'no'
  }

  for (const n of q.nodes) {
    if (n.type !== 'dialog' || !n.cards) continue
    const cs = cardOptions(n)
    if (!cs.length) continue
    const name = n.title ?? n.id
    const nc = n.cards
    const where = placeOf(nc)
    const p = (level: Problem['level'], key: string, message: string, opt?: string) => out.push({ level, area: 'Quest', ref: ref(n.id, opt), key: `${key}:${q.id}:${n.id}${opt ? `:${opt}` : ''}`, message: `"${name}": ${message}` })
    // the user, 2026-11-29: card dialogs are one-offs, and whoever sets one up is warned
    const feats = cardDialogFeatures(n)
    if (feats.length) p('info', 'carddialog', `a card dialog (${feats.join(', ')}). Card dialogs are meant as one-offs: ${nc.replace ? "the cards' choices have no number keys and aren't read aloud, " : ''}keep the usual option list for everyday dialog.`)
    // in game #96 run 15: a panel can't be taken out of the text, only blanked
    if (where === 'text') p('warning', 'cardtext', `its ${nc.style === 'icons' ? 'icon bar is' : 'cards are'} in the text: after a pick an empty frame stays there, and each visit adds another to the text history. The right side (the picture column) is the default.`)
    if (where === 'visual' && n.visual.kind !== 'keep' && n.visual.kind !== 'none' && n.visual.kind !== 'hide' && !isBanner(n))
      p('info', 'cardpicture', "its cards go in the picture column, so they take the place of the node's picture. Put them under a banner (\"Under a banner\"), or leave the picture out.")
    const b = bannerAt(n) ?? 'no'
    if (where === 'stage' && b !== 'yes') p(b === 'no' ? 'error' : 'warning', 'cardstage', `a card stage sits under a banner, and ${b === 'no' ? 'no banner is shown here' : 'not every way here shows one'}: SagaLib then puts the cards in the picture column instead. Show a banner on this node (Visual › a banner) or on the one before.`)
    if (where === 'column' && b === 'no') p('info', 'cardcolumn', 'its cards go "under a banner", but no banner is shown here: they go in the picture column.')
    if (where === 'column' && n.visual.kind === 'visual' && visualById(m, n.visual.visual)?.bannerText === 'wide') p('warning', 'cardcolwide', "its banner's text runs across, so there is no empty side for the cards: they replace the banner in the picture column.")
    const over = rowOverflow(nc, cs.length)
    if (over > 0) p('warning', 'cardrow', `${cs.length} cards ${nc.cardWidth} wide with their gaps are ${Math.round(over)} px wider than their room: the row runs over its edges. Make the cards narrower, or leave the card width empty (shared out).`)
    // E11: the card text measured in the game's fonts (live checks load them from the game)
    if (fonts) {
      const room = titleRoomToFit(n, fonts)
      for (const i of cardTextIssues(n, fonts)) {
        p(i.level, i.option ? 'cardtitle' : 'carddeckttl', i.message, i.option)
        if (i.room && room) out[out.length - 1].fixes = [{ label: `Grow the title room to ${room} px`, action: 'titleRoom', arg: { quest: q.id, node: n.id, room } }]
      }
    }
  }
  return out
}
