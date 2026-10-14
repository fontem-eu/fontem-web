/**
 * Atlas API client — datasets + series + snapshot from the Dargle
 * Atlas API (edgar-gmr-etl/src/atlas_api/).
 *
 * Mounted at /api/atlas/* in the consolidated build; if the API ever
 * gets extracted to its own service, this client only needs the
 * BASE swap below.
 */

import { withLang } from './_lang.js'
import { memoized } from './_memo.js'
import { fetchRetrying } from './_retry.js'

// One place to change if Atlas moves to its own host. Today the API
// lives in the gmr-api image, fronted by the same nginx; flipping
// this to an absolute origin (e.g. https://atlas.void42.internal)
// will route around it cleanly.
const BASE = '/api/atlas'

async function _load(url) {
  const res = await fetchRetrying(url)
  if (!res.ok) {
    const text = await res.text().catch(() => '')
    throw new Error(`HTTP ${res.status}: ${text}`)
  }
  return res.json()
}

async function _json(url) {
  return _load(withLang(url))
}

// The catalogue, a dataset's slices and coverage, and a series only change
// when the daily sync lands. Callers must treat these answers as read-only:
// the same object goes to every component that asks.
const _cachedLoad = memoized(_load)
function _cachedJson(url) {
  return _cachedLoad(withLang(url))
}
/** Forget every remembered Atlas answer (tests; a manual refresh). */
export const clearAtlasCache = () => _cachedLoad.clear()

/**
 * Atlas API + downstream-source health. Returns 200 always; body
 * status is `ok` when every source is reachable, else `degraded`.
 */
export async function fetchHealth() {
  return _json(`${BASE}/health`)
}

/**
 * List every enabled dataset + last successful sync. Used by the
 * Atlas dataset picker.
 */
export async function fetchDatasets() {
  return _cachedJson(`${BASE}/datasets`)
}

/**
 * One dataset's full metadata + observed time range + dim-combo count.
 */
export async function fetchDatasetDetail(code) {
  if (!code) throw new Error('fetchDatasetDetail: code is required')
  return _json(`${BASE}/datasets/${encodeURIComponent(code)}`)
}

/**
 * Slice-level value distribution stats for one dataset.
 *
 * Powers the locked colour scale + the legend bounds. Fetched
 * lazily per-dataset because some datasets (migration cubes) have
 * tens of thousands of dimension combinations — embedding them in
 * /datasets pushed the catalog payload to 57 MB.
 *
 * Returns an empty array when the dataset has no slice stats
 * (pre-backfill cluster or read-only role); callers should fall
 * back to per-data bounds.
 */
export async function fetchSliceStats(code, narrow) {
  if (!code) throw new Error('fetchSliceStats: code is required')
  return _cachedJson(`${BASE}/datasets/${encodeURIComponent(code)}/slice-stats${_narrow(narrow)}`)
}

/**
 * Optional narrowing for the per-dataset sidecars: `nutsLevel`, one slice
 * (`dimensions`) and, for slice stats, `limit`. Unnarrowed, a migration cube
 * is 46k slices and over a million availability rows.
 */
function _narrow({ nutsLevel, dimensions, limit } = {}) {
  const q = new URLSearchParams()
  if (nutsLevel != null) q.set('nuts_level', String(nutsLevel))
  if (dimensions) q.set('dimensions', JSON.stringify(dimensions))
  if (limit != null) q.set('limit', String(limit))
  const qs = q.toString()
  return qs ? `?${qs}` : ''
}

/**
 * Per-(nuts_level, slice, year) coverage for one dataset.
 *
 * Drives the "hide low-coverage years/datasets" toggles in the
 * Atlas sidebar. Each row is `{nuts_level, dimensions, year,
 * regions_with_value, regions_total, availability_pct}`.
 *
 * Returns [] on pre-backfill clusters — toggles silently no-op.
 */
