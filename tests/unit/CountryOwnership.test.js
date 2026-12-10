/**
 * A country's Ownership tab: company-to-company ownership from the national
 * registers (FtM) and GLEIF, the largest owners with twins merged, and
 * where the owners abroad are. Latvia's figures are shared's of 2026-11-23.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { mount, flushPromises } from '@vue/test-utils'
import { createRouter, createMemoryHistory } from 'vue-router'
import { makeTestI18n } from './helpers/i18n.js'

vi.mock('../../src/components/charts/MultiLineChart.vue', () => ({
  default: { name: 'MultiLineChart', template: '<div data-testid="chart-stub" />' },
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

import * as api from '../../src/api/countries.js'
import CountryView from '../../src/views/CountryView.vue'
import { ApiError } from '../../src/api/apiError.js'

const COUNTRIES = {
  LVA: { code: 'LVA', iso2: 'LV', label: 'Latvia', perspective: 'reporter', reporter: true,
    latest_period: '2026-08', latest_full_year: 2025, years: [] },
  RUS: { code: 'RUS', iso2: 'RU', label: 'Russia', perspective: 'partner', reporter: false,
    latest_period: '2026-08', latest_full_year: 2025, years: [] },
}

const LATVIA = {
  code: 'LVA', iso2: 'LV', companies: 24328,
  owned: { owned: 12658, register: 12590, gleif: 149, foreign: 91, unknown: 4428 },
  directed: { companies: 617, directors: 826 },
  groups: [
    { gmr_id: 'g-mintos', authority_id: null, name: 'SIA Mintos Capital Management', country: 'LVA',
      iso2: 'LV', lei: null, owned: 61, register: 61, gleif: 0, records: 1 },
    { gmr_id: 'g-min', authority_id: 'a-econ', name: 'Ekonomikas ministrija', country: 'LVA',
      iso2: 'LV', lei: null, owned: 12, register: 12, gleif: 3, records: 2 },
    { gmr_id: 'g-x', authority_id: null, name: 'Tikilaki OU', country: null, iso2: null, lei: null,
      owned: 25, register: 25, gleif: 0, records: 1 },
  ],
  foreign_parents: [
    { country: 'EST', iso2: 'EE', owners: 14, companies: 15 },
    { country: 'SWE', iso2: 'SE', owners: 10, companies: 12 },
  ],
  registers: [{ dataset: 'lv_business_register', links: 15815, companies: 12594 }],
  sources: [
    { name: 'LEI data, Level 2 (who owns whom), GLEIF concatenated file',
      url: 'https://www.gleif.org/en/lei-data/gleif-concatenated-file' },
    { name: 'Latvian Register of Enterprises, via OpenSanctions (lv_business_register)',
      url: 'https://www.opensanctions.org/datasets/lv_business_register/' },
  ],
}

beforeEach(() => {
  vi.clearAllMocks()
  api.getCountry.mockImplementation(async (code) => COUNTRIES[code])
  api.getCountryTradeSeries.mockResolvedValue({ series: [] })
  api.getCountryTrade.mockResolvedValue({ rows: [] })
  api.getCountryOwnership.mockResolvedValue(LATVIA)
})

async function mountAt(path) {
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [
      { path: '/country/:code/:view?', component: CountryView },
      { path: '/company/:gmr_id/:view?', component: { template: '<div />' } },
      { path: '/authority/:authority_id/:view?', component: { template: '<div />' } },
    ],
  })
  await router.push(path)
  await router.isReady()
  const wrapper = mount(CountryView, { global: { plugins: [router, makeTestI18n()] } })
  await flushPromises()
  return { wrapper, router }
}

const text = (w, id) => w.find(`[data-testid="${id}"]`).text()

describe('Ownership tab', () => {
  it('is offered to every country, members and the rest', async () => {
    const lv = await mountAt('/country/LVA')
    expect(text(lv.wrapper, 'country-tab-ownership')).toBe('Ownership')
    const ru = await mountAt('/country/RUS')
    expect(text(ru.wrapper, 'country-tab-ownership')).toBe('Ownership')
  })

  it('shows how much ownership is known, by source', async () => {
    const { wrapper } = await mountAt('/country/LVA/ownership')
    expect(api.getCountryOwnership).toHaveBeenCalledWith('LVA')
    expect(text(wrapper, 'ownership-kpi-companies')).toContain('24,328')
    expect(text(wrapper, 'ownership-kpi-owned')).toContain('12,658')
    expect(text(wrapper, 'ownership-kpi-owned')).toContain('52% of them')
    expect(text(wrapper, 'ownership-kpi-register')).toContain('12,590')
    expect(text(wrapper, 'ownership-kpi-gleif')).toContain('149')
    expect(text(wrapper, 'ownership-kpi-foreign')).toContain('91')
    expect(text(wrapper, 'ownership-kpi-directors')).toContain('617')
    expect(text(wrapper, 'ownership-unknown')).toContain('4,428 companies')
  })

  it('counts the companies people own a stake in or sit on the board of', async () => {
    api.getCountryOwnership.mockResolvedValue({
      ...LATVIA,
      people: { companies_owned: 175137, shareholders: 308916,
        companies_directed: 184281, board_members: 187437 },
    })
    const { wrapper } = await mountAt('/country/LVA/ownership')
    expect(text(wrapper, 'ownership-kpi-people_owned')).toContain('175,137')
    expect(text(wrapper, 'ownership-kpi-people_owned')).toContain('308,916 people')
    expect(text(wrapper, 'ownership-kpi-people_directed')).toContain('184,281')
    expect(text(wrapper, 'ownership-kpi-people_directed')).toContain('187,437 people')
  })

  it('has no people figures where no register names them', async () => {
    const { wrapper } = await mountAt('/country/LVA/ownership')
    expect(wrapper.find('[data-testid="ownership-kpi-people_owned"]').exists()).toBe(false)
  })

  it('lists the largest owners with where they are and how each is known', async () => {
    const { wrapper } = await mountAt('/country/LVA/ownership')
    const rows = wrapper.findAll('[data-testid="ownership-groups"] li')
    expect(rows).toHaveLength(3)
    expect(rows[0].text()).toContain('SIA Mintos Capital Management')
    expect(rows[0].text()).toContain('Latvia')
    expect(rows[0].text()).toContain('register: 61')
    expect(rows[0].find('a').attributes('href')).toBe('/company/g-mintos')
    // A public owner opens as the authority it is.
    expect(rows[1].find('a').attributes('href')).toBe('/authority/a-econ')
    expect(rows[1].text()).toContain('GLEIF: 3')
    // A register owner abroad with no country says so.
    expect(rows[2].text()).toContain('country not given')
    // Names are data, kept out of browser translation.
    expect(rows[0].find('a').attributes('translate')).toBe('no')
  })

  it('links each country of the owners abroad to its own ownership', async () => {
    const { wrapper } = await mountAt('/country/LVA/ownership')
    const rows = wrapper.findAll('[data-testid="ownership-foreign"] li')
    expect(rows).toHaveLength(2)
    expect(rows[0].text()).toContain('Estonia')
    expect(rows[0].text()).toContain('owners: 14')
    expect(rows[0].find('a').attributes('href')).toBe('/country/EST/ownership')
  })

  it('cites each source', async () => {
    const { wrapper } = await mountAt('/country/LVA/ownership')
    const links = wrapper.findAll('.co-source a').map((a) => a.attributes('href'))
    expect(links).toEqual([
      'https://www.gleif.org/en/lei-data/gleif-concatenated-file',
      'https://www.opensanctions.org/datasets/lv_business_register/',
    ])
  })

  it('says so when nothing is known for the country', async () => {
    api.getCountryOwnership.mockResolvedValue({
      ...LATVIA, owned: { owned: 0, register: 0, gleif: 0, foreign: 0, unknown: 0 }, groups: [],
      foreign_parents: [],
    })
    const { wrapper } = await mountAt('/country/RUS/ownership')
    expect(text(wrapper, 'country-ownership-empty')).toContain('Russia')
  })

  it('says so when the figures cannot be loaded', async () => {
    api.getCountryOwnership.mockRejectedValue(new ApiError(503, 'down'))
    const { wrapper } = await mountAt('/country/LVA/ownership')
    expect(wrapper.find('[data-testid="country-ownership"]').text())
      .toContain('could not be loaded')
  })
})
