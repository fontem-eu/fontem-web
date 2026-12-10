/**
 * The person page: someone a national company register names, with the
 * companies they sit on the board of or own shares in (Zucman Z2, the
 * owner's decision of 2026-11-25).
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { mount, flushPromises } from '@vue/test-utils'
import { createRouter, createMemoryHistory } from 'vue-router'
import { makeTestI18n } from './helpers/i18n.js'

vi.mock('../../src/api/persons.js', () => ({ getPerson: vi.fn() }))

import * as api from '../../src/api/persons.js'
import PersonView from '../../src/views/PersonView.vue'
import { ApiError } from '../../src/api/apiError.js'

const MARTINS = {
  person: {
    gmr_id: 'p-1', name: 'Mārtiņš Balodis', first_name: 'Mārtiņš', last_name: 'Balodis',
    nationality: 'LVA', country: 'LVA', source_dataset: 'lv_business_register',
    // never shown, even if a server ever sent it
    id_number: '270389-*****',
  },
  roles: [
    { kind: 'director', gmr_id: 'c-1', company_name: 'SIA Rīgas Koki', country: 'LVA',
      role: 'BOARD_MEMBER', start_date: '2016-01-21', end_date: null, current: true },
    { kind: 'director', gmr_id: 'c-2', company_name: 'AS Vecā Firma', country: 'LVA',
      role: 'BOARD_MEMBER', start_date: '2009-03-01', end_date: '2014-06-30', current: false },
    { kind: 'owner', gmr_id: 'c-1', company_name: 'SIA Rīgas Koki', country: 'LVA',
      shares_count: 600, shares_currency: 'EUR', start_date: '2019-05-02', end_date: null,
      current: true, source_dataset: 'lv_business_register' },
  ],
}

beforeEach(() => { vi.clearAllMocks(); api.getPerson.mockResolvedValue(MARTINS) })
afterEach(() => vi.restoreAllMocks())

async function mountView(id = 'p-1') {
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [
      { path: '/person/:gmrId', component: PersonView },
      { path: '/company/:gmr_id', component: { template: '<div />' } },
    ],
  })
  await router.push(`/person/${id}`)
  await router.isReady()
  const wrapper = mount(PersonView, { global: { plugins: [router, makeTestI18n()] } })
  await flushPromises()
  return wrapper
}

describe('PersonView', () => {
  it('names the person and asks for them by id', async () => {
    const w = await mountView()
    expect(api.getPerson).toHaveBeenCalledWith('p-1')
    expect(w.find('[data-testid="person-name"]').text()).toBe('Mārtiņš Balodis')
  })

  it('lists the board seats and the shareholdings, each opening the company', async () => {
    const w = await mountView()
    const seats = w.findAll('[data-testid="person-board-seat"]')
    const stakes = w.findAll('[data-testid="person-shareholding"]')
    expect(seats).toHaveLength(2)
    expect(stakes).toHaveLength(1)
    expect(seats[0].find('a').attributes('href')).toBe('/company/c-1')
    expect(stakes[0].text()).toContain('600')
  })

  it('marks a seat the register says has ended', async () => {
    const w = await mountView()
    const seats = w.findAll('[data-testid="person-board-seat"]')
    expect(seats[1].find('[data-testid="person-former"]').exists()).toBe(true)
    expect(seats[0].find('[data-testid="person-former"]').exists()).toBe(false)
  })

  it('shows a declared stake by its percentages and date, and names each source', async () => {
    api.getPerson.mockResolvedValue({
      person: { gmr_id: 'p-9', name: 'Bernard Arnault', source_dataset: 'amf-bdif' },
      roles: [{ kind: 'owner', gmr_id: 'lvmh', company_name: 'LVMH', pct_capital: 0.3,
        pct_votes: 0.2, shares: 1_500_000, as_of: '2026-11-26', current: true,
        source_dataset: 'amf-bdif' }],
    })
    const w = await mountView('p-9')
    const stake = w.find('[data-testid="person-shareholding"]')
    expect(stake.text()).toContain('0.3% of capital')
    expect(stake.text()).toContain('0.2% of votes')
    expect(stake.text()).toContain('as of 2026-11-26')
    expect(stake.find('[data-testid="person-stake-source"]').text()).toBe('AMF declaration')
    expect(w.find('[data-testid="person-fact-register"]').text()).toBe('AMF declaration')
  })

  it('names the register a shareholding comes from', async () => {
    const w = await mountView()
    expect(w.find('[data-testid="person-stake-source"]').text()).toBe('Latvian register')
  })

  it('never shows a personal identifier', async () => {
    const w = await mountView()
    expect(w.text()).not.toContain('270389')
  })

  it('says so when there is no such person', async () => {
    api.getPerson.mockRejectedValue(new ApiError(404, '{"detail":"no such person"}'))
    const w = await mountView('nobody')
    expect(w.find('[data-testid="person-not-found"]').exists()).toBe(true)
  })
})
