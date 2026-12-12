/**
 * A country's Public contracts tab: contracts per year in TED and only in
 * the national register, the share awarded without a call, and the largest
 * buyers and suppliers.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { mount, flushPromises } from '@vue/test-utils'
import { createRouter, createMemoryHistory } from 'vue-router'
import { makeTestI18n } from './helpers/i18n.js'

vi.mock('../../src/components/charts/MultiLineChart.vue', () => ({
  default: { name: 'MultiLineChart', props: ['series', 'formatValue'], template: '<div data-testid="chart-stub" />' },
}))
vi.mock('../../src/api/countries.js', () => ({
  getCountry: vi.fn(),
  getCountryTrade: vi.fn(),
  getCountryTradeSeries: vi.fn(),
  getCountryEvents: vi.fn(async () => ({ events: [], sources: {} })),
  getCountryWealth: vi.fn(),
  getCountryPublicFinance: vi.fn(),
  getCountryRrfRecipients: vi.fn(),
  getCountryOwnership: vi.fn(),
  getCountryContracts: vi.fn(),
}))

import * as api from '../../src/api/countries.js'
import CountryView from '../../src/views/CountryView.vue'
import { ApiError } from '../../src/api/apiError.js'

const COUNTRIES = {
  FRA: { code: 'FRA', iso2: 'FR', label: 'France', perspective: 'reporter', reporter: true,
    latest_period: '2026-09', latest_full_year: 2025, years: [] },
  RUS: { code: 'RUS', iso2: 'RU', label: 'Russia', perspective: 'partner', reporter: false,
    latest_period: '2026-09', latest_full_year: 2025, years: [] },
}

const sum = (contracts, value_eur) => ({ contracts, value_eur })
const year = (y, ted, both, register, noCall, known, framework = 0) => ({
  year: y, ted: sum(ted, ted * 1e6), both: sum(both, both * 1e6), register: sum(register, register * 1e5),
  no_call: sum(noCall, 0), call_known: sum(known, 0), framework: sum(1, framework),
})
const FRANCE = {
  code: 'FRA', iso2: 'FR', registers: ['decp-fr'], buyers: 23000,
  computed_at: '2026-12-13T02:10:00+00:00',
  years: [year(2016, 50, 0, 0, 0, 10), year(2024, 1000, 2000, 5000, 1600, 8000),
    year(2025, 1000, 3000, 6000, 1000, 8000, 2e9), year(2026, 900, 2000, 5000, 900, 7000)],
  top_buyers: [
    { id: 'a-ugap', name: 'UGAP', country: 'FRA', contracts: 9000, value_eur: 40e9 },
    { id: 'a-paris', name: 'Ville de Paris', country: 'FRA', contracts: 4000, value_eur: 10e9 }],
  top_suppliers: [{ id: 'c-scc', name: 'SCC France', country: 'FRA', contracts: 1200, value_eur: 5e9 }],
  sources: [{ name: 'TED', url: 'https://ted.europa.eu' },
    { name: 'DECP', url: 'https://www.data.gouv.fr/' }],
}

beforeEach(() => {
  vi.clearAllMocks()
  api.getCountry.mockImplementation(async (code) => COUNTRIES[code])
  api.getCountryTradeSeries.mockResolvedValue({ series: [] })
  api.getCountryTrade.mockResolvedValue({ rows: [] })
  api.getCountryContracts.mockResolvedValue(FRANCE)
})

async function mountAt(path) {
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [{ path: '/country/:code/:view?', component: CountryView },
      { path: '/:rest(.*)*', component: { template: '<i />' } }],
  })
  router.push(path)
  await router.isReady()
  const wrapper = mount(CountryView, { global: { plugins: [router, makeTestI18n()] } })
  await flushPromises()
  return wrapper
}
const charts = (w) => w.findAllComponents({ name: 'MultiLineChart' })
const kpi = (w, key) => w.find(`[data-testid="contracts-kpi-${key}"]`)

describe('a country with a national register', () => {
  it('shows the last full year, the register in its name, and the framework part', async () => {
    const w = await mountAt('/country/FRA/contracts')
    expect(w.find('[data-testid="contracts-lead"]').text()).toContain('DECP')
    expect(kpi(w, 'contracts').text()).toContain('Contracts in 2025')
    expect(kpi(w, 'contracts').find('strong').text()).toBe('10,000')
    expect(kpi(w, 'value').text()).toContain('framework agreements')
    expect(kpi(w, 'register').find('strong').text()).toBe('60%')
  })

  it('counts the share without a call out of the contracts that state a procedure', async () => {
    const w = await mountAt('/country/FRA/contracts')
    expect(kpi(w, 'no_call').find('strong').text()).toBe('13%')
    expect(kpi(w, 'no_call').text()).toContain('8,000')
    // 2016 has ten such contracts: too few for a share.
    expect(charts(w)[1].props('series')[0].points.map((p) => p.x)).toEqual([2024, 2025])
  })

  it('charts full years only, a contract in both under TED', async () => {
    const w = await mountAt('/country/FRA/contracts')
    const [ted, register] = charts(w)[0].props('series')
    expect(ted.points).toEqual([{ x: 2016, y: 50 }, { x: 2024, y: 3000 }, { x: 2025, y: 4000 }])
    expect(register).toEqual({ name: 'Only in DECP',
      points: [{ x: 2016, y: 0 }, { x: 2024, y: 5000 }, { x: 2025, y: 6000 }] })
  })

  it('switches the chart to value', async () => {
    const w = await mountAt('/country/FRA/contracts')
    await w.find('[data-testid="contracts-measure-value"]').trigger('click')
    expect(charts(w)[0].props('series')[0].points[2]).toEqual({ x: 2025, y: 4e9 })
    expect(w.find('[data-testid="contracts-measure-value"]').attributes('aria-pressed')).toBe('true')
  })

  it('links the largest buyers and suppliers to their pages', async () => {
    const w = await mountAt('/country/FRA/contracts')
    const links = (list) => w.findAll(`[data-testid="contracts-${list}"] a`).map((a) => a.attributes('href'))
    expect(links('buyers')).toEqual(['/authority/a-ugap', '/authority/a-paris'])
    expect(links('suppliers')).toEqual(['/company/c-scc'])
  })
})

describe('a country with TED alone', () => {
  it('says that smaller contracts are missing and shows no register figures', async () => {
    api.getCountryContracts.mockResolvedValue({ ...FRANCE, registers: [] })
    const w = await mountAt('/country/FRA/contracts')
    expect(w.find('[data-testid="contracts-lead"]').text()).toContain('Smaller contracts are not in TED')
    expect(kpi(w, 'register').exists()).toBe(false)
    expect(charts(w)[0].props('series')).toHaveLength(1)
  })
})

describe('without figures', () => {
  it('says there are none, or that they could not be loaded', async () => {
    api.getCountryContracts.mockRejectedValueOnce(new ApiError(404, 'no public contracts'))
    const none = await mountAt('/country/FRA/contracts')
    expect(none.find('[data-testid="country-contracts-empty"]').text()).toContain('France')
    api.getCountryContracts.mockRejectedValueOnce(new ApiError(500, 'down'))
    const failed = await mountAt('/country/FRA/contracts')
    expect(failed.text()).toContain('could not be loaded')
  })

  it('is no tab for a country outside the EU', async () => {
    const w = await mountAt('/country/RUS')
    expect(w.find('[data-testid="country-tab-contracts"]').exists()).toBe(false)
  })
})
