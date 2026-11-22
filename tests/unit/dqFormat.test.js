/**
 * dqFormat: the data-quality pages' numbers, percentages, money and dates
 * follow the reader's language, and their field names come from the
 * catalogue.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { makeTestI18n } from './helpers/i18n.js'

let lang = 'en'
vi.mock('../../src/composables/useLang.js', () => ({ currentLang: () => lang }))

const {
  fmtNum, fmtPct, fmtEurWhole, fmtEurCompact, fmtDate, fmtDateTime, filingFieldBars,
} = await import('../../src/views/dq/dqFormat.js')

beforeEach(() => { lang = 'en' })

describe('numbers in the reader\'s language', () => {
  it('groups and rounds as the language does', () => {
    expect(fmtNum(25605)).toBe('25,605')
    expect(fmtNum(1.5, 2)).toBe('1.50')
    lang = 'de'
    expect(fmtNum(25605)).toBe('25.605')
    expect(fmtNum(1.5, 2)).toBe('1,50')
  })

  it('reads a value that is already a percentage', () => {
    expect(fmtPct(12.34)).toBe('12.3%')
    expect(fmtPct(87.25, 1, 0)).toBe('87.3%')
    expect(fmtPct(100, 1, 0)).toBe('100%')
    lang = 'de'
    expect(fmtPct(12.34)).toMatch(/^12,3\s%$/)
  })

  it('formats euros whole and compact', () => {
    expect(fmtEurWhole(1234567)).toBe('€1,234,567')
    expect(fmtEurCompact(8e9, 1)).toBe('€8.0B')
    lang = 'de'
    expect(fmtEurCompact(8e9, 1)).toMatch(/^8,0\sMrd\.\s€$/)
  })

  it('shows a dash for nothing, never "NaN" or "0"', () => {
    for (const f of [fmtNum, fmtPct, fmtEurCompact]) {
      expect(f(null)).toBe('—')
      expect(f(undefined)).toBe('—')
      expect(f('n/a')).toBe('—')
    }
    expect(fmtEurWhole(null, '-')).toBe('-')
  })
})

describe('dates', () => {
  it('keeps a bare date on its own day', () => {
    // Midnight UTC; formatted in a timezone west of UTC it would be the 20th.
    expect(fmtDate('2026-11-21')).toBe('Nov 21, 2026')
    lang = 'de'
    expect(fmtDate('2026-11-21')).toBe('21.11.2026')
  })

  it('shows an unparseable value as sent', () => {
    expect(fmtDate('sometime')).toBe('sometime')
    expect(fmtDateTime('sometime')).toBe('sometime')
    expect(fmtDateTime(null)).toBe('—')
  })

  it('formats a timestamp with its time', () => {
    lang = 'de'
    expect(fmtDateTime('2026-11-22T00:35:00Z')).toMatch(/^\d{2}\.\d{2}\.2026, \d{2}:\d{2}$/)
  })
})

describe('filingFieldBars', () => {
  it('names the known XBRL fields from the catalogue and keeps the rest', () => {
    const { t } = makeTestI18n().global
    const bars = filingFieldBars(t, { revenue: 98.5, operating_cashflow: 40, new_field: 3 })
    expect(bars).toEqual([
      { label: 'Revenue', value: 98.5 },
      { label: 'Operating cash flow', value: 40 },
      { label: 'new field', value: 3 },
    ])
  })
})
