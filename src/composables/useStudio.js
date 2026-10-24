/**
 * Data Studio store — server-backed (per-user, /capi/studio). Projects, queries
 * and plots persist to the user's account; only the DuckDB *runtime* stays in
 * the browser. A reactive cache mirrors the server so views read synchronously;
 * mutations call the API then patch the cache. No query results are stored.
 */
import { ref } from 'vue'
import * as api from '../api/studio.js'
import { currentUser } from '../api/session.js'
import { PAGE_SIZE, appendPage, cursorOf, mayHaveMore } from '../utils/paging.js'
import { onLiveChange, onLiveReset } from './useLive.js'

const projects = ref([])          // owned (list_mine), the pages loaded so far — home/drawer
const shared = ref({})            // id -> project, individually fetched (shared with me, or not yet paged in)
const loaded = ref(false)
const loading = ref(false)
const error = ref(null)
// The owned list is paged. The rail draws it on every page of the app, and
// fetching all of it was 3.26 MB on an account with 1,147 projects — each one
// carries every query and plot. A view that needs a project outside the pages
// loaded so far gets it from ensureProject(), which fetches it on its own.
const hasMore = ref(false)
const loadingMore = ref(false)
let _cursor = ''
let _loadPromise = null

async function ensureLoaded(force = false) {
  if (loaded.value && !force) return projects.value
  if (_loadPromise) return _loadPromise
  loading.value = true
  error.value = null
  _loadPromise = api.listProjects({ limit: PAGE_SIZE.projects })
    // Only a list is a list of projects. An error body or an HTML page
    // that slipped through as 200 would otherwise land here, and the
    // rail (which now draws this tree on every page) would crash on it.
    .then((list) => {
      const page = Array.isArray(list) ? list : []
      projects.value = page
      hasMore.value = mayHaveMore(page, PAGE_SIZE.projects)
      _cursor = cursorOf(page.at(-1))
      loaded.value = true
      return projects.value
    })
    .catch((e) => { error.value = e.message; return [] })
    .finally(() => { loading.value = false; _loadPromise = null })
  return _loadPromise
}

async function loadMore() {
  if (!hasMore.value || loadingMore.value) return projects.value
  loadingMore.value = true
  try {
    const page = await api.listProjects({ limit: PAGE_SIZE.projects, before: _cursor })
    const before = projects.value.length
    projects.value = appendPage(projects.value, page)
    // Nothing new means nothing more, whatever the page size says.
    hasMore.value = mayHaveMore(page, PAGE_SIZE.projects) && projects.value.length > before
    if (Array.isArray(page) && page.length) _cursor = cursorOf(page.at(-1))
  } catch (e) {
    error.value = e.message
  } finally {
    loadingMore.value = false
  }
  return projects.value
}

const _find = (id) => projects.value.find((p) => p.id === id) || shared.value[id] || null
async function ensureProject(id) {
  const local = _find(id)
  if (local) return local
  try {
    const p = await api.getProject(id)
    shared.value = { ...shared.value, [id]: p }
    return p
  } catch { return null }
}
const getProject = (id) => _find(id)
function getQuery(pid, qid) { const p = _find(pid); return p ? (p.queries.find((q) => q.id === qid) || null) : null }
function getPlot(pid, plid) { const p = _find(pid); return p ? (p.plots.find((pl) => pl.id === plid) || null) : null }

// ── projects ────────────────────────────────────────────────────
async function createProject(name, investigationId = null) {
  const p = await api.createProject(name, investigationId)
  projects.value.unshift(p)
  return p
}
async function renameProject(id, name) {
  const p = await api.renameProject(id, name)
  const cur = _find(id)
  if (cur) cur.name = p.name
  return p
}
async function deleteProject(id) {
  await api.deleteProject(id)
  projects.value = projects.value.filter((p) => p.id !== id)
  const rest = { ...shared.value }; delete rest[id]; shared.value = rest
}
async function attachProject(id, investigationId) {
  await api.attachProject(id, investigationId)
  const cur = _find(id); if (cur) cur.investigation_id = investigationId
}
async function detachProject(id) {
  await api.detachProject(id)
  const cur = _find(id); if (cur) cur.investigation_id = null
}

// ── queries ─────────────────────────────────────────────────────
async function createQuery(pid, body = {}) {
  const q = await api.createQuery(pid, body)
  const p = _find(pid)
  if (p) p.queries.push(q)
  return q
}
async function updateQuery(pid, qid, patch) {
  const q = await api.updateQuery(pid, qid, patch)
  const cur = getQuery(pid, qid)
  if (cur) Object.assign(cur, q)
  return q
}
const renameQuery = (pid, qid, name) => updateQuery(pid, qid, { name })
async function deleteQuery(pid, qid) {
  await api.deleteQuery(pid, qid)
  const p = _find(pid)
  if (p) p.queries = p.queries.filter((q) => q.id !== qid)
}
async function duplicateQuery(pid, qid) {
  const q = await api.duplicateQuery(pid, qid)
  const p = _find(pid)
  if (p) p.queries.push(q)
  return q
}

// ── plots ───────────────────────────────────────────────────────
async function createPlot(pid, body) {
  const pl = await api.createPlot(pid, body)
  const p = _find(pid)
  if (p) p.plots.push(pl)
  return pl
}
async function updatePlot(pid, plid, patch) {
  const pl = await api.updatePlot(pid, plid, patch)
  const cur = getPlot(pid, plid)
  if (cur) Object.assign(cur, pl)
  return pl
}
async function deletePlot(pid, plid) {
  await api.deletePlot(pid, plid)
  const p = _find(pid)
  if (p) p.plots = p.plots.filter((pl) => pl.id !== plid)
}

