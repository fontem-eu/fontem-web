import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'

const api = vi.hoisted(() => ({
  listNotifications: vi.fn(), unreadCount: vi.fn(), markRead: vi.fn(),
}))
vi.mock('../../src/api/notifications.js', () => ({
  listNotifications: (...a) => api.listNotifications(...a),
  unreadCount: (...a) => api.unreadCount(...a),
  markRead: (...a) => api.markRead(...a),
}))
vi.mock('../../src/api/live.js', () => ({ connectLive: () => ({ close() {}, lastEventId: () => null }) }))
vi.mock('../../src/api/session.js', async () => {
  const { computed } = await import('vue')
  return { isAuthed: computed(() => true), currentUser: computed(() => ({ id: 'me' })) }
})
const push = vi.fn()
vi.mock('vue-router', () => ({ useRouter: () => ({ push }) }))

import { _deliverForTests, _resetLiveForTests } from '../../src/composables/useLive.js'
import { _resetNotificationsForTests, useNotifications } from '../../src/composables/useNotifications.js'
import NotificationBell from '../../src/components/NotificationBell.vue'

const item = (o) => ({
  id: 'n1', kind: 'discussion_post', reason: 'your_discussion', discussion_id: 'd1', post_id: 'p1',
  actor: { id: 'bea', name: 'Bea' }, title: 'Why the same winner?', excerpt: 'Every bid…',
  entity_type: 'company', entity_id: 'c1', entity_label: 'ACME', is_opening: false,
  created_at: new Date().toISOString(), read: false, ...o,
})

const mounted = []
const mountBell = () => {
  const w = mount(NotificationBell, { attachTo: document.body })
  mounted.push(w)
  return w
}

