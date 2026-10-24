/**
 * A discussion page and the bell: posts are anchors the bell can link to,
 * the page scrolls to the one named once it is there, opening it reads its
 * notifications, and a new post in a followed thread reloads it.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import { makeTestI18n } from './helpers/i18n.js'

const route = vi.hoisted(() => ({ params: { id: 'd1' }, hash: '#post-p2' }))
vi.mock('vue-router', () => ({ useRoute: () => route }))
const api = vi.hoisted(() => ({ getDiscussion: vi.fn(), markRead: vi.fn(), unreadCount: vi.fn() }))
vi.mock('../../src/api/discussions.js', () => ({
  REPORT_REASONS: [], appealPost: vi.fn(), decidePost: vi.fn(), removePost: vi.fn(),
  reportPost: vi.fn(), toggleFollow: vi.fn(), entityPath: () => '/company/c1',
  getDiscussion: (...a) => api.getDiscussion(...a),
}))
vi.mock('../../src/api/notifications.js', () => ({
  listNotifications: vi.fn(async () => ({ items: [], unread: 0, next: null })),
  unreadCount: (...a) => api.unreadCount(...a),
  markRead: (...a) => api.markRead(...a),
}))
vi.mock('../../src/api/live.js', () => ({ connectLive: () => ({ close() {}, lastEventId: () => null }) }))
vi.mock('../../src/api/session.js', async () => {
  const { computed } = await import('vue')
  return { isAuthed: computed(() => true), currentUser: computed(() => ({ id: 'me' })) }
})

import { _deliverForTests, _resetLiveForTests } from '../../src/composables/useLive.js'
import { _resetNotificationsForTests } from '../../src/composables/useNotifications.js'
import DiscussionView from '../../src/views/DiscussionView.vue'

const post = (id, o = {}) => ({ id, body_md: `post ${id}`, status: 'published', is_opening: false,
  reply_to: null, author: { id: 'bea', name: 'Bea' }, created_at: new Date().toISOString(),
  photos: [], voices: 0, ...o })
const thread = (posts) => ({ id: 'd1', title: 'Same winner', entity_type: 'company', entity_id: 'c1',
  entity_label: 'ACME', status: 'published', following: true, can: {}, posts })

const stubs = { PostBody: { props: ['body'], template: '<p />' }, PostComposer: true, PostPhotos: true,
  VoiceButton: true, RouterLink: { props: ['to'], template: '<a><slot /></a>' } }

describe('DiscussionView and the bell', () => {
  let scrolled
  beforeEach(() => {
    _resetLiveForTests()
    _resetNotificationsForTests()
    api.getDiscussion.mockReset().mockResolvedValue(thread([post('p1', { is_opening: true }), post('p2')]))
    api.markRead.mockReset().mockResolvedValue({ unread: 0 })
    api.unreadCount.mockReset().mockResolvedValue({ unread: 1 })
    scrolled = []
    Element.prototype.scrollIntoView = function scrollIntoView() { scrolled.push(this.id) }
  })
  afterEach(() => { delete Element.prototype.scrollIntoView })

  const mountView = async () => {
    const w = mount(DiscussionView, { attachTo: document.body, global: { plugins: [makeTestI18n()], stubs } })
    await flushPromises()
    return w
  }

  it('gives every post an anchor and scrolls to the one the link names', async () => {
    const w = await mountView()
    expect(w.find('#post-p1').exists()).toBe(true)
    expect(w.find('#post-p2').exists()).toBe(true)
    expect(scrolled).toEqual(['post-p2'])
    w.unmount()
  })

  it('opening the discussion reads what the bell had about it', async () => {
    const w = await mountView()
    expect(api.markRead).toHaveBeenCalledWith({ discussion_id: 'd1' })
    w.unmount()
  })

  it('a new post in this thread reloads it; one elsewhere does not', async () => {
    const w = await mountView()
    api.getDiscussion.mockClear()
    _deliverForTests({ entity_type: 'notification', action: 'created', topic_type: 'discussion',
      topic_id: 'other', entity_id: 'p9', actor_kind: 'user', actor_id: 'caio', client_id: null })
    await flushPromises()
    expect(api.getDiscussion).not.toHaveBeenCalled()
    api.getDiscussion.mockResolvedValue(thread([post('p1', { is_opening: true }), post('p2'), post('p3')]))
    _deliverForTests({ entity_type: 'notification', action: 'created', topic_type: 'discussion',
      topic_id: 'd1', entity_id: 'p3', actor_kind: 'user', actor_id: 'caio', client_id: null })
    await flushPromises()
    expect(api.getDiscussion).toHaveBeenCalledWith('d1')
    expect(w.find('#post-p3').exists()).toBe(true)
    w.unmount()
  })
})
