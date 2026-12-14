/**
 * SearchView — the unified /search results page.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { mount, flushPromises } from '@vue/test-utils'
import { createRouter, createMemoryHistory } from 'vue-router'
import { makeTestI18n } from './helpers/i18n.js'

const searchGraph = vi.fn()
const searchStories = vi.fn()
const fetchNutsRegions = vi.fn()

vi.mock('../../src/api/search.js', () => ({
  searchGraph: (...a) => searchGraph(...a),
  searchStories: (...a) => searchStories(...a),
}))
vi.mock('../../src/api/nuts.js', () => ({
  fetchNutsRegions: (...a) => fetchNutsRegions(...a),
}))
const fetchClientRegion = vi.fn()
vi.mock('../../src/api/geo.js', () => ({
  fetchClientRegion: (...a) => fetchClientRegion(...a),
}))
const routeQuery = vi.fn(async () => ({ route: 'lookup', answers: false }))
const streamAsk = vi.fn(async () => {})
vi.mock('../../src/api/ask.js', () => ({
  routeQuery: (...a) => routeQuery(...a),
  streamAsk: (...a) => streamAsk(...a),
  askAllowance: vi.fn(async () => null),
  saveAskStory: vi.fn(),
}))

import SearchView from '../../src/views/SearchView.vue'
import { NEAR_KEY, resetNearEstimate } from '../../src/composables/useSearchNear.js'

const t = (key, args) => makeTestI18n().global.t(key, args)

function makeRouter() {
  return createRouter({
    history: createMemoryHistory(),
    routes: [
      { path: '/', component: { template: '<div/>' } },
      { path: '/search', component: SearchView },
      { path: '/company/:gmr_id/:view?', component: { template: '<div/>' } },
      { path: '/authority/:authority_id/:view?', component: { template: '<div/>' } },
      { path: '/contract/:noticeId', component: { template: '<div/>' } },
      { path: '/c/:ticker/:view', component: { template: '<div/>' } },
      { path: '/stories/:id', component: { template: '<div/>' } },
      { path: '/lobbyist/:disclosureId', component: { template: '<div/>' } },
      { path: '/petitions/:id', component: { template: '<div/>' } },
      { path: '/debates/:id', component: { template: '<div/>' } },
      { path: '/map', component: { template: '<div/>' } },
      { path: '/privacy', component: { template: '<div/>' } },
    ],
  })
}

async function mountAt(query) {
  const router = makeRouter()
  router.push({ path: '/search', query })
  await router.isReady()
  const w = mount(SearchView, { global: { plugins: [router, makeTestI18n()] } })
  await flushPromises()
  return { w, router }
}

beforeEach(() => {
  searchGraph.mockReset()
  searchStories.mockReset()
  fetchNutsRegions.mockReset()
  fetchClientRegion.mockReset()
  fetchClientRegion.mockResolvedValue({ country_alpha3: null, nuts0: null, nuts3: null, nuts3_name: null })
  resetNearEstimate()
  localStorage.clear()
  fetchNutsRegions.mockResolvedValue({
    regions: [
      { code: 'PT', name: 'Portugal', level: 0 },
      { code: 'DE', name: 'Germany', level: 0 },
      { code: 'PT1', name: 'Continente', level: 1 },
      { code: 'PT17', name: 'Área Metropolitana de Lisboa', level: 2 },
      { code: 'PT170', name: 'Grande Lisboa', level: 3 },
    ],
  })
  searchGraph.mockResolvedValue({
    results: [
      { type: 'company', id: 'c1', title: 'Apple Inc.', subtitle: 'AAPL', context: 'Cupertino · Inc.', country: 'USA', date: null, score: 3, meta: {} },
      { type: 'contract', id: 't1', title: 'Apple procurement', subtitle: 'PRT', context: '', country: 'PRT', date: '2022-05-01', score: 0, meta: { value_eur: 1200000 } },
    ],
    counts: { company: 1, contract: 1, authority: 0, person: 0, lobbyist: 0, cohesion: 0, sanction: 0 },
    has_more: false,
  })
  searchStories.mockResolvedValue([
    { id: 's1', title: 'Apple story', abstract: 'about apples', created_at: '2023-01-01' },
  ])
})

describe('SearchView', () => {
  it('fetches both backends and renders typed results', async () => {
    const { w } = await mountAt({ q: 'apple' })
    expect(searchGraph).toHaveBeenCalledWith(expect.objectContaining({ q: 'apple' }))
    expect(searchStories).toHaveBeenCalledWith(expect.objectContaining({ q: 'apple' }))
    const text = w.text()
    expect(text).toContain('Apple Inc.')
    expect(text).toContain('Apple procurement')
    expect(text).toContain('Apple story')
  })

  it('names a result\'s country once, in the reader\'s language, not its code twice', async () => {
    // The graph API sends a company's alpha-3 as both its subtitle and its
    // country; a card read "POL / POL" (2026-12-05).
    searchGraph.mockResolvedValue({
      results: [
        { type: 'company', id: 'c1', title: 'Siemens Healthcare', subtitle: 'POL', context: '', country: 'POL', date: null, score: 1, meta: {} },
        { type: 'lobbyist', id: 'L1', title: 'Brauer-Bund', subtitle: '', context: '', country: 'GERMANY', date: null, score: 0, meta: {} },
      ],
      counts: { company: 1, lobbyist: 1 },
      has_more: false,
    })
    searchStories.mockResolvedValue([])
    const { w } = await mountAt({ q: 'siemens' })
    const company = w.find('[data-testid="result-company"]')
    expect(company.find('.result-subtitle').exists()).toBe(false)
    expect(company.find('[data-testid="result-country"]').text()).toBe('🇵🇱 Poland')
    // A country that is not a code stays as it came.
    expect(w.find('[data-testid="result-lobbyist"] [data-testid="result-country"]').text()).toBe('GERMANY')
  })

  it('renders contextual info on cards (backend context + formatted contract value)', async () => {
    const { w } = await mountAt({ q: 'apple' })
    const contexts = w.findAll('[data-testid="result-context"]').map((n) => n.text())
    expect(contexts).toContain('Cupertino · Inc.')              // company context
    expect(contexts.some((c) => /€.*1\.2M|1\.2M/.test(c))).toBe(true)  // formatted contract value
  })

  it('says what a company won and a public body awarded, as their pages count it', async () => {
    searchGraph.mockResolvedValue({
      results: [
        { type: 'company', id: 'c1', title: 'Siemens AG', subtitle: '', context: '', country: 'DEU', score: 2, meta: {},
          figures: { contracts: 34, value_eur: 12_300_000 } },
        { type: 'authority', id: 'a1', title: 'DB Netz AG', subtitle: '', context: '', country: 'DEU', score: 1, meta: {},
          figures: { contracts: 8350, value_eur: 7.56e10 } },
        // Contracts but no value anyone can trust: the count alone.
        { type: 'company', id: 'c2', title: 'Siemens Ltd', subtitle: '', context: '', country: 'GBR', score: 1, meta: {},
          figures: { contracts: 2, value_eur: 0 } },
        { type: 'company', id: 'c3', title: 'Siemens Holding', subtitle: '', context: '', country: 'DEU', score: 0, meta: {} },
      ],
      counts: { company: 3, authority: 1 },
      has_more: false,
    })
    searchStories.mockResolvedValue([])
    const { w } = await mountAt({ q: 'siemens' })
    const figures = w.findAll('[data-testid="result-figures"]').map((n) => n.text())
    expect(figures).toEqual(['Contracts won: 34 · €12.3M', 'Contracts awarded: 8,350 · €75.6B', 'Contracts won: 2'])
  })

  it('makes the whole card link to the detail route (company, contract, story)', async () => {
    const { w } = await mountAt({ q: 'apple' })
    const links = w.findAll('a.result-card').map((a) => a.attributes('href'))
    expect(links.some((h) => h.includes('/company/c1'))).toBe(true)
    expect(links.some((h) => h.includes('/contract/t1'))).toBe(true)
    expect(links.some((h) => h.includes('/stories/s1'))).toBe(true)
    // clickable cards carry the affordance class
    expect(w.findAll('.result-card--link').length).toBeGreaterThanOrEqual(3)
  })

  it('links authorities to their entity page and cohesion to the grant page', async () => {
    searchGraph.mockResolvedValue({
      results: [
        { type: 'authority', id: 'auth-9', title: 'Ministério das Finanças', subtitle: '', context: '', country: 'PRT', date: null, score: 0, meta: {} },
        { type: 'cohesion', id: 'proj-1', title: 'Bridge project', subtitle: '', context: '', country: 'CZE', date: null, score: 0, meta: { company_gmr_id: 'gmr-benef-1' } },
      ],
      counts: { authority: 1, cohesion: 1 },
      has_more: false,
    })
    searchStories.mockResolvedValue([])
    const { w } = await mountAt({ q: 'x' })
    const links = w.findAll('a.result-card').map((a) => a.attributes('href'))
    // The semantic entity URL, which renders the same full page /c/:id
    // does — profile, procurement, graph. It used to be the ticker-shaped
    // URL; both work, this one is the canonical one the sitemap uses.
    expect(links.some((h) => h.includes('/authority/auth-9'))).toBe(true)
    // A grant opens on its own page, which names the beneficiary — also for
    // the fifth of grants whose beneficiary is unnamed and has no company.
    expect(links.some((h) => h.includes('/grant/proj-1'))).toBe(true)
  })

  it('opens a lobbyist card on the lobbyist\'s page, where its goals are in the reader\'s language', async () => {
    // The page links the registrant's own website; the card linked straight
    // there, so the translated goals and summary were reachable by URL only.
    searchGraph.mockResolvedValue({
      results: [
        { type: 'lobbyist', id: '71234567890-12', title: 'Deutscher Brauer-Bund', subtitle: '', context: '', country: 'GERMANY', date: null, score: 0, meta: { url: 'www.brauer-bund.de' } },
        { type: 'person', id: 'p-1', title: 'Jane Director', subtitle: '', context: '', country: null, date: null, score: 0, meta: {} },
      ],
      counts: { lobbyist: 1, person: 1 },
      has_more: false,
    })
    searchStories.mockResolvedValue([])
    const { w, router } = await mountAt({ q: 'x' })
    // a person from a national register opens on the person's page
    const person = w.find('[data-testid="result-person"] .result-card')
    expect(person.attributes('href')).toBe('/person/p-1')
    const card = w.find('[data-testid="result-lobbyist"] .result-card')
    expect(card.attributes('href')).toBe('/lobbyist/71234567890-12')
    await card.trigger('click')
    await flushPromises()
    expect(router.currentRoute.value.path).toBe('/lobbyist/71234567890-12')
  })

  it('finds petitions and opens each on its page', async () => {
    searchGraph.mockResolvedValue({
      results: [{ type: 'petition', id: 'ECI(2024)000007', title: 'Stop à la destruction des jeux vidéo', title_original: 'Stop Destroying Videogames', subtitle: "Demande à l'UE de garder jouables les jeux vendus.", subtitle_is_summary: true, context: '', country: 'FRA', date: '2024-06-19', score: 0, meta: {} }],
      counts: { petition: 1 },
      has_more: false,
    })
    searchStories.mockResolvedValue([])
    const { w } = await mountAt({ q: 'jeux' })
    expect(searchGraph.mock.calls[0][0].types).toContain('petition')
    const card = w.find('[data-testid="result-petition"] .result-card')
    expect(card.attributes('href')).toBe('/petitions/ECI(2024)000007')
    expect(card.text()).toContain(t('search.type.petition'))
    expect(card.find('.result-title').attributes('title')).toContain('Stop Destroying Videogames')
  })

  it('says when a card\'s line under the title is a summary written by machine', async () => {
    searchGraph.mockResolvedValue({
      results: [
        { type: 'lobbyist', id: 'L1', title: 'Deutscher Brauer-Bund', subtitle: 'Represents German brewers at the EU.', subtitle_is_summary: true, context: '', country: null, date: null, score: 0, meta: {} },
        { type: 'company', id: 'c1', title: 'Apple Inc.', subtitle: 'AAPL', context: '', country: null, date: null, score: 0, meta: {} },
      ],
      counts: { lobbyist: 1, company: 1 },
      has_more: false,
    })
    searchStories.mockResolvedValue([])
    const { w } = await mountAt({ q: 'x' })
    const lobby = w.find('[data-testid="result-lobbyist"]')
    expect(lobby.find('.result-subtitle').text()).toBe('Represents German brewers at the EU.')
    expect(lobby.find('[data-testid="result-machine-summary"]').exists()).toBe(true)
    expect(w.find('[data-testid="result-company"] [data-testid="result-machine-summary"]').exists()).toBe(false)
  })

  it('offers a translated authority\'s published name, as a name, not a title', async () => {
    searchGraph.mockResolvedValue({
      results: [{ type: 'authority', id: 'a1', title: 'Straßen- und Autobahndirektion', title_original: 'Ředitelství silnic a dálnic', subtitle: '', context: '', country: 'CZE', date: null, score: 0, meta: {} }],
      counts: { authority: 1 },
      has_more: false,
    })
    searchStories.mockResolvedValue([])
    const { w } = await mountAt({ q: 'x' })
    const hint = w.find('[data-testid="result-authority"] .result-title').attributes('title')
    expect(hint).toBe(t('title_translation.name_hint', { original: 'Ředitelství silnic a dálnic' }))
  })

  it('entity-type facets live inside the advanced drawer (hidden by default)', async () => {
    const { w } = await mountAt({ q: 'apple' })
    // facets not visible until advanced is opened
    expect(w.find('[data-testid="facet-company"]').exists()).toBe(false)
    await w.find('[data-testid="advanced-toggle"]').trigger('click')
    expect(w.find('[data-testid="facet-company"]').exists()).toBe(true)
  })

  it('toggling a type facet updates the URL query', async () => {
    const { w, router } = await mountAt({ q: 'apple' })
    await w.find('[data-testid="advanced-toggle"]').trigger('click')
    await w.find('[data-testid="facet-company"]').trigger('change')
    await flushPromises()
    expect(router.currentRoute.value.query.types).toBeDefined()
    expect(router.currentRoute.value.query.types).not.toContain('company')
  })

  it('picking a region in the cascade updates the URL query', async () => {
    const { w, router } = await mountAt({ q: 'apple' })
    await w.find('[data-testid="advanced-toggle"]').trigger('click')
    await flushPromises()
    await w.find('[data-testid="nuts-l0"]').setValue('PT')
    await flushPromises()
    expect(router.currentRoute.value.query.nuts).toBe('PT')
  })

  it('reconstructs the cascade from a nuts code in the URL and filters by it', async () => {
    await mountAt({ q: 'apple', nuts: 'PT17' })
    expect(searchGraph).toHaveBeenCalledWith(expect.objectContaining({ nuts: 'PT17' }))
    // region filter suppresses the (geography-less) story backend
    expect(searchStories).not.toHaveBeenCalled()
  })

  it('shows an empty state when nothing matches', async () => {
    searchGraph.mockResolvedValue({ results: [], counts: {}, has_more: false })
    searchStories.mockResolvedValue([])
    const { w } = await mountAt({ q: 'zzz' })
    expect(w.find('[data-testid="search-empty"]').exists()).toBe(true)
  })
})

describe('SearchView — legislation results', () => {
  it('renders a legislation card with an external EUR-Lex link', async () => {
    searchGraph.mockResolvedValue({
      results: [
        {
          type: 'legislation', id: '32024L1385',
          title: 'Directive (EU) 2024/1385 on combating violence against women',
          subtitle: '32024L1385', context: 'Directive', country: null,
          date: '2024-05-14', score: 0,
          meta: { celex: '32024L1385', eurlex_url: 'https://eur-lex.europa.eu/legal-content/EN/TXT/?uri=CELEX:32024L1385' },
        },
      ],
      counts: { legislation: 1 },
      has_more: false,
    })
    const { w } = await mountAt({ q: 'violence women', types: 'legislation' })
    const ext = w.find('[data-testid="result-external-link"]')
    expect(ext.exists()).toBe(true)
    expect(ext.attributes('href')).toContain('CELEX:32024L1385')
    expect(ext.attributes('target')).toBe('_blank')
    expect(ext.attributes('rel')).toContain('noopener')
    expect(w.text()).toContain('Directive (EU) 2024/1385')
  })

  it('requests the legislation type from the graph backend', async () => {
    await mountAt({ q: 'violence' })
    const arg = searchGraph.mock.calls[0][0]
    expect(arg.types).toContain('legislation')
  })

  it('people have a facet in the advanced drawer, now that registers load them', async () => {
    const { w } = await mountAt({ q: 'x' })
    await w.find('[data-testid="advanced-toggle"]').trigger('click')
    expect(w.find('[data-testid="facet-person"]').exists()).toBe(true)
  })

  it('legislation facet checkbox is present in the advanced drawer', async () => {
    const { w } = await mountAt({ q: 'violence' })
    await w.find('[data-testid="advanced-toggle"]').trigger('click')
    expect(w.find('[data-testid="facet-legislation"]').exists()).toBe(true)
  })
})

// ── search results reach the full entity page ────────────────────────
//
// The regression this covers: company results linked to a thin
// standalone view that showed contracts and cohesion grants and nothing
// else, so the page with financials, the corporate group, directors and
// the graph was unreachable from search. Authorities went to the
// ticker-shaped URL for the same page. Both now use the semantic entity
// URL, which renders that full page.
describe('SearchView — entity results reach the full profile', () => {
  it('sends a company to its entity page, not a thin one-off view', async () => {
    searchGraph.mockResolvedValue({
      results: [
        { type: 'company', id: 'gmr-1', title: 'Acme SA', subtitle: '', context: '', country: 'PRT', date: null, score: 0, meta: {} },
      ],
      counts: { company: 1 },
      has_more: false,
    })
    searchStories.mockResolvedValue([])
    const { w } = await mountAt({ q: 'acme' })
    const href = w.findAll('a.result-card').map((a) => a.attributes('href'))
    expect(href.some((h) => h.includes('/company/gmr-1'))).toBe(true)
  })

  it('sends companies and authorities to the same kind of page', async () => {
    // They are both entities; a reader clicking either is asking the
    // same question, and the answer lives on one page.
    searchGraph.mockResolvedValue({
      results: [
        { type: 'company', id: 'gmr-1', title: 'Acme SA', subtitle: '', context: '', country: 'PRT', date: null, score: 0, meta: {} },
        { type: 'authority', id: 'auth-1', title: 'Câmara Municipal', subtitle: '', context: '', country: 'PRT', date: null, score: 0, meta: {} },
      ],
      counts: { company: 1, authority: 1 },
      has_more: false,
    })
    searchStories.mockResolvedValue([])
    const { w } = await mountAt({ q: 'x' })
    const href = w.findAll('a.result-card').map((a) => a.attributes('href'))
    expect(href.some((h) => h.includes('/company/gmr-1'))).toBe(true)
    expect(href.some((h) => h.includes('/authority/auth-1'))).toBe(true)
    // Neither falls back to a non-clickable card.
    expect(w.findAll('a.result-card')).toHaveLength(2)
  })
})


describe('Ask Dargle on the results page', () => {
  beforeEach(() => {
    searchGraph.mockResolvedValue({ results: [], counts: {}, has_more: false })
    searchStories.mockResolvedValue([])
    routeQuery.mockClear()
    streamAsk.mockClear()
  })

  it('a link or a page view only asks the router, and runs no answer', async () => {
    routeQuery.mockResolvedValueOnce({ route: 'research', answers: true })
    const { w } = await mountAt({ q: 'how much does a gigafactory cost' })
    expect(routeQuery).toHaveBeenCalledWith('how much does a gigafactory cost')
    expect(streamAsk).not.toHaveBeenCalled()
    expect(w.find('[data-testid="ask-start"]').exists()).toBe(true)
  })

  it('a search the reader submitted is answered', async () => {
    const router = makeRouter()
    router.push('/')
    await router.isReady()
    const w = mount(SearchView, { global: { plugins: [router, makeTestI18n()] } })
    await router.push({ path: '/search', query: { q: 'how many contracts' }, state: { ask: true } })
    await flushPromises()
    expect(streamAsk).toHaveBeenCalledTimes(1)
    expect(streamAsk.mock.calls[0][0]).toEqual({ query: 'how many contracts' })
    expect(w.find('[data-testid="ask-answer"]').exists()).toBe(true)
  })

  it('a name is a lookup: no panel beyond the router call', async () => {
    const { w } = await mountAt({ q: 'Siemens AG' })
    expect(w.find('[data-testid="ask-answer"]').exists()).toBe(false)
    expect(streamAsk).not.toHaveBeenCalled()
  })
})


describe('SearchView — results near the reader', () => {
  const lastNear = () => searchGraph.mock.calls.at(-1)[0].near

  it('ranks near the estimated region and says which, and that it is an estimate', async () => {
    fetchClientRegion.mockResolvedValue({ country_alpha3: 'PRT', nuts0: 'PT', nuts3: 'PT1A0', nuts3_name: 'Grande Lisboa' })
    const { w } = await mountAt({ q: 'hospital' })
    expect(searchGraph).toHaveBeenCalledTimes(1)
    expect(lastNear()).toBe('PT1A0')
    expect(w.find('[data-testid="near-region"]').text()).toBe(t('search.near.ranked', { region: 'Grande Lisboa' }))
    expect(w.text()).toContain(t('search.near.estimated'))
    // Not in the URL: a shared link ranks for whoever opens it.
    expect(w.vm.$route.query.near).toBeUndefined()
  })

  it('without an estimate it searches with no region and offers to pick one', async () => {
    const { w } = await mountAt({ q: 'hospital' })
    expect(lastNear()).toBeUndefined()
    expect(w.find('[data-testid="near-choose"]').exists()).toBe(true)
    expect(w.find('[data-testid="near-region"]').exists()).toBe(false)
  })

  it('a region the reader picks replaces the estimate and is remembered in the browser', async () => {
    fetchClientRegion.mockResolvedValue({ nuts3: 'PT1A0', nuts3_name: 'Grande Lisboa' })
    const { w } = await mountAt({ q: 'hospital' })
    await w.find('[data-testid="near-change"]').trigger('click')
    await flushPromises()
    await w.find('[data-testid="near-picker"] [data-testid="nuts-l0"]').setValue('DE')
    await flushPromises()
    expect(lastNear()).toBe('DE')
    expect(w.find('[data-testid="near-region"]').text()).toBe(t('search.near.ranked', { region: 'Germany' }))
    expect(w.text()).not.toContain(t('search.near.estimated'))
    expect(JSON.parse(localStorage.getItem(NEAR_KEY))).toEqual({ code: 'DE', name: 'Germany' })
    // The next visit uses it without asking for an estimate.
    resetNearEstimate()
    fetchClientRegion.mockClear()
    await mountAt({ q: 'hospital' })
    expect(lastNear()).toBe('DE')
    expect(fetchClientRegion).not.toHaveBeenCalled()
  })

  it('turned off, it searches with no region, also on the next visit, until turned back on', async () => {
    fetchClientRegion.mockResolvedValue({ nuts3: 'PT1A0', nuts3_name: 'Grande Lisboa' })
    const { w } = await mountAt({ q: 'hospital' })
    await w.find('[data-testid="near-off"]').trigger('click')
    await flushPromises()
    expect(lastNear()).toBeUndefined()
    resetNearEstimate()
    const again = (await mountAt({ q: 'hospital' })).w
    expect(lastNear()).toBeUndefined()
    await again.find('[data-testid="near-estimate"]').trigger('click')
    await flushPromises()
    expect(lastNear()).toBe('PT1A0')
    expect(localStorage.getItem(NEAR_KEY)).toBeNull()
  })

  it('a region picked while the estimate is still on its way is not replaced by it', async () => {
    let arrive
    fetchClientRegion.mockReturnValue(new Promise((res) => { arrive = res }))
    const router = makeRouter()
    router.push({ path: '/search', query: { q: 'hospital' } })
    await router.isReady()
    const w = mount(SearchView, { global: { plugins: [router, makeTestI18n()] } })
    await flushPromises()
    await w.find('[data-testid="near-choose"]').trigger('click')
    await flushPromises()
    await w.find('[data-testid="near-picker"] [data-testid="nuts-l0"]').setValue('DE')
    await flushPromises()
    arrive({ nuts3: 'PT1A0', nuts3_name: 'Grande Lisboa' })
    await flushPromises()
    expect(w.find('[data-testid="near-region"]').text()).toBe(t('search.near.ranked', { region: 'Germany' }))
    expect(lastNear()).toBe('DE')
  })

  it('turned off while the estimate is still on its way, it stays off', async () => {
    let arrive
    fetchClientRegion.mockReturnValue(new Promise((res) => { arrive = res }))
    const router = makeRouter()
    router.push({ path: '/search', query: { q: 'hospital' } })
    await router.isReady()
    const w = mount(SearchView, { global: { plugins: [router, makeTestI18n()] } })
    await flushPromises()
    await w.find('[data-testid="near-choose"]').trigger('click')
    await flushPromises()
    await w.find('[data-testid="near-picker"] [data-testid="nuts-l0"]').setValue('DE')
    await flushPromises()
    await w.find('[data-testid="near-off"]').trigger('click')
    await flushPromises()
    arrive({ nuts3: 'PT1A0', nuts3_name: 'Grande Lisboa' })
    await flushPromises()
    expect(w.find('[data-testid="near-region"]').exists()).toBe(false)
    expect(lastNear()).toBeUndefined()
  })

  it('explains itself on the privacy page', async () => {
    fetchClientRegion.mockResolvedValue({ nuts3: 'PT1A0', nuts3_name: 'Grande Lisboa' })
    const { w } = await mountAt({ q: 'hospital' })
    expect(w.find('[data-testid="search-near"] a').attributes('href')).toBe('/privacy#location')
  })
})

describe('SearchView — Wikidata items', () => {
  it('opens an item on the page of the entity it describes, else on Wikidata', async () => {
    searchGraph.mockResolvedValue({
      results: [
        { type: 'wikidata', id: 'Q9322', title: 'Deutsche Bahn', subtitle: 'German railway company', context: 'DB Fernverkehr AG', country: 'DEU', date: null, score: 0,
          meta: { url: 'https://www.wikidata.org/wiki/Q9322', links: [{ type: 'company', id: 'gmr-db', name: 'DB Fernverkehr AG' }] } },
        { type: 'wikidata', id: 'Q1', title: 'Some fund', subtitle: '', context: '', country: null, date: null, score: 0,
          meta: { url: 'https://www.wikidata.org/wiki/Q1', links: [{ type: 'fund', id: 'f1', name: 'Some fund' }] } },
      ],
      counts: { wikidata: 2 },
      has_more: false,
    })
    searchStories.mockResolvedValue([])
    const { w } = await mountAt({ q: 'deutsche bahn' })
    const [db, fund] = w.findAll('[data-testid="result-wikidata"] .result-card')
    expect(db.attributes('href')).toBe('/company/gmr-db')
    expect(fund.attributes('href')).toBe('https://www.wikidata.org/wiki/Q1')
    expect(fund.attributes('target')).toBe('_blank')
    expect(db.find('.result-type').text()).toBe(t('search.type.wikidata'))
  })

  it('is asked for and offered as a facet, and so are people (registers load them)', async () => {
    const { w } = await mountAt({ q: 'x' })
    expect(searchGraph.mock.calls[0][0].types).toContain('wikidata')
    expect(searchGraph.mock.calls[0][0].types).toContain('person')
    await w.find('[data-testid="advanced-toggle"]').trigger('click')
    expect(w.find('[data-testid="facet-wikidata"]').exists()).toBe(true)
    expect(w.find('[data-testid="facet-person"]').exists()).toBe(true)
  })
})

describe('one list on one scale', () => {
  const graphPage = (over = {}) => ({
    mode: 'stores', partial: [], has_more: false, counts: { company: 12000, dataset: 1 },
    results: [
      { type: 'dataset', id: 'crim_off_cat', title: 'Recorded offences', subtitle: '', context: '', score: 1.7,
        matched: 'Violações', meta: { source: 'eurostat', time_min: '2008-01-01', time_max: '2024-01-01' } },
      { type: 'company', id: 'g1', title: 'Violac Lda', subtitle: '', context: '', score: 0.4,
        other_names: ['Violac SA'], meta: {} },
    ],
    ...over,
  })
  const story = { id: 's1', title: 'Onde as violações são registadas', abstract: '', score: 1.1 }
  const order = (w) => w.findAll('.result-card').map((c) => c.find('.result-title').text())

  it('puts a story where its score puts it', async () => {
    searchGraph.mockResolvedValue(graphPage())
    searchStories.mockResolvedValue([story])
    const { w } = await mountAt({ q: 'violações' })
    expect(order(w)).toEqual(['Recorded offences', 'Onde as violações são registadas', 'Violac Lda'])
  })

  it('keeps stories first when the API has no common scale', async () => {
    searchGraph.mockResolvedValue(graphPage({ mode: 'hybrid' }))
    searchStories.mockResolvedValue([story])
    const { w } = await mountAt({ q: 'violações' })
    expect(order(w)[0]).toBe('Onde as violações são registadas')
  })

  it('says why a result is there, and opens a data set on the map', async () => {
    searchGraph.mockResolvedValue(graphPage())
    searchStories.mockResolvedValue([])
    const { w } = await mountAt({ q: 'violações' })
    const card = w.find('[data-testid="result-dataset"]')
    expect(card.find('[data-testid="result-matched"]').text()).toContain('Violações')
    expect(card.find('[data-testid="result-context"]').text()).toBe('Eurostat · 2008–2024')
    expect(card.find('.result-card').attributes('href')).toBe('/map?dataset=crim_off_cat')
    expect(w.find('[data-testid="result-names"]').text()).toContain('Violac SA')
  })

  it('offers data sets only where they are searched', async () => {
    searchStories.mockResolvedValue([])
    for (const [mode, dataset, wikidata] of [['stores', true, false], ['hybrid', false, true]]) {
      searchGraph.mockResolvedValue(graphPage({ mode }))
      const { w } = await mountAt({ q: 'violações', types: 'company' })
      expect(w.find('[data-testid="facet-dataset"]').exists()).toBe(dataset)
      expect(w.find('[data-testid="facet-wikidata"]').exists()).toBe(wikidata)
    }
  })

  it('says when a source did not answer', async () => {
    searchGraph.mockResolvedValue(graphPage({ partial: ['contract'] }))
    searchStories.mockResolvedValue([])
    const { w } = await mountAt({ q: 'violações' })
    expect(w.find('[data-testid="search-partial"]').text()).toBe(t('search.partial'))
  })

  it('marks a count the store stopped at', async () => {
    searchGraph.mockResolvedValue(graphPage())
    searchStories.mockResolvedValue([])
    const { w } = await mountAt({ q: 'violações', types: 'company,dataset' })
    expect(w.find('[data-testid="facet-company"]').element.closest('label').textContent).toContain('12,000+')
  })

  it('opens a debate here and a procedure at the Parliament', async () => {
    searchStories.mockResolvedValue([])
    searchGraph.mockResolvedValue(graphPage({ results: [
      { type: 'debate', id: 'MTG-PL-2023-03-16-PVCRE-ITM-12', title: 'Animal welfare', subtitle: '', context: '', date: '2023-03-16', score: 2,
        matched: 'Niels Fuglsang: Animals are sentient', meta: { speeches: 41 } },
      { type: 'procedure', id: '2025-0419', title: 'Amending Regulation', subtitle: '', context: '2025/0419(COD)', score: 1,
        meta: { votes: 31, url: 'https://oeil.europarl.europa.eu/p' } },
    ] }))
    const { w } = await mountAt({ q: 'animals' })
    const [debate, procedure] = w.findAll('.result-card')
    expect(debate.attributes('href')).toBe('/debates/MTG-PL-2023-03-16-PVCRE-ITM-12')
    expect(debate.text()).toContain(t('parliament.n_speeches', { n: 41 }))
    expect(debate.text()).toContain('Niels Fuglsang: Animals are sentient')
    expect(procedure.attributes('href')).toBe('https://oeil.europarl.europa.eu/p')
    expect(procedure.text()).toContain(t('search.votes', { n: 31 }))
  })
})

describe('SearchView — politicians', () => {
  it('shows a politician on their own card, with group, party and country, and opens their page', async () => {
    searchGraph.mockResolvedValue({
      results: [{
        type: 'politician', id: '22858', title: 'Fabienne Keller', subtitle: '', context: '', country: 'FRA', date: null, score: 0,
        meta: { group: 'Renew', group_name: 'Renew Europe Group', party: 'Horizons', is_member: true },
      }],
      counts: { politician: 1 },
      has_more: false,
    })
    searchStories.mockResolvedValue([])
    const { w } = await mountAt({ q: 'keller', types: 'politician' })
    const result = w.find('[data-testid="result-politician"]')
    const card = w.find('a[href="/politician/22858"]')
    expect(result.exists()).toBe(true)
    expect(card.find('.result-type').text()).toBe('Politicians')
    expect(card.find('[data-testid="politician-name"]').text()).toBe('Fabienne Keller')
    expect(card.find('[data-testid="group-badge"]').text()).toBe('Renew')
    expect(card.find('[data-testid="politician-party"]').text()).toBe('Horizons')
    expect(card.find('[data-testid="politician-country"]').text()).toContain('France')
    expect(w.find('[data-testid="facet-politician"]').exists()).toBe(true)
  })
})
