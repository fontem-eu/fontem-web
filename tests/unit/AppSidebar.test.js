import { _internal } from '../../src/api/session.js'
import { describe, it, expect, afterEach, beforeEach, vi } from 'vitest'
// Signed in, the rail mounts the Studio tree on every page, and the tree
// loads your projects. Keep that off the network.
vi.mock('../../src/api/studio.js', async () => (await import('./helpers/studioApiMock.js')).makeStudioApiMock())
// And the answers list under Answers.
vi.mock('../../src/api/answers.js', () => ({
  listMyAnswers: vi.fn(async () => ({ items: [
    { id: 'a1', path: '/answers/a1', question: 'How much did Portugal spend on hospitals?', visibility: 'private' },
  ] })),
}))
import { mount, flushPromises } from '@vue/test-utils'
import { createRouter, createMemoryHistory } from 'vue-router'
import { makeTestI18n } from './helpers/i18n.js'
import AppSidebar from '../../src/components/AppSidebar.vue'

function makeRouter() {
  return createRouter({
    history: createMemoryHistory(),
    routes: ['/', '/answers', '/answers/:id', '/stories-feed', '/petitions', '/spending', '/map', '/explore', '/data-quality', '/my-stories', '/my-reviews', '/briefings', '/my-briefings', '/account', '/studio', '/studio/p/:projectId', '/parliament', '/debates/:id', '/politician/:id'].map((p) => ({ path: p, component: { template: '<div />' } })),
  })
}
async function mountAt(path = '/') {
  const router = makeRouter(); await router.push(path); await router.isReady()
  const wrapper = mount(AppSidebar, { global: { plugins: [router, makeTestI18n()] } })
  await flushPromises()
  return { wrapper, router }
}

/** The nav's entries, split into the groups the rail draws rules between. */
function groupsOf(wrapper) {
  const groups = [[]]
  for (const el of wrapper.find('[data-testid="app-nav"]').element.children) {
    if (el.tagName === 'HR') groups.push([])
    else if (el.dataset?.testid?.startsWith('nav-')) groups.at(-1).push(el.dataset.testid.slice(4))
  }
  return groups
}

