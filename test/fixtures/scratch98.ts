/**
 * Task #98 (S2, dialog node presentation): the in-game check, added to mods\EditorScratchpadMod next to
 * the #96 hand-written demo and the #97 visuals (both stay). Prefix edi_, at Waypoint 67 in Test Range
 * 67: "Test 98 - dialog presentation". Everything is made with Dialog nodes' Presentation settings,
 * option settings and Action steps, as the app makes them; no hand-written rules. Two more
 * conversations check a layout in a comm and in a bar at any market (other mods' too), once turned on
 * from the hub: edi_98m (an option in any person's comm menu) and edi_98b (a bar scene in any bar).
 *
 * Applied by scripts/scratch98.ts to the mod as it is on disk (Saga Forge's own save and export).
 */
import type { ModModel } from '../../src/shared/serialize'
import type { ActionOp, DialogNode, NodeLayout, OptionDef, QEdge, QNode, QuestPlan, SelectorDef } from '../../src/shared/model'
import type { VisualDef } from '../../src/shared/visuals'
import { newQuest } from '../../src/shared/quest'

export const QUEST98 = 'edi_98'
export const COMM98 = 'edi_98m'
export const BAR98 = 'edi_98b'
const ON = '$global.edi_98_market'
const S = 'graphics/sagalib96'

/** Banners 165 high with the text under them in each place (Visuals page: Banner 165, text under it). */
export function visuals98(): VisualDef[] {
  return [
    { id: 'edi_98_banner', name: '98 banner 165, text in its column', format: 'banner', height: 165, image: `${S}/edi96_size_e165.png`, frame: 'border' },
    { id: 'edi_98_banner_wide', name: '98 banner 165, text across', format: 'banner', height: 165, bannerText: 'wide', image: `${S}/edi96_size_e165.png`, frame: 'border' },
    { id: 'edi_98_banner_right', name: '98 banner 165, text on the right', format: 'banner', height: 165, bannerText: 'right', image: `${S}/edi96_size_e165.png`, frame: 'border' },
    // a visual's own clearText: showing it clears the earlier text, the node's own stays
    { id: 'edi_98_fresh', name: '98 a picture that clears the text', image: 'illustrations:teahouse', frame: ['rounded', 'border'], clearText: 'keep' }
  ] as VisualDef[]
}

type Spec = { title: string; text: string; visual?: DialogNode['visual']; layout?: NodeLayout; clearText?: boolean; restartVisual?: boolean; prompt?: string; selectors?: SelectorDef[]; drawer?: DialogNode['drawer']; highlights?: string[]; displays?: DialogNode['displays'] }
class G {
  nodes: QNode[] = [{ id: 'start', type: 'start', x: 0, y: 0 }]
  edges: QEdge[] = []
  private y = 0
  say(id: string, s: Spec, options: (OptionDef & { to: string })[], x = 300): this {
    const n: DialogNode = { id, type: 'dialog', x, y: (this.y += 140), title: s.title, visual: s.visual ?? { kind: 'keep' }, displays: s.displays ?? [], text: s.text, highlights: s.highlights ?? [], conditions: [], script: [], phrases: [], options: options.map(({ to: _t, ...o }) => o) }
    for (const k of ['layout', 'clearText', 'restartVisual', 'prompt', 'selectors', 'drawer'] as const) if (s[k] !== undefined) (n as unknown as Record<string, unknown>)[k] = s[k]
    this.nodes.push(n)
    for (const o of options) this.e(id, o.id, o.to)
    return this
  }
  act(id: string, title: string, ops: ActionOp[], next: string): this { this.nodes.push({ id, type: 'action', x: 600, y: (this.y += 140), title, ops }); this.e(id, 'next', next); return this }
  link(id: string, mode: 'menu' | 'bar'): this { this.nodes.push({ id, type: 'link', x: 900, y: (this.y += 140), mode, target: '' }); return this }
  e(from: string, handle: string, to: string): this { this.edges.push({ id: `e_${from}_${handle}`, from, handle, to }); return this }
}
const o = (id: string, text: string, to: string, more: Partial<OptionDef> = {}): OptionDef & { to: string } => ({ id, text, to, ...more })
const vis = (id: string): DialogNode['visual'] => ({ kind: 'visual', visual: id })

