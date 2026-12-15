/**
 * A quest plan → the rules.csv rows the game will run (PLAN.md §4.3, §4.4, §4.9; docs/FORMATS.md).
 * Play mode runs exactly these rows, so it tests what the game will see.
 *
 * How nodes become rules:
 *  - Every node that does something is one rule, id "<quest>_<node>". Option ids are "<quest>_<option>".
 *  - A node reached by exactly one Dialog option fires on DialogOptionSelected with
 *    "$option == <that option>". Any other node gets its own trigger "<quest>_<node>", and whatever
 *    leads there jumps with "FireBest <quest>_<node>" (an option gets a small "_go" rule for it).
 *  - Options with conditions (show if, show once) are added by their own FireAll rules, the way
 *    vanilla adds conditional options; then all of that node's options come from those rules.
 *  - A rule's script runs after its text (FORMATS.md), so displays placed between paragraphs make
 *    the text after them AddText lines.
 */
import { expandGroups, type NodeGroupDef } from '../nodegroups'
import { freedWidth, type VisualDef } from '../visuals'
import type { RuleRow } from '../rules/types'
import type { BranchNode, DialogNode, Display, OptionDef, Phrase, PoolPlan, QEdge, QNode, QuestPlan, Visual } from '../model'
import type { Problem } from '../api'
import { paragraphs, parseCondition, quoteArg, textVariants } from '../rules/parse'
import { changesTextWidth, layoutLines, optionRoom, PROMPT_DEFAULT } from '../layouts'
import { arriveTakesOver, targetPartOf, targetVarOf } from '../targets'
import { BOUNTY_WAIT_OUTCOMES, startQuestLines } from '../quest'
import { unlockFlag } from '../research'
import { pluginLine, pluginResultKey, pluginResultTrigger } from '../plugins'
import { giftEmpty, menuClosedTrigger, menuLine, MENU_TAKEN, type MenuDef } from '../menus'
import { cardOptions, cardsLine, cardTitle, placeOf, revealMemory, runtimeCardSet } from '../cards'

/**
 * #97: pages turned on: the Esc option pinned, and as many a page as keep the screen at 7 options
 * (the page's + Previous / Next + the pinned; past 7 the list scrolls), 2 to 5.
 */
export function pagesDefault(options: OptionDef[]): { perPage: number; always: string[] } {
  const always = options.filter((o) => o.shortcut === 'ESC').map((o) => o.id)
  return { perPage: Math.max(2, Math.min(5, 7 - 2 - always.length)), always }
}

/**
 * #97: how a node's options fall into pages (vanilla PaginatedOptions under SF_Pages): the options
 * not "on every page" are paged, `perPage` a page; with no more than that there is one page and no
 * Previous / Next. `shown`: the most options one page shows (paged + every page + the two buttons).
 */
export interface PagePlan { paged: number; always: number; per: number; pages: string[][]; turns: boolean; perShown: number; shown: number }
export function pagePlan(n: Pick<DialogNode, 'options' | 'pages'>): PagePlan {
  const always = new Set(n.pages?.always ?? [])
  const per = Math.max(1, Math.round(n.pages?.perPage ?? 5))
  const rest = n.options.filter((o) => !always.has(o.id)).map((o) => o.text || o.id)
  const turns = rest.length > per
  const pages: string[][] = []
  for (let i = 0; i < rest.length; i += per) pages.push(rest.slice(i, i + per))
  const perShown = Math.min(per, rest.length)
  const nAlways = n.options.length - rest.length
  return { paged: rest.length, always: nAlways, per, pages, turns, perShown, shown: perShown + nAlways + (turns ? 2 : 0) }
}

export interface CompileOptions {
  /** The mod uses SagaLib (quests always do; dialog-only content may not). */
  sagalib: boolean
  /** Mod-wide and people's phrases (named tokens). */
  phrases: Phrase[]
  /** Item names, for the readable text of "Gained" lines in comments; optional. */
  sourceId?: string
  /** Commodity or special item (special items need AddRemoveAnyItem SPECIAL); unknown = commodity. */
  itemKind?: (id: string) => "commodity" | "special" | undefined
  /** How an image reference is written (SF_Layer to a crop: a SagaLib view); unchanged when missing. */
  imageRef?: (ref: string) => string
  /**
   * RC-F2: objects a "Protect this wreck" lock answers at. The lock owns their arrival (only
   * Leave), so an Arrive there takes the arrival over at its step, as before.
   */
  lockedEntities?: Set<string>
  /** Phase 7a: the mod's named pools, to check a Random branch's pool exists. */
  pools?: PoolPlan[]
  /** #67 U43: the mod's node groups, for placed groups (expanded first); the mod's prefix for {{prefix}}. */
  groups?: NodeGroupDef[]
  prefix?: string
  /**
   * #97 (SagaLib 1.5): the mod's visuals. A banner or a widened text moves the dialog's text; the
   * export puts the game's layout back (SF_Layout default) when such a quest shows another picture or
   * hands the dialog back to the place's menu or other content.
   */
  visuals?: VisualDef[]
  /** #100 (SagaLib 1.5): the mod's menus (Open menu nodes check theirs exists). Missing: not checked. */
  menus?: MenuDef[]
}

export interface CompiledQuest {
  rows: RuleRow[]
  /** Which plan node each rule came from. */
  nodeOf: Record<string, string>
  problems: Problem[]
  /** Flags this export generates (show-once). */
  generatedFlags: { key: string; node: string; option: string; scope: 'conversation' | 'ever' }[]
  /** Uses SagaLib commands (SF_…), so the mod needs the dependency. */
  usesSagaLib: boolean
  /** Option ids → node they belong to. */
  optionNode: Record<string, string>
  /** The trigger that enters each node. */
  entry: Record<string, Entry>
  /** #99 (SagaLib 1.5): the card sets of the quest's Dialog nodes, as the visuals file holds them (`cards`). */
  cardSets: import('../cards').RuntimeCardSet[]
}

export interface Entry { trigger: string; conds: string[] }

export const optionId = (q: QuestPlan, o: string) => `${q.id}_${o}`
export const nodeRuleId = (q: QuestPlan, n: string) => `${q.id}_${n}`
export const nodeTrigger = (q: QuestPlan, n: string) => `${q.id}_${n}`

/**
 * Whether two Branch cases can never both hold, so FireBest never has to choose between them: one
 * tests $x and the other !$x, both test $x == with different values, both test one quest's step or
 * state with different values, or both test one MagicLib bounty's state with no state in common
 * (#59; "ended" = succeeded, failed, expired, dismissed).
 */
export function exclusiveCases(a: string[], b: string[]): boolean {
  const ENDS = ['succeeded', 'failed', 'expired', 'dismissed']
  const states = (w: string[]) => new Set(w.flatMap((x) => (x === 'ended' ? ENDS : [x])))
  for (const x of a) for (const y of b) {
    const l = x.trim(), r = y.trim()
    if (l === `!${r}` || r === `!${l}`) { if (/^!?\$[\w.]+$/.test(l)) return true }
    const eq = (s: string) => /^(\$[\w.]+)\s*==\s*(\S+)$/.exec(s)
    const el = eq(l), er = eq(r)
    if (el && er && el[1] === er[1] && el[2] !== er[2]) return true
    const cmd = (s: string) => (s.startsWith('!') ? null : s.split(/\s+/))
    const cl = cmd(l), cr = cmd(r)
    if (!cl || !cr || cl[0] !== cr[0] || cl[1] !== cr[1]) continue
    if ((cl[0] === 'SF_AtStep' || cl[0] === 'SF_QuestState') && cl.length === 3 && cr.length === 3 && cl[2] !== cr[2]) return true
    if (cl[0] === 'SF_BountyState' && cl.length > 2 && cr.length > 2) {
      const sl = states(cl.slice(2)), sr = states(cr.slice(2))
      if (![...sl].some((s) => sr.has(s))) return true
    }
  }
  return false
}
export const startOptionId = (q: QuestPlan) => `${q.id}_start`
export const stepKey = (q: QuestPlan) => `$global.${q.id}_step`
/** Where a conversation branch that shows nothing more goes: back to the person's / place's menu. */
export const BACK_TO_MENU = 'FireAll PopulateOptions'
/** The same with SagaLib: closes the dialog when there's no menu to go back to. */
export const SAGA_BACK_TO_MENU = 'SF_BackToMenu'
/** #99 (SagaLib 1.5): the place's picture as it was before SagaLib's first visual or cards in the panel. */
export const VISUAL_RESTORE = 'SF_Visual restore'
/** SagaLib 1.5: save the place's picture now (once per conversation) for SF_Visual restore. */
export const VISUAL_SAVE = 'SF_Visual save'
/** Picture kinds a node shows with the game's own commands (they replace the place's picture). */
const VANILLA_PICTURES = new Set(['person', 'illustration', 'planet', 'mapMarker', 'fleets', 'ship', 'hide'])
/** Phase 7b (RC-R6): back to the bar after a bar scene, with a Continue first (vanilla's own scenes). */
export const BACK_TO_BAR = 'BarCMD returnFromEvent true'
/** Vanilla's "back to the bar" without a Continue page (genericBarEventBackToBar). */
export const BACK_TO_BAR_NOW = 'BarCMD returnFromEvent false'

const quote = (s: string) => `"${s.replace(/"/g, "'")}"`

