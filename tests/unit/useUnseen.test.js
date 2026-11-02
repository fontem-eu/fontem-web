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

  describe('while the list is being read', () => {
    let answer
    const reading = () => { live.fetchUnseen.mockReturnValue(new Promise((r) => { answer = r })) }

    it('a change heard meanwhile survives a list read before it happened', async () => {
      reading()
      const q = useUnseen('data_query', 'q1')
      _deliverForTests(event({ entity_type: 'data_query', entity_id: 'q1' }))
      expect(q.unseen.value).toBe(true)
      answer([])
      await flushPromises()
      expect(q.unseen.value).toBe(true)
    })

    it('something opened meanwhile stays cleared, though the list still has it', async () => {
      reading()
      const q = useUnseen('data_query', 'q1')
      markEntitySeen('data_query', 'q1')
      answer([mark({ entity_type: 'data_query', entity_id: 'q1' })])
      await flushPromises()
      expect(q.unseen.value).toBe(false)
      expect(live.markSeen).toHaveBeenCalledWith([{ entity_type: 'data_query', entity_id: 'q1' }])
    })

    it('a delete heard meanwhile is not undone by the list', async () => {
      reading()
      const q = useUnseen('data_query', 'q1')
      _deliverForTests(event({ entity_type: 'data_query', entity_id: 'q1', action: 'deleted' }))
      answer([mark({ entity_type: 'data_query', entity_id: 'q1' })])
      await flushPromises()
      expect(q.unseen.value).toBe(false)
    })

    it('an older read arriving last does not replace a newer one, nor lose what was heard', async () => {
      reading()
      const q = useUnseen('data_query', 'q1')
      const older = answer
      _deliverForTests(event({ entity_type: 'data_query', entity_id: 'q1' }))
      reading()
      const newer = loadUnseen({ force: true })
      const newest = answer
      newest([mark({ entity_type: 'data_query', entity_id: 'q2' })])
      await newer
      older([mark({ entity_type: 'data_query', entity_id: 'q3' })])
      await flushPromises()
      expect(q.unseen.value).toBe(true)
      expect(useUnseen('data_query', 'q2').unseen.value).toBe(true)
      expect(useUnseen('data_query', 'q3').unseen.value).toBe(false)
    })

    it('what happened before a read is not done again over a later list', async () => {
      const q = useUnseen('data_query', 'q1')
      await flushPromises()
      _deliverForTests(event({ entity_type: 'data_query', entity_id: 'q1' }))
      markEntitySeen('data_query', 'q1')
      expect(q.unseen.value).toBe(false)
      live.fetchUnseen.mockResolvedValue([mark({ entity_type: 'data_query', entity_id: 'q1', seq: 2 })])
      await loadUnseen({ force: true })
      expect(q.unseen.value).toBe(true)
    })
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
