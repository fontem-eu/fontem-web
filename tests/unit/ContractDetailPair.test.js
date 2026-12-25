import { describe, it, expect, vi, afterEach } from 'vitest'
import { mount, flushPromises } from '@vue/test-utils'
import { createRouter, createMemoryHistory } from 'vue-router'
import { makeTestI18n } from './helpers/i18n.js'
import ContractDetailView from '../../src/views/ContractDetailView.vue'

// A contract published in TED and in Portugal's register (BASE) is one
// contract with one page. The API shows the register's value wherever the
// two disagree and lists each such field with both readings; the page marks
// it with a flag that opens them.
const mockFetch = vi.fn()
vi.stubGlobal('fetch', mockFetch)
afterEach(() => { mockFetch.mockReset() })

async function mountAt(id, body) {
  mockFetch.mockResolvedValue({ ok: true, json: async () => body })
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [
      { path: '/contract/:noticeId', component: ContractDetailView },
      { path: '/spending', component: { template: '<div />' } },
      { path: '/company/:gmr_id', component: { template: '<div />' } },
      { path: '/authority/:authority_id', component: { template: '<div />' } },
    ],
  })
  router.push(`/contract/${encodeURIComponent(id)}`)
  await router.isReady()
  const wrapper = mount(ContractDetailView, {
    global: { plugins: [makeTestI18n(), router], stubs: { ThemeToggle: true } },
  })
  await flushPromises()
  return { wrapper, router }
}

const REGISTER = {
  source: 'base-pt', signed_date: '2024-02-10', legal_basis: 'Artigo 20.º do CCP',
  notice_publication_date: '2023-12-01', submission_deadline: '2023-12-31', submission_days: 30,
  modification_count: 2, current_value: 1200, documents_url: 'https://example.invalid/pecas',
  source_url: 'https://www.base.gov.pt/Base4/pt/detalhe/?type=contratos&id=11486932',
}
const LOT = {
  contract_key: 'base-pt:11486932', source_url: REGISTER.source_url, title: 'Lavandaria',
  lot_title: 'Lote 1 - Lavandaria', value_eur: 1000, signed_date: '2024-02-10',
  tenders_received: 4, winners: [{ gmr_id: 'g-meo', name: 'Meo, SA' }],
}

// The pair as the API answers for either of its ids: the TED contract's
// page, the register's readings laid over it.
const pair = (over = {}) => ({
  ted_notice_id: '069439-2024', contract_key: 'proc-1', source: null,
  sources: ['ted', 'base-pt'], title: 'Lavandaria', value_eur: 1000,
  procedure_type: 'open', cpv_main: '98310000',
  integrity: { procedure_type: 'open', tenders_received: 4, award_criterion_type: 'meat' },
  authority: { authority_id: 'a-1', name: 'Câmara Municipal de Sintra' },
  contractor: { gmr_id: 'g-meo', name: 'Meo, SA' },
  winners: [{ gmr_id: 'g-meo', name: 'Meo, SA' }, { gmr_id: 'g-bmwt', name: 'BMWT, Lda' }],
  register: REGISTER, lots: [LOT], conflicts: [],
  ...over,
})

const DISPUTED = [
  { field: 'value_eur', ted: 1000000, base: 1000, difference_pct: -99.9 },
  { field: 'winners', ted: ['MEO, S.A.'], base: ['BMWT, Lda', 'Meo, SA'] },
  { field: 'tenders_received', ted: 1, base: 4 },
  { field: 'procedure_type', ted: 'restricted', base: ['open'] },
]

