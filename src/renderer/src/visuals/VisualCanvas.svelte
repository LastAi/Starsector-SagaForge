<script lang="ts">
  /**
   * #97: a live preview of one visual at its frame's shape: animations run, and the mouse over it
   * drives the parallax and the depth-of-field follow points as in game (the middle = rest, the
   * edges = full shift; `motion` mode: moving the mouse pushes the scene, it drifts back).
   */
  import { onDestroy, onMount } from 'svelte'
  import type { VisualDef } from '../../../shared/visuals'
  import { frameSize } from '../../../shared/visuals'
  import { LiveVisual } from '../../../shared/visplay'
  import { mapMemory } from '../../../shared/vislive'
  import type { Value } from '../../../shared/rules/parse'
  import { drawVisual, ease, followsMouse, isAnimated, type DrawState } from './draw'
  import { ImageStore } from './refs'
  import { drawEnv, liveKeyOf, visualOf } from './env'
  import { handleAt, handlesOf, hitAt, moved, overflowOf, overflowText, resized, toCanvas, turnedTo, type Handle, type LayerPatch, type Pt } from './edit'
  import type { LayerHit } from './draw'
  import type { VisualLayer } from '../../../shared/visuals'


  interface Props {
    visual: VisualDef
    /** Display width in CSS pixels (the height follows the frame's shape). */
    width?: number
    swaps?: Record<string, string>
    focus?: string
    /** A key that restarts the clock when it changes (the animation starts when the visual appears). */
    restart?: unknown
    /** Report the mouse position (−1..1) to the page, e.g. to show which follow point is near. */
    onMouse?: (x: number, y: number) => void
    /** Report loaded image sizes by reference (size advice). */
    onSizes?: (s: Record<string, { w: number; h: number }>) => void
    /** Editing: which layers reach past the edge at rest (index → how far, in words); reported when it changes. */
    onOverflow?: (o: Record<number, string>) => void
    /** Preview values: memory as the visual reads it ($global.x, ...). A change plays like the game (transitions, reactions). */
    values?: Record<string, Value>
    /** Editing (the Visuals page): the selected layer's index, layers hidden here only, and the callbacks. */
    selected?: number | null
    hide?: Set<number>
    onSelect?: (i: number | null) => void
    /** A drag on the selected layer: start (once), each move with what it writes, end. */
    onDrag?: (phase: 'start' | 'move' | 'end', i: number, patch: LayerPatch) => void
    /** Picking points (#97, the face of a dial): a click reports where, as fractions of the frame, instead of selecting; marks shows the points so far. */
    pick?: { onPoint: (fx: number, fy: number) => void; marks: [number, number][] } | null
  }
  let { visual, width = 480, swaps, focus, restart, onMouse, onSizes, values = {}, selected = null, hide, onSelect, onDrag, onOverflow, pick = null }: Props = $props()

  let canvas = $state<HTMLCanvasElement | null>(null)
  const frame = $derived(frameSize(visual))
  const scale = $derived(width / frame[0])
  const height = $derived(Math.round(frame[1] * scale))
  const dpr = typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 1
  let dirty = true
  const store = new ImageStore(() => { dirty = true; reportSizes() })
  const env = drawEnv(store, () => { dirty = true })
  let t0 = performance.now()
  let last = performance.now()
  let target = { x: 0, y: 0 }
  let cur = { x: 0, y: 0 }
  let lastMouse: { x: number; y: number } | null = null
  let raf = 0
  let over = false


  // ---- the live state: rebuilt when the visual (or one inside it) changes or the clock restarts; a change of values plays
  let live: LiveVisual | null = null
  let liveKey = ''
  const valuesKey = (x: Record<string, Value>) => JSON.stringify(x ?? {})
  let lastValues = ''
  $effect(() => {
    const key = `${liveKeyOf(visual)}|${String(restart)}`
    const vals = $state.snapshot(values) as Record<string, Value>
    if (key !== liveKey || !live) {
      liveKey = key
      t0 = performance.now()
      live = new LiveVisual($state.snapshot(visual) as VisualDef, (id) => $state.snapshot(visualOf(id)) as VisualDef | undefined)
      live.refresh(mapMemory(vals), true)
      lastValues = valuesKey(vals)
    } else if (valuesKey(vals) !== lastValues) {
      lastValues = valuesKey(vals)
      live.refresh(mapMemory(vals), false)
    }
    dirty = true
  })
  $effect(() => { void swaps; void focus; void width; void selected; void hide?.size; void pick?.marks.length; dirty = true })


  function reportSizes() {
    if (!onSizes) return
    const out: Record<string, { w: number; h: number }> = {}
    for (const r of [visual.image, ...(visual.images ?? []), ...(visual.layers ?? []).flatMap((l) => [l.image, ...(l.images ?? [])])]) {
      if (!r) continue
      const s = store.refSize(r)
      if (s) out[r] = s
    }
    onSizes(out)
  }

  function frameTick(now: number) {
    raf = requestAnimationFrame(frameTick)
    const dt = Math.min(0.1, (now - last) / 1000)
    last = now
    const mode = visual.parallaxMode ?? 'options'
    if (mode === 'motion') {
      // drifts back to the middle, halving every parallaxReturn seconds
      const ret = visual.parallaxReturn ?? 1
      if (ret > 0) { const k = Math.pow(0.5, dt / ret); target = { x: target.x * k, y: target.y * k } }
    } else if (!over) target = { x: target.x * 0.9, y: target.y * 0.9 }
    const nx = ease(cur.x, target.x, dt), ny = ease(cur.y, target.y, dt)
    const moved = Math.abs(nx - cur.x) > 1e-4 || Math.abs(ny - cur.y) > 1e-4
    cur = { x: nx, y: ny }
    const busy = !!live?.busy()
    live?.tick(dt)
    if (!dirty && !moved && !busy && !isAnimated(visual) && !(followsMouse(visual) && over)) return
    dirty = false
    draw(now)
  }


  // ---- editing: the layers as last drawn, the selected one's outline and handles
  /** Room around the frame for the handles (CSS pixels), when editing. */
  const margin = $derived(onSelect ? 18 : 0)
  let hits: LayerHit[] = []
  let lastOverflow = ''
  let drag: { i: number; handle: Handle; start: Pt; hit: LayerHit; l0: VisualLayer } | null = null
  let cursor = $state('default')

  function draw(now: number) {
    const cv = canvas
    if (!cv) return
    const M = Math.round(margin * dpr)
    const W = Math.round(width * dpr) + 2 * M, H = Math.round(height * dpr) + 2 * M
    if (cv.width !== W) cv.width = W
    if (cv.height !== H) cv.height = H
    const g = cv.getContext('2d')!
    g.setTransform(1, 0, 0, 1, 0, 0)
    g.clearRect(0, 0, W, H)
    g.fillStyle = '#000'
    g.fillRect(M, M, W - 2 * M, H - 2 * M)
    const found: LayerHit[] = []
    const st: DrawState = { t: (now - t0) / 1000, mx: cur.x, my: cur.y, swaps, focus, live: live ?? undefined, hits: onSelect ? found : undefined, hide }
    drawVisual(g, visual, { x: M, y: M, w: W - 2 * M, h: H - 2 * M }, st, env)
    hits = found
    if (onOverflow) {
      const o: Record<number, string> = {}
      for (const h of found) { const x = overflowOf(h); if (x) o[h.i] = overflowText(x) }
      const j = JSON.stringify(o)
      if (j !== lastOverflow) { lastOverflow = j; onOverflow(o) }
    }
    const h = selected != null ? hits.find((x) => x.i === selected) : undefined
    if (h && !pick) outline(g, h)
    if (pick) {
      // the points picked so far: a cross each, joined to the first (the centre)
      g.save()
      g.strokeStyle = '#ffcf4a'
      g.lineWidth = Math.max(1, dpr)
      const pts = pick.marks.map(([fx, fy]) => ({ x: M + fx * (W - 2 * M), y: M + fy * (H - 2 * M) }))
      const s = 6 * dpr
      for (const p of pts) { g.beginPath(); g.moveTo(p.x - s, p.y); g.lineTo(p.x + s, p.y); g.moveTo(p.x, p.y - s); g.lineTo(p.x, p.y + s); g.stroke() }
      for (const p of pts.slice(1)) { g.beginPath(); g.moveTo(pts[0].x, pts[0].y); g.lineTo(p.x, p.y); g.stroke() }
      g.restore()
    }
  }

  function outline(g: CanvasRenderingContext2D, h: LayerHit) {
    if (h.pose) {
      // a posed layer: its turned (and laid) outline and its pivot; it is moved here, sized and turned in the form
      const cs = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([sx, sy]) => toCanvas(h, { x: (sx * h.r.w) / 2, y: (sy * h.r.h) / 2 }))
      g.save()
      g.strokeStyle = '#4fa3ff'
      g.lineWidth = Math.max(1, dpr)
      g.setLineDash([5 * dpr, 3 * dpr])
      g.beginPath(); cs.forEach((p, k) => (k ? g.lineTo(p.x, p.y) : g.moveTo(p.x, p.y))); g.closePath(); g.stroke()
      g.setLineDash([])
      g.fillStyle = '#ffcf4a'
      g.beginPath(); g.arc(h.pose.px, h.pose.py, 3.5 * dpr, 0, Math.PI * 2); g.fill(); g.stroke()
      g.restore()
      return
    }
    const hs = handlesOf(h, dpr)
    const corners = ['nw', 'ne', 'se', 'sw'].map((id) => hs.find((x) => x.id === id)!.p)
    g.save()
    g.strokeStyle = '#4fa3ff'
    g.lineWidth = Math.max(1, dpr)
    g.setLineDash([5 * dpr, 3 * dpr])
    g.beginPath(); corners.forEach((p, k) => (k ? g.lineTo(p.x, p.y) : g.moveTo(p.x, p.y))); g.closePath(); g.stroke()
    g.setLineDash([])
    const rot = hs.find((x) => x.id === 'rotate')!.p
    const top = { x: (corners[0].x + corners[1].x) / 2, y: (corners[0].y + corners[1].y) / 2 }
    g.beginPath(); g.moveTo(top.x, top.y); g.lineTo(rot.x, rot.y); g.stroke()
    g.fillStyle = '#0b0e12'
    const s = 4 * dpr
    for (const p of corners) { g.fillRect(p.x - s, p.y - s, 2 * s, 2 * s); g.strokeRect(p.x - s, p.y - s, 2 * s, 2 * s) }
    g.beginPath(); g.arc(rot.x, rot.y, s + 1, 0, Math.PI * 2); g.fill(); g.stroke()
    g.restore()
  }

  /** The pointer in canvas pixels. */
  const at = (e: MouseEvent): Pt => { const r = canvas!.getBoundingClientRect(); return { x: ((e.clientX - r.left) / r.width) * canvas!.width, y: ((e.clientY - r.top) / r.height) * canvas!.height } }
  const selectedHit = () => (selected != null ? hits.find((x) => x.i === selected) ?? null : null)

  function down(e: PointerEvent) {
    if (pick && e.button === 0 && canvas) {
      const p = at(e), M = Math.round(margin * dpr)
      pick.onPoint((p.x - M) / (canvas.width - 2 * M), (p.y - M) / (canvas.height - 2 * M))
      return
    }
    if (!onSelect || e.button !== 0 || !canvas) return
    const p = at(e)
    const sh = selectedHit()
    let handle = sh ? handleAt(sh, p, dpr) : null
    let hit = handle ? sh : null
    if (!hit) {
      // a click picks the topmost layer under it; on nothing: the visual itself
      hit = hitAt(hits, p)
      if (hit?.i !== selected) onSelect(hit ? hit.i : null)
      handle = hit ? 'move' : null
    }
    if (!hit || !handle || !onDrag) return
    const l0 = visual.layers?.[hit.i]
    if (!l0) return
    drag = { i: hit.i, handle, start: p, hit, l0: $state.snapshot(l0) as VisualLayer }
    canvas.setPointerCapture(e.pointerId)
    onDrag('start', hit.i, {})
    e.preventDefault()
  }

  function dragMove(e: PointerEvent) {
    if (!drag) { hover(e); return }
    const p = at(e), d = drag
    const patch: LayerPatch = d.handle === 'move' ? moved(d.hit, d.l0, p.x - d.start.x, p.y - d.start.y, e.altKey ? 0 : 6 * dpr)
      : d.handle === 'rotate' ? turnedTo(d.hit, p, e.shiftKey)
      : resized(d.hit, d.l0, d.handle, p, e.shiftKey)
    onDrag?.('move', d.i, patch)
  }

  function up(e: PointerEvent) {
    if (!drag) return
    const i = drag.i
    drag = null
    canvas?.releasePointerCapture(e.pointerId)
    onDrag?.('end', i, {})
  }

  function hover(e: PointerEvent) {
    if (pick) { cursor = 'crosshair'; return }
    if (!onSelect) return
    const p = at(e), sh = selectedHit()
    const hd = sh ? handleAt(sh, p, dpr) : null
    cursor = hd === 'rotate' ? 'grab' : hd === 'nw' || hd === 'se' ? 'nwse-resize' : hd === 'ne' || hd === 'sw' ? 'nesw-resize' : hd === 'move' || hitAt(hits, p) ? 'move' : 'default'
  }

  function move(e: MouseEvent) {
    // the scene holds still while a layer is dragged
    if (drag) return
    const r = (e.currentTarget as HTMLElement).getBoundingClientRect()
    const mx = margin, w = r.width - 2 * mx, h = r.height - 2 * mx
    const x = Math.max(-1, Math.min(1, ((e.clientX - r.left - mx) / w) * 2 - 1))
    const y = Math.max(-1, Math.min(1, -(((e.clientY - r.top - mx) / h) * 2 - 1)))
    if ((visual.parallaxMode ?? 'options') === 'motion') {
      // moving a quarter of the width at once shifts it fully (SagaLib MOTION_GAIN 2 over half the reach)
      if (lastMouse) target = { x: Math.max(-1, Math.min(1, target.x + (x - lastMouse.x) * 2)), y: Math.max(-1, Math.min(1, target.y + (y - lastMouse.y) * 2)) }
      lastMouse = { x, y }
    } else target = { x, y }
    over = true
    onMouse?.(x, y)
  }

  onMount(() => { raf = requestAnimationFrame(frameTick) })
  onDestroy(() => cancelAnimationFrame(raf))
</script>

<!-- svelte-ignore a11y_no_static_element_interactions -->
<div class="vc" class:edit={margin > 0} style="width:{width + 2 * margin}px;height:{height + 2 * margin}px;cursor:{cursor}" onmousemove={move} onmouseleave={() => { if (!drag) { over = false; lastMouse = null } }}>
  <canvas bind:this={canvas} style="width:{width + 2 * margin}px;height:{height + 2 * margin}px" onpointerdown={down} onpointermove={dragMove} onpointerup={up} onpointercancel={up}></canvas>
</div>

<style>
  .vc { position: relative; background: #000; border: 1px solid var(--border); }
  .vc.edit { background: #0b0e12; border-style: dashed; }
  canvas { display: block; touch-action: none; }
</style>