export function compileQuest(plan: QuestPlan, opts: CompileOptions): CompiledQuest {
  // #67 U43: placed node groups are their normal nodes here
  const q = expandGroups(plan, opts.groups, opts.prefix)
  const rows: RuleRow[] = []
  const nodeOf: Record<string, string> = {}
  const problems: Problem[] = []
  const generatedFlags: CompiledQuest['generatedFlags'] = []
  const optionNode: Record<string, string> = {}
  const cardSets: import('../cards').RuntimeCardSet[] = []
  let usesSagaLib = q.kind === 'quest'
  const byId = new Map(q.nodes.map((n) => [n.id, n]))
  const incoming = new Map<string, QEdge[]>()
  for (const e of q.edges) incoming.set(e.to, [...(incoming.get(e.to) ?? []), e])
  const outOf = (n: string, handle: string) => q.edges.find((e) => e.from === n && e.handle === handle)
  const ref = (node: string, sub?: string) => ({ page: 'quests' as const, id: q.id, sub: sub ? `${node}/${sub}` : node })
  let line = 0
  // #79: the node of every row in order (nodeOf keeps the last one of an id), for the duplicate-id check
  const rowNode: string[] = []
  const push = (r: Omit<RuleRow, 'notes' | 'sourceId' | 'file' | 'line'> & { notes?: string }, node: string) => {
    rows.push({ notes: '', ...r, sourceId: opts.sourceId ?? 'plan', file: `quest ${q.id}`, line: ++line })
    nodeOf[r.id] = node
    rowNode.push(node)
  }

  // Option ids: an option leading to a Link (mode option) uses the linked id itself.
  const optId = (n: DialogNode, o: OptionDef) => {
    const e = outOf(n.id, o.id)
    const t = e && byId.get(e.to)
    if (t?.type === 'link' && t.mode === 'option') return t.target
    return optionId(q, o.id)
  }
  for (const n of q.nodes) if (n.type === 'dialog') for (const o of n.options) optionNode[optId(n, o)] = n.id
  // option ids are the quest's (<quest>_<option>): the same id in two dialogs gives two rules the
  // same id and the same "$option" test, and the game can't tell them apart
  {
    const seen = new Map<string, string>()
    for (const n of q.nodes) {
      if (n.type !== 'dialog') continue
      for (const o of n.options) {
        const t = byId.get(outOf(n.id, o.id)?.to ?? '')
        if (t?.type === 'link' && t.mode === 'option') continue // answers an existing option on purpose
        const other = seen.get(o.id)
        if (other && other !== n.id) problems.push({ level: 'error', area: 'Quest', message: `Option id "${o.id}" is used in two dialogs ("${other}" and "${n.id}"). Option ids belong to the quest, so the game can't tell them apart: change one in its ⋯ settings.`, ref: ref(n.id, o.id) })
        else seen.set(o.id, n.id)
      }
    }
  }

  // ---- entries
  const start = q.nodes.find((n) => n.type === 'start')
  const startEdge = start ? outOf(start.id, 'next') : undefined
  // H4: an interjection's own scene, up to its first Wait: a branch that ends there (Stage → Arrive)
  // hands back to the option it cut into, so the quest goes on and vanilla's own dialog (salvage) too
  const interjectPart = new Set<string>()
  if (q.start.kind === 'interject' && start) {
    const todo = [start.id]
    while (todo.length) {
      const id = todo.pop()!
      const n = byId.get(id)
      if (!n || interjectPart.has(id) || n.type === 'wait') continue
      interjectPart.add(id)
      if (n.type === 'link' && n.mode === 'node') todo.push(n.target)
      for (const e of q.edges) if (e.from === id) todo.push(e.to)
    }
  }
  // the start rule's own tests after the designer's: the prerequisites, then (#71) the quest's state
  const prereqConds = [...prereqConditions(q), ...startStateConditions(q)]
  const entry: Record<string, Entry> = {}
  const singleOption = (nid: string): { node: DialogNode; opt: OptionDef } | null => {
    const inc = (incoming.get(nid) ?? []).filter((e) => byId.get(e.from)?.type !== 'note')
    if (inc.length !== 1) return null
    const src = byId.get(inc[0].from)
    if (src?.type !== 'dialog') return null
    const opt = src.options.find((o) => o.id === inc[0].handle)
    return opt ? { node: src, opt } : null
  }
  for (const n of q.nodes) {
    if (n.type === 'note' || n.type === 'start' || n.type === 'link') continue
    const inc = (incoming.get(n.id) ?? []).filter((e) => byId.get(e.from)?.type !== 'note')
    if (startEdge?.to === n.id && inc.length === 1) {
      const s = q.start
      if (s.kind === 'trigger') entry[n.id] = { trigger: s.trigger, conds: [...s.conditions, ...prereqConds] }
      // an interjection: its own start rule (below) checks the limits and jumps in
      else if (s.kind === 'interject') entry[n.id] = { trigger: nodeTrigger(q, n.id), conds: [] }
      // a bar scene: its own start rule (below) counts the once-limit and jumps in
      else if (s.kind === 'barScene') entry[n.id] = { trigger: nodeTrigger(q, n.id), conds: [] }
      else if (s.kind === 'manual') entry[n.id] = { trigger: nodeTrigger(q, n.id), conds: [] }
      else entry[n.id] = { trigger: 'DialogOptionSelected', conds: [`$option == ${startOptionId(q)}`] }
      continue
    }
    const so = singleOption(n.id)
    if (so) entry[n.id] = { trigger: 'DialogOptionSelected', conds: [`$option == ${optId(so.node, so.opt)}`] }
    else entry[n.id] = { trigger: nodeTrigger(q, n.id), conds: [] }
  }

  /** Script that continues to node `to` (for non-option transitions). */
  const jumpTo = (to: string | undefined): string[] => {
    if (!to) return []
    const t = byId.get(to)
    if (!t) return []
    if (t.type === 'link') return linkJump(t)
    // a Wait node is an event: its rule fires by itself when the player arrives (gated by the step),
    // when SagaLib's timer is up, or when the MagicLib bounty ended (SagaLib fires its trigger). Jumping
    // into a timer's rule ran what follows at once, and again when the timer fired.
    if (t.type === 'wait') return []
    const en = entry[to]
    if (!en) return []
    if (en.trigger === 'DialogOptionSelected') {
      // reached by an option elsewhere and also from here: shouldn't happen (entry would be a custom trigger)
      return [`FireBest ${nodeTrigger(q, to)}`]
    }
    return [`FireBest ${en.trigger}`]
  }
  /**
   * What runs after node `n`: the jump to its next node, or, when nothing comes next (or the next
   * node is an Arrive event), back to the menu. Otherwise the dialog would keep the options of the
   * last Dialog node and the player could pick them again (found in game, 2026-11-11).
   */
  const cont = (n: QNode, script: string[] = [], to = outOf(n.id, 'next')?.to): string[] => {
    const lines = jumpTo(to)
    // SalvageDefenderInteraction hands the dialog to vanilla's battle screen with an object's defenders
    // (Heliopolis, 2026-11-20): going back to the menu after it would cut the battle off
    if (lines.length || script.some((l) => /^(EndConversation|DismissDialog|SF_BackToMenu|BarCMD|SalvageDefenderInteraction)\b/.test(l.trim()))) return lines
    // H4: in an interjection, the step is set and an Arrive comes next: hand back to the option it cut into
    if (q.start.kind === 'interject' && q.start.option && to && byId.get(to)?.type === 'wait' && interjectPart.has(n.id)) return [...resetLines(n.id), `$option = ${q.start.option} 0`, 'FireBest DialogOptionSelected']
    // RC-R6: a bar scene's loose end goes back to the bar (vanilla's bar waits for returnFromEvent)
    if (q.start.kind === 'barScene') return backToBar(resetLines(n.id), [BACK_TO_BAR])
    const how = opts.sagalib ? 'goes back to the menu, or closes where there is none (a wreck)' : 'goes back to the menu (FireAll PopulateOptions)'
    // a Wait comes next: the conversation ends here on purpose, the quest goes on by itself later
    if (!(to && byId.get(to)?.type === 'wait')) problems.push({ level: 'info', area: 'Quest', message: `"${(n as { title?: string }).title || n.id}" is the end of a conversation branch: the dialog ${how}. Add a Dialog or a Link to show something else.`, ref: ref(n.id), key: `menuback:${q.id}:${n.id}` })
    // with SagaLib: at a wreck or other entity PopulateOptions adds nothing and the dialog was left open (found in game, 2026-11-11)
    if (opts.sagalib) { usesSagaLib = true; return [...resetLines(n.id), SAGA_BACK_TO_MENU] }
    return [...resetLines(n.id), BACK_TO_MENU]
  }
  // #97: a banner (or a text widened into a narrow picture's room) moves the dialog's text until SF_Layout default
  const layoutVisual = (id: string): boolean => { const vd = opts.visuals?.find((x) => x.id === id); return !!vd && (vd.format === 'banner' || (!!vd.widenText && freedWidth(vd) > 0)) }
  // #98: layouts of the nodes (presets, sizes, fonts, static), and the visuals and layouts that change the text's width
  const widthVisual = (id: string): boolean => { const vd = opts.visuals?.find((x) => x.id === id); return !!vd && ((vd.format === 'banner' && (vd.bannerText === 'wide' || vd.bannerText === 'right')) || (!!vd.widenText && freedWidth(vd) > 0)) }
  /*
   * #98: where a layout, a width change or a prompt can still be in force: the nodes the dialog can
   * reach after the node that set it (through any node but a Wait, after which a new dialog opens).
   * Only those put the game's layout back for a new picture, write their text after it, or set the
   * prompt back; conversations of the quest that never meet a layout are written as before.
   */
  const nextOf = (id: string): string[] => { const n = byId.get(id); return [...q.edges.filter((e) => e.from === id).map((e) => e.to), ...(n?.type === 'link' && n.mode === 'node' ? [n.target] : [])] }
  const reached = (seeds: QNode[]): Set<string> => {
    const seen = new Set<string>()
    const todo = seeds.flatMap((n) => nextOf(n.id))
    while (todo.length) {
      const id = todo.pop()!
      const n = byId.get(id)
      if (seen.has(id) || !n || n.type === 'wait') continue
      seen.add(id)
      todo.push(...nextOf(id))
    }
    return seen
  }
  const after = (seeds: QNode[]): Set<string> => { const seen = reached(seeds); for (const n of seeds) seen.add(n.id); return seen }
  const dialogs = q.nodes.filter((n): n is DialogNode => n.type === 'dialog')
  // #99: a card stage covers the text until the next SF_Layout default, so it counts as a layout
  const isStage = (n: DialogNode) => !!n.cards && placeOf(n.cards) === 'stage' && cardOptions(n).length > 0
  const setsLayoutOwn = (n: DialogNode) => (!!n.layout && (n.layout.preset !== 'keep' || layoutLines(n.layout).length > 0)) || (n.visual.kind === 'visual' && layoutVisual(n.visual.visual)) || isStage(n)
  /** #99: the Dialog nodes right before a node (through Action, Branch… nodes; not through a Wait, after which a new dialog opens). */
  const dialogsBefore = (id: string): DialogNode[] => {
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
  /** #99: the banner in force at a node: its own, or the one a Dialog node before it showed (a stage's cards sit under it). */
  const bannerAt = (n: DialogNode, guard = 0): string | null => {
    if (n.visual.kind === 'visual') return opts.visuals?.find((x) => x.id === (n.visual as { visual: string }).visual)?.format === 'banner' ? n.visual.visual : null
    if (n.visual.kind !== 'keep' && n.visual.kind !== 'none') return null
    if (guard > 12) return null
    for (const b of dialogsBefore(n.id)) { const id = bannerAt(b, guard + 1); if (id) return id }
    return null
  }
  const afterLayout = after(dialogs.filter(setsLayoutOwn))
  // the nodes a layout set by another node (or by themselves, coming round again) can reach
  const reachedLayout = reached(dialogs.filter(setsLayoutOwn))
  const afterWidth = after(dialogs.filter((n) => changesTextWidth(n.layout) || (n.visual.kind === 'visual' && widthVisual(n.visual.visual))))
  const afterPrompt = after(dialogs.filter((n) => !!n.prompt?.trim()))
  // #99 (in game, Test 99 run 2: leaving the card table left its banner over the station's menu): after
  // SagaLib's own visual or cards in the picture panel, the way out puts the place's picture back
  const panelVisual = (n: DialogNode) => (n.visual.kind === 'visual' && opts.visuals?.find((x) => x.id === (n.visual as { visual: string }).visual)?.format !== 'strip') || (!!n.cards && placeOf(n.cards) !== 'text' && cardOptions(n).length > 0)
  const afterPanel = after(dialogs.filter(panelVisual))
  const usesLayouts = afterLayout.size > 0
  if (usesLayouts) usesSagaLib = true
  /**
   * #98 (in game #96 (j): comm and bar nodes at other mods' markets): before the conversation hands
   * the dialog back (the place's menu, the bar, a fleet's screen, an existing option, other content),
   * the game's layout and prompt again, so the market's own dialog looks as its mod made it.
   */
  // (in game #98, 19: text laid out 990 wide stays that wide after SF_Layout default and is cut off
  // at the column's edge, so where the width may have changed the text goes first)
  const resetLines = (at: string): string[] => [...(afterWidth.has(at) ? ['SF_ClearText all'] : []), ...(afterLayout.has(at) ? [LAYOUT_DEFAULT] : []), ...(afterPanel.has(at) ? [VISUAL_RESTORE] : []), ...(afterPrompt.has(at) ? [`SetPromptText ${quoteArg(PROMPT_DEFAULT)}`] : [])]
  const linkJump = (l: Extract<QNode, { type: 'link' }>): string[] => backToBar(l.mode !== 'node' ? resetLines(l.id) : [], linkJumpOnly(l))
  /*
   * #98 (in game, 19): after a layout the text is cleared on the way back, so vanilla's Continue page
   * would show only our picture, out of place in the game's layout. Vanilla's own "back to the bar"
   * options use returnFromEvent false (the bar's picture and options at once); so do we then.
   */
  function backToBar(resets: string[], jump: string[]): string[] {
    return [...resets, ...(resets.length ? jump.map((l) => (l === BACK_TO_BAR ? BACK_TO_BAR_NOW : l)) : jump)]
  }
  const linkJumpOnly = (l: Extract<QNode, { type: 'link' }>): string[] => {
    // #67 U7: close the dialog (a comm link, a fleet that leaves), vanilla's own command
    // #67 U43: in a fleet's comm dialog, back to the fleet screen (vanilla's cutCommLinkNoText)
    if (l.mode === 'close') return l.toFleet ? ['ShowDefaultVisual', 'EndConversation NO_CONTINUE'] : ['EndConversation']
    // RC-R6: vanilla's way back from a bar scene (with "Continue" so the last text can be read);
    // in a bar scene, "back to the menu" is the bar's menu too
    if (l.mode === 'bar' || (l.mode === 'menu' && q.start.kind === 'barScene')) return [BACK_TO_BAR]
    if (l.mode === 'menu') {
      if (opts.sagalib) { usesSagaLib = true; return [SAGA_BACK_TO_MENU] }
      return [BACK_TO_MENU]
    }
    if (l.mode === 'trigger') return [`${l.fire ?? 'FireAll'} ${l.target}`]
    if (l.mode === 'option') return [`$option = ${l.target} 0`, 'FireBest DialogOptionSelected']
    return [`FireBest ${nodeTrigger(q, l.target)}`]
  }

  // ---- the start
  if (q.start.kind === 'contact' || q.start.kind === 'bar') {
    const s = q.start
    const isBar = s.kind === 'bar'
    if (!startEdge) problems.push({ level: 'error', area: 'Quest', message: 'The Start node leads nowhere.', ref: ref(start?.id ?? 'start') })
    const blurb = (isBar ? s.blurb : s.offerText) ?? ''
    push({ id: `${q.id}_blurb`, trigger: `${q.id}_blurb${isBar ? 'Bar' : ''}`, conditions: '', script: '', text: blurb, options: '' }, start?.id ?? 'start')
    push({ id: `${q.id}_option`, trigger: `${q.id}_option${isBar ? 'Bar' : ''}`, conditions: '', script: '', text: '', options: `${startOptionId(q)}:${s.optionText ?? q.title}` }, start?.id ?? 'start')
  } else if (q.start.kind === 'barScene') {
    // RC-R6: vanilla fires AddBarEvents when the bar opens; AddBarEvent adds the option and the blurb
    const s = q.start
    const bs = barScene(q, s)
    push({ id: `${q.id}_start`, trigger: 'AddBarEvents', conditions: [...bs.conds, ...prereqConds].join('\n'), script: `AddBarEvent ${startOptionId(q)} ${quote(s.optionText || q.title)} ${quote(s.blurb)}`, text: '', options: '' }, start?.id ?? 'start')
  } else if (q.start.kind === 'option') {
    const s = q.start
    push({
      id: `${q.id}_start`, trigger: s.trigger || 'PopulateOptions', conditions: [...s.conditions, ...prereqConds].join('\n'), script: '', text: '',
      options: `${s.order ?? 50}:${startOptionId(q)}:${s.optionText}`
    }, start?.id ?? 'start')
  }

  // ---- when the first node is also re-entered from elsewhere it has its own trigger (or it is a
  // Link into existing dialog): the start jumps to it
  const firstIsLink = !!startEdge && byId.get(startEdge.to)?.type === 'link'
  if (startEdge && (firstIsLink || entry[startEdge.to]?.trigger === nodeTrigger(q, startEdge.to))) {
    const s = q.start
    const first = startEdge.to
    if (s.kind === 'trigger') {
      push({ id: `${q.id}_start_go`, trigger: s.trigger, conditions: [...s.conditions, ...prereqConds].join('\n'), script: jumpTo(first).join('\n'), text: '', options: '' }, start!.id)
    } else if (s.kind === 'interject') {
      // RC-F2: cuts in when the option is picked, beating its own rule (more conditions), within its limits
      const ij = interjection(q, s)
      push({ id: `${q.id}_start_go`, trigger: 'DialogOptionSelected', conditions: [...ij.conds, ...prereqConds].join('\n'), script: [...ij.script, ...jumpTo(first)].join('\n'), text: '', options: '' }, start!.id)
    } else if (s.kind === 'barScene') {
      push({ id: `${q.id}_start_go`, trigger: 'DialogOptionSelected', conditions: `$option == ${startOptionId(q)}`, script: [...barScene(q, s).script, ...jumpTo(first)].join('\n'), text: '', options: '' }, start!.id)
    } else if (s.kind !== 'manual') {
      const mission = s.kind === 'contact' || s.kind === 'bar' ? [`$missionId = ${q.id}`] : []
      push({ id: `${q.id}_start_go`, trigger: 'DialogOptionSelected', conditions: `$option == ${startOptionId(q)}`, script: [...mission, ...jumpTo(first)].join('\n'), text: '', options: '' }, start!.id)
    }
  }

  // ---- nodes
  // #67 (found building The Other Captain, 2026-11-24): a show-once option that leads straight into an
  // Action, Stage, End or Branch node sets its asked flag there too (it only did for Dialog and Wait targets)
  const enterPick = (nid: string, en: Entry): string[] => { const so = singleOption(nid); return so && en?.trigger === 'DialogOptionSelected' ? pickScript(so.node, so.opt) : [] }
  for (const n of q.nodes) {
    const en = entry[n.id]
    switch (n.type) {
      case 'dialog': compileDialog(n, en); break
      case 'branch': compileBranch(n, en); break
      case 'action': {
        const script: string[] = [...enterPick(n.id, en)]
        for (const op of n.ops) script.push(...actionLines(op, n.id))
        script.push(...cont(n))
        push({ id: nodeRuleId(q, n.id), trigger: en.trigger, conditions: en.conds.join('\n'), script: script.join('\n'), text: '', options: '' }, n.id)
        break
      }
      case 'stage': {
        const st = q.stages.find((s) => s.id === n.stage)
        if (!st) problems.push({ level: 'error', area: 'Quest', message: `Stage node: no stage "${n.stage}" in the outline.`, ref: ref(n.id) })
        usesSagaLib = true
        const script = [...enterPick(n.id, en), `SF_Step ${q.id} ${n.stage}`, ...cont(n)]
        push({ id: nodeRuleId(q, n.id), trigger: en.trigger, conditions: en.conds.join('\n'), script: script.join('\n'), text: '', options: '' }, n.id)
        break
      }
      case 'end': {
        usesSagaLib = true
        const script = [...enterPick(n.id, en), `SF_End ${q.id} ${n.outcome === 'abandon' ? 'fail' : n.outcome}`]
        if (n.reward) script.unshift(`SF_Reward ${q.id} ${n.reward}`)
        // #65: a MagicLib achievement unlocked at this ending (after SF_End: MagicLib's notice follows the reward lines)
        if (n.achievement) script.push(`SF_Achievement ${n.achievement}`)
        // #77 (SagaLib 1.4): VoK techs the player gets as researched at this ending (SagaLib's VoK bridge)
        for (const t of n.research ?? []) if (t) script.push(`SF_GrantResearch ${t}`)
        script.push(...cont(n))
        push({ id: nodeRuleId(q, n.id), trigger: en.trigger, conditions: en.conds.join('\n'), script: script.join('\n'), text: '', options: '' }, n.id)
        break
      }
      case 'fight': {
        // #67 U3 (SagaLib 1.4): SF_Fight builds the node's fleet (quest JSON "fights") and opens vanilla's
        // battle dialog; afterwards SagaLib fires "<quest>_<node>_won" in the same dialog, or "_left"
        // (no rule for it: the dialog closes, as after vanilla's salvage defenders)
        usesSagaLib = true
        // #98: vanilla's battle dialog takes the dialog over: the game's layout first
        push({ id: nodeRuleId(q, n.id), trigger: en.trigger, conditions: en.conds.join('\n'), script: [...resetLines(n.id), `SF_Fight ${q.id} ${n.id}`].join('\n'), text: '', options: '' }, n.id)
        const trig = nodeTrigger(q, n.id)
        push({ id: `${nodeRuleId(q, n.id)}_won`, trigger: `${trig}_won`, conditions: '', script: cont(n, [], outOf(n.id, 'won')?.to).join('\n'), text: '', options: '' }, n.id)
        const left = outOf(n.id, 'left')
        if (left) push({ id: `${nodeRuleId(q, n.id)}_left`, trigger: `${trig}_left`, conditions: '', script: cont(n, [], left.to).join('\n'), text: '', options: '' }, n.id)
        break
      }
      case 'menu': {
        // #100 (SagaLib 1.5): SF_Menu opens the menu over the dialog with this node's own trigger, which
        // SagaLib fires on closing ($sagaforge_menu_taken in local memory for that step). "Took an offer"
        // is the rule with the condition (FireBest prefers it); "Closed" has none. Neither connected:
        // no rule answers and the dialog keeps the options it had (SagaLib's documented behaviour).
        usesSagaLib = true
        const trig = menuClosedTrigger(q.id, n.id)
        push({ id: nodeRuleId(q, n.id), trigger: en.trigger, conditions: en.conds.join('\n'), script: [...enterPick(n.id, en), menuLine(n.menu, trig)].join('\n'), text: '', options: '' }, n.id)
        const taken = outOf(n.id, 'taken'), closed = outOf(n.id, 'closed')
        if (taken) push({ id: `${nodeRuleId(q, n.id)}_taken`, trigger: trig, conditions: `${MENU_TAKEN} > 0`, script: cont(n, [], taken.to).join('\n'), text: '', options: '' }, n.id)
        if (closed) push({ id: `${nodeRuleId(q, n.id)}_closed`, trigger: trig, conditions: '', script: cont(n, [], closed.to).join('\n'), text: '', options: '' }, n.id)
        if (!n.menu) problems.push({ level: 'error', area: 'Quest', message: `Open menu "${n.title || n.id}": pick one of the mod's menus (Menus page).`, ref: ref(n.id) })
        else if (opts.menus && !opts.menus.some((x) => x.id === n.menu)) problems.push({ level: 'error', area: 'Quest', message: `Open menu "${n.title || n.id}": no menu "${n.menu}" (Menus page).`, ref: ref(n.id) })
        else if (opts.menus?.find((x) => x.id === n.menu)?.type === 'document' && !opts.menus.find((x) => x.id === n.menu)!.pages.some((pg) => !giftEmpty(pg.gift)) && taken) problems.push({ level: 'warning', area: 'Quest', message: `Open menu "${n.title || n.id}": "${n.menu}" is a document whose pages give nothing: "Took an offer" never happens. Use "Closed", or give a page a gift.`, ref: ref(n.id), key: `menudoc:${q.id}:${n.id}` })
        break
      }
      case 'raid': {
        // RC-F4: vanilla's story-raid pattern (rules.csv bffi/lke/gaATG raids): the objective's trigger
        // fires during the raid, the continue trigger after vanilla's result screens, the go-back
        // trigger when the player leaves the raid menu. No SagaLib.
        const rid = nodeRuleId(q, n.id)
        const trig = nodeTrigger(q, n.id)
        const back = outOf(n.id, 'back')
        const backLines = back ? jumpTo(back.to) : []
        const tip = n.tooltip?.trim() ? ` ${quote(n.tooltip.trim())}` : ''
        const script = [
          // #98: vanilla's raid menu follows in this dialog: the game's layout and prompt first
          ...resetLines(n.id),
          `$raidDifficulty = ${Math.max(0, n.difficulty)} 0`,
          `$raidGoBackTrigger = ${backLines.length ? `${trig}_back` : 'PopulateOptions'} 0`,
          `$raidRestrictToTrigger = ${trig}_raid 0`,
          `$raidContinueTrigger = ${trig}_done 0`,
          `AddRaidObjective ${n.icon?.trim() || 'genericIcon'} ${quote(n.objective || 'Raid')} ${n.danger} ${Math.max(0, Math.round(n.xp))} ${trig}_raid true${tip}`
        ]
        push({ id: rid, trigger: en.trigger, conditions: en.conds.join('\n'), script: script.join('\n'), text: n.text, options: 'mktRaidNonMarket:Continue' }, n.id)
        push({ id: `${rid}_raid`, trigger: `${trig}_raid`, conditions: '', script: '', text: n.raidText ?? '', options: '' }, n.id)
        push({ id: `${rid}_done`, trigger: `${trig}_done`, conditions: '', script: cont(n, [], outOf(n.id, 'done')?.to).join('\n'), text: '', options: '' }, n.id)
        if (backLines.length) push({ id: `${rid}_back`, trigger: `${trig}_back`, conditions: '', script: backLines.join('\n'), text: '', options: '' }, n.id)
        if (!n.objective?.trim()) problems.push({ level: 'error', area: 'Quest', message: `Raid "${n.title || n.id}": the objective needs a name (it is shown in the raid menu).`, ref: ref(n.id) })
        break
      }
      case 'plugin': {
        // #79 (SagaLib 1.4): SF_RunPlugin stores what the plugin returns in $global.<quest>_<node>_result,
        // then (with declared results) the node's "_result" trigger: one rule per connected result, and
        // a fallback without conditions (FireBest prefers a matching result rule) for no result, another
        // result or a failure. A result not connected takes the fallback too (checks/plugins.ts).
        usesSagaLib = true
        const line = pluginLine(n.className, n.args, { quest: q.id, node: n.id })
        const results = [...new Set(n.results.filter((r) => r && r !== 'next' && outOf(n.id, r)))]
        if (!results.length) {
          push({ id: nodeRuleId(q, n.id), trigger: en.trigger, conditions: en.conds.join('\n'), script: [line, ...cont(n)].join('\n'), text: '', options: '' }, n.id)
          break
        }
        const trig = pluginResultTrigger(q.id, n.id)
        push({ id: nodeRuleId(q, n.id), trigger: en.trigger, conditions: en.conds.join('\n'), script: [line, `FireBest ${trig}`].join('\n'), text: '', options: '' }, n.id)
        for (const r of results) push({ id: `${nodeRuleId(q, n.id)}_${r}`, trigger: trig, conditions: `${pluginResultKey(q.id, n.id)} == ${r}`, script: cont(n, [], outOf(n.id, r)?.to).join('\n'), text: '', options: '' }, n.id)
        push({ id: `${nodeRuleId(q, n.id)}_next`, trigger: trig, conditions: '', script: cont(n).join('\n'), text: '', options: '' }, n.id)
        break
      }
      case 'encounter': {
        usesSagaLib = true
        const script = [`SF_Spawn ${n.encounter}`, ...cont(n)]
        push({ id: nodeRuleId(q, n.id), trigger: en.trigger, conditions: en.conds.join('\n'), script: script.join('\n'), text: '', options: '' }, n.id)
        // outcomes: SagaLib fires "<quest>_<node>_defeated" / "_avoided" when the fleet is beaten or leaves
        for (const out of ['defeated', 'avoided'] as const) {
          const e = outOf(n.id, out)
          if (!e) continue
          const script = jumpTo(e.to)
          if (!script.length) continue // nothing to run or show (e.g. it continues at an Arrive node)
          push({ id: `${nodeRuleId(q, n.id)}_${out}`, trigger: `${nodeTrigger(q, n.id)}_${out}`, conditions: '', script: script.join('\n'), text: '', options: '' }, n.id)
        }
        break
      }
      case 'wait': {
        usesSagaLib = true
        const next = outOf(n.id, 'next')?.to
        if (n.mode === 'arrive') {
          const stepCond = currentStepCondition(q, n.id)
          // Phase 7c: at a random target, SagaLib checks the place against the pick (SagaLib 1.2)
          const tv = targetVarOf(n.entity)
          if (tv) usesSagaLib = true
          const tp = targetPartOf(n.entity)
          // #61 (in game, 2026-11-18): also only while the quest runs; a quest that failed at this step
          // (an owner change, its time limit) kept offering the arrival, whose End would complete it
          const live = stepCond && q.kind === 'quest' ? [`$global.${q.id}_state == active`] : []
          const at = [tv ? `SF_IsTarget ${q.id} ${tv}${tp ? ` ${tp}` : ''}` :`$id == ${n.entity ?? ''}`, ...(stepCond ? [stepCond] : []), ...live, `!$global.${q.id}_${n.id}_done`]
          const done = `$global.${q.id}_${n.id}_done = true`
          if (arriveTakesOver(q, n) || (n.entity && opts.lockedEntities?.has(n.entity))) {
            // opt-in: the scene replaces the arrival (an interaction rule at the place, while the quest is at this point)
            push({ id: nodeRuleId(q, n.id), trigger: 'OpenInteractionDialog', conditions: at.join('\n'), script: [done, ...jumpTo(next)].join('\n'), text: n.arriveText ?? '', options: '' }, n.id)
          } else {
            // RC-F2 default: an option in the place's own menu; vanilla's menu (trade, salvage, …) stays
            const oid = `${q.id}_${n.id}_go`
            push({ id: `${nodeRuleId(q, n.id)}_offer`, trigger: 'PopulateOptions', conditions: at.join('\n'), script: '', text: '', options: `${ARRIVE_OPTION_ORDER}:${oid}:${n.optionText || 'Look around'}` }, n.id)
            push({ id: nodeRuleId(q, n.id), trigger: 'DialogOptionSelected', conditions: `$option == ${oid}`, script: [done, ...jumpTo(next)].join('\n'), text: n.arriveText ?? '', options: '' }, n.id)
          }
        } else if (n.mode === 'bounty') {
          // SagaLib 1.3: SagaLib fires "<quest>_<node>_<outcome>" when the MagicLib bounty ended that way
          // (quest JSON bountyWaits, from MagicLib's memory keys), in its own dialog like an encounter outcome
          for (const out of BOUNTY_WAIT_OUTCOMES) {
            const e = outOf(n.id, out)
            if (!e) continue
            const script = jumpTo(e.to)
            if (!script.length) continue
            push({ id: `${nodeRuleId(q, n.id)}_${out}`, trigger: `${nodeTrigger(q, n.id)}_${out}`, conditions: '', script: script.join('\n'), text: '', options: '' }, n.id)
          }
        } else {
          // time: SagaLib fires "<quest>_<node>" after the delay (quest JSON timer)
          push({ id: nodeRuleId(q, n.id), trigger: nodeTrigger(q, n.id), conditions: '', script: jumpTo(next).join('\n'), text: '', options: '' }, n.id)
        }
        break
      }
    }
  }

  // ---- jumps for options into nodes entered by their own trigger
  for (const n of q.nodes) {
    if (n.type !== 'dialog') continue
    for (const o of n.options) {
      const e = outOf(n.id, o.id)
      const oid = optId(n, o)
      const t = e && byId.get(e.to)
      if (!e || !t) continue
      if (t.type === 'link') {
        if (t.mode === 'option') continue // the option id is the linked one; the existing rule answers it
        push({ id: `${q.id}_${o.id}_go`, trigger: 'DialogOptionSelected', conditions: `$option == ${oid}`, script: [...pickScript(n, o), ...linkJump(t)].join('\n'), text: '', options: '' }, n.id)
        continue
      }
      const en = entry[t.id]
      // the target answers it itself (not a Wait node: its rules are the arrival, the timer or the
      // bounty's outcomes, never the option; found in game, task #69: "no rule found for option")
      const isWait = t.type === 'wait'
      if (!isWait && en && en.trigger === 'DialogOptionSelected' && en.conds[0] === `$option == ${oid}`) continue
      // an option into a Wait node ends the conversation here (the Wait goes on by itself later)
      const pick = pickScript(n, o)
      push({ id: `${q.id}_${o.id}_go`, trigger: 'DialogOptionSelected', conditions: `$option == ${oid}`, script: [...pick, ...cont(n, pick, t.id)].join('\n'), text: '', options: '' }, n.id)
    }
  }

  function pickScript(n: DialogNode, o: OptionDef): string[] {
    if (!o.showOnce) return []
    const key = o.showOnce === 'ever' ? `$global.${q.id}_${o.id}_asked` : `$${q.id}_${n.id}_${o.id}_asked`
    generatedFlags.push({ key, node: n.id, option: o.id, scope: o.showOnce })
    return [o.showOnce === 'ever' ? `${key} = true` : `${key} = true 0`]
  }

  function compileDialog(n: DialogNode, en: Entry) {
    // script lines added by picking the option that enters this node (show-once flags)
    const so = singleOption(n.id)
    const enterScript = so && en.trigger === 'DialogOptionSelected' ? pickScript(so.node, so.opt) : []
    // the offer of a contact or bar quest: vanilla's hub needs $missionId to accept it (docs/FORMATS.md, Hub missions)
    if (startEdge?.to === n.id && (q.start.kind === 'contact' || q.start.kind === 'bar')) enterScript.unshift(`$missionId = ${q.id}`)
    const conds = [...en.conds, ...n.conditions]
    const name = n.title ?? n.id
    const v = n.visual
    const lay = n.layout
    const ownLines = layoutLines(lay)
    /*
     * #97/#98: the game's layout first when the node shows a new picture that sets no layout itself
     * (in a quest with layouts), or sets a layout of its own (presets and custom sizes are whole
     * layouts; the font too starts from the game's). A banner too: SagaLib's banner layout sets only
     * the text's height and y offset and keeps the width and x the node before left (in game #98, 3:
     * "text on the right" after "text across" stayed across), as the #96 demo's SF_Layout default
     * before every banner avoided.
     */
    const newPicture = v.kind !== 'keep' && v.kind !== 'none'
    const ownWhole = !!lay && lay.preset !== 'keep'
    let reset = (reachedLayout.has(n.id) && newPicture) || ownWhole ? [LAYOUT_DEFAULT] : []
    /*
     * #99: after a card stage the text is covered until SF_Layout default; that also takes the banner's
     * room for the text away, so a node that keeps the picture shows the banner again (kept on screen,
     * its layout set again), as the #96 card game's Fold did.
     */
    if (!newPicture && !reset.length && dialogsBefore(n.id).some(isStage)) {
      const st = dialogsBefore(n.id).find(isStage)!
      const b = bannerAt(st)
      reset = [LAYOUT_DEFAULT, ...(b ? [`SF_Visual ${b}`] : [])]
    }
    // #67 U4 (task #81): a picture by the player's gender: FireBest picks the female one when its
    // condition holds (one more condition than the default rule), plain rules.csv, no SagaLib
    let visual = visualLines(v, n.restartVisual)
    if (v.kind === 'illustration' && v.female?.key) {
      const vt = `${nodeTrigger(q, n.id)}_visual`
      push({ id: `${nodeRuleId(q, n.id)}_visual`, trigger: vt, conditions: '', script: visualLines(v).join('\n'), text: '', options: '' }, n.id)
      push({ id: `${nodeRuleId(q, n.id)}_visual_f`, trigger: vt, conditions: '$player.gender == FEMALE', script: visualLines({ kind: 'illustration', ...v.female }).join('\n'), text: '', options: '' }, n.id)
      visual = [`FireBest ${vt}`]
    }
    // (in game, Test 101: the conversation's own bar picture came back on the station's menu, at the
    // wrong size) SagaLib saved the picture at its first panel, by then the conversation's own; so a
    // quest that shows SagaLib panels saves the place's picture before it first changes it (SF_Visual
    // save does nothing once saved), and its way out (SF_Visual restore) puts the place's back
    if (afterPanel.size && VANILLA_PICTURES.has(v.kind)) visual = [VISUAL_SAVE, ...visual]
    const stage = [...reset, ...visual, ...ownLines]
    if (stage.some((l) => l.startsWith('SF_'))) usesSagaLib = true
    /*
     * #98 (in game #96, run 9): a paragraph keeps the width it was added at, and the game adds a
     * rule's text before its script. So a node that changes the text's width (or its font, which
     * applies to the text that follows) writes its text as AddText after the layout. In a quest
     * where no layout changes the width, a banner or a tall layout keeps the text in its column.
     */
    const setsLayout = stage.some((l) => l.startsWith('SF_Layout')) || (v.kind === 'visual' && layoutVisual(v.visual))
    const textAfter = !!lay?.font || (afterWidth.has(n.id) && setsLayout)
    if ((ownLines.length || ownWhole || n.clearText) && !opts.sagalib) problems.push({ level: 'error', area: 'Quest', message: `"${name}" sets a layout, font or clears the text: that needs SagaLib (SF_Layout, SF_ClearText).`, ref: ref(n.id), key: `layoutlib:${q.id}:${n.id}` })
    /** The text, the displays and their highlights: in the text column (split around displays), or (textAfter) all as AddText lines. */
    const textBlock = (body: string, hls: string[], disps: Display[]): { text: string; lines: string[] } => {
      const vs = textVariants(body)
      if (textAfter && vs.length > 1) problems.push({ level: 'warning', area: 'Quest', message: `"${name}" has random variants (OR) and its text is written after its layout (AddText), which can't pick one: only the first variant is shown. Use a phrase (+ variation) for wording that changes.`, ref: ref(n.id), key: `layoutor:${q.id}:${n.id}` })
      const paras = paragraphs(textAfter ? vs[0] ?? '' : body)
      const sorted = [...disps].sort((a, b) => (a.at ?? 1e9) - (b.at ?? 1e9))
      // the paragraphs in the text column (k of them); the rest as AddText around the displays
      const firstSplit = sorted.find((d) => d.at !== undefined && d.at < paras.length - 1)
      const k = textAfter ? 0 : !firstSplit ? paras.length : Math.max(0, (firstSplit.at ?? -1) + 1)
      // vanilla's SetTextHighlights marks the last paragraph only: the text column is one, each AddText
      // another. A highlight found in no paragraph (a token's value) goes with every one, as before.
      const loose = hls.filter((h) => !paras.some((p) => p.includes(h)))
      const marks = (texts: string[]) => { const hl = hls.filter((h) => loose.includes(h) || texts.some((t) => t.includes(h))); return hl.length ? [`SetTextHighlights ${hl.map(quoteArg).join(' ')}`] : [] }
      const lines: string[] = []
      if (k > 0) lines.push(...marks(paras.slice(0, k)))
      let pi = k
      const addText = (p: string) => { lines.push(`AddText ${quoteArg(p)}`, ...marks([p])) }
      for (const d of sorted) {
        const until = d.at === undefined ? paras.length : d.at + 1
        while (pi < until && pi < paras.length) addText(paras[pi++])
        lines.push(...displayLines(d, opts.itemKind, opts.imageRef))
      }
      while (pi < paras.length) addText(paras[pi++])
      return { text: paras.slice(0, k).join('\n\n'), lines }
    }
    /** #98: clear the earlier text first: keeping the rule's own text (in the text column), or all of it when the text comes after. */
    const clearLine = (text: string) => (n.clearText ? [text.trim() ? 'SF_ClearText' : 'SF_ClearText all'] : [])
    const main = textBlock(n.text, n.highlights, n.displays)
    const script: string[] = [...clearLine(main.text), ...enterScript, ...stage]
    /*
     * #67 U6: first-time and repeat text. The first visit sets a "seen" flag; a second rule with the
     * flag as one more condition (FireBest picks the rule with more conditions) shows the repeat text
     * with the same displays and options. 'visit' expires when the game unpauses (`= true 0`, the
     * dialog's own memory: vanilla's pattern for once-per-visit lines); 'ever' is a $global flag.
     */
    const rep = n.repeat?.text.trim() ? n.repeat : undefined
    const seenKey = rep ? (rep.scope === 'ever' ? `$global.${q.id}_${n.id}_seen` : `$${q.id}_${n.id}_seen`) : ''
    const again = rep && textAfter ? textBlock(rep.text, rep.highlights ?? [], n.displays) : null
    const repText = rep && !textAfter ? rep.text.trim() : ''
    const repScript: string[] = [...clearLine(repText), ...enterScript, ...stage]
    if (rep) {
      generatedFlags.push({ key: seenKey, node: n.id, option: '', scope: rep.scope === 'ever' ? 'ever' : 'conversation' })
      script.push(rep.scope === 'ever' ? `${seenKey} = true` : `${seenKey} = true 0`)
      // the repeat text in its column takes every display after it (it has no paragraph places)
      if (again) repScript.push(...again.lines)
      else {
        if (rep.highlights?.length) repScript.push(`SetTextHighlights ${rep.highlights.map(quoteArg).join(' ')}`)
        for (const d of n.displays) repScript.push(...displayLines(d, opts.itemKind, opts.imageRef))
      }
    }
    // lines both rules run (the options and what follows them)
    const both = (...lines: string[]) => { script.push(...lines); repScript.push(...lines) }
    script.push(...main.lines)
    // #98: the line above the options (vanilla SetPromptText; it stays until set again, so in a quest
    // with prompts every node with options sets its own or the game's)
    const promptLines = n.options.length && (n.prompt?.trim() || afterPrompt.has(n.id)) ? [`SetPromptText ${quoteArg(n.prompt?.trim() || PROMPT_DEFAULT)}`] : []
    both(...promptLines)
    // options
    const paged = !!n.pages && n.options.length > 0
    const drawerOpts = paged ? [] : n.options.filter((o) => o.drawer)
    const drawer = drawerOpts.length > 0
    const conditional = n.options.some((o) => o.showIf?.length || o.showOnce)
    let optionsCol = ''
    const optLines: string[] = []
    n.options.forEach((o) => {
      const oid = optId(n, o)
      if (!outOf(n.id, o.id)) problems.push({ level: 'error', area: 'Quest', message: `Option "${o.text}" leads nowhere.`, ref: ref(n.id, o.id), key: `deadopt:${q.id}:${n.id}:${o.id}` })
      if (o.tooltip) optLines.push(`SetTooltip ${oid} ${quote(o.tooltip)}`)
      if (o.story) optLines.push(`SetStoryOption ${oid} ${o.story.cost} general ui_char_spent_story_point ${quote(o.text)}`)
      if (o.shortcut) optLines.push(`SetShortcut ${oid} "${o.shortcut === 'ESC' ? 'ESCAPE' : o.shortcut}"`)
      if (o.disabledIf && !o.disabledIf.length) optLines.push(`SetEnabled ${oid} false`)
      // #98: vanilla's option colour (story options keep the story colour); SagaLib's picture in the tooltip
      if (o.color?.trim() && !o.story) optLines.push(`SetOptionColor ${oid} ${o.color.trim()}`)
      if (o.picture?.image?.trim()) {
        usesSagaLib = true
        const w = o.picture.width, h = o.picture.height
        optLines.push(`SF_OptionPicture ${oid} ${(opts.imageRef ?? ((r: string) => r))(o.picture.image.trim())}${w ? ` ${Math.round(w)}${h ? ` ${Math.round(h)}` : ''}` : ''}`)
      }
    })
    const ordered = n.options.map((o, i) => ({ o, i, oid: optId(n, o) }))
    // #98: sliders (vanilla AddSelector) after the options. The game runs a command that adds options
    // in the options pass only (RuleAPI.runScript skips it), and a FireAll clears the options before
    // its own: with option rules the sliders get a rule in the same FireAll
    const sels = (n.selectors ?? []).filter((s) => s.key.trim())
    /*
     * #98 (user): a slider above a chosen option. The game sorts the options and AddSelector by their
     * order (an int; AddSelector.getOptionOrder), so with a slider placed among the options that node's
     * option orders go 10, 20, 30… and the slider takes the order just before its option.
     */
    const firstSet = paged ? [] : n.options.filter((o) => !drawer || !o.drawer)
    const scale = sels.some((s) => s.before && firstSet.some((o) => o.id === s.before)) ? 10 : 1
    const ordAt = (k: number) => (k + 1) * scale
    const selLines = () => sels.map((s, i) => {
      const j = s.before ? firstSet.findIndex((o) => o.id === s.before) : -1
      const order = j >= 0 ? ordAt(j) - 5 + i : ordAt(firstSet.length + (drawer ? 1 : 0)) + i
      return `AddSelector ${order} ${s.key.trim()} ${quoteArg(s.text)} ${s.color?.trim() || 'buttonText'} ${Math.round(s.min)} ${Math.round(s.max)}`
    })
    // #97 (SagaLib 1.5): the options in pages (SF_Pages lists them all; vanilla rebuilds them each page)
    if (paged && conditional) {
      problems.push({ level: 'error', area: 'Quest', message: `"${name}" shows its options in pages, but some have show conditions or show once: pages list every option. Turn pages off, or move those options to a node of their own.`, ref: ref(n.id), key: `pagescond:${q.id}:${n.id}` })
    }
    if (paged && n.options.some((o) => o.drawer)) problems.push({ level: 'warning', area: 'Quest', message: `"${name}" shows its options in pages: its drawer ("More...") is left out, every option is paged.`, ref: ref(n.id), key: `pagesdrawer:${q.id}:${n.id}` })
    if (paged && sels.length) problems.push({ level: 'error', area: 'Quest', message: `"${name}" shows its options in pages and has a slider: each page rebuilds the options, so the slider would be lost. Move the slider to a node of its own.`, ref: ref(n.id), key: `pagessel:${q.id}:${n.id}` })
    if (paged && !conditional) {
      const lost = n.options.filter((o) => o.tooltip || o.story || o.disabledIf || (o.shortcut && o.shortcut !== 'ESC') || o.color || o.picture)
      if (lost.length) problems.push({ level: 'warning', area: 'Quest', message: `"${name}" shows its options in pages: ${lost.map((o) => `"${o.text}"`).join(', ')} lose${lost.length === 1 ? 's' : ''} tooltips, pictures, colours, story costs, shortcuts or disabling there (each page is rebuilt; only Escape is kept).`, ref: ref(n.id), key: `pageslost:${q.id}:${n.id}` })
      const always = new Set(n.pages!.always ?? [])
      const per = Math.max(1, Math.round(n.pages!.perPage ?? 5))
      const esc = ordered.find(({ o }) => o.shortcut === 'ESC')
      const listed = (xs: typeof ordered) => xs.flatMap(({ o, oid }) => [quote(o.text), oid])
      const rest = ordered.filter(({ o }) => !always.has(o.id)), every = ordered.filter(({ o }) => always.has(o.id))
      both(['SF_Pages', String(per), ...listed(rest), ...(every.length ? ['always', ...listed(every)] : []), ...(esc ? ['escape', esc.oid] : [])].join(' '))
      // in game (user, 2026-12-01): 4 ticked "on every page" left 5 to page, 5 a page: no pages at all
      const plan = pagePlan(n)
      const room = optionRoom(lay)
      if (!plan.turns && plan.paged > 0) problems.push({ level: 'warning', area: 'Quest', message: `"${name}" shows its options in pages, but only ${plan.paged} go into pages (${per} a page) after ${plan.always} pinned: they fit on one page, so the game shows no Previous / Next, just all the options. Unpin some, or show fewer a page.`, ref: ref(n.id), key: `pagesnone:${q.id}:${n.id}` })
      if (plan.shown > 9) problems.push({ level: 'error', area: 'Quest', message: `"${name}": a page shows ${plan.shown} options (${plan.perShown} paged, ${plan.always} pinned${plan.turns ? ', Previous / Next' : ''}): the game numbers only 9, the 10th shows "null.". Show fewer a page or unpin some.`, ref: ref(n.id), key: `pagecount:${q.id}:${n.id}` })
      else if (plan.shown > room.max) problems.push({ level: 'warning', area: 'Quest', message: `"${name}": a page shows ${plan.shown} options (${plan.perShown} paged, ${plan.always} pinned${plan.turns ? ', Previous / Next' : ''}): about ${room.max} fit ${room.why}; past that the list scrolls under the game's fade. Show fewer a page or unpin some.`, ref: ref(n.id), key: `pagecount:${q.id}:${n.id}` })
      if (n.options.some((o) => /^(always|escape)$/i.test(o.text.trim()))) problems.push({ level: 'error', area: 'Quest', message: `"${name}": an option in pages can't be called "always" or "escape" (SF_Pages reads those words).`, ref: ref(n.id) })
      usesSagaLib = true
    } else if (!conditional && !drawer) {
      optionsCol = ordered.map(({ o, i, oid }) => `${ordAt(i)}:${oid}:${o.text}`).join('\n')
      both(...optLines, ...selLines())
    } else if (n.options.length) {
      /*
       * Options added by their own rules (FireAll adds every matching rule's options at once): for
       * show conditions, and #98 for a drawer: the first set with a "More..." option, the drawer's
       * set with a "Back" (Esc) that shows the first set again. Plain rules, as vanilla's submenus.
       */
      const trig = nodeTrigger(q, n.id)
      const optRule = (t: string, { o, i, oid }: (typeof ordered)[number], order: number) => {
        const c: string[] = [...(o.showIf ?? [])]
        if (o.showOnce) c.push(o.showOnce === 'ever' ? `!$global.${q.id}_${o.id}_asked` : `!$${q.id}_${n.id}_${o.id}_asked`)
        const own = optLines.filter((l) => l.split(' ')[1] === oid)
        push({ id: `${q.id}_${n.id}_o${i + 1}`, trigger: t, conditions: c.join('\n'), script: own.join('\n'), text: '', options: `${order}:${oid}:${o.text}` }, n.id)
      }
      const first = ordered.filter(({ o }) => !drawer || !o.drawer)
      // the option numbers as before (each option's place in the node) unless a drawer renumbers its sets
      first.forEach((x, k) => optRule(`${trig}_options`, x, ordAt(drawer ? k : x.i)))
      const stateLine = n.options.some((o) => o.disabledIf?.length) ? [`FireAll ${trig}_state`] : []
      if (drawer) {
        const more = `${q.id}_${n.id}_more`, back = `${q.id}_${n.id}_less`
        const moreText = n.drawer?.more?.trim() || 'More...', backText = n.drawer?.back?.trim() || 'Back'
        push({ id: `${q.id}_${n.id}_omore`, trigger: `${trig}_options`, conditions: '', script: `SetOptionColor ${more} gray`, text: '', options: `${ordAt(first.length)}:${more}:${moreText}` }, n.id)
        const inDrawer = ordered.filter(({ o }) => o.drawer)
        inDrawer.forEach((x, k) => optRule(`${trig}_drawer`, x, k + 1))
        const escInDrawer = inDrawer.some(({ o }) => o.shortcut === 'ESC')
        push({ id: `${q.id}_${n.id}_oless`, trigger: `${trig}_drawer`, conditions: '', script: escInDrawer ? '' : `SetShortcut ${back} "ESCAPE"`, text: '', options: `${inDrawer.length + 1}:${back}:${backText}` }, n.id)
        push({ id: `${q.id}_${n.id}_more_go`, trigger: 'DialogOptionSelected', conditions: `$option == ${more}`, script: [`FireAll ${trig}_drawer`, ...stateLine].join('\n'), text: '', options: '' }, n.id)
        push({ id: `${q.id}_${n.id}_less_go`, trigger: 'DialogOptionSelected', conditions: `$option == ${back}`, script: [...promptLines, `FireAll ${trig}_options`, ...stateLine].join('\n'), text: '', options: '' }, n.id)
        optionNode[more] = n.id
        optionNode[back] = n.id
        for (const t of [moreText, backText]) if (t.includes(':')) problems.push({ level: 'warning', area: 'Quest', ref: ref(n.id), key: `optcolon:${q.id}:${n.id}:drawer`, message: `"${name}" › drawer option "${t}": the game cuts an option's label at a ":" (it shows "${t.slice(0, t.indexOf(':')).trim()}"). Use a dash or rephrase.` })
        if (!first.length) problems.push({ level: 'warning', area: 'Quest', message: `"${name}": every option is in the drawer, so the first set shows only "${moreText}". Leave some out of it.`, ref: ref(n.id), key: `drawerall:${q.id}:${n.id}` })
      }
      if (sels.length) push({ id: `${q.id}_${n.id}_sliders`, trigger: `${trig}_options`, conditions: '', script: selLines().join('\n'), text: '', options: '' }, n.id)
      both(`FireAll ${trig}_options`)
    }
    // options disabled under conditions: their own FireAll rule after the options exist
    const condDisabled = n.options.filter((o) => o.disabledIf?.length)
    if (condDisabled.length) {
      both(`FireAll ${nodeTrigger(q, n.id)}_state`)
      condDisabled.forEach((o, i) => push({ id: `${q.id}_${n.id}_d${i + 1}`, trigger: `${nodeTrigger(q, n.id)}_state`, conditions: (o.disabledIf ?? []).join('\n'), script: `SetEnabled ${optId(n, o)} false`, text: '', options: '' }, n.id))
    }
    // #99 (SagaLib 1.5): the options marked as cards, after the options are in the dialog (SF_Cards checks them then)
    const carded = n.cards ? cardOptions(n) : []
    if (n.cards && carded.length) {
      usesSagaLib = true
      cardSets.push(runtimeCardSet(q, n, (o) => optId(n, o), opts.imageRef)!)
      both(cardsLine(q, n))
      cardChecks(n, carded, paged, drawer)
    } else if (n.cards) problems.push({ level: 'warning', area: 'Quest', message: `"${name}" shows its options as cards, but no option has a card: nothing is shown. Tick "card" on the options (⋯), or turn cards off.`, ref: ref(n.id), key: `cardsnone:${q.id}:${n.id}` })
    both(...n.script)
    if (!n.options.length) {
      const after = cont(n, script)
      const rs = resetLines(n.id)
      /*
       * #98 (in game, 19): a last page that hands the dialog back after a layout would have its own text
       * cleared (or cut off by the game's layout) before it could be read: it gets a Continue of its own
       * (as vanilla's bar events do) that puts the layout back and hands the dialog over.
       */
      if (rs.length && rs.every((l) => after.includes(l))) {
        const oid = `${q.id}_${n.id}_continue`
        optionsCol = `1:${oid}:Continue`
        push({ id: `${oid}_go`, trigger: 'DialogOptionSelected', conditions: `$option == ${oid}`, script: after.join('\n'), text: '', options: '' }, n.id)
      } else both(...after)
      if (sels.length) problems.push({ level: 'error', area: 'Quest', message: `"${name}" has a slider but no options: the player can't go on after setting it. Add an option.`, ref: ref(n.id), key: `selnoopt:${q.id}:${n.id}` })
    }
    // #97 (in game, #96): number keys run out after 9 (the 10th shows "null."); past about 7 (at
    // 1280 x 800; #98: fewer with Tall, a slider takes about two options' room) the list scrolls under
    // vanilla's fade; pages (SF_Pages) or a drawer keep a long list readable
    const room = optionRoom(lay)
    // #99: in replace mode the cards' options leave the list
    const inCards = n.cards?.replace ? cardOptions(n).length : 0
    const nOpts = (drawer ? n.options.length - drawerOpts.length + 1 : n.options.length) - inCards
    const nRoom = nOpts + 2 * sels.length
    if (!paged || conditional) {
      const pagesFix = !conditional && !drawer && !sels.length ? [{ label: 'Show in pages', action: 'pagesOn', arg: { quest: q.id, node: n.id } }] : undefined
      const where = conditional && nRoom > room.max ? ' (some show only under conditions: fewer may show at once)' : ''
      const what = `${nOpts} options${sels.length ? ` and ${sels.length} slider${sels.length === 1 ? '' : 's'}` : ''}${where}`
      if (nOpts > 9) problems.push({ level: conditional ? 'warning' : 'error', area: 'Quest', message: `"${name}" has ${what}: the game numbers only 9, the 10th on show "null." instead of a key.${conditional ? ' Split them over two nodes (a "More…" option).' : ' Show them in pages.'}`, ref: ref(n.id), key: `optcount:${q.id}:${n.id}`, fixes: pagesFix })
      else if (nRoom > room.max) problems.push({ level: 'warning', area: 'Quest', message: `"${name}" has ${what}: about ${room.max} fit ${room.why}; past that the list scrolls under the game's fade at the bottom. Pages or a drawer ("More...") keep it readable.`, ref: ref(n.id), key: `optcount:${q.id}:${n.id}`, fixes: pagesFix })
      else if (nRoom === 7 && room.max === 7 && !conditional && !drawer) problems.push({ level: 'info', area: 'Quest', message: `"${name}" has ${what}: on a small screen the list may scroll; pages or a drawer ("More...") are an option.`, ref: ref(n.id), key: `optcount:${q.id}:${n.id}`, fixes: pagesFix })
    }
    if (n.options.length && n.options.every((o) => o.showOnce) && (incoming.get(n.id)?.length ?? 0) > 1) {
      problems.push({ level: 'warning', area: 'Quest', message: `Every option of "${name}" is show-once and the node can be returned to: the player could be left with no options.`, ref: ref(n.id) })
    }
    // #67 U6: the repeat rule; its flag scores high so FireBest prefers it also over phrase variants
    if (rep) push({ id: `${nodeRuleId(q, n.id)}_again`, trigger: en.trigger, conditions: [...conds, `${seenKey} score:1000`].join('\n'), script: repScript.join('\n'), text: repText, options: optionsCol }, n.id)
    // phrases without SagaLib: one rule per combination of cases (up to 4)
    const nodePhrases = [...n.phrases, ...opts.phrases].filter((p) => n.text.includes(p.token))
    if (nodePhrases.length && !opts.sagalib) {
      const combos = phraseCombos(nodePhrases)
      if (combos.length > 4) {
        problems.push({ level: 'error', area: 'Quest', message: `"${name}" uses phrases with ${combos.length} combinations; without SagaLib at most 4 can be split into rules. Add SagaLib or simplify.`, ref: ref(n.id) })
      } else {
        combos.forEach((cmb, i) => {
          let t = main.text
          for (const [tok, txt] of cmb.texts) t = t.split(tok).join(txt)
          push({ id: `${nodeRuleId(q, n.id)}${i ? `_v${i + 1}` : ''}`, trigger: en.trigger, conditions: [...conds, ...cmb.conds].join('\n'), script: script.join('\n'), text: t, options: optionsCol }, n.id)
        })
        return
      }
    }
    if (nodePhrases.length || n.displays.some((d) => SAGALIB_DISPLAYS.has(d.kind)) || ['fleets', 'ship', 'visual'].includes(n.visual.kind) || (n.visual.kind === 'planet' && n.visual.info)) usesSagaLib = true
    push({ id: nodeRuleId(q, n.id), trigger: en.trigger, conditions: conds.join('\n'), script: script.join('\n'), text: main.text, options: optionsCol }, n.id)
  }

  /**
   * #99 (PRESENTATION.md 1c, E3): what a card set can't do, from the #96 runs. A card can't see a story
   * point's confirmation (it would skip it; the game's optionHasConfirmDelegate answers yes for every
   * option) nor that its option was disabled; the option list is the failsafe (Escape, keys, other
   * mods' options, read-aloud), so replace mode keeps a Back or Leave in it.
   */
  function cardChecks(n: DialogNode, carded: OptionDef[], paged: boolean, drawer: boolean) {
    const name = n.title ?? n.id
    const nc = n.cards!
    const p = (level: Problem['level'], key: string, message: string, opt?: string) => problems.push({ level, area: 'Quest', message: `"${name}"${opt ? ` › card "${cardTitle(n.options.find((o) => o.id === opt)!)}"` : ''}: ${message}`, ref: ref(n.id, opt), key: `${key}:${q.id}:${n.id}${opt ? `:${opt}` : ''}` })
    for (const o of carded) {
      const c = o.card!
      if (o.story) p('error', 'cardstory', 'its option is a story-point option: a card would skip the confirmation and its cost (SagaLib can\'t tell story options apart). Take the card off, or make it a plain option.', o.id)
      if (o.disabledIf) p('error', 'carddisabled', 'its option can be disabled ("Disabled if"): a card can\'t see that and would still pick it. Use the card\'s "Locked unless" instead (it shows the card greyed with a reason), or "Only show if" on the option.', o.id)
      if (o.drawer && !paged) p('error', 'carddrawer', 'its option is in the drawer ("More..."): opening the drawer changes the option list, so the card set comes and goes with it. Take the option out of the drawer, or the card off.', o.id)
      if (c.faceDown && !nc.reveal) p('error', 'cardfacedown', 'it is face down, but the set has no deck to deal from (Cards › Face-down cards). It would show face up.', o.id)
      if (c.requires?.trim() && !/^\$[\w.]+$/.test(c.requires.trim())) p('error', 'cardrequires', `"Locked unless" takes a memory key ($name, $global.name), not "${c.requires.trim()}".`, o.id)
      // in game #96 (k): the ace was locked on its card while its option stayed in the list in plain mode
      if (c.requires?.trim() && !nc.replace && !(o.showIf ?? []).some((l) => l.includes(c.requires!.trim()))) p('warning', 'cardlockedlist', `it is locked until ${c.requires.trim()} is set, but its option stays pickable in the list (the set isn't in replace mode). Turn on replace mode, or give the option "Only show if ${c.requires.trim()}".`, o.id)
      if (c.hover?.visual && !opts.visuals?.some((v) => v.id === c.hover!.visual)) p('error', 'cardhovervis', `hovering it changes the visual "${c.hover.visual}", which the mod doesn't have.`, o.id)
      else if (c.hover?.visual && c.hover.layer && !opts.visuals?.find((v) => v.id === c.hover!.visual)?.layers?.some((l) => l.id === c.hover!.layer)) p('error', 'cardhoverlayer', `hovering it changes the layer "${c.hover.layer}" of "${c.hover.visual}", which has no layer with that id.`, o.id)
      if (nc.style === 'icons' && !c.image?.trim()) p('warning', 'cardicon', 'an icon bar\'s card needs a picture: this one would be an empty icon.', o.id)
    }
    if (paged) p('error', 'cardpages', 'its options are shown in pages: each page rebuilds the option list, so the cards would come and go. Use one or the other.')
    if (drawer && nc.replace) p('error', 'carddrawerreplace', 'replace mode takes the cards\' options out of the list, and the drawer ("More...") rebuilds the list: the cards would be lost on the way back. Use one or the other.')
    const listed = n.options.filter((o) => !o.card)
    if (nc.replace) {
      if (!listed.length) p('error', 'cardnoleave', 'in replace mode every option is a card, so the option list is empty: keep a Back, Leave or Fold option in the list (without a card). Escape, the keys, other mods\' options and the game\'s failsafe need one.')
      else if (!listed.some((o) => o.shortcut === 'ESC')) p('warning', 'cardnoesc', `in replace mode the list keeps ${listed.map((o) => `"${o.text}"`).join(', ')}: give the way back (Back, Leave, Fold) the Esc shortcut, so Escape works while the cards are up.`)
    }
    // SagaLib scores a reveal on a card's click only: a pick from the list turns nothing over and leaves the result unset
    if (nc.reveal && !nc.replace) p('error', 'cardrevealreplace', `face-down cards need replace mode: picking their option from the list would skip the reveal, and ${revealMemory(q, n)}_result would be unset.`)
    if (nc.reveal) {
      const down = carded.filter((o) => o.card!.faceDown).length
      const deck = nc.reveal.deck.filter((d) => d.image?.trim())
      if (!nc.reveal.back?.trim()) p('error', 'cardback', 'the face-down cards have no back picture (Cards › Face-down cards › Back).')
      if (!deck.length) p('error', 'carddeck', 'the deck is empty: face-down cards need a deck to be dealt from (each card a picture, a title and a value).')
      else if (down > deck.length) p('error', 'carddecksize', `${down} cards are dealt face down from a deck of ${deck.length}: some would stay face up. Add cards to the deck.`)
      if (!down) p('warning', 'cardnodown', 'the set has a deck, but no card is face down: nothing is dealt. Tick "face down" on the cards to deal.')
      if (/[^\w.$]/.test(revealMemory(q, n)) || !revealMemory(q, n).startsWith('$')) p('error', 'cardmemory', `the result goes to "${revealMemory(q, n)}": a memory key ($name, $global.name).`)
    }
  }

  function compileBranch(n: BranchNode, en: Entry) {
    if (n.random) { compileRandomBranch(n, en); return }
    for (const c of n.cases) {
      const e = outOf(n.id, c.id)
      if (!e) problems.push({ level: 'error', area: 'Quest', message: `Branch case "${c.label}" leads nowhere.`, ref: ref(n.id, c.id) })
      push({ id: `${nodeRuleId(q, n.id)}_${c.id}`, trigger: en.trigger, conditions: [...en.conds, ...c.conditions].join('\n'), script: [...enterPick(n.id, en), ...jumpTo(e?.to)].join('\n'), text: '', options: '' }, n.id)
    }
    const els = outOf(n.id, 'else')
    if (els) push({ id: `${nodeRuleId(q, n.id)}_else`, trigger: en.trigger, conditions: en.conds.join('\n'), script: [...enterPick(n.id, en), ...jumpTo(els.to)].join('\n'), text: '', options: '' }, n.id)
    else if (!n.cases.length) problems.push({ level: 'error', area: 'Quest', message: 'Branch has no cases.', ref: ref(n.id) })
    // FireBest picks the most specific case: equal condition counts are ambiguous, unless the two
    // cases can't both hold (#59: other states of one bounty, $x vs !$x, == different values)
    const ambiguous = n.cases.some((a, i) => n.cases.some((b, j) => j > i && a.conditions.length === b.conditions.length && !exclusiveCases(a.conditions, b.conditions)))
    if (ambiguous) problems.push({ level: 'warning', area: 'Quest', message: `Branch "${n.title ?? n.id}": cases with the same number of conditions; when several match, the game picks one of them (FireBest), not the first.`, ref: ref(n.id) })
  }

  /**
   * Phase 7a: a Random branch. One rule rolls the pool (SF_RollPool, SagaLib 1.2) and fires the
   * node's "_pick" trigger; one rule per case answers $sagaforge_pick == <case>, and "otherwise"
   * answers "nothing" (the nothing share, or every case used up / not eligible).
   */
  function compileRandomBranch(n: BranchNode, en: Entry) {
    usesSagaLib = true
    const r = n.random!
    const poolId = r.pool || `${q.id}_${n.id}`
    if (r.pool && opts.pools && !opts.pools.some((p) => p.id === r.pool)) problems.push({ level: 'error', area: 'Quest', message: `Random branch "${n.title ?? n.id}": there is no pool "${r.pool}" (Saga › Pools).`, ref: ref(n.id) })
    if (!n.cases.length) problems.push({ level: 'error', area: 'Quest', message: `Random branch "${n.title ?? n.id}" has no cases.`, ref: ref(n.id) })
    const pickTrigger = `${nodeTrigger(q, n.id)}_pick`
    push({ id: `${nodeRuleId(q, n.id)}_roll`, trigger: en.trigger, conditions: en.conds.join('\n'), script: [`SF_RollPool ${poolId}${r.scope === 'global' ? ' global' : ''}`, `FireBest ${pickTrigger}`].join('\n'), text: '', options: '' }, n.id)
    for (const c of n.cases) {
      const e = outOf(n.id, c.id)
      if (!e) problems.push({ level: 'error', area: 'Quest', message: `Random case "${c.label}" leads nowhere.`, ref: ref(n.id, c.id) })
      push({ id: `${nodeRuleId(q, n.id)}_${c.id}`, trigger: pickTrigger, conditions: `$sagaforge_pick == ${c.id}`, script: jumpTo(e?.to).join('\n'), text: '', options: '' }, n.id)
    }
    const els = outOf(n.id, 'else')
    if (els) push({ id: `${nodeRuleId(q, n.id)}_else`, trigger: pickTrigger, conditions: '$sagaforge_pick == nothing', script: jumpTo(els.to).join('\n'), text: '', options: '' }, n.id)
    else problems.push({ level: 'warning', area: 'Quest', key: `randomelse:${q.id}:${n.id}`, message: `Random branch "${n.title ?? n.id}": "otherwise" leads nowhere. It is taken for the nothing share, and when no case can be picked (limits used up, conditions false); then the conversation stops here.`, ref: ref(n.id) })
  }

  function actionLines(op: Extract<QNode, { type: 'action' }>['ops'][number], node: string): string[] {
    switch (op.op) {
      case 'credits': return [op.amount >= 0 ? `AddCredits ${op.amount}` : `SubCredits ${-op.amount}`]
      case 'rep': return [repLine(op)]
      case 'item': return [itemLine(op.item, op.qty, opts.itemKind)]
      case 'set': return [`${op.key} = ${op.value}${op.days !== undefined ? ` ${op.days}` : ''}`]
      case 'unset': return [`unset ${op.key}`]
      // #97 (SagaLib 1.5): add with limits
      case 'add': usesSagaLib = true; return op.key ? [addLine(op)] : []
      // #98 (SagaLib 1.5): clear the text; vanilla's ClearText under a layout leaves the text panel at its first size
      case 'clearText': usesSagaLib = true; return ['SF_ClearText all']
      case 'reward': usesSagaLib = true; return [`SF_Reward ${q.id} ${op.reward}`]
      case 'spawn': usesSagaLib = true; return [`SF_Spawn ${op.encounter}`]
      case 'despawn': usesSagaLib = true; return [`SF_Despawn ${op.encounter}`]
      case 'placeEntity': usesSagaLib = true; return op.entity ? [`SF_PlaceEntity ${op.entity}`] : []
      case 'removePerson': usesSagaLib = true; return op.person ? [`SF_RemovePerson ${op.person}`] : []
      case 'removeEntity': usesSagaLib = true; return op.entity ? [`SF_RemoveEntity ${op.entity}${op.decivilize ? ' decivilize' : ''}`] : []
      case 'startQuest': usesSagaLib = true; return startQuestLines(op)
      case 'storyPoints': return [`AddStoryPoints ${op.amount}`]
      case 'xp': return [`AddXP ${op.amount}`]
      case 'spawnAtTarget': usesSagaLib = true; return op.target && op.type ? [`SF_SpawnAtTarget ${q.id} ${op.target} ${op.kind} ${op.type}${op.where ? ` ${op.where}` : ''}`] : []
      // #75 (SagaLib 1.4): a commodity target's goods and credits
      case 'targetCargo': usesSagaLib = true; return op.target ? [`SF_TargetCommodity ${q.id} ${op.target} ${op.do === 'give' ? 'give' : 'take'}`] : []
      case 'targetCredits': usesSagaLib = true; return op.target ? [`SF_TargetCommodity ${q.id} ${op.target} credits ${Number.isFinite(op.mult) ? op.mult : 1}`] : []
      case 'line': if (/^\s*SF_/.test(op.line)) usesSagaLib = true; return [op.line]
      case 'progress': usesSagaLib = true; return op.event ? [`SF_Progress ${op.event} ${Math.round(op.points)}${op.text?.trim() ? ` "${op.text.trim().replace(/"/g, "'")}"` : ''}`] : []
      // #59 (SagaLib 1.3): through SagaLib's guarded MagicLib bridge
      case 'startBounty': usesSagaLib = true; return op.bounty ? [`SF_StartBounty ${op.bounty}`] : []
      // #65 (SagaLib 1.3): through SagaLib's guarded MagicLib bridge
      case 'achievement': usesSagaLib = true; return op.achievement ? [`SF_Achievement ${op.achievement}`] : []
      // #77: VoK's otherReq is a plain global flag (no SagaLib); granting needs SagaLib 1.4's VoK bridge
      case 'unlockResearch': return op.tech ? [`${unlockFlag(op.tech)} = true`] : []
      case 'grantResearch': usesSagaLib = true; return op.tech ? [`SF_GrantResearch ${op.tech}`] : []
      // #79 (SagaLib 1.4): the mod's own plugin; its result is kept in $global.<quest>_<node>_result
      case 'plugin': usesSagaLib = true; return op.className.trim() ? [pluginLine(op.className, op.args, { quest: q.id, node })] : []
    }
  }

  // Rules scoped to this mod's own content on triggers where vanilla's general rules compete must
  // win FireBest: vanilla's own quest dialogs do the same with "score:100" / "score:1000" (found in
  // game, 2026-11-11: the Belt ambush greeting lost to vanilla's pirate greetings).
  for (const r of rows) {
    if (!CONTESTED_TRIGGERS.has(r.trigger)) continue
    const lines = r.conditions.split('\n').filter(Boolean)
    if (lines.some((l) => /score\s*:/.test(l))) continue
    const i = lines.findIndex((l) => isScopedCondition(l, q.id))
    if (i < 0) continue
    // the game only accepts "score:N" at the end of a condition line ("$id == rao score:1000"); a
    // line with only the score crashes its rules parser (found in game, 2026-11-11)
    lines[i] = `${lines[i]} score:${SCOPED_SCORE}`
    r.conditions = lines.join('\n')
  }

  // #61 (PLAN.md §10.3): "go to a stage" when a market changes owner: SagaLib sets the step, then
  // fires this trigger, which runs what follows that Stage node (a Branch can test $global.<quest>_ownerChanged)
  if (q.kind === 'quest' && q.ownerChange?.do === 'stage') {
    const sn = q.nodes.find((n) => n.type === 'stage' && n.stage === q.ownerChange!.stage)
    if (!q.ownerChange.stage || !q.stages.some((s) => s.id === q.ownerChange!.stage)) problems.push({ level: 'error', area: 'Quest', message: `"If a market of this quest changes owner" goes to stage "${q.ownerChange.stage ?? ''}", which isn't in the outline.`, ref: { page: 'quests', id: q.id }, key: `ownerstage:${q.id}` })
    else if (sn && outOf(sn.id, 'next')) {
      usesSagaLib = true
      push({ id: `${q.id}_ownerChanged`, trigger: `${q.id}_ownerChanged`, conditions: '', script: cont(sn).join('\n'), text: '', options: '' }, sn.id)
    }
  }

  for (const r of rows) {
    if (r.conditions.split('\n').some((l) => /^\s*score\s*:/i.test(l))) {
      problems.push({ level: 'error', area: 'Quest', message: `Rule ${r.id}: a condition line that is only "score:N" makes the game crash while loading rules. Put the score at the end of another condition ("$id == x score:100").`, ref: ref(nodeOf[r.id] ?? '') })
    }
  }

  // #79: two rules with one id (a node "x_ok" next to node "x" with a case or result "ok"): the game
  // keeps only one of them, so one way of the quest silently does nothing
  {
    const seen = new Map<string, string>()
    rows.forEach((r, i) => {
      const other = seen.get(r.id)
      if (other === undefined) { seen.set(r.id, rowNode[i]); return }
      problems.push({ level: 'error', area: 'Quest', key: `ruledup:${q.id}:${r.id}`, ref: ref(rowNode[i]), message: `Two rules get the id ${r.id} (from "${other}" and "${rowNode[i]}"): the game keeps only one. Rename one of the nodes, or the case or result that makes the id.` })
    })
  }

  // SagaLib's commands written as condition lines (SF_BountyState, SF_QuestDone … in a Branch case) need it too
  if (!usesSagaLib && rows.some((r) => /(^|\n)\s*!?SF_\w/.test(r.conditions) || /(^|\n)\s*SF_\w/.test(r.script))) usesSagaLib = true
  return { rows, nodeOf, problems, generatedFlags, usesSagaLib, optionNode, entry, cardSets }
}

