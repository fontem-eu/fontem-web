/**
 * AnswersView — yours, the public ones, and what the check held (admins).
 */
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { mount, flushPromises } from '@vue/test-utils'
import { createRouter, createMemoryHistory } from 'vue-router'
import { makeTestI18n } from './helpers/i18n.js'

const { api, session } = vi.hoisted(() => ({
  api: { listMyAnswers: vi.fn(), listPublicAnswers: vi.fn(), listHeldAnswers: vi.fn(), listAnonymousAnswers: vi.fn() },
  session: { authed: null, user: null },
}))
vi.mock('../../src/api/answers.js', () => Object.fromEntries(
  Object.keys(api).map((k) => [k, (...a) => api[k](...a)])))
vi.mock('../../src/api/session.js', async () => {
  const { ref } = await import('vue')
  session.authed = ref(false)
  session.user = ref(null)
  return { isAuthed: session.authed, currentUser: session.user }
})

import AnswersView from '../../src/views/AnswersView.vue'
import { ensureVisitorKey, forgetVisitorKey } from '../../src/utils/visitorKey.js'

const row = (n, extra = {}) => ({
  id: `a${n}`, path: `/answers/a${n}`, question: `Question ${n}?`, summary: '', route: 'research',
  visibility: 'public', revision: 1, updated_at: `2026-11-0${n}T10:00:00Z`,
  published_at: `2026-11-0${n}T10:00:00Z`, ...extra,
})

async function mountAt(path = '/answers') {
  const router = createRouter({ history: createMemoryHistory(), routes: [
    { path: '/answers', component: AnswersView },
    { path: '/answers/:id', component: { template: '<div/>' } },
  ] })
  router.push(path)
  await router.isReady()
  const w = mount({ template: '<router-view />' }, { global: { plugins: [router, makeTestI18n()] } })
  await flushPromises()
  return { w, router }
}

const tabsOf = (w) => w.findAll('[role="tab"]').map((b) => b.attributes('data-testid'))

describe('AnswersView', () => {
  beforeEach(() => {
    for (const fn of Object.values(api)) fn.mockReset()
    api.listPublicAnswers.mockResolvedValue({ items: [row(1)] })
    api.listMyAnswers.mockResolvedValue({ items: [row(2, { visibility: 'private' })] })
    api.listHeldAnswers.mockResolvedValue({ items: [row(3, { visibility: 'pending' })] })
    api.listAnonymousAnswers.mockResolvedValue({ items: [row(4, { visibility: 'private', anonymous: true })] })
    forgetVisitorKey()
    session.authed.value = false
    session.user.value = null
  })

  it('a visitor sees the public answers only', async () => {
    const { w } = await mountAt()
    expect(tabsOf(w)).toEqual([])
    expect(w.findAll('[data-testid="answers-item"]').map((i) => i.text())).toEqual([expect.stringContaining('Question 1?')])
    expect(api.listMyAnswers).not.toHaveBeenCalled()
  })

  it('signed in, your own come first, each marked private or public', async () => {
    session.authed.value = true
    session.user.value = { id: 'u1', trust_level: 'contributor' }
    const { w } = await mountAt()
    expect(tabsOf(w)).toEqual(['answers-tab-mine', 'answers-tab-public'])
    expect(w.find('[data-testid="answers-item"]').text()).toContain('Private')
    expect(w.find('[data-testid="answers-item"] a').attributes('href')).toBe('/answers/a2')
  })

  it('administrators also see what the check held', async () => {
    session.authed.value = true
    session.user.value = { id: 'a', trust_level: 'admin' }
    const { w, router } = await mountAt()
    expect(tabsOf(w)).toContain('answers-tab-held')
    await router.replace({ query: { tab: 'held' } })
    await flushPromises()
    expect(api.listHeldAnswers).toHaveBeenCalled()
    expect(w.find('[data-testid="answers-item"]').text()).toContain('Question 3?')
  })

  it('administrators browse what visitors have asked, marked private or public', async () => {
    session.authed.value = true
    session.user.value = { id: 'a', trust_level: 'admin' }
    const { w, router } = await mountAt()
    expect(tabsOf(w)).toEqual(['answers-tab-mine', 'answers-tab-public', 'answers-tab-held', 'answers-tab-anonymous'])
    await router.replace({ query: { tab: 'anonymous' } })
    await flushPromises()
    expect(api.listAnonymousAnswers).toHaveBeenCalled()
    expect(w.find('[data-testid="answers-item"]').text()).toContain('Question 4?')
    expect(w.find('[data-testid="answers-item"]').text()).toContain('Private')
  })

  it('nobody else gets that tab', async () => {
    session.authed.value = true
    session.user.value = { id: 'u1', trust_level: 'contributor' }
    const { w } = await mountAt('/answers?tab=anonymous')
    expect(tabsOf(w)).not.toContain('answers-tab-anonymous')
    expect(api.listAnonymousAnswers).not.toHaveBeenCalled()
  })

  it('a visitor who has asked sees their own answers first', async () => {
    ensureVisitorKey()
    const { w } = await mountAt()
    expect(tabsOf(w)).toEqual(['answers-tab-mine', 'answers-tab-public'])
    expect(api.listMyAnswers).toHaveBeenCalled()
    expect(w.find('[data-testid="answers-item"]').text()).toContain('Question 2?')
  })

  it('pages on with the last item as the cursor', async () => {
    api.listPublicAnswers.mockResolvedValueOnce({ items: Array.from({ length: 30 }, (_, i) => row(1, { id: `p${i}` })) })
    const { w } = await mountAt()
    await w.find('[data-testid="answers-more"]').trigger('click')
    await flushPromises()
    expect(api.listPublicAnswers.mock.calls[1][0]).toEqual({ limit: 30, before: '2026-11-01T10:00:00Z' })
  })
})
