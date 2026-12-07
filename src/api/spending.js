/**
 * Public spending at a glance (fontem-api /spending).
 *
 * The overview covers the last twelve months of contracts: Europe's
 * totals, every buyer country's, Europe's top sectors and regions, and
 * with `country` that country's own. It moves as the day's notices land;
 * the API holds it for hours, so answers are shared across the page's
 * parts for ten minutes.
 */
import { fetchRetrying } from './_retry.js'
import { memoized } from './_memo.js'
import { apiError } from './apiError.js'

const getJson = memoized(async (url) => {
  const res = await fetchRetrying(url)
  if (!res.ok) {
    throw await apiError(res)
  }
  return res.json()
}, { ttlMs: 10 * 60 * 1000, max: 32 })

/**
 * @param {{country?: string, lang?: string}} params country alpha-3; lang
 *   names the sectors and regions.
 */
export function getSpendingOverview({ country, lang } = {}) {
  const qs = new URLSearchParams()
  if (country) qs.set('country', country)
  if (lang) qs.set('lang', lang)
  const search = qs.toString() ? '?' + qs.toString() : ''
  return getJson('/api/spending/overview' + search)
}
