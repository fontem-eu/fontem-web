/**
 * Structured answers: questions answered by the assistant and kept at
 * /answers/<id> (community-api src/ask/answers.py). Written by the assistant
 * alone; people read them, publish them, and ask for new versions.
 */
import { request, streamRequest } from './community.js'
import { readEventStream } from './ask.js'

const enc = encodeURIComponent

function query(params) {
  const q = new URLSearchParams()
  for (const [k, v] of Object.entries(params)) if (v !== undefined && v !== null && v !== '') q.set(k, v)
  const s = q.toString()
  return s ? `?${s}` : ''
}

/** One answer; `revision` for an earlier version. 404 for one you can't see. */
export function getAnswer(id, revision = null) {
  return request('GET', `/answers/${enc(id)}${query({ revision })}`)
}

export function listMyAnswers({ limit = 50, before } = {}) {
  return request('GET', `/answers/mine${query({ limit, before })}`)
}

export function listPublicAnswers({ limit = 50, before } = {}) {
  return request('GET', `/answers/public${query({ limit, before })}`)
}

export function listHeldAnswers({ limit = 50 } = {}) {
  return request('GET', `/answers/held${query({ limit })}`)
}

/** What visitors have asked (administrators). */
export function listAnonymousAnswers({ limit = 50, before } = {}) {
  return request('GET', `/answers/anonymous${query({ limit, before })}`)
}

/** A visitor signed in: what this browser asked becomes the account's. */
export const claimVisitorAnswers = () => request('POST', '/answers/claim')

export const publishAnswer = (id) => request('POST', `/answers/${enc(id)}/publish`)
export const unpublishAnswer = (id) => request('POST', `/answers/${enc(id)}/unpublish`)
export const removeAnswer = (id, reason = '') => request('POST', `/answers/${enc(id)}/remove`, { reason })
export const restoreAnswer = (id) => request('POST', `/answers/${enc(id)}/restore`)
export const deleteAnswer = (id) => request('DELETE', `/answers/${enc(id)}`)

/** A new version written from `feedback`, streamed like an answer. */
export async function streamRevision(id, feedback, onEvent, { signal } = {}) {
  return readEventStream(
    await streamRequest(`/answers/${enc(id)}/revise`, { feedback }, { signal }), onEvent)
}
