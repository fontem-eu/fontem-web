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
vi.mock('../../src/api/ask.js', () => ({
  streamAsk: (...a) => streamAsk(...a),
  routeQuery: (...a) => routeQuery(...a),
  askAllowance: (...a) => askAllowance(...a),
}))
const refreshMine = vi.fn()
vi.mock('../../src/composables/useMyAnswers.js', () => ({
  useMyAnswers: () => ({ refresh: (...a) => refreshMine(...a), upsert: vi.fn() }),
}))
const publishAnswer = vi.fn()
vi.mock('../../src/api/answers.js', () => ({
  publishAnswer: (...a) => publishAnswer(...a),
  unpublishAnswer: vi.fn(),
}))
vi.mock('../../src/api/session.js', async () => {
  const { ref } = await import('vue')
  return { isAuthed: ref(false) }
})
vi.mock('../../src/widgets/PipelineEmbed.vue', () => ({
  default: { name: 'PipelineEmbed', props: ['config'], template: '<div data-testid="pipeline" :data-chart="config.ui_params.chart" />' },
}))

import AskAnswer from '../../src/components/AskAnswer.vue'
import { isAuthed as authed } from '../../src/api/session.js'
import { forgetVisitorKey, hasVisitorKey } from '../../src/utils/visitorKey.js'

const PLOT = {
  id: 'chart-1', name: 'Contracts by year',
  spec: { sources: [{ name: 's1', lang: 'cypher', query: 'RETURN 1 AS v' }], chart: 'bar_h', x: 'year', y: 'v' },
}

function scripted(events) {
  return async (body, onEvent) => {
    for (const [name, data] of events) onEvent(name, data)
  }
}