/** Triggers the game fires with FireBest where vanilla has general rules (greetings, docking, salvage). */
export const CONTESTED_TRIGGERS = new Set(['OpenCommLink', 'OpenInteractionDialog', 'PickGreeting', 'BeginFleetEncounter', 'TradePanelFlavorText'])
export const SCOPED_SCORE = 1000

/** A condition about one specific thing of the mod: an entity or person id, an encounter fleet, a SagaLib quest state, a quest key. */
export function isScopedCondition(line: string, questId: string): boolean {
  const l = line.trim()
  if (l.startsWith('!')) return false
  return /^\$id\s*==/.test(l) || l.includes('sagaforge_encounter') || /^SF_(AtStep|QuestState|QuestDone)\b/.test(l) || l.includes(`$global.${questId}_`)
}

const SAGALIB_DISPLAYS = new Set(['image', 'faction', 'shipList', 'cargo', 'heading', 'skills', 'ship', 'visual', 'layer', 'focus'])

/** #97: the game's own dialog layout again (SagaLib 1.5). */
export const LAYOUT_DEFAULT = 'SF_Layout default'

export function visualLines(v: Visual, restart = false): string[] {
  switch (v.kind) {
    case 'person': return [`ShowPersonVisual false ${v.person}`, ...(v.second ? [`ShowSecondPerson ${v.second}`] : []), ...(v.third ? [`ShowThirdPerson ${v.third}`] : [])]
    case 'illustration': return [v.category && v.category !== 'illustrations' ? `ShowImageVisual ${v.category} ${v.key}` : `ShowImageVisual ${v.key}`]
    case 'planet': return [v.info ? `SF_ShowPlanetInfo ${v.entity}` : 'ShowLargePlanet']
    case 'mapMarker': return [`ShowMapMarker ${v.entity}${v.title ? ` ${quote(v.title)}` : ''}`]
    case 'fleets': return [`SF_ShowFleets ${v.encounter}`]
    case 'ship': return [`SF_ShowShip ${v.variant}`]
    case 'hide': return ['HideVisual']
    case 'save': return ['SaveCurrentVisual']
    case 'restore': return ['RestoreSavedVisual']
    // #97 (SagaLib 1.5): one of the mod's visuals, where its format goes (a banner moves the text down itself)
    // #98: SagaLib keeps a visual already on screen (a hand glides on); restart builds it afresh
    case 'visual': return v.visual ? [`SF_Visual ${v.visual}${restart ? ' restart' : ''}`] : []
    default: return []
  }
}

