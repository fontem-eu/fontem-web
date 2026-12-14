import { describe, it, expect, afterEach } from 'vitest'
import { mount, flushPromises } from '@vue/test-utils'
import { createRouter, createMemoryHistory } from 'vue-router'
import { makeTestI18n } from './helpers/i18n.js'
import MobileTabBar from '../../src/components/MobileTabBar.vue'
import { useSidebar } from '../../src/composables/useSidebar.js'
import { useAssistantOpen } from '../../src/composables/useAssistantOpen.js'

/**
 * The phone's bottom bar (2026-12-05). The menu used to sit behind the
 * logo and the assistant's button floated over every page's text; the
 * places a visitor comes for are now tabs under the thumb. Take part
 * replaced Ask (2026-12-09): the header's bar is where one asks.
 */
const ROUTES = ['/', '/spending', '/countries', '/country/:code', '/company/:id', '/map', '/petitions', '/petitions/:id', '/debates', '/debates/:id', '/politician/:id']

async function mountAt(path) {
  const router = createRouter({
    history: createMemoryHistory(),
    routes: ROUTES.map((p) => ({ path: p, component: { template: '<div />' } })),
  })
  await router.push(path); await router.isReady()
  const wrapper = mount(MobileTabBar, { global: { plugins: [router, makeTestI18n()] } })
  await flushPromises()
  return { wrapper, router }
}

const tab = (w, key) => w.find(`[data-testid="tab-${key}"]`)
const current = (w) => w.findAll('[aria-current="page"]').map((el) => el.attributes('data-testid'))

describe('MobileTabBar', () => {
  afterEach(() => {
    useSidebar().closeMobile()
    useAssistantOpen().closeAssistant()
  })

  it('offers Home, Spending, Countries, Take part and More, named', async () => {
    const { wrapper } = await mountAt('/')
    expect(wrapper.find('nav').attributes('aria-label')).toBe('Main sections')
    expect(wrapper.findAll('.tab').map((t) => t.text())).toEqual(['Home', 'Spending', 'Countries', 'Take part', 'More'])
    expect(tab(wrapper, 'home').attributes('href')).toBe('/')
    expect(tab(wrapper, 'spending').attributes('href')).toBe('/spending')
    expect(tab(wrapper, 'countries').attributes('href')).toBe('/countries')
    expect(tab(wrapper, 'take-part').attributes('href')).toBe('/petitions')
  })

  it('has no Ask tab: the header\'s bar is where one asks', async () => {
    const { wrapper } = await mountAt('/')
    expect(tab(wrapper, 'ask').exists()).toBe(false)
  })

  it('marks where the reader is, a country under Countries, a company under Spending, a petition under Take part', async () => {
    expect(current((await mountAt('/')).wrapper)).toEqual(['tab-home'])
    expect(current((await mountAt('/country/PRT')).wrapper)).toEqual(['tab-countries'])
    expect(current((await mountAt('/company/c1')).wrapper)).toEqual(['tab-spending'])
    expect(current((await mountAt('/petitions')).wrapper)).toEqual(['tab-take-part'])
    expect(current((await mountAt('/petitions/eci-1')).wrapper)).toEqual(['tab-take-part'])
    for (const path of ['/debates', '/debates/MTG-PL-1', '/politician/22858']) {
      expect(current((await mountAt(path)).wrapper)).toEqual(['tab-take-part'])
    }
    // A page none of the tabs leads to marks none of them.
    expect(current((await mountAt('/map')).wrapper)).toEqual([])
  })

  it('Take part leads to the petitions, and closes an assistant the menu opened', async () => {
    const { wrapper, router } = await mountAt('/')
    useAssistantOpen().openAssistant()
    await tab(wrapper, 'take-part').trigger('click')
    await flushPromises()
    expect(router.currentRoute.value.path).toBe('/petitions')
    expect(useAssistantOpen().open.value).toBe(false)
  })

  it('More opens the menu, and closes the assistant if it was open', async () => {
    const { wrapper } = await mountAt('/')
    const { mobileOpen } = useSidebar()
    useAssistantOpen().openAssistant()
    await tab(wrapper, 'more').trigger('click')
    expect(mobileOpen.value).toBe(true)
    expect(useAssistantOpen().open.value).toBe(false)
    expect(tab(wrapper, 'more').attributes('aria-expanded')).toBe('true')
  })

  it('going somewhere closes the menu the bar opened', async () => {
    const { wrapper, router } = await mountAt('/')
    useSidebar().openMobile()
    await tab(wrapper, 'countries').trigger('click')
    await flushPromises()
    expect(useSidebar().mobileOpen.value).toBe(false)
    expect(router.currentRoute.value.path).toBe('/countries')
  })
})
