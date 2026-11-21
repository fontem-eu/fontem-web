/**
 * The Atlas legend shows a blended bar; the map steps through classes. A
 * downloaded picture of a map lists the classes (utils/downloadViz.js reads
 * the data-legend-* entries). The owner, 2026-11-21: map scales were not in
 * the picture.
 */
import { describe, it, expect } from 'vitest'
import { mount } from '@vue/test-utils'
import AtlasLegend from '../../src/widgets/atlas/AtlasLegend.vue'
import { legendStops, NULL_COLOR } from '../../src/widgets/atlas/colorScale.js'

const entries = (w) => w.findAll('[data-legend-label]').map((n) => [n.attributes('data-legend-label'), n.attributes('data-legend-color')])

describe('AtlasLegend, in a downloaded picture', () => {
  it('names each class the map is painted in, then no data', () => {
    const w = mount(AtlasLegend, { props: { bounds: [0, 100], palette: 'blues' } })
    const stops = legendStops({ bounds: [0, 100], palette: 'blues' })
    expect(entries(w)).toEqual([
      ['0–20', stops[0].color], ['20–40', stops[1].color], ['40–60', stops[2].color],
      ['60–80', stops[3].color], ['80–100', stops[4].color], ['no data', NULL_COLOR],
    ])
  })

  it('puts the unit on the upper end of each class', () => {
    const w = mount(AtlasLegend, { props: { bounds: [1000, 6000], unit: 'EUR', showNull: false } })
    expect(entries(w).map(([label]) => label)).toEqual(['1.0k–2.0k EUR', '2.0k–3.0k EUR', '3.0k–4.0k EUR', '4.0k–5.0k EUR', '5.0k–6.0k EUR'])
  })

  it('has one class when every value is the same', () => {
    const w = mount(AtlasLegend, { props: { bounds: [7, 7], showNull: false } })
    expect(entries(w)).toHaveLength(1)
  })
})
