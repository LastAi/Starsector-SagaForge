<script lang="ts">
  import ConditionsEditor from './ConditionsEditor.svelte'
  import { tokenField } from '../state/tokens.svelte'
  import TokenButton from '../tokens/TokenButton.svelte'
  /** Inspector for a Dialog node: speaker, visual, text, displays and its options (PLAN.md §4.3, §4.9). */
  import RefButton from '../ui/RefButton.svelte'
  import { fullName } from '../../../shared/personname'
  import type { DialogNode, Display, OptionDef, QuestPlan, Visual } from '../../../shared/model'
  import { nextVariationToken, newPhrase, uniqueId } from '../../../shared/quest'
  import { app } from '../state/app.svelte'
  import { project } from '../state/project.svelte'
  import { editNode, conditionTemplates, bountyChoices } from './edit'
  import LinesInput from './LinesInput.svelte'
  import PhraseEditor from './PhraseEditor.svelte'
  import IdInput from '../ui/IdInput.svelte'
  import Field from '../ui/Field.svelte'
  import ModsCond from '../ui/ModsCond.svelte'
  import { condText } from '../../../shared/modlist'
  import { mods } from '../state/mods.svelte'
  import { chooseImages } from '../state/imagepicker.svelte'
  import ImageRefInput from '../visuals/ImageRefInput.svelte'
  import CardsEditor from './CardsEditor.svelte'
  import RefThumb from '../visuals/RefThumb.svelte'
  import { formatPlace, frameSize, pickOf } from '../../../shared/visuals'
  import { pagePlan, pagesDefault } from '../../../shared/export/questrules'
  import { badWords, changesTextWidth, hidesPicture, LAYOUT_FONTS, LAYOUT_PRESETS, layoutLines, optionRoom, PROMPT_DEFAULT } from '../../../shared/layouts'
  import type { NodeLayout, SelectorDef } from '../../../shared/model'
  import { anyVisual, sharedVisuals } from '../state/shared.svelte'

  interface Props { quest: QuestPlan; node: DialogNode }
  let { quest, node }: Props = $props()
  const qid = $derived(quest.id)
  const nid = $derived(node.id)
  const ed = (fn: (n: DialogNode) => void) => editNode<DialogNode>(qid, nid, fn)
  const m = $derived(project.m!)
  const people = $derived([...m.people.map((p) => ({ id: p.id, name: fullName(p.name) })), ...(app.index?.people ?? [])])
  const factions = $derived([...m.factions.filter((f) => f.kind === 'addition').map((f) => f.id), ...(app.index?.factions.map((f) => f.id) ?? [])])
  /** #60: the pickers' faction options keep their source (the mod's own have none: always shown). */
  const factionOpts = $derived([...m.factions.filter((f) => f.kind === 'addition').map((f) => ({ id: f.id })), ...(app.index?.factions.map((f) => ({ id: f.id, definedBy: f.definedBy })) ?? [])])
  const templates = $derived(conditionTemplates(quest, factions, m.quests, bountyChoices(quest)))
  const items = $derived([...m.items.map((i) => ({ id: i.id, name: i.name })), ...(app.index?.items ?? [])])
  const illus = $derived([...Object.keys(m.project.illustrations ?? {}).map((k) => ({ id: k, name: 'this mod' })), ...(app.index?.illustrations.filter((i) => i.category === 'illustrations').map((i) => ({ id: i.key, name: i.path, definedBy: i.definedBy })) ?? [])])

  let textArea = $state<HTMLTextAreaElement | null>(null)
  let text = $state('')
  $effect(() => { text = node.text })
  const commitText = () => { if (text !== node.text) { const t = text; ed((n) => { n.text = t }) } }
  function insertToken(tok: string) {
    const ta = textArea
    const at = ta ? ta.selectionStart : text.length
    text = text.slice(0, at) + tok + text.slice(ta ? ta.selectionEnd : at)
    commitText()
  }
  function addVariation() {
    const tok = nextVariationToken(quest, node)
    insertToken(tok)
    ed((n) => { n.phrases.push(newPhrase(tok, `node:${qid}/${nid}`)) })
  }

  const VISUALS: { kind: Visual['kind']; label: string }[] = [
    { kind: 'keep', label: 'Keep the current visual' }, { kind: 'person', label: 'Person (speaker)' }, { kind: 'illustration', label: 'Illustration' },
    { kind: 'planet', label: 'Large planet / planet info' }, { kind: 'mapMarker', label: 'Map marker' }, { kind: 'fleets', label: 'Both fleets (SagaLib)' },
    { kind: 'ship', label: 'One ship (SagaLib)' }, { kind: 'visual', label: 'A visual (SagaLib, Visuals page)' }, { kind: 'save', label: 'Save the visual' }, { kind: 'restore', label: 'Restore the saved visual' }, { kind: 'hide', label: 'Hide the visual' }
  ]
  function setVisual(kind: Visual['kind']) {
    ed((n) => {
      switch (kind) {
        case 'person': n.visual = { kind, person: n.speaker || (quest.start.kind === 'contact' ? quest.start.person : '') }; break
        case 'illustration': n.visual = { kind, category: 'illustrations', key: '' }; break
        case 'planet': n.visual = { kind, entity: '' }; break
        case 'mapMarker': n.visual = { kind, entity: '' }; break
        case 'fleets': n.visual = { kind, encounter: '' }; break
        case 'ship': n.visual = { kind, variant: '' }; break
        case 'visual': n.visual = { kind, visual: visualOpts[0]?.id ?? '' }; break
        default: n.visual = { kind } as Visual
      }
    })
  }

  /** Choose an illustration by picture (by its key), or import one (cropped and resized to 480×300) (R28). */
  async function addIllustration() {
    const [key] = await chooseImages('illustration', { current: node.visual.kind === 'illustration' ? node.visual.key : undefined })
    if (key) ed((n) => { if (n.visual.kind === 'illustration') n.visual.key = key })
  }
  /** #67 U4: the picture for a female player character. */
  async function addFemaleIllustration() {
    const [key] = await chooseImages('illustration', { current: node.visual.kind === 'illustration' ? node.visual.female?.key : undefined })
    if (key) ed((n) => { if (n.visual.kind === 'illustration') n.visual.female = { category: 'illustrations', key } })
  }

  const DISPLAYS: { kind: Display['kind']; label: string; lib?: boolean }[] = [
    { kind: 'credits', label: 'Credits gained / lost' }, { kind: 'commodity', label: 'Commodity gained / lost' }, { kind: 'specialItem', label: 'Special item' },
    { kind: 'weapon', label: 'Weapon' }, { kind: 'fighter', label: 'Fighter LPC' }, { kind: 'ship', label: 'Ship gained / lost', lib: true },
    { kind: 'storyPoints', label: 'Story points' }, { kind: 'xp', label: 'Experience' }, { kind: 'rep', label: 'Reputation change' },
    { kind: 'text', label: 'Extra paragraph (color, small)' }, { kind: 'cost', label: 'Cost panel' }, { kind: 'capacity', label: 'Remaining capacity' },
    { kind: 'image', label: 'Inline image', lib: true }, { kind: 'faction', label: 'Faction callout', lib: true }, { kind: 'shipList', label: 'Ship list', lib: true },
    { kind: 'cargo', label: 'Cargo grid', lib: true }, { kind: 'heading', label: 'Section heading', lib: true }, { kind: 'skills', label: 'Skill panel', lib: true },
    { kind: 'sound', label: 'Sound' }, { kind: 'music', label: 'Music' },
    // #97 (SagaLib 1.5): the mod's visuals
    { kind: 'visual', label: 'Visual in the text', lib: true }, { kind: 'layer', label: 'Swap a layer of a visual', lib: true }, { kind: 'focus', label: 'Move the focus of a visual', lib: true }
  ]
  const DISPLAY_HELP: Record<Display['kind'], string> = {
    credits: 'Amount: positive gives credits, negative takes them. Shows "Gained/Lost … credits".',
    commodity: 'Item and quantity (negative = lost). Changes the cargo and shows a "Gained" line.',
    specialItem: 'Special item and quantity (negative = lost). Changes the cargo and shows a "Gained" line.',
    weapon: 'Weapon id and quantity put in the cargo, with a "Gained" line.',
    fighter: 'Fighter wing (LPC) id and quantity put in the cargo, with a "Gained" line.',
    ship: 'A ship variant added to (or, with lost, removed from) the player\'s fleet.',
    storyPoints: 'Story points given (negative: spent), with the "Gained" line.',
    xp: 'Experience points given, with the "Gained" line.',
    rep: 'Faction and points (5 = +5). Changes the relation and shows the change.',
    text: 'An extra paragraph in gray (small: in the smaller font), for notes under the main text.',
    cost: 'A panel listing what something costs, as vanilla shows before a purchase. Shows only; nothing is taken.',
    capacity: 'Shows the fleet\'s free cargo, fuel and crew room.',
    image: 'A registered picture drawn inside the text column.',
    faction: 'The faction\'s flag and name in a box, as vanilla introduces a faction.',
    shipList: 'A row of ship pictures (variants), e.g. a fleet on offer.',
    cargo: 'A grid of item icons with quantities.',
    heading: 'A section heading line across the text column.',
    skills: 'A person\'s skills panel.',
    sound: 'Plays a sound once (a UI or ambience sound id).',
    music: 'Switches the music to this track while the dialog is open.',
    visual: 'One of the mod\'s visuals drawn in the text (SF_Show visual): it scrolls with the text; a wide one is scaled down to the text\'s width.',
    layer: 'Changes one layer of a visual shown now (SF_Layer), cross-faded: to another picture or visual, hidden, shown, or back as made. Showing the visual again starts from its definition.',
    focus: 'Moves the depth-of-field focus of a visual shown now (SF_Focus), gliding over the seconds: to a layer, the background, a depth, the mouse (its follow points) or off.'
  }
  function addDisplay(kind: Display['kind']) {
    const d: Record<Display['kind'], Display> = {
      credits: { kind: 'credits', amount: 1000 }, commodity: { kind: 'commodity', item: '', qty: 1 }, specialItem: { kind: 'specialItem', item: '', qty: 1 },
      weapon: { kind: 'weapon', id: '', qty: 1 }, fighter: { kind: 'fighter', id: '', qty: 1 }, ship: { kind: 'ship', variant: '' }, storyPoints: { kind: 'storyPoints', amount: 1 },
      xp: { kind: 'xp', amount: 1000 }, rep: { kind: 'rep', faction: factions[0] ?? '', amount: 5 }, text: { kind: 'text', text: '', small: true, color: 'textGrayColor' },
      cost: { kind: 'cost', items: [{ item: 'supplies', qty: 10 }] }, capacity: { kind: 'capacity' }, image: { kind: 'image', category: 'illustrations', key: '' },
      faction: { kind: 'faction', faction: factions[0] ?? '' }, shipList: { kind: 'shipList', variants: [] }, cargo: { kind: 'cargo', items: [] }, heading: { kind: 'heading', text: '' },
      skills: { kind: 'skills', person: '' }, sound: { kind: 'sound', id: '' }, music: { kind: 'music', id: '' },
      visual: { kind: 'visual', visual: visualOpts.find((v) => v.format === 'strip')?.id ?? visualOpts[0]?.id ?? '' },
      layer: { kind: 'layer', visual: shownVisual, layer: anyVisual(shownVisual)?.layers?.find((l) => l.id)?.id ?? '', to: 'hide' },
      focus: { kind: 'focus', visual: shownVisual, target: 'mouse' }
    }
    ed((n) => { n.displays.push(d[kind]) })
  }
  /** #97: the mod's visuals for the pickers, and the one this node shows (the default for layer and focus displays). */
  const visualOpts = $derived([
    ...(m.visuals ?? []).filter((v) => !v.inactive).map((v) => ({ id: v.id, name: `${v.name || v.id} (${pickOf(v)?.label ?? v.format ?? 'standard'})`, format: v.format })),
    // shared plugins: another mod's visual, shown as it is (that mod goes in Saga › Mods)
    ...sharedVisuals().map((x) => ({ id: x.def.id, name: `${x.def.name || x.def.id} (${pickOf(x.def)?.label ?? x.def.format ?? 'standard'}) · from ${x.fromName}`, format: x.def.format }))
  ])
  const shownVisual = $derived(node.visual.kind === 'visual' ? node.visual.visual : (visualOpts[0]?.id ?? ''))
  const layerOpts = (vid: string) => (anyVisual(vid)?.layers ?? []).filter((l) => l.id).map((l) => ({ id: l.id!, name: `depth ${l.parallax ?? 0}` }))
  const focusOpts = (vid: string) => [{ id: 'mouse', name: 'the mouse (its follow points)' }, { id: 'off', name: 'off (fades out)' }, { id: 'background', name: 'the background' }, ...layerOpts(vid)]
  const paraCount = $derived(Math.max(1, node.text.split(/\n\s*\n/).filter((p) => p.trim()).length))

  /** Every option id in the quest: the export names options per quest (<quest>_<option>), so they must differ across dialogs. */
  const questOptionIds = () => quest.nodes.flatMap((n) => (n.type === 'dialog' ? n.options.map((o) => o.id) : []))
  function addOption() {
    ed((n) => { n.options.push({ id: uniqueId('option', questOptionIds()), text: 'New option' }) })
  }
  const edOpt = (oid: string, fn: (o: OptionDef) => void) => ed((n) => { const o = n.options.find((x) => x.id === oid); if (o) fn(o) })
  function renameOption(oid: string, to: string) {
    const t = to.trim().toLowerCase().replace(/[^a-z0-9_]+/g, '_')
    if (!t || t === oid) return
    if (questOptionIds().includes(t)) { app.error = `The option id "${t}" is already used in this quest: option ids are the quest's, so the game can tell the options apart.`; return }
    editNode<DialogNode>(qid, nid, (n, q) => {
      const o = n.options.find((x) => x.id === oid)
      if (o) o.id = t
      for (const e of q.edges) if (e.from === nid && e.handle === oid) e.handle = t
    })
    // keep its settings open under the new id (walk W4)
    if (openOpt === oid) openOpt = t
  }
  /**
   * A new option keeps its automatic id ("option", "option_2") until its text is first typed; then,
   * while nothing links from it yet, the id follows the text ("What's the catch?" → whats_the_catch).
   */
  function autoOptionId(oid: string, text: string) {
    if (!/^option(_\d+)?$/.test(oid) || quest.edges.some((e) => e.from === nid && e.handle === oid)) return
    const words = text.toLowerCase().replace(/['’]/g, '').replace(/[^a-z0-9]+/g, ' ').trim().split(' ').filter(Boolean).slice(0, 3)
    if (words.length) renameOption(oid, uniqueId(words.join('_'), questOptionIds().filter((x) => x !== oid)))
  }
  function moveOption(oid: string, d: number) {
    ed((n) => { const i = n.options.findIndex((o) => o.id === oid); const j = i + d; if (i < 0 || j < 0 || j >= n.options.length) return; const [o] = n.options.splice(i, 1); n.options.splice(j, 0, o) })
  }
  function removeOption(oid: string) {
    editNode<DialogNode>(qid, nid, (n, q) => { n.options = n.options.filter((o) => o.id !== oid); q.edges = q.edges.filter((e) => !(e.from === nid && e.handle === oid)) })
  }
  /** #98: the room the options and sliders take, counted in options (a slider about two). */
  const sels = (n: DialogNode) => n.options.length + 2 * (n.selectors?.length ?? 0)
  const target = (oid: string) => { const e = quest.edges.find((x) => x.from === nid && x.handle === oid); return e ? quest.nodes.find((x) => x.id === e.to) : undefined }
  // #98 (SagaLib 1.5): the stage layout, clearing, the prompt, sliders and the drawer
  const lay = $derived(node.layout)
  /** #98: the presentation lines this node writes (shown under the section). */
  const writes = $derived([...(node.clearText ? ['SF_ClearText'] : []), ...(lay && lay.preset !== 'keep' ? ['SF_Layout default'] : []), ...layoutLines(lay), ...(node.prompt?.trim() ? [`SetPromptText "${node.prompt.trim()}"`] : [])])
  const setLayout = (fn: (l: NodeLayout) => void) => ed((n) => { const l: NodeLayout = n.layout ?? { preset: 'keep' }; fn(l); n.layout = l.preset === 'keep' && !l.font && !l.static ? undefined : l })
  const bannerShown = $derived(node.visual.kind === 'visual' && anyVisual(node.visual.visual)?.format === 'banner')
  const layoutWarn = $derived([
    ...(hidesPicture(lay) && node.visual.kind !== 'keep' && node.visual.kind !== 'none' && node.visual.kind !== 'hide' ? ['This layout hides the picture, so the node\'s picture won\'t show.'] : []),
    ...(bannerShown && lay && lay.preset !== 'keep' ? ['A banner sets its own layout (the text under it): a preset or custom size here replaces it. Use "Keep" with a banner, or set where the text goes on the visual (Visuals page › text under the banner).'] : []),
    ...(badWords(lay).length ? [`SF_Layout can't read ${badWords(lay).map((w) => `"${w}"`).join(', ')}: use numbers or the words more200, less50, x1.5, base, same (a + or = would stop the game loading the rules).`] : [])
  ])
  const SEL_COLOURS = ['buttonText', 'textFriendColor', 'textEnemyColor', 'textGrayColor']
  const edSel = (i: number, fn: (x: SelectorDef) => void) => ed((n) => { const x = n.selectors?.[i]; if (x) fn(x) })
  const OPTION_COLOURS: { id: string; label: string }[] = [{ id: '', label: 'the game\'s' }, { id: 'gray', label: 'gray (an aside, ask-about)' }, { id: 'bad', label: 'bad (a threat, red)' }, { id: 'good', label: 'good (a friendly offer, green)' }, { id: 'highlight', label: 'highlight (yellow)' }]
  const hex = (c: string | undefined) => { const n = (c ?? '').split(',').map(Number); return n.length === 4 && n.every(Number.isFinite) ? '#' + n.slice(0, 3).map((x) => Math.max(0, Math.min(255, x)).toString(16).padStart(2, '0')).join('') : '#78c8ff' }
  const rgba = (h: string) => { const v = parseInt(h.slice(1), 16); return `${(v >> 16) & 255},${(v >> 8) & 255},${v & 255},255` }
  const room = $derived(optionRoom(lay))
  const drawerCount = $derived(node.options.filter((o) => o.drawer).length)

  let openOpt = $state<string | null>(app.smokeModal?.startsWith('opt=') ? app.smokeModal.slice(4) : null)
  // screenshot mode: scroll the inspector to the options ("opt=<id>") or the displays ("displays")
  if (app.smokeModal?.startsWith('opt=') || app.smokeModal === 'displays' || app.smokeModal === 'cards') {
    const sel = app.smokeModal === 'displays' ? '.disp' : app.smokeModal === 'cards' ? '.cards-sect' : '.opts'
    setTimeout(() => document.querySelector(sel)?.scrollIntoView({ block: 'start' }), 1200)
  }
  // screenshot mode (the user guide): "sect=<words>" scrolls to the inspector section whose title starts with them
  if (app.smokeModal?.startsWith('sect=')) {
    const want = app.smokeModal.slice(5).toLowerCase()
    setTimeout(() => [...document.querySelectorAll('.sect')].find((e) => (e as HTMLElement).innerText.trim().toLowerCase().startsWith(want))?.scrollIntoView({ block: 'start' }), 1200)
  }
</script>

<div class="grid2">
  <Field label="Title" for="dn-title" help="Names the node on the chart. Not shown in game.">
    <input id="dn-title" type="text" value={node.title ?? ''} onchange={(e) => { const v = e.currentTarget.value; ed((n) => { n.title = v }) }} placeholder="e.g. Offer" />
  </Field>
  <Field label="Speaker" help="Who is talking, for the Person visual and the People page's Used by list. Empty: the narrator, or whoever the dialog already shows.">
    <IdInput value={node.speaker ?? ''} options={people} strict placeholder="(none)" onCommit={(v) => ed((n) => { n.speaker = v || undefined; if (n.visual.kind === 'person' && v) n.visual.person = v })} />
  </Field>
  <Field label="Visual" ref="quests-visuals" for="dn-vis" help="What the right half of the dialog shows while this text is on screen. Keep leaves the previous picture.">
    <select id="dn-vis" value={node.visual.kind === 'none' ? 'keep' : node.visual.kind} onchange={(e) => setVisual(e.currentTarget.value as Visual['kind'])}>
      {#each VISUALS as v (v.kind)}<option value={v.kind}>{v.label}</option>{/each}
    </select>
  </Field>
  {#if node.visual.kind === 'person'}
    {@const v = node.visual}
    <Field label="Person" help="Their portrait, name, rank and faction appear on the right.">
      <IdInput value={v.person} options={people} strict onCommit={(x) => ed((n) => { if (n.visual.kind === 'person') n.visual.person = x })} />
    </Field>
    <Field label="2nd / 3rd" help="Optional smaller portraits beside the first person, for a conversation with several people.">
      <span class="row"><IdInput value={v.second ?? ''} options={people} placeholder="second person" onCommit={(x) => ed((n) => { if (n.visual.kind === 'person') n.visual.second = x || undefined })} /><IdInput value={v.third ?? ''} options={people} placeholder="third" onCommit={(x) => ed((n) => { if (n.visual.kind === 'person') n.visual.third = x || undefined })} /></span>
    </Field>
  {:else if node.visual.kind === 'illustration'}
    <Field label="Illustration" help="A picture registered in settings.json (vanilla's, another mod's, or your own: about 480×300). Choose… picks one by its picture, or imports your own (cropped and resized; registered on Export).">
      <IdInput value={node.visual.key} options={illus} strict onCommit={(x) => ed((n) => { if (n.visual.kind === 'illustration') n.visual.key = x })} />
      <button class="mini self" onclick={addIllustration} title="Choose by picture, or import your own (cropped and resized to 480×300)">Choose…</button>
    </Field>
    <!-- #67 U4 (task #81): another picture for a female player character -->
    <Field label="Female player" help="Optional: the picture shown instead when the player character is female (e.g. a scene with the player's figure in it). Empty: everyone sees the one above. Plain rules (no SagaLib); try it in the preview with Test context › Player is.">
      <IdInput value={node.visual.female?.key ?? ''} options={illus} strict onCommit={(x) => ed((n) => { if (n.visual.kind === 'illustration') n.visual.female = x ? { category: 'illustrations', key: x } : undefined })} />
      <button class="mini self" onclick={addFemaleIllustration} title="Choose by picture, or import your own (cropped and resized to 480×300)">Choose…</button>
    </Field>
  {:else if node.visual.kind === 'planet' || node.visual.kind === 'mapMarker'}
    <Field label="Entity" help={node.visual.kind === 'planet' ? 'The planet to show large (the place the dialog is at, if empty).' : 'The entity the small map centres on, with a marker.'}>
      <input type="text" class="mono" value={node.visual.entity} onchange={(e) => { const x = e.currentTarget.value; ed((n) => { if (n.visual.kind === 'planet' || n.visual.kind === 'mapMarker') n.visual.entity = x }) }} />
      {#if node.visual.kind === 'planet'}<label class="chk"><input type="checkbox" checked={!!node.visual.info} onchange={(e) => { const x = e.currentTarget.checked; ed((n) => { if (n.visual.kind === 'planet') n.visual.info = x }) }} /> planet info panel (SagaLib)</label>{/if}
    </Field>
  {:else if node.visual.kind === 'fleets'}
    <Field label="Encounter" help="Shows the player's fleet and this encounter's fleet, as at the start of a battle.">
      <IdInput value={node.visual.encounter} options={m.encounters.map((e) => ({ id: e.id, name: e.name }))} onCommit={(x) => ed((n) => { if (n.visual.kind === 'fleets') n.visual.encounter = x })} />
    </Field>
  {:else if node.visual.kind === 'visual'}
    {@const vd = anyVisual(node.visual.visual)}
    <Field label="Visual" help="One of the mod's visuals (Visuals page): SF_Visual shows it where its format goes; a banner moves the text down, a strip goes in the text. The next picture of any kind replaces it.">
      <IdInput value={node.visual.visual} options={visualOpts} strict onCommit={(x) => ed((n) => { if (n.visual.kind === 'visual') n.visual.visual = x })} />
      <button class="mini self" disabled={!vd} onclick={() => app.go('visuals', vd?.id ?? null)} title="Open it on the Visuals page">Edit…</button>
    </Field>
    {#if vd}<div class="f-help vis">{pickOf(vd)?.label ?? vd.format ?? 'standard'}, {frameSize(vd).join(' × ')}{formatPlace(vd.format) === 'banner' ? ': across the top, the text moves down' : formatPlace(vd.format) === 'text' ? ': in the text' : ''}{vd.layers?.length ? `; ${vd.layers.length} layer${vd.layers.length === 1 ? '' : 's'}` : ''}{vd.depthOfField ? '; depth of field' : ''}.{(vd.widenText || vd.bannerText === 'wide' || vd.bannerText === 'right') ? " It changes the text's width: the export writes this node's text after it (AddText), so it wraps at the new width." : ''}</div>{/if}
  {:else if node.visual.kind === 'ship'}
    <Field label="Variant" help="A ship variant id (e.g. hammerhead_Balanced) to show on its own.">
      <IdInput value={node.visual.variant} options={app.index?.variants ?? []} onCommit={(x) => ed((n) => { if (n.visual.kind === 'ship') n.visual.variant = x })} />
    </Field>
  {/if}
</div>

<!-- #98 (S2, SagaLib 1.5): how the dialog is laid out for this node -->
<div class="sect">Presentation <span class="muted">layout, font, clearing</span><RefButton ref="quests-presentation" title="Layouts, clearing and the option tools: opens the reference" /></div>
<div class="grid2">
  <Field label="Layout" for="dn-lay" help="The stage layout while this node shows (SF_Layout). Keep: whatever is in force (a new picture that sets no layout puts the game's back). Presets are whole layouts, so they can follow each other. The export puts the game's layout back before the conversation hands the dialog back (the menu, the bar, other content).">
    <select id="dn-lay" value={lay?.preset ?? 'keep'} onchange={(e) => { const v = e.currentTarget.value as NodeLayout['preset']; setLayout((l) => { l.preset = v; if (v === 'custom') l.text = l.text ?? { w: 'more200', h: 'base' }; else { delete l.text; delete l.picture } }) }}>
      {#each LAYOUT_PRESETS as p (p.id)}<option value={p.id}>{p.label}</option>{/each}
    </select>
  </Field>
  {#if lay?.preset && lay.preset !== 'keep'}<div class="f-help vis">{LAYOUT_PRESETS.find((p) => p.id === lay.preset)?.help}</div>{/if}
  {#if lay?.preset === 'custom'}
    <Field label="Text panel" help="Width and height, then (optional) the x / y offset, in the words SF_Layout reads: a number (600), more200 / less50 (against the game's default), x1.5, base (the default), same (as now). Without an x the panel stays centred where the default was (in game a wider panel grows to the left); a positive y moves it up.">
      <span class="row lay">{#each [['w', 'width'], ['h', 'height'], ['x', 'x offset'], ['y', 'y offset']] as [k, label] (k)}<input type="text" class="mono" placeholder={k === 'w' || k === 'h' ? 'base' : '(centred)'} title={label} value={lay.text?.[k as 'w'] ?? ''} onchange={(e) => { const v = e.currentTarget.value.trim(); setLayout((l) => { l.text = { ...(l.text ?? {}), [k]: v || undefined } }) }} />{/each}</span>
    </Field>
    <Field label="Picture" help="Hide the picture column (its room stays empty unless the text is made wider into it).">
      <label class="chk"><input type="checkbox" checked={lay.picture === 'hide'} onchange={(e) => { const c = e.currentTarget.checked; setLayout((l) => { if (c) l.picture = 'hide'; else delete l.picture }) }} /> hide the picture</label>
    </Field>
  {/if}
  <Field label="Font" help="The text panel's font for the text that follows (SF_Layout font): machine voices, signage, logs. The node's text is then written after it. The game's font comes back with its layout.">
    <select value={lay?.font ?? ''} onchange={(e) => { const v = e.currentTarget.value as NodeLayout['font'] | ''; setLayout((l) => { if (v) l.font = v; else delete l.font }) }}><option value="">the game's</option>{#each LAYOUT_FONTS as f (f.id)}<option value={f.id}>{f.label}</option>{/each}</select>
  </Field>
  <Field label="Effects" help="Comm static: vanilla's comm-link flicker once, for a bad signal or a hail (SF_Layout static).">
    <label class="chk"><input type="checkbox" checked={!!lay?.static} onchange={(e) => { const c = e.currentTarget.checked; setLayout((l) => { if (c) l.static = true; else delete l.static }) }} /> comm static</label>
  </Field>
  <Field label="Clear" help="Clears the earlier text when this node shows, for a fresh page (SagaLib SF_ClearText; vanilla's ClearText would leave the text panel at its first size under a layout). The node's own text stays. Useful when leaving a wide layout for a narrower one: wide paragraphs above are cut off at the new width.">
    <label class="chk"><input type="checkbox" checked={!!node.clearText} onchange={(e) => { const c = e.currentTarget.checked; ed((n) => { if (c) n.clearText = true; else delete n.clearText }) }} /> clear earlier text</label>
  </Field>
  {#if node.visual.kind === 'visual'}
    <Field label="Visual again" help="A visual already on screen is kept when a node shows it again (a loop back here): its clock, swaps and gliding hands go on. Tick this to build it afresh instead, so its entrance plays again (SF_Visual … restart).">
      <label class="chk"><input type="checkbox" checked={!!node.restartVisual} onchange={(e) => { const c = e.currentTarget.checked; ed((n) => { if (c) n.restartVisual = true; else delete n.restartVisual }) }} /> start it over if it is on screen</label>
    </Field>
  {/if}
</div>
<div class="f-help">{changesTextWidth(lay) ? "This layout changes the text's width or font: the export writes the node's text after it (AddText), so it wraps at the new width. " : ''}Writes: {#if writes.length}<span class="mono">{writes.join(' · ')}</span>{:else}nothing here (the layout in force stays; the export may still put the game's layout back before a new picture or a way out){/if}</div>
{#each layoutWarn as w (w)}<div class="warn small">{w}</div>{/each}

<div class="sect">Text <span class="row">
  <TokenButton /><RefButton ref="rules-tokens" title="What each token becomes: opens the reference" />
  <button class="mini" onclick={addVariation} title="Wording that changes with the situation (an inline phrase)">+ variation</button>
</span></div>
<p class="f-help">The text the player reads on the left of the dialog. "Speech in quotes," narration in second person. A blank line starts a new paragraph; a line with only OR starts a random variant. Tokens such as $playerName are filled in by the game.</p>
<textarea bind:this={textArea} use:tokenField={{ label: 'the dialog text' }} rows="7" bind:value={text} onblur={commitText} spellcheck="true" placeholder={'e.g. "Find them, and the Compact pays 60,000 credits."'}></textarea>
{#if node.phrases.length}
  {#each node.phrases as p, i (p.token)}
    <PhraseEditor phrase={p} {templates} onChange={(np) => ed((n) => { n.phrases[i] = np })} onRemove={() => ed((n) => { n.phrases.splice(i, 1); n.text = n.text.split(p.token).join('') })} />
  {/each}
{/if}
<div class="grid2">
  <Field label="Highlights" for="dn-hl" help="Words or numbers in the text drawn in the highlight color (yellow), as vanilla marks names and sums. Separate them with |.">
    <input id="dn-hl" type="text" value={node.highlights.join(' | ')} placeholder="e.g. Kestrel belt | 60,000" onchange={(e) => { const v = e.currentTarget.value.split('|').map((s) => s.trim()).filter(Boolean); ed((n) => { n.highlights = v }) }} />
  </Field>
</div>

<!-- #67 U6: first-time and repeat text (a scene the player comes back to, e.g. with Back from a question) -->
<div class="sect">When you come back {#if !node.repeat}<button class="mini" onclick={() => ed((n) => { n.repeat = { text: '', scope: 'visit' } })} title="Show a shorter text when the player returns to this node; the text above becomes the first-time text">+ repeat text</button>{:else}<button class="mini" onclick={() => ed((n) => { delete n.repeat })}>Remove</button>{/if}</div>
{#if node.repeat}
  <p class="f-help">The text above is shown the first time; this one when the player comes back to this node (a question's Back, a loop), with the same options and displays. Keep the scene's long description for the first time and a short line here.</p>
  <Field label="Repeat text" for="dn-rt" help="What the player reads on a later visit to this node, instead of the text above.">
    <textarea id="dn-rt" use:tokenField={{ label: 'the repeat text' }} rows="3" value={node.repeat.text} spellcheck="true" placeholder={'e.g. Tyger watches you from her cushion, waiting.'} onchange={(e) => { const v = e.currentTarget.value; ed((n) => { if (n.repeat) n.repeat.text = v }) }}></textarea>
  </Field>
  <div class="grid2">
    <Field label="First time is" for="dn-rs" help="Per visit: the full text again the next time the player opens this dialog (nothing kept in the save). Once ever: the full text only once per playthrough (a saved flag).">
      <select id="dn-rs" value={node.repeat.scope} onchange={(e) => { const v = e.currentTarget.value as 'visit' | 'ever'; ed((n) => { if (n.repeat) n.repeat.scope = v }) }}>
        <option value="visit">once per visit</option><option value="ever">once ever</option>
      </select>
    </Field>
    <Field label="Repeat highlights" for="dn-rh" help="Words in the repeat text drawn in the highlight color. Separate them with |.">
      <input id="dn-rh" type="text" value={(node.repeat.highlights ?? []).join(' | ')} onchange={(e) => { const v = e.currentTarget.value.split('|').map((s) => s.trim()).filter(Boolean); ed((n) => { if (n.repeat) n.repeat.highlights = v.length ? v : undefined }) }} />
    </Field>
  </div>
{/if}

<div class="sect">Displays <select value="" onchange={(e) => { const v = e.currentTarget.value; e.currentTarget.value = ''; if (v) addDisplay(v as Display['kind']) }}><option value="">+ display…</option>{#each DISPLAYS as d (d.kind)}<option value={d.kind}>{d.label}{d.lib ? ' (SagaLib)' : ''}</option>{/each}</select></div>
<p class="f-help">Panels drawn in the text column after the text, or after a paragraph: "Gained" lines, costs, a faction callout… Gains and losses also change the player's cargo, credits or reputation.</p>
{#each node.displays as d, i (i)}
  <div class="disp">
    <span class="dk">{DISPLAYS.find((x) => x.kind === d.kind)?.label}</span>
    {#if d.kind === 'credits' || d.kind === 'storyPoints' || d.kind === 'xp'}
      <input type="number" value={d.amount} onchange={(e) => { const v = Number(e.currentTarget.value); ed((n) => { (n.displays[i] as { amount: number }).amount = v }) }} />
    {:else if d.kind === 'commodity' || d.kind === 'specialItem'}
      <IdInput value={d.item} options={items} strict width="140px" onCommit={(v) => ed((n) => { (n.displays[i] as { item: string }).item = v })} />
      <input type="number" value={d.qty} title="negative = lost" onchange={(e) => { const v = Number(e.currentTarget.value); ed((n) => { (n.displays[i] as { qty: number }).qty = v }) }} />
    {:else if d.kind === 'weapon' || d.kind === 'fighter'}
      <IdInput value={d.id} options={d.kind === 'weapon' ? app.index?.weapons ?? [] : app.index?.wings ?? []} width="140px" onCommit={(v) => ed((n) => { (n.displays[i] as { id: string }).id = v })} />
      <input type="number" value={d.qty} onchange={(e) => { const v = Number(e.currentTarget.value); ed((n) => { (n.displays[i] as { qty: number }).qty = v }) }} />
    {:else if d.kind === 'ship'}
      <input type="text" class="mono" value={d.variant} placeholder="variant id" onchange={(e) => { const v = e.currentTarget.value; ed((n) => { (n.displays[i] as { variant: string }).variant = v }) }} />
      <label class="chk"><input type="checkbox" checked={!!d.remove} onchange={(e) => { const v = e.currentTarget.checked; ed((n) => { (n.displays[i] as { remove?: boolean }).remove = v }) }} /> lost</label>
    {:else if d.kind === 'rep'}
      <!-- H6: a faction, a named person (AdjustRepPerson), or the person you are talking to -->
      <select title="Whose reputation" value={d.person === '$person' ? 'active' : d.person !== undefined ? 'person' : 'faction'} onchange={(e) => { const v = e.currentTarget.value; ed((n) => { const o = n.displays[i] as { faction?: string; person?: string }; if (v === 'faction') { delete o.person; o.faction = o.faction || factions[0] || '' } else { delete o.faction; o.person = v === 'active' ? '$person' : (m.people[0]?.id ?? '') } }) }}><option value="faction">faction</option><option value="person">person</option><option value="active">the person you're talking to</option></select>
      {#if d.person === undefined}<IdInput value={d.faction ?? ''} options={factionOpts} width="130px" placeholder="faction" onCommit={(v) => ed((n) => { (n.displays[i] as { faction?: string }).faction = v })} />
      {:else if d.person !== '$person'}<IdInput value={d.person} options={people} width="130px" placeholder="person id" onCommit={(v) => ed((n) => { (n.displays[i] as { person?: string }).person = v })} />{/if}
      <input type="number" value={d.amount} title="points (5 = +5)" onchange={(e) => { const v = Number(e.currentTarget.value); ed((n) => { (n.displays[i] as { amount: number }).amount = v }) }} />
    {:else if d.kind === 'text' || d.kind === 'heading'}
      <input type="text" use:tokenField={{ label: 'a display line' }} value={d.text} onchange={(e) => { const v = e.currentTarget.value; ed((n) => { (n.displays[i] as { text: string }).text = v }) }} />
      {#if d.kind === 'text'}<label class="chk"><input type="checkbox" checked={!!d.small} onchange={(e) => { const v = e.currentTarget.checked; ed((n) => { (n.displays[i] as { small?: boolean }).small = v }) }} /> small</label>{/if}
    {:else if d.kind === 'faction'}
      <IdInput value={d.faction} options={factionOpts} width="140px" onCommit={(v) => ed((n) => { (n.displays[i] as { faction: string }).faction = v })} />
    {:else if d.kind === 'image'}
      <IdInput value={d.key} options={illus} width="140px" onCommit={(v) => ed((n) => { (n.displays[i] as { key: string }).key = v })} />
    {:else if d.kind === 'visual'}
      <IdInput value={d.visual} options={visualOpts} strict width="200px" onCommit={(v) => ed((n) => { (n.displays[i] as { visual: string }).visual = v })} />
    {:else if d.kind === 'layer'}
      <IdInput value={d.visual} options={visualOpts} strict width="150px" placeholder="visual" onCommit={(v) => ed((n) => { (n.displays[i] as { visual: string }).visual = v })} />
      <IdInput value={d.layer} options={layerOpts(d.visual)} strict width="110px" placeholder="layer id" onCommit={(v) => ed((n) => { (n.displays[i] as { layer: string }).layer = v })} />
      <select title="What the layer becomes" value={['hide', 'show', 'reset'].includes(d.to) ? d.to : 'image'} onchange={(e) => { const v = e.currentTarget.value; ed((n) => { (n.displays[i] as { to: string }).to = v === 'image' ? '' : v }) }}><option value="hide">hidden</option><option value="show">shown</option><option value="reset">as made</option><option value="image">another picture or visual</option></select>
      {#if !['hide', 'show', 'reset'].includes(d.to)}<ImageRefInput value={d.to} visuals onChange={(v) => ed((n) => { (n.displays[i] as { to: string }).to = v })} />{/if}
      <input type="number" step="0.1" min="0" title="Cross-fade seconds (default 0.3)" placeholder="0.3 s" value={d.seconds ?? ''} onchange={(e) => { const v = e.currentTarget.value; ed((n) => { const o = n.displays[i] as { seconds?: number }; if (v === '') delete o.seconds; else o.seconds = Number(v) }) }} />
    {:else if d.kind === 'focus'}
      <IdInput value={d.visual} options={visualOpts} strict width="150px" placeholder="visual" onCommit={(v) => ed((n) => { (n.displays[i] as { visual: string }).visual = v })} />
      <IdInput value={d.target} options={focusOpts(d.visual)} width="130px" placeholder="layer, depth…" onCommit={(v) => ed((n) => { (n.displays[i] as { target: string }).target = v })} />
      <input type="number" step="0.1" min="0" title="Seconds the focus glides (default 1)" placeholder="1 s" value={d.seconds ?? ''} onchange={(e) => { const v = e.currentTarget.value; ed((n) => { const o = n.displays[i] as { seconds?: number }; if (v === '') delete o.seconds; else o.seconds = Number(v) }) }} />
    {:else if d.kind === 'sound' || d.kind === 'music'}
      <IdInput value={d.id} options={(d.kind === 'sound' ? app.index?.sounds : app.index?.music)?.map((s) => ({ id: s })) ?? []} width="160px" onCommit={(v) => ed((n) => { (n.displays[i] as { id: string }).id = v })} /><RefButton ref="general-music" title="Music and sound ids: opens the reference" />
    {/if}
    <select class="at" title="Where in the text" value={String(d.at ?? 'end')} onchange={(e) => { const v = e.currentTarget.value; ed((n) => { n.displays[i].at = v === 'end' ? undefined : Number(v) }) }}>
      <option value="end">after the text</option>
      {#each Array(paraCount - 1) as _, k (k)}<option value={String(k)}>after paragraph {k + 1}</option>{/each}
      {#if d.at != null && d.at >= paraCount - 1}<option value={String(d.at)}>after paragraph {d.at + 1} (there is none: shown after the text)</option>{/if}
    </select>
    <button class="mini" onclick={() => ed((n) => { n.displays.splice(i, 1) })}>✕</button>
    <div class="f-help dh">{DISPLAY_HELP[d.kind]}</div>
  </div>
{/each}

<div class="sect">Options <span class="muted">one output each</span> <button class="mini" onclick={addOption}>+ Option</button></div>
<p class="f-help">The choices listed under the text, numbered 1–9 and 0 in game. Each one leads on from its dot on the chart. ⋯ opens its settings: id, tooltip, story-point cost, show once, conditions.</p>
<table class="opts">
  <tbody>
    {#each node.options as o, i (o.id)}
      {@const t = target(o.id)}
      <tr class:story={!!o.story}>
        <td class="num">{i + 1}</td>
        <td><input type="text" use:tokenField={{ label: `option ${o.id}` }} value={o.text} onchange={(e) => { const v = e.currentTarget.value; const oid = o.id; edOpt(oid, (x) => { x.text = v }); autoOptionId(oid, v) }} /></td>
        <td class="to muted">{t ? `→ ${t.type}` : '→ ?'}</td>
        <td class="btns"><button class="mini" onclick={() => (openOpt = openOpt === o.id ? null : o.id)} title="More settings">⋯</button><button class="mini" onclick={() => moveOption(o.id, -1)} disabled={i === 0}>↑</button><button class="mini" onclick={() => removeOption(o.id)}>✕</button></td>
      </tr>
      {#if o.story || o.showOnce || o.showIf?.length || o.tooltip || o.shortcut || o.disabledIf || o.mods || o.color || o.picture || o.drawer || o.card}
        <tr><td></td><td colspan="3" class="muted small">{[o.card ? (o.card.faceDown ? 'card (face down)' : 'card') : '', o.drawer ? 'in the drawer' : '', o.color ? `colour ${o.color}` : '', o.picture ? 'tooltip picture' : '', o.story ? `story point ×${o.story.cost}` : '', o.showOnce ? `once per ${o.showOnce === 'ever' ? 'playthrough' : 'conversation'}` : '', o.showIf?.length ? `only if ${o.showIf.join(', ')}` : '', o.tooltip ? 'tooltip' : '', o.shortcut ? `shortcut ${o.shortcut}` : '', o.disabledIf ? 'disabled when…' : '', o.mods ? condText(o.mods, (id) => mods.name(id)) : ''].filter(Boolean).join(' · ')}</td></tr>
      {/if}
      {#if openOpt === o.id}
        <tr><td></td><td colspan="3">
          <div class="grid2 sub">
            <Field label="Option id" help={`Exported as ${qid}_${o.id}; conditions can test it. Never shown in game.`}>
              <input type="text" class="mono" value={o.id} onchange={(e) => renameOption(o.id, e.currentTarget.value)} />
            </Field>
            <Field label="Tooltip" help="Shown when the player hovers over the option.">
              <input type="text" value={o.tooltip ?? ''} onchange={(e) => { const v = e.currentTarget.value; edOpt(o.id, (x) => { x.tooltip = v || undefined }) }} />
            </Field>
            <Field label="Story points" help="Above 0: a green story option that costs this many story points, with vanilla's confirmation.">
              <input type="number" min="0" max="5" value={o.story?.cost ?? 0} onchange={(e) => { const v = Number(e.currentTarget.value); edOpt(o.id, (x) => { x.story = v > 0 ? { cost: v } : undefined }) }} />
            </Field>
            <Field label="Shortcut" help="Esc picks this option (use it for leave or decline).">
              <select value={o.shortcut ?? ''} onchange={(e) => { const v = e.currentTarget.value; edOpt(o.id, (x) => { x.shortcut = v || undefined }) }}><option value="">—</option><option value="ESC">Esc</option></select>
            </Field>
            <Field label="Show once" help="Hides the option after it is picked: until the dialog closes, or for the rest of the playthrough.">
              <select value={o.showOnce ?? ''} onchange={(e) => { const v = e.currentTarget.value as '' | 'conversation' | 'ever'; edOpt(o.id, (x) => { x.showOnce = v || undefined }) }}><option value="">no</option><option value="conversation">once per conversation</option><option value="ever">once ever</option></select>
            </Field>
            <Field label="Only show if" ref="rules-commands" help="Condition lines that must all be true for the option to be listed.">
              <ConditionsEditor lines={o.showIf ?? []} {templates} onChange={(l) => edOpt(o.id, (x) => { x.showIf = l.length ? l : undefined })} />
            </Field>
            <Field label="Mods" help="Only offered with / without optional mods (Saga › Mods): exported as SF_HasMod on the option's own small rule. Every combination of the optional mods must leave the node at least one option (Check).">
              <ModsCond compact value={o.mods} onChange={(v) => edOpt(o.id, (x) => { x.mods = v })} />
            </Field>
            <Field label="Colour" help="The option's colour (vanilla SetOptionColor): gray for asides, red for a threat, green for a friendly offer, or your own. Story options keep the story colour.">
              <span class="row"><select value={o.color && !OPTION_COLOURS.some((c) => c.id === o.color) ? 'custom' : (o.color ?? '')} onchange={(e) => { const v = e.currentTarget.value; edOpt(o.id, (x) => { x.color = v === 'custom' ? '120,200,255,255' : v || undefined }) }}>{#each OPTION_COLOURS as c (c.id)}<option value={c.id}>{c.label}</option>{/each}<option value="custom">your own…</option></select>
              {#if o.color && !OPTION_COLOURS.some((c) => c.id === o.color)}<input type="color" value={hex(o.color)} onchange={(e) => { const v = rgba(e.currentTarget.value); edOpt(o.id, (x) => { x.color = v }) }} />{/if}</span>
            </Field>
            <Field label="Tooltip picture" help="A picture shown when the player hovers the option, after the tooltip text (SagaLib SF_OptionPicture): an item's icon (item:supplies), a portrait (person:id), a ship (ship:hound_Standard), an illustration, or one of the mod's visuals. A crop shows its whole file here: use a visual for a crop. Width: empty = the picture's own, at most 300.">
              <span class="row"><ImageRefInput value={o.picture?.image ?? ''} visuals onChange={(v) => edOpt(o.id, (x) => { x.picture = v ? { ...(x.picture ?? {}), image: v } : undefined })} />
              {#if o.picture}<input type="number" min="16" max="600" placeholder="width" title="Width (empty: the picture's own, at most 300)" value={o.picture.width ?? ''} onchange={(e) => { const v = e.currentTarget.value; edOpt(o.id, (x) => { if (x.picture) x.picture.width = v ? Number(v) : undefined }) }} />{/if}</span>
              {#if o.picture?.image}<RefThumb value={o.picture.image} max={Math.min(300, o.picture.width ?? 160)} />{/if}
            </Field>
            <Field label="Drawer" help="Puts the option behind a More... option (a drawer, in plain rules): the first set shows the others and More...; More... shows the drawer's options and Back. For asides and questions the player rarely needs.">
              <label class="chk"><input type="checkbox" checked={!!o.drawer} disabled={!!node.pages} onchange={(e) => { const c = e.currentTarget.checked; edOpt(o.id, (x) => { if (c) x.drawer = true; else delete x.drawer }) }} /> behind "More..."</label>
            </Field>
            <Field label="Disabled if" ref="rules-commands" help="Listed but greyed out (not pickable) while these conditions are true; empty = always.">
              <div><label class="chk"><input type="checkbox" checked={!!o.disabledIf} onchange={(e) => { const v = e.currentTarget.checked; edOpt(o.id, (x) => { x.disabledIf = v ? [] : undefined }) }} /> shown greyed out</label>{#if o.disabledIf}<ConditionsEditor lines={o.disabledIf} {templates} placeholder="(always)" onChange={(l) => edOpt(o.id, (x) => { x.disabledIf = l })} />{/if}</div>
            </Field>
          </div>
        </td></tr>
      {/if}
    {/each}
  </tbody>
</table>
{#if !node.options.length}<div class="muted small">No options: the dialog continues to the next node by itself.</div>{/if}
{#if drawerCount && !node.pages}
  <div class="pages">
    <span class="row">{drawerCount} option{drawerCount === 1 ? '' : 's'} behind <input type="text" value={node.drawer?.more ?? ''} placeholder="More..." onchange={(e) => { const v = e.currentTarget.value.trim(); ed((n) => { n.drawer = { ...(n.drawer ?? {}), more: v || undefined } }) }} />, with <input type="text" value={node.drawer?.back ?? ''} placeholder="Back" onchange={(e) => { const v = e.currentTarget.value.trim(); ed((n) => { n.drawer = { ...(n.drawer ?? {}), back: v || undefined } }) }} /> (Esc) to the first set</span>
    <div class="f-help">The first set: {node.options.filter((o) => !o.drawer).map((o) => o.text || o.id).join(' · ') || '(none)'} · <i>{node.drawer?.more || 'More...'}</i> (gray). The drawer: {node.options.filter((o) => o.drawer).map((o) => o.text || o.id).join(' · ')} · <i>{node.drawer?.back || 'Back'}</i>. Plain rules, no SagaLib.</div>
  </div>
{/if}
<div class="grid2">
  <Field label="Prompt" help="The line above the options instead of the game's &quot;You decide to...&quot; (vanilla SetPromptText). It stays until set again, so the export sets the game's back on the other nodes of this quest and when the conversation ends. Tokens ($playerName) aren't filled in here.">
    <input type="text" value={node.prompt ?? ''} placeholder={PROMPT_DEFAULT} onchange={(e) => { const v = e.currentTarget.value.trim(); ed((n) => { n.prompt = v || undefined }) }} />
  </Field>
</div>
{#if node.prompt?.includes('$')}<div class="warn small">The prompt isn't filled in by the game: "$…" shows as written.</div>{/if}
<div class="sect">Sliders <span class="muted">vanilla AddSelector</span> <button class="mini" onclick={() => ed((n) => { n.selectors = [...(n.selectors ?? []), { key: `$${qid}_amount`, text: 'How many', min: 0, max: 10 }] })} title="A slider under the options: its value goes to a memory key the next node can read">+ Slider</button></div>
{#if node.selectors?.length}
  <p class="f-help">The player sets a number before picking an option; it goes to the memory key (a whole number, kept while the dialog is open), so the next node's text, conditions and actions can use it. Each takes about two options' room. It shows after the options, or above the option you pick (the game sorts sliders and options by their order).</p>
  {#each node.selectors as sl, i (i)}
    <div class="disp">
      <input type="text" class="mono" style="max-width:150px" title="Memory key the value goes to" value={sl.key} onchange={(e) => { const v = e.currentTarget.value.trim(); edSel(i, (x) => { x.key = v }) }} />
      <input type="text" title="Its label" value={sl.text} onchange={(e) => { const v = e.currentTarget.value; edSel(i, (x) => { x.text = v }) }} />
      <input type="number" title="Lowest" value={sl.min} onchange={(e) => { const v = Number(e.currentTarget.value); edSel(i, (x) => { x.min = v }) }} />–<input type="number" title="Highest" value={sl.max} onchange={(e) => { const v = Number(e.currentTarget.value); edSel(i, (x) => { x.max = v }) }} />
      <select title="Its colour" value={sl.color ?? 'buttonText'} onchange={(e) => { const v = e.currentTarget.value; edSel(i, (x) => { x.color = v === 'buttonText' ? undefined : v }) }}>{#each SEL_COLOURS as c (c)}<option value={c}>{c}</option>{/each}</select>
      <select title="Where it shows among the options" value={sl.before && node.options.some((o) => o.id === sl.before && !o.drawer) ? sl.before : ''} onchange={(e) => { const v = e.currentTarget.value; edSel(i, (x) => { if (v) x.before = v; else delete x.before }) }}>
        <option value="">after the options</option>
        {#each node.options.filter((o) => !o.drawer) as o (o.id)}<option value={o.id}>before "{o.text}"</option>{/each}
      </select>
      <button class="mini" onclick={() => ed((n) => { n.selectors?.splice(i, 1); if (!n.selectors?.length) delete n.selectors })}>✕</button>
    </div>
  {/each}
  {#if sels(node) > room.max}<div class="warn small">{node.options.length} options and {node.selectors.length} slider{node.selectors.length === 1 ? '' : 's'} take the room of about {sels(node)} options: about {room.max} fit {room.why}.</div>{/if}
{/if}
{#if node.pages || node.options.length >= 6}
  {@const pg = node.pages}
  {@const condOpts = node.options.some((o) => o.showIf?.length || o.showOnce || o.mods)}
  <div class="pages">
    <label class="chk" title="SagaLib 1.5 SF_Pages: vanilla's paged options, with Previous / Next page"><input type="checkbox" checked={!!pg} onchange={(e) => { const c = e.currentTarget.checked; ed((n) => { if (c) n.pages = pagesDefault(n.options); else delete n.pages }) }} /> Options in pages</label>
    {#if pg}
      <span class="row">of <input type="number" min="2" max="8" value={pg.perPage ?? 5} onchange={(e) => { const v = Math.max(2, Math.min(8, Number(e.currentTarget.value) || 5)); ed((n) => { if (n.pages) n.pages.perPage = v }) }} /> with "Previous page" / "Next page"</span>
      <div class="f-help"><b>Pin</b> an option to keep it on every page, under the page buttons (a Back or Leave). The others are split into pages. Pinned: {#each node.options as o (o.id)}<label class="chk"><input type="checkbox" checked={pg.always?.includes(o.id)} onchange={(e) => { const c = e.currentTarget.checked; ed((n) => { if (!n.pages) return; const a = new Set(n.pages.always ?? []); if (c) a.add(o.id); else a.delete(o.id); n.pages.always = [...a] }) }} /> {o.text || o.id}</label>{/each}
        Esc picks the option with the Esc shortcut. Each page is rebuilt, so tooltips, story costs, other shortcuts and disabling don't carry over.</div>
      {@const plan = pagePlan(node)}
      {@const pinned = node.options.filter((o) => pg.always?.includes(o.id)).map((o) => o.text || o.id)}
      <div class="layout">
        {#each plan.pages as p, k (k)}<div><b>Page {k + 1}</b> {p.join(' · ')}{#if plan.turns} · <i>Previous page · Next page</i>{/if}{#if pinned.length} · <i>{pinned.join(' · ')}</i>{/if}</div>{:else}<div>Nothing is paged: every option is pinned.</div>{/each}
        <div class="muted">Up to {plan.shown} options on screen; the mock-up and Play show page 1 (Play turns the pages).</div>
      </div>
      {#if !plan.turns && plan.paged > 0}<div class="warn small">Only {plan.paged} option{plan.paged === 1 ? ' is' : 's are'} left to page, and a page holds {plan.per}: they all fit on one page, so the game shows no Previous / Next, just all {node.options.length} options. Unpin some, or show fewer a page.</div>{/if}
      {#if plan.shown > 9}<div class="warn small">A page shows {plan.shown} options: the game numbers only 9 (the 10th shows "null.").</div>{:else if plan.shown > 7}<div class="warn small">A page shows {plan.shown} options: past 7 the list scrolls under the game's fade.</div>{/if}
      {#if condOpts}<div class="warn small">Some options show only under conditions or once: pages list every option, so Export refuses this. Turn pages off, or move those options to a node of their own.</div>{/if}
    {:else}
      <span class="f-help">{node.options.length} options: past 7 the list scrolls under the game's fade, and the game numbers only 9 (the 10th shows "null."). Pages keep a long list readable (SagaLib 1.5).</span>
    {/if}
  </div>
{/if}

<!-- #99 (S3, SagaLib 1.5): options as cards, card dialogs -->
<CardsEditor {quest} {node} />

<div class="sect">Extra conditions <span class="muted">added to this rule</span><RefButton ref="rules-commands" title="Rule commands and conditions: opens the reference" /></div>
<p class="f-help">Condition lines (rules.csv syntax) that must also be true for this text to show. Most dialogs need none.</p>
<ConditionsEditor lines={node.conditions} {templates} onChange={(l) => ed((n) => { n.conditions = l })} />
<div class="sect">Extra script lines<RefButton ref="rules-commands" title="Rule commands: opens the reference" /></div>
<p class="f-help">rules.csv script commands run when this text shows, before the options. Prefer an Action node; this is for commands the editor has no form for.</p>
<LinesInput lines={node.script} onChange={(l) => ed((n) => { n.script = l })} placeholder="e.g. AdjustRep hegemony 5" />

<style>
  .pages { display: grid; gap: 4px; margin: 6px 0; padding: 6px 8px; border: 1px solid var(--border); border-radius: 5px; font-size: 12px; }
  .pages .row { display: inline-flex; gap: 4px; align-items: center; }
  .pages input[type='number'] { width: 52px; }
  .pages .chk { margin-right: 8px; }
  .pages .layout { display: grid; gap: 2px; padding: 4px 6px; border-left: 2px solid var(--accent, #6af); font-size: 11.5px; }
  .lay input { width: 25%; min-width: 50px; }
  .warn { color: var(--warn); }
  .grid2 { display: grid; grid-template-columns: 84px minmax(0, 1fr); gap: 2px 8px; align-items: center; margin-bottom: 6px; }
  p.f-help { margin: 0 0 4px; }
  .self { align-self: flex-start; }
  .grid2.sub { margin: 4px 0 6px; }
  .grid2 input, .grid2 select { width: 100%; padding: 3px 6px; }
  .grid2 input[type='checkbox'], .grid2 input[type='color'] { width: auto; padding: 0; }
  .row { display: flex; gap: 4px; align-items: center; }
  .sect { display: flex; justify-content: space-between; align-items: center; gap: 6px; font-size: 11px; text-transform: uppercase; letter-spacing: .05em; color: var(--muted); margin: 10px 0 4px; }
  .sect select, .sect button { text-transform: none; letter-spacing: 0; font-size: 11px; padding: 1px 6px; }
  textarea { width: 100%; resize: vertical; }
  .disp { display: flex; gap: 4px; align-items: center; margin-bottom: 3px; font-size: 11px; flex-wrap: wrap; }
  .disp .dk { width: 100%; color: var(--text); font-size: 12px; }
  .disp .dh { width: 100%; }
  .disp input[type='number'] { width: 70px; }
  .disp input[type='text'] { flex: 1; min-width: 80px; }
  .disp .at { font-size: 11px; padding: 1px 4px; }
  .opts { width: 100%; border-collapse: collapse; font-size: 12px; }
  .opts td { padding: 2px 3px; vertical-align: middle; }
  .opts input { width: 100%; padding: 2px 6px; }
  .opts tr.story input { color: rgb(163,239,128); }
  .num { color: var(--muted); width: 14px; }
  .to { font-size: 11px; white-space: nowrap; width: 60px; }
  .btns { white-space: nowrap; width: 76px; }
  .mini { padding: 0 6px; font-size: 11px; }
  .chk { display: flex; gap: 4px; align-items: center; font-size: 11px; color: var(--muted); }
  .small { font-size: 11px; }
  .vis { grid-column: 2; margin: -2px 0 4px; }
</style>
