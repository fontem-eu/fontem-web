/**
 * A company's Ownership tab, from fontem-api GET /companies/:id/ownership
 * (fontem-api #777): owners and holdings (companies and people), directors
 * and board seats, GLEIF's group, AMF's declared changes and the sources.
 * The fixture is that endpoint's shape for Christian Dior, with a Latvian
 * shareholder and a former board member added.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { mount, flushPromises } from '@vue/test-utils'
import { createRouter, createMemoryHistory } from 'vue-router'
import { makeTestI18n } from './helpers/i18n.js'

vi.mock('../../src/api/companies.js', () => ({ getCompanyOwnership: vi.fn() }))

import * as api from '../../src/api/companies.js'
import OwnershipPanel from '../../src/components/OwnershipPanel.vue'
import { ApiError } from '../../src/api/apiError.js'

const AGACHE = { kind: 'company', id: 'agache', name: 'AGACHE', country: 'FRA' }
const MARTINS = { kind: 'person', id: 'p-1', name: 'Mārtiņš Balodis', country: 'LVA' }
const SEMYRHAMIS = { kind: 'company', id: 'semy', name: 'Semyrhamis', country: 'FRA' }
const EMPTY = { total: 0, items: [] }

const DIOR = {
  gmr_id: 'dior', name: 'CHRISTIAN DIOR', country: 'FRA', records: ['dior'],
  owners: {
    total: 3,
    items: [
      { party: AGACHE, via: 'dior', stake: {
        pct_capital: 96.65, pct_votes: 97.76, shares: 174_000_000, as_of: '2026-11-26',
        current: true, source_dataset: 'amf-bdif', notice: '226C2001' } },
      { party: MARTINS, via: 'dior', stake: {
        pct_capital: null, shares: 600, shares_value: '600', shares_currency: 'EUR',
        valid_from: '2016-02-03', current: true, source_dataset: 'lv_business_register' } },
      { party: SEMYRHAMIS, via: 'dior', stake: {
        pct_capital: 0, pct_votes: 0, as_of: '2017-07-04', current: false,
        source_dataset: 'amf-bdif' } },
    ],
  },
  holdings: { total: 1, items: [
    { party: { kind: 'company', id: 'lvmh', name: 'LVMH', country: 'FRA' }, via: 'dior',
      stake: { pct_capital: 42.48, pct_votes: 56.38, as_of: '2026-11-26', current: true,
        source_dataset: 'amf-bdif' } },
  ] },
  directors: { total: 2, items: [
    { party: MARTINS, via: 'dior', seat: { role: 'BOARD_MEMBER', valid_from: '2020-07-13',
      valid_to: null, current: true, source_dataset: 'lv_business_register' } },
    { party: { kind: 'person', id: 'p-2', name: 'Anna Ozola', country: 'LVA' }, via: 'dior',
      seat: { role: 'BOARD_MEMBER', valid_from: '2010-01-01', valid_to: '2019-12-31',
        current: false, source_dataset: 'lv_business_register' } },
  ] },
  board_seats: EMPTY,
  group: {
    parents: [{ party: AGACHE, consolidation_type: 'direct' }],
    subsidiaries: { total: 0, items: [] },
  },
  declared_changes: [
    { dataset: 'amf-bdif', notice: '226C2001', date: '2026-11-20', kind: 'crossing',
      title: 'CHRISTIAN DIOR', declarant: 'Agache', holder: 'Agache', direction: 'up',
      thresholds: [95], applies_to: 'capital', pct_capital: 96.65, pct_votes: 97.76,
      shares: 174_000_000, votes: null,
      url: 'https://bdif.amf-france.org/back/api/v1/documents/2026/226C2001/abc.pdf' },
  ],
  sources: [
    { name: 'AMF, threshold-crossing notices (BDIF)', url: 'https://bdif.amf-france.org/' },
    { name: 'GLEIF Level 2: who owns whom', url: 'https://www.gleif.org/' },
  ],
}

beforeEach(() => { vi.clearAllMocks(); api.getCompanyOwnership.mockResolvedValue(DIOR) })

async function mountPanel(gmrId = 'dior') {
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [
      { path: '/company/:gmr_id', component: { template: '<div />' } },
      { path: '/person/:gmrId', component: { template: '<div />' } },
      { path: '/authority/:authority_id', component: { template: '<div />' } },
      { path: '/', component: { template: '<div />' } },
    ],
  })
  await router.push('/')
  await router.isReady()
  const wrapper = mount(OwnershipPanel, {
    props: { gmrId },
    global: { plugins: [router, makeTestI18n()] },
  })
  await flushPromises()
  return wrapper
}

describe('OwnershipPanel', () => {
  it('asks for the company by its gmr_id', async () => {
    await mountPanel()
    expect(api.getCompanyOwnership).toHaveBeenCalledWith('dior')
  })

  it('lists current owners with their stake, date and source; people link to their page', async () => {
    const w = await mountPanel()
    const rows = w.findAll('[data-testid="ownership-owners-row"]')
    expect(rows).toHaveLength(2)                      // the former owner is folded away
    expect(rows[0].find('a').attributes('href')).toBe('/company/agache')
    expect(rows[0].text()).toContain('96.65% of capital')
    expect(rows[0].text()).toContain('as of 2026-11-26')
    expect(rows[0].text()).toContain('AMF declaration')
    expect(rows[1].find('a').attributes('href')).toBe('/person/p-1')
    expect(rows[1].text()).toContain('600 shares')
    expect(rows[1].text()).toContain('since 2016-02-03')
    expect(rows[1].text()).toContain('Latvian register')
  })

  it('shows former owners only on request, dimmed and marked', async () => {
    const w = await mountPanel()
    const toggle = w.find('[data-testid="ownership-owners-former-toggle"]')
    expect(toggle.text()).toContain('Show former (1)')
    await toggle.trigger('click')
    const rows = w.findAll('[data-testid="ownership-owners-row"]')
    expect(rows).toHaveLength(3)
    expect(rows[2].classes()).toContain('own-row--former')
    expect(rows[2].text()).toContain('(former)')
  })

  it('lists holdings, directors (former folded) and the GLEIF group', async () => {
    const w = await mountPanel()
    expect(w.find('[data-testid="ownership-holdings-row"]').text()).toContain('LVMH')
    const directors = w.findAll('[data-testid="ownership-directors-row"]')
    expect(directors).toHaveLength(1)
    expect(directors[0].find('a').attributes('href')).toBe('/person/p-1')
    expect(directors[0].text()).toContain('BOARD_MEMBER')
    const parent = w.find('[data-testid="ownership-parent"]')
    expect(parent.text()).toContain('AGACHE')
    expect(parent.text()).toContain('direct')
  })

  it('lists the declared changes with the direction and a link to the notice', async () => {
    const w = await mountPanel()
    const row = w.find('[data-testid="ownership-declared-row"]')
    expect(row.text()).toContain('2026-11-20')
    expect(row.text()).toContain('↑')
    expect(row.text()).toContain('95%')
    const link = row.find('a')
    expect(link.attributes('href')).toBe(DIOR.declared_changes[0].url)
    expect(link.text()).toBe('226C2001')
  })

  it("names INPI's register, whose partners and officers come without a share or a date", async () => {
    const party = { kind: 'person', id: 'p-9', name: 'Anne Roux', country: null }
    const role = 'Gérant et associé indéfiniment responsable'
    api.getCompanyOwnership.mockResolvedValue({ ...DIOR,
      owners: { total: 1, items: [{ party, via: 'dior', stake: { role, current: true, source_dataset: 'inpi-rne' } }] },
      directors: { total: 1, items: [{ party, via: 'dior', seat: { role, current: true, source_dataset: 'inpi-rne' } }] } })
    const w = await mountPanel()
    for (const list of ['owners', 'directors']) {
      const row = w.find(`[data-testid="ownership-${list}-row"]`)
      expect(row.text()).toContain('French register (INPI)')
      expect(row.text()).not.toMatch(/NaN|null|undefined|%/)
    }
  })

  it('hides empty sections and names the sources', async () => {
    const w = await mountPanel()
    expect(w.find('[data-testid="ownership-board_seats"]').exists()).toBe(false)
    expect(w.find('[data-testid="ownership-subsidiary"]').exists()).toBe(false)
    expect(w.find('[data-testid="ownership-sources"]').text()).toContain('AMF, threshold-crossing notices')
  })

  it('shows the first 50 subsidiaries, then all on request', async () => {
    const subs = Array.from({ length: 60 }, (_, i) => ({
      party: { kind: 'company', id: `s-${i}`, name: `Sub ${i}`, country: 'FRA' },
      consolidation_type: 'direct',
    }))
    api.getCompanyOwnership.mockResolvedValue({
      ...DIOR, group: { parents: [], subsidiaries: { total: 60, items: subs } },
    })
    const w = await mountPanel()
    expect(w.findAll('[data-testid="ownership-subsidiary"]')).toHaveLength(50)
    await w.find('[data-testid="ownership-subsidiaries-all"]').trigger('click')
    expect(w.findAll('[data-testid="ownership-subsidiary"]')).toHaveLength(60)
  })

  it('says so when nothing is known, or when the company is unknown', async () => {
    api.getCompanyOwnership.mockResolvedValue({
      ...DIOR, owners: EMPTY, holdings: EMPTY, directors: EMPTY, board_seats: EMPTY,
      group: { parents: [], subsidiaries: EMPTY }, declared_changes: [], sources: [],
    })
    expect((await mountPanel()).find('[data-testid="ownership-empty"]').exists()).toBe(true)

    api.getCompanyOwnership.mockRejectedValue(new ApiError(404, 'no such company'))
    expect((await mountPanel('nobody')).find('[data-testid="ownership-empty"]').exists()).toBe(true)
  })

  it('reports a failed load', async () => {
    api.getCompanyOwnership.mockRejectedValue(new ApiError(503, 'down'))
    const w = await mountPanel()
    expect(w.find('[data-testid="ownership-error"]').exists()).toBe(true)
  })
})
