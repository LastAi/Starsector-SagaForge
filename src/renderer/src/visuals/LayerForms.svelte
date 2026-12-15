<script lang="ts">
  /**
   * #97 milestone 4: the settings of one layer that aren't about where it sits — its type's own
   * (text, a visual inside with its args, a bar or an icon row), when it shows, how it changes when
   * memory does, and its reactions (SagaLib 1.5 FORMAT.md "Dynamic visuals", "Nested visuals",
   * "Bars and icons", "Reactions"). Each edit goes through `edit` (one undo step).
   */
  import Field from '../ui/Field.svelte'
  import ImageRefInput from './ImageRefInput.svelte'
  import {
    CHANGES, FONT_KEYS, GAUGE_DIRECTIONS, GAUGE_SHAPES, MAX_NESTING, REACTS, TEXT_FORMATS, hexOf, rgbaOf,
    type LayerChange, type LayerReact, type VisualColor, type VisualDef, type VisualLayer
  } from '../../../shared/visuals'
  import { keysRead } from '../../../shared/vislive'
  import { COND_OPS, condText, parseCond, type Cond } from './edit'

  interface Props {
    visual: VisualDef
    layer: VisualLayer
    /** Change the layer (one undo step). */
    edit: (fn: (l: VisualLayer) => void) => void
    /** Another visual by id (a visual inside, its args). */
    find: (id: string) => VisualDef | undefined
    /** All visuals of the mod (what a "visual" layer can show). */
    visuals: VisualDef[]
    /** Memory keys known in the mod (suggestions). */
    keys: string[]
    /** Import an image for a gauge's fill (fillImage / emptyImage); missing = no Import button. */
    onImport?: (field: 'fillImage' | 'emptyImage') => void
    /** Which part: the type's own settings, the rest (shows when, changes, reactions), or both. */
    part?: 'type' | 'logic' | 'all'
  }
  let { visual, layer: l, edit, find, visuals, keys, onImport, part = 'all' }: Props = $props()

  const t = $derived(l.type ?? 'image')
  const listId = `lf-keys-${Math.random().toString(36).slice(2, 8)}`

  // ---- helpers
  const num = (s: string): number | undefined => (s.trim() === '' || !Number.isFinite(Number(s)) ? undefined : Number(s))
  function set<K extends keyof VisualLayer>(k: K, v: VisualLayer[K] | undefined) { edit((x) => { if (v === undefined || v === '' as unknown) delete x[k]; else x[k] = v }) }
  function setNumber<K extends keyof VisualLayer>(k: K, s: string, dflt?: number) { const n = num(s); set(k, (n === undefined || n === dflt ? undefined : n) as VisualLayer[K]) }
  /** A number, a memory key or a {$key} text: numbers stay numbers. */
  const valueOf = (s: string): string | number | undefined => { const x = s.trim(); if (!x) return undefined; const n = Number(x); return Number.isFinite(n) && /^-?[\d.]+$/.test(x) ? n : x }
  /** A colour from the picker, keeping the old alpha. */
  const withHex = (hex: string, old: VisualColor | undefined): VisualColor => { const a = rgbaOf(old)?.[3] ?? 255; if (a >= 255) return hex; const r = rgbaOf(hex)!; return [r[0], r[1], r[2], a] }

  // ---- text
  const fontKey = $derived(l.font && !l.font.includes('/') ? l.font : l.font ? 'path' : 'insignia')
  const TOKEN_HELP = `{$key} shows memory ({$global.x}, {$player.x}, {$arg.x} inside another visual); {$key:${TEXT_FORMATS.join('|')}} formats it (number 12,000; credits 12,000¢; percent 0.25 → 25%). Then the game's own tokens ($playerName …).`

  // ---- a visual inside: its args (what it reads as $arg.x)
  const inner = $derived(l.visual ? find(l.visual) : undefined)
  const innerArgs = $derived(inner ? keysRead(inner, find).filter((k) => k.arg).map((k) => ({ name: k.key.slice(5), where: k.where })) : [])
  const extraArgs = $derived(Object.keys(l.args ?? {}).filter((a) => !innerArgs.some((x) => x.name === a)))
  const argText = (v: string | number | boolean | undefined) => (v === undefined ? '' : String(v))
  const argValue = (s: string): string | number | boolean | undefined => { const x = s.trim(); if (!x) return undefined; if (x === 'true') return true; if (x === 'false') return false; const n = valueOf(x); return n }
  function setArg(name: string, s: string) { const v = argValue(s); edit((x) => { const a = { ...(x.args ?? {}) }; if (v === undefined) delete a[name]; else a[name] = v; if (Object.keys(a).length) x.args = a; else delete x.args }) }
  const choices = $derived(visuals.filter((x) => x.id !== visual.id))

  // ---- shows when: "$key", "!$key", "$key op value"
  const conds = $derived((l.show ?? []).map(parseCond))
  function setCond(k: number, patch: Partial<Cond>) { edit((x) => { const all = (x.show ?? []).map(parseCond); all[k] = { ...all[k], ...patch }; x.show = all.map(condText) }) }
  function dropCond(k: number) { edit((x) => { x.show?.splice(k, 1); if (!x.show?.length) delete x.show }) }

  // ---- changes ("none" is short for { type: none })
  const ch = $derived<LayerChange>(typeof l.change === 'string' ? { type: l.change as LayerChange['type'] } : l.change ?? {})
  const CH_SECONDS = 0.4
  function setChange(patch: Partial<LayerChange>) {
    edit((x) => {
      const c: LayerChange = { ...(typeof x.change === 'string' ? { type: x.change as LayerChange['type'] } : x.change ?? {}), ...patch }
      for (const k of Object.keys(c) as (keyof LayerChange)[]) if (c[k] === undefined) delete c[k]
      if (!Object.keys(c).length) delete x.change; else x.change = c
    })
  }

  // ---- reactions (one object or a list)
  const reacts = $derived<LayerReact[]>(l.react ? (Array.isArray(l.react) ? l.react : [l.react]) : [])
  const REACT_SECONDS: Record<string, number> = { shake: 0.4, flash: 0.35, bump: 0.35, pop: 0.9, enter: 0.6 }
  const REACT_HELP: Record<string, string> = { shake: 'side to side by amount pixels (6)', flash: 'the picture brightens for a moment', bump: 'out to "from" and back: a lunge', pop: 'shows only while it plays: rises amount pixels (30) and fades (damage numbers)', enter: 'slides in from "from" and fades in (plays when the visual appears)' }
  function editReacts(fn: (r: LayerReact[]) => void) {
    edit((x) => {
      const r: LayerReact[] = x.react ? (Array.isArray(x.react) ? [...x.react] : [x.react]) : []
      fn(r)
      for (const o of r) for (const k of Object.keys(o) as (keyof LayerReact)[]) if (o[k] === undefined) delete o[k]
      if (!r.length) delete x.react; else x.react = r.length === 1 ? r[0] : r
    })
  }
  const setReact = (k: number, patch: Partial<LayerReact>) => editReacts((r) => { r[k] = { ...r[k], ...patch } })