/** Give or take an item: commodities with AddRemoveCommodity, special items (quest items) with AddRemoveAnyItem SPECIAL. */
export function itemLine(item: string, qty: number, itemKind?: CompileOptions['itemKind']): string {
  return itemKind?.(item) === 'special' ? `AddRemoveAnyItem SPECIAL ${item} ${qty}` : `AddRemoveCommodity ${item} ${qty}`
}

/**
 * H6: a reputation change. A named person: vanilla's AdjustRepPerson <person> <limit> <points>
 * (it finds the person in ImportantPeople, where SagaLib puts the mod's people; the limit caps it,
 * COOPERATIVE going up and VENGEFUL going down, as vanilla's rules do). "$person" = the person
 * you are talking to (AdjustRepActivePerson). Else the faction.
 */
export function repLine(r: { faction?: string; person?: string; amount: number }): string {
  if (r.person === '$person') return `AdjustRepActivePerson ${r.amount}`
  if (r.person) return `AdjustRepPerson ${r.person} ${r.amount >= 0 ? 'COOPERATIVE' : 'VENGEFUL'} ${r.amount}`
  return `AdjustRep ${r.faction} ${r.amount}`
}

export function displayLines(d: Display, itemKind?: CompileOptions['itemKind'], imageRef: (ref: string) => string = (r) => r): string[] {
  switch (d.kind) {
    case 'credits': return [d.amount >= 0 ? `AddCredits ${d.amount}` : `SubCredits ${-d.amount}`]
    case 'commodity': return [itemLine(d.item, d.qty, itemKind)]
    case 'specialItem': return [`AddRemoveAnyItem SPECIAL ${d.item}${d.data ? `,${d.data}` : ''} ${d.qty}`]
    case 'weapon': return [`AddRemoveAnyItem WEAPONS ${d.id} ${d.qty}`]
    case 'fighter': return [`AddRemoveAnyItem FIGHTER_CHIP ${d.id} ${d.qty}`]
    case 'ship': return [d.remove ? `SF_RemoveShip ${d.variant}` : `SF_AddShip ${d.variant}`]
    case 'storyPoints': return [`AddStoryPoints ${d.amount}`]
    case 'xp': return [`AddXP ${d.amount}`]
    case 'rep': return [repLine(d)]
    case 'text': return [`${d.small ? 'AddTextSmall' : 'AddText'} ${quote(d.text)}${d.color ? ` ${d.color}` : ''}`]
    case 'cost': return d.items.map((x) => `ShowResCost ${x.item} ${x.qty} true`)
    case 'capacity': return ['ShowRemainingCapacity']
    case 'image': return [`SF_Show image ${d.category} ${d.key}`]
    case 'faction': return [`SF_Show faction ${d.faction}`]
    case 'shipList': return [`SF_Show ships ${d.variants.join(' ')}`]
    case 'cargo': return [`SF_Show cargo ${d.items.map((x) => `${x.item}:${x.qty}`).join(' ')}`]
    case 'heading': return [`SF_Show heading ${quote(d.text)}`]
    case 'skills': return [`SF_Show skills ${d.person}`]
    case 'sound': return [`PlaySound ${d.id}`]
    case 'music': return [`PlayCustomMusic ${d.id}`]
    // #97 (SagaLib 1.5): visuals in the text, layer swaps and the depth-of-field focus
    case 'visual': return d.visual ? [`SF_Show visual ${d.visual}`] : []
    case 'layer': return d.visual && d.layer && d.to ? [`SF_Layer ${d.visual} ${d.layer} ${imageRef(d.to)}${d.seconds != null ? ` ${d.seconds}` : ''}`] : []
    case 'focus': return d.visual && d.target ? [`SF_Focus ${d.visual} ${d.target}${d.seconds != null ? ` ${d.seconds}` : ''}`] : []
  }
}

