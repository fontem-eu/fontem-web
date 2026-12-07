/**
 * Public spending: the page opens on figures (Europe's twelve months), then
 * the reader's country, then Europe by country, sector and region, with the
 * biggest contracts of the last four weeks near the reader and across Europe.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { mount, flushPromises } from '@vue/test-utils'
import { createRouter, createMemoryHistory } from 'vue-router'
import { makeTestI18n } from './helpers/i18n.js'

vi.mock('../../src/api/spending.js', () => ({ getSpendingOverview: vi.fn() }))
vi.mock('../../src/api/geo.js', () => ({ fetchClientRegion: vi.fn() }))
vi.mock('../../src/api/nuts.js', () => ({ fetchNutsRegions: vi.fn() }))
vi.mock('../../src/api/countries.js', () => ({ listCountryIndicators: vi.fn() }))
vi.mock('../../src/api/euroTracker.js', () => ({ fetchRecommendations: vi.fn() }))
vi.mock('../../src/api/community.js', () => ({ getBriefing: vi.fn() }))

import { getSpendingOverview } from '../../src/api/spending.js'
import { fetchClientRegion } from '../../src/api/geo.js'
import { fetchNutsRegions } from '../../src/api/nuts.js'
import { listCountryIndicators } from '../../src/api/countries.js'
import { fetchRecommendations } from '../../src/api/euroTracker.js'
import { getBriefing } from '../../src/api/community.js'
import PublicSpendingView from '../../src/views/PublicSpendingView.vue'

const DAY = 24 * 60 * 60 * 1000
const daysAgo = (n) => new Date(Date.now() - n * DAY).toISOString()

/** A briefing contract item, as the Public investment briefing gives it. */
function item(id, value, nuts, ago = 2) {
  return {
    item_id: id, item_time: daysAgo(ago), nuts: [nuts], source_url: null,
    facets: { kind: 'contract', value_eur: value, headline: `Contract ${id}`, from: 'Buyer', to: ['Winner'],
      notice_id: `${id}-2026` },
  }
}

const sector = (division, label, value, contracts) => ({ division, label, value_eur: value, contracts })
const region = (nuts, label, value, contracts) => ({ nuts, label, value_eur: value, contracts })
const land = (code, value, contracts, rate = 0.2) => ({ code, value_eur: value, contracts,
  single_bidder_rate: rate, with_bid_count: contracts })

function overviewFor(country) {
  const countries = [land('DEU', 9.0e10, 50000), land('FRA', 8.0e10, 60000), land('PRT', 1.5e10, 30000),
    land('LUX', 5.0e9, 1200), land('GBR', 2.0e9, 300)]
  return {
    window: { since: '2025-12-08', until: '2026-12-08', days: 365 },
    totals: { contracts: 305439, value_eur: 7.817e11, single_bidder_rate: 0.336, with_bid_count: 291200, countries: 31 },
    countries,
    sectors: [sector('45', 'Construction work', 2.0e11, 60000), sector('33', 'Medical equipments', 9.0e10, 40000)],
    regions: { known_value_eur: 5.34e11, rows: [region('FR10', 'Île-de-France', 2.5e10, 9000)] },
    country: country ? {
      code: country, rank: 3, ...countries.find((c) => c.code === country),
      sectors: [sector('45', 'Construction work', 6.0e9, 9000)],
      regions: { known_value_eur: 1.0e10, rows: [region('PT1A', 'Grande Lisboa', 6.0e9, 8000)] },
    } : null,
  }
}

async function mountPage() {
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [
      { path: '/spending', component: PublicSpendingView },
      { path: '/c/:symbol/:view', component: { template: '<div />' } },
      { path: '/:pathMatch(.*)*', component: { template: '<div />' } },
    ],
  })
  await router.push('/spending')
  await router.isReady()
  const wrapper = mount(PublicSpendingView, { global: { plugins: [router, makeTestI18n()] } })
  await flushPromises()
  return { wrapper, router }
}

const text = (wrapper, id) => wrapper.find(`[data-testid="${id}"]`).text()
const rowsOf = (wrapper, id) => wrapper.findAll(`[data-testid="${id}"] > li`).map((li) => li.text())

