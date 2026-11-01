/**
 * Ask Dargle: the search bar's questions, answered (community-api src/ask).
 *
 * `streamAsk` posts the query and calls `onEvent(name, data)` for every
 * server-sent event until the stream ends: ask_route, then for an answered
 * route either ask_refused (the question check said no) or ask_answer (the
 * kept answer's id and address), ask_started, the assistant's own events
 * (status, chunk, thinking, tool_result, usage, error), ask_verdicts,
 * ask_grounding and finally ask_done. A refused request (the allowance
 * spent) throws an error carrying `status` and the server's `detail`.
 */
import { request, streamRequest } from './community.js'

export function routeQuery(query, quote = '') {
  return request('POST', '/ask/route', { query, quote })
}

export function askAllowance() {
  return request('GET', '/ask/allowance')
}

/** One `event:` / `data:` block, or null when it carries no event. */
export function parseSseBlock(block) {
  let event = null
  const data = []
  for (const line of String(block).split('\n')) {
    if (line.startsWith('event:')) event = line.slice(6).trim()
    else if (line.startsWith('data:')) data.push(line.slice(5).trim())
  }
  if (!event) return null
  let parsed = {}
  try { parsed = data.length ? JSON.parse(data.join('\n')) : {} } catch { parsed = {} }
  return { event, data: parsed && typeof parsed === 'object' ? parsed : {} }
}

/**
 * Read a server-sent event response to its end, calling `onEvent(name,
 * data)` for each event. A non-2xx response throws an error carrying
 * `status` and the server's `detail` instead.
 */
export async function readEventStream(res, onEvent) {
  if (!res.ok) {
    let detail = null
    try { detail = (await res.json()).detail } catch { detail = null }
    const err = new Error(typeof detail === 'string' ? detail : detail?.message || `HTTP ${res.status}`)
    err.status = res.status
    err.detail = detail
    throw err
  }
  const reader = res.body.getReader()
  const decoder = new TextDecoder()
  let buffer = ''
  for (;;) {
    const { value, done } = await reader.read()
    if (done) break
    buffer += decoder.decode(value, { stream: true })
    let end = buffer.indexOf('\n\n')
    while (end >= 0) {
      const parsed = parseSseBlock(buffer.slice(0, end))
      buffer = buffer.slice(end + 2)
      if (parsed) onEvent(parsed.event, parsed.data)
      end = buffer.indexOf('\n\n')
    }
  }
}

export async function streamAsk(body, onEvent, { signal } = {}) {
  return readEventStream(await streamRequest('/ask/stream', body, { signal }), onEvent)
}