/** Conditions for the quest's prerequisites (PLAN.md §4.8): exported on the start. */
export function prereqConditions(q: QuestPlan): string[] {
  const out: string[] = []
  for (const r of q.requires) {
    if ('quest' in r) out.push(r.ended === 'any' ? `SF_QuestDone ${r.quest}` : `SF_QuestDone ${r.quest} ${r.ended}`)
    else out.push(r.is === undefined || r.is === '' ? r.flag : `${r.flag} == ${r.is}`)
  }
  return out
}

/** Starts whose own rule offers the quest (an option, a trigger, an interjection, a bar scene). */
export const RULE_STARTS = new Set<QuestPlan['start']['kind']>(['option', 'trigger', 'interject', 'barScene'])

/**
 * #71 (in game, 2026-11-18): a quest whose own rule offers it (RULE_STARTS) only does so while
 * SagaLib would start it: never started, or, when repeatable, not running now. Without it the
 * option stayed after accepting and after the end, and picking it walked through the offer while
 * SF_Start refused. Contacts and bars: vanilla's hub and SagaQuest.create decide that. A
 * conversation (kind dialog) has no state. A line the designer already wrote isn't added twice.
 */
export function startStateConditions(q: QuestPlan): string[] {
  if (q.kind !== 'quest' || !RULE_STARTS.has(q.start.kind)) return []
  const line = q.repeatable ? `!SF_QuestState ${q.id} active` : `SF_QuestState ${q.id} notStarted`
  const own = 'conditions' in q.start ? q.start.conditions.map((l) => l.replace(/\s+score:\S+\s*$/, '').trim().replace(/\s+/g, ' ')) : []
  return own.includes(line) ? [] : [line]
}

