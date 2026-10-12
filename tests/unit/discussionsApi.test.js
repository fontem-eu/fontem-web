/**
 * The discussions API client: waiting for a post's check, and where a
 * discussion's subject lives.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest'

vi.mock('../../src/api/community.js', () => ({ request: vi.fn() }))

import { request } from '../../src/api/community.js'
import {
  addPost, discussionCounts, entityPath, listDiscussions, startDiscussion, waitForCheck,
} from '../../src/api/discussions.js'

beforeEach(() => vi.clearAllMocks())

describe('waitForCheck', () => {
  it('polls a pending post until its check answers', async () => {
    request
      .mockResolvedValueOnce({ id: 'p1', status: 'pending' })
      .mockResolvedValueOnce({ id: 'p1', status: 'pending' })
      .mockResolvedValueOnce({ id: 'p1', status: 'published' })
    const sleep = vi.fn().mockResolvedValue()
    const post = await waitForCheck('p1', { intervalMs: 5, sleep })
    expect(post.status).toBe('published')
    expect(request).toHaveBeenCalledTimes(3)
    expect(request).toHaveBeenCalledWith('GET', '/discussions/posts/p1')
    expect(sleep).toHaveBeenCalledWith(5)
  })

  it('gives up after the timeout and returns the post still pending', async () => {
    request.mockResolvedValue({ id: 'p1', status: 'pending' })
    const post = await waitForCheck('p1', { intervalMs: 1, timeoutMs: 0, sleep: async () => {} })
    expect(post.status).toBe('pending')
    expect(request).toHaveBeenCalledTimes(1)
  })
})

describe('requests', () => {
  it('names the entity and encodes ids', async () => {
    request.mockResolvedValue({})
    await listDiscussions('contract', '013031-2020', { sort: 'recent' })
    expect(request).toHaveBeenLastCalledWith('GET',
      '/discussions?entity_type=contract&entity_id=013031-2020&sort=recent&limit=20&offset=0')
    await startDiscussion({ entityType: 'grant', entityId: 'Q1', title: 'T', body: 'B' })
    expect(request).toHaveBeenLastCalledWith('POST', '/discussions',
      { entity_type: 'grant', entity_id: 'Q1', title: 'T', body: 'B' })
    await addPost('d/1', 'Hi', 'p2')
    expect(request).toHaveBeenLastCalledWith('POST', '/discussions/d%2F1/posts', { body: 'Hi', reply_to: 'p2' })
    await discussionCounts('company', ['a', 'b'])
    expect(request).toHaveBeenLastCalledWith('GET', '/discussions/counts?entity_type=company&ids=a%2Cb')
  })
})

describe('entityPath', () => {
  it.each([
    ['story', 's1', '/stories/s1'],
    ['company', 'g1', '/company/g1/discussions'],
    ['authority', 'a1', '/authority/a1/discussions'],
    ['lobbyist', '1-2', '/lobbyist/1-2'],
    ['contract', '013031-2020', '/contract/013031-2020'],
    ['grant', 'Q7447902', '/grant/Q7447902'],
    ['planet', 'x', '/'],
  ])('%s → %s', (type, id, path) => {
    expect(entityPath(type, id)).toBe(path)
  })
})
