// #97 milestone 5: Saga › Plugins. A plugin class described once (args, results, the keys it
// writes): the flags registry counts its keys as set where a node runs it, visuals' reads are in the
// registry, samples feed previews, picking it on a node fills args and results; editor only.
import { describe, it, expect } from 'vitest'
import { pluginConversation } from './fixtures/seventynine'
import { buildRegistry, flagProblems } from '../src/shared/flags'
import { describedArgs, newPluginDef, pluginDefOf, pluginSamples, sampleValue, type PluginDef } from '../src/shared/plugins'
import { emptyModel, planTexts, type ModModel } from '../src/shared/serialize'
import type { VisualDef } from '../src/shared/visuals'

const coin: PluginDef = {
  className: 'pga.plugins.CoinFlip', name: 'Coin flip', args: [{ key: 'chance', choices: ['0.25', '0.5'], default: '0.5' }, { key: 'loud' }],
  results: [{ id: 'ok' }, { id: 'bad' }],
  writes: [{ key: '$global.pga_coin_side', type: 'string', sample: 'heads' }, { key: '$global.pga_coin_streak', type: 'number', sample: '3' }, { key: '$global.pga_coin_lucky', sample: 'true' }]
}
const banner: VisualDef = { id: 'pga_coin', format: 'free', width: 100, height: 40, layers: [{ id: 't', type: 'text', text: '{$global.pga_coin_side} x{$global.pga_coin_streak}' }, { id: 'b', type: 'bar', value: '$global.pga_coin_hp', max: 10 }] }
const model = (plugins?: PluginDef[]): ModModel => { const m = emptyModel('pga_'); m.quests.push(pluginConversation()); m.visuals = [banner]; if (plugins) m.plugins = plugins; return m }
const unset = (m: ModModel) => flagProblems(buildRegistry(m, []), 'pga_').filter((p) => p.key?.startsWith('flagunset:')).map((p) => p.key)

describe('Saga › Plugins', () => {
  it('a visual\'s $global reads are in the flags registry: unset ones warn', () => {
    expect(unset(model())).toEqual(expect.arrayContaining(['flagunset:$global.pga_coin_side', 'flagunset:$global.pga_coin_streak', 'flagunset:$global.pga_coin_hp']))
  })

  it('the keys a described plugin writes are set where a node runs it', () => {
    const p = unset(model([coin]))
    expect(p).not.toContain('flagunset:$global.pga_coin_side')
    expect(p).not.toContain('flagunset:$global.pga_coin_streak')
    // one the description doesn't list still warns
    expect(p).toContain('flagunset:$global.pga_coin_hp')
    const e = buildRegistry(model([coin]), []).get('$global.pga_coin_side')!
    expect(e.setBy[0].detail).toContain('written by the plugin pga.plugins.CoinFlip')
  })

  it('a described plugin no node runs sets nothing', () => {
    expect(unset(model([{ ...coin, className: 'pga.plugins.Other' }]))).toContain('flagunset:$global.pga_coin_side')
  })

  it('samples as memory values', () => {
    expect(pluginSamples([coin])).toEqual({ '$global.pga_coin_side': 'heads', '$global.pga_coin_streak': 3, '$global.pga_coin_lucky': true })
    expect(sampleValue({ key: 'x', type: 'bool', sample: 'false' })).toBe(false)
    expect(sampleValue({ key: 'x', type: 'string', sample: '007' })).toBe('007')
  })

  it('picking it on a node: the described args first with their defaults, others kept', () => {
    expect(describedArgs(coin, [{ key: 'extra', value: '1' }, { key: 'loud', value: 'yes' }])).toEqual([{ key: 'chance', value: '0.5' }, { key: 'loud', value: 'yes' }, { key: 'extra', value: '1' }])
    expect(pluginDefOf([coin], ' pga.plugins.CoinFlip ')?.name).toBe('Coin flip')
    expect(newPluginDef('a.B')).toEqual({ className: 'a.B', args: [], results: [], writes: [] })
  })

  it('kept in sagaforge/plugins.json, the editor plan (the export never reads it)', () => {
    const m = model([coin])
    const w = planTexts(m)
    expect(JSON.parse(w['sagaforge/plugins.json']).plugins[0].className).toBe('pga.plugins.CoinFlip')
    expect(planTexts(model())).not.toHaveProperty('sagaforge/plugins.json')
  })
})
