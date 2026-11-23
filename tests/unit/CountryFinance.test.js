/**
 * A member state's Taxes & budget tab: the budget, spending by function,
 * taxes by kind (Eurostat), property / net-wealth / inheritance taxes (the
 * OECD), tax havens and effective tax rates (the EU Tax Observatory), and
 * its rank among the members. France's figures are as published 2026-11.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { mount, flushPromises } from '@vue/test-utils'
import { createRouter, createMemoryHistory } from 'vue-router'
import { makeTestI18n } from './helpers/i18n.js'

vi.mock('../../src/components/charts/MultiLineChart.vue', () => ({
  default: {
    name: 'MultiLineChart',
    props: { series: Array, formatValue: Function, yLabel: String, xIsNumeric: Boolean },
    template: '<div data-testid="chart-stub" />',
  },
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
}))

vi.mock('../../src/utils/downloadViz.js', async (importOriginal) => ({
  ...(await importOriginal()),
  downloadElementAsImage: vi.fn(),
}))

import * as api from '../../src/api/countries.js'
import { downloadElementAsImage } from '../../src/utils/downloadViz.js'
import CountryView from '../../src/views/CountryView.vue'
import { ApiError } from '../../src/api/apiError.js'

const member = (code, iso2, label) => ({
  code, iso2, label, perspective: 'reporter', reporter: true,
  latest_period: '2026-08', latest_full_year: 2025, years: [],
})
const COUNTRIES = {
  FRA: member('FRA', 'FR', 'France'),
  LUX: member('LUX', 'LU', 'Luxembourg'),
  IRL: member('IRL', 'IE', 'Ireland'),
  MLT: member('MLT', 'MT', 'Malta'),
  RUS: { code: 'RUS', iso2: 'RU', label: 'Russia', perspective: 'partner', reporter: false,
    latest_period: '2026-08', latest_full_year: 2025, years: [] },
}

const FRANCE = {
  code: 'FRA', iso2: 'FR',
  budget: {
    year: 2025, expenditure_eur: 1_714_111_700_000, expenditure_gdp: 0.573,
    revenue_eur: 1_562_519_700_000, revenue_gdp: 0.522,
    balance_eur: -151_592_000_000, balance_gdp: -0.051,
    history: [
      { year: 1995, expenditure_gdp: 0.544, revenue_gdp: 0.489, balance_gdp: -0.051 },
      { year: 2025, expenditure_gdp: 0.573, revenue_gdp: 0.522, balance_gdp: -0.051 },
    ],
  },
  spending: {
    year: 2024, total_eur: 1_671_793_800_000, total_gdp: 0.573,
    functions: [
      { function: 'GF10', eur: 693_028_800_000, share: 0.415, gdp: 0.237 },
      { function: 'GF07', eur: 261_156_300_000, share: 0.156, gdp: 0.089 },
    ],
  },
  revenue: {
    year: 2025, total_eur: 1_376_919_000_000, total_gdp: 0.46,
    parts: [
      { item: 'D2', eur: 473_255_000_000, gdp: 0.158 },
      { item: 'D61', eur: 498_736_000_000, gdp: 0.167 },
    ],
  },
  wealth_taxes: {
    year: 2024,
    categories: [
      { category: '_T', gdp: 0.435, share_of_tax: 1, amount: 1_260_000_000_000, currency: 'EUR' },
      { category: 'T_4200', gdp: 0.000916, share_of_tax: 0.0021, amount: 2_717_500_000, currency: 'EUR' },
      { category: 'T_4210', gdp: 0.000916, share_of_tax: 0.0021, amount: 2_717_500_000, currency: 'EUR' },
      { category: 'T_4300', gdp: 0.0066, share_of_tax: 0.015, amount: null, currency: null },
    ],
    history: [
      { year: 1990, property: 0.02, net_wealth: 0.001, inheritance: 0.005 },
      { year: 2024, property: 0.025, net_wealth: 0.000916, inheritance: 0.0066 },
    ],
    individual_wealth_tax_last_year: 2024,
  },
  tax_havens: {
    offshore: { year: 2022, total_usd_bn: 554.83, attracted_usd_bn: null,
      by_location: { americ: 29.82, asian: 131.2, europe: 180.6, swiss: 213.2 } },
    profit_shifting: { year: 2023, profits_shifted_usd_bn: 40, tax_lost_usd_bn: 10.7,
      corp_tax_lost: 0.21, eu_havens_share: 0.75, profits_received_usd_bn: null,
      tax_gained_usd_bn: null },
    effective_tax: { year: 2021, capital: 0.5, labour: 0.48, corporate: 0.27, total_ndp: 0.56,
      history: [{ year: 1965, capital: 0.3, labour: 0.35, corporate: 0.4 },
        { year: 2021, capital: 0.5, labour: 0.48, corporate: 0.27 }] },
  },
  compare: [
    { key: 'expenditure_gdp', value: 0.573, year: 2025, rank: 1, of: 27, median: 0.47 },
    { key: 'net_wealth_tax_gdp', value: 0.000916, year: 2024, rank: 6, of: 26, median: 0 },
  ],
  sources: [],
}

const LUXEMBOURG = {
  code: 'LUX', iso2: 'LU', budget: null, spending: null, revenue: null,
  wealth_taxes: { year: 2024, history: [{ year: 1990 }], individual_wealth_tax_last_year: 2005,
    categories: [{ category: 'T_4220', gdp: 0.02807, share_of_tax: 0.07, amount: null, currency: null }] },
  tax_havens: { offshore: { year: 2022, total_usd_bn: 20, attracted_usd_bn: 3026.47, by_location: {} },
    profit_shifting: null, effective_tax: null },
  compare: [], sources: [],
}
const IRELAND = {
  code: 'IRL', iso2: 'IE', budget: null, spending: null, revenue: null, compare: [], sources: [],
  wealth_taxes: { year: 2024, history: [{ year: 1990 }], individual_wealth_tax_last_year: null,
    categories: [] },
  tax_havens: { offshore: null, effective_tax: null,
    profit_shifting: { year: 2023, profits_shifted_usd_bn: null, profits_received_usd_bn: 100,
      tax_gained_usd_bn: 12, corp_tax_lost: null, eu_havens_share: null } },
}
const FINANCE = { FRA: FRANCE, LUX: LUXEMBOURG, IRL: IRELAND }

beforeEach(() => {
  vi.clearAllMocks()
  api.getCountry.mockImplementation(async (code) => COUNTRIES[code])
  api.getCountryTradeSeries.mockResolvedValue({ series: [] })
  api.getCountryTrade.mockResolvedValue({ rows: [] })
  api.getCountryPublicFinance.mockImplementation(async (code) => {
    if (FINANCE[code]) return FINANCE[code]
    throw new ApiError(404, 'no public-finance data loaded for this country')
  })
})

async function mountAt(path) {
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [{ path: '/country/:code/:view?', component: CountryView }],
  })
  await router.push(path)
  await router.isReady()
  const wrapper = mount(CountryView, { global: { plugins: [router, makeTestI18n()] } })
  await flushPromises()
  return wrapper
}

const text = (w, id) => w.find(`[data-testid="${id}"]`).text()
const rows = (w, id) => w.findAll(`[data-testid="${id}"] li, [data-testid="${id}"] tbody tr`)
  .map((r) => r.text())

describe('Taxes & budget tab', () => {
  it('is offered to member states only', async () => {
    const fr = await mountAt('/country/FRA')
    expect(text(fr, 'country-tab-finance')).toBe('Taxes & budget')
    const ru = await mountAt('/country/RUS')
    expect(ru.find('[data-testid="country-tab-finance"]').exists()).toBe(false)
  })

  it('leads with spending, revenue and the deficit, in euros and of GDP', async () => {
    const w = await mountAt('/country/FRA/finance')
    expect(api.getCountryPublicFinance).toHaveBeenCalledWith('FRA')
    expect(w.text()).toContain('Government budget, 2025')
    expect(text(w, 'finance-kpi-spending')).toContain('€1.7T')
    expect(text(w, 'finance-kpi-spending')).toContain('57.3% of GDP')
    expect(text(w, 'finance-kpi-balance')).toMatch(/^Deficit/)
    expect(text(w, 'finance-kpi-balance')).toContain('-5.1% of GDP')
    expect(w.text()).not.toContain('Data through')
    const chart = w.findAllComponents({ name: 'MultiLineChart' })[0]
    expect(chart.props('series').map((s) => s.name)).toEqual(['Spending', 'Revenue'])
  })

  // The owner, 2026-11-20: any chart should be easy to share.
  it('offers each chart as a picture titled with the country and its heading', async () => {
    const w = await mountAt('/country/FRA/finance')
    const charts = w.findAll('[data-testid="shareable-chart"]')
    expect(charts.length).toBe(w.findAllComponents({ name: 'MultiLineChart' }).length)
    await charts[0].find('[data-testid="pocket-menu-btn"]').trigger('click')
    // Drawn from the page's own data: downloads, but nothing to save.
    expect(charts[0].find('[data-testid="pocket-download-btn"]').exists()).toBe(true)
    expect(charts[0].find('[data-testid="pocket-save-btn"]').exists()).toBe(false)
    await charts[0].find('[data-testid="pocket-download-btn"]').trigger('click')
    const title = 'France — Spending and revenue since 1995'
    expect(downloadElementAsImage).toHaveBeenCalledWith(expect.anything(), title, { format: 'png', title })
  })

  it('leaves out a budget figure the source has not published', async () => {
    api.getCountryPublicFinance.mockResolvedValueOnce({ ...FRANCE,
      budget: { ...FRANCE.budget, revenue_eur: null, revenue_gdp: null, balance_eur: null, balance_gdp: null } })
    const w = await mountAt('/country/FRA/finance')
    expect(w.find('[data-testid="finance-kpi-spending"]').exists()).toBe(true)
    expect(w.find('[data-testid="finance-kpi-revenue"]').exists()).toBe(false)
    expect(w.find('[data-testid="finance-kpi-balance"]').exists()).toBe(false)
  })

  it('shows where the money goes and where it comes from', async () => {
    const w = await mountAt('/country/FRA/finance')
    const spend = rows(w, 'finance-spending')
    expect(spend[0]).toContain('Social protection')
    expect(spend[0]).toContain('41.5%')
    expect(spend[1]).toContain('Health')
    const income = rows(w, 'finance-revenue')
    expect(income[0]).toContain('Taxes on products and production')
    expect(w.text()).toContain('€1.4T, 46% of GDP')
  })

  it('says whether the country taxes the net wealth of individuals', async () => {
    const fr = await mountAt('/country/FRA/finance')
    expect(text(fr, 'finance-wealth-tax-note'))
      .toBe('France taxes the net wealth of individuals: it raised 0.09% of GDP in 2024.')
    const taxes = rows(fr, 'finance-wealth-taxes')
    expect(taxes.find((r) => r.startsWith('paid by individuals'))).toContain('€2.7B')
    const lu = await mountAt('/country/LUX/finance')
    expect(text(lu, 'finance-wealth-tax-note')).toContain('the last revenue from it was in 2005')
    expect(rows(lu, 'finance-wealth-taxes')[0]).toMatch(/^paid by companies\s*2.8%/)
    const ie = await mountAt('/country/IRL/finance')
    expect(text(ie, 'finance-wealth-tax-note')).toContain('since 1990')
  })

  it('shows offshore wealth, profit shifting and effective tax rates', async () => {
    const w = await mountAt('/country/FRA/finance')
    expect(text(w, 'finance-kpi-offshore')).toContain('$554.8B')
    expect(text(w, 'finance-kpi-shifted')).toContain('75% of it to tax havens inside the EU')
    expect(text(w, 'finance-kpi-tax_lost')).toContain('21% of the corporate tax collected')
    expect(rows(w, 'finance-offshore')[0]).toContain('European tax havens')
    expect(text(w, 'finance-rate-capital')).toContain('50%')
    const charts = w.findAllComponents({ name: 'MultiLineChart' })
    expect(charts.at(-1).props('series').map((s) => s.name))
      .toEqual(['On capital', 'On labour', 'On company profits'])
    expect(w.text()).toContain('Source: EU Tax Observatory')
  })

  it('shows a haven what it receives and holds for others', async () => {
    const ie = await mountAt('/country/IRL/finance')
    expect(text(ie, 'finance-kpi-received')).toContain('$100.0B')
    expect(text(ie, 'finance-kpi-tax_gained')).toContain('$12.0B')
    const lu = await mountAt('/country/LUX/finance')
    expect(text(lu, 'finance-attracted')).toBe('Held here for residents of other countries: $3.0T.')
    expect(lu.find('[data-testid="finance-kpi-offshore"]').exists()).toBe(true)
  })

  it('ranks the headline figures among the member states', async () => {
    const w = await mountAt('/country/FRA/finance')
    const ranks = rows(w, 'finance-compare')
    expect(ranks[0]).toContain('Government spending, share of GDP')
    expect(ranks[0]).toContain('1 of 27')
    expect(ranks[1]).toContain('0.09%')
    expect(w.text()).toContain('How France compares')
  })

  it('says so when nothing is loaded', async () => {
    const w = await mountAt('/country/MLT/finance')
    expect(text(w, 'country-finance-empty')).toBe('No tax or budget figures are loaded for this country yet.')
  })
})
