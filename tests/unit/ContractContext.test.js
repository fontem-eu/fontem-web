import { describe, it, expect, vi, afterEach } from 'vitest'
import { mount, flushPromises } from '@vue/test-utils'
import { createRouter, createMemoryHistory } from 'vue-router'
import { makeTestI18n } from './helpers/i18n.js'
import ContractContext from '../../src/components/ContractContext.vue'

const mockFetch = vi.fn()
vi.stubGlobal('fetch', mockFetch)
afterEach(() => { mockFetch.mockReset() })

// 024281-2014 as prod answered on 2026-12-25 (trimmed).
const CONTEXT = {
  ted_notice_id: '024281-2014', contract_key: '024281-2014',
  cpv: { code: '09300000', division: '09' },
  buyer: { authority_id: 'a1', name: 'Częstochowa University of Technology' },
  supplier: {
    gmr_id: 'c1', name: 'PGE Obrót S.A.', country: 'POL', contracts: 1210, value_eur: 2.5e8, buyers: 444,
    top_buyers: [{ authority_id: 'b1', name: 'Grodzisk Mazowiecki Commune', contracts: 12, value_eur: 18_343_253.51 }],
  },
  pair: {
    contracts: 2, value_eur: 1_004_322.91, first: '2015-12-26', last: '2020-02-10',
    items: [{ ted_notice_id: '064209-2020', contract_key: '064209-2020', award_date: '2020-02-10',
      value_eur: 599_609.36, title: 'Dostawa energii elektrycznej' }],
  },
  sector: {
    contracts: 14, value_eur: 3_200_000, suppliers: 4,
    items: [{ ted_notice_id: null, contract_key: 'base-pt:1', award_date: '2021-03-01', value_eur: null,
      title: 'Gas fuel', supplier: { gmr_id: 'c2', name: 'PGNiG Obrót Detaliczny' } }],
  },
}

const answer = (body, status = 200) => ({ ok: status < 400, status, json: async () => body })

async function mountWith(contractKey = '024281-2014') {
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [{ path: '/:p(.*)*', component: { template: '<div />' } }],
  })
  router.push('/')
  await router.isReady()
  const wrapper = mount(ContractContext, {
    props: { contractKey },
    global: { plugins: [makeTestI18n(), router] },
  })
  await flushPromises()
  return wrapper
}

describe('ContractContext — the contract among the others', () => {
  it('asks the context endpoint for the contract the page was reached by', async () => {
    mockFetch.mockResolvedValueOnce(answer(CONTEXT))
    await mountWith('base-pt:7')
    expect(mockFetch.mock.calls[0][0]).toContain('/api/contracts/base-pt%3A7/context')
  })

  it('shows the pair, the supplier and the sector, linked', async () => {
    mockFetch.mockResolvedValueOnce(answer(CONTEXT))
    const w = await mountWith()
    const pair = w.find('[data-testid="context-pair"]')
    expect(pair.text()).toContain('Częstochowa University of Technology and PGE Obrót S.A.')
    expect(pair.text()).toContain('Other contracts between them')
    expect(pair.text()).toContain('2015-12-26 – 2020-02-10')
    expect(pair.find('a').attributes('href')).toBe('/contract/064209-2020')

    const supplier = w.find('[data-testid="context-supplier"]')
    expect(supplier.text()).toContain('Public contracts won by PGE Obrót S.A.')
    expect(supplier.text()).toContain('1210')
    expect(supplier.text()).toContain('444')
    expect(supplier.find('[data-testid="context-top-buyers"] a').attributes('href')).toBe('/authority/b1')

    const sector = w.find('[data-testid="context-sector"]')
    expect(sector.text()).toContain('Other contracts from Częstochowa University of Technology in CPV division 09')
    const links = sector.findAll('a').map((a) => a.attributes('href'))
    expect(links).toEqual(['/contract/base-pt%3A1', '/company/c2'])
  })

  it('says when there is nothing else between the pair or in the sector', async () => {
    mockFetch.mockResolvedValueOnce(answer({
      ...CONTEXT,
      pair: { contracts: 0, value_eur: 0, first: null, last: null, items: [] },
      sector: { contracts: 0, value_eur: 0, suppliers: 0, items: [] },
    }))
    const w = await mountWith()
    expect(w.find('[data-testid="context-pair-none"]').text())
      .toBe('No other contract between this buyer and this supplier is on record.')
    expect(w.find('[data-testid="context-sector-none"]').exists()).toBe(true)
  })

  it('has no supplier sections for a contract that names no supplier', async () => {
    mockFetch.mockResolvedValueOnce(answer({ ...CONTEXT, supplier: null }))
    const w = await mountWith()
    expect(w.find('[data-testid="context-pair"]').exists()).toBe(false)
    expect(w.find('[data-testid="context-supplier"]').exists()).toBe(false)
    expect(w.find('[data-testid="context-sector"]').exists()).toBe(true)
  })

  it('shows nothing when the endpoint does not answer', async () => {
    mockFetch.mockResolvedValueOnce(answer({ detail: 'Contract not found' }, 404))
    expect((await mountWith()).find('[data-testid="contract-context"]').exists()).toBe(false)
    mockFetch.mockRejectedValueOnce(new Error('offline'))
    expect((await mountWith()).find('[data-testid="contract-context"]').exists()).toBe(false)
  })

  it('reads another contract when the page moves to it', async () => {
    mockFetch.mockResolvedValue(answer(CONTEXT))
    const w = await mountWith('1-2020')
    await w.setProps({ contractKey: '2-2020' })
    await flushPromises()
    expect(mockFetch.mock.calls.map((c) => c[0].split('?')[0]))
      .toEqual(['/api/contracts/1-2020/context', '/api/contracts/2-2020/context'])
  })
})
