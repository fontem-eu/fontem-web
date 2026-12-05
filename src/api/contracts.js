import { withLang } from './_lang.js'
import { fetchRetrying } from './_retry.js'
import { apiError } from './apiError.js'

/**
 * Contracts published per day over the last `days` days (UTC), newest
 * first, and the newest day's biggest contract: the home page's figures
 * strip. Days with no publication are left out (TED has none at weekends).
 * Endpoint: GET /api/contracts/daily
 *
 * @param {number} [days=7]  1 to 14
 * @returns {Promise<{days: {date: string, contracts: number, value_eur: number,
 *   countries: number}[], biggest: null | {ted_notice_id: string|null,
 *   contract_key: string|null, title: string, title_original: string|null,
 *   value_eur: number, country: string|null, authority: string|null}}>}
 */
export async function fetchDailyFigures(days = 7) {
  const res = await fetchRetrying(withLang(`/api/contracts/daily?days=${encodeURIComponent(days)}`))
  if (!res.ok) {
    throw await apiError(res)
  }
  return res.json()
}