/** "$global.<quest>_step == <stage>" of the stage a node is in (the nearest Stage node before it). */
/** Where an Arrive option goes in the place's menu (low numbers come first; vanilla's start around 10). */
export const ARRIVE_OPTION_ORDER = 5

/**
 * RC-F2: an interjection's conditions and script. It answers `$option == <option>` with more
 * conditions than the option's own rule, so FireBest picks it; once it has run, a local flag lets
 * the hand-back reach the original rule in the same dialog. Its limits: a chance (RollProbability,
 * vanilla's seeded roll) and once per object or per playthrough.
 */
export function interjection(q: QuestPlan, s: Extract<QuestPlan['start'], { kind: 'interject' }>): { conds: string[]; script: string[] } {
  const conds = [`$option == ${s.option}`, ...s.conditions, `!$${q.id}_interjected`]
  const script = [`$${q.id}_interjected = true 0`]
  if (s.once === 'entity') { conds.push(`!$entity.${q.id}_seen`); script.push(`$entity.${q.id}_seen = true`) }
  if (s.once === 'playthrough') { conds.push(`!$global.${q.id}_seen`); script.push(`$global.${q.id}_seen = true`) }
  if (s.probability !== undefined && s.probability < 1) conds.push(`RollProbability ${Math.max(0, s.probability)}`)
  return { conds, script }
}

