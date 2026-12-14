/**
 * The European Parliament's plenary, from the graph API: politicians, what
 * they said and how they voted, and the debates they took part in.
 * Titles come in the reader's language (withLang); speeches in the language
 * they were made in, with the Parliament's English beside them.
 */
import { withLang } from './_lang.js'
import { fetchRetrying } from './_retry.js'
import { apiError } from './apiError.js'

async function get(path, params = {}) {
  const query = new URLSearchParams(params).toString()
  const url = query ? `/api${path}?${query}` : `/api${path}`
  const res = await fetchRetrying(withLang(url))
  if (!res.ok) throw await apiError(res)
  return res.json()
}

const one = encodeURIComponent

/** @returns {Promise<{politician: object, counts: object}>} */
export const getPolitician = (id) => get(`/politicians/${one(id)}`)

/** @returns {Promise<{results: object[], has_more: boolean}>} */
export const getPoliticianSpeeches = (id, { limit = 10, offset = 0 } = {}) =>
  get(`/politicians/${one(id)}/speeches`, { limit, offset })

/** @returns {Promise<{results: object[], has_more: boolean}>} */
export const getPoliticianDebates = (id, { limit = 20, offset = 0 } = {}) =>
  get(`/politicians/${one(id)}/debates`, { limit, offset })

/** `final`: only the votes on whole texts, not on their amendments. */
export const getPoliticianVotes = (id, { final = true, limit = 20, offset = 0 } = {}) =>
  get(`/politicians/${one(id)}/votes`, { final, limit, offset })

/** @returns {Promise<{results: object[], total: number}>} newest first */
export const listDebates = ({ limit = 20, offset = 0 } = {}) => get('/debates', { limit, offset })

/** @returns {Promise<{debate, groups, procedures, laws, votes}>} */
export const getDebate = (id) => get(`/debates/${one(id)}`)

/** @returns {Promise<{results: object[], has_more: boolean}>} in order */
export const getDebateSpeeches = (id, { limit = 20, offset = 0 } = {}) =>
  get(`/debates/${one(id)}/speeches`, { limit, offset })
