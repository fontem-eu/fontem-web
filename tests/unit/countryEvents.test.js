/**
 * Sourced events on a country's chart: one mark per period for the events
 * the API calls prominent, worded from the API's fields only.
 */
import { describe, it, expect } from 'vitest'
import { describeEvent, eventMarks, eventPeriod } from '../../src/components/country/countryEvents.js'

// t that shows the key and its arguments, so a test sees what was asked for.
const t = (key, args) => (args ? `${key}${JSON.stringify(args)}` : key)

const WAR = {
  kind: 'armed_conflict', date: '2022-02-24', precision: 1, end_date: null, conflict_id: 13243,
  side_a: 'Government of Russia (Soviet Union)', side_b: 'Government of Ukraine',
  territory: 'Crimea', side: 'A', primary: true, war: true, interstate: true, prominent: true,
}
const SUPPORTER = { ...WAR, date: '2024', precision: null, primary: false,
                    party: 'Government of North Korea', prominent: true }
const PACKAGE = {
  kind: 'sanctions', date: '2022-06-03', regime_id: 26, prominent: true,
  regime: "Restrictive measures in view of Russia's actions destabilising the situation in Ukraine",
  counts: { amended: 2 },
}
const LISTING = { ...PACKAGE, date: '2022-06-21', counts: { implementing: 1 }, prominent: false }
const CRIMEA = {
  kind: 'territorial_change', date: '2014-03', role: 'gainer', other: 'UKR', other_name: 'Ukraine',
  procedure: 1, area_km2: 27000, prominent: true,
}

describe('eventPeriod', () => {
  it('places a dated event in its month or year', () => {
    expect(eventPeriod('2022-02-24', 'month')).toBe('2022-02')
    expect(eventPeriod('2014-03', 'month')).toBe('2014-03')
    expect(eventPeriod('2022-02-24', 'year')).toBe('2022')
  })

  it('has no month for a year-only date', () => {
    expect(eventPeriod('2024', 'month')).toBeNull()
    expect(eventPeriod('2024', 'year')).toBe('2024')
  })
})

describe('describeEvent', () => {
  it('names a primary party, the war and an open end', () => {
    const line = describeEvent(WAR, t)
    expect(line).toContain('country.event_conflict')
    expect(line).toContain('Crimea')
    expect(line).toContain('country.event_party')
    expect(line).toContain('country.event_war')
    expect(line).toContain('country.event_ongoing')
  })

  it('says which side a supporting government supports', () => {
    expect(describeEvent(SUPPORTER, t))
      .toContain('country.event_supporting{"side":"Government of Russia (Soviet Union)"}')
  })

  it('counts a day of sanctions acts by what they did', () => {
    expect(describeEvent(PACKAGE, t)).toContain('country.act_amended: 2')
  })

  it('names the other side of a territorial change and how it happened', () => {
    const line = describeEvent(CRIMEA, t)
    expect(line).toContain('country.event_gained_from{"other":"Ukraine"}')
    expect(line).toContain('country.procedure_1')
    expect(line).toContain('27000 km²')
  })
})

describe('eventMarks', () => {
  const months = new Set(['2014-03', '2022-02', '2022-06', '2024-01'])

  it('marks prominent events only, one mark per month with a symbol per kind', () => {
    const marks = eventMarks([{ name: 'Russia', events: [CRIMEA, WAR, PACKAGE, LISTING] }], 'month', t, months)
    expect(marks.map((m) => [m.x, m.label])).toEqual([['2014-03', '⚑'], ['2022-02', '⚔'], ['2022-06', '§']])
    expect(marks[2].detail).toContain('2022-06-03')
    expect(marks[2].detail).not.toContain('2022-06-21')
  })

  it('leaves a year-only event to the yearly chart', () => {
    const groups = [{ name: 'North Korea', events: [SUPPORTER] }]
    expect(eventMarks(groups, 'month', t, months)).toEqual([])
    expect(eventMarks(groups, 'year', t, new Set(['2024']))[0].x).toBe('2024')
  })

  it('drops marks outside the chart', () => {
    expect(eventMarks([{ name: 'Russia', events: [WAR] }], 'month', t, new Set(['2021-12']))).toEqual([])
  })

  it('names the country on each line when a partner\'s events join the chart', () => {
    const marks = eventMarks([
      { name: 'Russia', events: [WAR] },
      { name: 'Ukraine', events: [{ ...WAR, side: 'B' }] },
    ], 'year', t, new Set(['2022']))
    expect(marks).toHaveLength(1)
    expect(marks[0].label).toBe('⚔')
    expect(marks[0].detail.split('\n')).toEqual([
      expect.stringContaining('Russia: '), expect.stringContaining('Ukraine: ')])
  })
})
