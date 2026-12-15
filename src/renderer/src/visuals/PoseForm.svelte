<script lang="ts">
  /**
   * #97 the clock (user, 2026-12-02): an image or hand layer's pose. Pivot: the point it turns and
   * scales around (click it on the picture). Hand: a dial's hand turned by value / max. Turn and grow
   * from memory, gliding over its ease. Face: the surface it lies on, seen at an angle (three clicks
   * on the preview: the centre, 12 and 3 o'clock). SagaLib core/Pose draws it the same way in game.
   */
  import Field from '../ui/Field.svelte'
  import { ImageStore } from './refs'
  import { TURN_WAYS, lookImages, type VisualLayer } from '../../../shared/visuals'

  interface Props {
    layer: VisualLayer
    edit: (fn: (l: VisualLayer) => void) => void
    /** Memory keys known in the mod (suggestions). */
    keys: string[]
    /** Start picking the face on the preview (three clicks); null while it isn't possible. */
    onPickFace: () => void
    /** What the face picking asks for now ("Click the face's centre…"), or null. */
    picking: string | null
    onCancelPick: () => void
  }
  let { layer: l, edit, keys, onPickFace, picking, onCancelPick }: Props = $props()

  const hand = $derived(l.type === 'hand')
  const listId = `pf-keys-${Math.random().toString(36).slice(2, 8)}`
  const num = (s: string): number | undefined => (s.trim() === '' || !Number.isFinite(Number(s)) ? undefined : Number(s))
  /** A number, a memory key or a {$key} text: numbers stay numbers. */
  const valueOf = (s: string): string | number | undefined => { const x = s.trim(); if (!x) return undefined; const n = Number(x); return Number.isFinite(n) && /^-?[\d.]+$/.test(x) ? n : x }
  function set<K extends keyof VisualLayer>(k: K, v: VisualLayer[K] | undefined) { edit((x) => { if (v === undefined) delete x[k]; else x[k] = v }) }
  const setNum = <K extends 'start' | 'sweep' | 'points' | 'ease'>(k: K, s: string, dflt: number) => { const n = num(s); set(k, n === undefined || n === dflt ? undefined : n) }

  // ---- the pivot, clicked on the picture
  const PW = 120, PH = 120
  let canvas = $state<HTMLCanvasElement | null>(null)
  let tick = $state(0)
  const store = new ImageStore(() => tick++)
  const dpr = typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 1
  let fitted = { x: 0, y: 0, w: 0, h: 0 }
  const ref = $derived(lookImages(l)[0] ?? '')
  $effect(() => {
    void tick
    const o = l.origin
    const cv = canvas
    if (!cv) return
    cv.width = Math.round(PW * dpr); cv.height = Math.round(PH * dpr)
    const g = cv.getContext('2d')!
    g.clearRect(0, 0, cv.width, cv.height)
    const im = ref && !ref.includes('{$') ? store.ref(ref) : null
    const iw = im ? (im as HTMLImageElement).naturalWidth || im.width : 0, ih = im ? (im as HTMLImageElement).naturalHeight || im.height : 0
    // the layer's own shape (its size, else the image's)
    const lw = l.width || iw, lh = l.height || ih
    if (!lw || !lh) { fitted = { x: 0, y: 0, w: 0, h: 0 }; return }
    const k = Math.min(cv.width / lw, cv.height / lh)
    fitted = { x: (cv.width - lw * k) / 2, y: (cv.height - lh * k) / 2, w: lw * k, h: lh * k }
    g.fillStyle = '#1a2028'
    g.fillRect(fitted.x, fitted.y, fitted.w, fitted.h)
    if (im) g.drawImage(im, fitted.x, fitted.y, fitted.w, fitted.h)
    const [ox, oy] = o ?? [0.5, 0.5]
    const px = fitted.x + ox * fitted.w, py = fitted.y + oy * fitted.h
    g.strokeStyle = o ? '#ffcf4a' : '#6c7a89'
    g.fillStyle = o ? '#ffcf4a' : 'transparent'
    g.lineWidth = Math.max(1, dpr)
    g.beginPath(); g.arc(px, py, 4 * dpr, 0, Math.PI * 2); g.fill(); g.stroke()
    g.beginPath(); g.moveTo(px - 9 * dpr, py); g.lineTo(px + 9 * dpr, py); g.moveTo(px, py - 9 * dpr); g.lineTo(px, py + 9 * dpr); g.stroke()
  })
  function pivotAt(e: MouseEvent) {
    if (!canvas || !fitted.w) return
    const r = canvas.getBoundingClientRect()
    const x = ((e.clientX - r.left) / r.width) * canvas.width, y = ((e.clientY - r.top) / r.height) * canvas.height
    const fx = Math.round(((x - fitted.x) / fitted.w) * 1000) / 1000, fy = Math.round(((y - fitted.y) / fitted.h) * 1000) / 1000
    edit((z) => { z.origin = [Math.max(-1, Math.min(2, fx)), Math.max(-1, Math.min(2, fy))] })
  }
  const POINTS: [number, string][] = [[0, 'up'], [90, 'right'], [180, 'down'], [270, 'left']]
