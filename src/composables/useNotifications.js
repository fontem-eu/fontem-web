/**
 * The bell's state: the latest notifications and the unread count, kept
 * current from the live stream. One copy per tab.
 *
 * Notifications are about discussion posts and badges earned (see
 * fontem-community-api src/domain/notification.py). The stream says one
 * arrived, was withdrawn, or was read in another tab — a badge arrives as
 * its own event, with its notification — and the list is always re-read.
 */
import { reactive, watch } from 'vue'
import { listNotifications, markRead, unreadCount } from '../api/notifications.js'
import { isAuthed } from '../api/session.js'
import { onLiveChange, onLiveReset } from './useLive.js'

const PAGE = 20

const state = reactive({
  items: [],
  unread: 0,
  next: null,
  loaded: false,
  loading: false,
  error: null,
})
let wired = false

async function load() {
  state.loading = true
  state.error = null
  try {
    const page = await listNotifications({ limit: PAGE })
    state.items = page.items || []
    state.unread = page.unread || 0
    state.next = page.next || null
    state.loaded = true
  } catch (err) {
    state.error = err
  } finally {
    state.loading = false
  }
}

async function loadMore() {
  if (!state.next || state.loading) return
  state.loading = true
  try {
    const page = await listNotifications({ limit: PAGE, before: state.next })
    const known = new Set(state.items.map((n) => n.id))
    state.items.push(...(page.items || []).filter((n) => !known.has(n.id)))
    state.unread = page.unread ?? state.unread
    state.next = page.next || null
  } catch (err) {
    state.error = err
  } finally {
    state.loading = false
  }
}

async function refreshUnread() {
  try {
    state.unread = (await unreadCount())?.unread || 0
  } catch { /* the badge keeps what it had */ }
}

function refresh() {
  return state.loaded ? load() : refreshUnread()
}

function wire() {
  if (wired || globalThis.window === undefined) return
  wired = true
  onLiveChange((event) => {
    if (event.entity_type === 'notification' || event.entity_type === 'achievement') void refresh()
  })
  onLiveReset(refresh)
  watch(isAuthed, (authed) => {
    state.items = []
    state.next = null
    state.loaded = false
    state.unread = 0
    if (authed) void refreshUnread()
  }, { immediate: true })
}

async function settle(which, locally) {
  const before = state.unread
  locally()
  try {
    const res = await markRead(which)
    state.unread = res?.unread ?? state.unread
  } catch {
    state.unread = before
  }
}

/** One notification opened. */
function readOne(n) {
  if (!n || n.read) return Promise.resolve()
  return settle({ ids: [n.id] }, () => {
    n.read = true
    state.unread = Math.max(0, state.unread - 1)
  })
}

/** A discussion was opened: everything about it is read. */
function readDiscussion(discussionId) {
  if (!discussionId || !isAuthed.value) return Promise.resolve()
  const mine = state.items.filter((n) => n.discussion_id === discussionId && !n.read)
  if (state.loaded && !mine.length && state.unread === 0) return Promise.resolve()
  return settle({ discussion_id: discussionId }, () => {
    for (const n of mine) n.read = true
    state.unread = Math.max(0, state.unread - mine.length)
  })
}

function readAll() {
  return settle({ all: true }, () => {
    for (const n of state.items) n.read = true
    state.unread = 0
  })
}

export function useNotifications() {
  wire()
  return { state, load, loadMore, readOne, readDiscussion, readAll }
}

/** For tests. */
export function _resetNotificationsForTests() {
  Object.assign(state, { items: [], unread: 0, next: null, loaded: false, loading: false, error: null })
  wired = false
}
