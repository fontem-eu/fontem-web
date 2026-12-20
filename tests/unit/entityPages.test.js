/**
 * The one-page entity profiles (EntityProfileView) and the pages of a
 * venue, a legal act and a sanctions entry. The sections' own components
 * are stubbed: what is under test is which sections a page has, where it
 * sends a reader whose URL names the wrong kind, and what the new pages say.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { mount, flushPromises } from '@vue/test-utils'
import { defineComponent, h } from 'vue'
import { createRouter, createMemoryHistory } from 'vue-router'
import { makeTestI18n } from './helpers/i18n.js'

vi.mock('../../src/api/gmr.js', () => ({ fetchFundamentals: vi.fn() }))
vi.mock('../../src/api/entities.js', () => ({
  getFund: vi.fn(),
  getFilings: vi.fn(),
  getMarket: vi.fn(),
  getVenue: vi.fn(),
  getVenueIssuers: vi.fn(),
  getLegalAct: vi.fn(),
  getSanction: vi.fn(),
}))

// A stand-in that renders its name, and lets a test emit what the real
// one would.
function stub(name, emits = []) {
  return defineComponent({
    name,
    props: {
      gmrId: { type: String, default: '' }, entityId: { type: String, default: '' },
      symbol: { type: String, default: '' }, fund: { type: Object, default: null },
      qid: { type: String, default: '' }, entityType: { type: String, default: '' },
    },
    emits,
    setup(props) {
      return () => h('div', { 'data-testid': `stub-${name}` }, props.gmrId || props.entityId || props.symbol || '')
    },
  })
}
vi.mock('../../src/components/EntityNutsMap.vue', () => ({ __esModule: true, default: stub('EntityNutsMap') }))
vi.mock('../../src/components/GraphExplorer.vue', () => ({ __esModule: true, default: stub('GraphExplorer') }))
vi.mock('../../src/components/discussions/DiscussionsPanel.vue', () => ({ __esModule: true, default: stub('DiscussionsPanel') }))
vi.mock('../../src/components/ProfilePanel.vue', () => ({ __esModule: true, default: stub('ProfilePanel') }))
vi.mock('../../src/components/OwnershipPanel.vue', () => ({ __esModule: true, default: stub('OwnershipPanel') }))
vi.mock('../../src/components/ContractsPanel.vue', () => ({ __esModule: true, default: stub('ContractsPanel') }))
vi.mock('../../src/components/CohesionGrantsPanel.vue', () => ({ __esModule: true, default: stub('CohesionGrantsPanel') }))
vi.mock('../../src/components/WikidataPanel.vue', () => ({ __esModule: true, default: stub('WikidataPanel') }))
vi.mock('../../src/components/profile/FinancialsSection.vue', () => ({ __esModule: true, default: stub('FinancialsSection') }))

import EntityProfileView from '../../src/views/EntityProfileView.vue'
import VenueView from '../../src/views/VenueView.vue'
import LegalActView from '../../src/views/LegalActView.vue'
import SanctionView from '../../src/views/SanctionView.vue'
import FilingsPanel from '../../src/components/profile/FilingsPanel.vue'
import MarketPanel from '../../src/components/profile/MarketPanel.vue'
import { fetchFundamentals } from '../../src/api/gmr.js'
import * as api from '../../src/api/entities.js'

const Blank = { template: '<div />' }

function router() {
  return createRouter({
    history: createMemoryHistory(),
    routes: [
      { path: '/company/:gmr_id', component: EntityProfileView, meta: { entityKind: 'company' } },
      { path: '/authority/:authority_id', component: EntityProfileView, meta: { entityKind: 'authority' } },
      { path: '/fund/:gmr_id', component: EntityProfileView, meta: { entityKind: 'fund' } },
      { path: '/venue/:mic', component: VenueView },
      { path: '/act/:celex', component: LegalActView },
      { path: '/sanction/:id', component: SanctionView },
      { path: '/:rest(.*)*', component: Blank },
    ],
  })
}

/** Mount the app's router view at `path`, as the app would. */
async function visit(path) {
  const r = router()
  await r.push(path)
  await r.isReady()
  const App = { template: '<router-view />' }
  const w = mount(App, { global: { plugins: [r, makeTestI18n()] } })
  await flushPromises()
  await flushPromises()
  return { w, r }
}

