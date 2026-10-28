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

/**
 * Events and EU measures that show in Russian trade, as the month they took
 * effect. Marked on a timeline only when Russia is one side of it: the dates
 * are what explains the cliffs — crude by sea stops in December 2022, refined
 * products in February 2023, while pipeline crude to Hungary and Slovakia
 * (exempt) carries on. The history from 1988 adds 2008 and 2014: the first
 * EU economic sanctions and Russia's ban on EU food came in August 2014.
 */
const SANCTIONS = [
  { x: '2008-08', key: 'georgia_war' },
  { x: '2014-03', key: 'crimea' },
  { x: '2014-08', key: 'first_sanctions' },
  { x: '2022-02', key: 'invasion' },
  { x: '2022-08', key: 'coal_embargo' },
  { x: '2022-12', key: 'crude_embargo' },
  { x: '2023-02', key: 'products_embargo' },
  { x: '2025-03', key: 'lng_transshipment' },
]

export function sanctionEvents(t) {
  return SANCTIONS.map((e) => ({ x: e.x, label: t(`country.event_${e.key}`) }))
}