/**
 * Phase 7b (RC-R6): a bar scene's limits. The chance is rolled each time the bar opens
 * (RollProbability on AddBarEvents); "once" is counted when the player picks the option.
 */
export function barScene(q: QuestPlan, s: Extract<QuestPlan['start'], { kind: 'barScene' }>): { conds: string[]; script: string[] } {
  const conds = [...s.conditions]
  const script: string[] = []
  if (s.once === 'market') { conds.push(`!$market.${q.id}_seen`); script.push(`$market.${q.id}_seen = true`) }
  if (s.once === 'playthrough') { conds.push(`!$global.${q.id}_seen`); script.push(`$global.${q.id}_seen = true`) }
  if (s.probability !== undefined && s.probability < 1) conds.push(`RollProbability ${Math.max(0, s.probability)}`)
  return { conds, script }
}

/** The stage the quest is at when it reaches this node (the closest Stage node before it), if any. */
export function currentStage(q: QuestPlan, nodeId: string): string | null {
  const c = currentStepCondition(q, nodeId)
  return c ? c.replace(/^.* == /, '') : null
}

function currentStepCondition(q: QuestPlan, nodeId: string): string | null {
  const seen = new Set<string>()
  let frontier = [nodeId]
  while (frontier.length) {
    const next: string[] = []
    for (const id of frontier) {
      for (const e of q.edges.filter((x) => x.to === id)) {
        if (seen.has(e.from)) continue
        seen.add(e.from)
        const n = q.nodes.find((x) => x.id === e.from)
        if (n?.type === 'stage') return `$global.${q.id}_step == ${n.stage}`
        next.push(e.from)
      }
    }
    frontier = next
  }
  return null
}

