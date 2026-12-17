/**
 * The European Parliament's speeches, fact-checked by Dargle (community-api
 * src/parliament_checks): each checked claim with the words to mark, its
 * verdict and colour (`tone`: true, false or undecided), the sentence that
 * sets it beside the data, and its answer page when that is public.
 */
import { request } from './community.js'

const enc = encodeURIComponent

/** @returns {Promise<{results: object[]}>} a debate's checked claims, speech by speech */
export const getDebateChecks = (debateId) =>
  request('GET', `/parliament/checks?debate_id=${enc(debateId)}`)

/** @returns {Promise<{counts: object, results: object[], has_more: boolean}>} newest first */
export const getPoliticianChecks = (id, { limit = 20, offset = 0 } = {}) =>
  request('GET', `/parliament/politicians/${enc(id)}/checks?limit=${limit}&offset=${offset}`)