/** The hub conversation at Waypoint 67. */
export function quest98(): QuestPlan {
  const q = newQuest(QUEST98, 'Test 98 - dialog presentation', 'dialog')
  q.start = { kind: 'option', trigger: 'PopulateOptions', conditions: ['$id == edi_station'], optionText: 'Test 98 - dialog presentation' }
  const g = new G()
  g.e('start', 'next', 'hub')
  g.say('hub', { title: 'Hub', visual: vis('edi_97_home'), clearText: true,
    text: 'Test 98 (a): Saga Forge\'s dialog presentation, made on Dialog nodes. Pick a part; each comes back here. More... (gray) is a drawer: its options are behind it.' }, [
    o('layouts', 'Layouts', 'layouts'), o('banners', 'Banners', 'banners'), o('clearing', 'Clearing the text', 'clearing'),
    o('tools', 'Option tools', 'tools'), o('again', 'A visual shown again', 'again'),
    o('market', 'Comm and bar tests', 'market', { drawer: true }), o('about', 'What the drawer is', 'about', { drawer: true }),
    o('leave', 'Leave', 'menu', { shortcut: 'ESC' })])
  g.say('about', { title: 'About the drawer', text: 'Test 98 (e): this option was behind More... (a drawer in plain rules). Back from the drawer (Esc) shows the first set again.' }, [o('about_back', 'Back to the hub', 'hub')])
  g.link('menu', 'menu')

  // (b) layouts: each a whole layout, so they follow each other; each clears the page and writes its text after the layout
  const back = (id: string) => o(id, 'Back to the layouts', 'layouts')
  g.say('layouts', { title: 'Layouts', text: 'Test 98 (b): each option sets a layout and comes back here (this node keeps the layout in force). More... has the fonts, the static and the game\'s layout.' }, [
    o('l_wide', 'Wide', 'l_wide'), o('l_focus', 'Focus', 'l_focus'), o('l_tall', 'Tall', 'l_tall'), o('l_cinema', 'Cinema', 'l_cinema'), o('l_custom', 'Custom, 200 wider and 100 taller', 'l_custom'),
    o('l_orbitron', 'Font orbitron', 'l_orbitron', { drawer: true }), o('l_victor', 'Font victor', 'l_victor', { drawer: true }), o('l_static', 'Comm static', 'l_static', { drawer: true }), o('l_default', 'The game\'s layout', 'l_default', { drawer: true }),
    o('layouts_back', 'Back to the hub', 'hub', { shortcut: 'ESC' })])
  const long = ' A long line so the width shows: the quick brown fox jumps over the lazy dog, then over the lazy cousin of the dog, then over a whole kennel of them.'
  g.say('l_wide', { title: 'Wide', layout: { preset: 'wide' }, clearText: true, text: `Test 98 (b) Wide: no picture; the text runs into its room and keeps its left edge.${long}` }, [back('lw_back')])
  g.say('l_focus', { title: 'Focus', layout: { preset: 'focus' }, clearText: true, text: `Test 98 (b) Focus: no picture; the text moves towards the middle, like a letter or a log.${long}` }, [back('lf_back')])
  g.say('l_tall', { title: 'Tall', layout: { preset: 'tall' }, clearText: true, text: 'Test 98 (b) Tall: the picture again, the text panel taller, all of it upward: the options stay where they were. 150 taller from 900 high up; 100 at 1280 x 800.' }, [back('lt_back')])
  g.say('l_cinema', { title: 'Cinema', layout: { preset: 'cinema' }, clearText: true, text: 'Test 98 (b) Cinema: a short band of text under the picture.' }, [back('lc_back')])
  g.say('l_custom', { title: 'Custom', layout: { preset: 'custom', text: { w: 'more200', h: 'more100' } }, clearText: true, text: `Test 98 (b) Custom: the text panel 200 wider and 100 taller, centred where it was: it grows on both sides and the picture moves right.${long}` }, [back('lu_back')])
  g.say('l_orbitron', { title: 'Orbitron', layout: { preset: 'keep', font: 'orbitron' }, text: 'Test 98 (b) Font orbitron: this text and what follows, until a layout puts the game\'s font back. The layout in force stays.' }, [back('lo_back')])
  g.say('l_victor', { title: 'Victor', layout: { preset: 'keep', font: 'victor' }, text: 'Test 98 (b) Font victor: a terminal\'s voice. The layout in force stays.' }, [back('lv_back')])
  g.say('l_static', { title: 'Static', layout: { preset: 'keep', static: true }, text: 'Test 98 (b) Comm static: the comm link flickered once, as a bad signal.' }, [back('ls_back')])
  g.say('l_default', { title: 'Default', layout: { preset: 'default' }, clearText: true, text: 'Test 98 (b) The game\'s layout, font and picture again (SF_Layout default).' }, [back('ld_back')])

  // (c) banners 165: the text in its column, across, on the right; the hub of it clears (back from a wider text)
  g.say('banners', { title: 'Banners', visual: vis('edi_98_banner'), clearText: true, text: 'Test 98 (c): a banner 165 high; the text in its own column under it, the picture column\'s side empty. This node clears the text when you come back to it, since the text across is wider.' }, [
    o('b_wide', 'Text across the banner', 'b_wide'), o('b_right', 'Text on the right', 'b_right'), o('b_248', 'A banner 248 high', 'b_248'), o('banners_back', 'Back to the hub', 'hub', { shortcut: 'ESC' })])
  g.say('b_wide', { title: 'Across', visual: vis('edi_98_banner_wide'), clearText: true, text: `Test 98 (c): the text across the banner's whole width, from its first line (written after the layout).${long}` }, [o('bw_back', 'Back', 'banners')])
  g.say('b_right', { title: 'Right', visual: vis('edi_98_banner_right'), clearText: true, text: 'Test 98 (c): the text on the picture column\'s side; the options moved with it. The banner stays where it was.' }, [o('br_back', 'Back', 'banners')])
  g.say('b_248', { title: '248', visual: vis('edi_97_fmt_e248'), clearText: true, text: 'Test 98 (c): a banner 248 high: about 7 lines of text fit under it.' }, [o('b248_back', 'Back', 'banners')])

  // (d) clearing
  const filler = 'Test 98 (d): a page of earlier text to clear. '.repeat(3).trim()
  g.say('clearing', { title: 'Clearing', text: `${filler}\n\n${filler}` }, [
    o('c_keep', 'Clear, keeping the next node\'s text', 'c_keep'), o('c_action', 'Clear with an Action, then a page', 'c_wipe'), o('c_pic', 'A picture that clears the text', 'c_pic'),
    o('clearing_back', 'Back to the hub', 'hub', { shortcut: 'ESC' })])
  g.say('c_keep', { title: 'Cleared', clearText: true, text: 'Test 98 (d): only this paragraph is left: the node cleared the earlier text and kept its own (SF_ClearText).' }, [o('ck_back', 'Back', 'clearing')])
  g.act('c_wipe', 'Clear the text', [{ op: 'clearText' }], 'c_after')
  g.say('c_after', { title: 'After the Action', text: 'Test 98 (d): the Action cleared everything (SF_ClearText all), the option you picked too; this page started empty.' }, [o('ca_back', 'Back', 'clearing')])
  g.say('c_pic', { title: 'Picture clears', visual: vis('edi_98_fresh'), text: 'Test 98 (d): the picture\'s own "clear the text" (Visuals page): earlier text gone, this paragraph kept.' }, [o('cp_back', 'Back', 'clearing')])

  // (e) option tools
  g.say('tools', { title: 'Option tools', visual: vis('edi_97_home'), clearText: true, text: 'Test 98 (e): option colours, pictures in tooltips, a slider, a prompt, a long list in pages.' }, [
    o('t_colours', 'Option colours', 'colours'), o('t_tips', 'Pictures in tooltips', 'tips'), o('t_slider', 'A slider', 'slider'), o('t_prompt', 'Another prompt', 'prompt'), o('t_pages', 'A long list in pages', 'crates'),
    o('tools_back', 'Back to the hub', 'hub', { shortcut: 'ESC' })])
  g.say('colours', { title: 'Colours', text: 'Test 98 (e): the options in their colours (vanilla SetOptionColor). Each comes back here.' }, [
    o('col_gray', 'An aside (gray)', 'colours', { color: 'gray' }), o('col_bad', 'A threat (bad)', 'colours', { color: 'bad' }), o('col_good', 'A friendly offer (good)', 'colours', { color: 'good' }),
    o('col_own', 'A colour of your own', 'colours', { color: '120,200,255,255' }), o('col_back', 'Back', 'tools', { shortcut: 'ESC' })])
  g.say('tips', { title: 'Tooltips', text: 'Test 98 (e): hover each option: a picture in its tooltip, two after the tooltip\'s own text.' }, [
    o('tip_item', 'Hover, an item\'s icon after the text', 'tips', { tooltip: 'Supplies keep the fleet running.', picture: { image: 'item:supplies' } }),
    o('tip_person', 'Hover, the broker\'s portrait', 'tips', { picture: { image: 'person:edi_broker' } }),
    o('tip_ship', 'Hover, a ship after the text', 'tips', { tooltip: 'A Hound, fast and cheap.', picture: { image: 'ship:hound_Standard', width: 120 } }),
    o('tip_visual', 'Hover, an animated visual', 'tips', { picture: { image: 'edi_97_radar', width: 160 } }),
    o('tip_image', 'Hover, an illustration', 'tips', { picture: { image: 'illustrations:space_bar', width: 240 } }),
    o('tips_back', 'Back', 'tools', { shortcut: 'ESC' })])
  g.say('slider', { title: 'Slider', text: 'Test 98 (e): how many crew go down? Set the slider, then send them.', selectors: [{ key: '$global.edi_98_crew', text: 'Crew', min: 1, max: 20, before: 'send' }] }, [
    o('send', 'Send them', 'sent'), o('slider_back', 'Back', 'tools', { shortcut: 'ESC' })])
  g.nodes.push({ id: 'sent', type: 'branch', x: 600, y: 2400, title: 'How many?', cases: [{ id: 'big', label: '10 or more', conditions: ['$global.edi_98_crew >= 10'] }] })
  g.e('sent', 'big', 'team_big').e('sent', 'else', 'team_small')
  g.say('team_big', { title: 'A big team', text: 'Test 98 (e): $global.edi_98_crew crew go down: a big team (10 or more).', highlights: ['$global.edi_98_crew'] }, [o('big_back', 'Back', 'slider')])
  g.say('team_small', { title: 'A small team', text: 'Test 98 (e): $global.edi_98_crew crew go down: a small team (under 10).', highlights: ['$global.edi_98_crew'] }, [o('small_back', 'Back', 'slider')])
  g.say('prompt', { title: 'Prompt', prompt: 'Your answer is...', text: 'Test 98 (e): the line above the options says "Your answer is..." here; the next node has the game\'s again.' }, [o('pr_yes', 'Yes', 'prompt_after'), o('pr_no', 'No', 'prompt_after')])
  g.say('prompt_after', { title: 'After the prompt', text: 'Test 98 (e): "You decide to..." again above the options.' }, [o('pa_back', 'Back', 'tools')])
  g.say('crates', { title: 'Crates', text: 'Test 98 (e): nine crates, three a page, Back on every page (Esc picks it).' },
    [...Array.from({ length: 9 }, (_, i) => o(`crate${i + 1}`, `Crate ${i + 1}`, 'crate_open')), o('crates_back', 'Back', 'tools', { shortcut: 'ESC' })])
  ;(g.nodes[g.nodes.length - 1] as DialogNode).pages = { perPage: 3, always: ['crates_back'] }
  g.say('crate_open', { title: 'Opened', text: 'Test 98 (e): you open a crate. It is empty.' }, [o('co_back', 'Back to the crates', 'crates')])

  // (f) a visual shown again: kept (its layer swap stays), or started over
  g.say('again', { title: 'Again', visual: vis('edi_97_bar'), clearText: true, text: 'Test 98 (f): the bar. Send the officer away, then show the bar again: it is kept (she stays away); started over, she is back.' }, [
    o('ag_away', 'The officer steps away', 'ag_away'), o('again_back', 'Back to the hub', 'hub', { shortcut: 'ESC' })])
  g.say('ag_away', { title: 'Away', text: 'Test 98 (f): she steps away (a layer hidden).', displays: [{ kind: 'layer', visual: 'edi_97_bar', layer: 'officer', to: 'hide', seconds: 0.5 }] }, [
    o('ag_kept', 'Show the bar again (kept, she stays away)', 'ag_kept'), o('ag_fresh', 'Show the bar afresh (she is back)', 'ag_fresh')])
  g.say('ag_kept', { title: 'Kept', visual: vis('edi_97_bar'), text: 'Test 98 (f): SF_Visual edi_97_bar again: it was on screen, so it is kept and she is still away.' }, [o('agk_back', 'Back', 'again')])
  g.say('ag_fresh', { title: 'Afresh', visual: vis('edi_97_bar'), restartVisual: true, text: 'Test 98 (f): SF_Visual edi_97_bar restart: built afresh, so she is back.' }, [o('agf_back', 'Back', 'again')])

  // (g) the comm and bar tests: a flag the other two conversations need
  g.say('market', { title: 'Comm and bar', text: 'Test 98 (g): turn on two more tests: an option in any person\'s comm menu, and a stranger in any bar (at UAF\'s markets too). Each sets a layout and a prompt; leaving must give the comm or the bar back as its mod made it.' }, [
    o('m_on', 'Turn them on', 'm_set'), o('m_off', 'Turn them off', 'm_unset'), o('market_back', 'Back to the hub', 'hub', { shortcut: 'ESC' })])
  g.act('m_set', 'On', [{ op: 'set', key: ON, value: 'true' }], 'm_done')
  g.act('m_unset', 'Off', [{ op: 'unset', key: ON }], 'm_done')
  g.say('m_done', { title: 'Done', text: 'Test 98 (g): done.' }, [o('md_back', 'Back to the hub', 'hub')])
  q.nodes = g.nodes
  q.edges = g.edges
  return q
}

