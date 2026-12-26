/**
 * Your answers, newest first: a signed-in user's, or those of this browser's
 * visitor key. One list shared by the rail (AnswersNav), the answers page and the
 * search panel, which refreshes it when a new answer is kept. Module-level state,
 * like useSidebar.
 *
 * Signing in claims what the browser asked for the account, so nothing is left
 * behind by making one.
 */
import { ref, watch } from 'vue'
import { isAuthed } from '../api/session.js'
import { claimVisitorAnswers, listMyAnswers } from '../api/answers.js'
import { forgetVisitorKey, hasVisitorKey } from '../utils/visitorKey.js'

const items = ref([])
const loaded = ref(false)
const loading = ref(false)
let pending = null

let claiming = null

function claimIfSignedIn() {
  if (!isAuthed.value || !hasVisitorKey()) return Promise.resolve()
  claiming ||= claimVisitorAnswers().then(forgetVisitorKey).finally(() => { claiming = null })
  return claiming
}

async function refresh() {
  if (!isAuthed.value && !hasVisitorKey()) {
    items.value = []
    loaded.value = false
    return
  }
  loading.value = true
  pending = (async () => {
    try {
      await claimIfSignedIn()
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
  if (now) void refresh()
})

export function useMyAnswers() {
  return { items, loaded, loading, refresh, ensureLoaded, upsert, forget }
}
