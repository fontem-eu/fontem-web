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
