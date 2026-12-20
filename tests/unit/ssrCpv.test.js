import { describe, it, expect } from 'vitest'
import { CPV_DIVISIONS, cpvDivision } from '../../src/ssr/cpv.js'

describe('CPV divisions', () => {
  it('has the 45 divisions of CPV 2008', () => {
    expect(Object.keys(CPV_DIVISIONS)).toHaveLength(45)
    expect(CPV_DIVISIONS['45']).toBe('Construction work')
  })

  it('reads a code to its division, and nothing from what is not one', () => {
    expect(cpvDivision('45233120')).toBe('45')
    expect(cpvDivision('09134100')).toBe('09')
    expect(cpvDivision('45233120-6')).toBe('45')
    expect(cpvDivision('99000000')).toBe('')
    expect(cpvDivision('452')).toBe('')
    expect(cpvDivision(null)).toBe('')
  })
})
