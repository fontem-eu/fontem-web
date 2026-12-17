/**
 * TickerSearch → results-page navigation: pressing Enter without a highlighted
 * autocomplete suggestion takes the user to /search?q=… (the core entry flow
 * into the dedicated results page).
 */
import { describe, it, expect, vi, afterEach } from 'vitest'
import { mount, flushPromises } from '@vue/test-utils'
import { createRouter, createMemoryHistory } from 'vue-router'
import * as tickersApi from '../../src/api/tickers.js'
import TickerSearch from '../../src/components/TickerSearch.vue'

function makeRouter() {
  return createRouter({
    history: createMemoryHistory(),
    routes: [
      { path: '/', component: { template: '<div/>' } },
      { path: '/search', component: { template: '<div/>' } },
    ],
  })
}

describe('TickerSearch navigation', () => {
  it('Enter with a query and no highlighted suggestion routes to /search', async () => {
    const router = makeRouter()
    await router.push('/')
    await router.isReady()
    const push = vi.spyOn(router, 'push')

    const w = mount(TickerSearch, { global: { plugins: [router] } })
    const input = w.find('input')
    await input.setValue('carbon lobbyists')
    await input.trigger('keydown', { key: 'Enter' })

    expect(push).toHaveBeenCalledWith({ path: '/search', query: { q: 'carbon lobbyists' }, state: { ask: true } })
  })

  it('Enter with an empty query does not navigate', async () => {
    const router = makeRouter()
    await router.push('/')
    await router.isReady()
    const push = vi.spyOn(router, 'push')

    const w = mount(TickerSearch, { global: { plugins: [router] } })
    await w.find('input').trigger('keydown', { key: 'Enter' })
    expect(push).not.toHaveBeenCalled()
  })

  it('clicking the search button navigates to /search', async () => {
    const router = makeRouter()
    await router.push('/')
    await router.isReady()
    const push = vi.spyOn(router, 'push')
    const w = mount(TickerSearch, { global: { plugins: [router] } })
    await w.find('input').setValue('carbon')
    await w.find('[data-testid="ticker-search-btn"]').trigger('click')
    expect(push).toHaveBeenCalledWith({ path: '/search', query: { q: 'carbon' }, state: { ask: true } })
  })

  it('offers the ask arrow once there is something to ask, and it asks', async () => {
    const router = makeRouter()
    await router.push('/')
    await router.isReady()
    const push = vi.spyOn(router, 'push')
    const w = mount(TickerSearch, { global: { plugins: [router] } })
    expect(w.find('[data-testid="ticker-search-ask"]').exists()).toBe(false)
    await w.find('input').setValue('   ')
    expect(w.find('[data-testid="ticker-search-ask"]').exists()).toBe(false)
    await w.find('input').setValue('who won the most contracts in Portugal?')
    const ask = w.find('[data-testid="ticker-search-ask"]')
    expect(ask.attributes('aria-label')).toBe('Ask')
    await ask.trigger('click')
    expect(push).toHaveBeenCalledWith({ path: '/search', query: { q: 'who won the most contracts in Portugal?' }, state: { ask: true } })
  })

  it('a search that was in-flight cannot repopulate the dropdown after navigating', async () => {
    vi.useFakeTimers()
    let resolveSearch
    vi.spyOn(tickersApi, 'searchAll').mockReturnValue(
      new Promise((res) => { resolveSearch = res }),
    )
    const router = makeRouter()
    await router.push('/')
    await router.isReady()
    const w = mount(TickerSearch, { global: { plugins: [router] } })
    await w.find('input').setValue('apple')
    await vi.advanceTimersByTimeAsync(300) // fire the debounced (in-flight) search
    // navigate away via the search button before the request resolves
    await w.find('[data-testid="ticker-search-btn"]').trigger('click')
    // the stale request now resolves — it must NOT repopulate the dropdown
    resolveSearch({ companies: [{ name: 'Apple Inc.', ticker: 'AAPL' }], authorities: [], persons: [] })
    await flushPromises()
    expect(w.find('.gmr-results').exists()).toBe(false)
    vi.useRealTimers()
  })

  describe('a suggestion that is not a company opens its own page', () => {
    // Fake time stays on until the test ends: Vue drops an event stamped
    // before its handler was attached, and the card is attached at fake time.
    afterEach(() => {
      vi.useRealTimers()
      vi.restoreAllMocks()
    })

    async function suggest(found) {
      vi.useFakeTimers()
      vi.spyOn(tickersApi, 'searchAll').mockResolvedValue({ companies: [], authorities: [], persons: [], politicians: [], ...found })
      const router = makeRouter()
      await router.push('/')
      await router.isReady()
      const push = vi.spyOn(router, 'push')
      const w = mount(TickerSearch, { global: { plugins: [router] } })
      await w.find('input').setValue('gal')
      await vi.advanceTimersByTimeAsync(300)
      await flushPromises()
      return { w, push }
    }

    it('a public body opens /authority/<id>, and the box does not hand it to the company route', async () => {
      const { w, push } = await suggest({ authorities: [{ authority_id: 'auth 1', name: 'Câmara Municipal de Gaia', country: 'PRT' }] })
      await w.find('button.gmr-card').trigger('click')
      expect(push).toHaveBeenCalledWith('/authority/auth%201')
      expect(w.emitted('select')).toBeUndefined()
      expect(w.find('.gmr-results').exists()).toBe(false)
    })

    it('a person is named once and opens /person/<gmr_id>', async () => {
      const { w, push } = await suggest({ persons: [{ person_id: 'gmr-p1', name: 'Modris Daugste', first_name: 'Modris', country: 'LVA' }] })
      expect(w.find('.ticker-name').text()).toBe('Modris Daugste')
      expect(w.find('[data-testid="badge-person"]').exists()).toBe(true)
      await w.find('button.gmr-card').trigger('click')
      expect(push).toHaveBeenCalledWith('/person/gmr-p1')
    })

    it('a Member of the European Parliament is offered as one, and opens /politician/<id>', async () => {
      const { w, push } = await suggest({ politicians: [{ person_id: '124813', name: 'Kinga Gál', country: 'HUN' }] })
      expect(w.find('[data-testid="badge-politician"]').exists()).toBe(true)
      expect(w.find('.ticker-symbol').exists()).toBe(false)
      await w.find('input').trigger('keydown', { key: 'ArrowDown' })
      await w.find('input').trigger('keydown', { key: 'Enter' })
      expect(push).toHaveBeenCalledWith('/politician/124813')
    })
  })
})
