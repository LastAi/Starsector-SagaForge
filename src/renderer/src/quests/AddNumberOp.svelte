<script lang="ts">
  /**
   * #97 (user, 2026-12-01: "not viable to have such a hard to use box"): the "Add to a number" action
   * (SagaLib 1.5 SF_Add) as a small form. The number is picked from the quest's number variables (or
   * a new one made here, or any memory key); add or take away an amount; optional lowest and highest
   * values; a sentence says what it does.
   */
  import type { ActionOp, QuestVar } from '../../../shared/model'
  import { varKey } from '../../../shared/play'

  type AddOp = Extract<ActionOp, { op: 'add' }>
  interface Props {
    op: AddOp
    qid: string
    variables: QuestVar[]
    /** Change one field of the op. */
    onSet: (k: 'key' | 'by' | 'min' | 'max', v: string | undefined) => void
    /** Make a number variable in the quest (starting at 0) and use it. */
    onNewVariable: (name: string) => void
  }
  let { op, qid, variables, onSet, onNewVariable }: Props = $props()

  const numbers = $derived(variables.filter((v) => v.type === 'number'))
  const ownKey = $derived(numbers.find((v) => varKey(qid, v.name) === op.key))
  let other = $state(false)
  const showOther = $derived(other || (!ownKey && !!op.key))

  const taking = $derived(op.by.trim().startsWith('-'))
  const amount = $derived(op.by.trim().replace(/^-/, ''))
  const isKey = (s: string) => s.trim().startsWith('$')
  function setBy(take: boolean, amt: string) {
    const a = amt.trim() || '1'
    onSet('by', take && !isKey(a) ? `-${a}` : a)
  }

  let naming = $state(false)
  let newName = $state('')
  function makeVar() {
    const n = newName.trim().replace(/[^A-Za-z0-9_]+/g, '_').replace(/^_+|_+$/g, '')
    if (!n) return
    onNewVariable(n)
    naming = false; newName = ''; other = false
  }

  const name = $derived(ownKey ? ownKey.name : op.key || 'the number')
  const said = $derived.by(() => {
    const amt = amount || '1'
    const verb = taking ? `Takes ${amt} from` : `Adds ${amt} to`
    const lo = op.min?.trim(), hi = op.max?.trim()
    const limits = lo && hi ? `; it stays between ${lo} and ${hi}` : lo ? `; it never goes below ${lo}` : hi ? `; it never goes above ${hi}` : '; no limits'
    return `${verb} ${name}${limits}. Unset counts as 0.`
  })
</script>

<div class="addnum">
  <label class="lab" for="an-key">Number</label>
  <div class="cell">
    {#if naming}
      <!-- svelte-ignore a11y_autofocus -->
      <input type="text" class="mono" placeholder="name, e.g. hearts" bind:value={newName} autofocus onkeydown={(e) => { if (e.key === 'Enter') makeVar(); if (e.key === 'Escape') naming = false }} />
      <button class="mini primary" onclick={makeVar} disabled={!newName.trim()}>Make it</button>
      <button class="mini" onclick={() => (naming = false)}>Cancel</button>
    {:else}
      <select id="an-key" value={showOther ? '__other' : op.key} onchange={(e) => { const v = e.currentTarget.value; if (v === '__other') { other = true; return } other = false; onSet('key', v) }}>
        {#each numbers as v (v.name)}<option value={varKey(qid, v.name)}>{v.name} (this quest, starts at {v.initial || '0'})</option>{/each}
        {#if !numbers.length}<option value="" disabled>no number variables yet</option>{/if}
        <option value="__other">Another memory key…</option>
      </select>
      <button class="mini" title="A number variable of this quest, starting at 0 (listed under Variables)" onclick={() => { naming = true; newName = '' }}>+ New number</button>
    {/if}
  </div>
  {#if showOther && !naming}
    <span></span>
    <input class="mono wide" type="text" placeholder="$global.my_count" value={op.key} title="Any memory key that holds a number ($global.…, $player.…)" onchange={(e) => onSet('key', e.currentTarget.value.trim())} />
  {/if}

  <label class="lab" for="an-amt">Change</label>
  <div class="cell">
    <select value={taking ? 'take' : 'add'} onchange={(e) => setBy(e.currentTarget.value === 'take', amount)}>
      <option value="add">Add</option>
      <option value="take" disabled={isKey(amount)}>Take away</option>
    </select>
    <input id="an-amt" class="mono amt" type="text" value={amount} title="A number, or a memory key holding one (a key can only be added)" onchange={(e) => setBy(taking, e.currentTarget.value)} />
  </div>

  <span class="lab">Limits</span>
  <div class="cell">
    <label>never below <input class="mono lim" type="text" placeholder="none" value={op.min ?? ''} title="The lowest it goes: a number or a memory key; empty: no limit" onchange={(e) => onSet('min', e.currentTarget.value.trim() || undefined)} /></label>
    <label>never above <input class="mono lim" type="text" placeholder="none" value={op.max ?? ''} title="The highest it goes: a number or a memory key; empty: no limit" onchange={(e) => onSet('max', e.currentTarget.value.trim() || undefined)} /></label>
  </div>

  <span></span>
  <div class="said">{said}</div>
</div>

<style>
  .addnum { display: grid; grid-template-columns: 64px minmax(0, 1fr); gap: 6px 8px; align-items: center; margin: 4px 0; }
  .lab { font-size: 12px; color: var(--muted); }
  .cell { display: flex; flex-wrap: wrap; gap: 6px; align-items: center; min-width: 0; }
  .cell select { flex: 1 1 200px; min-width: 0; }
  .cell label { display: inline-flex; gap: 4px; align-items: center; font-size: 12px; }
  .wide { width: 100%; }
  .amt { width: 110px; }
  .lim { width: 80px; }
  .said { font-size: 12px; padding: 4px 8px; border-left: 2px solid var(--accent, #6af); }
  .mini { padding: 0 6px; font-size: 11px; }
</style>
