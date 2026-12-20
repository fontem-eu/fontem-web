import { describe, it, expect, vi, beforeEach } from 'vitest'
import { mount, flushPromises } from '@vue/test-utils'
import { createRouter, createMemoryHistory } from 'vue-router'
import { makeTestI18n } from './helpers/i18n.js'

// HomeView is a ticker's URL (/c/:ticker): it sends the reader to the
// company the ticker names, or keeps a page with the ticker's figures when
// no company record is behind it. The tabbed shell it used to be is gone;
// every entity has one page (EntityProfileView).

vi.mock('../../src/api/gmr.js', () => ({
  fetchFundamentals: vi.fn(),
}))

import HomeView from '../../src/views/HomeView.vue'
import { fetchFundamentals } from '../../src/api/gmr.js'

const Page = { template: '<div data-testid="company-page" />' }
const FinancialsSectionStub = {
  name: 'FinancialsSection',
  template: '<div data-testid="financials-section" />',
  props: ['symbol'],
}

async function mountAt(path) {
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [
      { path: '/c/:ticker', component: HomeView },
      { path: '/company/:gmr_id', component: Page },
    ],
  })
  await router.push(path)
  await router.isReady()
  const wrapper = mount(HomeView, {
    global: { plugins: [router, makeTestI18n()], stubs: { FinancialsSection: FinancialsSectionStub } },
  })
  await flushPromises()
  return { wrapper, router }
}

beforeEach(() => {
  fetchFundamentals.mockReset()
})

describe('HomeView — a ticker names a company', () => {
  it("sends a ticker to its company's page, on the figures", async () => {
    fetchFundamentals.mockResolvedValue({ gmr_id: 'asml-gid', ticker: 'ASML.AS' })
    const { router } = await mountAt('/c/ASML.AS')
    expect(fetchFundamentals).toHaveBeenCalledWith('ASML.AS', 1)
    expect(router.currentRoute.value.path).toBe('/company/asml-gid')
    expect(router.currentRoute.value.hash).toBe('#financials')
  })

  it('keeps the section a link asked for', async () => {
    fetchFundamentals.mockResolvedValue({ gmr_id: 'asml-gid' })
    const { router } = await mountAt('/c/ASML.AS#ownership')
    expect(router.currentRoute.value.hash).toBe('#ownership')
  })

  it("sends an entity's id under /c/ to the entity's page without asking for figures", async () => {
    const id = '56ab66d0-e14a-59e5-9b82-e066e9483c45'
    const { router } = await mountAt(`/c/${id}`)
    expect(fetchFundamentals).not.toHaveBeenCalled()
    expect(router.currentRoute.value.path).toBe(`/company/${id}`)
  })

  it('keeps a page with the figures of a ticker no company record is behind', async () => {
    fetchFundamentals.mockResolvedValue({ ticker: 'AAPL', gmr_id: null })
    const { wrapper, router } = await mountAt('/c/AAPL')
    expect(router.currentRoute.value.path).toBe('/c/AAPL')
    expect(wrapper.find('h1').text()).toBe('AAPL')
    expect(wrapper.findComponent(FinancialsSectionStub).props('symbol')).toBe('AAPL')
  })

  it('treats an unknown ticker the same way', async () => {
    fetchFundamentals.mockRejectedValue(new Error('404'))
    const { wrapper } = await mountAt('/c/NOPE')
    expect(wrapper.find('[data-testid="financials-section"]').exists()).toBe(true)
  })
})
