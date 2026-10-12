import { withLang } from './_lang.js'
import { fetchRetrying } from './_retry.js'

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
    const text = await res.text().catch(() => '')
    const err = new Error(`HTTP ${res.status}: ${text}`)
    err.status = res.status
    throw err
  }
  return res.json()
}
