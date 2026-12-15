/**
 * In game, Heliopolis 2026-12-01: content.csv listed the quest and the system hel_persea under one id,
 * and the game merges that file by id: the quest was lost ("unknown quest"). Row ids are unique now;
 * LunaSettings.csv was also listed twice (it looked hand-written).
 */
import { describe, expect, it } from 'vitest'
import { testModFiles } from './fixtures/testmod'
import { SEVEN_E } from './fixtures/phase7/seven_e'

const ids = (csv: string) => csv.trim().split(/\r?\n/).slice(1).map((l) => l.split(',')[0])

describe('content.csv row ids', () => {
  it('a scatter named like the system gets its own row id; every id is listed once', () => {
    const files = testModFiles({ ...SEVEN_E, model: () => { const m = SEVEN_E.model(); m.scatter![0].id = 'sve_range'; return m } })
    const csv = files['data/config/sagaforge/content.csv']
    const list = ids(csv)
    expect(new Set(list).size).toBe(list.length)
    expect(csv).toMatch(/^sve_range,system,data\/sagaforge\/systems\/sve_range\.json,seven_e$/m)
    expect(csv).toMatch(/^sve_range\.scatter,scatter,data\/sagaforge\/scatter\/sve_range\.json,seven_e$/m)
  })
  it('exporting again keeps it so (the old rows are not kept twice)', () => {
    const first = testModFiles(SEVEN_E)
    const again = testModFiles({ ...SEVEN_E, handFiles: { 'data/config/sagaforge/content.csv': first['data/config/sagaforge/content.csv'] } })
    const list = ids(again['data/config/sagaforge/content.csv'])
    expect(new Set(list).size).toBe(list.length)
  })
})
