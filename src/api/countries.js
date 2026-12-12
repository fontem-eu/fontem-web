/**
 * Countries and their goods trade (fontem-api /countries).
 *
 * Every answer carries `perspective`: 'reporter' for an EU member state,
 * read from its own customs declarations, or 'partner' for any other
 * country, which declares nothing to Eurostat — its page is the mirror of
 * what members declared (its exports are what they imported from it).
 *
 * The figures move once a month, when Eurostat publishes, so answers are
 * shared across the components that ask: the overview and a tab asking for
 * the same table get one request.
 */
import { fetchRetrying } from './_retry.js'
import { memoized } from './_memo.js'
import { apiError } from './apiError.js'

const BASE = '/api/countries'

const getJson = memoized(async (url) => {
  const res = await fetchRetrying(url)
  if (!res.ok) {
    throw await apiError(res)
  }
  return res.json()
}, { ttlMs: 30 * 60 * 1000, max: 64 })

/** `?a=1&b=2`, leaving out empty values so the URL is the cache key. */
function query(params) {
  const qs = new URLSearchParams()
  for (const [k, v] of Object.entries(params || {})) {
    if (v !== undefined && v !== null && v !== '') qs.set(k, String(v))
  }
  const s = qs.toString()
  return s ? `?${s}` : ''
}

const path = (code) => `${BASE}/${encodeURIComponent(code)}`

/** Every country and territory the trade data names. */
export const listCountries = () => getJson(BASE)

/**
 * The European countries' figures for the countries page: population,
 * GDP, GDP per person, Human Development Index (with rank) and area, each
 * `{ value, year }` and the newest its source has, plus the sources.
 */
export const listCountryIndicators = () => getJson(`${BASE}/indicators`)

/** Header, perspective, newest period and imports/exports per year. */
export const getCountry = (code) => getJson(path(code))

/**
 * One year of imports or exports, grouped.
 * @param {string} code alpha-3
 * @param {{flow: 'import'|'export', year?: number, by?: 'partner'|'product'|'chapter',
 *          product?: string, partner?: string, limit?: number}} params
 */
export const getCountryTrade = (code, params) => getJson(`${path(code)}/trade${query(params)}`)

/** Month by month across every loaded year, for one selection. */
export const getCountryTradeSeries = (code, params) =>
  getJson(`${path(code)}/trade/series${query(params)}`)

/**
 * Armed conflicts (UCDP), territorial changes (Correlates of War) and EU
 * sanctions concerning the country, oldest first, each with its source;
 * `prominent` marks the ones a chart shows.
 */
export const getCountryEvents = (code) => getJson(`${path(code)}/events`)

/**
 * How wealth is distributed in a member state: `wid` per adult (WID.world,
 * yearly, groups down to the top 0.001%), `ecb` per household (ECB
 * distributional wealth accounts, quarterly, null for the six members the
 * ECB does not cover). Amounts in euros. 404 for a non-member.
 */
export const getCountryWealth = (code) => getJson(`${path(code)}/wealth`)

/** Every member state's newest wealth shares, for comparing them. */
export const listCountryWealth = () => getJson(`${BASE}/wealth`)

/** A member state's budget, taxes by kind, wealth taxes and tax-haven
 * figures, each with its own year, and its rank among the members. */
export const getCountryPublicFinance = (code) => getJson(`${path(code)}/public-finance`)

/**
 * A member state's largest Recovery and Resilience Facility recipients,
 * largest first: euros, share, whether each is a public body, its TED award
 * notices and cohesion projects, and totals per kind. 404 for a non-member
 * or a member with nothing loaded.
 */
export const getCountryRrfRecipients = (code) => getJson(`${path(code)}/rrf-recipients`)

/**
 * Company-to-company ownership into a country (national registers and
 * GLEIF): how many companies have a known corporate owner, the largest
 * owners, the foreign owners' countries, and the sources.
 */
export const getCountryOwnership = (code) => getJson(`${path(code)}/ownership`)

/**
 * What a country's public buyers awarded, per year: contracts in TED, in the
 * national register only (BASE, DECP), without a call for tenders, and the
 * largest buyers and suppliers. 404 where no contracts are known.
 */
export const getCountryContracts = (code) => getJson(`${path(code)}/contracts`)
