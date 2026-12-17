/** The list of debates and the page of one. */
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { mount, flushPromises } from '@vue/test-utils'
import { createRouter, createMemoryHistory } from 'vue-router'
import { makeTestI18n } from './helpers/i18n.js'

vi.mock('../../src/api/parliament.js', () => ({
  listDebates: vi.fn(), getDebate: vi.fn(), getDebateSpeeches: vi.fn(),
}))
vi.mock('../../src/api/parliamentChecks.js', () => ({ getDebateChecks: vi.fn() }))

import * as api from '../../src/api/parliament.js'
import * as checksApi from '../../src/api/parliamentChecks.js'
import DebatesView from '../../src/views/DebatesView.vue'
import DebateView from '../../src/views/DebateView.vue'
import { ApiError } from '../../src/api/apiError.js'

const ID = 'MTG-PL-2026-11-25-OJ-ITM-000010'
const row = (n) => ({ debate_id: `MTG-PL-${n}`, title: `Debate ${n}`, date: '2026-11-25', speakers: n, speeches: n })
const FOUND = {
  debate: { debate_id: ID, title: 'Soil monitoring', date: '2026-11-25', speakers: 61, speeches: 74, report_url: 'https://www.europarl.europa.eu/doceo/r' },
  groups: [{ group: 'PPE', speakers: 20 }, { group: 'S&D', speakers: 10 }, { group: null, speakers: 2 }],
  procedures: [{ process_id: '2023-0232', label: '2023/0232(COD)', title: 'Soil monitoring' }],
  laws: [{ celex: '32026L0001', title: 'Directive on soil', url: 'https://eur-lex.europa.eu/x' }],
  votes: [{ vote_id: 'v', title: 'Soil', date: '2026-11-26', final: true, votes_for: 1, votes_against: 1, votes_abstention: 0 }],
}
const SPEECH = {
  speech_id: 's1', kind: 'speech', language: 'fr', text: 'Madame.', text_en: 'Madam.',
  speaker: { person_id: '22858', name: 'Fabienne Keller', group: 'PPE', is_member: true, role: 'rapporteur' },
}
const by = (w, id) => w.find(`[data-testid="${id}"]`)

beforeEach(() => {
  vi.clearAllMocks()
  api.getDebate.mockResolvedValue(FOUND)
  api.getDebateSpeeches.mockResolvedValue({ results: [SPEECH], has_more: false })
  checksApi.getDebateChecks.mockResolvedValue({ results: [] })
})

async function mountAt(path, view) {
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [
      { path: '/debates', component: DebatesView }, { path: '/debates/:id', component: DebateView },
      { path: '/politician/:id', component: { template: '<div />' } },
      { path: '/answers/:id', component: { template: '<div />' } },
    ],
  })
  await router.push(path)
  await router.isReady()
  const w = mount(view, { global: { plugins: [router, makeTestI18n()] } })
  await flushPromises()
  return w
}

describe('DebatesView', () => {
  it('lists the debates and loads the next ones on request', async () => {
    api.listDebates
      .mockResolvedValueOnce({ total: 3, results: [row(1), row(2)] })
      .mockResolvedValueOnce({ total: 3, results: [row(3)] })
    const w = await mountAt('/debates', DebatesView)
    expect(w.findAll('[data-testid="debate-row"]')).toHaveLength(2)
    await by(w, 'more-debates').trigger('click')
    await flushPromises()
    expect(api.listDebates).toHaveBeenLastCalledWith({ offset: 2 })
    expect(w.findAll('[data-testid="debate-row"]')).toHaveLength(3)
    expect(by(w, 'more-debates').exists()).toBe(false)
  })

  it('says it could not load, and tries again on request', async () => {
    api.listDebates.mockRejectedValueOnce(new Error('down')).mockResolvedValueOnce({ total: 1, results: [row(1)] })
    const w = await mountAt('/debates', DebatesView)
    expect(by(w, 'failed-debates').exists()).toBe(true)
    expect(by(w, 'empty-debates').exists()).toBe(false)
    await by(w, 'more-debates').trigger('click')
    await flushPromises()
    expect(by(w, 'failed-debates').exists()).toBe(false)
    expect(w.findAll('[data-testid="debate-row"]')).toHaveLength(1)
  })
})