</script>

<div class="sect2">{hand ? 'Hand' : 'Turn and pivot'} <span class="muted">{hand ? 'turned by a value, like a clock' : 'turned and scaled by memory, around a point you choose'}</span></div>
<div class="grid2">
  <Field label="Pivot" help="The point it turns and scales around, and that sits at its position (x, y): click it on the picture (a hand: the round end at the dial's centre). Off: its anchor places it and it turns around its middle.">
    <span class="row top">
      <canvas bind:this={canvas} class="pv" style="width:{PW}px;height:{PH}px" onclick={pivotAt} title="Click the point it turns around"></canvas>
      <span class="col">
        <label class="chk"><input type="checkbox" checked={!!l.origin} onchange={(e) => { const c = e.currentTarget.checked; edit((x) => { if (c) x.origin = [0.5, 0.5]; else delete x.origin }) }} /> own pivot</label>
        {#if l.origin}
          <span class="row">x <input type="number" step="0.01" value={l.origin[0]} onchange={(e) => { const n = num(e.currentTarget.value); if (n !== undefined) edit((x) => { x.origin = [n, x.origin?.[1] ?? 0.5] }) }} />
            y <input type="number" step="0.01" value={l.origin[1]} onchange={(e) => { const n = num(e.currentTarget.value); if (n !== undefined) edit((x) => { x.origin = [x.origin?.[0] ?? 0.5, n] }) }} /></span>
          <span class="muted small">fractions of the layer from its top-left</span>
        {:else}<span class="muted small">click the picture to set one</span>{/if}
      </span>
    </span>
  </Field>
  {#if hand}
    <Field label="Value" help={"What the hand shows: a number, a memory key ($global.hour) or a text with {$key}. Value ÷ max of the sweep: 3 of 12 is a quarter turn."}>
      <span class="row"><input class="mono" type="text" list={listId} style="width:160px" placeholder="$global.hour" value={l.value ?? ''} onchange={(e) => set('value', valueOf(e.currentTarget.value))} />
        of <input class="mono" type="text" list={listId} style="width:70px" placeholder="12" value={l.max ?? ''} onchange={(e) => set('max', valueOf(e.currentTarget.value))} /></span>
    </Field>
    <Field label="Dial" help="Degrees clockwise from 12 o'clock: where value 0 points (start) and how far max goes (sweep: 360 for a clock, which goes round; less for a gauge's needle, which stops at its ends).">
      <span class="row">start <input type="number" step="1" value={l.start ?? 0} onchange={(e) => setNum('start', e.currentTarget.value, 0)} />° sweep <input type="number" step="1" value={l.sweep ?? 360} onchange={(e) => setNum('sweep', e.currentTarget.value, 360)} />°</span>
    </Field>
    <Field label="Points" help="Which way the picture points as drawn (an arrow drawn pointing down: down). The hand turns from there.">
      <span class="row"><select value={POINTS.some(([d]) => d === (l.points ?? 0)) ? String(l.points ?? 0) : 'other'} onchange={(e) => { const s = e.currentTarget.value; if (s !== 'other') setNum('points', s, 0) }}>{#each POINTS as [d, n] (d)}<option value={String(d)}>{n}</option>{/each}<option value="other">other</option></select>
        <input type="number" step="1" value={l.points ?? 0} onchange={(e) => setNum('points', e.currentTarget.value, 0)} />°</span>
    </Field>
  {/if}
  <Field label="Turn" help={"Degrees counter-clockwise added to its turn, from memory: a number, a $key or a text with {$key} (empty: none). A hand adds it to the value's angle."}>
    <input class="mono" type="text" list={listId} style="width:160px" placeholder="none" value={l.turn ?? ''} onchange={(e) => set('turn', valueOf(e.currentTarget.value))} />
  </Field>
  <Field label="Grow" help={"A scale it is multiplied by, from memory (1 = as it is; empty: none). It grows around the pivot."}>
    <input class="mono" type="text" list={listId} style="width:160px" placeholder="none" value={l.grow ?? ''} onchange={(e) => set('grow', valueOf(e.currentTarget.value))} />
  </Field>
  <Field label="Glide" help="Seconds a change of value, turn or grow glides over (0: at once), and which way round a turn goes: the short way, always clockwise / counter-clockwise, or exact: to the angle as read, whole turns included (a minute hand that reads hours spins once round an hour).">
    <span class="row"><input type="number" step="0.1" min="0" value={l.ease ?? 0.4} onchange={(e) => setNum('ease', e.currentTarget.value, 0.4)} /> s
      <select value={l.turnWay ?? 'short'} onchange={(e) => { const s = e.currentTarget.value; set('turnWay', s === 'short' ? undefined : (s as VisualLayer['turnWay'])) }}>{#each TURN_WAYS as w (w)}<option value={w}>{w === 'short' ? 'the short way' : w === 'exact' ? 'exact (whole turns)' : w}</option>{/each}</select></span>
  </Field>
  <Field label="Face" help="The surface it lies on when the picture shows it at an angle (a clock face turned away): click the face's centre, then its 12, then its 3 o'clock on the preview. The layer is drawn flat, then laid on the face, so it follows the face's ellipse as it turns and is thinner where the face is foreshortened. Its size is as seen pointing at 12: a hand as long as the way to the 12 mark reaches the 3 mark at 3. The centre click also places it (its pivot goes there).">
    <span class="col">
      {#if picking}<span class="row"><span class="pick">{picking}</span><button class="mini" onclick={onCancelPick}>Cancel</button></span>
      {:else}
        <span class="row"><button class="mini" onclick={onPickFace} title="Three clicks on the preview: centre, 12, 3">{l.plane ? 'Pick the face again' : 'Pick the face'}…</button>
          {#if l.plane}<button class="mini" onclick={() => edit((x) => { delete x.plane })}>Flat</button>{/if}</span>
        {#if l.plane}<span class="muted small mono">12: {l.plane.up[0]}, {l.plane.up[1]} · 3: {l.plane.right[0]}, {l.plane.right[1]} (from the pivot, the visual's pixels)</span>{:else}<span class="muted small">flat: facing the viewer</span>{/if}
      {/if}
    </span>
  </Field>
</div>
<datalist id={listId}>{#each keys as k (k)}<option value={k}></option>{/each}</datalist>

<style>
  .pv { cursor: crosshair; background: #0b0e12; border: 1px solid var(--border); border-radius: 2px; flex: none; }
  .top { align-items: flex-start; }
  .col { display: flex; flex-direction: column; gap: 4px; }
  .pick { color: #ffcf4a; font-size: 12px; }
  .grid2 { display: grid; grid-template-columns: 100px minmax(0, 1fr); gap: 2px 10px; align-items: center; }
  .sect2 { font-size: 11px; text-transform: uppercase; letter-spacing: .06em; color: var(--muted); margin: 14px 0 4px; display: flex; gap: 8px; align-items: center; }
  .sect2 .muted { text-transform: none; letter-spacing: 0; }
  .row { display: inline-flex; gap: 4px; align-items: center; flex-wrap: wrap; }
  .row input[type='number'] { width: 58px; }
  .chk { display: inline-flex; gap: 4px; align-items: center; font-size: 12px; }
  .mini { padding: 0 6px; font-size: 11px; }
  .small { font-size: 11px; }
</style>
