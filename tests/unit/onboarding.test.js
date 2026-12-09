/**
 * Guided tours and badges: what a tour points at, what the browser and the
 * account remember, and the Getting started card.
 */
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'

const session = vi.hoisted(() => ({ authed: null }))
vi.mock('../../src/api/session.js', async () => {
  const { ref, computed } = await import('vue')
  session.authed = ref(false)
  return {
    isAuthed: computed(() => session.authed.value),
    currentUser: computed(() => (session.authed.value ? { id: 'me' } : null)),
  }
})
const api = vi.hoisted(() => ({
  getOnboarding: vi.fn(), endTour: vi.fn(), replayTours: vi.fn(),
  reportAchievement: vi.fn(), userAchievements: vi.fn(),
}))
vi.mock('../../src/api/onboarding.js', () => ({
  getOnboarding: (...a) => api.getOnboarding(...a),
  endTour: (...a) => api.endTour(...a),
  replayTours: (...a) => api.replayTours(...a),
  reportAchievement: (...a) => api.reportAchievement(...a),
  userAchievements: (...a) => api.userAchievements(...a),
}))
vi.mock('../../src/api/live.js', () => ({ connectLive: () => ({ close() {}, lastEventId: () => null }) }))
vi.mock('vue-router', () => ({ useRouter: () => ({ push: vi.fn() }), RouterLink: { template: '<a><slot /></a>' } }))

import { TOURS, visibleSteps } from '../../src/onboarding/tours.js'
import { CODES, GETTING_STARTED } from '../../src/onboarding/catalogue.js'
import { escapeHtml, tourRunning } from '../../src/composables/useTour.js'
import {
  STORAGE_KEY, _resetOnboardingForTests, forgetTours, markTour, noteMilestone,
  tourSeen, useOnboarding, wireOnboarding,
} from '../../src/composables/useOnboarding.js'
import { _deliverForTests, _resetLiveForTests } from '../../src/composables/useLive.js'
import GettingStartedCard from '../../src/components/GettingStartedCard.vue'

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..')
const en = JSON.parse(fs.readFileSync(path.join(ROOT, 'src/locales/en.json'), 'utf8'))

function sources(dir) {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const p = path.join(dir, e.name)
    if (e.isDirectory()) return sources(p)
    return /\.(vue|js)$/.test(e.name) ? [fs.readFileSync(p, 'utf8')] : []
  })
}

const toast = { success: vi.fn() }
const t = (key, params = {}) => `${key}${JSON.stringify(params)}`

function signIn(onboarding = { achievements: [], tours: {} }) {
  api.getOnboarding.mockResolvedValue(onboarding)
  session.authed.value = true
  return flushPromises()
}

beforeEach(async () => {
  // Watchers run after a flush: let a signed-in previous test sign out first,
  // or this test's sign-in looks like no change at all.
  session.authed.value = false
  await flushPromises()
  localStorage.clear()
  _resetLiveForTests()
  _resetOnboardingForTests()
  for (const fn of Object.values(api)) fn.mockReset().mockResolvedValue(null)
  toast.success.mockReset()
})

