/**
 * The small pieces of the live UI: the bar, the dot's project roll-up, the
 * tab id every request carries, the bell's place in the header, and the
 * relative-time helper the bell and discussion lists share.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import { createRouter, createMemoryHistory } from 'vue-router'
import { makeTestI18n } from './helpers/i18n.js'
import { _internal } from '../../src/api/session.js'
import LiveChangeBar from '../../src/components/LiveChangeBar.vue'
import AppHeader from '../../src/components/AppHeader.vue'
import { request } from '../../src/api/community.js'
import { clientId } from '../../src/api/clientId.js'
import { since } from '../../src/utils/since.js'

describe('LiveChangeBar', () => {
  it('is a polite notice with no buttons when given only a message', () => {
    const w = mount(LiveChangeBar, { props: { message: 'Updated just now.', tone: 'info', testId: 'x' } })
    expect(w.attributes('aria-live')).toBe('polite')
    expect(w.classes()).toContain('live-bar--info')
    expect(w.text()).toBe('Updated just now.')
    expect(w.findAll('button')).toHaveLength(0)
  })

  it('offers the two choices and says which was taken', async () => {
    const w = mount(LiveChangeBar, {
      props: { message: 'Changed elsewhere.', primaryLabel: 'Load the latest', secondaryLabel: 'Keep mine', testId: 'q' },
    })
    expect(w.classes()).toContain('live-bar--warn')
    await w.find('[data-testid="q-primary"]').trigger('click')
    await w.find('[data-testid="q-secondary"]').trigger('click')
    expect(w.emitted('primary')).toHaveLength(1)
    expect(w.emitted('secondary')).toHaveLength(1)
  })
})

describe('every request names its tab', () => {
  afterEach(() => { vi.unstubAllGlobals() })

  it('sends X-Client-Id, the same id for the life of the page', async () => {
    const fetch = vi.fn(async () => ({ ok: true, status: 200, json: async () => ({}) }))
    vi.stubGlobal('fetch', fetch)
    await request('POST', '/studio/projects', { name: 'x' })
    await request('POST', '/studio/projects', { name: 'y' })
    const ids = fetch.mock.calls.map(([, init]) => init.headers['X-Client-Id'])
    expect(ids[0]).toBe(clientId())
    expect(ids[1]).toBe(ids[0])
    expect(clientId()).toMatch(/^[A-Za-z0-9-]{8,64}$/)
  })
})

describe('the bell in the header', () => {
  const makeRouter = () => createRouter({
    history: createMemoryHistory(),
    routes: ['/', '/login'].map((path) => ({ path, component: { template: '<div/>' } })),
  })
  async function mountAt(path) {
    const router = makeRouter(); await router.push(path); await router.isReady()
    const w = mount(AppHeader, {
      global: { plugins: [router, makeTestI18n()], stubs: { TickerSearch: true, NotificationBell: { template: '<div data-testid="bell-stub" />' } } },
    })
    await flushPromises()
    return w
  }
  beforeEach(() => { _internal.clearForTests(); localStorage.clear() })
  afterEach(() => { _internal.clearForTests(); localStorage.clear() })

  it('is not there for a visitor', async () => {
    expect((await mountAt('/')).find('[data-testid="bell-stub"]').exists()).toBe(false)
  })

  it('is there for a signed-in reader, and not on the login page', async () => {
    _internal.setUserForTests({ id: 'me', name: 'Me' })
    expect((await mountAt('/')).find('[data-testid="bell-stub"]').exists()).toBe(true)
    expect((await mountAt('/login')).find('[data-testid="bell-stub"]').exists()).toBe(false)
  })
})

describe('since', () => {
  it('says how long ago, then the date once it is old', () => {
    const now = Date.now()
    expect(since(new Date(now - 5 * 60_000).toISOString(), 'en')).toBe('5 minutes ago')
    expect(since(new Date(now - 3 * 3_600_000).toISOString(), 'en')).toBe('3 hours ago')
    expect(since(new Date(now - 2 * 86_400_000).toISOString(), 'en')).toBe('2 days ago')
    expect(since('2020-01-15T12:00:00Z', 'en')).toMatch(/2020/)
    expect(since(null, 'en')).toBe('')
  })
})
