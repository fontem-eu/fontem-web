/**
 * AskAnswer — Dargle's answer above the search results.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { mount, flushPromises } from '@vue/test-utils'
import { createRouter, createMemoryHistory } from 'vue-router'
import { makeTestI18n } from './helpers/i18n.js'

const streamAsk = vi.fn()
const routeQuery = vi.fn()
const askAllowance = vi.fn(async () => ({ limit: 3, remaining: 2, reset_at: null }))
const saveAskStory = vi.fn(async () => ({ story_id: 's9', path: '/stories/s9' }))
vi.mock('../../src/api/ask.js', () => ({
  streamAsk: (...a) => streamAsk(...a),
  routeQuery: (...a) => routeQuery(...a),
  askAllowance: (...a) => askAllowance(...a),
  saveAskStory: (...a) => saveAskStory(...a),
}))
vi.mock('../../src/api/session.js', async () => {
  const { ref } = await import('vue')
  return { isAuthed: ref(false) }
})
const requestAssist = vi.fn()
vi.mock('../../src/composables/useAssistantContext.js', () => ({
  requestAssist: (...a) => requestAssist(...a),
}))
vi.mock('../../src/widgets/PipelineEmbed.vue', () => ({
  default: { name: 'PipelineEmbed', props: ['config'], template: '<div data-testid="pipeline" :data-chart="config.ui_params.chart" />' },
}))

import AskAnswer from '../../src/components/AskAnswer.vue'
import { isAuthed as authed } from '../../src/api/session.js'

const PLOT = {
  id: 'p1', name: 'Contracts by year',
  spec: { sources: [{ name: 's1', lang: 'cypher', query: 'RETURN 1 AS v' }], chart: 'bar_h', x: 'year', y: 'v' },
}

function scripted(events) {
  return async (body, onEvent) => {
    for (const [name, data] of events) onEvent(name, data)
  }
}

const ANSWERED = [
  ['ask_route', { route: 'research', answers: true, ask_id: 'a1' }],
  ['ask_started', { ask_id: 'a1', conversation_key: 'ask:a1' }],
  ['status', { phase: 'tool_use', detail: 'Probing the data store' }],
  ['tool_result', { tool: 'mcp__gmr__studio_add_plot', result: JSON.stringify(PLOT) }],
  ['chunk', { text: 'There were **1,234** contracts.\n\n[[chart: Contracts by year]]\n' }],
  ['ask_grounding', { checked: 2, traced: 1, untraced: ['450 million'] }],
  ['ask_done', { ask_id: 'a1', answered: true, charts: [], gaps: [{ missing: 'plant progress', dataset: '' }] }],
]

async function mountWith(props) {
  const router = createRouter({ history: createMemoryHistory(), routes: [{ path: '/:p(.*)*', component: { template: '<div/>' } }] })
  router.push('/search')
  await router.isReady()
  const w = mount(AskAnswer, { props, global: { plugins: [router, makeTestI18n()] } })
  await flushPromises()
  return w
}

describe('AskAnswer', () => {
  beforeEach(() => {
    streamAsk.mockReset()
    routeQuery.mockReset()
    requestAssist.mockReset()
    authed.value = false
  })

  it('draws the answer, its chart where it was placed, and how many figures traced', async () => {
    streamAsk.mockImplementation(scripted(ANSWERED))
    const w = await mountWith({ query: 'how many contracts?', autoStart: true })
    expect(w.attributes('data-state')).toBe('done')
    expect(w.find('[data-testid="ask-body"]').html()).toContain('<strong>1,234</strong>')
    const chart = w.find('[data-testid="ask-chart"]')
    expect(chart.find('[data-testid="pipeline"]').attributes('data-chart')).toBe('bar_h')
    expect(chart.text()).toContain('Contracts by year')
    expect(w.find('[data-testid="ask-grounding"]').text()).toContain('450 million')
    expect(w.find('[data-testid="ask-gaps"]').text()).toContain('plant progress')
  })

  it('a visitor is offered sign-in and told what is left of the allowance', async () => {
    streamAsk.mockImplementation(scripted(ANSWERED))
    const w = await mountWith({ query: 'how many contracts?', autoStart: true })
    expect(w.find('[data-testid="ask-sign-in"]').exists()).toBe(true)
    expect(w.find('[data-testid="ask-save-story"]').exists()).toBe(false)
    expect(w.find('[data-testid="ask-allowance"]').text()).toContain('2')
  })

  it('a signed-in reader saves the answer as a story and can continue in the assistant', async () => {
    authed.value = true
    streamAsk.mockImplementation(scripted(ANSWERED))
    const w = await mountWith({ query: 'how many contracts?', autoStart: true })
    await w.find('[data-testid="ask-save-story"]').trigger('click')
    await flushPromises()
    expect(saveAskStory).toHaveBeenCalledWith('a1')
    expect(w.find('[data-testid="ask-open-story"]').attributes('href')).toBe('/stories/s9')
    await w.find('[data-testid="ask-continue"]').trigger('click')
    expect(requestAssist).toHaveBeenCalledWith({ prompt: '', conversationKey: 'ask:a1' })
  })

  it('a story the turn already wrote is linked straight away', async () => {
    authed.value = true
    streamAsk.mockImplementation(scripted([...ANSWERED.slice(0, -1),
      ['ask_story', { story_id: 's1', path: '/stories/s1' }], ANSWERED.at(-1)]))
    const w = await mountWith({ query: 'how many contracts?', autoStart: true })
    expect(w.find('[data-testid="ask-open-story"]').attributes('href')).toBe('/stories/s1')
  })

  it('a fact check shows its verdicts', async () => {
    streamAsk.mockImplementation(scripted([
      ['ask_route', { route: 'fact_check', answers: true, ask_id: 'a2' }],
      ['ask_started', { ask_id: 'a2' }],
      ['ask_verdicts', { claims: [{ claim: 'X', verdict: 'not_supported', summary: 'The data says Y.' }] }],
      ['chunk', { text: 'Not supported.' }],
      ['ask_done', { ask_id: 'a2', answered: true }],
    ]))
    const w = await mountWith({ query: 'Is this correct?', autoStart: true })
    expect(w.find('[data-testid="ask-verdict-not_supported"]').exists()).toBe(true)
    expect(w.find('[data-testid="ask-verdicts"]').text()).toContain('The data says Y.')
  })

  it('a lookup offers an answer instead, and asking forces the research route', async () => {
    streamAsk.mockImplementationOnce(scripted([['ask_route', { route: 'lookup', answers: false, ask_id: 'a3' }],
      ['ask_done', { ask_id: 'a3', answered: false }]]))
    const w = await mountWith({ query: 'Siemens AG', autoStart: true })
    expect(w.attributes('data-state')).toBe('lookup')
    streamAsk.mockImplementationOnce(scripted(ANSWERED))
    await w.find('[data-testid="ask-instead"]').trigger('click')
    await flushPromises()
    expect(streamAsk.mock.calls[1][0]).toEqual({ query: 'Siemens AG', route: 'research' })
    expect(w.attributes('data-state')).toBe('done')
  })

  it('a page view asks only the router and offers a button', async () => {
    routeQuery.mockResolvedValue({ route: 'research', answers: true })
    const w = await mountWith({ query: 'how much does a gigafactory cost', autoStart: false })
    expect(streamAsk).not.toHaveBeenCalled()
    expect(w.attributes('data-state')).toBe('offer')
  })

  it('a spent allowance says so and points to sign-in', async () => {
    streamAsk.mockRejectedValue(Object.assign(new Error('spent'), { status: 429, detail: { reason: 'ask_allowance' } }))
    const w = await mountWith({ query: 'how many?', autoStart: true })
    expect(w.attributes('data-state')).toBe('refused')
    expect(w.find('[data-testid="ask-refused"]').exists()).toBe(true)
  })

  it('"just show results" hides the panel', async () => {
    streamAsk.mockImplementation(scripted(ANSWERED))
    const w = await mountWith({ query: 'how many contracts?', autoStart: true })
    await w.find('[data-testid="ask-dismiss"]').trigger('click')
    expect(w.find('[data-testid="ask-answer"]').exists()).toBe(false)
  })
})
