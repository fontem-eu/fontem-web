/**
 * How an EU Transparency Register entry reads on the site, wherever it is
 * shown: the lobbyist page (LobbyistView) and the Lobbying section of a
 * company's page (LobbyingPanel).
 */
import { fmtMoney } from './format.js'

/**
 * Exact figures, not the compact default. The register's bands are
 * contiguous — 10,000–24,999, then 25,000–49,999 — so abbreviating
 * rounds 24,999 to "€25K" and makes the top of one band read as the
 * bottom of the next.
 */
const MONEY = { compact: false, decimals: 0 }

/**
 * The declared annual lobbying spend. The register records a BAND, not a
 * figure, and often only one end of it: both ends where they are known,
 * the one where only one is, keeps it as precise as the source and no more.
 *
 * @param {{min_eur: ?number, max_eur: ?number, currency: ?string}|null} spend
 * @returns {string|null}
 */
export function spendBand(spend) {
  if (!spend) return null
  const lo = spend.min_eur == null ? null : fmtMoney(spend.min_eur, spend.currency, MONEY)
  const hi = spend.max_eur == null ? null : fmtMoney(spend.max_eur, spend.currency, MONEY)
  if (lo && hi) return `${lo} – ${hi}`
  return lo || hi
}

/**
 * A value of the register's fixed vocabularies (13 categories, 40 interest
 * areas) named in the reader's language; a value the register added since,
 * as written. The key is the English value, lower-cased, runs of anything
 * else turned into one underscore.
 *
 * @param {{t: Function, te: Function}} i18n  useI18n()'s t and te
 * @param {'category_values'|'interest_values'} kind
 * @param {string|null} value
 */
export function registerTerm({ t, te }, kind, value) {
  if (!value) return value
  const slug = value.toLowerCase().replaceAll(/[^a-z0-9]+/g, '_').replace(/^_/, '').replace(/_$/, '')
  const key = `lobbyist.${kind}.${slug}`
  return te(key, 'en') ? t(key) : value
}
