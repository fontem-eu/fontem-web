import { withLang } from './_lang.js'
import { memoized } from './_memo.js'
import { fetchRetrying } from './_retry.js'
import { apiError } from './apiError.js'

async function _json(url) {
  const res = await fetchRetrying(url)
  if (!res.ok) throw await apiError(res)
  return res.json()
}

// The code list changes once a year at most: one answer per language a visit.
const _divisions = memoized(_json, { ttlMs: 60 * 60 * 1000, max: 4 })

/**
 * The 45 CPV divisions — what public contracts buy, by the first two digits
 * of their CPV code — named in the reader's language by the Publications
 * Office's own code list (never by labels typed here).
 * Endpoint: GET /api/cpv/divisions
 *
 * @returns {Promise<{code: string, label: string}[]>}
 */
export async function fetchCpvDivisions() {
  const body = await _divisions(withLang('/api/cpv/divisions'))
  return Array.isArray(body?.divisions) ? body.divisions : []
}
