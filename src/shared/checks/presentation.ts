/**
 * #98 (S2): checks of a quest's dialog presentation (SagaLib 1.5 layouts, clearing, option tools).
 * The option counts, the drawer's labels and the AddText rule are checked by the export itself
 * (export/questrules.ts); these look across nodes and at the values.
 */
import type { Problem } from '../api'
import type { DialogNode, QNode, QuestPlan } from '../model'
import type { ModModel } from '../serialize'
import { hidesPicture, sizeOf, TEXT_W } from '../layouts'
import { parseImageRef, visualById } from '../visuals'

const COLOUR_NAMES = new Set(['gray', 'grey', 'bad', 'good', 'highlight', 'h', 'story'])

/** Leaves the dialog to something else: the place's menu, the bar, other content, the end of it. */
const EXIT_LINE = /^\s*(EndConversation|DismissDialog|SF_BackToMenu|BarCMD\b|FireAll\s+PopulateOptions|FireBest\s+PopulateOptions)/

export function presentationProblems(q: QuestPlan, m: { visuals?: ModModel['visuals'] }): Problem[] {
  const out: Problem[] = []
  const ref = (node?: string, opt?: string) => ({ page: 'quests' as const, id: q.id, sub: node && opt ? `${node}/${opt}` : node })
  const byId = new Map(q.nodes.map((n) => [n.id, n]))
  const dialogs = q.nodes.filter((n): n is DialogNode => n.type === 'dialog')
  const widthVisual = (n: DialogNode) => {
    if (n.visual.kind !== 'visual') return false
    const vd = visualById(m, n.visual.visual)
    return !!vd && vd.format === 'banner' && (vd.bannerText === 'wide' || vd.bannerText === 'right')
  }
  /** The text is wider than the game's while this node shows (its own layout or banner). */
  const wide = (n: DialogNode) => { const l = n.layout; return (!!l && (l.preset === 'wide' || l.preset === 'focus' || (l.preset === 'custom' && sizeOf(l.text?.w, TEXT_W) > TEXT_W))) || widthVisual(n) }
  const usesLayouts = dialogs.some((n) => (n.layout && n.layout.preset !== 'keep') || n.layout?.font || (n.visual.kind === 'visual' && visualById(m, n.visual.visual)?.format === 'banner'))

  // the dialog nodes right before a node (through Action, Stage, Branch… nodes, not through other dialogs)
  const before = (id: string): DialogNode[] => {
    const seen = new Set<string>(), found: DialogNode[] = []
    const todo = [id]
    while (todo.length) {
      const cur = todo.pop()!
      for (const e of q.edges) {
        if (e.to !== cur || seen.has(e.from)) continue
        seen.add(e.from)
        const src = byId.get(e.from)
        if (!src || src.type === 'note' || src.type === 'start') continue
        if (src.type === 'dialog') found.push(src)
        else if (src.type !== 'wait') todo.push(src.id)
      }
    }
    return found
  }

  for (const n of dialogs) {
    const name = n.title ?? n.id
    // in game #96 (run 9, run 15): wide paragraphs are cut off at the right when the text narrows again
    const narrows = !wide(n) && ((n.layout && n.layout.preset !== 'keep') || (n.visual.kind !== 'keep' && n.visual.kind !== 'none'))
    if (narrows && !n.clearText) {
      const from = before(n.id).filter(wide)
      if (from.length) out.push({ level: 'warning', area: 'Quest', ref: ref(n.id), key: `widecut:${q.id}:${n.id}`,
        message: `"${name}" comes after ${from.map((f) => `"${f.title ?? f.id}"`).join(', ')}, whose text is wider: its paragraphs are cut off at the right once the text is narrower again. Tick Presentation › Clear earlier text here.`,
        fixes: [{ label: 'Clear earlier text', action: 'clearTextOn', arg: { quest: q.id, node: n.id } }] })
    }
    if (hidesPicture(n.layout) && ['illustration', 'person', 'visual', 'planet', 'ship', 'fleets', 'mapMarker'].includes(n.visual.kind) && !(n.visual.kind === 'visual' && visualById(m, n.visual.visual)?.format === 'strip'))
      out.push({ level: 'warning', area: 'Quest', ref: ref(n.id), key: `layouthide:${q.id}:${n.id}`, message: `"${name}": its layout hides the picture, so its picture won't show. Pick another layout, or Visual › Keep.` })
    if (n.visual.kind === 'visual' && visualById(m, n.visual.visual)?.format === 'banner' && n.layout && n.layout.preset !== 'keep')
      out.push({ level: 'warning', area: 'Quest', ref: ref(n.id), key: `layoutbanner:${q.id}:${n.id}`, message: `"${name}" shows a banner and sets a layout: the layout replaces the banner's room for the text. Use Layout › Keep with a banner (set where the text goes on the visual).` })
    for (const o of n.options) {
      const c = o.color?.trim()
      if (c && !COLOUR_NAMES.has(c)) {
        const parts = c.split(',')
        if (parts.length > 1 && (parts.length !== 4 || parts.some((x) => !/^\s*\d{1,3}\s*$/.test(x) || Number(x) > 255)))
          out.push({ level: 'error', area: 'Quest', ref: ref(n.id, o.id), key: `optcolour:${q.id}:${n.id}:${o.id}`, message: `"${name}" › option "${o.text}": the colour "${c}" needs four numbers 0–255 (r,g,b,a), or a name (gray, bad, good, highlight).` })
        else if (parts.length === 1 && !/^\w+$/.test(c))
          out.push({ level: 'error', area: 'Quest', ref: ref(n.id, o.id), key: `optcolour:${q.id}:${n.id}:${o.id}`, message: `"${name}" › option "${o.text}": "${c}" isn't a colour (a name, a settings.json colour id, or r,g,b,a).` })
      }
      if (o.color && o.story) out.push({ level: 'info', area: 'Quest', ref: ref(n.id, o.id), key: `optcolourstory:${q.id}:${n.id}:${o.id}`, message: `"${name}" › option "${o.text}" is a story option: it keeps the story colour, its own colour isn't written.` })
      if (o.picture?.image && parseImageRef(o.picture.image).kind === 'crop')
        out.push({ level: 'warning', area: 'Quest', ref: ref(n.id, o.id), key: `optpiccrop:${q.id}:${n.id}:${o.id}`, message: `"${name}" › option "${o.text}": a tooltip picture shows its whole file, so a crop would show everything around it. Make a visual of the crop (Visuals page) and use that.` })
    }
    for (const s of n.selectors ?? []) {
      if (!/^\$[\w.]+$/.test(s.key.trim())) out.push({ level: 'error', area: 'Quest', ref: ref(n.id), key: `selkey:${q.id}:${n.id}:${s.key}`, message: `"${name}": a slider's value goes to a memory key ($name, $global.name), not "${s.key}".` })
      if (!(s.max > s.min)) out.push({ level: 'error', area: 'Quest', ref: ref(n.id), key: `selrange:${q.id}:${n.id}:${s.key}`, message: `"${name}": the slider "${s.text}" goes from ${s.min} to ${s.max}: the highest must be above the lowest.` })
      if (s.text.includes(':')) out.push({ level: 'info', area: 'Quest', ref: ref(n.id), key: `selcolon:${q.id}:${n.id}:${s.key}`, message: `"${name}": the slider "${s.text}" shows its value after its label ("${s.text}: 5" in the mock-up); a colon of its own reads twice.` })
    }
  }

  /*
   * In game #96 (j): a conversation at another mod's market (a comm, a bar event, an option in its
   * menu) must hand the dialog back as that mod made it. The export puts the game's layout back on
   * every way out it writes; lines written by hand (Extra script lines, Script line) that leave
   * don't get it.
   */
  if (usesLayouts) {
    const at = q.start.kind === 'contact' ? 'a comm with a contact' : q.start.kind === 'bar' || q.start.kind === 'barScene' ? 'a bar' : q.start.kind === 'option' ? "a place's menu" : 'the dialog'
    const lines = (n: QNode): string[] => (n.type === 'dialog' ? n.script : n.type === 'action' ? n.ops.flatMap((o) => (o.op === 'line' ? [o.line] : [])) : [])
    for (const n of q.nodes) {
      const ls = lines(n)
      const i = ls.findIndex((l) => EXIT_LINE.test(l))
      if (i < 0 || ls.slice(0, i).some((l) => /^\s*SF_Layout\s+default\b/.test(l))) continue
      out.push({ level: 'warning', area: 'Quest', ref: ref(n.id), key: `layoutexit:${q.id}:${n.id}`,
        message: `"${(n as { title?: string }).title ?? n.id}" leaves the conversation by a line written by hand (${ls[i].trim()}), in a quest with layouts: the game's layout isn't put back first, so ${at} (another mod's, too) keeps this quest's layout. Add "SF_Layout default" before it, or use a Link node (the export adds it).` })
    }
  }
  return out
}
