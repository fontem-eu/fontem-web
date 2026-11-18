/**
 * AnswerBody — the text with its charts where the text placed them.
 */
import { describe, it, expect, vi } from 'vitest'
import { mount } from '@vue/test-utils'
import { makeTestI18n } from './helpers/i18n.js'

vi.mock('../../src/widgets/PipelineEmbed.vue', () => ({
  default: { name: 'PipelineEmbed', props: ['config'], template: '<div data-testid="pipeline" />' },
}))

import AnswerBody from '../../src/components/AnswerBody.vue'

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

  it.each(VERDICTS)('never shows a verdict, even when a kept claim carries %s', (verdict) => {
    const w = claims([{ claim: 'A claim.', verdict, summary: 'What the data holds.' }])
    expect(w.find('[data-testid="ask-claim"]').text()).toContain('A claim.')
    expect(w.find('[data-testid="ask-claim"]').text()).toContain('What the data holds.')
    expect(w.find(`[data-testid="ask-verdict-${verdict}"]`).exists()).toBe(false)
    expect(w.find('.verdict-chip').exists()).toBe(false)
    expect(w.html()).not.toContain(verdict)
    for (const label of LABELS) expect(w.text()).not.toContain(label)
  })

  it('shows nothing for a text with no claims', () => {
    const w = claims([])
    expect(w.find('[data-testid="ask-verdicts"]').exists()).toBe(false)
    expect(w.text()).not.toContain('What the data shows')
  })
})
