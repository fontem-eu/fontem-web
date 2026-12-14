/**
 * A list that loads a page at a time behind a "Show more" button.
 *
 * `load(offset)` answers { results, has_more } or { results, total }. An
 * answer that arrives after a reset (another tab, another language) belongs
 * to the list that was, and is dropped.
 */
import { ref } from 'vue'

export function usePagedList(load) {
  const items = ref([])
  const hasMore = ref(false)
  const total = ref(null)
  const loading = ref(false)
  const failed = ref(false)
  let generation = 0

  async function page(reset) {
    if (!reset && loading.value) return
    const mine = reset ? ++generation : generation
    if (reset) items.value = []
    loading.value = true
    failed.value = false
    try {
      const body = await load(items.value.length)
      if (mine !== generation) return
      const rows = body?.results || []
      items.value = [...items.value, ...rows]
      total.value = body?.total ?? null
      hasMore.value = body?.has_more ?? (rows.length > 0 && items.value.length < (body?.total ?? 0))
    } catch {
      if (mine === generation) failed.value = true
    } finally {
      if (mine === generation) loading.value = false
    }
  }

  return {
    items, hasMore, total, loading, failed, reset: () => page(true), more: () => page(false),
  }
}