/** fetch for /api/companies and /api/authorities: `answers` by path prefix. */
function serve(answers) {
  globalThis.fetch = vi.fn(async (url) => {
    const path = String(url).split('?')[0]
    const hit = Object.entries(answers).find(([prefix]) => path === prefix)
    if (!hit) return { ok: false, status: 404, json: async () => ({}) }
    return { ok: true, status: 200, json: async () => hit[1] }
  })
}

const sectionIds = (w) => w.findAll('[data-testid^="section-link-"]').map((a) => a.attributes('data-testid').replace('section-link-', ''))

beforeEach(() => {
  vi.clearAllMocks()
  api.getFilings.mockResolvedValue({ total: 0, kinds: [], items: [], matching: 0 })
  api.getMarket.mockResolvedValue({ listings: { total: 0, rows: [] }, operated_venues: [], sanctions: [] })
  fetchFundamentals.mockRejectedValue(new Error('not listed'))
})

afterEach(() => {
  delete globalThis.fetch
})

describe('a company has one page with everything on it', () => {
  it('names it, and lists the sections it has something for', async () => {
    serve({ '/api/companies/c1': { company_name: 'ACME GmbH', country: 'DEU', contract_count: 3, total_contract_value_eur: 1e6 } })
    api.getFilings.mockResolvedValue({ total: 12, kinds: [{ kind: 'Inside Information', count: 12 }], items: [], matching: 12 })
    const { w } = await visit('/company/c1')
    expect(w.find('[data-testid="entity-title"]').text()).toBe('ACME GmbH')
    // No figures: no financials. Filings found: kept, with their count. No
    // listings, venues or sanctions: the markets section goes.
    expect(sectionIds(w)).toEqual(['overview', 'filings', 'ownership', 'contracts', 'map', 'connections', 'discussions'])
    expect(w.find('[data-testid="section-link-filings"]').text()).toContain('12')
    expect(w.find('[data-testid="stub-ContractsPanel"]').text()).toBe('c1')
  })

  it('has a financials section when the company has figures', async () => {
    serve({ '/api/companies/c1': { company_name: 'ASML', country: 'NLD' } })
    fetchFundamentals.mockResolvedValue({ per_year: [{ year: 2025, revenue: 1 }], ticker: 'ASML.AS' })
    const { w } = await visit('/company/c1')
    expect(sectionIds(w)).toContain('financials')
  })

  it('marks a sanctioned company in its header', async () => {
    serve({ '/api/companies/c1': { company_name: 'ROSBANK', country: 'RUS' } })
    api.getMarket.mockResolvedValue({ listings: { total: 0, rows: [] }, operated_venues: [],
      sanctions: [{ entity_id: 's1', name: 'Rosbank', regime: 'RUS' }] })
    const { w } = await visit('/company/c1')
    expect(w.find('[data-testid="entity-sanctioned"]').exists()).toBe(true)
    expect(sectionIds(w)).toContain('markets')
  })

  it("sends a company that is one body with an authority to the authority's page", async () => {
    serve({
      '/api/companies/c1': { company_name: 'Região X', authority_id: 'a1' },
      '/api/authorities/a1': { authority_name: 'Região X', contract_count: 9 },
    })
    const { r } = await visit('/company/c1#contracts')
    expect(r.currentRoute.value.path).toBe('/authority/a1')
    expect(r.currentRoute.value.hash).toBe('#contracts')
  })

  it("sends a public body's or a fund's id under /company/ to its own page", async () => {
    serve({ '/api/companies/x1': { company_name: null }, '/api/authorities/x1': { authority_name: 'Bundesamt' } })
    expect((await visit('/company/x1')).r.currentRoute.value.path).toBe('/authority/x1')
    serve({ '/api/companies/f1': { company_name: null } })
    api.getFund.mockResolvedValue({ name: 'ISHARES III' })
    expect((await visit('/company/f1')).r.currentRoute.value.path).toBe('/fund/f1')
  })

  it('says so when there is nothing by that id', async () => {
    serve({ '/api/companies/zz': { company_name: null } })
    api.getFund.mockRejectedValue(Object.assign(new Error('404'), { status: 404 }))
    const { w } = await visit('/company/zz')
    expect(w.find('[data-testid="entity-not-found"]').exists()).toBe(true)
  })
})

