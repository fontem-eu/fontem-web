/**
 * What the registers and the notices say a company is, from fontem-api
 * GET /companies/:id/facts. The fixture is that endpoint's shape for Carbios
 * (GLEIF's record, INPI's and a notice record), with a second register number,
 * a head office elsewhere and many towns added.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { mount, flushPromises } from '@vue/test-utils'
import { makeTestI18n } from './helpers/i18n.js'

vi.mock('../../src/api/entities.js', () => ({ getCompanyFacts: vi.fn() }))

import * as api from '../../src/api/entities.js'
import CompanyFacts from '../../src/components/profile/CompanyFacts.vue'
import { ApiError } from '../../src/api/apiError.js'

const SIRENE = {
  code: 'RA000189', name: 'Register of Companies (Sirene)', local_name: 'Sirene',
  organisation: 'National Institute of Statistics and Economic Studies',
  local_organisation: 'Institut National de la Statistique et des Études Économiques',
  country: 'FR', website: 'https://annuaire-entreprises.data.gouv.fr/',
}
const TOWNS = Array.from({ length: 11 }, (_, i) => `Town ${i + 1}`)

const CARBIOS = {
  gmr_id: 'carbios', name: 'CARBIOS', records: 3, person: false, countries: ['FRA'],
  identifiers: {
    lei: ['969500M2RCIWO4NO5F08'], former_leis: ['OLDLEI000000000000000'], vat: ['FR12531530228'],
    cik: ['0000320193'],
    registrations: [{ number: '531530228', register: SIRENE }, { number: 'B 531 530 228', register: null }],
  },
  legal: {
    legal_forms: [{ code: 'K65D', name: "SA à conseil d'administration (s.a.i.)", abbr: 'SA', country: 'FR' },
      { code: '8888', name: null, abbr: null, country: null }],
    jurisdictions: ['FR', 'US-DE'], kinds: ['GENERAL', 'BRANCH'], lei_status: ['LAPSED', 'SOMETHING_NEW'],
    active: [true], founded: ['2011-03-11'], struck_off: ['2024-12-31'],
  },
  activity: { codes: ['72.11Z'], share_capital: [{ amount: 11833941, currency: 'EUR' }], size: ['PME'], nuts: [] },
  addresses: [
    { kind: 'legal', street: '8 RUE DE LA GROLIERE', postal_code: '63100', city: 'CLERMONT-FERRAND',
      region: 'FR-63', country: 'FRA' },
    { kind: 'hq', street: '1 Main St', postal_code: null, city: 'Dover', region: null, country: 'USA' },
  ],
  names: ['Carbios S.A.'],
  notices: {
    cities: TOWNS, postal_codes: ['63100'], nuts: ['FRK24'], sizes: ['sme'], email_domains: ['carbios.com'],
    websites: ['carbios.com'], listed: true, owner_countries: ['FRA'],
  },
  sources: [{ name: 'LEI data, Level 1 (who is who), GLEIF concatenated file', url: 'https://www.gleif.org/' }],
}

beforeEach(() => { vi.clearAllMocks(); api.getCompanyFacts.mockResolvedValue(CARBIOS) })

async function mountFacts(gmrId = 'carbios') {
  const wrapper = mount(CompanyFacts, { props: { gmrId }, global: { plugins: [makeTestI18n()] } })
  await flushPromises()
  return wrapper
}
const fact = (w, key) => w.find(`[data-testid="company-fact-${key}"]`)

describe('CompanyFacts', () => {
  it('asks for the company by its gmr_id', async () => {
    await mountFacts()
    expect(api.getCompanyFacts).toHaveBeenCalledWith('carbios')
  })

  it('links each identifier to where it can be checked', async () => {
    const w = await mountFacts()
    expect(fact(w, 'lei').find('a').attributes('href')).toBe('https://search.gleif.org/#/record/969500M2RCIWO4NO5F08')
    expect(fact(w, 'former_leis').text()).toContain('OLDLEI000000000000000')
    const reg = fact(w, 'registration')
    expect(reg.text()).toContain('531530228 · Sirene')
    expect(reg.find('a').attributes('href')).toBe(SIRENE.website)
    expect(reg.find('a').attributes('title')).toBe(SIRENE.local_organisation)
    expect(reg.text()).toContain('B 531 530 228')
    expect(fact(w, 'vat').text()).toBe('FR12531530228')
    expect(fact(w, 'cik').find('a').attributes('href')).toContain('CIK=0000320193')
  })

  it('names the legal form, kind, status and dates', async () => {
    const w = await mountFacts()
    expect(fact(w, 'legal_form').text()).toContain("SA à conseil d'administration (s.a.i.) (SA)")
    expect(fact(w, 'legal_form').text()).toContain("Other (no code in GLEIF's list)")
    expect(fact(w, 'jurisdiction').text()).toBe('France; United States (US-DE)')
    expect(fact(w, 'kind').text()).toBe('Branch')                 // GENERAL says nothing
    expect(fact(w, 'status').text()).toBe('Active')
    expect(fact(w, 'struck_off').text()).toBe('Dec 31, 2024')
    expect(fact(w, 'lei_status').text()).toBe('lapsed (not renewed); SOMETHING_NEW')
    expect(fact(w, 'founded').text()).toBe('Mar 11, 2011')
    expect(fact(w, 'activity_code').text()).toBe('72.11Z')
    expect(fact(w, 'share_capital').text()).toBe('€11,833,941.00')
    expect(fact(w, 'size').text()).toBe('SME (PME)')
    expect(fact(w, 'nuts').exists()).toBe(false)
  })

  it('lists each address and the other names', async () => {
    const w = await mountFacts()
    expect(fact(w, 'address-0').text()).toBe('8 RUE DE LA GROLIERE, 63100 CLERMONT-FERRAND, FR-63, France')
    expect(fact(w, 'address-1').text()).toBe('1 Main St, Dover, United States')
    const labels = w.findAll('dt').map((d) => d.text())
    expect(labels).toContain('Address')
    expect(labels).toContain('Headquarters')
    expect(fact(w, 'names').text()).toBe('Carbios S.A.')
  })

  it('says what the notices give, folding long lists', async () => {
    const w = await mountFacts()
    expect(w.text()).toContain('What its tender notices say')
    const towns = fact(w, 'notice-cities')
    expect(towns.text()).toContain('Town 8')
    expect(towns.text()).not.toContain('Town 9')
    await towns.find('button').trigger('click')
    expect(fact(w, 'notice-cities').text()).toContain('Town 11')
    expect(fact(w, 'notice-cities').find('button').text()).toBe('fewer')
    const site = fact(w, 'notice-websites').find('a')
    expect(site.attributes('href')).toBe('https://carbios.com')
    expect(site.attributes('rel')).toContain('nofollow')
    expect(fact(w, 'notice-listed').text()).toBe('yes')
    expect(fact(w, 'notice-owner_countries').text()).toBe('France')
    expect(fact(w, 'notice-sizes').text()).toBe('SME')
  })

  it('says how many records it read, and from where', async () => {
    const w = await mountFacts()
    expect(w.text()).toContain('Read from 3 records of this company.')
    expect(w.find('.cf-note a').attributes('href')).toBe('https://www.gleif.org/')
  })

  it('reads mixed statuses and a sole trader without a street', async () => {
    api.getCompanyFacts.mockResolvedValue({
      ...CARBIOS, records: 1, person: true,
      legal: { ...CARBIOS.legal, active: [true, false], kinds: ['NATURAL_PERSON'] },
      addresses: [{ kind: 'legal', street: null, postal_code: null, city: 'Porto', region: null, country: 'PRT' }],
      notices: { cities: [], postal_codes: [], nuts: [], sizes: [], email_domains: [], websites: [], listed: null, owner_countries: [] },
      sources: [],
    })
    const w = await mountFacts()
    expect(fact(w, 'status').text()).toBe('Active in some records, inactive in others')
    expect(fact(w, 'kind').text()).toBe('Natural person')
    expect(fact(w, 'address-0').text()).toBe('Porto, Portugal')
    expect(w.find('[data-testid="company-facts-notices"]').exists()).toBe(false)
    expect(w.text()).not.toContain('records of this company')
  })

  it('shows nothing when nothing is known, the company is unknown or the read fails', async () => {
    api.getCompanyFacts.mockResolvedValue({
      ...CARBIOS, identifiers: {}, legal: {}, activity: {}, addresses: [], names: [], notices: {},
    })
    expect((await mountFacts()).find('[data-testid="company-facts"]').exists()).toBe(false)
    api.getCompanyFacts.mockRejectedValue(new ApiError(404, 'no such company'))
    expect((await mountFacts()).find('[data-testid="company-facts"]').exists()).toBe(false)
    api.getCompanyFacts.mockRejectedValue(new ApiError(503, 'down'))
    expect((await mountFacts()).find('[data-testid="company-facts"]').exists()).toBe(false)
  })

  it('loads again for another company', async () => {
    const w = await mountFacts()
    await w.setProps({ gmrId: 'other' })
    await flushPromises()
    expect(api.getCompanyFacts).toHaveBeenLastCalledWith('other')
  })
})
