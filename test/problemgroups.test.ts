// #97 M6: alike problems grouped on the Problems page.
import { describe, it, expect } from 'vitest'
import { groupProblems, messageShape } from '../src/shared/problemgroups'
import type { Problem } from '../src/shared/api'

const w = (message: string, area = 'Flags'): Problem => ({ level: 'warning', area, message })

describe('grouping alike problems', () => {
  it('takes the names out of a message', () => {
    expect(messageShape('$global.ctl_b1 is read (visual The table) but nothing sets it.')).toBe('$… is read (visual The table) but nothing sets it.')
    expect(messageShape('Original ctl_bar: "table" wants detail 1.37')).toBe('Original …: "…" wants detail #')
  })
  it('three or more alike are one group, in the place of the first; fewer stay as they are', () => {
    const list = [w('$global.a1 is read but nothing sets it.'), w('Something else'), w('$global.a2 is read but nothing sets it.'), w('$global.a3 is read but nothing sets it.'), w('x "one"', 'Visual'), w('x "two"', 'Visual')]
    const rows = groupProblems(list)
    expect(rows.map((r) => (r.kind === 'group' ? `group ${r.items.length}` : r.p.message))).toEqual(['group 3', 'Something else', 'x "one"', 'x "two"'])
  })
  it('never mixes levels or areas', () => {
    expect(groupProblems([w('$x is bad'), w('$y is bad'), { ...w('$z is bad'), level: 'error' }]).every((r) => r.kind === 'one')).toBe(true)
  })
})

describe('grid crops (Images › Original)', () => {
  it('cuts a sheet into cells in reading order, named as asked', async () => {
    const { gridCrops } = await import('../src/shared/originals')
    const o = { w: 130, h: 64, crops: [{ id: 'b', x: 0, y: 0, w: 1, h: 1 }] }
    const cs = gridCrops(o, { cols: 3, rows: 2, left: 5, right: 5, gapX: 10, gapY: 4, names: ['a', 'b', 'c d'], prefix: 'card_', count: 5 })
    expect(cs.map((c) => c.id)).toEqual(['a', 'b_2', 'c_d', 'card_4', 'card_5'])
    expect(cs[0]).toMatchObject({ x: 5, y: 0, w: 33, h: 30 })
    // no own size: each cell's file follows its uses (user, 2026-12-02); a size given pins them
    expect(cs[0].screenW).toBeUndefined()
    expect(gridCrops(o, { cols: 3, rows: 2, screenW: 60 })[0].screenW).toBe(60)
    expect(cs[4]).toMatchObject({ x: 48, y: 34, w: 34, h: 30 })
    expect(gridCrops(o, { cols: 200, rows: 1 })).toEqual([])
  })
})