function answered(visibility = 'public') {
  const kept = { answer_id: 'a1', path: '/answers/a1', visibility, anonymous: !authed.value, revision: 0 }
  return [
    ['ask_route', { route: 'research', answers: true, ask_id: 'q1' }],
    ['ask_answer', kept],
    ['ask_started', { ask_id: 'q1', answer_id: 'a1' }],
    ['status', { phase: 'tool_use', detail: 'Probing the data store' }],
    ['tool_result', { tool: 'mcp__gmr__ask_add_chart', result: JSON.stringify(PLOT) }],
    ['chunk', { text: 'There were **1,234** contracts.\n\n[[chart: Contracts by year]]\n' }],
    ['ask_grounding', { checked: 2, traced: 1, untraced: ['450 million'] }],
    ['ask_done', { ...kept, revision: 1, answered: true, charts: [PLOT], gaps: [{ missing: 'plant progress', dataset: '' }] }],
  ]
}
const ANSWERED = answered()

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
    refreshMine.mockReset()
    publishAnswer.mockReset().mockResolvedValue({ id: 'a1', visibility: 'public' })
    askAllowance.mockReset().mockResolvedValue({ signed_in: false, window: 'day', limit: 3, remaining: 2 })
    forgetVisitorKey()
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

  it("a visitor's answer is private and theirs, and sign-in is offered", async () => {
    streamAsk.mockImplementation(scripted(answered('private')))
    const w = await mountWith({ query: 'how many contracts?', autoStart: true })
    expect(w.find('[data-testid="ask-open-answer"]').attributes('href')).toBe('/answers/a1')
    expect(w.find('[data-testid="answer-visibility"]').text()).toContain('Private')
    expect(w.find('[data-testid="answer-note"]').text()).toContain("Dargle's administrators")
    expect(w.find('[data-testid="answer-publish"]').exists()).toBe(true)
    expect(w.find('[data-testid="ask-sign-in"]').text()).toContain('for more')
    expect(w.find('[data-testid="ask-allowance"]').text()).toBe('2 of 3 free questions left today')
    expect(refreshMine).toHaveBeenCalled()
  })

  it('makes the answer theirs before asking, if they have no account', async () => {
    streamAsk.mockImplementation(scripted(answered('private')))
    await mountWith({ query: 'how many contracts?', autoStart: true })
    expect(hasVisitorKey()).toBe(true)
  })

  it('it can be made public from right here', async () => {
    streamAsk.mockImplementation(scripted(answered('private')))
    const w = await mountWith({ query: 'how many contracts?', autoStart: true })
    await w.find('[data-testid="answer-publish"]').trigger('click')
    expect(w.find('[data-testid="answer-publish-dialog"]').text()).toContain('search engines')
    await w.find('[data-testid="answer-publish-confirm"]').trigger('click')
    await flushPromises()
    expect(publishAnswer).toHaveBeenCalledWith('a1')
    expect(w.find('[data-testid="answer-visibility"]').text()).toContain('Public')
  })

  it.each([
    ['day', 'today'], ['week', 'this week'], ['month', 'this month'],
  ])('says which window is the one that binds: %s', async (window, words) => {
    askAllowance.mockResolvedValue({ signed_in: false, window, limit: 10, remaining: 1 })
    streamAsk.mockImplementation(scripted(answered('private')))
    const w = await mountWith({ query: 'how many contracts?', autoStart: true })
    expect(w.find('[data-testid="ask-allowance"]').text()).toBe(`1 of 10 free questions left ${words}`)
  })

  it('a spent allowance says when it comes back', async () => {
    streamAsk.mockRejectedValue(Object.assign(new Error('spent'), {
      status: 429, detail: { reason: 'ask_allowance', window: 'week', reset_at: 1893499200 } }))
    const w = await mountWith({ query: 'how many?', autoStart: true })
    expect(w.find('[data-testid="ask-refused"]').text()).toContain('You can ask again on')
    expect(w.find('[data-testid="ask-refused"]').text()).toContain('January')
  })

  it("a signed-in reader's answer is kept privately and joins their list", async () => {
    authed.value = true
    streamAsk.mockImplementation(scripted(answered('private')))
    const w = await mountWith({ query: 'how many contracts?', autoStart: true })
    expect(w.find('[data-testid="ask-open-answer"]').attributes('href')).toBe('/answers/a1')
    expect(w.find('[data-testid="answer-note"]').text()).toBe("Only you and Dargle's administrators can see this answer.")
    expect(hasVisitorKey()).toBe(false)
    expect(w.find('[data-testid="ask-sign-in"]').exists()).toBe(false)
    expect(refreshMine).toHaveBeenCalled()
  })

  it('a question the check refuses says why, and nothing is answered', async () => {
    streamAsk.mockImplementation(scripted([
      ['ask_route', { route: 'research', answers: true, ask_id: 'q2' }],
      ['ask_refused', { reason: 'check', message: 'This is not a question about public data.' }],
      ['ask_done', { ask_id: 'q2', answered: false, refused: true }],
    ]))
    const w = await mountWith({ query: 'tell me a joke?', autoStart: true })
    expect(w.attributes('data-state')).toBe('declined')
    expect(w.find('[data-testid="ask-declined"]').text()).toContain('This is not a question about public data.')
    expect(w.find('[data-testid="ask-body"]').exists()).toBe(false)
  })

  it('a fact check shows each claim and what the data shows, and no verdict', async () => {
    streamAsk.mockImplementation(scripted([
      ['ask_route', { route: 'fact_check', answers: true, ask_id: 'a2' }],
      ['ask_started', { ask_id: 'a2' }],
      // The event keeps its name; a server from before 2026-11-17 still
      // sends a verdict with each claim.
      ['ask_verdicts', { claims: [{ claim: 'X', verdict: 'not_supported', summary: 'The data says Y.' }] }],
      ['chunk', { text: 'The data says Y.' }],
      ['ask_done', { ask_id: 'a2', answered: true }],
    ]))
    const w = await mountWith({ query: 'Is this correct?', autoStart: true })
    const claims = w.find('[data-testid="ask-verdicts"]')
    expect(claims.text()).toContain('X')
    expect(claims.text()).toContain('The data says Y.')
    expect(claims.text()).not.toContain('Not supported')
    expect(w.find('[data-testid="ask-verdict-not_supported"]').exists()).toBe(false)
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

  it("today's spending cap says when it comes back, and doesn't offer signing in", async () => {
    streamAsk.mockRejectedValue(Object.assign(new Error('capped'), {
      status: 429, detail: { reason: 'spend_cap', reset_at: 1893499200 } }))
    const w = await mountWith({ query: 'how many?', autoStart: true })
    expect(w.attributes('data-state')).toBe('refused')
    const refused = w.find('[data-testid="ask-refused"]')
    expect(refused.text()).toContain("today's limit")
    expect(refused.text()).toContain('January')
    expect(refused.find('a').exists()).toBe(false)
  })

  it('offers no way to hide the answer: the results sit below it', async () => {
    streamAsk.mockImplementation(scripted(ANSWERED))
    const w = await mountWith({ query: 'how many contracts?', autoStart: true })
    expect(w.find('[data-testid="ask-dismiss"]').exists()).toBe(false)
    expect(w.find('[data-testid="ask-answer"]').exists()).toBe(true)
  })

  it('shows only what follows the last tool call as the answer', async () => {
    streamAsk.mockImplementation(scripted([
      ['ask_route', { route: 'fact_check', answers: true }],
      ['ask_started', {}],
      ['chunk', { text: 'Let me check the data.' }],
      ['status', { phase: 'tool_use', detail: 'Probing the data store' }],
      ['chunk', { text: 'Not supported: 14-35%.' }],
      ['ask_done', { answered: true }],
    ]))
    const w = await mountWith({ query: 'does the top 1% hold 90%?', autoStart: true })
    expect(w.text()).toContain('Not supported: 14-35%.')
    expect(w.text()).not.toContain('Let me check')
  })

  it('ends up showing what was kept, not the last thing the model said', async () => {
    streamAsk.mockImplementation(scripted([
      ['ask_route', { route: 'research', answers: true }],
      ['ask_started', {}],
      ['chunk', { text: 'The full answer: 25%.' }],
      ['status', { phase: 'tool_use', tool: 'mcp__gmr__ask_log_gap', detail: 'x' }],
      ['chunk', { text: 'The gap is logged.' }],
      ['ask_done', { answered: true, body: 'The full answer: 25%.' }],
    ]))
    const w = await mountWith({ query: 'how many?', autoStart: true })
    expect(w.find('[data-testid="ask-body"]').text()).toBe('The full answer: 25%.')
  })

  it('starts the text again when a reply is sent back to be finished', async () => {
    streamAsk.mockImplementation(scripted([
      ['ask_route', { route: 'research', answers: true }],
      ['ask_started', {}],
      ['chunk', { text: "Now I'll add a chart." }],
      ['status', { phase: 'sent_back' }],
      ['chunk', { text: 'The answer.' }],
    ]))
    const w = await mountWith({ query: 'how many?', autoStart: true })
    expect(w.find('[data-testid="ask-body"]').text()).toBe('The answer.')
  })

  it('says what it is doing, step by step, in plain words', async () => {
    streamAsk.mockImplementation(async (body, onEvent) => {
      onEvent('ask_route', { route: 'research', answers: true })
      onEvent('ask_started', {})
      onEvent('status', { phase: 'tool_use', tool: 'mcp__gmr__search_entities',
                          detail: 'Searching entities: "Siemens"' })
      onEvent('status', { phase: 'tool_use', tool: 'mcp__gmr__query_graph',
                          detail: 'Probing the data store: "SELECT * FROM observation"' })
      await new Promise(() => {})
    })
    const w = await mountWith({ query: 'how much did Siemens win?', autoStart: true })
    expect(w.find('[data-testid="ask-step"]').text()).toBe('Reading the statistics')
    expect(w.find('[data-testid="ask-steps"]').text()).toContain('Looking up “Siemens”')
    expect(w.find('[data-testid="ask-patience"]').exists()).toBe(false)
  })

  it('after a while, says how long these usually take', async () => {
    vi.useFakeTimers()
    try {
      streamAsk.mockImplementation(async (body, onEvent) => {
        onEvent('ask_route', { route: 'research', answers: true })
        onEvent('ask_started', {})
        await new Promise(() => {})
      })
      const w = await mountWith({ query: 'how many?', autoStart: true })
      vi.advanceTimersByTime(16_000)
      await flushPromises()
      expect(w.find('[data-testid="ask-patience"]').exists()).toBe(true)
      w.unmount()
    } finally {
      vi.useRealTimers()
    }
  })

  it('stops showing progress once the answer is done', async () => {
    streamAsk.mockImplementation(scripted(ANSWERED))
    const w = await mountWith({ query: 'how many contracts?', autoStart: true })
    expect(w.find('[data-testid="ask-progress"]').exists()).toBe(false)
  })

  it('shows a plain line while it works, never the query it is running', async () => {
    streamAsk.mockImplementation(async (body, onEvent) => {
      onEvent('ask_route', { route: 'fact_check', answers: true })
      onEvent('ask_started', {})
      onEvent('status', { phase: 'tool_use', detail: 'Probing the data store: "SELECT 1"' })
      await new Promise(() => {})
    })
    const w = await mountWith({ query: 'does the top 1% hold 90%?', autoStart: true })
    const line = w.find('[data-testid="ask-progress"]')
    expect(line.exists()).toBe(true)
    expect(line.text()).not.toContain('SELECT')
    expect(line.text()).not.toBe('')
  })
})
