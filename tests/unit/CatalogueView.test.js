/**
 * The Catalogue page lays out what /api/catalogue/sources returns: the
 * worldwide and EU-wide sources by theme, then each kind of national source
 * with every member state's instance, or that nothing has been identified
 * there yet.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { mount, flushPromises } from '@vue/test-utils'
import { makeTestI18n } from './helpers/i18n.js'

vi.mock('../../src/api/catalogue.js', () => ({ listCatalogue: vi.fn() }))

import * as api from '../../src/api/catalogue.js'
import CatalogueView from '../../src/views/CatalogueView.vue'

const MEMBERS = ['AUT', 'BEL', 'BGR', 'CYP', 'CZE', 'DEU', 'DNK', 'EST', 'ESP', 'FIN', 'FRA',
  'GRC', 'HRV', 'HUN', 'IRL', 'ITA', 'LTU', 'LUX', 'LVA', 'MLT', 'NLD', 'POL', 'PRT', 'ROU',
  'SWE', 'SVN', 'SVK']

const ANSWER = {
  sources: [
    { source_id: 'eu-ted', name: 'TED Contracts', scope: 'eu', status: 'loaded', theme: 'procurement',
      summary: 'EU tenders.', publisher: 'Publications Office', url: 'https://ted.europa.eu/',
      last_loaded_at: '2026-12-05T06:00:00+00:00' },
    { source_id: 'icij-offshore-leaks', name: 'ICIJ Offshore Leaks Database', scope: 'worldwide',
      status: 'planned', theme: 'corporate', summary: 'Offshore companies.' },
  ],
  categories: [
    { category_id: 'company_register', name: 'National company register',
      description: 'Companies and officers.', theme: 'corporate',
      instances: [
        { source_id: 'fr-company-register', name: 'Registre national des entreprises (RNE)',
          scope: 'national', status: 'planned', country: 'FRA', country_name: 'France',
          publisher: 'INPI', url: 'https://data.inpi.fr/', access: 'API or SFTP' },
        { source_id: 'lv-company-register', name: 'Latvian Register of Enterprises', scope: 'national',
          status: 'loaded', country: 'LVA', country_name: 'Latvia',
          last_loaded_at: '2026-12-05T15:33:18+00:00' },
        { source_id: 'no-shareholder-register', name: 'Shareholder register', scope: 'national',
          status: 'planned', country: 'NOR', country_name: 'Norway' },
      ] },
  ],
  member_states: MEMBERS.map((code) => ({ code, name: code === 'FRA' ? 'France' : code === 'LVA' ? 'Latvia' : code })),
  counts: { loaded: 2, planned: 3 },
}

async function mountView() {
  const w = mount(CatalogueView, {
    global: { plugins: [makeTestI18n()], stubs: { 'router-link': { template: '<a><slot /></a>' } } },
  })
  await flushPromises()
  return w
}

describe('CatalogueView', () => {
  beforeEach(() => { vi.clearAllMocks() })

  it('counts the sources by status in the legend', async () => {
    api.listCatalogue.mockResolvedValue(ANSWER)
    const w = await mountView()
    const legend = w.find('[data-testid="catalogue-legend"]').text()
    expect(legend).toContain('Loaded')
    expect(legend).toContain('2')
    expect(legend).toContain('Restricted')
  })

  it('lists worldwide and EU-wide sources by theme, with their status and last load', async () => {
    api.listCatalogue.mockResolvedValue(ANSWER)
    const w = await mountView()
    const ted = w.find('[data-testid="catalogue-source-eu-ted"]')
    expect(ted.text()).toContain('TED Contracts')
    expect(ted.text()).toContain('Loaded')
    expect(ted.text()).toContain('last loaded 2026-12-05')
    expect(w.find('[data-testid="catalogue-source-icij-offshore-leaks"]').text()).toContain('Planned')
  })

  it('shows every member state for a category, with its instance or that none is known yet', async () => {
    api.listCatalogue.mockResolvedValue(ANSWER)
    const w = await mountView()
    const rows = w.findAll('[data-testid^="catalogue-company_register-"]')
    expect(rows.length).toBe(28) // 27 member states and Norway
    expect(w.find('[data-testid="catalogue-company_register-FRA"]').text()).toContain('Planned')
    expect(w.find('[data-testid="catalogue-company_register-LVA"]').text()).toContain('Loaded')
    expect(w.find('[data-testid="catalogue-company_register-DEU"]').text()).toContain('Nothing identified yet')
    expect(w.find('[data-testid="catalogue-company_register-NOR"]').exists()).toBe(true)
  })

  it('filters the national sources to one country', async () => {
    api.listCatalogue.mockResolvedValue(ANSWER)
    const w = await mountView()
    await w.find('[data-testid="catalogue-country"]').setValue('FRA')
    const rows = w.findAll('[data-testid^="catalogue-company_register-"]')
    expect(rows.map((r) => r.attributes('data-testid'))).toEqual(['catalogue-company_register-FRA'])
  })

  it('says so when the catalogue cannot be loaded', async () => {
    api.listCatalogue.mockRejectedValue(new Error('down'))
    const w = await mountView()
    expect(w.find('[data-testid="catalogue-error"]').exists()).toBe(true)
  })
})