describe('the tours', () => {
  const code = sources(path.join(ROOT, 'src')).join('\n')
  // The rail builds its testids as 'nav-' + item.key, the phone's bottom
  // bar (MobileTabBar) as 'tab-' + tab.key.
  const exists = (id) => code.includes(`data-testid="${id}"`)
    || (id.startsWith('nav-') && code.includes(`key: '${id.slice(4)}'`))
    || (id.startsWith('tab-') && code.includes(`key: '${id.slice(4)}'`))

  it.each(Object.keys(TOURS))('%s points only at elements the app has', (tour) => {
    const missing = TOURS[tour].steps.filter((s) => s.el && !exists(s.el)).map((s) => s.el)
    expect(missing).toEqual([])
    expect(exists(TOURS[tour].ready)).toBe(true)
  })

  it.each(Object.keys(TOURS))('%s has words for every step', (tour) => {
    for (const s of TOURS[tour].steps) {
      expect(en.tours[tour][`${s.key}_title`], `${tour}.${s.key}`).toBeTruthy()
      expect(en.tours[tour][`${s.key}_body`], `${tour}.${s.key}`).toBeTruthy()
    }
  })

  it('a phone gets a shorter tour that points at the menu', () => {
    const shown = { getBoundingClientRect: () => ({ width: 40, height: 40, left: 10, right: 50 }) }
    const find = () => shown
    const wide = visibleSteps('welcome', { wide: true, find }).map((s) => s.key)
    const narrow = visibleSteps('welcome', { wide: false, find }).map((s) => s.key)
    expect(wide).toEqual(['intro', 'search', 'feed', 'atlas', 'assistant', 'join'])
    // On a phone the header's bar is the way to ask, and Take part is a tab.
    expect(narrow).toEqual(['intro', 'ask', 'take_part', 'menu'])
  })

  it('drops a step whose element is missing, hidden or off screen', () => {
    const rect = { 'header-search': { width: 0, height: 0, left: 0, right: 0 },
      'tab-take-part': { width: 40, height: 40, left: -300, right: -260 } }
    const find = (sel) => {
      const id = sel.match(/"(.+)"/)[1]
      if (id === 'tab-more') return null
      const r = rect[id] || { width: 40, height: 40, left: 10, right: 50 }
      return { getBoundingClientRect: () => r }
    }
    expect(visibleSteps('welcome', { wide: false, find }).map((s) => s.key)).toEqual(['intro'])
  })

  it('the story tour shows whichever of the select and the kebab is on screen', () => {
    const find = (sel) => (sel.includes('header-kebab') ? null
      : { getBoundingClientRect: () => ({ width: 40, height: 40, left: 10, right: 50 }) })
    expect(visibleSteps('story', { wide: true, find }).map((s) => s.key))
      .toEqual(['title', 'data', 'write', 'visibility', 'review'])
  })

  it('escapes what it hands to driver.js', () => {
    expect(escapeHtml('<b>"A" & \'B\'</b>')).toBe('&lt;b&gt;&quot;A&quot; &amp; &#39;B&#39;&lt;/b&gt;')
  })

  it('starts where it should', () => {
    expect(TOURS.welcome.auto({ path: '/', authed: false })).toBe(true)
    expect(TOURS.welcome.auto({ path: '/map', authed: false })).toBe(false)
    expect(TOURS.account.auto({ path: '/map', authed: true })).toBe(true)
    expect(TOURS.account.auto({ path: '/login', authed: true })).toBe(false)
    expect(TOURS.account.auto({ path: '/stories/s1/edit', authed: true })).toBe(false)
    expect(TOURS.story.auto({ path: '/stories/s1/edit', authed: true })).toBe(true)
  })
})

describe('the catalogue', () => {
  it('has words for every badge and a task for every checklist item', () => {
    for (const c of CODES) {
      expect(en.achievements.codes[c].title).toBeTruthy()
      expect(en.achievements.codes[c].desc).toBeTruthy()
    }
    for (const { code } of GETTING_STARTED) expect(en.achievements.codes[code].task).toBeTruthy()
    expect(GETTING_STARTED).toHaveLength(8)
  })
})

describe('what is remembered', () => {
  it('a tour the browser has a record of is never offered', () => {
    localStorage.setItem(STORAGE_KEY, JSON.stringify({ tours: { welcome: 'done', account: 'done' } }))
    expect(tourSeen('welcome')).toBe(true)
    expect(tourSeen('account')).toBe(true)
    expect(tourSeen('story')).toBe(false)
  })

  it('signed out, a tour is kept in the browser and handed over at sign-in', async () => {
    wireOnboarding({ t, toast })
    markTour('welcome', 'skipped')
    expect(api.endTour).not.toHaveBeenCalled()
    expect(JSON.parse(localStorage.getItem(STORAGE_KEY)).tours).toEqual({ welcome: 'skipped' })
    await signIn()
    expect(api.endTour).toHaveBeenCalledWith('welcome', 'skipped')
  })

  it('signed in, the account is the record', async () => {
    wireOnboarding({ t, toast })
    await signIn({ achievements: [], tours: { account: 'done' } })
    expect(tourSeen('account')).toBe(true)
    markTour('story', 'done')
    expect(api.endTour).toHaveBeenCalledWith('story', 'done')
  })

  it('signing out forgets the account tours, not the welcome tour', async () => {
    wireOnboarding({ t, toast })
    await signIn()
    markTour('welcome', 'done')
    markTour('account', 'done')
    session.authed.value = false
    await flushPromises()
    expect(tourSeen('welcome')).toBe(true)
    expect(tourSeen('account')).toBe(false)
  })

  it('replaying forgets every tour, here and on the account', async () => {
    wireOnboarding({ t, toast })
    await signIn({ achievements: [], tours: { account: 'done' } })
    await forgetTours()
    expect(api.replayTours).toHaveBeenCalled()
    expect(tourSeen('account')).toBe(false)
  })
})

