import { describe, it, expect, vi } from 'vitest'
import { memoized } from '../../src/api/_memo.js'

describe('memoized GETs', () => {
  it('joins a request already on its way', async () => {
    const load = vi.fn(async (url) => ({ url }))
    const get = memoized(load)
    const [a, b] = await Promise.all([get('/x'), get('/x')])
    expect(load).toHaveBeenCalledTimes(1)
    expect(a).toBe(b)
  })

  it('keeps answers apart by URL', async () => {
    const load = vi.fn(async (url) => url)
    const get = memoized(load)
    expect(await get('/x?lang=en')).toBe('/x?lang=en')
    expect(await get('/x?lang=pt')).toBe('/x?lang=pt')
    expect(load).toHaveBeenCalledTimes(2)
  })

  it('forgets a failure so the next caller retries', async () => {
    let fail = true
    const load = vi.fn(async () => {
      if (fail) throw new Error('HTTP 503')
      return 'ok'
    })
    const get = memoized(load)
    await expect(get('/x')).rejects.toThrow('HTTP 503')
    fail = false
    expect(await get('/x')).toBe('ok')
    expect(load).toHaveBeenCalledTimes(2)
  })

  it('asks again once the answer is older than its ttl', async () => {
    vi.useFakeTimers()
    try {
      const load = vi.fn(async () => 'v')
      const get = memoized(load, { ttlMs: 1000 })
      await get('/x')
      vi.advanceTimersByTime(500)
      await get('/x')
      expect(load).toHaveBeenCalledTimes(1)
      vi.advanceTimersByTime(600)
      await get('/x')
      expect(load).toHaveBeenCalledTimes(2)
    } finally {
      vi.useRealTimers()
    }
  })

  it('keeps only the most recently used answers', async () => {
    const load = vi.fn(async (url) => url)
    const get = memoized(load, { max: 2 })
    await get('/a')
    await get('/b')
    await get('/a')        // a is now the most recent
    await get('/c')        // evicts b
    await get('/a')
    await get('/b')
    expect(load.mock.calls.map(([u]) => u)).toEqual(['/a', '/b', '/c', '/b'])
  })
})
