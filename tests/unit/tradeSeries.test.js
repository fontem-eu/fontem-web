/**
 * Trade timelines per month or per year: a year is the sum of its months,
 * and the year in progress says how many months it has.
 */
import { describe, it, expect } from 'vitest'
import {
  atGranularity, granularityOf, granularityQuery, perYear, timelineMarks,
} from '../../src/components/country/tradeSeries.js'

const t = (key, params) => (key === 'country.year_partial'
  ? `${params.year} (first ${params.months} months)` : key)

describe('tradeSeries', () => {
  it('sums value and mass per year and counts the months', () => {
    const years = perYear([
      { period: '2025-11', value_eur: 3, quantity_kg: 6 },
      { period: '2025-12', value_eur: 1, quantity_kg: 1 },
      { period: '2026-01', value_eur: 2, quantity_kg: 4 },
    ])
    expect(years).toEqual([
      { period: '2025', value_eur: 4, quantity_kg: 7, months: 2 },
      { period: '2026', value_eur: 2, quantity_kg: 4, months: 1 },
    ])
    expect(atGranularity([{ period: '2025-11', value_eur: 3 }], 'month'))
      .toEqual([{ period: '2025-11', value_eur: 3 }])
  })

  it('reads and writes the choice in the URL, month being the default', () => {
    expect(granularityOf({ granularity: 'year' })).toBe('year')
    expect(granularityOf({ granularity: 'decade' })).toBe('month')
    expect(granularityOf(undefined)).toBe('month')
    expect(granularityQuery({ partner: 'RUS' }, 'year')).toEqual({ partner: 'RUS', granularity: 'year' })
    expect(granularityQuery({ partner: 'RUS', granularity: 'year' }, 'month')).toEqual({ partner: 'RUS' })
  })

  it('puts events on their year and names the year in progress', () => {
    const marks = [{ x: '2014-03', label: 'Crimea' }, { x: '2014-08', label: 'Sanctions' }]
    expect(timelineMarks(marks, '2026-08', 'month', t)).toEqual([
      ...marks, { x: '2026-08', label: 'country.provisional' }])
    expect(timelineMarks(marks, '2026-08', 'year', t)).toEqual([
      { x: '2014', label: 'Crimea' }, { x: '2014', label: 'Sanctions' },
      { x: '2026', label: '2026 (first 8 months)' }])
    // A December release completes its year: nothing is partial.
    expect(timelineMarks([], '2025-12', 'year', t)).toEqual([])
  })
})
