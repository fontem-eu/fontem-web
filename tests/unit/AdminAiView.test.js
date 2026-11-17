/**
 * AdminAiView — what the assistant was asked and what it said.
 *
 * The server decides who may read it; the page renders the record honestly:
 * other people's words and a model's as plain text (never markup), a refusal as
 * a refusal, and filters, periods and pages that ask the server for the right
 * slice.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { mount, flushPromises } from '@vue/test-utils'
import { createRouter, createMemoryHistory } from 'vue-router'
import { makeTestI18n } from './helpers/i18n.js'

vi.mock('../../src/api/community.js', () => ({
  getAiSummary: vi.fn(),
  listAiInteractions: vi.fn(),
  getAiInteraction: vi.fn(),
}))
vi.mock('../../src/components/charts/MultiLineChart.vue', () => ({
  default: { name: 'MultiLineChart', props: ['series', 'xLabel', 'yLabel'], template: '<div data-testid="chart-stub" />' },
}))

import AdminAiView from '../../src/views/AdminAiView.vue'
import { getAiInteraction, getAiSummary, listAiInteractions } from '../../src/api/community.js'

function summary(over = {}) {
  return {
    since: '2026-10-19',
    days: 30,
    totals: {
      interactions: 27, visitors: 22, signed_in: 5, users: 1,
      by_surface: { chat: 4, ask: 21, ask_revision: 2 },
      by_status: { ok: 20, routed: 4, error: 2, cancelled: 1 },
      cost_micro_eur: 1_250_000, tokens_in: 10, tokens_out: 5, p50_ms: 24_000, p95_ms: 94_000,
    },
    by_day: [
      { day: '2026-11-16', interactions: 7, chat: 1, ask: 6, ask_revision: 0, visitor: 6, user: 1, errors: 0, cost_micro_eur: 0 },
      { day: '2026-11-17', interactions: 20, chat: 3, ask: 15, ask_revision: 2, visitor: 16, user: 4, errors: 2, cost_micro_eur: 1_250_000 },
    ],
    by_model: [{ model: 'deepseek-v4.1-flash', interactions: 9, cost_micro_eur: 1_250_000, p50_ms: 30_000 }],
    ...over,
  }
}

function row(over = {}) {
  return {
    id: 'i1', created_at: '2026-11-17T10:00:00Z', surface: 'ask', asker: 'visitor', user: null,
    question: 'How much did Lisbon spend on roads?', reply: 'About €40M in 2025.',
    model: 'deepseek-v4.1-flash', locale: 'en', tools: 3, cost_micro_eur: 70_000,
    duration_ms: 24_000, status: 'ok', route: 'research', answer_id: 'a1',
    ...over,
  }
}

async function mountView() {
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [
      { path: '/admin', component: { template: '<div />' } },
      { path: '/admin/ai', component: AdminAiView },
      { path: '/answers/:id', component: { template: '<div />' } },
    ],
  })
  await router.push('/admin/ai')
  await router.isReady()
  const wrapper = mount(AdminAiView, { global: { plugins: [router, makeTestI18n()] } })
  await flushPromises()
  return wrapper
}

beforeEach(() => {
  vi.clearAllMocks()
  getAiSummary.mockResolvedValue(summary())
  listAiInteractions.mockResolvedValue({ interactions: [row()], next: null })
})

describe('AdminAiView — the summary', () => {
  it('shows the totals, the per-day chart and the models', async () => {
    const wrapper = await mountView()
    expect(getAiSummary).toHaveBeenCalledWith({ days: 30 })
    const text = wrapper.get('[data-testid="admin-ai-summary"]').text()
    expect(text).toContain('27')
    expect(text).toContain('22')
    expect(text).toContain('€1.25')
    expect(text).toContain('24 s')
    expect(text).toContain('1 min 34 s')
    expect(wrapper.find('[data-testid="admin-ai-chart"]').exists()).toBe(true)
    const chart = wrapper.findComponent({ name: 'MultiLineChart' })
    expect(chart.props('series').map((s) => s.points.map((p) => p.y))).toEqual([[1, 3], [6, 15], [0, 2]])
    expect(wrapper.get('[data-testid="admin-ai-models"]').text()).toContain('deepseek-v4.1-flash')
  })

  it('asks for another period when one is chosen', async () => {
    const wrapper = await mountView()
    await wrapper.get('[data-testid="admin-ai-period-7"]').trigger('click')
    await flushPromises()
    expect(getAiSummary).toHaveBeenLastCalledWith({ days: 7 })
  })

  it('says so when nothing was asked, rather than drawing a flat line', async () => {
    getAiSummary.mockResolvedValue(summary({
      totals: { ...summary().totals, interactions: 0, by_surface: {}, by_status: {} },
      by_model: [],
    }))
    const wrapper = await mountView()
    expect(wrapper.find('[data-testid="admin-ai-quiet"]').exists()).toBe(true)
    expect(wrapper.find('[data-testid="admin-ai-chart"]').exists()).toBe(false)
  })
})

describe('AdminAiView — the list', () => {
  it('shows who asked, where, and how it ended', async () => {
    listAiInteractions.mockResolvedValue({
      interactions: [
        row(),
        row({ id: 'i2', surface: 'chat', asker: 'user', user: { id: 'u1', name: 'Ada', email: 'ada@x.eu' }, status: 'error' }),
      ],
      next: null,
    })
    const wrapper = await mountView()
    const first = wrapper.get('[data-testid="admin-ai-row-i1"]').text()
    expect(first).toContain('Visitor')
    expect(first).toContain('Question')
    expect(first).toContain('How much did Lisbon spend on roads?')
    const second = wrapper.get('[data-testid="admin-ai-row-i2"]').text()
    expect(second).toContain('Ada')
    expect(second).toContain('Failed')
  })

  it("renders someone's question as text, never as markup", async () => {
    listAiInteractions.mockResolvedValue({
      interactions: [row({ question: '<img src=x onerror="alert(1)">', reply: '<b>bold</b>' })], next: null,
    })
    const wrapper = await mountView()
    const item = wrapper.get('[data-testid="admin-ai-row-i1"]')
    expect(item.find('img').exists()).toBe(false)
    expect(item.find('b').exists()).toBe(false)
    expect(item.text()).toContain('<img src=x onerror="alert(1)">')
  })

  it('narrows by each filter and by search', async () => {
    const wrapper = await mountView()
    await wrapper.get('[data-testid="admin-ai-filter-surface"]').setValue('chat')
    await flushPromises()
    expect(listAiInteractions).toHaveBeenLastCalledWith(expect.objectContaining({ surface: 'chat', limit: 50 }))
    await wrapper.get('[data-testid="admin-ai-filter-status"]').setValue('error')
    await flushPromises()
    expect(listAiInteractions).toHaveBeenLastCalledWith(expect.objectContaining({ surface: 'chat', status: 'error' }))
    await wrapper.get('[data-testid="admin-ai-search"]').setValue('  roads ')
    await wrapper.get('form').trigger('submit')
    await flushPromises()
    expect(listAiInteractions).toHaveBeenLastCalledWith(expect.objectContaining({ q: 'roads' }))
  })

  it('pages on with the cursor the server gave', async () => {
    listAiInteractions.mockResolvedValueOnce({ interactions: [row()], next: 'cursor-1' })
    listAiInteractions.mockResolvedValueOnce({ interactions: [row({ id: 'i9', question: 'older' })], next: null })
    const wrapper = await mountView()
    await wrapper.get('[data-testid="admin-ai-more"]').trigger('click')
    await flushPromises()
    expect(listAiInteractions).toHaveBeenLastCalledWith(expect.objectContaining({ before: 'cursor-1' }))
    expect(wrapper.find('[data-testid="admin-ai-row-i9"]').exists()).toBe(true)
    expect(wrapper.find('[data-testid="admin-ai-more"]').exists()).toBe(false)
  })

  it('says nothing matches when nothing does', async () => {
    listAiInteractions.mockResolvedValue({ interactions: [], next: null })
    const wrapper = await mountView()
    expect(wrapper.find('[data-testid="admin-ai-empty"]').exists()).toBe(true)
  })
})

describe('AdminAiView — one interaction', () => {
  it('opens in full with its tools and a link to the answer, and closes again', async () => {
    getAiInteraction.mockResolvedValue({
      ...row(), question: 'How much did Lisbon spend on roads, in full?', reply: 'About €40M.\n\nSource: TED.',
      details: { route: 'research', quote: 'Lisbon spends nothing', source_url: 'https://news.example/x' },
      tools: [{ tool: 'query_graph', args: '{"q": "roads"}' }], tokens_in: 1200, tokens_out: 300, error: '',
    })
    const wrapper = await mountView()
    await wrapper.get('[data-testid="admin-ai-row-i1"]').trigger('click')
    await flushPromises()
    expect(getAiInteraction).toHaveBeenCalledWith('i1')
    const detail = wrapper.get('[data-testid="admin-ai-detail"]')
    expect(detail.get('[data-testid="admin-ai-detail-question"]').text()).toBe('How much did Lisbon spend on roads, in full?')
    expect(detail.get('[data-testid="admin-ai-detail-reply"]').text()).toContain('Source: TED.')
    expect(detail.get('[data-testid="admin-ai-detail-tools"]').text()).toContain('query_graph')
    expect(detail.text()).toContain('Lisbon spends nothing')
    expect(detail.get('[data-testid="admin-ai-detail-answer"]').attributes('href')).toBe('/answers/a1')
    await wrapper.get('[data-testid="admin-ai-row-i1"]').trigger('click')
    expect(wrapper.find('[data-testid="admin-ai-detail"]').exists()).toBe(false)
  })
})

describe('AdminAiView — refusal', () => {
  it('renders a 403 as a refusal, not an error', async () => {
    const refusal = Object.assign(new Error('Forbidden'), { status: 403 })
    getAiSummary.mockRejectedValue(refusal)
    listAiInteractions.mockRejectedValue(refusal)
    const wrapper = await mountView()
    expect(wrapper.find('[data-testid="admin-ai-refused"]').exists()).toBe(true)
    expect(wrapper.find('[data-testid="admin-ai-error"]').exists()).toBe(false)
  })
})
