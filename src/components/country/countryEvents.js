/**
 * Sourced events on a country's timeline (fontem-api /countries/{code}/events):
 * armed conflicts (UCDP/PRIO Armed Conflict Dataset), territorial changes
 * (Correlates of War) and EU sanctions (EU Sanctions Map and EUR-Lex). Every
 * event comes from a dataset and carries its source; nothing here states a
 * fact of its own, it only words what the API returned.
 *
 * A chart marks the events the API calls prominent, one mark per period:
 * a symbol per kind as the label, every event's description in its tooltip.
 * A date with only a year (a government that joined a war later, a
 * territorial change the dataset could not place in a month) is marked per
 * year only: per month it has no month to stand at.
 */

export const KINDS = ['armed_conflict', 'sanctions', 'territorial_change']
export const SYMBOLS = { armed_conflict: '⚔', sanctions: '§', territorial_change: '⚑' }
export const KIND_LABELS = {
  armed_conflict: 'country.event_conflict',
  sanctions: 'country.event_sanctions',
  territorial_change: 'country.event_territory',
}

/** The chart period an event's date falls in, or null. */
export function eventPeriod(date, granularity) {
  if (!date) return null
  if (granularity === 'year') return date.slice(0, 4)
  return date.length >= 7 ? date.slice(0, 7) : null
}

function describeConflict(e, t) {
  const sides = t('country.event_versus', { a: e.side_a, b: e.side_b })
  const role = e.primary
    ? t('country.event_party')
    : t('country.event_supporting', { side: e.side === 'A' ? e.side_a : e.side_b })
  const parts = [role]
  if (e.war) parts.push(t('country.event_war'))
  parts.push(e.end_date ? t('country.event_until', { date: e.end_date }) : t('country.event_ongoing'))
  const where = e.territory ? ` (${e.territory})` : ''
  return `${t(KIND_LABELS.armed_conflict)}: ${sides}${where} — ${parts.join(', ')}`
}

const KIND_OF_ACT = ['established', 'amended', 'implementing', 'renewed', 'corrected']

function describeSanctions(e, t) {
  const acts = KIND_OF_ACT
    .filter((k) => e.counts?.[k])
    .map((k) => `${t('country.act_' + k)}: ${e.counts[k]}`)
  return `${t(KIND_LABELS.sanctions)}: ${e.regime} — ${acts.join(', ')}`
}

function describeChange(e, t) {
  const other = e.other_name || e.other || '?'
  const what = t(e.role === 'gainer' ? 'country.event_gained_from' : 'country.event_lost_to', { other })
  const parts = []
  if (e.procedure) parts.push(t('country.procedure_' + e.procedure))
  if (e.area_km2) parts.push(`${Math.round(e.area_km2)} km²`)
  const how = parts.length ? ' (' + parts.join(', ') + ')' : ''
  return `${t(KIND_LABELS.territorial_change)}: ${what}${how}`
}

/** One line saying what the event is, in the reader's language. */
export function describeEvent(e, t) {
  if (e.kind === 'armed_conflict') return describeConflict(e, t)
  if (e.kind === 'sanctions') return describeSanctions(e, t)
  return describeChange(e, t)
}

/**
 * Chart marks for the prominent events of one or more countries.
 *
 * @param groups       [{ name, events }]: the page's country, and the partner
 *                     the chart is filtered to; `name` prefixes its lines
 *                     when there is more than one country
 * @param granularity  'month' | 'year'
 * @param t            vue-i18n's t
 * @param periods      a Set of the chart's x values; marks off it are dropped
 */
export function eventMarks(groups, granularity, t, periods) {
  const named = groups.filter((g) => g.events?.length).length > 1
  const byPeriod = new Map()
  for (const { name, events } of groups) {
    for (const e of events || []) {
      if (!e.prominent) continue
      const x = eventPeriod(e.date, granularity)
      if (!x || (periods && !periods.has(x))) continue
      const mark = byPeriod.get(x) || { x, kinds: new Set(), lines: [] }
      mark.kinds.add(e.kind)
      const who = named ? name + ': ' : ''
      mark.lines.push(`${e.date} · ${who}${describeEvent(e, t)}`)
      byPeriod.set(x, mark)
    }
  }
  return [...byPeriod.values()]
    .sort((a, b) => a.x.localeCompare(b.x))
    .map((m) => ({
      x: m.x,
      label: KINDS.filter((k) => m.kinds.has(k)).map((k) => SYMBOLS[k]).join(''),
      detail: [...new Set(m.lines)].join('\n'),
    }))
}
