import { describe, it, expect, vi, afterEach } from 'vitest'
import { mount, flushPromises } from '@vue/test-utils'
import { createRouter, createMemoryHistory } from 'vue-router'
import { makeTestI18n } from './helpers/i18n.js'
import ContractDetailView from '../../src/views/ContractDetailView.vue'

// A contract published in TED and in Portugal's register (BASE): both shown,
// and every field the two publications disagree on flagged — neither source
// is preferred, TED's values carry known entry and scale errors.
const mockFetch = vi.fn()
vi.stubGlobal('fetch', mockFetch)
afterEach(() => { mockFetch.mockReset() })

async function mountAt(id, body) {
  mockFetch.mockResolvedValueOnce({ ok: true, json: async () => body })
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
  return wrapper
}

const TED = { ted_notice_id: '069439-2024', contract_key: 'proc-1', title: 'Lavandaria (TED)',
  value_eur: 1000000, date: '2024-03-01', winners: ['MEO, S.A.'] }
const BASE = { ted_notice_id: null, contract_key: 'base-pt:11486932', source: 'base-pt',
  title: 'Lavandaria', value_eur: 1000, date: '2024-02-10', winners: ['Meo, SA'] }

const baseContract = (twins) => ({
  ted_notice_id: null, contract_key: 'base-pt:11486932', source: 'base-pt',
  title: 'Lavandaria', value_eur: 1000, integrity: {}, authority: { name: 'Câmara' },
  register: {
    source: 'base-pt', signed_date: '2024-02-10', legal_basis: 'Artigo 20.º do CCP',
    notice_publication_date: '2023-12-01', submission_deadline: '2023-12-31', submission_days: 30,
    modification_count: 2, current_value: 1200, documents_url: 'https://example.invalid/pecas',
  },
  twins,
})

describe('ContractDetailView — one contract, two publications', () => {
  it('shows a BASE contract with its register detail, its TED twin and where they differ', async () => {
    const wrapper = await mountAt('base-pt:11486932', baseContract({
      ted: TED, base: [BASE],
      conflicts: [
        { field: 'value_eur', ted: 1000000, base: 1000, difference_pct: -99.9 },
        { field: 'winners', ted: ['MEO, S.A.'], base: ['Meo, SA', 'BMWT, Lda'] },
      ],
    }))
    expect(mockFetch.mock.calls[0][0]).toContain('/api/contracts/base-pt%3A11486932')
    expect(wrapper.find('[data-testid="base-badge"]').exists()).toBe(true)
    expect(wrapper.find('[data-testid="register-legal-basis"]').text()).toBe('Artigo 20.º do CCP')
    expect(wrapper.find('[data-testid="register-tender-period"]').text()).toContain('2023-12-01 → 2023-12-31')
    expect(wrapper.find('[data-testid="register-modifications"]').text()).toBe('2')
    expect(wrapper.find('[data-testid="register-documents"] a').attributes('href'))
      .toBe('https://example.invalid/pecas')
    const twins = wrapper.find('[data-testid="twins-panel"]')
    expect(twins.text()).toContain('Also published in TED')
    expect(twins.find('[data-testid="twins-list"] a').attributes('href')).toBe('/contract/069439-2024')
    expect(wrapper.find('[data-testid="twin-conflict-value_eur"]').text()).toContain('-99.9%')
    expect(wrapper.find('[data-testid="twin-conflict-winners"]').text()).toContain('BMWT, Lda')
    expect(wrapper.find('[data-testid="twin-agree"]').exists()).toBe(false)
    // no TED notice of its own: no outward TED link
    expect(wrapper.find('[data-testid="ted-outlink"]').exists()).toBe(false)
  })

  it('shows a TED contract its BASE lots and says when the two agree', async () => {
    const wrapper = await mountAt('069439-2024', {
      ...TED, integrity: {}, authority: { name: 'Câmara' },
      twins: { ted: TED, base: [BASE], conflicts: [] },
    })
    const twins = wrapper.find('[data-testid="twins-panel"]')
    expect(twins.text()).toContain("Also published in Portugal's register (BASE)")
    expect(twins.find('[data-testid="twins-list"] a').attributes('href')).toBe('/contract/base-pt%3A11486932')
    expect(wrapper.find('[data-testid="twin-agree"]').exists()).toBe(true)
    expect(wrapper.find('[data-testid="register-panel"]').exists()).toBe(false)
  })

  it('shows nothing of the kind for a contract published once', async () => {
    const wrapper = await mountAt('1-2024', { ...TED, integrity: {}, authority: { name: 'X' }, twins: null })
    expect(wrapper.find('[data-testid="twins-panel"]').exists()).toBe(false)
    expect(wrapper.find('[data-testid="base-badge"]').exists()).toBe(false)
  })
})
