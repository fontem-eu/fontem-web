/**
 * Wealth on the country pages: a member state's Wealth tab (adults from
 * WID.world, households from the ECB, never blended) and the member states
 * ranked on /countries.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { mount, flushPromises } from '@vue/test-utils'
import { createRouter, createMemoryHistory } from 'vue-router'
import { makeTestI18n } from './helpers/i18n.js'

vi.mock('../../src/components/charts/MultiLineChart.vue', () => ({
  default: {
    name: 'MultiLineChart',
    props: { series: Array, events: Array, formatValue: Function, yLabel: String, xIsNumeric: Boolean },
    template: '<div data-testid="chart-stub" />',
  },
}))
vi.mock('../../src/api/countries.js', () => ({
  getCountry: vi.fn(),
  getCountryTrade: vi.fn(),
  getCountryTradeSeries: vi.fn(),
  getCountryEvents: vi.fn(async () => ({ events: [], sources: {} })),
  listCountries: vi.fn(),
  getCountryWealth: vi.fn(),
  listCountryWealth: vi.fn(),
  getCountryRrfRecipients: vi.fn(),
  getCountryOwnership: vi.fn(),
}))

import * as api from '../../src/api/countries.js'
import CountryView from '../../src/views/CountryView.vue'
import CountriesView from '../../src/views/CountriesView.vue'
import StackedShareBars from '../../src/components/charts/StackedShareBars.vue'
import { ApiError } from '../../src/api/apiError.js'

const member = (code, iso2, label) => ({
  code, iso2, label, perspective: 'reporter', reporter: true,
  latest_period: '2026-08', latest_full_year: 2025, years: [],
})
const COUNTRIES = {
  FRA: member('FRA', 'FR', 'France'),
  POL: member('POL', 'PL', 'Poland'),
  RUS: { code: 'RUS', iso2: 'RU', label: 'Russia', perspective: 'partner', reporter: false,
    latest_period: '2026-08', latest_full_year: 2025, years: [] },
}

const FRANCE_WID = {
  year: 2024, price_year: 2025, currency: 'EUR', adults: 52_956_956, average_eur: 276775.2,
  groups: [
    { group: 'p0p50', fraction: 0.5, share: 0.0484, average_eur: 26775.3, threshold_eur: null, adults: 26_478_478 },
    { group: 'p50p90', fraction: 0.4, share: 0.3529, average_eur: 235569.9, threshold_eur: 105711.5, adults: 21_182_782 },
    { group: 'p90p100', fraction: 0.1, share: 0.5988, average_eur: 1657265.6, threshold_eur: 557433.7, adults: 5_295_696 },
    { group: 'p99p100', fraction: 0.01, share: 0.2768, average_eur: 7661066.1, threshold_eur: 2253056.5, adults: 529_570 },
    { group: 'p99.999p100', fraction: 0.00001, share: 0.0558, average_eur: 1543616946.6, threshold_eur: 798715008, adults: 530 },
  ],
  history: [
    { year: 1913, top10: 0.85, top1: 0.55 },
    { year: 2024, bottom50: 0.0484, middle40: 0.3529, top10: 0.5988, top1: 0.2768 },
  ],
}
const FRANCE_ECB = {
  period: '2026-Q1', top10: 0.5464, top5: 0.4084, bottom50: 0.0496, gini: 0.7097,
  median_eur: 174423.68, mean_eur: 438079.53,
  history: [
    { period: '2025-Q4', top10: 0.541, bottom50: 0.05 },
    { period: '2026-Q1', top10: 0.5464, top5: 0.4084, bottom50: 0.0496, gini: 0.7097 },
  ],
  composition_period: '2026-Q1',
  composition: [
    { group: 'B50', net_eur: 43460, assets_eur: { housing: 46230, deposits: 21260 }, liabilities_eur: { mortgages: 23670 } },
    { group: 'D6', net_eur: 220080, assets_eur: { housing: 221360, deposits: 45270 }, liabilities_eur: {} },
    { group: 'D10', net_eur: 2394440, assets_eur: { housing: 1098470, unlisted_equity: 375110, debt_securities: 0 }, liabilities_eur: {} },
  ],
}
const WEALTH = {
  FRA: { code: 'FRA', iso2: 'FR', wid: FRANCE_WID, ecb: FRANCE_ECB, sources: [] },
  POL: { code: 'POL', iso2: 'PL', wid: { ...FRANCE_WID, history: [] }, ecb: null, sources: [] },
}

const COMPARISON = {
  countries: [
    { code: 'AUT', iso2: 'AT', wid: { year: 2024, top1: 0.3023, top10: 0.6171, bottom50: 0.0311 },
      ecb: { period: '2026-Q1', top10: 0.6259 } },
    { code: 'BEL', iso2: 'BE', wid: { year: 2024, top1: 0.1553, top10: 0.526, bottom50: 0.074 },
      ecb: { period: '2026-Q1', top10: 0.5439 } },
    { code: 'POL', iso2: 'PL', wid: { year: 2023, top1: 0.2992, top10: 0.6, bottom50: 0.05 }, ecb: null },
  ],
  sources: [],
}

beforeEach(() => {
  vi.clearAllMocks()
  api.getCountry.mockImplementation(async (code) => COUNTRIES[code])
  api.getCountryTradeSeries.mockResolvedValue({ series: [] })
  api.getCountryTrade.mockResolvedValue({ rows: [] })
  api.listCountries.mockResolvedValue({ countries: [] })
  api.getCountryWealth.mockImplementation(async (code) => {
    if (WEALTH[code]) return WEALTH[code]
    throw new ApiError(404, 'wealth data covers EU member states only')
  })
  api.listCountryWealth.mockResolvedValue(COMPARISON)
})

async function mountAt(path, component = CountryView) {
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [
      { path: '/country/:code/:view?', component: CountryView },
      { path: '/countries', component: CountriesView },
    ],
  })
  await router.push(path)
  await router.isReady()
  const wrapper = mount(component, { global: { plugins: [router, makeTestI18n()] } })
  await flushPromises()
  return { wrapper, router }
}

const text = (w, id) => w.find(`[data-testid="${id}"]`).text()

describe('Wealth tab', () => {
  it('is offered to member states only', async () => {
    const fr = await mountAt('/country/FRA')
    expect(text(fr.wrapper, 'country-tab-wealth')).toBe('Wealth')
    const ru = await mountAt('/country/RUS')
    expect(ru.wrapper.find('[data-testid="country-tab-wealth"]').exists()).toBe(false)
  })

  it('leads with the shares of the top and the bottom, and the average adult', async () => {
    const { wrapper } = await mountAt('/country/FRA/wealth')
    expect(api.getCountryWealth).toHaveBeenCalledWith('FRA')
    expect(text(wrapper, 'wealth-kpi-top10')).toContain('Top 10%')
    expect(text(wrapper, 'wealth-kpi-top10')).toContain('59.9%')
    expect(text(wrapper, 'wealth-kpi-top1')).toContain('27.7%')
    expect(text(wrapper, 'wealth-kpi-bottom50')).toContain('Bottom 50%')
    expect(text(wrapper, 'wealth-kpi-bottom50')).toContain('4.8%')
    expect(text(wrapper, 'wealth-kpi-average')).toContain('€277K')
    expect(text(wrapper, 'wealth-kpi-average')).toContain('53M adults')
    // The trade page's "data through" chip says nothing about wealth.
    expect(wrapper.text()).not.toContain('Data through')
  })

  it('lists the top group by group: how many people, what it takes to be one', async () => {
    const { wrapper } = await mountAt('/country/FRA/wealth')
    const rows = wrapper.findAll('[data-testid="wealth-groups"] tbody tr').map((r) => r.text())
    expect(rows[0]).toMatch(/^Bottom 50%/)
    expect(rows[0]).toContain('—')
    expect(rows[1]).toMatch(/^Middle 40%/)
    const top = rows.at(-1)
    expect(top).toMatch(/^Top 0\.001%/)
    expect(top).toContain('530')
    expect(top).toContain('€798.7M')
    expect(top).toContain('€1.5B')
  })

  it('sets the adults beside their wealth, bottom to top', async () => {
    const { wrapper } = await mountAt('/country/FRA/wealth')
    const split = wrapper.findAllComponents(StackedShareBars)[0]
    expect(split.props('parts').map((p) => p.label)).toEqual(
      ['Bottom 50%', 'Middle 40%', 'Next 9%', 'Top 1%'])
    const [adults, wealth] = split.props('rows')
    expect(adults.parts.bottom / adults.parts.top).toBeCloseTo(50)
    // The next 9% hold what the top 10% hold beyond the top 1%.
    expect(wealth.parts.next / wealth.parts.top).toBeCloseTo((0.5988 - 0.2768) / 0.2768)
  })

  it('charts the shares since the series begin', async () => {
    const { wrapper } = await mountAt('/country/FRA/wealth')
    expect(wrapper.text()).toContain('Share of wealth since 1913')
    const chart = wrapper.findAllComponents({ name: 'MultiLineChart' })[0]
    expect(chart.props('xIsNumeric')).toBe(true)
    const series = chart.props('series')
    expect(series.map((s) => s.name)).toEqual(['Top 10%', 'Top 1%', 'Bottom 50%'])
    expect(series[2].points).toEqual([{ x: 2024, y: 0.0484 }])
  })

  it('shows households apart, with what each wealth group owns', async () => {
    const { wrapper } = await mountAt('/country/FRA/wealth')
    expect(wrapper.text()).toContain('Wealth per household, 2026-Q1')
    expect(text(wrapper, 'wealth-ecb-top10')).toContain('54.6%')
    expect(text(wrapper, 'wealth-ecb-median')).toContain('€174K')
    expect(text(wrapper, 'wealth-ecb-gini')).toContain('0.71')
    const composition = wrapper.findAllComponents(StackedShareBars)[1]
    expect(composition.props('rows').map((r) => r.label)).toEqual(['Bottom 50%', 'Decile 6', 'Top 10%'])
    expect(composition.props('rows')[2].note).toBe('net €2.4M')
    expect(composition.props('parts')[0]).toMatchObject({ key: 'housing', label: 'Housing' })
    const second = wrapper.findAllComponents({ name: 'MultiLineChart' })[1]
    expect(second.props('series').map((s) => s.name)).toEqual(['Top 10%', 'Top 5%', 'Bottom 50%'])
    expect(wrapper.text()).toContain('Source: ECB statistics')
    expect(wrapper.text()).toContain('Source: WID.world')
  })

  it('says so when the bottom half owes more than it owns', async () => {
    // Sweden 2024: the bottom 50% hold -10.9% of net wealth.
    const sweden = { ...FRANCE_WID, groups: FRANCE_WID.groups.map((g) => (g.group === 'p0p50'
      ? { ...g, share: -0.1087 } : g)) }
    api.getCountryWealth.mockResolvedValueOnce({ code: 'FRA', iso2: 'FR', wid: sweden, ecb: null, sources: [] })
    const { wrapper } = await mountAt('/country/FRA/wealth')
    expect(text(wrapper, 'wealth-negative')).toContain('Bottom 50%: -10.9% of all net wealth')
    const fr = await mountAt('/country/FRA/wealth')
    expect(fr.wrapper.find('[data-testid="wealth-negative"]').exists()).toBe(false)
  })

  it('says why a member outside the ECB accounts has no household view', async () => {
    const { wrapper } = await mountAt('/country/POL/wealth')
    expect(text(wrapper, 'wealth-no-ecb')).toContain('euro area and Hungary')
    expect(text(wrapper, 'wealth-no-ecb')).toContain('Poland')
  })

  it('tells a non-member\'s reader the figures cover member states', async () => {
    const { wrapper } = await mountAt('/country/RUS/wealth')
    expect(text(wrapper, 'country-wealth-empty')).toContain('member states only')
  })
})

describe('Wealth comparison on /countries', () => {
  const ranking = (w) => w.findAll('[data-testid="wealth-ranking"] li').map((li) => li.text())

  it('ranks the members by the top 1%\'s share and links each to its tab', async () => {
    const { wrapper } = await mountAt('/countries', CountriesView)
    const rows = ranking(wrapper)
    expect(rows[0]).toContain('Austria')
    expect(rows[0]).toContain('30.2%')
    expect(rows.map((r) => r.match(/(Austria|Poland|Belgium)/)[1])).toEqual(['Austria', 'Poland', 'Belgium'])
    // Poland's figure is a year older than the others: it says so.
    expect(rows[1]).toContain('2023')
    expect(wrapper.find('[data-testid="wealth-ranking"] a').attributes('href')).toBe('/country/AUT/wealth')
  })

  it('switches the measure, keeping it in the URL', async () => {
    const { wrapper, router } = await mountAt('/countries', CountriesView)
    await wrapper.find('[data-testid="wealth-metric-bottom50"]').trigger('click')
    await flushPromises()
    expect(router.currentRoute.value.query.wealth).toBe('bottom50')
    expect(ranking(wrapper)[0]).toContain('Belgium')
    await wrapper.find('[data-testid="wealth-metric-households"]').trigger('click')
    await flushPromises()
    // The ECB does not cover Poland: it drops out rather than show zero.
    expect(ranking(wrapper)).toHaveLength(2)
    expect(wrapper.text()).toContain('Source: ECB statistics')
  })
})

describe('StackedShareBars', () => {
  const PARTS = [{ key: 'a', label: 'A' }, { key: 'b', label: 'B' }, { key: 'c', label: 'C' }]

  it('keeps a negative part in the whole, so the other shares stay true', async () => {
    // Shares of a whole of 100 where one part is -10: the others are 60 and 50.
    const wrapper = mount(StackedShareBars, {
      props: { rows: [{ key: 'r', label: 'Row', parts: { a: -10, b: 60, c: 50 } }], parts: PARTS },
      global: { plugins: [makeTestI18n()] },
    })
    const segs = wrapper.findAll('.ssb-seg')
    expect(segs).toHaveLength(2)
    await segs[0].trigger('focus')
    expect(wrapper.find('.ssb-tip').text()).toContain('60%')
    expect(wrapper.find('table').text()).toContain('-10%')
  })

  it('sizes each part by its share and keeps a too-thin one in the table', async () => {
    const wrapper = mount(StackedShareBars, {
      props: { rows: [{ key: 'r', label: 'Row', parts: { a: 300, b: 699, c: 1 } }], parts: PARTS },
      global: { plugins: [makeTestI18n()] },
    })
    const segs = wrapper.findAll('.ssb-seg')
    expect(segs).toHaveLength(2)
    expect(Number(segs[0].element.style.flexGrow)).toBeCloseTo(0.3)
    expect(wrapper.find('table').text()).toContain('0.1%')
    await segs[1].trigger('focus')
    expect(wrapper.find('.ssb-tip').text()).toContain('B')
    expect(wrapper.find('.ssb-tip').text()).toContain('70%')
  })
})