/** (g) an option in any person's comm menu: a focus layout with a font, static and a prompt; back to their menu. */
export function comm98(): QuestPlan {
  const q = newQuest(COMM98, 'Test 98 - a layout in a comm', 'dialog')
  q.start = { kind: 'option', trigger: 'PopulateOptions', conditions: ['$isPerson', ON], optionText: 'Test 98 - a layout in this comm' }
  const g = new G()
  g.e('start', 'next', 'm1')
  g.say('m1', { title: 'Focus', layout: { preset: 'focus', font: 'victor', static: true }, prompt: 'Over the comm, you...',
    text: 'Test 98 (g) comm: the text in the middle in the Victor font, the static, and "Over the comm, you..." above the options.' }, [
    o('m_more', 'Go on', 'm2'), o('m_back', 'Back to their menu', 'menu', { shortcut: 'ESC' })])
  g.say('m2', { title: 'Cinema', layout: { preset: 'cinema' }, clearText: true, text: 'Test 98 (g) comm: a cinema band now. Back gives the comm menu back with the game\'s layout, font and prompt.' }, [o('m2_back', 'Back to their menu', 'menu', { shortcut: 'ESC' })])
  g.link('menu', 'menu')
  q.nodes = g.nodes
  q.edges = g.edges
  return q
}

