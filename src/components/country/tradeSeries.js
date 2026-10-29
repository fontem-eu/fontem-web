/**
 * A trade timeline per month or per year. The API serves months; a year is
 * their sum, value and mass alike, so a price per tonne over a year is the
 * year's value over its mass and not an average of monthly prices.
 *
 * The choice lives in the URL (?granularity=year) like the rest of a
 * country page's selection, so "Germany's imports from Russia, per year"
 * is one link.
 */

/** 'month' unless the URL asks for 'year'. */
export function granularityOf(query) {
  return query?.granularity === 'year' ? 'year' : 'month'
}

/** The query for a granularity: 'month' is the default and stays out of the URL. */
export function granularityQuery(query, granularity) {
  const out = { ...query, granularity: granularity === 'year' ? 'year' : undefined }
  if (!out.granularity) delete out.granularity
  return out
}

/**
 * Monthly points ({ period: '2026-08', value_eur, quantity_kg }) summed per
 * year ({ period: '2026', value_eur, quantity_kg, months }). `months` counts
 * the months the year has, so the year in progress can say it is partial.
 */
export function perYear(series) {
  const years = new Map()
  for (const p of series || []) {
    const year = String(p.period).slice(0, 4)
    const sum = years.get(year) || { period: year, value_eur: 0, quantity_kg: 0, months: 0 }
    sum.value_eur += p.value_eur || 0
    sum.quantity_kg += p.quantity_kg || 0
    sum.months += 1
    years.set(year, sum)
  }
  return [...years.values()]
}

/** The series at a granularity. */
export function atGranularity(series, granularity) {
  return granularity === 'year' ? perYear(series) : series || []
}

/**
 * Timeline marks at a granularity. Per year, a dated event ('2014-03') sits
 * on its year, and the newest month's "provisional" mark becomes the year in
 * progress, named with its months ("2026 (first 8 months)"): a partial
 * year's lower total is not a fall.
 *
 * @param marks   [{ x: 'YYYY-MM', label }] — events, without the provisional mark
 * @param latest  the newest published month, 'YYYY-MM', or null
 * @param t       vue-i18n's t
 */
export function timelineMarks(marks, latest, granularity, t) {
  if (granularity !== 'year') {
    return latest ? [...marks, { x: latest, label: t('country.provisional') }] : [...marks]
  }
  const out = marks.map((e) => ({ ...e, x: String(e.x).slice(0, 4) }))
  const months = latest ? Number(latest.slice(5, 7)) : 12
  if (latest && months < 12) {
    const year = latest.slice(0, 4)
    out.push({ x: year, label: t('country.year_partial', { year, months }) })
  }
  return out
}