describe('a public body and a fund', () => {
  it("a public body's company records feed its filings, listings and ownership", async () => {
    serve({ '/api/authorities/a1': { authority_name: 'Lisboa', country: 'PRT', contract_count: 40,
      as_company: { gmr_id: 'c9', contract_count: 2 } } })
    const { w } = await visit('/authority/a1')
    expect(w.find('[data-testid="stub-OwnershipPanel"]').text()).toBe('c9')
    expect(api.getFilings).toHaveBeenCalledWith('c9', expect.anything())
    expect(sectionIds(w)).not.toContain('financials')
  })

  it('a public body with no company side has no ownership section', async () => {
    serve({ '/api/authorities/a2': { authority_name: 'Bundesamt', country: 'DEU' } })
    const { w } = await visit('/authority/a2')
    expect(sectionIds(w)).toEqual(['overview', 'contracts', 'map', 'connections', 'discussions'])
  })

  it('a fund shows its record, and no contracts, map or discussions', async () => {
    api.getFund.mockResolvedValue({ gmr_id: 'f1', name: 'ISHARES III', lei: 'L1', country: 'IRL', counts: { listings: 3 } })
    api.getMarket.mockResolvedValue({ listings: { total: 3, rows: [{ isin: 'IE1', mic: 'XLON', venue: 'LSE', venue_known: true }] },
      operated_venues: [], sanctions: [] })
    const { w } = await visit('/fund/f1')
    expect(w.find('[data-testid="entity-title"]').text()).toBe('ISHARES III')
    expect(w.find('[data-testid="fund-fact-lei"]').text()).toBe('L1')
    expect(sectionIds(w)).toEqual(['overview', 'markets', 'ownership', 'connections'])
  })
})

describe('the panels', () => {
  const mountPanel = (C, props) => mount(C, { props, global: { plugins: [router(), makeTestI18n()], stubs: { RouterLink: { template: '<a><slot /></a>' } } } })

  it('filings narrow to a kind and page on', async () => {
    api.getFilings.mockResolvedValue({
      total: 3, matching: 3,
      kinds: [{ kind: 'Inside Information', label: 'Inside Information', count: 2 }, { kind: 'Annual reports', count: 1 }],
      items: [{ id: 'ACT/1', date: '2026-01-29', kind: 'Inside Information', title: 'RESULTATS', url: 'https://echanges.dila.gouv.fr/x.pdf', title_lang: 'fr' }],
    })
    const w = mountPanel(FilingsPanel, { gmrId: 'c1' })
    await flushPromises()
    expect(w.emitted('count')[0]).toEqual([3])
    expect(w.find('[data-testid="filings-list"] a').attributes('href')).toBe('https://echanges.dila.gouv.fr/x.pdf')
    expect(w.find('[data-testid="filings-list"] a').attributes('lang')).toBe('fr')
    await w.findAll('[data-testid="filings-kind"]')[0].trigger('click')
    await flushPromises()
    expect(api.getFilings).toHaveBeenLastCalledWith('c1', { kind: 'Inside Information', limit: 20, offset: 0 })
    await w.find('[data-testid="filings-more"]').trigger('click')
    expect(api.getFilings).toHaveBeenLastCalledWith('c1', { kind: 'Inside Information', limit: 20, offset: 1 })
  })

  it('the market panel shows sanctions first, venues operated and listings', async () => {
    api.getMarket.mockResolvedValue({
      listings: { total: 1, rows: [{ isin: 'FR0000121014', ticker: 'MC', mic: 'XPAR', venue: 'EURONEXT PARIS', venue_known: true,
        operator: { kind: 'company', id: 'op1', name: 'EURONEXT PARIS SA' } }] },
      operated_venues: [{ mic: 'ALXP', name: 'EURONEXT GROWTH PARIS', category: 'MLTF', listings: 4 }],
      sanctions: [{ entity_id: 's1', name: 'Rosbank', regime: 'RUS' }],
    })
    const w = mountPanel(MarketPanel, { gmrId: 'c1' })
    await flushPromises()
    expect(w.emitted('counts')[0]).toEqual([{ listings: 1, venues: 1, sanctions: 1 }])
    expect(w.find('[data-testid="market-sanctions"]').text()).toContain('Rosbank')
    expect(w.find('[data-testid="market-operated"]').text()).toContain('Multilateral trading facility')
    expect(w.find('[data-testid="market-listings"]').text()).toContain('FR0000121014')
  })
})

