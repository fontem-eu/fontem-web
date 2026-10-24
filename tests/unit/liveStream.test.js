import { describe, it, expect, vi, beforeEach } from 'vitest'

const session = vi.hoisted(() => ({
  token: 'tok-1',
  refresh: vi.fn(),
}))
vi.mock('../../src/api/session.js', () => ({
  getAccessToken: () => session.token,
  refresh: (...a) => session.refresh(...a),
  whenSessionReady: () => Promise.resolve(),
}))
vi.mock('../../src/api/community.js', () => ({ request: vi.fn() }))

import { connectLive, parseFrames } from '../../src/api/live.js'

const enc = new TextEncoder()

/** A fetch Response whose body yields `chunks`, then ends. */
function streamOf(chunks, status = 200) {
  const queue = chunks.map((c) => enc.encode(c))
  return {
    status,
    ok: status >= 200 && status < 300,
    body: {
      getReader: () => ({
        read: async () => (queue.length ? { value: queue.shift(), done: false } : { done: true }),
      }),
      cancel: vi.fn(),
    },
  }
}

const change = (seq, entityId) => `id: ${seq}\nevent: change\ndata: ${JSON.stringify({ seq, entity_id: entityId })}\n\n`

describe('parseFrames', () => {
  it('splits complete frames, skips pings and bare retry hints, keeps the unfinished rest', () => {
    const { frames, rest } = parseFrames('retry: 5000\n\n: ping\n\nid: 7\nevent: hello\ndata: {"seq":7}\n\nid: 8\nevent: cha')
    expect(frames).toEqual([{ event: 'hello', id: '7', data: '{"seq":7}', retry: null }])
    expect(rest).toBe('id: 8\nevent: cha')
  })

  it('joins multi-line data and tolerates CRLF', () => {
    const { frames } = parseFrames('event: change\r\ndata: a\r\ndata: b\r\n\r\n')
    expect(frames[0].data).toBe('a\nb')
  })
})

describe('connectLive', () => {
  beforeEach(() => {
    session.token = 'tok-1'
    session.refresh.mockReset()
  })

  it('streams changes, and after the token expires refreshes and resumes from the last id', async () => {
    const seen = []
    const calls = []
    let conn
    const fetchImpl = vi.fn(async (url, init) => {
      calls.push({ url, headers: init.headers })
      if (calls.length === 1) return streamOf([change(3, 'q1'), 'event: expired\ndata: {}\n\n'])
      // The second connection: one more change, then we are done.
      queueMicrotask(() => conn.close())
      return streamOf([change(4, 'q2')])
    })
    session.refresh.mockResolvedValue(true)
    conn = connectLive({ onChange: (e) => seen.push(e.entity_id) }, { fetchImpl, sleep: () => new Promise(() => {}) })
    await vi.waitFor(() => expect(seen).toEqual(['q1', 'q2']))

    expect(calls[0].url).toBe('/capi/live')
    expect(calls[0].headers.Authorization).toBe('Bearer tok-1')
    expect(calls[0].headers['Last-Event-ID']).toBeUndefined()
    expect(calls[0].headers['X-Client-Id']).toBeTruthy()
    expect(session.refresh).toHaveBeenCalledTimes(1)
    expect(calls[1].headers['Last-Event-ID']).toBe('3')
    expect(conn.lastEventId()).toBe('4')
  })

  it('refreshes once on a 401 and stops when that fails (signed out)', async () => {
    session.refresh.mockResolvedValue(false)
    const fetchImpl = vi.fn(async () => streamOf([], 401))
    const sleep = vi.fn(() => Promise.resolve())
    connectLive({}, { fetchImpl, sleep })
    await vi.waitFor(() => expect(session.refresh).toHaveBeenCalledTimes(1))
    await new Promise((r) => { setTimeout(r, 20) })
    expect(fetchImpl).toHaveBeenCalledTimes(1)
    expect(sleep).not.toHaveBeenCalled()
  })

  it('backs off after a dropped line, then reconnects', async () => {
    const waits = []
    let conn
    const fetchImpl = vi.fn(async () => {
      if (fetchImpl.mock.calls.length >= 3) queueMicrotask(() => conn.close())
      return streamOf([])
    })
    conn = connectLive({}, { fetchImpl, sleep: (ms) => { waits.push(ms); return Promise.resolve() } })
    await vi.waitFor(() => expect(fetchImpl).toHaveBeenCalledTimes(3))
    expect(waits.length).toBeGreaterThanOrEqual(2)
    expect(waits[1]).toBeGreaterThan(waits[0])
  })

  it('does not connect at all without a token', async () => {
    session.token = null
    const fetchImpl = vi.fn()
    connectLive({}, { fetchImpl, sleep: () => Promise.resolve() })
    await new Promise((r) => { setTimeout(r, 10) })
    expect(fetchImpl).not.toHaveBeenCalled()
  })

  it('a reset frame tells the page to reload', async () => {
    const onReset = vi.fn()
    let conn
    const fetchImpl = vi.fn(async () => {
      queueMicrotask(() => conn.close())
      return streamOf(['id: 9\nevent: reset\ndata: {"seq":9}\n\n'])
    })
    conn = connectLive({ onReset }, { fetchImpl, sleep: () => Promise.resolve() })
    await vi.waitFor(() => expect(onReset).toHaveBeenCalledTimes(1))
  })
})