beforeEach(() => {
  vi.clearAllMocks()
  getSpendingOverview.mockImplementation(async ({ country } = {}) => overviewFor(country))
  fetchClientRegion.mockResolvedValue({ country_alpha3: 'PRT', nuts0: 'PT', nuts3: 'PT1A0', nuts3_name: 'Grande Lisboa' })
  fetchNutsRegions.mockResolvedValue({ regions: [{ code: 'PT1A', name: 'Grande Lisboa' }] })
  listCountryIndicators.mockResolvedValue({ countries: [
    { code: 'DEU', population: { value: 83_000_000, year: 2026 } },
    { code: 'FRA', population: { value: 69_000_000, year: 2026 } },
    { code: 'PRT', population: { value: 11_400_000, year: 2026 } },
    { code: 'LUX', population: { value: 690_000, year: 2026 } },
  ] })
  fetchRecommendations.mockResolvedValue({
    companies: [{ id: 'c1', name: 'Foo Lda', total_value_eur: 1.0e6 }],
    authorities: [{ id: 'a1', name: 'Município X', name_original: 'Município de X', total_value_eur: 8.0e6 }],
  })
  getBriefing.mockImplementation(async (_slug, { nuts } = {}) => {
    if (nuts?.[0] === 'PT1A') return { items: [item('r1', 9e6, 'PT1A0'), item('r2', 8e6, 'PT1A0'), item('r3', 7e6, 'PT1A0')] }
    if (nuts?.[0] === 'PT') return { items: [item('p1', 3e8, 'PT170'), item('p2', 2e8, 'PT11A')] }
    if (nuts?.[0] === 'DE') return { items: [item('d1', 5e8, 'DE300')] }
    if (nuts?.length) return { items: [] }
    // Europe's: one too old for the four weeks.
    return { items: [item('e1', 2e9, 'IT', 3), item('e2', 1.4e9, 'EL303', 5), item('old', 9e9, 'FR10', 40)] }
  })
})
afterEach(() => vi.restoreAllMocks())

