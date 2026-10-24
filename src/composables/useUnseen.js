/**
 * "Changed since you last looked" — the marks behind <UnseenDot>.
 *
 * The server keeps, per user, what they had seen when they last opened
 * each Data Studio project, query and plot, and each data story; anything
 * changed since by someone else (or by the assistant on their behalf) is
 * unseen. This module loads that list once, keeps it current from the live
 * stream, and clears an entry when its thing is opened.
 *
 * Any element that can be changed under a reader composes it:
 *
 *   const { unseen, by } = useUnseen('data_query', () => query.id)
 *   const { unseen } = useTopicUnseen('data_project', () => project.id)  // anything inside
 *   markEntitySeen('data_query', query.id)                               // on open
 */
import { computed, reactive, toValue, watch } from 'vue'
import { fetchUnseen, markSeen } from '../api/live.js'
import { isAuthed } from '../api/session.js'
import { isByMe, onLiveChange, onLiveReset } from './useLive.js'

const TRACKED = new Set(['data_project', 'data_query', 'data_plot', 'story'])

const marks = reactive(new Map())
let loaded = false
let loading = null
let wired = false

const key = (type, id) => `${type}:${id}`

export function loadUnseen({ force = false } = {}) {
  if (globalThis.window === undefined || !isAuthed.value) return Promise.resolve()
  if (loading && !force) return loading
  loading = fetchUnseen()
    .then((items) => {
      marks.clear()
      for (const item of items) marks.set(key(item.entity_type, item.entity_id), item)
      loaded = true
    })
    .catch(() => { /* no marks is a fine way to fail */ })
  return loading
}

function forgetTopic(topicType, topicId) {
  for (const [k, m] of marks) {
    if (m.topic_type === topicType && m.topic_id === topicId) marks.delete(k)
  }
}

function onChange(event) {
  if (!TRACKED.has(event.entity_type)) return
  const k = key(event.entity_type, event.entity_id)
  if (event.action === 'deleted') {
    marks.delete(k)
    if (event.entity_type === event.topic_type) forgetTopic(event.topic_type, event.topic_id)
    return
  }
  // What the user did themselves, in another tab, they have seen.
  if (isByMe(event)) {
    marks.delete(k)
    return
  }
  marks.set(k, event)
}

function wire() {
  if (wired || globalThis.window === undefined) return
  wired = true
  onLiveChange(onChange)
  onLiveReset(() => loadUnseen({ force: true }))
  watch(isAuthed, (authed) => {
    marks.clear()
    loaded = false
    loading = null
    if (authed) loadUnseen()
  })
}

function view(mark) {
  return {
    unseen: computed(() => !!mark.value),
    by: computed(() => (mark.value?.actor_kind === 'agent' ? 'agent' : 'someone')),
    mark,
  }
}

/** One entity's mark. `entityId` may be a ref or a getter. */
export function useUnseen(entityType, entityId) {
  wire()
  loadUnseen()
  return view(computed(() => marks.get(key(toValue(entityType), toValue(entityId))) || null))
}

/** Any mark inside a topic — a project and its queries and plots. */
export function useTopicUnseen(topicType, topicId) {
  wire()
  loadUnseen()
  return view(computed(() => {
    const type = toValue(topicType)
    const id = toValue(topicId)
    for (const m of marks.values()) {
      if (m.topic_type === type && m.topic_id === id) return m
    }
    return null
  }))
}

/**
 * The user has opened it. Cleared here at once; the server is told only
 * when there was a mark to clear (or the marks are not loaded yet), so
 * opening ten queries in a row is not ten writes.
 */
export function markEntitySeen(entityType, entityId) {
  // A story is public; its anonymous readers have no marks to clear.
  if (!entityId || globalThis.window === undefined || !isAuthed.value) return Promise.resolve()
  const k = key(entityType, entityId)
  const had = marks.delete(k)
  if (!had && loaded) return Promise.resolve()
  return markSeen([{ entity_type: entityType, entity_id: String(entityId) }]).catch(() => {})
}

/** For tests. */
export function _resetUnseenForTests() {
  marks.clear()
  loaded = false
  loading = null
  wired = false
}