describe('ContractDetailView — one contract, two publications', () => {
  it('shows the register value where the two disagree, flagged, and TED value on request', async () => {
    const { wrapper } = await mountAt('069439-2024', pair({ conflicts: DISPUTED }))
    const value = wrapper.find('[data-testid="contract-value"]')
    expect(value.text()).toContain('€1K')
    expect(value.find('[data-testid="conflict-panel-value_eur"]').exists()).toBe(false)
    await value.find('[data-testid="conflict-flag-value_eur"]').trigger('click')
    const panel = value.find('[data-testid="conflict-panel-value_eur"]')
    expect(panel.find('[data-testid="conflict-base"]').text()).toContain('1,000')
    expect(panel.find('[data-testid="conflict-ted"]').text()).toContain('1,000,000')
    expect(panel.text()).toContain('-99.9%')
    expect(value.find('button').attributes('aria-expanded')).toBe('true')

    expect(wrapper.find('[data-testid="contract-winners"]').text()).toContain('BMWT, Lda')
    expect(wrapper.findAll('[data-testid="contract-winners"] a').map((a) => a.attributes('href')))
      .toEqual(['/company/g-meo', '/company/g-bmwt'])
    await wrapper.find('[data-testid="conflict-flag-winners"]').trigger('click')
    expect(wrapper.find('[data-testid="conflict-panel-winners"] [data-testid="conflict-ted"]').text())
      .toContain('MEO, S.A.')
    expect(wrapper.find('[data-testid="bidder-count"] [data-testid="conflict-flag-tenders_received"]').exists())
      .toBe(true)
    await wrapper.find('[data-testid="conflict-flag-procedure_type"]').trigger('click')
    expect(wrapper.find('[data-testid="conflict-panel-procedure_type"] [data-testid="conflict-ted"]').text())
      .toContain('Restricted')
    // A field the two agree on carries no flag.
    expect(wrapper.find('[data-testid="conflict-flag-cpv"]').exists()).toBe(false)
    expect(wrapper.find('[data-testid="sources-note"]').text()).toContain("the register's value is shown")
  })

  it('is one page: the register detail sits on it, with no second contract to link to', async () => {
    const { wrapper } = await mountAt('069439-2024', pair())
    expect(wrapper.find('[data-testid="base-badge"]').attributes('title')).toContain('TED and in Portugal')
    expect(wrapper.find('[data-testid="register-legal-basis"]').text()).toBe('Artigo 20.º do CCP')
    expect(wrapper.find('[data-testid="register-tender-period"]').text()).toContain('2023-12-01 → 2023-12-31')
    expect(wrapper.find('[data-testid="register-entry"] a').attributes('href')).toBe(REGISTER.source_url)
    expect(wrapper.find('[data-testid="sources-note"]').text()).toContain('agree wherever both state a value')
    expect(wrapper.findAll('a').some((a) => (a.attributes('href') || '').startsWith('/contract/'))).toBe(false)
    expect(wrapper.find('[data-testid="lots-panel"]').exists()).toBe(false)  // a single lot
    expect(wrapper.find('[data-testid="ted-outlink"]').exists()).toBe(true)
  })

  it("lists a procedure's lots, each with its entry in the register", async () => {
    const lots = [LOT, { ...LOT, contract_key: 'base-pt:2', lot_title: 'Lote 2 - Engomadoria', value_eur: 600,
      source_url: 'https://www.base.gov.pt/Base4/pt/detalhe/?type=contratos&id=2', modification_count: 1,
      current_value: 650 }]
    const { wrapper } = await mountAt('069439-2024', pair({ lots }))
    const panel = wrapper.find('[data-testid="lots-panel"]')
    expect(panel.findAll('li')).toHaveLength(2)
    expect(wrapper.find('[data-testid="lot-1"] a').attributes('href')).toContain('id=2')
    expect(wrapper.find('[data-testid="lot-1"]').text()).toContain('Lote 2 - Engomadoria')
    expect(wrapper.find('[data-testid="lot-1"]').text()).toContain('650')
  })

  it("moves a register contract's address to the pair's page, without loading it twice", async () => {
    const { wrapper, router } = await mountAt('base-pt:11486932', pair({ conflicts: DISPUTED }))
    await flushPromises()
    expect(mockFetch.mock.calls[0][0]).toContain('/api/contracts/base-pt%3A11486932')
    expect(router.currentRoute.value.path).toBe('/contract/069439-2024')
    const urls = mockFetch.mock.calls.map(([url]) => String(url))
    const loads = urls.filter((url) => url.startsWith('/api/contracts/') && !url.includes('/context'))
    expect(loads).toHaveLength(1)
    // The context too is read once, for the pair's page.
    expect(urls.filter((url) => url.includes('/context'))).toEqual(['/api/contracts/069439-2024/context'])
    // The discussions are the pair's, under its TED id.
    expect(mockFetch.mock.calls.some(([url]) => String(url).includes('entity_id=069439-2024'))).toBe(true)
    expect(wrapper.find('[data-testid="conflict-flag-value_eur"]').exists()).toBe(true)
  })

  it('keeps a contract only the register publishes on its own page', async () => {
    const { wrapper, router } = await mountAt('base-pt:9', {
      ted_notice_id: null, contract_key: 'base-pt:9', source: 'base-pt', sources: ['base-pt'],
      title: 'Obras', value_eur: 50, integrity: {}, authority: { name: 'Câmara' },
      register: { ...REGISTER, source_url: 'https://www.base.gov.pt/Base4/pt/detalhe/?type=contratos&id=9' },
      lots: [], conflicts: [],
    })
    expect(router.currentRoute.value.path).toBe('/contract/base-pt%3A9')
    expect(wrapper.find('[data-testid="base-badge"]').attributes('title')).not.toContain('TED')
    expect(wrapper.find('[data-testid="sources-note"]').exists()).toBe(false)
    expect(wrapper.find('[data-testid="ted-outlink"]').exists()).toBe(false)
  })

  it("shows a French contract's register detail under its own name", async () => {
    const { wrapper } = await mountAt('decp-fr:1', {
      ted_notice_id: null, contract_key: 'decp-fr:1', source: 'decp-fr', sources: ['decp-fr'],
      title: 'Réfection de la chaussée', value_eur: 50, integrity: {}, authority: { name: 'Ville' },
      register: { source: 'decp-fr', contract_type: 'Travaux', price_form: 'Unitaire',
        price_types: 'Définitif révisable', execution_days: 365, is_innovative: false,
        subcontracting_declared: true, eu_origin_share: 0.4,
        environmental_considerations: 'Clause environnementale',
        source_url: 'https://colibre.fr/marches/1' },
      lots: [], conflicts: [],
    })
    const fact = (key) => wrapper.find(`[data-testid="register-${key}"]`)
    expect(wrapper.find('[data-testid="base-badge"]').text()).toBe('France (DECP)')
    expect(wrapper.find('[data-testid="register-panel"] h2').text()).toContain('DECP')
    expect(fact('kind').text()).toBe('Travaux')
    expect(fact('price-form').text()).toBe('Unitaire — Définitif révisable')
    expect(fact('duration').text()).toContain('365')
    expect(fact('eu-origin').text()).toBe('40%')
    expect(fact('environmental').text()).toBe('Clause environnementale')
    expect(fact('subcontracting').exists()).toBe(true)
    expect(fact('innovative').exists()).toBe(false)
  })

  it('names DECP, not BASE, on a French pair and its flags', async () => {
    const { wrapper } = await mountAt('069439-2024', pair({
      sources: ['ted', 'decp-fr'], conflicts: [{ field: 'tenders_received', ted: 1, base: 4 }],
      lots: [LOT, { ...LOT, contract_key: 'decp-fr:2' }], register: { source: 'decp-fr' } }))
    expect(wrapper.find('[data-testid="sources-note"]').text()).toContain('DECP')
    expect(wrapper.find('[data-testid="lots-panel"] h2').text()).toContain('DECP')
    await wrapper.find('[data-testid="conflict-flag-tenders_received"]').trigger('click')
    expect(wrapper.find('[data-testid="conflict-base"]').text()).toContain('DECP')
    expect(wrapper.text()).not.toContain('BASE')
  })

  it('shows nothing of the kind for a contract published once in TED', async () => {
    const { wrapper } = await mountAt('1-2024', {
      ted_notice_id: '1-2024', title: 'X', integrity: {}, authority: { name: 'X' },
      contractor: { gmr_id: 'g1', name: 'Acme' }, sources: ['ted'], conflicts: [], lots: [],
    })
    expect(wrapper.find('[data-testid="base-badge"]').exists()).toBe(false)
    expect(wrapper.find('[data-testid="sources-note"]').exists()).toBe(false)
    expect(wrapper.find('[data-testid="contract-winners"] a').attributes('href')).toBe('/company/g1')
    expect(wrapper.find('[class="conflict-flag"]').exists()).toBe(false)
  })
})
