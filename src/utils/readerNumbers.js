/**
 * Numbers the way the reader writes them: the UI locale's digits and
 * separators, compact where a figure is big ("11.4M", "11,4 M"), euros
 * with the locale's sign placement ("€308.5B", "308,5 Mrd. €").
 *
 * Every helper answers a dash for a missing or non-numeric value, and
 * falls back to plain digits if the locale is one Intl does not know.
 */
const DASH = '—'

function fmt(n, locale, options, fallback) {
  const v = Number(n)
  if (n == null || n === '' || !Number.isFinite(v)) return DASH
  try {
    return new Intl.NumberFormat(locale, options).format(v)
  } catch {
    return fallback(v)
  }
}

/** A whole count: 305,439. */
export const count = (n, locale) =>
  fmt(n, locale, { maximumFractionDigits: 0 }, (v) => String(Math.round(v)))

/** A big count, compact: 11.4M people. */
export const compact = (n, locale) =>
  fmt(n, locale, { notation: 'compact', minimumFractionDigits: 0, maximumFractionDigits: 1 }, (v) => String(Math.round(v)))

/** An amount in euros, compact: €308.5B. */
export const eurCompact = (n, locale) =>
  fmt(n, locale, { style: 'currency', currency: 'EUR', notation: 'compact', minimumFractionDigits: 0, maximumFractionDigits: 1 },
    (v) => `${Math.round(v)} EUR`)

/** An amount in whole euros: €27,050. */
export const eurWhole = (n, locale) =>
  fmt(n, locale, { style: 'currency', currency: 'EUR', maximumFractionDigits: 0 },
    (v) => `${Math.round(v)} EUR`)

/** A share (0.336) as a percentage: 34%. */
export const percent = (n, locale) =>
  fmt(n, locale, { style: 'percent', maximumFractionDigits: 0 }, (v) => `${Math.round(v * 100)}%`)

/** A decimal to a fixed number of digits: an index of 0.892. */
export const decimal = (n, locale, digits = 3) =>
  fmt(n, locale, { minimumFractionDigits: digits, maximumFractionDigits: digits },
    (v) => v.toFixed(digits))