describe('badges', () => {
  it('a search signed out is kept, then reported and forgotten at sign-in', async () => {
    wireOnboarding({ t, toast })
    noteMilestone('searched')
    expect(api.reportAchievement).not.toHaveBeenCalled()
    api.reportAchievement.mockResolvedValueOnce({ new: true })
    await signIn()
    expect(api.reportAchievement).toHaveBeenCalledWith('searched')
    expect(JSON.parse(localStorage.getItem(STORAGE_KEY)).earned).toEqual([])
    expect(toast.success).toHaveBeenCalledTimes(1)
  })

  it('signed in, a new one is announced; an old one is not', async () => {
    wireOnboarding({ t, toast })
    await signIn()
    api.reportAchievement.mockResolvedValueOnce({ new: true })
    noteMilestone('explored_map')
    await flushPromises()
    expect(toast.success).toHaveBeenCalledTimes(1)
    expect(toast.success.mock.calls[0][0]).toContain('achievements.unlocked')
    noteMilestone('explored_map')
    expect(api.reportAchievement).toHaveBeenCalledTimes(1)
  })

  it('the client only reports what only it can see', async () => {
    wireOnboarding({ t, toast })
    await signIn()
    noteMilestone('published_story')
    expect(api.reportAchievement).not.toHaveBeenCalled()
  })

  it('a badge earned during a tour is announced when the tour ends', async () => {
    wireOnboarding({ t, toast })
    await signIn()
    tourRunning.value = true
    _deliverForTests({ entity_type: 'achievement', action: 'created', entity_id: 'first_story',
      topic_type: 'user', topic_id: 'me', actor_kind: 'user', client_id: null })
    await flushPromises()
    expect(toast.success).not.toHaveBeenCalled()
    tourRunning.value = false
    await flushPromises()
    expect(toast.success).toHaveBeenCalledTimes(1)
  })

  it('a badge the server awards arrives down the live stream', async () => {
    wireOnboarding({ t, toast })
    await signIn()
    _deliverForTests({ entity_type: 'achievement', action: 'created', entity_id: 'first_story',
      topic_type: 'user', topic_id: 'me', actor_kind: 'user', client_id: null, at: '2026-10-28T10:00:00Z' })
    expect(useOnboarding().state.earned.first_story).toBe('2026-10-28T10:00:00Z')
    expect(toast.success).toHaveBeenCalledTimes(1)
  })
})

describe('Getting started', () => {
  afterEach(() => { document.body.innerHTML = '' })

  it('shows how far along you are, and each step links to where it is done', async () => {
    wireOnboarding({ t, toast })
    await signIn({ achievements: [{ code: 'searched' }, { code: 'first_story' }], tours: {} })
    const w = mount(GettingStartedCard, { props: { place: 'feed' } })
    expect(w.find('[data-testid="getting-started-progress"]').text()).toBe('2 of 8 done')
    expect(w.find('[data-testid="getting-started-searched"]').attributes('data-done')).toBe('true')
    expect(w.find('[data-testid="getting-started-explored_map"]').attributes('data-done')).toBe('false')
    await w.find('[data-testid="getting-started-hide"]').trigger('click')
    expect(w.find('[data-testid="getting-started"]').exists()).toBe(false)
  })

  it('leaves the feed once everything is done, and stays on the profile', async () => {
    wireOnboarding({ t, toast })
    await signIn({ achievements: GETTING_STARTED.map(({ code }) => ({ code })), tours: {} })
    expect(mount(GettingStartedCard, { props: { place: 'feed' } })
      .find('[data-testid="getting-started"]').exists()).toBe(false)
    const profile = mount(GettingStartedCard, { props: { place: 'profile' } })
    expect(profile.find('[data-testid="getting-started"]').text()).toContain('All done')
  })

  it('is not shown signed out', () => {
    const w = mount(GettingStartedCard, { props: { place: 'feed' } })
    expect(w.find('[data-testid="getting-started"]').exists()).toBe(false)
  })
})
