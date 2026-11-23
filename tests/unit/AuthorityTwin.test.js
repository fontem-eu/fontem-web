/**
 * A public body that is also a company (fontem/gitops#765) reads as the
 * whole ensemble on its authority page: what it bought, what its company
 * records won, and the company-side facts. The company page redirects
 * here, so this is the only place a mainly-supplier body's wins show.
 */
import { describe, it, expect, afterEach, vi } from 'vitest'
import { mount, flushPromises } from '@vue/test-utils'
import { createRouter, createMemoryHistory } from 'vue-router'
import AuthorityTwinContracts from '../../src/components/AuthorityTwinContracts.vue'
import AuthorityTwinSummary from '../../src/components/AuthorityTwinSummary.vue'
import AuthorityTwinFacts from '../../src/components/AuthorityTwinFacts.vue'
import ProfilePanel from '../../src/components/ProfilePanel.vue'

const AUTHORITY = 'e558905d-b7f0-5a65-8d1c-2c155297c0d6'
const TWIN = 'b868d259-3e5f-5018-aa1e-81b55becf168'

const SWIETELSKY = {
  gmr_id: TWIN,
  companies: [
    { gmr_id: TWIN, name: 'SWIETELSKY Rail CZ s.r.o.', country: 'CZE' },
    { gmr_id: 'c-2', name: 'Swieteslky Rail CZ s.r.o.', country: 'CZE' },
  ],
  contract_count: 17,
  total_contract_value_eur: 653_810_113,
  recovery_fund: null,
  listings: [],
  owners: { count: 0, items: [] },
  holdings: { count: 0, items: [] },
}

function router() {
  return createRouter({ history: createMemoryHistory(), routes: [{ path: '/:p(.*)*', component: { template: '<div />' } }] })
}

const mountWith = (component, props, stubs = {}) => mount(component, {
  props,
  global: { plugins: [router()], stubs },
})

afterEach(() => vi.unstubAllGlobals())

describe('AuthorityTwinContracts', () => {
  const panels = (w) => w.findAllComponents({ name: 'ContractsPanel' }).map((p) => p.props())

  it('lists the wins first for a body that won more than it bought', () => {
    const w = mountWith(AuthorityTwinContracts,
      { authorityId: AUTHORITY, asCompany: SWIETELSKY, boughtCount: 1 }, { ContractsPanel: true })
    expect(panels(w)).toEqual([
      { symbol: TWIN, entityKind: 'company' },
      { symbol: AUTHORITY, entityKind: 'authority' },
    ])
    expect(w.find('[data-testid="twin-contracts-won"] h4').text()).toBe('Contracts won as a supplier')
    expect(w.find('[data-testid="twin-contracts-bought"] h4').text()).toBe('Contracts awarded as a buyer')
  })

  it('lists the purchases first for a body that mostly buys', () => {
    const w = mountWith(AuthorityTwinContracts,
      { authorityId: AUTHORITY, asCompany: SWIETELSKY, boughtCount: 300 }, { ContractsPanel: true })
    expect(panels(w).map((p) => p.entityKind)).toEqual(['authority', 'company'])
  })

  it('shows no wins section when the company records won nothing', () => {
    const w = mountWith(AuthorityTwinContracts,
      { authorityId: AUTHORITY, asCompany: { ...SWIETELSKY, contract_count: 0 }, boughtCount: 3 },
      { ContractsPanel: true })
    expect(panels(w)).toEqual([{ symbol: AUTHORITY, entityKind: 'authority' }])
  })
})

describe('AuthorityTwinSummary', () => {
  it('says a body that won more than it bought is mainly a supplier, with its wins', () => {
    const w = mountWith(AuthorityTwinSummary, { authorityId: AUTHORITY, asCompany: SWIETELSKY, boughtCount: 1 })
    const banner = w.find('[data-testid="twin-supplier-banner"]')
    expect(banner.text()).toContain('Mainly a supplier:')
    expect(w.find('[data-testid="twin-won-count"]').text()).toMatch(/^17 contracts won, €653\.8M$/)
    expect(w.find('[data-testid="twin-see-wins"]').attributes('href')).toBe(`/authority/${AUTHORITY}/contracts`)
    expect(w.find('[data-testid="twin-records"]').text())
      .toBe('Also on record as a company: SWIETELSKY Rail CZ s.r.o. · Swieteslky Rail CZ s.r.o.')
  })

  it('says "also a supplier" when the body mostly buys, and counts without a value', () => {
    const w = mountWith(AuthorityTwinSummary, {
      authorityId: AUTHORITY, asCompany: { ...SWIETELSKY, contract_count: 1, total_contract_value_eur: 0 },
      boughtCount: 40,
    })
    expect(w.find('[data-testid="twin-supplier-banner"]').text()).toContain('Also a supplier:')
    expect(w.find('[data-testid="twin-won-count"]').text()).toBe('1 contract won')
  })

  it('names the Recovery Fund money and leaves out a wins line with no wins', () => {
    const w = mountWith(AuthorityTwinSummary, {
      authorityId: AUTHORITY,
      asCompany: { ...SWIETELSKY, contract_count: 0, recovery_fund: { total_eur: 24_707_392 } },
    })
    expect(w.find('[data-testid="twin-supplier-banner"]').exists()).toBe(false)
    expect(w.find('[data-testid="twin-rrf-line"]').text()).toBe('EU Recovery Fund: €24.7M received')
  })
})

