/**
 * One live stream per tab, shared by everything that wants to hear of
 * changes: Data Studio's cache, the unseen marks, the bell, an open story.
 *
 * App.vue calls startLive() once, in the browser. The stream is open while
 * the user is signed in and the tab is in use; a tab left in the background
 * for five minutes lets it go and, when looked at again, reconnects from
 * the last event it saw — so it is replayed what changed meanwhile, or told
 * to reload if that was too much.
 *
 * A change this tab made itself is not passed on: it has already applied
 * it. That is decided by the tab id the change carries, and only for
 * changes a person made — the assistant working in this very tab still
 * counts as news to the page, which did not make that change itself.
 */
import { reactive, watch } from 'vue'
import { connectLive } from '../api/live.js'
import { currentUser, isAuthed } from '../api/session.js'
import { clientId } from '../api/clientId.js'

const HIDDEN_CLOSE_MS = 5 * 60 * 1000

export const liveState = reactive({ connected: false })

const changeHandlers = new Set()
const resetHandlers = new Set()
let conn = null
let lastId = null
let started = false
let hiddenTimer = null

/** Made in this very tab, by a person: already applied here. */
export function isOwnEcho(event) {
  return event?.actor_kind === 'user' && !!event.client_id && event.client_id === clientId()
}

/** Made by the signed-in user with their own hands, in any tab. */
export function isByMe(event) {
  const me = currentUser.value?.id
  return event?.actor_kind === 'user' && !!me && event.actor_id === me
}

/** Hear of every change but this tab's own. Returns an unsubscribe. */
export function onLiveChange(fn) {
  changeHandlers.add(fn)
  return () => changeHandlers.delete(fn)
}

/** The stream could not say what was missed: reload what you show. */
export function onLiveReset(fn) {
  resetHandlers.add(fn)
  return () => resetHandlers.delete(fn)
}

function each(handlers, arg) {
  for (const fn of [...handlers]) {
    try { fn(arg) } catch (err) { console.warn('live handler failed', err) }
  }
}

function dispatch(event) {
  if (isOwnEcho(event)) return
  each(changeHandlers, event)
}

function open() {
  if (conn) return
  conn = connectLive({
    onChange: dispatch,
    onReset: () => each(resetHandlers),
    onOpen: () => { liveState.connected = true },
    onClose: () => { liveState.connected = false },
  }, { lastEventId: lastId })
}

function close() {
  if (!conn) return
  lastId = conn.lastEventId()
  conn.close()
  conn = null
  liveState.connected = false
}

function onVisibility() {
  if (document.hidden) {
    clearTimeout(hiddenTimer)
    hiddenTimer = setTimeout(close, HIDDEN_CLOSE_MS)
    return
  }
  clearTimeout(hiddenTimer)
  if (isAuthed.value) open()
}

export function startLive() {
  if (started || typeof window === 'undefined') return
  started = true
  watch(isAuthed, (authed) => {
    if (authed) {
      open()
    } else {
      close()
      lastId = null
    }
  }, { immediate: true })
  document.addEventListener('visibilitychange', onVisibility)
}

/** For tests: forget everything. */
export function _resetLiveForTests() {
  close()
  changeHandlers.clear()
  resetHandlers.clear()
  lastId = null
  started = false
  clearTimeout(hiddenTimer)
  if (typeof document !== 'undefined') document.removeEventListener('visibilitychange', onVisibility)
}

/** For tests: deliver an event as if it came down the stream. */
export function _deliverForTests(event) {
  dispatch(event)
}

/** For tests: as if the stream said reset. */
export function _resetForTests() {
  each(resetHandlers)
}
