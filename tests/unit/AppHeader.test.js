import { _internal } from '../../src/api/session.js'
import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest'
import { mount, flushPromises } from '@vue/test-utils'
import { createRouter, createMemoryHistory } from 'vue-router'
import { makeTestI18n } from './helpers/i18n.js'
import AppHeader from '../../src/components/AppHeader.vue'

const TickerSearchStub = { name: 'TickerSearch', template: '<div data-testid="ticker-search" />', props: ['compact'], emits: ['select'] }

function makeRouter() {
  return createRouter({ history: createMemoryHistory(), routes: ['/', '/login', '/spending', '/map', '/my-stories', '/account', '/ai-usage', '/activity', '/c/:ticker', '/c/:ticker/:view', '/company/:gmr_id'].map((p) => ({ path: p, component: { template: '<div/>' } })) })
}
async function mountAt(path = '/') {
  const router = makeRouter(); await router.push(path); await router.isReady()
  const wrapper = mount(AppHeader, { global: { plugins: [router, makeTestI18n()], stubs: { TickerSearch: TickerSearchStub } } })
  await flushPromises(); return { wrapper, router }
}

describe('AppHeader (bezel bar)', () => {
  beforeEach(() => { _internal.clearForTests(); localStorage.clear() })
  afterEach(() => { _internal.clearForTests(); localStorage.clear(); vi.restoreAllMocks(); vi.unstubAllGlobals() })

  it('renders the Dargle wordmark', async () => {
    const { wrapper } = await mountAt('/')
    expect(wrapper.find('h1').text()).toBe('Dargle')
  })
  it('shows the mobile nav-toggle (hamburger) off the login page', async () => {
    const { wrapper } = await mountAt('/')
    expect(wrapper.find('[data-testid="nav-toggle"]').exists()).toBe(true)
  })
  it('off the login page, the mark and the name are a link home (the phone\'s brand row)', async () => {
    const { wrapper } = await mountAt('/spending')
    const home = wrapper.find('[data-testid="header-home"]')
    expect(home.attributes('href')).toBe('/')
    expect(home.attributes('aria-label')).toBe('Dargle')
    expect(home.find('.wordmark').exists()).toBe(true)
    // The bar gets a row of its own below 900px.
    expect(wrapper.find('header').classes()).toContain('app-header--ask-row')
  })
  it('on /login there is no bar and no second home link', async () => {
    const { wrapper } = await mountAt('/login')
    expect(wrapper.find('[data-testid="header-home"]').exists()).toBe(false)
    expect(wrapper.find('header').classes()).not.toContain('app-header--ask-row')
  })
  it('on /login the mark is a home link, not a menu toggle', async () => {
    const { wrapper, router } = await mountAt('/login')
    const btn = wrapper.find('[data-testid="nav-toggle"]')
    expect(btn.exists()).toBe(true)
    const pushSpy = vi.spyOn(router, 'push')
    await btn.trigger('click')
    expect(pushSpy).toHaveBeenCalledWith('/')
  })
  it('below the desktop breakpoint the mark opens the mobile drawer', async () => {
    vi.stubGlobal('matchMedia', vi.fn(() => ({ matches: false }))) // narrow
    const { wrapper } = await mountAt('/')
    const { useSidebar } = await import('../../src/composables/useSidebar.js')
    const s = useSidebar(); s.closeMobile()
    await wrapper.find('[data-testid="nav-toggle"]').trigger('click')
    expect(s.mobileOpen.value).toBe(true)
    s.closeMobile()
  })
  it('at the desktop breakpoint the mark collapses the persistent rail', async () => {
    vi.stubGlobal('matchMedia', vi.fn(() => ({ matches: true }))) // wide
    const { wrapper } = await mountAt('/')
    const { useSidebar } = await import('../../src/composables/useSidebar.js')
    const s = useSidebar()
    s.closeMobile()
    const before = s.collapsed.value
    await wrapper.find('[data-testid="nav-toggle"]').trigger('click')
    expect(s.collapsed.value).toBe(!before) // toggled the rail, not the drawer
    expect(s.mobileOpen.value).toBe(false)
    if (s.collapsed.value !== before) s.toggleCollapsed() // restore
  })
  it('shows the profile/login surface (login when anon)', async () => {
    const { wrapper } = await mountAt('/')
    expect(wrapper.find('[data-testid="header-login"]').exists()).toBe(true)
  })
  it('gives a signed-out visitor the globe, the theme switch and log in, and no gear', async () => {
    const { wrapper } = await mountAt('/')
    const right = wrapper.find('.header-right')
    const ids = right.findAll('[data-testid^="header-"]').map((e) => e.attributes('data-testid'))
    expect(ids).toEqual(['header-lang', 'header-theme', 'header-login'])
    expect(wrapper.find('[data-testid="settings-trigger"]').exists()).toBe(false)
  })
  it('the visitor\'s theme switch flips the theme and keeps it', async () => {
    const { wrapper } = await mountAt('/')
    const before = document.documentElement.classList.contains('dark')
    await wrapper.find('[data-testid="header-theme"]').trigger('click')
    expect(document.documentElement.classList.contains('dark')).toBe(!before)
    expect(localStorage.getItem('dargle-theme')).toBe(before ? 'light' : 'dark')
    await wrapper.find('[data-testid="header-theme"]').trigger('click') // restore
  })
  it('the visitor\'s log in names itself, whether it shows the words or the door', async () => {
    const { wrapper } = await mountAt('/')
    const login = wrapper.find('[data-testid="header-login"]')
    expect(login.attributes('href')).toBe('/login')
    expect(login.attributes('aria-label')).toBe('Log in / Sign up')
    expect(login.find('.profile-login-text').text()).toBe('Log in / Sign up')
    expect(login.find('svg.profile-login-icon').exists()).toBe(true)
  })
  it('signed in: the gear and the account, not the visitor\'s buttons', async () => {
    _internal.setAccessToken('t'); _internal.setUserForTests({ name: 'Alice', email: 'a@b.com' })
    const { wrapper } = await mountAt('/')
    expect(wrapper.find('[data-testid="settings-trigger"]').exists()).toBe(true)
    expect(wrapper.find('[data-testid="profile-trigger"]').exists()).toBe(true)
    for (const id of ['header-lang', 'header-theme', 'header-login']) {
      expect(wrapper.find(`[data-testid="${id}"]`).exists()).toBe(false)
    }
  })
  it('shows the header search on `/`', async () => {
    const { wrapper } = await mountAt('/')
    expect(wrapper.findComponent({ name: 'TickerSearch' }).exists()).toBe(true)
  })
  it('keeps the header search on /spending, which opens on figures, not a search of its own', async () => {
    const { wrapper } = await mountAt('/spending')
    expect(wrapper.findComponent({ name: 'TickerSearch' }).exists()).toBe(true)
  })
  it('hides search on /login', async () => {
    const { wrapper } = await mountAt('/login')
    expect(wrapper.findComponent({ name: 'TickerSearch' }).exists()).toBe(false)
  })
  it("opens a picked ticker's company page, and an id's entity page", async () => {
    const { wrapper, router } = await mountAt('/spending')
    const pushSpy = vi.spyOn(router, 'push')
    const search = wrapper.findComponent({ name: 'TickerSearch' })
    await search.vm.$emit('select', 'MSFT')
    expect(pushSpy).toHaveBeenLastCalledWith('/c/MSFT')
    await search.vm.$emit('select', '56ab66d0-e14a-59e5-9b82-e066e9483c45')
    expect(pushSpy).toHaveBeenLastCalledWith('/company/56ab66d0-e14a-59e5-9b82-e066e9483c45')
  })
})