/** Combinations of phrase cases for splitting a node into rules (no SagaLib). */
export function phraseCombos(ps: Phrase[]): { conds: string[]; texts: [string, string][] }[] {
  let combos: { conds: string[]; texts: [string, string][] }[] = [{ conds: [], texts: [] }]
  for (const p of ps) {
    const choices: { conds: string[]; text: string }[] = p.cases.map((c) => ({ conds: c.when, text: c.text }))
    choices.push({ conds: [], text: p.otherwise ?? '' })
    combos = combos.flatMap((c) => choices.map((ch) => ({ conds: [...c.conds, ...ch.conds], texts: [...c.texts, [p.token, ch.text] as [string, string]] })))
  }
  return combos
}

/** Keys a condition line reads (for the flags registry). */
export function keysOfConditions(lines: string[]): string[] {
  const out: string[] = []
  for (const l of lines) {
    const c = parseCondition(l)
    if (c.kind === 'memory') out.push(c.key)
  }
  return out
}

/** #97 (SagaLib 1.5): SF_Add <key> <amount> [min <n>] [max <n>]. */
/** "Add to a number" in a few words, for the chart: "hearts +2 (0–5)". A quest variable's key shows its name. */
export function addText(op: { key: string; by: string; min?: string; max?: string }, qid?: string): string {
  const key = op.key.trim()
  const own = qid ? `$global.${qid}_` : ''
  const k = (own && key.startsWith(own) ? key.slice(own.length) : key) || '?'
  const by = op.by.trim() || '1'
  const lo = op.min?.trim(), hi = op.max?.trim()
  const lim = lo && hi ? ` (${lo}–${hi})` : lo ? ` (≥ ${lo})` : hi ? ` (≤ ${hi})` : ''
  return `${k} ${by.startsWith('-') ? `− ${by.slice(1)}` : `+ ${by}`}${lim}`
}

export function addLine(op: { key: string; by: string; min?: string; max?: string }): string {
  return ['SF_Add', op.key.trim(), op.by.trim() || '1', ...(op.min?.trim() ? ['min', op.min.trim()] : []), ...(op.max?.trim() ? ['max', op.max.trim()] : [])].join(' ')
}