</script>

{#snippet color(label: string, help: string, value: VisualColor | undefined, dflt: string, onSet: (c: VisualColor | undefined) => void, own = 'own colour')}
  <Field {label} {help}>
    <span class="row"><label class="chk"><input type="checkbox" checked={value != null} onchange={(e) => onSet(e.currentTarget.checked ? dflt : undefined)} /> {own}</label>
      {#if value != null}<input type="color" value={hexOf(value)} onchange={(e) => onSet(withHex(e.currentTarget.value, value))} />{#if (rgbaOf(value)?.[3] ?? 255) < 255}<span class="muted small">alpha {rgbaOf(value)?.[3]}</span>{/if}{/if}</span>
  </Field>
{/snippet}

{#snippet keyInput(value: string | number | undefined, placeholder: string, onSet: (s: string) => void, width = '100%')}
  <input class="mono" type="text" list={listId} style="width:{width}" {placeholder} value={value ?? ''} onchange={(e) => onSet(e.currentTarget.value)} />
{/snippet}

<datalist id={listId}>{#each keys as k (k)}<option value={k}></option>{/each}</datalist>

{#if part !== 'logic' && t === 'text'}
  <div class="sect2">Text</div>
  <div class="grid2">
    <Field label="Text" help={TOKEN_HELP}>
      <textarea rows="2" value={l.text ?? ''} onchange={(e) => { const s = e.currentTarget.value; set('text', s || undefined) }}></textarea>
    </Field>
    <Field label="Font" help="The game's fonts, each in the sizes the game has: the nearest is scaled to the size (as SagaLib does). Or a .fnt path of the mod or the game.">
      <span class="row"><select value={fontKey} onchange={(e) => { const s = e.currentTarget.value; set('font', s === 'insignia' ? undefined : s === 'path' ? 'graphics/fonts/insignia21LTaa.fnt' : s) }}>{#each FONT_KEYS as f (f)}<option value={f}>{f}</option>{/each}<option value="path">a .fnt file…</option></select>
        {#if fontKey === 'path'}<input class="mono" type="text" value={l.font ?? ''} onchange={(e) => set('font', e.currentTarget.value.trim() || undefined)} />{/if}
        size <input type="number" min="4" max="200" value={l.size ?? 21} onchange={(e) => setNumber('size', e.currentTarget.value, 21)} />
        <label class="chk"><input type="checkbox" checked={!!l.bold} onchange={(e) => set('bold', e.currentTarget.checked || undefined)} /> bold</label></span>
    </Field>
    <Field label="Align" help="The lines inside the text's box; the anchor follows it unless set in Place (left text grows to the right from its x).">
      <select value={l.align ?? 'center'} onchange={(e) => { const s = e.currentTarget.value; set('align', s === 'center' ? undefined : (s as VisualLayer['align'])) }}><option value="left">left</option><option value="center">center</option><option value="right">right</option></select>
    </Field>
    {@render color('Colour', "Default: the game's text colour.", l.color, '#ffd27a', (c) => set('color', c))}
    <Field label="Shadow" help="A shadow 1.5 pixels down-right (black, or a colour of your own).">
      <span class="row"><select value={l.shadow == null || l.shadow === false ? 'no' : l.shadow === true ? 'yes' : 'own'} onchange={(e) => { const s = e.currentTarget.value; set('shadow', s === 'no' ? undefined : s === 'yes' ? true : '#000000') }}><option value="no">none</option><option value="yes">black</option><option value="own">own colour</option></select>
        {#if l.shadow != null && typeof l.shadow !== 'boolean'}<input type="color" value={hexOf(l.shadow)} onchange={(e) => set('shadow', e.currentTarget.value)} />{/if}</span>
    </Field>
    <Field label="Outline" help="A 1-pixel outline all around (black, or a colour): text readable on a busy picture.">
      <span class="row"><select value={l.outline == null || l.outline === false ? 'no' : l.outline === true ? 'yes' : 'own'} onchange={(e) => { const s = e.currentTarget.value; set('outline', s === 'no' ? undefined : s === 'yes' ? true : '#000000') }}><option value="no">none</option><option value="yes">black</option><option value="own">own colour</option></select>
        {#if l.outline != null && typeof l.outline !== 'boolean'}<input type="color" value={hexOf(l.outline)} onchange={(e) => set('outline', e.currentTarget.value)} />{/if}</span>
    </Field>
    <Field label="Drawn by" help="game: the game's own labels (works with no other mod). lazylib: LazyLib's fonts at any size where LazyLib is enabled, else the game's.">
      <select value={l.renderer ?? 'game'} onchange={(e) => { const s = e.currentTarget.value; set('renderer', s === 'game' ? undefined : 'lazylib') }}><option value="game">the game</option><option value="lazylib">LazyLib if enabled</option></select>
    </Field>
  </div>
{:else if part !== 'logic' && t === 'visual'}
  <div class="sect2">Visual inside</div>
  <div class="grid2">
    <Field label="Visual" help={`Another visual of the mod, drawn whole in this layer's rectangle (usually a free one). Visuals nest at most ${MAX_NESTING} deep.`}>
      <select value={l.visual ?? ''} onchange={(e) => set('visual', e.currentTarget.value || undefined)}>
        <option value="">(pick one)</option>
        {#each choices as x (x.id)}<option value={x.id}>{x.name || x.id}{x.format === 'free' ? '' : ` (${x.format ?? 'standard'})`}</option>{/each}
        {#if l.visual && !choices.some((x) => x.id === l.visual)}<option value={l.visual}>{l.visual} (missing)</option>{/if}
      </select>
    </Field>
    {#if inner}
      <Field label="Args" help={"What the visual inside reads as $arg.name. A value is a memory key ($global.x: it follows memory), a text with {$key} (filled from this visual's memory), $arg.x of the visual around this one, or a literal (4, true, Mara)."}>
        <div class="args">
          {#each innerArgs as a (a.name)}
            <span class="mono small" title={`read in ${a.where.join(', ')}`}>{a.name}</span>
            {@render keyInput(argText(l.args?.[a.name]), 'unset', (s) => setArg(a.name, s))}
          {:else}<span class="muted small full">"{inner.name || inner.id}" reads no $arg: it shows the same everywhere.</span>{/each}
          {#each extraArgs as a (a)}
            <span class="mono small warn" title="The visual inside doesn't read it">{a} ✕?</span>
            <span class="row">{@render keyInput(argText(l.args?.[a]), '', (s) => setArg(a, s), '75%')}<button class="mini" onclick={() => setArg(a, '')} title="Remove: the visual inside doesn't read it">✕</button></span>
          {/each}
        </div>
      </Field>
    {:else if l.visual}<p class="warn small">There is no visual "{l.visual}" (or it is Inactive).</p>{/if}
  </div>
{:else if part !== 'logic' && (t === 'bar' || t === 'icons')}
  <div class="sect2">{t === 'bar' ? 'Bar' : 'Icons'}</div>
  <div class="grid2">
    <Field label="Value" help={"A number, a memory key ($global.hp, $arg.hp) or a text with {$key}. When it changes the fill glides over the change's seconds (Changes: none = at once). The game doesn't cap it: keep it between 0 and max where it is set."}>
      {@render keyInput(l.value, '0', (s) => set('value', valueOf(s)))}
    </Field>
    <Field label="Max" help={t === 'icons' ? 'How many icons (at most 20; default 5). A number or a memory key.' : 'What a full bar is (default 100). A number or a memory key.'}>
      {@render keyInput(l.max, t === 'icons' ? '5' : '100', (s) => set('max', valueOf(s)))}
    </Field>
    <Field label="Shape" help="Cut out of the layer (no image needed), with a smoothed edge. Icons from your own art: rect with a fill and an empty image.">
      <span class="row"><select value={l.shape ?? 'rect'} onchange={(e) => { const s = e.currentTarget.value; set('shape', s === 'rect' ? undefined : (s as VisualLayer['shape'])) }}>{#each GAUGE_SHAPES as s (s)}<option value={s}>{s}</option>{/each}</select>
        {#if l.shape === 'rounded'}radius <input type="number" min="0" placeholder="¼ side" value={l.radius ?? ''} onchange={(e) => setNumber('radius', e.currentTarget.value)} />{/if}</span>
    </Field>
    <Field label="Fills" help={t === 'icons' ? 'Which way each fills, and the order the icons fill in (left: the right-hand ones first).' : 'Which way the fill grows (right: from the left edge).'}>
      <span class="row"><select value={l.direction ?? 'right'} onchange={(e) => { const s = e.currentTarget.value; set('direction', s === 'right' ? undefined : (s as VisualLayer['direction'])) }}>{#each GAUGE_DIRECTIONS as d (d)}<option value={d}>towards the {d}</option>{/each}</select>
        {#if t === 'icons'}gap <input type="number" min="0" value={l.gap ?? 4} onchange={(e) => setNumber('gap', e.currentTarget.value, 4)} />{/if}</span>
    </Field>
    {@render color('Fill', "Default: the player's UI colour (white over a fill image: the image as it is).", l.fillColor, '#5fc85a', (c) => set('fillColor', c))}
    {@render color('Second colour', 'along: a gradient along the fill; by value: one colour for the whole fill, the fill colour when full and this when empty (green to red).', l.fillColor2, '#c84a3a', (c) => set('fillColor2', c), 'gradient')}
    {#if l.fillColor2 != null}
      <Field label="Gradient" help="along: from the fill colour to the second along the fill; by value: one colour, mixed by how full it is.">
        <select value={l.gradient ?? 'along'} onchange={(e) => { const s = e.currentTarget.value; set('gradient', s === 'along' ? undefined : 'value') }}><option value="along">along the fill</option><option value="value">by value</option></select>
      </Field>
    {/if}
    <Field label="Fill image" help="Stretched over each gauge and revealed as it fills (not squeezed); tinted by the fill colour if set.">
      <ImageRefInput value={l.fillImage ?? ''} onChange={(s) => set('fillImage', s || undefined)} onImport={onImport ? () => onImport('fillImage') : undefined} />
    </Field>
    {@render color('Empty', 'The empty part; none (and no empty image) = see-through.', l.emptyColor, '#202830', (c) => set('emptyColor', c))}
    <Field label="Empty image" help="Shown in the empty part (an outline of the icon, a dark star).">
      <ImageRefInput value={l.emptyImage ?? ''} onChange={(s) => set('emptyImage', s || undefined)} onImport={onImport ? () => onImport('emptyImage') : undefined} />
    </Field>
    <Field label="Border" help="A band inside the outline, following the shape, in the visual's pixels.">
      <input type="number" min="0" value={l.border ?? 0} onchange={(e) => setNumber('border', e.currentTarget.value, 0)} />
    </Field>
    {#if l.border}{@render color('Border colour', "Default: the player's UI colour.", l.borderColor, '#d8c070', (c) => set('borderColor', c))}{/if}
  </div>
{/if}

{#if part !== 'type'}
<div class="sect2">Shows when <span class="muted">all must hold</span><button class="mini" onclick={() => edit((x) => { x.show = [...(x.show ?? []), keys[0] ?? '$global.flag'] })}>+ condition</button></div>
{#if conds.length}
  <div class="conds">
    {#each conds as c, k (k)}
      <span class="row">{@render keyInput(c.key, '$global.x', (s) => setCond(k, { key: s.trim() }), '170px')}
        <select value={c.op} onchange={(e) => setCond(k, { op: e.currentTarget.value as Cond['op'] })}>{#each COND_OPS as o (o)}<option value={o}>{o === 'set' ? 'is set / true' : o === 'unset' ? 'is not set / false' : o}</option>{/each}</select>
        {#if c.op !== 'set' && c.op !== 'unset'}{@render keyInput(c.value, 'value or $key', (s) => setCond(k, { value: s.trim() }), '90px')}{/if}
        <button class="mini" onclick={() => dropCond(k)}>✕</button></span>
    {/each}
  </div>
{:else}<p class="f-help">Always shown (unless it starts hidden or SF_Layer hides it). Conditions read memory as rules.csv does; no "or": let the plugin or a rule set a flag.</p>{/if}

<div class="sect2">Changes <span class="muted">when the memory it shows changes</span></div>
<div class="grid2">
  <Field label="Change" help="fade: the old look fades out as the new fades in; flip: a card turning over; slide: the new one comes in from an offset; none: at once. Also how it shows and hides by a condition, and how long a gauge glides.">
    <span class="row"><select value={ch.type ?? 'fade'} onchange={(e) => { const s = e.currentTarget.value; setChange({ type: s === 'fade' ? undefined : (s as LayerChange['type']) }) }}>{#each CHANGES as c (c)}<option value={c}>{c}</option>{/each}</select>
      {#if ch.type !== 'none'}over <input type="number" step="0.05" min="0" value={ch.seconds ?? CH_SECONDS} onchange={(e) => { const n = num(e.currentTarget.value); setChange({ seconds: n === CH_SECONDS ? undefined : n }) }} /> s{/if}</span>
  </Field>
  <Field label="Delay" help="Seconds before it starts: a number, a memory key or $arg.x. One side's change can play after the other's though the plugin wrote both at once.">
    {@render keyInput(ch.delay, '0', (s) => setChange({ delay: valueOf(s) }), '120px')}
  </Field>
  {#if ch.type === 'slide'}
    <Field label="From" help="Where the new one comes from, as fractions of the box from its place (0, −0.6 = from above).">
      <span class="row">x <input type="number" step="0.05" value={ch.from?.[0] ?? 0} onchange={(e) => setChange({ from: [num(e.currentTarget.value) ?? 0, ch.from?.[1] ?? -0.6] })} /> y <input type="number" step="0.05" value={ch.from?.[1] ?? -0.6} onchange={(e) => setChange({ from: [ch.from?.[0] ?? 0, num(e.currentTarget.value) ?? -0.6] })} /></span>
    </Field>
  {/if}
</div>

<div class="sect2">Reactions <span class="muted">one-off effects</span><button class="mini" onclick={() => editReacts((r) => r.push({ type: 'shake', to: keys[0] ?? '$global.x_hits' }))}>+ reaction</button></div>
{#each reacts as r, k (k)}
  {@const type = r.type ?? 'shake'}
  <div class="react">
    <span class="row"><select value={type} onchange={(e) => setReact(k, { type: e.currentTarget.value as LayerReact['type'] })}>{#each REACTS as x (x)}<option value={x}>{x}</option>{/each}</select>
      when {@render keyInput(r.to, 'a memory key', (s) => setReact(k, { to: s.trim() || undefined }), '150px')} changes
      <label class="chk" title="Also when the visual appears (default for enter)"><input type="checkbox" checked={r.first ?? type === 'enter'} onchange={(e) => { const c = e.currentTarget.checked; setReact(k, { first: c === (type === 'enter') ? undefined : c }) }} /> and at first</label>
      <button class="mini" onclick={() => editReacts((x) => { x.splice(k, 1) })}>✕</button></span>
    <span class="row small">for <input type="number" step="0.05" min="0" value={r.seconds ?? REACT_SECONDS[type]} onchange={(e) => { const n = num(e.currentTarget.value); setReact(k, { seconds: n === REACT_SECONDS[type] ? undefined : n }) }} /> s
      {#if type === 'shake' || type === 'pop'}by <input type="number" min="0" value={r.amount ?? (type === 'shake' ? 6 : 30)} onchange={(e) => { const n = num(e.currentTarget.value); setReact(k, { amount: n === (type === 'shake' ? 6 : 30) ? undefined : n }) }} /> px{/if}
      {#if type === 'bump' || type === 'enter'}from x <input type="number" step="0.05" value={r.from?.[0] ?? (type === 'bump' ? 0.05 : 0.5)} onchange={(e) => setReact(k, { from: [num(e.currentTarget.value) ?? 0, r.from?.[1] ?? 0] })} /> y <input type="number" step="0.05" value={r.from?.[1] ?? 0} onchange={(e) => setReact(k, { from: [r.from?.[0] ?? (type === 'bump' ? 0.05 : 0.5), num(e.currentTarget.value) ?? 0] })} />{/if}
      after {@render keyInput(r.delay, '0', (s) => setReact(k, { delay: valueOf(s) }), '70px')} s</span>
    <span class="f-help">{REACT_HELP[type]}{!r.to && !(r.first ?? type === 'enter') ? ' — needs a key to watch or "at first".' : ''}</span>
  </div>
{:else}<p class="f-help">None. A reaction plays when a memory value changes: the plugin raises a counter on each hit ($global.x_hits) and the layer shakes, flashes, lunges, pops a number or enters.</p>{/each}
{/if}

<style>
  .grid2 { display: grid; grid-template-columns: 100px minmax(0, 1fr); gap: 2px 10px; align-items: center; }
  .sect2 { font-size: 11px; text-transform: uppercase; letter-spacing: .06em; color: var(--muted); margin: 14px 0 4px; display: flex; gap: 8px; align-items: center; }
  .sect2 button, .sect2 .muted { text-transform: none; letter-spacing: 0; }
  .row { display: inline-flex; gap: 4px; align-items: center; flex-wrap: wrap; }
  .row input[type='number'] { width: 58px; }
  .chk { display: inline-flex; gap: 4px; align-items: center; font-size: 12px; }
  .args { display: grid; grid-template-columns: max-content minmax(0, 1fr); gap: 3px 8px; align-items: center; }
  .args .full { grid-column: 1 / -1; }
  .conds { display: grid; gap: 3px; }
  .react { border: 1px solid var(--border); border-radius: 5px; padding: 4px 6px; margin: 4px 0; display: grid; gap: 3px; font-size: 12px; }
  .mini { padding: 0 6px; font-size: 11px; }
  .small { font-size: 11px; }
  .warn { color: var(--warn); }
  textarea { width: 100%; }
</style>
