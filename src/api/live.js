/**
 * The live stream: /capi/live, Server-Sent Events of changes this user can
 * see (a query the assistant rewrote, a story a co-author published, a
 * reply in a discussion they follow). See fontem-community-api
 * src/api/routers/live.py for the server side.
 *
 * Read with fetch rather than EventSource, because EventSource cannot send
 * the Authorization header every API call uses (the access token lives in
 * memory, not in a cookie). So the reconnecting is ours: on a dropped line
 * we wait and reconnect with the last event id we saw, and are replayed
 * what we missed; on `expired` (the access token ran out, every 15 minutes)
 * we refresh it and reconnect at once.
 *
 * Events carry what changed, never the content. Whoever cares re-reads the
 * thing through the normal API, which checks access.
 */
import { capiBase } from './_origin.js'
import { request } from './community.js'
import { getAccessToken, refresh, whenSessionReady } from './session.js'
import { clientId } from './clientId.js'

/** Wait this long before reconnecting after the n-th failure in a row. */
const BACKOFF_MS = [1000, 2000, 5000, 10000, 30000]
/** A connection that lasted this long was healthy: start backing off afresh. */
const HEALTHY_MS = 30000

/** This tab's fixed place in [0, 1): spreads reconnects across tabs. */
function spread() {
  let h = 0
  for (const ch of clientId()) h = (h * 31 + ch.codePointAt(0)) % 997
  return h / 997
}

/**
 * Split buffered stream text into complete SSE frames.
 * Returns the frames ({event, id, data, retry}) and the unfinished rest.
 */
export function parseFrames(buffer) {
  const blocks = buffer.split(/\r?\n\r?\n/)
  const rest = blocks.pop()
  const frames = blocks.map(parseBlock)
    .filter((f) => f.data || f.id !== null || f.event !== 'message')
  return { frames, rest }
}

/** One SSE block (the lines between blank lines) as a frame. */
function parseBlock(block) {
  const frame = { event: 'message', id: null, data: '', retry: null }
  const data = []
  for (const line of block.split(/\r?\n/)) {
    if (!line || line.startsWith(':')) continue   // a comment: the server's ping
    const colon = line.indexOf(':')
    const field = colon === -1 ? line : line.slice(0, colon)
    const value = colon === -1 ? '' : line.slice(colon + 1).replace(/^ /, '')
    if (field === 'data') data.push(value)
    else if (field === 'retry') frame.retry = Number(value)
    else if (field === 'event' || field === 'id') frame[field] = value
  }
  frame.data = data.join('\n')
  return frame
}

function parseData(frame) {
  try { return frame.data ? JSON.parse(frame.data) : {} } catch { return {} }
}

/**
 * Open the stream and keep it open until close() is called or the user is
 * signed out.
 *
 * handlers: { onChange(event), onReset(), onOpen(), onClose() }
 * Returns { close(), lastEventId() }.
 */
export function connectLive(handlers = {}, { fetchImpl, sleep, lastEventId = null } = {}) {
  const doFetch = fetchImpl || ((...args) => globalThis.fetch(...args))
  const wait = sleep || ((ms) => new Promise((r) => { setTimeout(r, ms) }))
  let closed = false
  let controller = null
  let last = lastEventId
  let failures = 0

  async function readStream(res) {
    const reader = res.body.getReader()
    const decoder = new TextDecoder()
    let buffer = ''
    let expired = false
    for (;;) {
      const { value, done } = await reader.read()
      if (done) break
      buffer += decoder.decode(value, { stream: true })
      const { frames, rest } = parseFrames(buffer)
      buffer = rest
      for (const frame of frames) {
        if (frame.id !== null) last = frame.id
        if (frame.event === 'change') handlers.onChange?.(parseData(frame))
        else if (frame.event === 'reset') handlers.onReset?.()
        else if (frame.event === 'expired') expired = true
      }
    }
    return expired
  }

  async function connectOnce() {
    await whenSessionReady()
    const token = getAccessToken()
    if (!token) return 'signed-out'
    controller = new AbortController()
    const headers = {
      Authorization: `Bearer ${token}`,
      Accept: 'text/event-stream',
      'X-Client-Id': clientId(),
    }
    if (last !== null) headers['Last-Event-ID'] = String(last)
    const res = await doFetch(`${capiBase()}/live`, {
      headers, signal: controller.signal, credentials: 'include', cache: 'no-store',
    })
    if (res.status === 401) {
      try { res.body?.cancel?.() } catch { /* nothing to release */ }
      return (await refresh()) ? 'again' : 'signed-out'
    }
    if (!res.ok || !res.body) {
      try { res.body?.cancel?.() } catch { /* nothing to release */ }
      return 'failed'
    }
    handlers.onOpen?.()
    const opened = Date.now()
    try {
      const expired = await readStream(res)
      if (Date.now() - opened >= HEALTHY_MS) failures = 0
      if (expired) return (await refresh()) ? 'again' : 'signed-out'
      return 'dropped'
    } finally {
      handlers.onClose?.()
    }
  }

  // One connection at a time, until closed or signed out: each round starts
  // the next once its line has ended (at once after a refreshed token, after
  // a backoff otherwise). Started, not awaited, so the rounds do not pile up
  // into one ever-longer promise chain on a tab left open for days.
  async function round() {
    if (closed) return
    let outcome
    try {
      outcome = await connectOnce()
    } catch {
      outcome = closed ? 'closed' : 'failed'
    }
    if (closed || outcome === 'signed-out') return
    if (outcome !== 'again') {
      const base = BACKOFF_MS[Math.min(failures, BACKOFF_MS.length - 1)]
      failures += 1
      // Jitter, so a deploy that drops every stream at once is not
      // answered by every tab at once: each tab waits its own fraction
      // longer, taken from its id (no randomness needed, only spread).
      await wait(base + Math.floor(spread() * base * 0.3))
    }
    void round()
  }
  void round()

  return {
    close() {
      closed = true
      try { controller?.abort() } catch { /* already gone */ }
    },
    lastEventId: () => last,
  }
}

/** Changes made since the caller last looked: [{entity_type, entity_id, topic_type, topic_id, actor_kind, actor_id, seq, at}]. */
export async function fetchUnseen(types = ['data_project', 'story']) {
  const res = await request('GET', `/live/unseen?types=${types.join(',')}`)
  return res?.items || []
}

/** Record that the caller has now seen these: [{entity_type, entity_id}]. */
export function markSeen(items) {
  if (!items.length) return Promise.resolve(null)
  return request('POST', '/live/seen', { items })
}
