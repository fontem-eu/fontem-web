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
  getCountryEvents: vi.fn(async () => ({ events: [], sources: {} })),
  listCountries: vi.fn(),
  listCountryIndicators: vi.fn(async () => ({ countries: [], sources: [] })),
  getCountryWealth: vi.fn(),
  listCountryWealth: vi.fn(async () => ({ countries: [] })),
  getCountryRrfRecipients: vi.fn(),
  getCountryOwnership: vi.fn(),
}))

import * as api from '../../src/api/countries.js'
import CountryView from '../../src/views/CountryView.vue'
import CountriesView from '../../src/views/CountriesView.vue'
import { countryName, flagOf } from '../../src/components/country/countryNames.js'
import { ApiError } from '../../src/api/apiError.js'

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

// /countries/RUS/events, cut to a day of Regulation 2022/2474 (amending
// Regulation 833/2014) and a renewal, as the API answers.
const RUSSIA_EVENTS = {
  code: 'RUS',
  events: [
    { kind: 'sanctions', date: '2022-12-16', regime_id: 26, prominent: true,
      regime: "Restrictive measures in view of Russia's actions destabilising the situation in Ukraine",
      regime_url: 'https://www.sanctionsmap.eu/#/main/details/26', adopted_by: 'EU',
      counts: { amended: 1 }, source: 'eu_sanctions',
      acts: [{ celex: '32022R2474', date: '2022-12-16', type: 'REG', kind: 'amended',
               title: 'Council Regulation (EU) 2022/2474', url: 'http://data.europa.eu/eli/reg/2022/2474/oj' }] },
    { kind: 'territorial_change', date: '1945-08', change_id: 1, role: 'gainer', other: 'JPN',
      other_name: 'Japan', procedure: 1, prominent: true, source: 'cow' },
    { kind: 'sanctions', date: '2023-01-27', regime_id: 26, prominent: false,
      regime: "Restrictive measures in view of Russia's actions destabilising the situation in Ukraine",
      regime_url: 'https://www.sanctionsmap.eu/#/main/details/26', adopted_by: 'EU',
      counts: { renewed: 1 }, source: 'eu_sanctions', acts: [] },
  ],
  sources: { eu_sanctions: { name: 'EU Sanctions Map and EUR-Lex', url: 'https://www.sanctionsmap.eu',
                             publisher: 'European Commission' } },
}

