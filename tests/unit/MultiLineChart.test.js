import { describe, it, expect } from 'vitest'
import { mount } from '@vue/test-utils'
import MultiLineChart from '../../src/components/charts/MultiLineChart.vue'

const twoSeries = [
  { name: 'rape', points: [{ x: 2018, y: 10 }, { x: 2019, y: 12 }, { x: 2020, y: 15 }] },
  { name: 'migration', points: [{ x: 2018, y: 100 }, { x: 2019, y: 90 }, { x: 2020, y: 80 }] },
]

describe('MultiLineChart', () => {
  it('renders a legend + one path per series with distinct colours', () => {
    const w = mount(MultiLineChart, { props: { series: twoSeries, xIsNumeric: true } })
    expect(w.find('[data-testid="mlc-legend"]').exists()).toBe(true)
    expect(w.find('[data-testid="mlc-legend"]').text()).toContain('rape')
    expect(w.find('[data-testid="mlc-legend"]').text()).toContain('migration')
    const paths = w.findAll('path.mlc-line')
    expect(paths.length).toBe(2)
    expect(paths[0].attributes('stroke')).not.toBe(paths[1].attributes('stroke'))
  })

  // The owner, 2026-11-20: a year axis read "2.0K, 2.0K, 2.0K".
  it('prints a year axis as years', () => {
    const w = mount(MultiLineChart, { props: { series: twoSeries, xIsNumeric: true } })
    const ticks = w.findAll('text.mlc-tick').map((t) => t.text())
    expect(ticks).toEqual(expect.arrayContaining(['2018', '2019', '2020']))
    expect(ticks.some((t) => /K$/.test(t) && t.startsWith('2.0'))).toBe(false)
  })

  // Seen in an exported answer chart, 2026-11-20: 0, 513, 1.0K, 1.5K...
  it('puts the y axis on round numbers', () => {
    const prices = [{ name: 'PT', points: [{ x: 2010, y: 1100 }, { x: 2023, y: 2440 }] }]
    const w = mount(MultiLineChart, { props: { series: prices, xIsNumeric: true } })
    const y = w.findAll('text.mlc-tick').map((t) => t.text()).filter((t) => !/^20\d\d$/.test(t))
    expect(y).toEqual(['0', '500', '1.0K', '1.5K', '2.0K', '2.5K'])
  })

  it('still compacts a large numeric x', () => {
    const big = [{ name: 'a', points: [{ x: 25000, y: 1 }, { x: 1500000, y: 2 }] }]
    const w = mount(MultiLineChart, { props: { series: big, xIsNumeric: true } })
    const ticks = w.findAll('text.mlc-tick').map((t) => t.text())
    expect(ticks).toEqual(expect.arrayContaining(['25.0K', '1.5M']))
  })

  it('single series has a path but no legend box', () => {
    const w = mount(MultiLineChart, { props: { series: [twoSeries[0]], xIsNumeric: true } })
    expect(w.find('[data-testid="mlc-legend"]').exists()).toBe(false)
    expect(w.findAll('path.mlc-line').length).toBe(1)
  })

  it('spreads direct labels of lines that end close together', () => {
    const close = [
      { name: 'On capital', points: [{ x: 2020, y: 0.3 }, { x: 2021, y: 0.5 }] },
      { name: 'On labour', points: [{ x: 2020, y: 0.4 }, { x: 2021, y: 0.48 }] },
      { name: 'On profits', points: [{ x: 2020, y: 0.2 }, { x: 2021, y: 0.27 }] },
    ]
    const w = mount(MultiLineChart, { props: { series: close, xIsNumeric: true } })
    const ys = Object.fromEntries(w.findAll('text.mlc-endlbl').map((t) => [t.text(), Number(t.attributes('y'))]))
    expect(Math.abs(ys['On capital'] - ys['On labour'])).toBeGreaterThanOrEqual(12)
    // Order kept: the higher value's label stays above.
    expect(ys['On capital']).toBeLessThan(ys['On labour'])
    expect(ys['On profits']).toBeGreaterThan(ys['On labour'])
  })

  it('empty series shows the empty state', () => {
    const w = mount(MultiLineChart, { props: { series: [] } })
    expect(w.text()).toContain('No series to plot')
  })

  it('hover surfaces a crosshair tooltip with each series value', async () => {
    const w = mount(MultiLineChart, { props: { series: twoSeries, xIsNumeric: true }, attachTo: document.body })
    const svg = w.find('svg.mlc-svg')
    svg.element.getBoundingClientRect = () => ({ left: 0, top: 0, width: 760, height: 340 })
    await svg.trigger('pointermove', { clientX: 0, clientY: 100 })
    const tt = w.find('[data-testid="mlc-tooltip"]')
    expect(tt.exists()).toBe(true)
    expect(tt.text()).toContain('rape')
    expect(tt.text()).toContain('migration')
    w.unmount()
  })

  it('tap (pointerdown) surfaces the tooltip too — mobile parity', async () => {
    const w = mount(MultiLineChart, { props: { series: twoSeries, xIsNumeric: true }, attachTo: document.body })
    const svg = w.find('svg.mlc-svg')
    svg.element.getBoundingClientRect = () => ({ left: 0, top: 0, width: 760, height: 340 })
    await svg.trigger('pointerdown', { clientX: 380, clientY: 100 })
    const tt = w.find('[data-testid="mlc-tooltip"]')
    expect(tt.exists()).toBe(true)
    expect(tt.text()).toContain('rape')
    w.unmount()
  })
})