describe('the new pages', () => {
  it('a venue: operator, kind of market and who trades there', async () => {
    api.getVenue.mockResolvedValue({ mic: 'XPAR', name: 'EURONEXT PARIS', market_category: 'RMKT', status: 'ACTIVE',
      country: 'FRA', operator: { kind: 'company', id: 'op1', name: 'EURONEXT PARIS SA' }, listings: 31, segments: [] })
    api.getVenueIssuers.mockResolvedValue({ total: 1, rows: [{ party: { kind: 'fund', id: 'f1', name: 'A FUND' }, listings: 2 }] })
    const { w } = await visit('/venue/xpar')
    expect(api.getVenue).toHaveBeenCalledWith('XPAR')
    expect(w.find('[data-testid="venue-title"]').text()).toBe('EURONEXT PARIS')
    expect(w.find('[data-testid="venue-operator"]').attributes('href')).toBe('/company/op1')
    expect(w.find('[data-testid="venue-facts"]').text()).toContain('Regulated market')
    expect(w.find('[data-testid="venue-issuers"] a').attributes('href')).toBe('/fund/f1')
  })

  it('a legal act: votes, lobbyists and related acts, each linked', async () => {
    api.getLegalAct.mockResolvedValue({
      celex: '32024R1689', title: 'Artificial Intelligence Act', doc_type: 'Regulation', in_force: 'true',
      eurlex_url: 'https://eur-lex.europa.eu/legal-content/EN/TXT/?uri=CELEX:32024R1689',
      procedures: [{ process_id: '2021-0106', label: '2021/0106(COD)', title: 'AI Act', vote_total: 1,
        votes: [{ vote_id: 1, date: '2024-03-13', outcome: 'ADOPTED', votes_for: 523, votes_against: 46, votes_abstention: 49, title: 'AI Act' }] }],
      lobbyists: { total: 1, rows: [{ id: 'l1', name: 'A Lobby' }] },
      sanctions: { total: 0, rows: [] }, regimes: [], petitions: [],
      related: { amended_by: { total: 1, rows: [{ celex: '32025R0001', title: 'Amendment' }] } },
    })
    const { w } = await visit('/act/32024R1689')
    expect(w.find('[data-testid="act-title"]').text()).toBe('Artificial Intelligence Act')
    expect(w.find('[data-testid="act-eurlex"]').attributes('href')).toContain('CELEX:32024R1689')
    expect(w.find('[data-testid="act-lobbyists"] a').attributes('href')).toBe('/lobbyist/l1')
    expect(w.find('[data-testid="vote-row"]').exists()).toBe(true)
    expect(w.find('a[href="/act/32025R0001"]').exists()).toBe(true)
    expect(sectionIds(w)).toEqual(['votes', 'lobbyists', 'related'])
  })

  it("an act the graph does not hold still points to its text", async () => {
    api.getLegalAct.mockRejectedValue(Object.assign(new Error('404'), { status: 404 }))
    const { w } = await visit('/act/32099R9999')
    expect(w.find('[data-testid="act-not-found"] a').attributes('href')).toContain('CELEX:32099R9999')
  })

  it('a sanctions entry: names, acts, countries and the companies matched', async () => {
    api.getSanction.mockResolvedValue({
      entity_id: 's1', name: 'Rosbank', subject_type: 'entity', aliases: ['Rosbank', 'PJSC Rosbank'],
      sanction_regime: 'RUS', designation_date: '2022-03-15',
      acts: [{ celex: '32014R0269', title: 'Regulation 269/2014' }], regimes: [],
      countries: [{ code: 'RUS', name: 'Russia' }], matched: [{ kind: 'company', id: 'c1', name: 'ROSBANK' }],
    })
    const { w } = await visit('/sanction/s1')
    expect(w.find('[data-testid="sanction-title"]').text()).toBe('Rosbank')
    expect(w.text()).toContain('PJSC Rosbank')
    expect(w.find('[data-testid="sanction-acts"] a').attributes('href')).toBe('/act/32014R0269')
    expect(w.find('[data-testid="sanction-matched"] a').attributes('href')).toBe('/company/c1')
  })
})