describe('AppSidebar (nav rail)', () => {
  beforeEach(() => { _internal.clearForTests(); localStorage.clear() })
  afterEach(() => { _internal.clearForTests(); localStorage.clear() })

  it('shows visitors three sections: what to read, where to look things up, and the data', async () => {
    const { wrapper } = await mountAt('/')
    expect(groupsOf(wrapper)).toEqual([
      ['feed', 'answers', 'petitions', 'parliament'],
      ['spending', 'countries', 'atlas'],
      ['dashboards', 'catalogue'],
    ])
    expect(wrapper.find('[data-testid="nav-feed"]').text()).toBe('Home')
    expect(wrapper.find('[data-testid="nav-answers"]').attributes('href')).toBe('/answers')
    expect(wrapper.find('[data-testid="nav-parliament"]').attributes('href')).toBe('/parliament')
    expect(wrapper.find('[data-testid="nav-parliament"]').text()).toBe('EU Parliament')
    // The public answers are for everyone; the list of your own is not.
    expect(wrapper.find('[data-testid="answers-nav"]').exists()).toBe(false)
    expect(wrapper.find('[data-testid="nav-spending"]').attributes('href')).toBe('/spending')
    expect(wrapper.find('[data-testid="nav-atlas"]').attributes('href')).toBe('/map')
    expect(wrapper.find('[data-testid="nav-countries"]').attributes('href')).toBe('/countries')
    expect(wrapper.find('[data-testid="nav-dashboards"]').attributes('href')).toBe('/data-quality')
    // Stats is gone; Studio and the contribution entries are signed-in only.
    expect(wrapper.find('[data-testid="nav-data-stats"]').exists()).toBe(false)
    expect(wrapper.find('[data-testid="nav-studio"]').exists()).toBe(false)
    expect(wrapper.find('[data-testid="nav-my-reports"]').exists()).toBe(false)
  })

  it('lights the Parliament entry on a debate and on a politician too', async () => {
    for (const path of ['/parliament', '/debates/MTG-PL-1', '/politician/1']) {
      const { wrapper } = await mountAt(path)
      expect(wrapper.find('[data-testid="nav-parliament"]').classes()).toContain('active')
    }
  })

  it('gives Data Studio a section of its own when signed in, before the contribution entries', async () => {
    _internal.setAccessToken('test-token')
    const { wrapper } = await mountAt('/')
    const groups = groupsOf(wrapper)
    expect(groups).toHaveLength(5)
    expect(groups.slice(0, 3).flat()).toEqual(['feed', 'answers', 'petitions', 'parliament', 'spending', 'countries', 'atlas', 'dashboards', 'catalogue'])
    expect(groups[3]).toEqual(['studio'])
    expect(groups[4].slice(0, 2)).toEqual(['assistant', 'my-reports'])
  })

  it('signed in, the phone menu opens the assistant: the bottom bar has no Ask tab', async () => {
    _internal.setAccessToken('test-token')
    const { useSidebar } = await import('../../src/composables/useSidebar.js')
    const { useAssistantOpen } = await import('../../src/composables/useAssistantOpen.js')
    const { wrapper } = await mountAt('/')
    useSidebar().openMobile()
    const entry = wrapper.find('[data-testid="nav-assistant"]')
    expect(entry.text()).toBe('AI Assistant')
    // Above 900px the assistant has its own button; the rail hides this one.
    expect(entry.classes()).toContain('rail-item--phone')
    await entry.trigger('click')
    expect(useAssistantOpen().open.value).toBe(true)
    expect(useSidebar().mobileOpen.value).toBe(false)
    useAssistantOpen().closeAssistant()
  })

  it('gives a visitor no assistant entry: the header\'s bar answers them', async () => {
    const { wrapper } = await mountAt('/')
    expect(wrapper.find('[data-testid="nav-assistant"]').exists()).toBe(false)
  })

  it('lists your questions under Answers when signed in, each a link to its answer', async () => {
    _internal.setAccessToken('test-token')
    const { wrapper } = await mountAt('/answers/a1')
    const items = wrapper.findAll('[data-testid="answers-nav-item"]')
    expect(items.map((i) => i.text())).toEqual(['How much did Portugal spend on hospitals?'])
    expect(items[0].attributes('href')).toBe('/answers/a1')
    expect(items[0].classes()).toContain('active')
    expect(wrapper.find('[data-testid="answers-nav-all"]').attributes('href')).toBe('/answers?tab=mine')
  })

  it('has no link to the retired Stats hub or geographic explorer', async () => {
    _internal.setAccessToken('test-token')
    const { wrapper } = await mountAt('/')
    const hrefs = wrapper.findAll('[data-testid^="nav-"]').map((a) => a.attributes('href'))
    expect(hrefs).not.toContain('/explore')
    expect(hrefs).not.toContain('/geo')
  })

  it('has no Preferences button: display settings are on /account, via the account row', async () => {
    const { wrapper } = await mountAt('/')
    expect(wrapper.find('[data-testid="rail-settings"]').exists()).toBe(false)
    const account = wrapper.find('[data-testid="rail-account"]')
    expect(account.attributes('href')).toBe('/account')
    // Signed out it must say the settings are there, or nobody looking
    // for a language would click a row that only says "Log in".
    expect(account.text()).toBe('Log in · Preferences')
  })

  it('does not repeat the logo directly under the header one', async () => {
    // The header shows the mark a few pixels above. Repeating it as the
    // first thing in the rail reads as a mistake rather than as branding,
    // so expanded the rail head carries the wordmark alone.
    const { wrapper } = await mountAt('/')
    const head = wrapper.find('[data-testid="rail-home"]')
    expect(head.exists()).toBe(true)
    expect(head.findComponent({ name: 'MosaicMark' }).exists()).toBe(false)
    expect(head.findComponent({ name: 'Wordmark' }).exists()).toBe(true)
  })

  it('marks Spending active on /spending', async () => {
    const { wrapper } = await mountAt('/spending')
    expect(wrapper.find('[data-testid="nav-spending"]').classes()).toContain('active')
  })

  it('marks Dashboards active on /data-quality', async () => {
    const { wrapper } = await mountAt('/data-quality')
    expect(wrapper.find('[data-testid="nav-dashboards"]').classes()).toContain('active')
  })

  it('has one Home entry, not separate Stories and Briefings entries, signed in or out', async () => {
    // Feed, Stories and Briefings were three entries over one stream;
    // stories-only and briefings-only are filters inside the feed now.
    for (const signedIn of [false, true]) {
      if (signedIn) _internal.setAccessToken('test-token')
      const { wrapper } = await mountAt('/')
      expect(wrapper.find('[data-testid="nav-feed"]').attributes('href')).toBe('/')
      expect(wrapper.find('[data-testid="nav-stories"]').exists()).toBe(false)
      expect(wrapper.find('[data-testid="nav-briefings"]').exists()).toBe(false)
      wrapper.unmount()
    }
  })

  it('keeps Home active while a filter is applied', async () => {
    const { wrapper } = await mountAt('/?show=stories')
    expect(wrapper.find('[data-testid="nav-feed"]').classes()).toContain('active')
  })

  it('marks My Stories active on /my-stories', async () => {
    _internal.setAccessToken('test-token')
    const { wrapper } = await mountAt('/my-stories')
    expect(wrapper.find('[data-testid="nav-my-reports"]').classes()).toContain('active')
  })

  it('has an account entry at the bottom + a collapse toggle', async () => {
    const { wrapper } = await mountAt('/')
    expect(wrapper.find('[data-testid="rail-account"]').exists()).toBe(true)
    expect(wrapper.find('[data-testid="rail-collapse"]').exists()).toBe(true)
  })

  it('shows the Data Studio navigator on every page when signed in, not only inside /studio', async () => {
    _internal.setAccessToken('test-token')
    for (const path of ['/studio', '/', '/map']) {
      const { wrapper } = await mountAt(path)
      expect(wrapper.find('[data-testid="studio-nav"]').exists()).toBe(true)
      wrapper.unmount()
    }
  })

  it('shows no Data Studio navigator to anonymous visitors', async () => {
    const { wrapper } = await mountAt('/')
    expect(wrapper.find('[data-testid="studio-nav"]').exists()).toBe(false)
  })

  it('collapse toggle flips the collapsed rail class', async () => {
    localStorage.setItem('fontem-sidebar-collapsed', '0')
    const { wrapper } = await mountAt('/')
    expect(wrapper.find('[data-testid="app-sidebar"]').classes()).not.toContain('rail--collapsed')
    await wrapper.find('[data-testid="rail-collapse"]').trigger('click')
    await flushPromises()
    expect(wrapper.find('[data-testid="app-sidebar"]').classes()).toContain('rail--collapsed')
  })

})

