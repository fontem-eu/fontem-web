/**
 * The one-page profiles' extra reads (fontem-api src/api/routers/entity_pages.py):
 * a company's regulated filings and market presence, and the pages of an
 * investment fund, a trading venue, a legal act and a sanctions entry.
 */
import { withLang } from './_lang.js'
import { fetchRetrying } from './_retry.js'
import { apiError } from './apiError.js'

const enc = encodeURIComponent

async function getJson(path) {
  const res = await fetchRetrying(withLang(path))
  if (!res.ok) throw await apiError(res)
  return res.json()
}

function query(params) {
  const q = new URLSearchParams()
  for (const [k, v] of Object.entries(params)) {
    if (v !== null && v !== undefined && v !== '') q.set(k, String(v))
  }
  const s = q.toString()
  return s ? `?${s}` : ''
}

/** The regulated information a company (or fund) filed with France's AMF,
 *  newest first, with how many filings of each kind there are. */
export function getFilings(gmrId, { kind = null, limit = 20, offset = 0 } = {}) {
  return getJson(`/api/companies/${enc(gmrId)}/filings${query({ kind, limit, offset })}`)
}

/** Its listings and their venues, the venues it operates, and the EU
 *  sanctions list entries matched to it. */
export function getMarket(gmrId) {
  return getJson(`/api/companies/${enc(gmrId)}/market`)
}

/** What the registers and the notices say a company is, across its records:
 *  identifiers, legal form, status, dates, activity, addresses, other names. */
export function getCompanyFacts(gmrId) {
  return getJson(`/api/companies/${enc(gmrId)}/facts`)
}

/** An investment fund as GLEIF registers it. */
export function getFund(gmrId) {
  return getJson(`/api/funds/${enc(gmrId)}`)
}

/** A trading venue by its MIC. */
export function getVenue(mic) {
  return getJson(`/api/venues/${enc(mic)}`)
}

/** Who trades on a venue, most listings first. */
export function getVenueIssuers(mic, { limit = 50, offset = 0 } = {}) {
  return getJson(`/api/venues/${enc(mic)}/issuers${query({ limit, offset })}`)
}

/** A legal act by its CELEX number, with what the graph ties to it. */
export function getLegalAct(celex) {
  return getJson(`/api/legal-acts/${enc(celex)}`)
}

/** One entry of the EU sanctions list. */
export function getSanction(entityId) {
  return getJson(`/api/sanctions/${enc(entityId)}`)
}