describe('DebateView', () => {
  it('shows what it was about, who spoke by group, and what came of it', async () => {
    const w = await mountAt(`/debates/${ID}`, DebateView)
    expect(api.getDebate).toHaveBeenCalledWith(ID)
    expect(by(w, 'debate-title').text()).toBe('Soil monitoring')
    expect(w.text()).toContain('2023/0232(COD)')
    const groups = by(w, 'debate-groups').findAll('li')
    expect(groups.map((g) => g.find('.de-n').text())).toEqual(['20', '10', '2'])
    expect(groups[1].find('.de-fill').attributes('style')).toContain('50%')
    expect(groups[2].text()).toContain('Commission, Council and others')
    expect(by(w, 'debate-laws').find('a').attributes('href')).toBe('https://eur-lex.europa.eu/x')
    expect(by(w, 'debate-votes').findAll('[data-testid="vote-row"]')).toHaveLength(1)
  })

  it('names each speaker with the group they spoke for, linked to their page', async () => {
    const speech = by(await mountAt(`/debates/${ID}`, DebateView), 'debate-speech')
    expect(speech.find('a[href="/politician/22858"]').text()).toContain('Fabienne Keller')
    expect(speech.find('[data-testid="group-badge"]').text()).toBe('PPE')
    expect(speech.find('[data-testid="politician-role"]').text()).toBe('rapporteur')
    expect(speech.text()).toContain('Madam.')
  })

  it('leaves out the sections that have nothing', async () => {
    api.getDebate.mockResolvedValue({ ...FOUND, groups: [], laws: [], votes: [], procedures: [] })
    const w = await mountAt(`/debates/${ID}`, DebateView)
    for (const id of ['debate-groups', 'debate-laws', 'debate-votes']) expect(by(w, id).exists()).toBe(false)
  })

  it('says when there is no such debate', async () => {
    api.getDebate.mockRejectedValue(new ApiError(404, 'no such record'))
    const w = await mountAt(`/debates/${ID}`, DebateView)
    expect(by(w, 'debate-missing').text()).toBe('There is no such record.')
  })
})

describe('DebateView fact checks', () => {
  const OTHER = { ...SPEECH, speech_id: 's2', text: 'Merci.', text_en: 'Thank you.' }
  const CHECK = (tone, verdict) => ({ speech_id: 's1', quote: 'Madame.', quote_en: 'Madam.', claim: 'c', verdict, tone, summary: 's', answer_id: 'a1' })

  it('marks the checked words in each speech, and counts them by colour', async () => {
    api.getDebateSpeeches.mockResolvedValue({ results: [SPEECH, OTHER], has_more: false })
    checksApi.getDebateChecks.mockResolvedValue({ results: [CHECK('true', 'supported')] })
    const w = await mountAt(`/debates/${ID}`, DebateView)
    expect(checksApi.getDebateChecks).toHaveBeenCalledWith(ID)
    const speeches = w.findAll('[data-testid="debate-speech"]')
    expect(speeches[0].findAll('[data-testid="speech-mark"]')).toHaveLength(1)
    expect(speeches[1].findAll('[data-testid="speech-mark"]')).toHaveLength(0)
    expect(by(w, 'debate-checks').text()).toContain('Claims Dargle checked in this debate: 1')
    expect(by(w, 'debate-checks').text()).toContain('Supported: 1')
  })

  it('reads the same when the checks cannot be had', async () => {
    checksApi.getDebateChecks.mockRejectedValue(new Error('down'))
    const w = await mountAt(`/debates/${ID}`, DebateView)
    expect(w.findAll('[data-testid="debate-speech"]')).toHaveLength(1)
    expect(by(w, 'debate-checks').exists()).toBe(false)
  })
})
