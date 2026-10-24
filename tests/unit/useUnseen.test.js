import { describe, it, expect, vi, beforeEach } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'

const live = vi.hoisted(() => ({ fetchUnseen: vi.fn(), markSeen: vi.fn() }))
vi.mock('../../src/api/live.js', () => ({
  fetchUnseen: (...a) => live.fetchUnseen(...a),
  markSeen: (...a) => live.markSeen(...a),
  connectLive: () => ({ close() {}, lastEventId: () => null }),
}))
vi.mock('../../src/api/session.js', async () => {
  const { computed, ref } = await import('vue')
  const user = ref({ id: 'me' })
  return { isAuthed: computed(() => true), currentUser: computed(() => user.value) }
})

import { _deliverForTests, _resetLiveForTests } from '../../src/composables/useLive.js'
import {
  _resetUnseenForTests, loadUnseen, markEntitySeen, useTopicUnseen, useUnseen,
} from '../../src/composables/useUnseen.js'
import UnseenDot from '../../src/components/UnseenDot.vue'

const mark = (o) => ({ topic_type: 'data_project', topic_id: 'p1', actor_kind: 'user', actor_id: 'you', seq: 1, ...o })
const event = (o) => ({ action: 'updated', client_id: null, ...mark(o) })

describe('unseen marks', () => {
  beforeEach(() => {
    _resetLiveForTests()
    _resetUnseenForTests()
    live.fetchUnseen.mockReset().mockResolvedValue([])
    live.markSeen.mockReset().mockResolvedValue(null)
  })

  it('loads what changed since the user looked, and rolls a project up', async () => {
    live.fetchUnseen.mockResolvedValue([mark({ entity_type: 'data_query', entity_id: 'q1' })])
    const q = useUnseen('data_query', 'q1')
    const other = useUnseen('data_query', 'q2')
    const project = useTopicUnseen('data_project', 'p1')
    await flushPromises()
    expect(q.unseen.value).toBe(true)
    expect(q.by.value).toBe('someone')
    expect(other.unseen.value).toBe(false)
    expect(project.unseen.value).toBe(true)
  })

  it('follows the live stream: the assistant marks, the user’s own hands clear, a delete forgets', async () => {
    const q = useUnseen('data_query', 'q1')
    const project = useTopicUnseen('data_project', 'p1')
    await flushPromises()
    _deliverForTests(event({ entity_type: 'data_query', entity_id: 'q1', actor_kind: 'agent', actor_id: 'me' }))
    expect(q.unseen.value).toBe(true)
    expect(q.by.value).toBe('agent')

    _deliverForTests(event({ entity_type: 'data_query', entity_id: 'q1', actor_id: 'me' }))
    expect(q.unseen.value).toBe(false)

    _deliverForTests(event({ entity_type: 'data_plot', entity_id: 'pl1' }))
    expect(project.unseen.value).toBe(true)
    _deliverForTests(event({ entity_type: 'data_project', entity_id: 'p1', action: 'deleted' }))
    expect(project.unseen.value).toBe(false)
  })

  it('opening something clears it and tells the server only when there was a mark', async () => {
    live.fetchUnseen.mockResolvedValue([mark({ entity_type: 'story', entity_id: 's1', topic_type: 'story', topic_id: 's1' })])
    await loadUnseen()
    await markEntitySeen('story', 's1')
    expect(live.markSeen).toHaveBeenCalledWith([{ entity_type: 'story', entity_id: 's1' }])
    await markEntitySeen('story', 's1')
    await markEntitySeen('story', 's2')
    expect(live.markSeen).toHaveBeenCalledTimes(1)
  })

  it('the dot shows, says who, and disappears', async () => {
    live.fetchUnseen.mockResolvedValue([mark({ entity_type: 'data_query', entity_id: 'q1', actor_kind: 'agent' })])
    const w = mount(UnseenDot, { props: { entityType: 'data_query', entityId: 'q1' } })
    const none = mount(UnseenDot, { props: { entityType: 'data_query', entityId: 'q9' } })
    await flushPromises()
    const dot = w.find('[data-testid="unseen-dot"]')
    expect(dot.exists()).toBe(true)
    expect(dot.attributes('aria-label')).toMatch(/assistant/i)
    expect(none.find('[data-testid="unseen-dot"]').exists()).toBe(false)
    await markEntitySeen('data_query', 'q1')
    await flushPromises()
    expect(w.find('[data-testid="unseen-dot"]').exists()).toBe(false)
  })
})
