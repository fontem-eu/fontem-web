import { fetchRetrying } from './_retry.js'
import { apiError } from './apiError.js'

const BASE = '/api/persons'

/**
 * A person a national company register names (Zucman Z2): their board
 * seats and shareholdings.
 *
 * @param {string} gmrId
 * @returns {Promise<{person: object, roles: object[]}>}
 */
export async function getPerson(gmrId) {
  const res = await fetchRetrying(`${BASE}/${encodeURIComponent(gmrId)}`)
  if (!res.ok) {
    throw await apiError(res)
  }
  return res.json()
}