describe('the bell', () => {
  beforeEach(() => {
    _resetLiveForTests()
    _resetNotificationsForTests()
    push.mockReset()
    api.unreadCount.mockReset().mockResolvedValue({ unread: 2 })
    api.markRead.mockReset().mockResolvedValue({ unread: 1 })
    api.listNotifications.mockReset().mockResolvedValue({
      items: [item(), item({ id: 'n2', reason: 'story_discussion', is_opening: true, post_id: 'p2',
        discussion_id: 'd2', entity_type: 'story', entity_label: 'A story' })],
      unread: 2, next: null,
    })
  })
  // Unmount rather than wipe the body: the suite shares one document.
  afterEach(() => { while (mounted.length) mounted.pop().unmount() })

  it('shows the unread count without loading the list', async () => {
    const w = mountBell()
    await flushPromises()
    expect(w.find('[data-testid="notifications-unread"]').text()).toBe('2')
    expect(w.find('[data-testid="notifications-bell"]').attributes('aria-label')).toContain('2')
    expect(api.listNotifications).not.toHaveBeenCalled()
  })

  it('opens to say who did what, and an item takes the reader to the post', async () => {
    const w = mountBell()
    await flushPromises()
    await w.find('[data-testid="notifications-bell"]').trigger('click')
    await flushPromises()
    const menu = document.body.querySelector('[data-testid="notifications-menu"]')
    expect(menu.textContent).toContain('Bea commented in your discussion “Why the same winner?”')
    expect(menu.textContent).toContain('started a discussion on your story “A story”')

    document.body.querySelector('[data-testid="notification-n1"]').click()
    await flushPromises()
    expect(api.markRead).toHaveBeenCalledWith({ ids: ['n1'] })
    expect(push).toHaveBeenCalledWith('/discussions/d1#post-p1')
  })

  it('a new discussion links to the discussion itself', async () => {
    const w = mountBell()
    await flushPromises()
    await w.find('[data-testid="notifications-bell"]').trigger('click')
    await flushPromises()
    document.body.querySelector('[data-testid="notification-n2"]').click()
    expect(push).toHaveBeenCalledWith('/discussions/d2')
  })

  it('a badge says which, and leads to the badges on your profile', async () => {
    api.listNotifications.mockResolvedValue({
      items: [{ id: 'n7', kind: 'achievement', reason: 'achievement', code: 'first_story',
        created_at: new Date().toISOString(), read: false }],
      unread: 1, next: null,
    })
    const w = mountBell()
    await flushPromises()
    await w.find('[data-testid="notifications-bell"]').trigger('click')
    await flushPromises()
    const menu = document.body.querySelector('[data-testid="notifications-menu"]')
    expect(menu.textContent).toContain('You earned a badge: Storyteller')
    document.body.querySelector('[data-testid="notification-n7"]').click()
    expect(push).toHaveBeenCalledWith('/users/me#badges')
  })

  it('rings when a badge arrives', async () => {
    const w = mountBell()
    await flushPromises()
    api.unreadCount.mockResolvedValue({ unread: 3 })
    _deliverForTests({ entity_type: 'achievement', action: 'created', topic_type: 'user',
      topic_id: 'me', entity_id: 'first_story', actor_kind: 'user', actor_id: 'me', client_id: null })
    await flushPromises()
    expect(w.find('[data-testid="notifications-unread"]').text()).toBe('3')
  })

  it('marks everything read', async () => {
    api.markRead.mockResolvedValue({ unread: 0 })
    const w = mountBell()
    await flushPromises()
    await w.find('[data-testid="notifications-bell"]').trigger('click')
    await flushPromises()
    document.body.querySelector('[data-testid="notifications-read-all"]').click()
    await flushPromises()
    expect(api.markRead).toHaveBeenCalledWith({ all: true })
    expect(w.find('[data-testid="notifications-unread"]').exists()).toBe(false)
  })

  it('rings when the live stream says a notification arrived', async () => {
    const w = mountBell()
    await flushPromises()
    api.unreadCount.mockResolvedValue({ unread: 3 })
    _deliverForTests({ entity_type: 'notification', action: 'created', topic_type: 'discussion',
      topic_id: 'd1', entity_id: 'p9', actor_kind: 'user', actor_id: 'bea', client_id: null })
    await flushPromises()
    expect(w.find('[data-testid="notifications-unread"]').text()).toBe('3')
  })

  it('reading a discussion reads its notifications', async () => {
    const n = useNotifications()
    await n.load()
    await n.readDiscussion('d1')
    expect(api.markRead).toHaveBeenCalledWith({ discussion_id: 'd1' })
    expect(n.state.items.find((x) => x.id === 'n1').read).toBe(true)
  })

  it('pages on, without repeating what it already shows', async () => {
    api.listNotifications
      .mockResolvedValueOnce({ items: [item()], unread: 2, next: 'cursor-1' })
      .mockResolvedValueOnce({ items: [item(), item({ id: 'n3', title: 'Older' })], unread: 2, next: null })
    const w = mountBell()
    await flushPromises()
    await w.find('[data-testid="notifications-bell"]').trigger('click')
    await flushPromises()
    const more = [...document.body.querySelectorAll('.bell-more')]
    expect(more).toHaveLength(1)
    more[0].click()
    await flushPromises()
    expect(api.listNotifications).toHaveBeenLastCalledWith({ limit: 20, before: 'cursor-1' })
    const ids = [...document.body.querySelectorAll('[data-testid^="notification-n"]')].map((e) => e.dataset.testid)
    expect(ids).toEqual(['notification-n1', 'notification-n3'])
    expect(document.body.querySelector('.bell-more')).toBeNull()
  })

  it('says so when the list cannot be loaded', async () => {
    api.listNotifications.mockRejectedValueOnce(new Error('HTTP 503'))
    const w = mountBell()
    await flushPromises()
    await w.find('[data-testid="notifications-bell"]').trigger('click')
    await flushPromises()
    expect(document.body.querySelector('[data-testid="notifications-menu"]').textContent)
      .toMatch(/could not be loaded/i)
  })

  it('a read that fails puts the count back', async () => {
    api.markRead.mockRejectedValueOnce(new Error('HTTP 503'))
    const n = useNotifications()
    await n.load()
    await n.readAll()
    expect(n.state.unread).toBe(2)
  })

  it('an empty bell says what will appear there', async () => {
    api.unreadCount.mockResolvedValue({ unread: 0 })
    api.listNotifications.mockResolvedValue({ items: [], unread: 0, next: null })
    const w = mountBell()
    await flushPromises()
    expect(w.find('[data-testid="notifications-unread"]').exists()).toBe(false)
    await w.find('[data-testid="notifications-bell"]').trigger('click')
    await flushPromises()
    expect(document.body.querySelector('[data-testid="notifications-empty"]')).not.toBeNull()
  })
})

