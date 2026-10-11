import { withLang } from './_lang.js'
import { fetchRetrying } from './_retry.js'

/**
 * What Wikidata says about one item, read from Dargle's mirror of it.
 *
 * Profiles get the item id as `wikidata_qid` on the company, authority and
 * lobbyist responses. Labels come back in the reader's language where
 * Wikidata has them.
 *
 * @param {string} qid e.g. 'Q81230'
 * @returns {Promise<object|null>} the item, or null when there is none to show
 */
export async function getWikidataItem(qid) {
  const res = await fetchRetrying(withLang(`/api/wikidata/${encodeURIComponent(qid)}`))
  if (!res.ok) return null
  return res.json()
}