describe('PublicSpendingView', () => {
  it("opens on Europe's twelve months, not on a search box", async () => {
    const { wrapper } = await mountPage()
    expect(wrapper.find('input[type="search"]').exists()).toBe(false)
    expect(text(wrapper, 'ps-europe-value')).toContain('€781.7B')
    expect(text(wrapper, 'ps-europe-contracts')).toContain('305,439')
    expect(text(wrapper, 'ps-europe-single')).toContain('34%')
    expect(text(wrapper, 'ps-europe-countries')).toContain('31')
    expect(text(wrapper, 'ps-method')).toContain('8 Dec 2025')
    expect(text(wrapper, 'ps-method')).toContain('7 Dec 2026')
  })

  it("shows the reader's country, its rank, what it buys and where", async () => {
    const { wrapper } = await mountPage()
    expect(getSpendingOverview).toHaveBeenCalledWith({ country: 'PRT', lang: 'en' })
    expect(text(wrapper, 'ps-country-name')).toContain('Portugal')
    expect(wrapper.text()).toContain('Near you')
    expect(text(wrapper, 'ps-country-value')).toContain('€15B')
    expect(text(wrapper, 'ps-country-rank')).toContain('#3 of 5')
    const construction = wrapper.find('[data-testid="ps-country-sector-45"]')
    expect(construction.attributes('href')).toBe('/?cpv=45')
    expect(construction.text()).toContain('€6B')
    expect(text(wrapper, 'ps-country-regions')).toContain('Grande Lisboa')
    // €10B of Portugal's €15B names a region.
    expect(text(wrapper, 'ps-country-regions')).toContain('67% of the value names a region')
  })

  it("lists the biggest contracts of the reader's region when it has enough", async () => {
    const { wrapper } = await mountPage()
    expect(getBriefing).toHaveBeenCalledWith('public-investment', { nuts: ['PT1A'], volume: 10 })
    expect(text(wrapper, 'ps-near')).toContain('Biggest contracts in Grande Lisboa')
    expect(rowsOf(wrapper, 'ps-near-list')).toHaveLength(3)
  })

  it('falls back to the whole country when the region has too few', async () => {
    getBriefing.mockImplementation(async (_slug, { nuts } = {}) => {
      if (nuts?.[0] === 'PT1A') return { items: [item('r1', 9e6, 'PT1A0')] }
      if (nuts?.[0] === 'PT') return { items: [item('p1', 3e8, 'PT170'), item('p2', 2e8, 'PT11A')] }
      return { items: [] }
    })
    const { wrapper } = await mountPage()
    expect(text(wrapper, 'ps-near')).toContain('Biggest contracts in Portugal')
    expect(rowsOf(wrapper, 'ps-near-list')[0]).toContain('€300M')
  })

  it("lists Europe's biggest of the last four weeks, largest first", async () => {
    const { wrapper } = await mountPage()
    const rows = rowsOf(wrapper, 'ps-europe-list')
    expect(rows).toHaveLength(2)
    expect(rows[0]).toContain('€2B')
    expect(rows[0]).toContain('Contract e1')
    expect(rows[1]).toContain('Greece')
  })

  it('ranks countries by total, or per person among those with a population', async () => {
    const { wrapper } = await mountPage()
    const order = () => wrapper.findAll('[data-testid^="ps-country-bar-"]').map((b) => b.attributes('data-testid').slice(-3))
    expect(order()).toEqual(['DEU', 'FRA', 'PRT', 'LUX', 'GBR'])
    await wrapper.find('[data-testid="ps-per-person"]').trigger('click')
    // Luxembourg spends most per inhabitant; the UK has no population here.
    expect(order()).toEqual(['LUX', 'PRT', 'FRA', 'DEU'])
    expect(text(wrapper, 'ps-country-bar-LUX')).toContain('€7,246')
  })

  it('opens a country from its bar: its figures, contracts and winners', async () => {
    const { wrapper } = await mountPage()
    await wrapper.find('[data-testid="ps-country-bar-DEU"]').trigger('click')
    await flushPromises()
    expect(getSpendingOverview).toHaveBeenLastCalledWith({ country: 'DEU', lang: 'en' })
    expect(fetchRecommendations).toHaveBeenLastCalledWith('DEU', { limit: 5 })
    expect(getBriefing).toHaveBeenCalledWith('public-investment', { nuts: ['DE'], volume: 10 })
    expect(text(wrapper, 'ps-country-name')).toContain('Germany')
    // Not where the reader is: no "near you", and Germany's own list.
    expect(wrapper.text()).not.toContain('Near you')
    expect(text(wrapper, 'ps-near')).toContain('Biggest contracts in Germany')
    expect(wrapper.find('[data-testid="ps-country-bar-DEU"]').attributes('aria-pressed')).toBe('true')
  })

  it('opens a country from the picker', async () => {
    const { wrapper } = await mountPage()
    await wrapper.find('[data-testid="ps-country-select"]').setValue('FRA')
    await flushPromises()
    expect(getSpendingOverview).toHaveBeenLastCalledWith({ country: 'FRA', lang: 'en' })
    expect(text(wrapper, 'ps-country-name')).toContain('France')
  })

  it('without a country, Europe alone and a picker', async () => {
    fetchClientRegion.mockResolvedValue({ country_alpha3: null, nuts0: null })
    const { wrapper } = await mountPage()
    expect(getSpendingOverview).toHaveBeenCalledWith({ country: null, lang: 'en' })
    expect(text(wrapper, 'ps-country')).toContain('Pick a country')
    expect(wrapper.find('[data-testid="ps-near"]').exists()).toBe(false)
    expect(fetchRecommendations).not.toHaveBeenCalled()
    expect(rowsOf(wrapper, 'ps-europe-list')).toHaveLength(2)
  })

  it('links winners and buyers to their profiles, the original name on hover', async () => {
    const { wrapper } = await mountPage()
    expect(wrapper.find('[data-testid="ps-company-c1"]').attributes('href')).toBe('/c/c1/profile')
    const buyer = wrapper.find('[data-testid="ps-authority-a1"]')
    expect(buyer.attributes('href')).toBe('/c/a1/profile')
    expect(buyer.attributes('title')).toContain('Município de X')
  })

  it('says so when the figures fail, and still lists the contracts', async () => {
    getSpendingOverview.mockRejectedValue(new Error('503'))
    const { wrapper } = await mountPage()
    expect(wrapper.find('[data-testid="ps-error"]').exists()).toBe(true)
    expect(wrapper.find('[data-testid="ps-europe-tiles"]').exists()).toBe(false)
    expect(rowsOf(wrapper, 'ps-europe-list')).toHaveLength(2)
  })

  it('asks again in the new language when the reader switches', async () => {
    const { useLang } = await import('../../src/composables/useLang.js')
    await mountPage()
    try {
      useLang().setLang('fr')
      await flushPromises()
      expect(getSpendingOverview).toHaveBeenLastCalledWith({ country: 'PRT', lang: 'fr' })
    } finally {
      useLang().setLang('en')
      await flushPromises()
    }
  })
})
