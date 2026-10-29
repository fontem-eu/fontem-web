/**
 * Naming countries in the reader's language, and the few dated events the
 * trade timelines mark.
 */

/**
 * A country named in the reader's language from its alpha-2 (the browser
 * knows every name in every locale); the English label Eurostat publishes
 * otherwise. Eurostat's statistical partner codes (QS "stores and
 * provisions", QZ "not specified", XC Ceuta, ...) have no alpha-2 and keep
 * their label.
 */
export function countryName(code, iso2, label, locale) {
  if (iso2) {
    try {
      const name = new Intl.DisplayNames([locale || 'en'], { type: 'region' }).of(iso2)
      if (name && name !== iso2) return name
    } catch {
      // An engine without DisplayNames falls through to the label.
    }
  }
  return label || code
}

/** 'August 2026' for '2026-08', in the reader's language. */
export function monthLabel(period, locale) {
  if (!period) return null
  return new Intl.DateTimeFormat(locale || 'en', { month: 'long', year: 'numeric' })
    .format(new Date(Number(period.slice(0, 4)), Number(period.slice(5, 7)) - 1, 15))
}

/** The flag emoji for an alpha-2 code; empty for anything else. */
export function flagOf(iso2) {
  if (!iso2 || !/^[A-Z]{2}$/.test(iso2)) return ''
  return String.fromCodePoint(...[...iso2].map((c) => 0x1f1e6 + c.codePointAt(0) - 65))
}
