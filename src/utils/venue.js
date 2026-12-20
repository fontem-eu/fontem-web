/**
 * ISO 10383 says what a trading venue is with a four-letter market
 * category, and whether it is a whole market (OPRT, the operating MIC) or a
 * segment of one (SGMT). These are the message keys that say so in words.
 */
export const VENUE_CATEGORIES = [
  'RMKT', 'MLTF', 'OTFS', 'SINT', 'ATSS', 'APPA', 'CASP', 'DCMS', 'IDQS', 'NSPD', 'OTHR',
  'RMOS', 'SEFS', 'TRFS',
]

/** The message key naming a market category, or null for an unknown code. */
export function categoryKey(code) {
  return VENUE_CATEGORIES.includes(code) ? `venue.category.${code}` : null
}

/** The message key for a venue's status, or null. */
export function statusKey(status) {
  return ['ACTIVE', 'EXPIRED', 'UPDATED'].includes(status) ? `venue.status.${status}` : null
}

/** The page of a venue by its MIC. */
export function venuePath(mic) {
  return `/venue/${encodeURIComponent(mic)}`
}
