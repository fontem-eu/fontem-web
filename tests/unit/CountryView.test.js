/**
 * Country pages: a member state read from its own declarations, any other
 * country as the mirror of what members declared about it, and a trade tab
 * whose selection lives in the URL.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { mount, flushPromises } from '@vue/test-utils'
import { createRouter, createMemoryHistory } from 'vue-router'
import { makeTestI18n } from './helpers/i18n.js'

vi.mock('../../src/components/charts/MultiLineChart.vue', () => ({
  default: { name: 'MultiLineChart', props: ['series', 'events', 'formatValue', 'yLabel'], template: '<div data-testid="chart-stub" />' },
}))
vi.mock('../../src/api/countries.js', () => ({
  getCountry: vi.fn(),
  getCountryTrade: vi.fn(),
  getCountryTradeSeries: vi.fn(),
  listCountries: vi.fn(),
  getCountryWealth: vi.fn(),
  listCountryWealth: vi.fn(async () => ({ countries: [] })),
}))

import * as api from '../../src/api/countries.js'
import CountryView from '../../src/views/CountryView.vue'
import CountriesView from '../../src/views/CountriesView.vue'
import { countryName, flagOf, sanctionEvents } from '../../src/components/country/countryNames.js'

const GERMANY = {
  code: 'DEU', iso2: 'DE', label: 'Germany', perspective: 'reporter', reporter: true,
  latest_period: '2026-08', latest_full_year: 2025,
  years: [
    { year: 2024, months: 12, imports_eur: 1300e9, exports_eur: 1550e9 },
    { year: 2025, months: 12, imports_eur: 1361.8e9, exports_eur: 1500e9 },
    { year: 2026, months: 8, imports_eur: 873.7e9, exports_eur: 1014.7e9 },
  ],
}
const RUSSIA = {
  code: 'RUS', iso2: 'RU', label: 'Russian Federation (Russia)', perspective: 'partner',
  reporter: false, latest_period: '2026-08', latest_full_year: 2025,
  years: [{ year: 2025, months: 12, imports_eur: 31e9, exports_eur: 36e9 }],
}

function tradeAnswer(params) {
  const byPartner = params.by === 'partner'
  return {
    flow: params.flow, year: params.year || 2025, by: params.by || 'partner', months: 12,
    total: { value_eur: 289.4e9, quantity_kg: 137e9, prev_value_eur: 280e9 },
    row_count: 2,
    rows: byPartner
      ? [{ code: 'NLD', iso2: 'NL', label: 'Netherlands', value_eur: 186.7e9, quantity_kg: 125e9,
           share: 0.645, prev_value_eur: 180e9, monthly_value_eur: Array(12).fill(15.5e9) },
         { code: 'CHN', iso2: 'CN', label: 'China', value_eur: 102.7e9, quantity_kg: 12e9,
           share: 0.355, prev_value_eur: null, monthly_value_eur: Array(12).fill(8.5e9) }]
      : [{ code: params.by === 'chapter' ? '27' : '2709', label: 'Crude petroleum', value_eur: 4e9,
           quantity_kg: 9.7e9, share: 1, prev_value_eur: 6e9, monthly_value_eur: Array(12).fill(0.3e9) }],
  }
}

beforeEach(() => {
  vi.clearAllMocks()
  api.getCountry.mockImplementation(async (code) => {
    if (code === 'DEU') return GERMANY
    if (code === 'RUS') return RUSSIA
    throw new Error('HTTP 404: country not found')
  })
  api.getCountryTrade.mockImplementation(async (_code, params) => tradeAnswer(params))
  api.getCountryTradeSeries.mockResolvedValue({
    series: [{ period: '2022-11', value_eur: 3e9, quantity_kg: 6e9 },
             { period: '2022-12', value_eur: 1e9, quantity_kg: 2e9 }],
  })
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

describe('CountryView', () => {
  it('reads a member state from its own declarations', async () => {
    const { wrapper } = await mountAt('/country/deu')
    expect(api.getCountry).toHaveBeenCalledWith('DEU')
    expect(wrapper.find('[data-testid="country-name"]').text()).toContain('Germany')
    expect(wrapper.find('[data-testid="country-perspective"]').text()).toBe('EU member state')
    expect(wrapper.find('[data-testid="country-tab-imports"]').text()).toBe('Imports')
    const imports = wrapper.find('[data-testid="country-kpi-imports"]').text()
    expect(imports).toContain('€1.4T')
    expect(imports).toContain('2025')
    // Exports minus imports for the latest full year: 1500 − 1361.8 bn.
    expect(wrapper.find('[data-testid="country-kpi-balance"]').text()).toContain('€138.2B')
  })

  it('says a non-member page is its trade with the EU, as members declared it', async () => {
    const { wrapper } = await mountAt('/country/RUS')
    expect(wrapper.find('[data-testid="country-perspective"]').text()).toContain('Not an EU member')
    expect(wrapper.find('[data-testid="country-tab-exports"]').text()).toBe('Exports to the EU')
    expect(wrapper.find('[data-testid="country-overview"]').text()).toContain('does not report to Eurostat')
    // Grouped by partner, the mirror's import list is members SELLING to it.
    expect(wrapper.text()).toContain('EU members selling to it')
  })

  it('marks the sanctions milestones on Russia\'s timeline', async () => {
    const { wrapper } = await mountAt('/country/RUS')
    const chart = wrapper.findComponent({ name: 'MultiLineChart' })
    const marks = chart.props('events').map((e) => e.x)
    expect(marks).toContain('2022-12')
    expect(marks).toEqual(expect.arrayContaining(['2008-08', '2014-03', '2014-08']))
    expect(chart.props('events').find((e) => e.x === '2014-03').label).toBe('Russia annexes Crimea')
  })

  it('warns that a mirror before 1999 covers only the members of the time', async () => {
    const overview = (w) => w.find('[data-testid="country-mirror-overview"]').text()
    const recent = await mountAt('/country/RUS')
    expect(overview(recent.wrapper)).not.toContain('Before 1999')
    api.getCountry.mockResolvedValueOnce({
      ...RUSSIA, years: [{ year: 1992, months: 12, imports_eur: 9e9, exports_eur: 14e9 },
                         ...RUSSIA.years] })
    const { wrapper } = await mountAt('/country/RUS')
    expect(overview(wrapper)).toContain('ten of today\'s 27 until 1994')
  })

  it('plots the overview per year when asked, with events on their year', async () => {
    const { wrapper, router } = await mountAt('/country/RUS')
    await wrapper.find('[data-testid="granularity-year"]').trigger('click')
    await flushPromises()
    expect(router.currentRoute.value.query).toMatchObject({ granularity: 'year' })
    const chart = wrapper.findComponent({ name: 'MultiLineChart' })
    // Nov + Dec 2022 (€3bn + €1bn) are one point for 2022, on both lines.
    expect(chart.props('series').map((s) => s.points)).toEqual([
      [{ x: '2022', y: 4e9 }], [{ x: '2022', y: 4e9 }]])
    const marks = chart.props('events')
    expect(marks.filter((e) => e.x === '2014').map((e) => e.label)).toEqual([
      'Russia annexes Crimea', 'EU economic sanctions; Russian food ban'])
    expect(marks).toContainEqual({ x: '2026', label: '2026 (first 8 months)' })
    expect(wrapper.find('[data-testid="country-overview"] h2').text())
      .toBe('Imports and exports per year')
    await wrapper.find('[data-testid="granularity-month"]').trigger('click')
    await flushPromises()
    expect(router.currentRoute.value.query.granularity).toBeUndefined()
  })

  it('says plainly when a country is not in the data', async () => {
    const { wrapper } = await mountAt('/country/ATL')
    expect(wrapper.find('[data-testid="country-not-found"]').exists()).toBe(true)
  })

  it('links a top partner to the filtered tab', async () => {
    const { wrapper } = await mountAt('/country/DEU')
    const link = wrapper.findAll('a').find((a) => a.text().includes('Netherlands'))
    expect(link.attributes('href')).toBe('/country/DEU/imports?partner=NLD&by=chapter&year=2025')
  })
})

describe('Country trade tab', () => {
  it('lists a year by partner with share, change and a sparkline', async () => {
    const { wrapper } = await mountAt('/country/DEU/imports')
    expect(api.getCountryTrade).toHaveBeenCalledWith('DEU', expect.objectContaining({
      flow: 'import', year: 2025, by: 'partner', limit: 300 }))
    const nld = wrapper.find('[data-testid="trade-row-NLD"]')
    expect(nld.text()).toContain('Netherlands')
    expect(nld.text()).toContain('€186.7B')
    expect(nld.text()).toContain('+3.7%')           // 186.7 vs 180
    expect(nld.find('svg.sparkline').exists()).toBe(true)
    // €186.7bn over 125m t, in whole euros: not "€1.5K/t", not "€1,493.6/t".
    expect(nld.text()).toContain('€1,494/t')
    expect(wrapper.find('[data-testid="trade-row-CHN"]').text()).toContain('—')
  })

  it('narrows to a clicked partner and keeps the selection in the URL', async () => {
    const { wrapper, router } = await mountAt('/country/DEU/imports')
    await wrapper.find('[data-testid="trade-row-NLD"]').trigger('click')
    await flushPromises()
    expect(router.currentRoute.value.query).toMatchObject({ partner: 'NLD', by: 'chapter' })
    expect(api.getCountryTrade).toHaveBeenLastCalledWith('DEU', expect.objectContaining({
      partner: 'NLD', by: 'chapter' }))
    expect(api.getCountryTradeSeries).toHaveBeenLastCalledWith('DEU', expect.objectContaining({
      partner: 'NLD' }))
    expect(wrapper.find('[data-testid="trade-filters"]').text()).toContain('Netherlands')
  })

  it('a chapter opens its headings; a heading shows who trades it', async () => {
    const { wrapper, router } = await mountAt('/country/DEU/imports?by=chapter')
    await wrapper.find('[data-testid="trade-row-27"]').trigger('click')
    await flushPromises()
    expect(router.currentRoute.value.query).toMatchObject({ product: '27', by: 'product' })
    await wrapper.find('[data-testid="trade-row-2709"]').trigger('click')
    await flushPromises()
    expect(router.currentRoute.value.query).toMatchObject({ product: '2709', by: 'partner' })
  })

  it('opens straight onto a shared selection', async () => {
    await mountAt('/country/DEU/exports?year=2024&product=2709&partner=CHN&by=product')
    expect(api.getCountryTrade).toHaveBeenCalledWith('DEU', expect.objectContaining({
      flow: 'export', year: 2024, product: '2709', partner: 'CHN', by: 'product' }))
  })

  it('marks the newest month provisional, on the chart and in words', async () => {
    api.getCountryTradeSeries.mockResolvedValue({ series: [
      { period: '2026-07', value_eur: 50e9, quantity_kg: 1 },
      { period: '2026-08', value_eur: 24e9, quantity_kg: 1 },
    ] })
    const { wrapper } = await mountAt('/country/DEU/imports')
    const events = wrapper.findComponent({ name: 'MultiLineChart' }).props('events')
    expect(events).toEqual([{ x: '2026-08', label: 'Provisional' }])
    expect(wrapper.find('[data-testid="trade-provisional"]').text()).toContain('August 2026 is provisional')
  })

  it('charts price per tonne as value over mass', async () => {
    const { wrapper } = await mountAt('/country/DEU/imports?metric=price')
    const points = wrapper.findComponent({ name: 'MultiLineChart' }).props('series')[0].points
    expect(points[0]).toEqual({ x: '2022-11', y: 500 })   // €3bn / 6m t
  })

  it('per year, prices a tonne as the year\'s value over its mass', async () => {
    api.getCountryTradeSeries.mockResolvedValue({ series: [
      { period: '2022-11', value_eur: 3e9, quantity_kg: 6e9 },   // €500/t
      { period: '2022-12', value_eur: 1e9, quantity_kg: 1e9 },   // €1,000/t
    ] })
    const { wrapper } = await mountAt('/country/DEU/imports?metric=price&granularity=year')
    const points = wrapper.findComponent({ name: 'MultiLineChart' }).props('series')[0].points
    // €4bn over 7m t, not the €750 average of the two months.
    expect(points).toHaveLength(1)
    expect(points[0].x).toBe('2022')
    expect(points[0].y).toBeCloseTo(571.43, 2)
    expect(wrapper.find('[data-testid="granularity-year"]').attributes('aria-pressed')).toBe('true')
    expect(wrapper.text()).toContain('per year')
  })

  it('per year, marks the year in progress instead of the newest month', async () => {
    api.getCountryTradeSeries.mockResolvedValue({ series: [
      { period: '2026-07', value_eur: 50e9, quantity_kg: 1 },
      { period: '2026-08', value_eur: 24e9, quantity_kg: 1 },
    ] })
    const { wrapper } = await mountAt('/country/DEU/imports?granularity=year')
    expect(wrapper.findComponent({ name: 'MultiLineChart' }).props('events'))
      .toEqual([{ x: '2026', label: '2026 (first 8 months)' }])
  })

  it('calls the partners of a mirror country member states', async () => {
    const { wrapper } = await mountAt('/country/RUS/exports')
    expect(wrapper.find('[data-testid="country-mirror-note"]').text())
      .toContain('what EU member states declared importing from it')
    expect(wrapper.find('[data-testid="trade-by-partner"]').text()).toBe('Member state')
  })
})

describe('CountriesView', () => {
  it('groups member states, partners and statistical codes, and filters by name', async () => {
    api.listCountries.mockResolvedValue({ countries: [
      { code: 'DEU', iso2: 'DE', label: 'Germany', reporter: true },
      { code: 'RUS', iso2: 'RU', label: 'Russian Federation (Russia)', reporter: false },
      { code: 'QS', iso2: null, label: 'Stores and provisions', reporter: false },
    ] })
    const { wrapper } = await mountAt('/countries', CountriesView)
    expect(wrapper.find('[data-testid="countries-members"]').text()).toContain('Germany')
    expect(wrapper.find('[data-testid="countries-partners"]').text()).toContain('Russia')
    expect(wrapper.find('[data-testid="countries-codes"]').text()).toContain('Stores and provisions')
    await wrapper.find('[data-testid="countries-search"]').setValue('germ')
    expect(wrapper.find('[data-testid="countries-partners"]').exists()).toBe(false)
    expect(wrapper.find('a[href="/country/DEU"]').exists()).toBe(true)
  })
})

describe('country names', () => {
  it('names a country in the reader\'s language and keeps a pseudo-partner\'s label', () => {
    expect(countryName('DEU', 'DE', 'Germany', 'fr')).toBe('Allemagne')
    expect(countryName('QS', null, 'Stores and provisions', 'fr')).toBe('Stores and provisions')
    expect(flagOf('PT')).toBe('🇵🇹')
    expect(flagOf(null)).toBe('')
    expect(sanctionEvents((k) => k).find((e) => e.x === '2022-12')).toEqual({ x: '2022-12', label: 'country.event_crude_embargo' })
  })
})