describe('AuthorityTwinFacts', () => {
  const FACTS = {
    ...SWIETELSKY,
    recovery_fund: {
      total_eur: 56_663_863,
      snapshot_date: '2026-11-22',
      disclosures: [
        { disclosure_id: 'LTU:1', eur: 44_190_385, measures: ['Health system resilience'] },
        { disclosure_id: 'LTU:2', eur: 12_473_478, measures: ['Health system resilience', 'Digital'] },
      ],
    },
    owners: { count: 1, items: [{ gmr_id: 'o-1', name: 'Hyvinkään kaupunki', country: 'FIN', relations: ['ultimate', 'shares'] }] },
    holdings: { count: 23, items: [{ gmr_id: 'h-1', name: 'Lämpö Oy', country: null, relations: ['direct', 'other'] }] },
    listings: [{ ticker: 'ENEA.WA', exchange: 'WA', currency: 'PLN', active: true }],
  }

  it('shows the Recovery Fund money, dated, with each measure once', () => {
    const w = mountWith(AuthorityTwinFacts, { asCompany: FACTS })
    const rrf = w.find('[data-testid="twin-rrf"]')
    expect(rrf.find('h3').text()).toBe('EU Recovery Fund')
    expect(rrf.text()).toContain('€56.7M received, as reported on Nov 22, 2026')
    expect(rrf.findAll('li').map((li) => li.text())).toEqual(['Health system resilience', 'Digital'])
  })

  it('lists owners and holdings with what the tie is, and how many more there are', () => {
    const w = mountWith(AuthorityTwinFacts, { asCompany: FACTS })
    const owner = w.find('[data-testid="twin-owners"] li')
    expect(owner.find('a').attributes('href')).toBe('/company/o-1')
    expect(owner.text()).toContain('FIN')
    expect(owner.text()).toContain('ultimate parent · shareholder')
    const holdings = w.find('[data-testid="twin-holdings"]')
    expect(holdings.find('h4').text()).toBe('Owns')
    // An unknown kind of tie is left out rather than shown as a key.
    expect(holdings.find('li').text()).toContain('direct subsidiary')
    expect(holdings.find('li').text()).not.toContain('other')
    expect(holdings.text()).toContain('and 22 more')
  })

  it('links each listing to its prices and financials', () => {
    const w = mountWith(AuthorityTwinFacts, { asCompany: FACTS })
    const link = w.find('[data-testid="twin-listings"] a')
    expect(link.attributes('href')).toBe('/c/ENEA.WA/summary')
    expect(link.text()).toBe('ENEA.WA')
  })

  it('shows nothing it has no facts for', () => {
    const w = mountWith(AuthorityTwinFacts, { asCompany: SWIETELSKY })
    expect(w.find('[data-testid="twin-rrf"]').exists()).toBe(false)
    expect(w.find('[data-testid="twin-ownership"]').exists()).toBe(false)
    expect(w.find('[data-testid="twin-listings"]').exists()).toBe(false)
  })

  it('keeps an undated Recovery Fund line', () => {
    const w = mountWith(AuthorityTwinFacts, {
      asCompany: { ...SWIETELSKY, recovery_fund: { total_eur: 1_000_000, snapshot_date: null, disclosures: [] } },
    })
    expect(w.find('[data-testid="twin-rrf"]').text()).toContain('EU Recovery Fund: €1.0M received')
  })
})

describe('ProfilePanel — an authority that is also a company', () => {
  const stubs = {
    ContractsPanel: true, CohesionGrantsPanel: true, PocketButton: true, WikidataPanel: true,
    AuthorityTwinSummary: true, AuthorityTwinContracts: true, AuthorityTwinFacts: true,
  }

  function mountProfile(data) {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: false, json: async () => null }))
    return mountWith(ProfilePanel, { symbol: AUTHORITY, gmrId: AUTHORITY, entityKind: 'authority', data }, stubs)
  }

  it('opens on the company side and lists both sides of its contracts', async () => {
    const w = mountProfile({ contract_count: 1, as_company: SWIETELSKY })
    await flushPromises()
    expect(w.findComponent({ name: 'AuthorityTwinSummary' }).props())
      .toMatchObject({ authorityId: AUTHORITY, asCompany: SWIETELSKY, boughtCount: 1 })
    expect(w.findComponent({ name: 'AuthorityTwinContracts' }).exists()).toBe(true)
    expect(w.findComponent({ name: 'AuthorityTwinFacts' }).exists()).toBe(true)
    expect(w.findComponent({ name: 'ContractsPanel' }).exists()).toBe(false)
    // The cohesion grants of its company records.
    expect(w.findComponent({ name: 'CohesionGrantsPanel' }).props('gmrId')).toBe(TWIN)
    // The summary comes before the contracts.
    const html = w.html()
    expect(html.indexOf('authority-twin-summary-stub')).toBeLessThan(html.indexOf('authority-twin-contracts-stub'))
  })

  it('leaves an ordinary authority as it was', async () => {
    const w = mountProfile({ contract_count: 3, as_company: null })
    await flushPromises()
    expect(w.findComponent({ name: 'AuthorityTwinSummary' }).exists()).toBe(false)
    expect(w.findComponent({ name: 'ContractsPanel' }).props('entityKind')).toBe('authority')
    expect(w.findComponent({ name: 'CohesionGrantsPanel' }).exists()).toBe(false)
  })
})