beforeEach(() => {
  vi.clearAllMocks()
  api.getCountry.mockImplementation(async (code) => {
    if (code === 'DEU') return GERMANY
    if (code === 'RUS') return RUSSIA
    throw new ApiError(404, 'country not found')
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

  it('marks only what the data says on Russia\'s timeline: the provisional month', async () => {
    const { wrapper } = await mountAt('/country/RUS')
    const chart = wrapper.findComponent({ name: 'MultiLineChart' })
    expect(chart.props('events').map((e) => e.x)).toEqual(['2026-08'])
  })

  it('marks the sourced events on the chart and lists them with their sources', async () => {
    api.getCountryEvents.mockImplementation(async (code) => (code === 'RUS' ? RUSSIA_EVENTS : { events: [], sources: {} }))
    const { wrapper } = await mountAt('/country/RUS')
    expect(api.getCountryEvents).toHaveBeenCalledWith('RUS')
    const marks = wrapper.findComponent({ name: 'MultiLineChart' }).props('events')
    expect(marks.map((e) => [e.x, e.label])).toEqual([['2026-08', 'Provisional'], ['2022-12', '§']])
    expect(marks[1].detail).toContain('2022-12-16 · EU sanctions: Restrictive measures')
    const list = wrapper.find('[data-testid="country-events"]')
    // The renewal is not marked, and a change older than the chart is not in
    // its period: both are listed only on asking for all.
    expect(list.findAll('[data-testid="country-event-sanctions"]')).toHaveLength(1)
    expect(list.find('[data-testid="country-event-territorial_change"]').exists()).toBe(false)
    await list.find('[data-testid="country-events-toggle"]').trigger('click')
    expect(list.findAll('[data-testid="country-event-sanctions"]')).toHaveLength(2)
    expect(list.find('[data-testid="country-event-territorial_change"]').exists()).toBe(true)
    expect(list.find('a[href="http://data.europa.eu/eli/reg/2022/2474/oj"]').exists()).toBe(true)
    expect(list.find('[data-testid="country-events-sources"] a').attributes('href'))
      .toBe('https://www.sanctionsmap.eu')
  })

  it('lists the newest dozen marked events until asked for all, after the top lists', async () => {
    const day = RUSSIA_EVENTS.events[0]
    const events = Array.from({ length: 14 }, (_, i) => ({
      ...day, date: `2022-12-${String(i + 1).padStart(2, '0')}` }))
    api.getCountryEvents.mockResolvedValue({ ...RUSSIA_EVENTS, events })
    const { wrapper } = await mountAt('/country/RUS')
    const list = wrapper.find('[data-testid="country-events"]')
    const dates = () => list.findAll('[data-testid="country-event-sanctions"] .ce-date').map((d) => d.text())
    expect(dates()).toHaveLength(12)
    expect(dates()[0]).toBe('2022-12-14')
    await list.find('[data-testid="country-events-toggle"]').trigger('click')
    expect(dates()).toHaveLength(14)
    const html = wrapper.find('[data-testid="country-overview"]').html()
    expect(html.indexOf('country-events')).toBeGreaterThan(html.indexOf('cv-tops'))
  })

  it('charts trade without events when the events cannot be read', async () => {
    api.getCountryEvents.mockRejectedValue(new Error('HTTP 503'))
    const { wrapper } = await mountAt('/country/RUS')
    expect(wrapper.findComponent({ name: 'MultiLineChart' }).props('events').map((e) => e.x)).toEqual(['2026-08'])
    expect(wrapper.find('[data-testid="country-events"]').exists()).toBe(false)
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

  it('plots the overview per year when asked, naming the year in progress', async () => {
    const { wrapper, router } = await mountAt('/country/RUS')
    await wrapper.find('[data-testid="granularity-year"]').trigger('click')
    await flushPromises()
    expect(router.currentRoute.value.query).toMatchObject({ granularity: 'year' })
    const chart = wrapper.findComponent({ name: 'MultiLineChart' })
    // Nov + Dec 2022 (€3bn + €1bn) are one point for 2022, on both lines.
    expect(chart.props('series').map((s) => s.points)).toEqual([
      [{ x: '2022', y: 4e9 }], [{ x: '2022', y: 4e9 }]])
    expect(chart.props('events')).toEqual([{ x: '2026', label: '2026 (first 8 months)' }])
    expect(wrapper.find('[data-testid="country-overview"] h2').text())
      .toBe('Imports and exports per year')
    await wrapper.find('[data-testid="granularity-month"]').trigger('click')
    await flushPromises()
    expect(router.currentRoute.value.query.granularity).toBeUndefined()
  })

  it('scrolls the tab bar so the open tab shows on a narrow screen', async () => {
    // jsdom lays nothing out: the bar shows 16-396 px and the open tab sits
    // at 420-540, past the right edge, as Taxes & budget does on a phone.
    const rect = vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function box() {
      if (this.classList.contains('cv-tabs')) return { left: 16, right: 396 }
      if (this.matches('.cv-tab.on')) return { left: 420, right: 540 }
      return { left: 0, right: 0, top: 0, bottom: 0, width: 0, height: 0 }
    })
    try {
      const { wrapper } = await mountAt('/country/DEU/exports')
      expect(wrapper.find('.cv-tabs').element.scrollLeft).toBe(144)
    } finally {
      rect.mockRestore()
    }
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

  it('adds the partner\'s events when the chart is filtered to it, naming each country', async () => {
    api.getCountryEvents.mockImplementation(async (code) => (code === 'RUS' ? RUSSIA_EVENTS : { events: [], sources: {} }))
    api.getCountryTrade.mockImplementation(async (_code, params) => (params.by === 'partner'
      ? { ...tradeAnswer(params), rows: [{ code: 'RUS', iso2: 'RU', label: 'Russian Federation (Russia)',
                                           value_eur: 1e9, quantity_kg: 1, share: 1 }] }
      : tradeAnswer(params)))
    const { wrapper } = await mountAt('/country/DEU/imports?partner=RUS')
    expect(api.getCountryEvents).toHaveBeenCalledWith('DEU')
    expect(api.getCountryEvents).toHaveBeenCalledWith('RUS')
    const marks = wrapper.findComponent({ name: 'MultiLineChart' }).props('events')
    const sanctions = marks.find((e) => e.x === '2022-12')
    expect(sanctions.label).toBe('§')
    expect(sanctions.detail).toContain('Russia')
    expect(wrapper.find('[data-testid="country-events-sources"]').text()).toContain('EU Sanctions Map and EUR-Lex')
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
  const LIST = { countries: [
    { code: 'DEU', iso2: 'DE', label: 'Germany', reporter: true },
    { code: 'PRT', iso2: 'PT', label: 'Portugal', reporter: true },
    { code: 'MLT', iso2: 'MT', label: 'Malta', reporter: true },
    { code: 'FIN', iso2: 'FI', label: 'Finland', reporter: true },
    { code: 'NOR', iso2: 'NO', label: 'Norway', reporter: false },
    { code: 'RUS', iso2: 'RU', label: 'Russian Federation (Russia)', reporter: false },
    { code: 'QS', iso2: null, label: 'Stores and provisions', reporter: false },
  ] }
  const at = (value, year) => ({ value, year })
  const INDICATORS = { countries: [
    { code: 'DEU', iso2: 'DE', population: at(83467117, 2026), gdp_eur: at(4529710000000, 2025),
      gdp_per_person_eur: at(54230.5, 2025), area_km2: at(357569, 2026), hdi: { value: 0.963, year: 2025, rank: 6 } },
    { code: 'PRT', iso2: 'PT', population: at(11424031, 2026), gdp_eur: at(308538200000, 2025),
      gdp_per_person_eur: at(27050.25, 2025), area_km2: at(92226, 2026), hdi: { value: 0.892, year: 2025, rank: 43 } },
    { code: 'FIN', iso2: 'FI', population: at(5635971, 2026), area_km2: at(338472, 2026),
      hdi: { value: 0.948, year: 2025, rank: 12 } },
    // Malta has no HDI here: it sorts last by it.
    { code: 'MLT', iso2: 'MT', population: at(574250, 2026), area_km2: at(315, 2026) },
    { code: 'NOR', iso2: 'NO', population: at(5627400, 2026), hdi: { value: 0.973, year: 2025, rank: 2 } },
  ], sources: [{ key: 'hdi', dataset: 'undp_hdi' }] }

  const cardOrder = (wrapper, group) => wrapper.findAll(`[data-testid="countries-${group}"] [data-testid^="country-card-"]`)
    .map((c) => c.attributes('data-testid'))
    .filter((id) => /^country-card-[A-Z]{3}$/.test(id))

  beforeEach(() => {
    api.listCountries.mockResolvedValue(LIST)
    api.listCountryIndicators.mockResolvedValue(INDICATORS)
  })

  it('shows member states and the other European countries as cards with their figures', async () => {
    const { wrapper } = await mountAt('/countries', CountriesView)
    expect(cardOrder(wrapper, 'members')).toEqual(
      ['country-card-FIN', 'country-card-DEU', 'country-card-MLT', 'country-card-PRT'])
    expect(cardOrder(wrapper, 'europe')).toEqual(['country-card-NOR'])
    const pt = wrapper.find('[data-testid="country-card-PRT"]')
    expect(pt.attributes('href')).toBe('/country/PRT')
    expect(pt.find('[data-testid="country-card-PRT-population"]').text()).toContain('11.4M')
    expect(pt.find('[data-testid="country-card-PRT-gdp_eur"]').text()).toContain('€308.5B')
    expect(pt.find('[data-testid="country-card-PRT-gdp_per_person_eur"]').text()).toContain('€27,050')
    expect(pt.find('[data-testid="country-card-PRT-hdi"]').text()).toContain('0.892')
    expect(pt.find('[data-testid="country-card-PRT-hdi"]').text()).toContain('#43 worldwide')
    expect(pt.find('[data-testid="country-card-PRT-area_km2"]').text()).toContain('92,226 km²')
    // The year each figure is for, on hover.
    expect(pt.find('[data-testid="country-card-PRT-population"]').attributes('title')).toBe('Figure for 2026')
    expect(wrapper.find('[data-testid="countries-sources"]').text()).toContain('UNDP')
  })

  it('keeps the rest of the world and the statistical codes as lists, wealth last', async () => {
    const { wrapper } = await mountAt('/countries', CountriesView)
    expect(wrapper.find('[data-testid="countries-partners"]').text()).toContain('Russia')
    expect(wrapper.find('[data-testid="countries-partners"]').text()).not.toContain('Norway')
    // Every group's heading is translated text, never a message key.
    expect(wrapper.findAll('.cs-group h2').map((h) => h.text().replace(/\s*\d+$/, ''))).toEqual(
      ['EU member states', 'Other European countries', 'Trading partners', 'Statistical codes'])
    expect(wrapper.find('[data-testid="countries-codes"]').text()).toContain('Stores and provisions')
    const html = wrapper.html()
    expect(html.indexOf('data-testid="wealth-comparison"')).toBeGreaterThan(html.indexOf('data-testid="countries-codes"'))
  })

  it('sorts the cards by a figure, largest first, a country without it last', async () => {
    const { wrapper } = await mountAt('/countries', CountriesView)
    const sortBy = async (key) => {
      await wrapper.find('[data-testid="countries-sort"]').setValue(key)
      return cardOrder(wrapper, 'members').map((id) => id.slice(-3))
    }
    expect(await sortBy('hdi')).toEqual(['DEU', 'FIN', 'PRT', 'MLT'])
    expect(wrapper.find('[data-testid="country-card-DEU-hdi"]').classes()).toContain('on')
    expect(await sortBy('population')).toEqual(['DEU', 'PRT', 'FIN', 'MLT'])
    expect(await sortBy('area_km2')).toEqual(['DEU', 'FIN', 'PRT', 'MLT'])
    // Two without the figure keep their order by name, after the rest.
    expect(await sortBy('gdp_per_person_eur')).toEqual(['DEU', 'PRT', 'FIN', 'MLT'])
    expect(await sortBy('name')).toEqual(['FIN', 'DEU', 'MLT', 'PRT'])
  })

  it('filters every group by name', async () => {
    const { wrapper } = await mountAt('/countries', CountriesView)
    await wrapper.find('[data-testid="countries-search"]').setValue('germ')
    expect(cardOrder(wrapper, 'members')).toEqual(['country-card-DEU'])
    expect(wrapper.find('[data-testid="countries-partners"]').exists()).toBe(false)
    expect(wrapper.find('[data-testid="countries-europe"]').exists()).toBe(false)
  })

  it('without figures still lists every country, members as cards by name', async () => {
    api.listCountryIndicators.mockRejectedValue(new Error('503'))
    const { wrapper } = await mountAt('/countries', CountriesView)
    expect(cardOrder(wrapper, 'members')).toEqual(
      ['country-card-FIN', 'country-card-DEU', 'country-card-MLT', 'country-card-PRT'])
    expect(wrapper.find('[data-testid="country-card-PRT-population"]').exists()).toBe(false)
    // Norway has no figures to place it among Europe's cards: it is a partner.
    expect(wrapper.find('[data-testid="countries-partners"]').text()).toContain('Norway')
    expect(wrapper.find('[data-testid="countries-sources"]').exists()).toBe(false)
  })
})

describe('country names', () => {
  it('names a country in the reader\'s language and keeps a pseudo-partner\'s label', () => {
    expect(countryName('DEU', 'DE', 'Germany', 'fr')).toBe('Allemagne')
    expect(countryName('QS', null, 'Stores and provisions', 'fr')).toBe('Stores and provisions')
    expect(flagOf('PT')).toBe('🇵🇹')
    expect(flagOf(null)).toBe('')
  })
})
