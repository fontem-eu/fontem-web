/**
 * The Ask Dargle client: SSE parsing and refusals.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest'

const streamRequest = vi.fn()
vi.mock('../../src/api/community.js', () => ({
  request: vi.fn(),
  streamRequest: (...a) => streamRequest(...a),
}))

import { parseSseBlock, streamAsk } from '../../src/api/ask.js'

function streaming(chunks, status = 200) {
  const encoder = new TextEncoder()
  let i = 0
  return {
    ok: status < 400,
    status,
    body: { getReader: () => ({ read: async () => (i < chunks.length
      ? { value: encoder.encode(chunks[i++]), done: false }
      : { value: undefined, done: true }) }) },
    json: async () => ({ detail: { reason: 'ask_allowance', message: 'spent' } }),
  }
}

describe('parseSseBlock', () => {
  it('reads one event and its JSON', () => {
    expect(parseSseBlock('event: chunk\ndata: {"text":"hi"}')).toEqual({ event: 'chunk', data: { text: 'hi' } })
  })
  it('is null without an event, and tolerant of bad JSON', () => {
    expect(parseSseBlock('data: {}')).toBeNull()
    expect(parseSseBlock('event: x\ndata: not json')).toEqual({ event: 'x', data: {} })
  })
})

describe('streamAsk', () => {
  beforeEach(() => streamRequest.mockReset())

  it('hands every event over, across chunk boundaries', async () => {
    streamRequest.mockResolvedValue(streaming([
      'event: ask_route\ndata: {"route":"research","answers":true}\n\nevent: ch',
      'unk\ndata: {"text":"A"}\n\n',
      'event: ask_done\ndata: {"answered":true}\n\nevent: done\ndata: {}\n\n',
    ]))
    const seen = []
    await streamAsk({ query: 'q' }, (name, data) => seen.push([name, data]))
    expect(seen.map(([n]) => n)).toEqual(['ask_route', 'chunk', 'ask_done', 'done'])
    expect(seen[1][1]).toEqual({ text: 'A' })
  })

  it('a refusal throws with its status and detail', async () => {
    streamRequest.mockResolvedValue(streaming([], 429))
    await expect(streamAsk({ query: 'q' }, () => {})).rejects.toMatchObject({
      status: 429, detail: { reason: 'ask_allowance' }, message: 'spent' })
  })

  it('passes the abort signal through', async () => {
    streamRequest.mockResolvedValue(streaming([]))
    const controller = new AbortController()
    await streamAsk({ query: 'q' }, () => {}, { signal: controller.signal })
    expect(streamRequest.mock.calls[0][2]).toEqual({ signal: controller.signal })
  })
})