// ── briefings: reading is the feed, the editor configures ────────────
//
// Briefings used to have two entries with backwards-reading names: the
// reading stream (/my-briefings) and the subscription editor (/briefings).
// The reading stream is a view of the feed now (?show=briefings), so only
// the editor is left, and it belongs with the things you configure about
// your own account. These pin destinations, not labels.
describe('AppSidebar — briefings placement', () => {
  beforeEach(() => { _internal.clearForTests(); localStorage.clear() })
  afterEach(() => { _internal.clearForTests(); localStorage.clear() })

  // Reading briefings is a filter of the feed now (?show=briefings), so
  // the only briefings entry left is the one for managing them.
  it('puts the subscription EDITOR with the account-level entries', async () => {
    _internal.setAccessToken('test-token')
    const { wrapper } = await mountAt('/')
    expect(wrapper.find('[data-testid="nav-my-briefings"]').attributes('href')).toBe('/briefings')
    expect(groupsOf(wrapper).at(-1)).toContain('my-briefings')
  })

  it('has no separate entry for reading briefings', async () => {
    _internal.setAccessToken('test-token')
    const { wrapper } = await mountAt('/')
    expect(wrapper.find('[data-testid="nav-briefings"]').exists()).toBe(false)
  })

  it('hides the subscription editor from signed-out visitors', async () => {
    const { wrapper } = await mountAt('/')
    expect(wrapper.find('[data-testid="nav-my-briefings"]').exists()).toBe(false)
  })

  it('closes the phone drawer from its scrim, a button the keyboard reaches too', async () => {
    const { useSidebar } = await import('../../src/composables/useSidebar.js')
    const { wrapper } = await mountAt('/')
    useSidebar().openMobile()
    await flushPromises()
    const scrim = wrapper.find('[data-testid="rail-scrim"]')
    expect(scrim.element.tagName).toBe('BUTTON')
    expect(scrim.attributes('type')).toBe('button')
    expect(scrim.attributes('aria-label')).toBe('Close')
    await scrim.trigger('click')
    expect(useSidebar().mobileOpen.value).toBe(false)
    expect(wrapper.find('[data-testid="rail-scrim"]').exists()).toBe(false)
  })
})