export async function fetchAvailability(code, narrow) {
  if (!code) throw new Error('fetchAvailability: code is required')
  return _cachedJson(`${BASE}/datasets/${encodeURIComponent(code)}/availability${_narrow(narrow)}`)
}

/**
 * Time-series rows for one dataset.
 *
 * Supply either `geo` (one or more NUTS codes) or `nutsLevel` (0..3
 * to pull every region at that level). Pass `dimensions` whenever the
 * caller shows one slice: without it the whole dataset comes back (21k
 * rows, 2.7 MB, for a crime table drawn as one number per country).
 */
export async function fetchSeries({
  dataset, geo, nutsLevel, start, end, dimensions,
} = {}) {
  if (!dataset) throw new Error('fetchSeries: dataset is required')
  if (!geo?.length && nutsLevel == null) {
    throw new Error('fetchSeries: supply either geo or nutsLevel')
  }
  const params = new URLSearchParams()
  params.set('dataset', dataset)
  if (geo?.length) {
    for (const code of geo) params.append('geo', code)
  }
  if (nutsLevel != null) params.set('nuts_level', String(nutsLevel))
  if (start != null) params.set('start', String(start))
  if (end != null) params.set('end', String(end))
  if (dimensions && Object.keys(dimensions).length > 0) {
    params.set('dimensions', JSON.stringify(dimensions))
  }
  return _cachedJson(`${BASE}/series?${params.toString()}`)
}

/**
 * Recent ETL CronJob runs, newest first.
 *
 * One row per invocation (see fontem-events `events.etl_run`):
 *   { run_id, cronjob_name, image_tag, started_at, finished_at,
 *     status, summary, error_message }
 *
 * `status` is `running` | `success` | `failed`. A `running` row
 * older than the cronjob's deadline is a crashed pod (SIGKILL,
 * OOM, activeDeadlineSeconds) — the UI flags it client-side.
 *
 * Optional filters: `cronjobName` (e.g. `etl-gleif`), `status`,
 * `limit` (capped 1..500 at the API).
 *
 * Returns [] on pre-bootstrap clusters where `events.etl_run` is
 * still missing — the dashboard renders "no runs recorded yet".
 *
 * Note: this endpoint moved from /api/atlas/etl-runs to
 * /api/data-quality/etl-runs. It never belonged under /atlas — the
 * Atlas feature reads from fontem-stats-postgres; etl-runs reads from
 * events-postgres and is a data-quality concern. Stays exported from
 * this file so existing callers (DataQualityHubView, EtlRunsDQView)
 * don't have to chase the import.
 */
export async function fetchEtlRuns({
  cronjobName, status, limit,
} = {}) {
  const params = new URLSearchParams()
  if (cronjobName) params.set('cronjob_name', cronjobName)
  if (status) params.set('status', status)
  if (limit != null) params.set('limit', String(limit))
  const qs = params.toString()
  const suffix = qs ? `?${qs}` : ''
  return _json(`/api/data-quality/etl-runs${suffix}`)
}

/**
 * Choropleth-shaped query: one value per geo for (dataset, year,
 * nutsLevel). The response also lists every other dim combination
 * present at that slice so the UI can offer a slice picker without
 * a second round-trip.
 *
 * If `dimensions` is omitted and the dataset has multiple combos at
 * that (year, level), `cells` comes back empty and the caller should
 * read `available_dim_combos` and pick one.
 */
export async function fetchSnapshot({
  dataset, year, nutsLevel, dimensions,
} = {}) {
  if (!dataset) throw new Error('fetchSnapshot: dataset is required')
  if (year == null) throw new Error('fetchSnapshot: year is required')
  if (nutsLevel == null) throw new Error('fetchSnapshot: nutsLevel is required')
  const params = new URLSearchParams()
  params.set('dataset', dataset)
  params.set('year', String(year))
  params.set('nuts_level', String(nutsLevel))
  if (dimensions && Object.keys(dimensions).length > 0) {
    params.set('dimensions', JSON.stringify(dimensions))
  }
  return _json(`${BASE}/snapshot?${params.toString()}`)
}