/** (g) a stranger in any bar: a banner and a wide layout, a prompt; back to the bar. */
export function bar98(): QuestPlan {
  const q = newQuest(BAR98, 'Test 98 - a layout in a bar', 'dialog')
  q.start = { kind: 'barScene', conditions: [ON], optionText: 'Test 98 - a stranger with a layout', blurb: 'A stranger at the bar waves you over (Test 98).', probability: 1, once: 'none' }
  const g = new G()
  g.e('start', 'next', 'b1')
  g.say('b1', { title: 'Banner', visual: vis('edi_98_banner'), prompt: 'At the bar, you...', text: 'Test 98 (g) bar: a banner over the bar, and "At the bar, you..." above the options.' }, [
    o('b_closer', 'Look closer', 'b2'), o('b_leave', 'Back to the bar', 'bar', { shortcut: 'ESC' })])
  g.say('b2', { title: 'Wide', visual: { kind: 'hide' }, layout: { preset: 'wide' }, clearText: true, text: 'Test 98 (g) bar: the text across, no picture. Back gives the bar back with its own picture, layout and prompt.' }, [o('b2_leave', 'Back to the bar', 'bar', { shortcut: 'ESC' })])
  g.link('bar', 'bar')
  q.nodes = g.nodes
  q.edges = g.edges
  return q
}

/** Adds the #98 content to the scratchpad's model (replacing an earlier copy of it). */
export function addTest98(m: ModModel): string[] {
  m.visuals = [...(m.visuals ?? []).filter((v) => !v.id.startsWith('edi_98_')), ...visuals98()]
  m.quests = [...m.quests.filter((q) => ![QUEST98, COMM98, BAR98].includes(q.id)), quest98(), comm98(), bar98()]
  return [`${visuals98().length} visuals edi_98_*`, `conversation ${QUEST98} at Waypoint 67`, `${COMM98}: an option in any comm (once turned on)`, `${BAR98}: a bar scene in any bar (once turned on)`]
}
