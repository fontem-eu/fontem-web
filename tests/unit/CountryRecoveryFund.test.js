/**
 * The Recovery Fund section of a member state's Taxes & budget tab: the
 * largest RRF recipients, what kind each is and what else the graph holds
 * about it. Latvia's figures are shared's of 2026-11-23.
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

const LATVIA = { code: 'LVA', iso2: 'LV', label: 'Latvia', perspective: 'reporter', reporter: true,
  latest_period: '2026-08', latest_full_year: 2025, years: [] }

const recipient = (rank, extra = {}) => ({
  rank, gmr_id: `g-${rank}`, authority_id: null, name: `Recipient ${rank}`, eur: 1_000_000 * (30 - rank),
  share: 0.01, ted_awards_won: 0, ted_notices: 0, cohesion: 0, ...extra,
})

const RRF = {
  code: 'LVA', iso2: 'LV', snapshot_date: '2026-11-22', recipients_count: 20,
  total_eur: 1_087_172_981, plan_total_eur: 1_087_172_981,
  top_share: { recipients: 10, share: 0.578 },
  public_bodies: { recipients: 8, eur: 967_487_449 },
  ted_winners: { recipients: 5, eur: 105_305_497 },
  ted_buyers: { recipients: 8, eur: 967_487_449 },
  cohesion: { recipients: 0, eur: 0 },
  recipients: [
    recipient(1, { name: 'Satiksmes ministrija', authority_id: 'a-sat', eur: 109_266_636,
      share: 0.1005, ted_notices: 1, cohesion: 1 }),
    recipient(2, { name: 'Akciju sabiedrība "Augstsprieguma tīkls"', ted_awards_won: 3 }),
    ...Array.from({ length: 18 }, (_, i) => recipient(i + 3)),
  ],
  sources: [],
}

beforeEach(() => {
  vi.clearAllMocks()
  api.getCountry.mockResolvedValue(LATVIA)
  api.getCountryTradeSeries.mockResolvedValue({ series: [] })
  api.getCountryTrade.mockResolvedValue({ rows: [] })
  // The statistics may be missing; the section stands on its own.
  api.getCountryPublicFinance.mockRejectedValue(new ApiError(404, 'no data'))
  api.getCountryRrfRecipients.mockResolvedValue(RRF)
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

describe('Recovery Fund recipients on the Taxes & budget tab', () => {
  it('shows the headline figures, with the source date', async () => {
    const { wrapper } = await mountAt('/country/LVA/finance')
    expect(api.getCountryRrfRecipients).toHaveBeenCalledWith('LVA')
    expect(text(wrapper, 'rrf-kpi-total')).toContain('Paid to the 20 largest recipients')
    expect(text(wrapper, 'rrf-kpi-total')).toContain('November 22, 2026')
    expect(text(wrapper, 'rrf-kpi-top')).toContain('58%')
    expect(text(wrapper, 'rrf-kpi-public')).toContain('8 of 20')
    expect(text(wrapper, 'rrf-kpi-ted')).toContain('5 of 20')
  })

  it('leaves out a kind of recipient none of them is', async () => {
    const { wrapper } = await mountAt('/country/LVA/finance')
    expect(wrapper.find('[data-testid="rrf-kpi-cohesion"]').exists()).toBe(false)
  })

  it('lists the largest first, a public body opening as the authority', async () => {
    const { wrapper } = await mountAt('/country/LVA/finance')
    const rows = wrapper.findAll('[data-testid="rrf-recipients"] li')
    expect(rows).toHaveLength(15)
    expect(rows[0].text()).toContain('Satiksmes ministrija')
    expect(rows[0].text()).toContain('public body')
    expect(rows[0].text()).toContain('TED notices published: 1')
    expect(rows[0].text()).toContain('cohesion projects: 1')
    expect(rows[0].find('a').attributes('href')).toBe('/authority/a-sat')
    expect(rows[1].find('a').attributes('href')).toBe('/company/g-2')
    expect(rows[1].text()).toContain('TED awards won: 3')
    expect(rows[1].find('a').attributes('translate')).toBe('no')
  })

  it('shows all of them on request', async () => {
    const { wrapper } = await mountAt('/country/LVA/finance')
    await wrapper.find('[data-testid="rrf-show-all"]').trigger('click')
    expect(wrapper.findAll('[data-testid="rrf-recipients"] li')).toHaveLength(20)
    expect(text(wrapper, 'rrf-show-all')).toBe('Show fewer')
  })

  it('is absent where nothing is loaded', async () => {
    api.getCountryRrfRecipients.mockRejectedValue(new ApiError(404, 'none'))
    const { wrapper } = await mountAt('/country/LVA/finance')
    expect(wrapper.find('[data-testid="country-rrf"]').exists()).toBe(false)
  })
})
