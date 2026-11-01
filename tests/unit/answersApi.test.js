/**
 * The structured answers client: paths, and revisions streamed like answers.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest'

const { request, streamRequest } = vi.hoisted(() => ({ request: vi.fn(), streamRequest: vi.fn() }))
vi.mock('../../src/api/community.js', () => ({ request, streamRequest }))

import {
  deleteAnswer, getAnswer, listHeldAnswers, listMyAnswers, listPublicAnswers, publishAnswer,
  removeAnswer, restoreAnswer, streamRevision, unpublishAnswer,
} from '../../src/api/answers.js'

function streaming(chunks, status = 200) {
  const encoder = new TextEncoder()
  let i = 0
  return {
    ok: status < 400,
    status,
    body: { getReader: () => ({ read: async () => (i < chunks.length
      ? { value: encoder.encode(chunks[i++]), done: false }
      : { value: undefined, done: true }) }) },
    json: async () => ({ detail: { reason: 'check', message: 'Insults a person.' } }),
  }
}

describe('answers api', () => {
  beforeEach(() => { request.mockReset(); streamRequest.mockReset() })

  it('reads one answer, or one of its versions', () => {
    getAnswer('a1')
    getAnswer('a1', 2)
    expect(request.mock.calls).toEqual([['GET', '/answers/a1'], ['GET', '/answers/a1?revision=2']])
  })

  it('lists, with a cursor', () => {
    listMyAnswers({ limit: 30, before: '2026-11-01T10:00:00Z' })
    listPublicAnswers()
    listHeldAnswers()
    expect(request.mock.calls.map((c) => c[1])).toEqual([
      '/answers/mine?limit=30&before=2026-11-01T10%3A00%3A00Z',
      '/answers/public?limit=50',
      '/answers/held?limit=50',
    ])
  })

  it('acts on an answer', () => {
    publishAnswer('a1')
    unpublishAnswer('a1')
    removeAnswer('a1', 'Spam.')
    restoreAnswer('a1')
    deleteAnswer('a1')
    expect(request.mock.calls).toEqual([
      ['POST', '/answers/a1/publish'],
      ['POST', '/answers/a1/unpublish'],
      ['POST', '/answers/a1/remove', { reason: 'Spam.' }],
      ['POST', '/answers/a1/restore'],
      ['DELETE', '/answers/a1'],
    ])
  })

  it('streams a new version from feedback', async () => {
    streamRequest.mockResolvedValue(streaming(['event: chunk\ndata: {"text":"New"}\n\n',
      'event: ask_done\ndata: {"answered":true}\n\n']))
    const seen = []
    await streamRevision('a1', 'Add 2023.', (name, data) => seen.push([name, data]))
    expect(streamRequest.mock.calls[0].slice(0, 2)).toEqual(['/answers/a1/revise', { feedback: 'Add 2023.' }])
    expect(seen).toEqual([['chunk', { text: 'New' }], ['ask_done', { answered: true }]])
  })

  it('a refused revision throws with the reason', async () => {
    streamRequest.mockResolvedValue(streaming([], 422))
    await expect(streamRevision('a1', 'x', () => {})).rejects.toMatchObject({
      status: 422, detail: { message: 'Insults a person.' } })
  })
})
