/**
 * The platform's data sources and their credits (fontem-api /sources): each
 * source's use, and its references as their publishers ask to be credited.
 * It changes only with a deploy, so one answer serves the session.
 */
import { fetchRetrying } from './_retry.js'
import { memoized } from './_memo.js'
import { apiError } from './apiError.js'

const getJson = memoized(async (url) => {
  const res = await fetchRetrying(url)
  if (!res.ok) throw await apiError(res)
  return res.json()
}, { ttlMs: 60 * 60 * 1000, max: 2 })

/** { themes: [...], sources: [{ producer, label, theme, summary, use, update_freq, references }] } */
export const listSources = () => getJson('/api/sources')
