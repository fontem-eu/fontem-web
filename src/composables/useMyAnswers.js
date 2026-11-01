/**
 * The signed-in user's answers, newest first: one list shared by the rail
 * (AnswersNav), the answers page and the search panel, which refreshes it
 * when a new answer is kept. Module-level state, like useSidebar.
 */
import { ref, watch } from 'vue'
import { isAuthed } from '../api/session.js'
import { listMyAnswers } from '../api/answers.js'

const items = ref([])
const loaded = ref(false)
const loading = ref(false)
let pending = null

async function refresh() {
  if (!isAuthed.value) {
    items.value = []
    loaded.value = false
    return
  }
  loading.value = true
  pending = (async () => {
    try {
      const res = await listMyAnswers({ limit: 50 })
      items.value = Array.isArray(res?.items) ? res.items : []
      loaded.value = true
    } catch {
      // The rail is not the place to report a failed list; it stays as it was.
    } finally {
      loading.value = false
      pending = null
    }
  })()
  return pending
}

function ensureLoaded() {
  if (loaded.value) return Promise.resolve()
  return pending || refresh()
}

/** Put an answer at the top (new or changed) without waiting for a refetch. */
function upsert(summary) {
  if (!summary?.id) return
  items.value = [summary, ...items.value.filter((a) => a.id !== summary.id)]
}

function forget(id) {
  items.value = items.value.filter((a) => a.id !== id)
}

// Signing out empties it; signing in loads the new account's.
watch(isAuthed, (now, before) => {
  if (now === before) return
  items.value = []
  loaded.value = false
})

export function useMyAnswers() {
  return { items, loaded, loading, refresh, ensureLoaded, upsert, forget }
}
