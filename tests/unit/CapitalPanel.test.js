/**
 * A listed company's capital from its filings, from fontem-api
 * GET /companies/:id/capital: shares and voting rights by date, the owners'
 * tables of its annual reports, and its buybacks. The fixture is that
 * endpoint's shape, trimmed from Ipsen's, with a family group added.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { mount, flushPromises } from '@vue/test-utils'
import { makeTestI18n } from './helpers/i18n.js'

vi.mock('../../src/api/companies.js', () => ({ getCompanyCapital: vi.fn() }))

import * as api from '../../src/api/companies.js'
import CapitalPanel from '../../src/components/profile/CapitalPanel.vue'
import { ApiError } from '../../src/api/apiError.js'

const PDF = 'https://echanges.dila.gouv.fr/OPENDATA/AMF/'
const row = (name, extra = {}) => ({
  name, kind: 'holder', party: null, group: null, shares: 100, pct_capital: null, votes: null,
  pct_votes: null, votes_net: null, pct_votes_net: null, consistent: true, ...extra,
})

const IPSEN = {
  gmr_id: 'ipsen', name: 'IPSEN',
  share_counts: [
    { date: '2026-11-30', shares: 83814526, votes_gross: 132075442, votes_net: 130696243, votes: null,
      without_votes: null, consistent: true, url: `${PDF}MKW/2026/12/a.pdf#page=1` },
    { date: '2026-10-31', shares: 83814526, votes_gross: null, votes_net: null, votes: 132059377,
      without_votes: null, consistent: true, url: null },
  ],
  owners_tables: [
    { date: '2025-12-31', year_only: false, total_shares: 1000, checks_hold: false,
      url: `${PDF}MAN/2026/04/r.pdf#page=12`, rows: [
        row('Famille Dupont', { kind: 'group', party: 'family', pct_capital: 55, pct_votes: 60 }),
        row('Jean Dupont', { group: 'Famille Dupont', party: 'person', pct_capital: 10,
          pct_votes: null, pct_votes_net: 12 }),
        row('Public', { kind: 'public', pct_capital: 40 }),
        row('Autodétention', { kind: 'treasury', pct_capital: 5 }),
      ] },
    { date: '2010-12-31', year_only: true, total_shares: null, checks_hold: true, url: null,
      rows: [row('Mayroy', { pct_capital: 68.12, pct_votes: 81.41 })] },
  ],
  buybacks: {
    programmes: [{ meeting: '2026-05-20', max_percent: 10, max_shares: 8000000, max_price: 180,
      max_amount: null, months: 18, held_shares: null, held_percent: null, url: `${PDF}BRP/p.pdf#page=2` }],
    positions: [{ date: '2026-06-30', shares: 12000, cash: 2500000.5, currency: 'EUR',
      url: `${PDF}ECO/l.pdf#page=1` }],
    periods: [{ start: '2026-01-01', end: '2026-06-30', currency: 'EUR',
      bought: { shares: 83572, amount: 1542056, trades: 862 },
      sold: { shares: 97665, amount: null, trades: null }, url: `${PDF}ECO/l.pdf#page=1` }],
    monthly: [
      { month: '2026-11', side: 'buy', shares: 20000, amount: 3000000, days: 12, average_price: 150 },
      { month: '2026-11', side: 'unknown', shares: 10, amount: null, days: 1, average_price: null },
    ],
  },
  sources: [{ name: "Info-financière: flux d'informations réglementées",
    url: 'https://www.data.gouv.fr/fr/datasets/info-financiere/' }],
}

beforeEach(() => { vi.clearAllMocks(); api.getCompanyCapital.mockResolvedValue(IPSEN) })

async function mountPanel(gmrId = 'ipsen') {
  const wrapper = mount(CapitalPanel, {
    props: { gmrId },
    global: { plugins: [makeTestI18n()] },
  })
  await flushPromises()
  return wrapper
}

describe('CapitalPanel', () => {
  it('asks for the company by its gmr_id and reports how much it found', async () => {
    const w = await mountPanel()
    expect(api.getCompanyCapital).toHaveBeenCalledWith('ipsen')
    expect(w.emitted('count')[0]).toEqual([2 + 2 + 1 + 1 + 1 + 2])
  })

  it('lists shares and voting rights by date, each linking to its notice', async () => {
    const w = await mountPanel()
    const rows = w.findAll('[data-testid="capital-shares-row"]')
    expect(rows).toHaveLength(2)
    expect(rows[0].text()).toContain('83,814,526')
    expect(rows[0].text()).toContain('132,075,442')
    expect(rows[0].text()).toContain('130,696,243')
    expect(rows[0].find('a').attributes('href')).toBe(IPSEN.share_counts[0].url)
    expect(rows[1].text()).toContain('132,059,377')     // a count the notice does not qualify
    expect(rows[1].find('a').exists()).toBe(false)
  })

  it('shows the newest owners table, members under their group, people only as text', async () => {
    const w = await mountPanel()
    const rows = w.findAll('[data-testid="capital-owners-row"]')
    expect(rows.map((r) => r.find('td span').text())).toEqual(['Famille Dupont', 'Jean Dupont', 'Public', 'Autodétention'])
    expect(rows[0].text()).toContain('family')
    expect(rows[0].text()).toContain('group')
    expect(rows[0].text()).toContain('55%')
    expect(rows[0].text()).toContain('60%')
    expect(rows[1].classes()).toContain('cap-member')
    expect(rows[1].text()).toContain('person')
    expect(rows[1].text()).toContain('12%')                // exercisable votes when that is all it gives
    expect(rows[2].text()).toContain('public')
    expect(rows[3].text()).toContain('treasury shares')
    expect(w.find('[data-testid="capital-owners"]').findAll('tbody a')).toHaveLength(0)
    expect(w.find('[data-testid="capital-owners-report"]').attributes('href')).toBe(IPSEN.owners_tables[0].url)
    expect(w.find('[data-testid="capital-owners"]').text()).toContain('1,000 shares in all')
    expect(w.find('[data-testid="capital-owners-check"]').exists()).toBe(true)
  })

  it('switches to an older table, which a year alone dates', async () => {
    const w = await mountPanel()
    const dates = w.findAll('[data-testid="capital-owners-date"]')
    expect(dates.map((d) => d.text())).toEqual(['Dec 31, 2025', '2010'])
    expect(dates[0].attributes('aria-pressed')).toBe('true')
    await dates[1].trigger('click')
    const rows = w.findAll('[data-testid="capital-owners-row"]')
    expect(rows).toHaveLength(1)
    expect(rows[0].text()).toContain('Mayroy')
    expect(w.find('[data-testid="capital-owners"]').text()).toContain('As at 2010')
    expect(w.find('[data-testid="capital-owners-check"]').exists()).toBe(false)
    expect(w.find('[data-testid="capital-owners-report"]').exists()).toBe(false)
  })

  it('lists the buyback programmes, the liquidity contract and the trades by month', async () => {
    const w = await mountPanel()
    const programme = w.find('[data-testid="capital-programme-row"]')
    expect(programme.text()).toContain('10%')
    expect(programme.text()).toContain('8,000,000')
    expect(programme.text()).toContain('€180.00')
    expect(programme.text()).toContain('18')
    const balance = w.find('[data-testid="capital-balance"]')
    expect(balance.text()).toContain('12,000 shares')
    expect(balance.text()).toContain('€2,500,000.50')
    const period = w.find('[data-testid="capital-period-row"]')
    expect(period.text()).toContain('83,572 shares · €1,542,056 · 862 trades')
    expect(period.text()).toContain('97,665 shares')
    expect(period.text()).not.toMatch(/null|undefined|NaN/)
    const months = w.findAll('[data-testid="capital-trade-row"]')
    expect(months[0].text()).toContain('bought')
    expect(months[0].text()).toContain('€3,000,000')
    expect(months[0].text()).toContain('€150.00')
    expect(months[1].text()).toContain('not stated')
    expect(w.find('[data-testid="capital-sources"]').text()).toContain('Info-financière')
  })

  it('folds long lists until asked', async () => {
    const many = Array.from({ length: 20 }, (_, i) => ({
      date: `2025-${String((i % 12) + 1).padStart(2, '0')}-${String(i + 1).padStart(2, '0')}`,
      shares: 1000 + i, votes_gross: null, votes_net: null, votes: null, url: null,
    }))
    api.getCompanyCapital.mockResolvedValue({ ...IPSEN, share_counts: many })
    const w = await mountPanel()
    expect(w.findAll('[data-testid="capital-shares-row"]')).toHaveLength(12)
    const toggle = w.find('[data-testid="capital-shares-all"]')
    expect(toggle.text()).toContain('Show all (20)')
    await toggle.trigger('click')
    expect(w.findAll('[data-testid="capital-shares-row"]')).toHaveLength(20)
    await toggle.trigger('click')
    expect(w.findAll('[data-testid="capital-shares-row"]')).toHaveLength(12)
  })

  it('leaves out the parts a company has nothing for', async () => {
    api.getCompanyCapital.mockResolvedValue({
      ...IPSEN, share_counts: [], owners_tables: [],
      buybacks: { programmes: [], positions: [], periods: [], monthly: IPSEN.buybacks.monthly },
    })
    const w = await mountPanel()
    expect(w.find('[data-testid="capital-shares"]').exists()).toBe(false)
    expect(w.find('[data-testid="capital-owners"]').exists()).toBe(false)
    expect(w.find('[data-testid="capital-liquidity"]').exists()).toBe(false)
    expect(w.find('[data-testid="capital-programmes"]').exists()).toBe(false)
    expect(w.find('[data-testid="capital-trades"]').exists()).toBe(true)
  })

  it('emits 0 and shows nothing when nothing is known or the company is unknown', async () => {
    api.getCompanyCapital.mockResolvedValue({
      ...IPSEN, share_counts: [], owners_tables: [],
      buybacks: { programmes: [], positions: [], periods: [], monthly: [] }, sources: [],
    })
    let w = await mountPanel()
    expect(w.emitted('count')[0]).toEqual([0])
    expect(w.find('[data-testid="capital-shares"]').exists()).toBe(false)

    api.getCompanyCapital.mockRejectedValue(new ApiError(404, 'no such company'))
    w = await mountPanel('nobody')
    expect(w.emitted('count')[0]).toEqual([0])
    expect(w.find('[data-testid="capital-error"]').exists()).toBe(false)
  })

  it('reports a failed load', async () => {
    api.getCompanyCapital.mockRejectedValue(new ApiError(503, 'down'))
    const w = await mountPanel()
    expect(w.find('[data-testid="capital-error"]').exists()).toBe(true)
    expect(w.emitted('count')[0]).toEqual([0])
  })

  it('loads again for another company', async () => {
    const w = await mountPanel()
    await w.setProps({ gmrId: 'other' })
    await flushPromises()
    expect(api.getCompanyCapital).toHaveBeenLastCalledWith('other')
  })
})
