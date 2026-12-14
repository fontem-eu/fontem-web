import { describe, it, expect, vi } from 'vitest'
import { usePagedList } from '../../src/composables/usePagedList.js'

const rows = (from, n) => Array.from({ length: n }, (_, i) => from + i)

describe('usePagedList', () => {
  it('asks for each page from where the last ended', async () => {
    const load = vi.fn()
      .mockResolvedValueOnce({ results: rows(0, 3), has_more: true })
      .mockResolvedValueOnce({ results: rows(3, 1), has_more: false })
    const list = usePagedList(load)
    await list.reset()
    expect(list.hasMore.value).toBe(true)
    await list.more()
    expect(load.mock.calls).toEqual([[0], [3]])
    expect(list.items.value).toEqual([0, 1, 2, 3])
    expect(list.hasMore.value).toBe(false)
  })

  it('works out from a total whether there is more', async () => {
    const list = usePagedList(async (offset) => ({ results: rows(offset, 2), total: 4 }))
    await list.reset()
    expect(list.hasMore.value).toBe(true)
    await list.more()
    expect(list.hasMore.value).toBe(false)
  })

  it('stops at an empty page, whatever the total says', async () => {
    const list = usePagedList(async () => ({ results: [], total: 4 }))
    await list.reset()
    expect(list.hasMore.value).toBe(false)
  })

  it('drops an answer that belongs to the list before the reset', async () => {
    let answerFirst
    const load = vi.fn()
      .mockReturnValueOnce(new Promise((resolve) => { answerFirst = resolve }))
      .mockResolvedValueOnce({ results: ['new'], has_more: false })
    const list = usePagedList(load)
    const first = list.reset()
    await list.reset()
    answerFirst({ results: ['old'], has_more: true })
    await first
    expect(list.items.value).toEqual(['new'])
    expect(list.hasMore.value).toBe(false)
    expect(list.loading.value).toBe(false)
  })

  it('keeps what it has when the next page fails, and can try again', async () => {
    const load = vi.fn()
      .mockResolvedValueOnce({ results: ['a'], has_more: true })
      .mockRejectedValueOnce(new Error('down'))
      .mockResolvedValueOnce({ results: ['b'], has_more: false })
    const list = usePagedList(load)
    await list.reset()
    await list.more()
    expect(list.failed.value).toBe(true)
    expect(list.items.value).toEqual(['a'])
    await list.more()
    expect(list.failed.value).toBe(false)
    expect(list.items.value).toEqual(['a', 'b'])
  })
})
