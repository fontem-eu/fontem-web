/**
 * Formatting shared by the data-quality pages: numbers, percentages and
 * timestamps in the reader's language ("4.268", "12,3 %" on a German page),
 * the filing fields named from the catalogue, and a document title that
 * follows a language switch.
 */
import { onMounted, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { currentLang } from '../../composables/useLang.js'

const locale = () => currentLang() || undefined
const missing = (n) => n == null || Number.isNaN(Number(n))

/** A count or measure; `digits` fixes the decimals. null → "—". */
export function fmtNum(n, digits) {
  if (missing(n)) return '—'
  const opts = digits == null ? {} : { minimumFractionDigits: digits, maximumFractionDigits: digits }
  return new Intl.NumberFormat(locale(), opts).format(Number(n))
}

/**
 * A value that is already a percentage (12.3 → "12.3%"), with `digits`
 * decimals (at least `minDigits`). null → "—".
 */
export function fmtPct(n, digits = 1, minDigits = digits) {
  if (missing(n)) return '—'
  return new Intl.NumberFormat(locale(), {
    style: 'percent', minimumFractionDigits: minDigits, maximumFractionDigits: digits,
  }).format(Number(n) / 100)
}

/** Whole euros (1234567 → "€1,234,567"). null → `empty`. */
export function fmtEurWhole(n, empty = '—') {
  if (missing(n)) return empty
  return new Intl.NumberFormat(locale(), {
    style: 'currency', currency: 'EUR', maximumFractionDigits: 0,
  }).format(Number(n))
}

/** Compact euros (12.34e9 → "€12.34B", "12,34 Mrd. €"). null → "—". */
export function fmtEurCompact(n, digits = 2) {
  if (missing(n)) return '—'
  return new Intl.NumberFormat(locale(), {
    // Both bounds: without the minimum, some ICU versions drop a trailing
    // zero ("€8B" where another gives "€8.0B"), as the old toFixed() never did.
    style: 'currency', currency: 'EUR', notation: 'compact',
    minimumFractionDigits: digits, maximumFractionDigits: digits,
  }).format(Number(n))
}

/** A timestamp as date and time; an unparseable value is shown as sent. */
export function fmtDateTime(value) {
  const d = new Date(value)
  if (value == null || Number.isNaN(d.getTime())) return value ?? '—'
  return new Intl.DateTimeFormat(locale(), { dateStyle: 'medium', timeStyle: 'short' }).format(d)
}

/** A calendar date ("2026-11-21") in the reader's language; else as sent. */
export function fmtDate(value) {
  const d = new Date(value)
  if (value == null || Number.isNaN(d.getTime())) return value ?? '—'
  // A bare date is midnight UTC: format it there so it is not a day early.
  const timeZone = /^\d{4}-\d{2}-\d{2}$/.test(value) ? 'UTC' : undefined
  return new Intl.DateTimeFormat(locale(), { dateStyle: 'medium', timeZone }).format(d)
}

// The XBRL fields the filings dashboards (EDGAR, ESEF) measure: fontem-api's
// graph_data_quality._FILING_FIELDS. Any other field is shown by its name.
const FILING_FIELD_KEYS = {
  revenue: 'data_quality.filing_field_revenue',
  net_income: 'data_quality.filing_field_net_income',
  total_assets: 'data_quality.filing_field_total_assets',
  equity: 'data_quality.filing_field_equity',
  operating_cashflow: 'data_quality.filing_field_operating_cashflow',
}

/** Bars for a {field: pct} coverage map, the fields named in the UI language. */
export function filingFieldBars(t, coverage) {
  return Object.entries(coverage || {}).map(([field, value]) => ({
    label: FILING_FIELD_KEYS[field] ? t(FILING_FIELD_KEYS[field]) : field.replace(/_/g, ' '),
    value,
  }))
}

/** Set document.title to the message `key`, again on a language switch. */
export function useDocTitle(key) {
  const { t, locale: uiLocale } = useI18n()
  const apply = () => { document.title = t(key) }
  onMounted(apply)
  watch(uiLocale, apply)
}