// ── live ────────────────────────────────────────────────────────
// Changes made elsewhere — by the assistant, a co-editor, this user in
// another tab — arrive on the live stream (useLive.js) naming the project,
// and the project is re-read and merged INTO the cached objects: the rail,
// the project view and an open editor all hold those very objects, so
// replacing them would leave each pointing at a stale copy. A burst (the
// assistant adding four queries) is one re-read.
const COALESCE_MS = 150
const _remote = new Set()     // fn(event, fresh) — after a remote change is merged
const _pending = new Map()    // project id -> { timer, events }
let _wired = false

function _mergeList(current, fresh) {
  const byId = new Map(current.map((x) => [x.id, x]))
  return fresh.map((f) => {
    const old = byId.get(f.id)
    if (!old) return f
    Object.assign(old, f)
    return old
  })
}

function _mergeProject(cur, fresh) {
  cur.name = fresh.name
  cur.investigation_id = fresh.investigation_id
  if ('updated_at' in fresh) cur.updated_at = fresh.updated_at
  if ('my_access' in fresh) cur.my_access = fresh.my_access
  cur.queries = _mergeList(cur.queries || [], fresh.queries || [])
  cur.plots = _mergeList(cur.plots || [], fresh.plots || [])
}

function _forget(pid) {
  projects.value = projects.value.filter((p) => p.id !== pid)
  if (shared.value[pid]) {
    const rest = { ...shared.value }; delete rest[pid]; shared.value = rest
  }
}

function _changed(pid, event) {
  if (event.entity_type === 'data_project') return _find(pid)
  if (event.entity_type === 'data_query') return getQuery(pid, event.entity_id)
  return getPlot(pid, event.entity_id)
}

function _tell(event, fresh) {
  for (const fn of [..._remote]) {
    try { fn(event, fresh) } catch (err) { console.warn('studio live listener failed', err) }
  }
}

async function _refresh(pid, events) {
  let fresh = null
  try {
    fresh = await api.getProject(pid)
  } catch (e) {
    // Gone, or no longer shared with us: it leaves the cache.
    if (e?.status === 404 || e?.status === 403) {
      _forget(pid)
      for (const ev of events) _tell(ev, null)
    }
    return
  }
  const cur = _find(pid)
  if (cur) {
    _mergeProject(cur, fresh)
  } else if (fresh.created_by && fresh.created_by === currentUser.value?.id) {
    // A project of mine made elsewhere — by the assistant, or in another tab.
    projects.value.unshift(fresh)
  }
  for (const ev of events) _tell(ev, ev.action === 'deleted' ? null : _changed(pid, ev))
}

function _onLive(event) {
  if (event.topic_type !== 'data_project') return
  const pid = event.topic_id
  if (event.entity_type === 'data_project' && event.action === 'deleted') {
    _forget(pid)
    _tell(event, null)
    return
  }
  const isNew = event.entity_type === 'data_project' && event.action === 'created'
  // A project this tab never loaded is somebody else's business — unless it
  // is a new one, which the rail (a list of the user's own) should show.
  if (!_find(pid) && !(isNew && loaded.value)) return
  const batch = _pending.get(pid) || { timer: null, events: [] }
  batch.events.push(event)
  clearTimeout(batch.timer)
  batch.timer = setTimeout(() => {
    _pending.delete(pid)
    _refresh(pid, batch.events)
  }, COALESCE_MS)
  _pending.set(pid, batch)
}

// Told to reload (the stream could not replay what was missed): re-read the
// first page and every individually-fetched project, merging in place.
async function _onReset() {
  if (loaded.value) {
    try {
      const page = await api.listProjects({ limit: PAGE_SIZE.projects })
      if (Array.isArray(page)) {
        for (const fresh of page) {
          const cur = _find(fresh.id)
          if (cur) _mergeProject(cur, fresh)
          else projects.value.unshift(fresh)
        }
      }
    } catch { /* the next change will try again */ }
  }
  for (const pid of Object.keys(shared.value)) _refresh(pid, [])
}

function _wire() {
  if (_wired || typeof window === 'undefined') return
  _wired = true
  onLiveChange(_onLive)
  onLiveReset(_onReset)
}

/**
 * Hear of a change made elsewhere, after it has been merged into the cache:
 * fn(event, fresh) — `fresh` is the cached object as it now is, or null when
 * the thing is gone. Returns an unsubscribe. An open editor uses it to
 * update itself, or to warn instead when the reader has unsaved edits.
 */
function onRemoteChange(fn) {
  _remote.add(fn)
  return () => _remote.delete(fn)
}

export function useStudio() {
  _wire()
  return {
    projects, loaded, loading, error, ensureLoaded, hasMore, loadingMore, loadMore,
    getProject, getQuery, getPlot, ensureProject,
    createProject, renameProject, deleteProject, attachProject, detachProject,
    createQuery, updateQuery, renameQuery, deleteQuery, duplicateQuery,
    createPlot, updatePlot, deletePlot,
    onRemoteChange,
    reset: () => {
      projects.value = []; shared.value = {}; loaded.value = false
      hasMore.value = false; _cursor = ''
    },
  }
}
