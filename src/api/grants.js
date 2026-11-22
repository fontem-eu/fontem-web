import { withLang } from './_lang.js'
import { fetchRetrying } from './_retry.js'
import { apiError } from './apiError.js'

/**
 * One EU cohesion grant (a Kohesio project), keyed by its disclosure_id —
 * the project's Kohesio id, e.g. 'Q7447902'. The title comes back in the
 * reader's language where a translation exists, with `title_original`
 * beside it.
 *
 * @param {string} id
 * @returns {Promise<object>} the grant and its named beneficiaries
 */
export async function getGrant(id) {
  const res = await fetchRetrying(withLang(`/api/cohesion-grants/${encodeURIComponent(id)}`))
  if (!res.ok) {
    throw await apiError(res)
  }
  return res.json()
}
