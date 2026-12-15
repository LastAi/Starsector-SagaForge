/** #67 U55: the Images page's viewer: point every use of an image at another one. */
import { describe, expect, it } from 'vitest'
import { emptyModel } from '../src/shared/serialize'
import { imageUses, renameImageUses, repointImage } from '../src/shared/imageuses'

function model() {
  const m = emptyModel()
  m.project.illustrations = { hel_great_cat: 'graphics/illustrations/hel_great_cat.png', hel_tyger_vs_rat: 'graphics/illustrations/hel_tyger_vs_rat.png' }
  m.people.push({ id: 'hel_pops', name: { first: 'Pops', last: '' }, portrait: 'graphics/portraits/hel_pops.png' } as never)
  m.quests.push({
    // the quest shares its id with its picture: only the visuals may change
    id: 'hel_great_cat', title: 'The Great Cat',
    nodes: [
      { id: 'last', type: 'dialog', visual: { kind: 'illustration', category: 'illustrations', key: 'hel_great_cat', female: { category: 'illustrations', key: 'hel_great_cat' } }, displays: [{ kind: 'image', category: 'illustrations', key: 'hel_great_cat' }] },
      { id: 'vanilla', type: 'dialog', visual: { kind: 'illustration', category: 'cargo', key: 'hel_great_cat' }, displays: [] },
      { id: 'flag', type: 'action', ops: [{ op: 'set', key: 'hel_great_cat', value: 'true' }] }
    ]
  } as never)
  return m
}

describe('#67 U55: point every use at another image', () => {
  it('moves an illustration\'s visuals by key, and nothing that only shares the name', () => {
    const m = model()
    expect(repointImage(m, 'graphics/illustrations/hel_great_cat.png', 'graphics/illustrations/hel_tyger_vs_rat.png')).toBe(3)
    const q = m.quests[0] as unknown as { id: string; nodes: Record<string, any>[] }
    expect(q.id).toBe('hel_great_cat')
    expect(q.nodes[0].visual.key).toBe('hel_tyger_vs_rat')
    expect(q.nodes[0].visual.female.key).toBe('hel_tyger_vs_rat')
    expect(q.nodes[0].displays[0].key).toBe('hel_tyger_vs_rat')
    expect(q.nodes[1].visual.key).toBe('hel_great_cat') // a vanilla category's own key
    expect(q.nodes[2].ops[0].key).toBe('hel_great_cat') // a memory key
    // the illustration list keeps both pictures
    expect(m.project.illustrations).toEqual({ hel_great_cat: 'graphics/illustrations/hel_great_cat.png', hel_tyger_vs_rat: 'graphics/illustrations/hel_tyger_vs_rat.png' })
    expect(imageUses(m, 'graphics/illustrations/hel_great_cat.png')).toEqual(['Quest "The Great Cat"']) // its id still matches by name
  })
  it('moves paths wherever they are, including the mod\'s own settings', () => {
    const m = model()
    ;(m.project as unknown as Record<string, unknown>).modIcon = 'graphics/portraits/hel_pops.png'
    expect(repointImage(m, 'graphics/portraits/hel_pops.png', 'graphics/portraits/hel_pops_old.png')).toBe(2)
    expect((m.people[0] as unknown as { portrait: string }).portrait).toBe('graphics/portraits/hel_pops_old.png')
    expect((m.project as unknown as Record<string, unknown>).modIcon).toBe('graphics/portraits/hel_pops_old.png')
  })
  it('does nothing for the same image or an empty one', () => {
    const m = model()
    expect(repointImage(m, 'graphics/portraits/hel_pops.png', 'graphics/portraits/hel_pops.png')).toBe(0)
    expect(repointImage(m, '', 'x')).toBe(0)
  })
})

describe('#67 U56: rename an image', () => {
  it('an illustration: its key becomes the new name, every visual and its groups follow', () => {
    const m = model()
    m.project.imageGroups = { illustration: [{ name: 'Act 4', images: ['graphics/illustrations/hel_great_cat.png'] }] } as never
    expect(renameImageUses(m, 'graphics/illustrations/hel_great_cat.png', 'graphics/illustrations/hel_cat_vs_rat.png', 'hel_cat_vs_rat')).toBe(3)
    expect(m.project.illustrations).toEqual({ hel_cat_vs_rat: 'graphics/illustrations/hel_cat_vs_rat.png', hel_tyger_vs_rat: 'graphics/illustrations/hel_tyger_vs_rat.png' })
    const q = m.quests[0] as unknown as { id: string; nodes: Record<string, any>[] }
    expect(q.id).toBe('hel_great_cat')
    expect(q.nodes[0].visual.key).toBe('hel_cat_vs_rat')
    expect(q.nodes[2].ops[0].key).toBe('hel_great_cat')
    expect((m.project.imageGroups as any).illustration[0].images).toEqual(['graphics/illustrations/hel_cat_vs_rat.png'])
  })
  it('a portrait: its path', () => {
    const m = model()
    expect(renameImageUses(m, 'graphics/portraits/hel_pops.png', 'graphics/portraits/hel_pop_chicken.png')).toBe(1)
    expect((m.people[0] as unknown as { portrait: string }).portrait).toBe('graphics/portraits/hel_pop_chicken.png')
  })
})
