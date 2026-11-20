/**
 * Geo API — choropleth aggregation + NUTS boundary GeoJSON.
 *
 * Mirrors the backend routes in edgar-gmr-etl/src/api/routers/geo.py.
 */

import { withLang } from './_lang.js'
import { memoized } from './_memo.js'
import { fetchRetrying } from './_retry.js'

async function _json(url) {
  const res = await fetchRetrying(withLang(url))
  if (!res.ok) {
    const text = await res.text().catch(() => '')
    throw new Error(`HTTP ${res.status}: ${text}`)
  }
  return res.json()
}

// Boundaries are bundled files: they change only with a deploy. One fetch
// per (level, language) per page load, however many maps and watchers ask.
const _boundaries = memoized(_json, { ttlMs: 60 * 60 * 1000, max: 8 })

/**
 * Fetch NUTS boundary GeoJSON for a level.
 *
 * Each caller gets its own copy: the maps write per-feature values into
 * `properties` before painting, and two maps sharing one object would paint
 * each other's numbers.
 */
export async function fetchBoundaries(level = 0) {
  return structuredClone(await _boundaries(withLang(`/api/geo/nuts-boundaries?level=${level}`)))
}
/** Forget the remembered boundaries (tests). */
export const clearBoundariesCache = () => _boundaries.clear()

/*
 * The NUTS region list and the name search live in `./nuts.js` now — they
 * are served by the public /api/nuts surface, not by /api/geo. Boundaries
 * and aggregation stay here: they are map data, not names.
 */

/**
 * Home-region guess from the caller's IP: the country (seeds the profile
 * "where you're from" default) and the NUTS 3 region with its name in the
 * reader's language (ranks search results near the reader, see
 * composables/useSearchNear.js). Any field is null where unknown.
 * @returns {Promise<{country_alpha3: string|null, nuts0: string|null,
 *   nuts3: string|null, nuts3_name: string|null}>}
 */
export async function fetchClientRegion() {
  return _json('/api/geo/client-region')
}

/**
 * Aggregate one entity's contract volume by NUTS region.
 *
 * @param {string} entityId  — gmr_id (Company) or authority_id (Authority)
 * @param {object} opts
 * @param {number} [opts.level=0]   — NUTS level 0..3
 * @param {string} [opts.metric='contracts']  — 'contracts' | 'contracts_eur'
 * @param {string} [opts.scopeNuts]  — ancestor NUTS code prefix filter
 */
export async function fetchEntityAggregate(entityId, {
  level = 0,
  metric = 'contracts',
  scopeNuts,
} = {}) {
  const params = new URLSearchParams({ level: String(level), metric })
  if (scopeNuts) params.set('scope_nuts', scopeNuts)
  return _json(`/api/geo/entity/${encodeURIComponent(entityId)}/aggregate?${params.toString()}`)
}
