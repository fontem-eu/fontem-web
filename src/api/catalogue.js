/**
 * The platform's source catalogue (fontem-api /catalogue/sources): every
 * dataset and data source the platform uses, plans to use or has assessed,
 * and whether it has been taken in. National sources come grouped by kind,
 * each with its instance per country. It changes once a day.
 */
import { fetchRetrying } from './_retry.js'
import { memoized } from './_memo.js'
import { apiError } from './apiError.js'

const getJson = memoized(async (url) => {
  const res = await fetchRetrying(url)
  if (!res.ok) throw await apiError(res)
  return res.json()
}, { ttlMs: 10 * 60 * 1000, max: 2 })

/**
 * { sources: [{ source_id, name, scope, status, theme, summary, publisher, url, licence,
 *               access, update_freq, last_loaded_at, status_note }],
 *   categories: [{ category_id, name, description, theme,
 *                  instances: [{ ...source, country, country_name }] }],
 *   member_states: [{ code, name }], counts: { loaded, planned, not_loaded, restricted } }
 */
export const listCatalogue = () => getJson('/api/catalogue/sources')
