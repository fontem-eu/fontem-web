/**
 * How a Transparency Register entry reads wherever it is shown: the declared
 * spend band, and the register's vocabularies in the reader's language.
 */
import { describe, it, expect } from 'vitest'
import { registerTerm, spendBand } from '../../src/utils/transparencyRegister.js'

describe('spendBand', () => {
  it('gives both ends of the band exactly, not rounded', () => {
    expect(spendBand({ min_eur: 10000, max_eur: 24999, currency: 'EUR' })).toBe('€10,000 – €24,999')
  })

  it('gives the one end the register states', () => {
    expect(spendBand({ min_eur: 10000000, max_eur: null, currency: 'EUR' })).toBe('€10,000,000')
    expect(spendBand({ min_eur: null, max_eur: 9999, currency: 'EUR' })).toBe('€9,999')
  })

  it('gives nothing when nothing was declared', () => {
    expect(spendBand(null)).toBeNull()
    expect(spendBand({ min_eur: null, max_eur: null, currency: 'EUR' })).toBeNull()
  })
})

describe('registerTerm', () => {
  const i18n = {
    te: (key) => key === 'lobbyist.category_values.companies_groups',
    t: () => 'Entreprises et groupes',
  }

  it('names a value of the register in the reader\'s language', () => {
    expect(registerTerm(i18n, 'category_values', 'Companies & groups')).toBe('Entreprises et groupes')
  })

  it('keeps a value the register added since, and an absent one, as they are', () => {
    expect(registerTerm(i18n, 'category_values', '_New category_')).toBe('_New category_')
    expect(registerTerm(i18n, 'category_values', null)).toBeNull()
  })
})
