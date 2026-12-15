/**
 * #100 (SagaLib 1.5): the mod's menus (Menus page). What SagaLib reports when it reads a menu
 * (MenuDef.parse: an offer that gives nothing, a bad "item:qty", a variable currency that isn't a
 * $global key, a document without pages) is caught here first, plus the editor's own: items and
 * ships the game doesn't know, labels that lost a placeholder, sizes bigger than small screens, a
 * menu nothing opens.
 */
import type { Problem } from '../api'
import type { CheckContext } from './index'
import { ID_PATTERN, prefixProblem } from './index'
import { bpId, bpKind, giftEmpty, itemEntry, LABEL_PLACEHOLDERS, LABELS_OF, MENU_MAX, menuUses, pageIdOf, type MenuDef } from '../menus'
import { quietOps } from '../export/events'
import { parseImageRef } from '../visuals'

export function menuProblems(ctx: CheckContext): Problem[] {
  const m = ctx.model
  const out: Problem[] = []
  const menus = m.menus ?? []
  const ref = (id: string): Problem['ref'] => ({ page: 'menus', id })
  const name = (x: MenuDef) => (x.title ? `"${x.title}" (${x.id})` : x.id)
  const items = new Set([...m.items.map((i) => i.id), ...(ctx.index.items ?? []).map((i) => i.id), ...(ctx.index.weapons ?? []).map((w) => w.id), ...(ctx.index.wings ?? []).map((w) => w.id)])
  const variants = new Set((ctx.index.variants ?? []).map((v) => v.id))
  const visuals = new Set((m.visuals ?? []).map((v) => v.id))
  const seen = new Set<string>()
  for (const x of menus) {
    const at = `Menu ${name(x)}`
    const p = (level: Problem['level'], message: string, key: string) => out.push({ level, area: 'Menu', message: `${at}: ${message}`, ref: ref(x.id), key: `${key}:${x.id}` })
    const blueprintCheck = (b: string, where: string, key: string) => {
      const kind = bpKind(b), bid = bpId(b)
      const known = kind === 'ship' ? (ctx.index.hulls ?? []).some((h) => h.id === bid) : kind === 'weapon' ? (ctx.index.weapons ?? []).some((w) => w.id === bid) : kind === 'fighter' ? (ctx.index.wings ?? []).some((w) => w.id === bid) : false
      if (!b.includes(':') || !['ship', 'weapon', 'fighter'].includes(kind)) p('error', `${where}: blueprint "${b}" should be ship:<hull>, weapon:<weapon> or fighter:<wing>.`, key)
      else if (!known) p('error', `${where}: no ${kind} "${bid}" for a blueprint.`, key)
    }
    if (!ID_PATTERN.test(x.id)) p('error', 'the id may only have lowercase letters, digits and _ (it names the export file and the memory keys).', 'menuid')
    if (seen.has(x.id)) p('error', 'two menus have this id; the second is skipped in game.', 'menudup')
    seen.add(x.id)
    const pf = prefixProblem(m.project.prefix ?? '', x.id, 'Menu', ref(x.id))
    if (pf) out.push(pf)
    if ((x.width ?? 0) > MENU_MAX.width || (x.height ?? 0) > MENU_MAX.height) p('warning', `${x.width ?? 1000} × ${x.height ?? 650} is bigger than the game's smallest screen fits (about ${MENU_MAX.width} × ${MENU_MAX.height}): its edges would be cut off there.`, 'menusize')
    if ((x.width ?? 1000) < 400 || (x.height ?? 650) < 300) p('warning', 'is very small: the title, list and buttons need at least about 400 × 300.', 'menusmall')
    const image = (r: string | undefined, where: string) => {
      const t = r?.trim()
      if (!t) return
      const ir = parseImageRef(t, visuals)
      if (ir.kind === 'item' && !items.has(ir.id)) p('warning', `${where}: no item "${ir.id}" for its icon.`, `menuimg:${where}`)
      if (ir.kind === 'ship' && !variants.has(ir.id) && !(ctx.index.hulls ?? []).some((h) => h.id === ir.id)) p('warning', `${where}: no ship "${ir.id}" for its sprite.`, `menuimg:${where}`)
    }
    image(x.image, 'its picture')
    if (x.type === 'exchange') {
      const c = x.currency ?? { kind: 'credits' }
      if (c.kind === 'item' && !c.id) p('error', 'pick the item that is the currency.', 'menucur')
      else if (c.kind === 'item' && !items.has(c.id!)) p('error', `the currency "${c.id}" isn't an item the game knows (a commodity or special item).`, 'menucur')
      if (c.kind === 'variable' && !/^\$global\.[A-Za-z0-9_]+$/.test(c.id ?? '')) p('error', 'the currency needs a memory key "$global.<name>" (letters, digits, _).', 'menucur')
      if (c.kind === 'variable' && !c.name?.trim()) p('warning', `the currency has no name: the menu says "You have 3 ${c.id ?? ''}". Name it (scrip, tokens).`, 'menucurname')
      if (!x.offers.length) p('warning', 'has no offers.', 'menunooffers')
      const oids = new Set<string>()
      for (const o of x.offers) {
        const ow = `offer "${o.name || o.id}"`
        if (!ID_PATTERN.test(o.id)) p('error', `${ow}: its id may only have lowercase letters, digits and _ (it is part of the memory key that counts it).`, `menuofferid:${o.id}`)
        if (oids.has(o.id)) p('error', `${ow}: two offers have the id "${o.id}"; SagaLib skips the second.`, `menuofferdup:${o.id}`)
        oids.add(o.id)
        if (!o.give?.length && !o.blueprints?.length && !o.ships?.length && !(o.gain ?? 0)) p('warning', `${ow} gives nothing (items, blueprints, ships or currency).`, `menuoffernothing:${o.id}`)
        for (const b of o.blueprints ?? []) blueprintCheck(b, ow, `menuofferbp:${o.id}:${b}`)
        if (!(o.price ?? 0) && !o.cost?.length) p('info', `${ow} is free: the player can take it again and again${(o.stock ?? 0) > 0 ? ` (up to ${o.stock} times)` : ''}.`, `menufree:${o.id}`)
        if ((o.gain ?? 0) > 0 && (o.price ?? 0) >= (o.gain ?? 0)) p('warning', `${ow} costs ${o.price} and gives ${o.gain} of the same currency: the player can't gain by it.`, `menugain:${o.id}`)
        for (const [list, what] of [[o.cost, 'costs'], [o.give, 'gives']] as const) {
          for (const e of list ?? []) {
            const [id, q] = itemEntry(e)
            if (!Number.isInteger(q) || q <= 0) p('error', `${ow} ${what} "${e}": the quantity must be a whole number above 0 (SagaLib skips it).`, `menuqty:${o.id}:${e}`)
            else if (!items.has(id)) p('error', `${ow} ${what} "${id}", which isn't an item the game knows.`, `menuitem:${o.id}:${id}`)
          }
        }
        if (c.kind === 'item' && c.id && o.cost?.some((e) => itemEntry(e)[0] === c.id)) p('info', `${ow} costs the currency item as an item too; a price would show it as "${c.name || c.id}".`, `menucuritem:${o.id}`)
        for (const v of o.ships ?? []) if (!variants.has(v)) p('error', `${ow} gives the ship "${v}", which isn't a variant the game knows.`, `menuship:${o.id}:${v}`)
        image(o.image, ow)
      }
    } else {
      if (!x.pages.length) p('warning', 'is a document without pages.', 'menunopages')
      const pids = new Set<string>()
      x.pages.forEach((pg, i) => {
        const pw = `page ${i + 1}${pg.title?.trim() ? ` ("${pg.title.trim()}")` : ''}`
        if (!pg.title?.trim() && !pg.text?.trim() && !pg.image?.trim()) p('warning', `page ${i + 1} is empty.`, `menuemptypage:${i}`)
        image(pg.image, `page ${i + 1}`)
        // #100: ids name the page's memory (read, gift taken): unique, and safe in a key
        const id = pageIdOf(x, i)
        if (!ID_PATTERN.test(id)) p('error', `${pw}: its id "${id}" may only have lowercase letters, digits and _ (it is part of the page's memory keys).`, `menupageid:${i}`)
        if (pids.has(id)) p('error', `${pw}: another page has the id "${id}": they would share whether they were read and their gift.`, `menupagedup:${i}`)
        pids.add(id)
        if ((pg.read?.length || !giftEmpty(pg.gift)) && !pg.id?.trim()) p('warning', `${pw} gives something or runs steps but has no id: it is counted by its position, so moving the page after release would give it again in existing saves. Give it an id.`, `menupagenoid:${i}`)
        if (pg.gift && giftEmpty(pg.gift)) p('warning', `${pw}: its gift has nothing in it (blueprints, items, ships or credits).`, `menugiftempty:${i}`)
        for (const b of pg.gift?.blueprints ?? []) blueprintCheck(b, pw, `menubp:${i}:${b}`)
        for (const e of pg.gift?.items ?? []) { const [id2, q] = itemEntry(e); if (!Number.isInteger(q) || q <= 0) p('error', `${pw} gives "${e}": the quantity must be a whole number above 0.`, `menugiftqty:${i}:${e}`); else if (!items.has(id2)) p('error', `${pw} gives "${id2}", which isn't an item the game knows.`, `menugiftitem:${i}:${id2}`) }
        for (const v of pg.gift?.ships ?? []) if (!variants.has(v)) p('error', `${pw} gives the ship "${v}", which isn't a variant the game knows.`, `menugiftship:${i}:${v}`)
        // the steps run inside the menu, by SagaLib itself: no script lines, nothing about "the person you talk to"
        if (pg.read?.length && quietOps(pg.read) === null) p('error', `${pw}: a step SagaLib can't run while the menu is open (a script line, or reputation with "the person you're talking to"). Use a flag, then do it after the menu closes.`, `menupageops:${i}`)
        for (const op of pg.read ?? []) if (op.op === 'startQuest' && op.quest && !m.quests.some((q) => q.id === op.quest) && !(ctx.index.sagaQuests ?? []).some((q) => q.id === op.quest)) p('error', `${pw} starts "${op.quest}", which isn't a quest of the mod.`, `menupagequest:${i}:${op.quest}`)
      })
    }
    for (const k of LABELS_OF[x.type]) {
      const v = x.labels?.[k]?.trim()
      if (!v) continue
      const lost = (LABEL_PLACEHOLDERS[k] ?? []).filter((ph) => !v.includes(`{${ph}}`))
      if (lost.length) p('warning', `the button text "${k}" ("${v}") lost ${lost.map((ph) => `{${ph}}`).join(' and ')}: that value isn't shown.`, `menulabel:${k}`)
    }
    if (!x.inactive && !menuUses(m.quests, x.id).length) p('info', 'no quest opens it yet (an Open menu node). Rules written by hand can still open it with SF_Menu.', 'menuunused')
  }
  return out
}
