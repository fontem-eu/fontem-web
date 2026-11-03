/**
 * useMyAnswers — yours, signed in or by this browser's key; signing in claims them.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { flushPromises } from '@vue/test-utils'
import { nextTick } from 'vue'

const { api, session } = vi.hoisted(() => ({
  api: { listMyAnswers: vi.fn(), claimVisitorAnswers: vi.fn() },
  session: { authed: null },
}))
vi.mock('../../src/api/answers.js', () => ({
  listMyAnswers: (...a) => api.listMyAnswers(...a),
  claimVisitorAnswers: (...a) => api.claimVisitorAnswers(...a),
}))
vi.mock('../../src/api/session.js', async () => {
  const { ref } = await import('vue')
  session.authed = ref(false)
  return { isAuthed: session.authed }
})

import { useMyAnswers } from '../../src/composables/useMyAnswers.js'
import { ensureVisitorKey, forgetVisitorKey, hasVisitorKey } from '../../src/utils/visitorKey.js'

const mine = useMyAnswers()

describe('useMyAnswers', () => {
  beforeEach(async () => {
    session.authed.value = false
    await nextTick()
    forgetVisitorKey()
    await mine.refresh()
    api.listMyAnswers.mockReset().mockResolvedValue({ items: [{ id: 'a1' }] })
    api.claimVisitorAnswers.mockReset().mockResolvedValue({ claimed: 1 })
  })

  it('a visitor who never asked has nothing to load', async () => {
    await mine.refresh()
    expect(api.listMyAnswers).not.toHaveBeenCalled()
    expect(mine.items.value).toEqual([])
  })

  it('a visitor who asked gets their answers, claiming nothing', async () => {
    ensureVisitorKey()
    await mine.refresh()
    expect(mine.items.value).toEqual([{ id: 'a1' }])
    expect(api.claimVisitorAnswers).not.toHaveBeenCalled()
    expect(hasVisitorKey()).toBe(true)
  })

  it('signing in claims what this browser asked, then forgets the key', async () => {
    ensureVisitorKey()
    session.authed.value = true
    await nextTick()
    await mine.refresh()
    await flushPromises()
    expect(api.claimVisitorAnswers).toHaveBeenCalledOnce()
    expect(hasVisitorKey()).toBe(false)
    expect(api.listMyAnswers.mock.invocationCallOrder[0])
      .toBeGreaterThan(api.claimVisitorAnswers.mock.invocationCallOrder[0])
  })

  it('a claim that fails keeps the key, to try again', async () => {
    ensureVisitorKey()
    api.claimVisitorAnswers.mockRejectedValueOnce(new Error('down'))
    session.authed.value = true
    await nextTick()
    await flushPromises()
    expect(hasVisitorKey()).toBe(true)
  })

  it('signed in with no key, nothing to claim', async () => {
    session.authed.value = true
    await mine.refresh()
    expect(api.claimVisitorAnswers).not.toHaveBeenCalled()
    expect(mine.items.value).toEqual([{ id: 'a1' }])
  })
})
