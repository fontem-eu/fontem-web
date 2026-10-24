/**
 * useLive: one stream per tab, opened and closed with the session, paused
 * for a tab left in the background, and never echoing a tab's own edits.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { nextTick } from 'vue'

const live = vi.hoisted(() => ({ conns: [], authed: null, user: null }))
vi.mock('../../src/api/live.js', () => ({
  connectLive: (handlers, opts) => {
    const conn = { handlers, opts, closed: false, close() { this.closed = true }, lastEventId: () => '42' }
    live.conns.push(conn)
    return conn
  },
}))
vi.mock('../../src/api/session.js', async () => {
  const { computed, ref } = await import('vue')
  live.authed = ref(false)
  live.user = ref({ id: 'me' })
  return { isAuthed: computed(() => live.authed.value), currentUser: computed(() => live.user.value) }
})

import { clientId } from '../../src/api/clientId.js'
import {
  _deliverForTests, _resetLiveForTests, isByMe, isOwnEcho, onLiveChange, onLiveReset, startLive,
} from '../../src/composables/useLive.js'

const event = (o) => ({ entity_type: 'data_query', entity_id: 'q1', action: 'updated', ...o })

describe('useLive', () => {
  beforeEach(() => {
    _resetLiveForTests()
    live.conns.length = 0
    live.authed.value = false
  })
  afterEach(() => { vi.useRealTimers() })

  it('tells a tab of everything but its own hands', () => {
    const heard = []
    onLiveChange((e) => heard.push(e.entity_id))
    _deliverForTests(event({ entity_id: 'mine', actor_kind: 'user', actor_id: 'me', client_id: clientId() }))
    _deliverForTests(event({ entity_id: 'assistant-here', actor_kind: 'agent', actor_id: 'me', client_id: clientId() }))
    _deliverForTests(event({ entity_id: 'my-other-tab', actor_kind: 'user', actor_id: 'me', client_id: 'other-tab' }))
    _deliverForTests(event({ entity_id: 'someone', actor_kind: 'user', actor_id: 'you', client_id: null }))
    expect(heard).toEqual(['assistant-here', 'my-other-tab', 'someone'])
  })

  it('knows which changes are the user’s own, in any tab', () => {
    expect(isByMe(event({ actor_kind: 'user', actor_id: 'me' }))).toBe(true)
    expect(isByMe(event({ actor_kind: 'agent', actor_id: 'me' }))).toBe(false)
    expect(isByMe(event({ actor_kind: 'user', actor_id: 'you' }))).toBe(false)
    expect(isOwnEcho(event({ actor_kind: 'user', client_id: null }))).toBe(false)
  })

  it('a handler that throws does not stop the others', () => {
    const heard = []
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    onLiveChange(() => { throw new Error('boom') })
    onLiveChange((e) => heard.push(e.entity_id))
    _deliverForTests(event({ actor_kind: 'user', actor_id: 'you' }))
    expect(heard).toEqual(['q1'])
    warn.mockRestore()
  })

  it('opens with the session, closes on logout, and starts afresh at the next login', async () => {
    startLive()
    expect(live.conns).toHaveLength(0)
    live.authed.value = true
    await nextTick()
    expect(live.conns).toHaveLength(1)
    expect(live.conns[0].opts.lastEventId).toBeNull()

    live.authed.value = false
    await nextTick()
    expect(live.conns[0].closed).toBe(true)

    live.authed.value = true
    await nextTick()
    expect(live.conns).toHaveLength(2)
    expect(live.conns[1].opts.lastEventId).toBeNull()
  })

  it('a tab left in the background lets go, and resumes from where it was', async () => {
    vi.useFakeTimers()
    live.authed.value = true
    startLive()
    await nextTick()
    const hidden = vi.spyOn(document, 'hidden', 'get')
    hidden.mockReturnValue(true)
    document.dispatchEvent(new Event('visibilitychange'))
    vi.advanceTimersByTime(4 * 60_000)
    expect(live.conns[0].closed).toBe(false)
    vi.advanceTimersByTime(60_000)
    expect(live.conns[0].closed).toBe(true)

    hidden.mockReturnValue(false)
    document.dispatchEvent(new Event('visibilitychange'))
    expect(live.conns).toHaveLength(2)
    expect(live.conns[1].opts.lastEventId).toBe('42')
    hidden.mockRestore()
  })

  it('passes a reset on to whoever reloads', () => {
    const reset = vi.fn()
    onLiveReset(reset)
    startLive()
    live.authed.value = true
    return nextTick().then(() => {
      live.conns[0].handlers.onReset()
      expect(reset).toHaveBeenCalledTimes(1)
    })
  })
})
