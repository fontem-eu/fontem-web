import { describe, it, expect } from 'vitest'
import { SECTION_OF_VIEW, sectionOf } from '../../src/router/entityRoutes.js'
import { entityPath } from '../../src/utils/entityPath.js'
import { categoryKey, statusKey, venuePath } from '../../src/utils/venue.js'

describe('old tab URLs move to the section that took their place', () => {
  it('every financial view lands on the financials section', () => {
    for (const view of ['summary', 'fundamentals', 'income', 'cashflow', 'balance', 'valuation']) {
      expect(sectionOf('/company', 'c1', view).hash).toBe('#financials')
    }
  })

  it('the profile is the top of the page; an unknown tab too', () => {
    expect(sectionOf('/company', 'c1', 'profile')).toEqual({ path: '/company/c1', hash: '', query: {} })
    expect(sectionOf('/company', 'c1', 'nope').hash).toBe('')
  })

  it('keeps the query and encodes the id', () => {
    expect(sectionOf('/authority', 'a/1', 'graph', { lang: 'de' }))
      .toEqual({ path: '/authority/a%2F1', hash: '#connections', query: { lang: 'de' } })
  })

  it('covers every tab the shell had', () => {
    expect(Object.keys(SECTION_OF_VIEW).sort()).toEqual([
      'balance', 'cashflow', 'contracts', 'discussions', 'entity-nuts-map', 'fundamentals', 'graph',
      'income', 'ownership', 'profile', 'summary', 'valuation',
    ])
  })
})

describe('entity and venue links', () => {
  it("a party's page by its kind", () => {
    expect(entityPath({ kind: 'person', id: 'p1' })).toBe('/person/p1')
    expect(entityPath({ kind: 'authority', id: 'a1' })).toBe('/authority/a1')
    expect(entityPath({ kind: 'fund', id: 'f 1' })).toBe('/fund/f%201')
    expect(entityPath({ kind: 'company', id: 'c1' })).toBe('/company/c1')
    expect(entityPath({ kind: 'mystery', id: 'x' })).toBe('/company/x')
    expect(entityPath({ kind: 'company' })).toBeNull()
  })

  it('names a market category and a status, and nothing it does not know', () => {
    expect(categoryKey('RMKT')).toBe('venue.category.RMKT')
    expect(categoryKey('ZZZZ')).toBeNull()
    expect(statusKey('EXPIRED')).toBe('venue.status.EXPIRED')
    expect(statusKey(null)).toBeNull()
    expect(venuePath('XPAR')).toBe('/venue/XPAR')
  })
})
