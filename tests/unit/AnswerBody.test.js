/**
 * AnswerBody — the text with its charts where the text placed them.
 */
import { describe, it, expect, vi } from 'vitest'
import { mount } from '@vue/test-utils'
import { makeTestI18n } from './helpers/i18n.js'

vi.mock('../../src/widgets/PipelineEmbed.vue', () => ({
  default: { name: 'PipelineEmbed', props: ['config'], template: '<div data-testid="pipeline">{{ config.ui_params.y }}</div>' },
}))
vi.mock('../../src/utils/downloadViz.js', async (importOriginal) => ({
  ...(await importOriginal()), downloadElementAsImage: vi.fn(),
}))

import AnswerBody from '../../src/components/AnswerBody.vue'
import { downloadElementAsImage } from '../../src/utils/downloadViz.js'

const CHART = { id: 'chart-1', name: 'Top 1% by country', spec: { chart: 'bar_h', sources: [] } }
const render = (markdown, charts = [CHART], final = true) => mount(AnswerBody, {
  props: { markdown, charts, final }, global: { plugins: [makeTestI18n()] },
})
const figures = (w) => w.findAll('[data-testid="ask-chart"]')

describe('AnswerBody', () => {
  it('draws a chart placed by its name', () => {
    const w = render('Before\n\n[[chart: Top 1% by country]]\n\nAfter')
    expect(figures(w)).toHaveLength(1)
    expect(w.find('[data-testid="pipeline"]').exists()).toBe(true)
  })

  it('draws a chart placed by its id, once, while the stream still says so', () => {
    const w = render('Before\n\n[[chart: chart-1]]\n\nAfter')
    expect(figures(w)).toHaveLength(1)
    expect(figures(w)[0].find('figcaption').text()).toBe('Top 1% by country')
  })

  it('puts a chart the text never placed at the end, once', () => {
    const w = render('Only text')
    expect(figures(w)).toHaveLength(1)
  })

  it('holds the place of a chart that has not arrived', () => {
    const w = render('[[chart: Later]]', [], false)
    expect(figures(w)).toHaveLength(1)
    expect(w.find('[data-testid="pipeline"]').exists()).toBe(false)
  })
})

// The owner, 2026-11-20: answer charts need the menu every other chart has
// ("export as png/svg", "save to pocket").
describe('AnswerBody chart menu', () => {
  const TWO = [
    { id: 'c1', name: 'Spend by year', spec: { chart: 'line', x: 'year', y: 'spend', sources: [] } },
    { id: 'c2', name: 'Contracts by year', spec: { chart: 'line', x: 'year', y: 'contracts', sources: [] } },
  ]
  const both = '[[chart: Spend by year]]\n\nBetween\n\n[[chart: Contracts by year]]'

  it('saves the chart\'s recipe to the pocket under its name', async () => {
    localStorage.clear()
    const w = render('[[chart: Top 1% by country]]')
    await w.find('[data-testid="pocket-menu-btn"]').trigger('click')
    await w.find('[data-testid="pocket-save-btn"]').trigger('click')
    await w.find('[data-testid="pocket-confirm"]').trigger('click')
    const [item] = JSON.parse(localStorage.getItem('gmr-pocket'))
    expect(item.widget_type).toBe('pipeline')
    expect(item.name).toBe('Top 1% by country')
    expect(item.config.ui_params.chart).toBe('bar_h')
    expect(item.config.data_params).toEqual({ sources: [], transform: '' })
  })

  it('downloads the chart whose menu was used, not another', async () => {
    downloadElementAsImage.mockClear()
    const w = render(both, TWO)
    await w.findAll('[data-testid="pocket-menu-btn"]')[1].trigger('click')
    await w.find('[data-testid="pocket-download-btn"]').trigger('click')
    const [el, name, opts] = downloadElementAsImage.mock.calls[0]
    expect(name).toBe('Contracts by year')
    expect(opts).toEqual({ format: 'png', title: 'Contracts by year' })
    expect(el.textContent).toBe('contracts')
  })

  it('has no menu where a chart has not arrived', () => {
    const w = render('[[chart: Later]]', [], false)
    expect(w.find('[data-testid="pocket-menu-btn"]').exists()).toBe(false)
  })
})

describe('AnswerBody claims', () => {
  const LABELS = ['Supported', 'Partly supported', 'Missing context', 'Not supported',
    "Can't check yet", 'Not a factual claim']
  const VERDICTS = ['supported', 'partly_supported', 'missing_context', 'not_supported',
    'cant_check', 'not_a_claim']
  const claims = (verdicts) => mount(AnswerBody, {
    props: { markdown: '', charts: [], verdicts }, global: { plugins: [makeTestI18n()] },
  })

  it('shows each claim and what the data shows, under its heading', () => {
    const w = claims([
      { claim: 'Germany got the most.', summary: 'Germany: 1,234 contracts; France: 987.' },
      { claim: 'Spending doubled.', summary: 'From 2.1 to 3.0 billion euros, 2019 to 2024.' },
    ])
    const list = w.find('[data-testid="ask-verdicts"]')
    expect(list.exists()).toBe(true)
    const items = w.findAll('[data-testid="ask-claim"]')
    expect(items).toHaveLength(2)
    expect(items[0].find('strong').text()).toBe('Germany got the most.')
    expect(items[0].text()).toContain('Germany: 1,234 contracts; France: 987.')
    expect(items[1].text()).toContain('From 2.1 to 3.0 billion euros')
    expect(w.text()).toContain('What the data shows')
  })

  it.each(VERDICTS.map((v, i) => [v, LABELS[i]]))('labels a claim the check found %s', (verdict, label) => {
    const w = claims([{ claim: 'A claim.', verdict, summary: 'What the data holds.' }])
    const item = w.find('[data-testid="ask-claim"]')
    expect(item.find(`[data-testid="ask-verdict-${verdict}"]`).text()).toBe(label)
    expect(item.text()).toContain('A claim.')
    expect(item.text()).toContain('What the data holds.')
  })

  it('shows a claim without a verdict, or with one it does not know, without a label', () => {
    const w = claims([{ claim: 'Old.', summary: 'From 2026-11-20.' }, { claim: 'Odd.', verdict: 'lie', summary: 's' }])
    expect(w.findAll('[data-testid="ask-claim"]')).toHaveLength(2)
    expect(w.find('.verdict-chip').exists()).toBe(false)
    expect(w.text()).not.toContain('lie')
  })

  it('shows nothing for a text with no claims', () => {
    const w = claims([])
    expect(w.find('[data-testid="ask-verdicts"]').exists()).toBe(false)
    expect(w.text()).not.toContain('What the data shows')
  })
})
