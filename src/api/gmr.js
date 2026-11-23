import { withLang } from './_lang.js'
import { fetchRetrying } from './_retry.js'
import { apiError } from './apiError.js'

/**
 * A company's listings with prices, one per trading venue, home first.
 * Endpoint: GET /api/<gmr_id>/listings
 *
 * @param {string} gmrId
 */
export async function fetchListings(gmrId) {
  const res = await fetchRetrying(withLang(`/api/${encodeURIComponent(gmrId)}/listings`))
  if (!res.ok) {
    throw await apiError(res)
  }
  return res.json()
}

/**
 * Fetch the fundamentals data for a ticker.
 * Endpoint: GET /api/<ticker>/fundamentals
 *
 * @param {string} ticker
 * @param {number} years  — number of historical fiscal years (default 10)
 */
export async function fetchFundamentals(ticker, years = 10) {
  const res = await fetchRetrying(withLang(`/api/${encodeURIComponent(ticker)}/fundamentals?years=${years}`))
  if (!res.ok) {
    throw await apiError(res)
  }
  return res.json()
}

/**
 * Fetch the enterprise valuation data for a ticker.
 * Endpoint: GET /api/<ticker>/valuation
 *
 * @param {string} ticker
 * @param {number} years  — number of historical fiscal years (default 10)
 */
export async function fetchValuation(ticker, years = 10) {
  const res = await fetchRetrying(withLang(`/api/${encodeURIComponent(ticker)}/valuation?years=${years}`))
  if (!res.ok) {
    throw await apiError(res)
  }
  return res.json()
}

/**
 * Fetch daily OHLCV price history for a ticker.
 * Endpoint: GET /api/<ticker>/prices?period=<period>
 *
 * @param {string} ticker
 * @param {string} period  — one of: 1m, 6m, 1y, 3y, 5y, all
 */
export async function fetchPriceHistory(ticker, period = '1y', symbol = null) {
  const pick = symbol ? `&symbol=${encodeURIComponent(symbol)}` : ''
  const res = await fetchRetrying(
    withLang(`/api/${encodeURIComponent(ticker)}/prices?period=${encodeURIComponent(period)}${pick}`),
  )
  if (!res.ok) {
    throw await apiError(res)
  }
  return res.json()
}
