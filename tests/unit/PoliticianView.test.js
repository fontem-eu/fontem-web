/**
 * The politician page: affiliation, speeches, debates and voting record.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { mount, flushPromises } from '@vue/test-utils'
import { createRouter, createMemoryHistory } from 'vue-router'
import { makeTestI18n } from './helpers/i18n.js'

vi.mock('../../src/api/parliament.js', () => ({
  getPolitician: vi.fn(), getPoliticianSpeeches: vi.fn(), getPoliticianDebates: vi.fn(), getPoliticianVotes: vi.fn(),
}))
vi.mock('../../src/api/parliamentChecks.js', () => ({ getPoliticianChecks: vi.fn() }))

import * as api from '../../src/api/parliament.js'
import * as checksApi from '../../src/api/parliamentChecks.js'
import PoliticianView from '../../src/views/PoliticianView.vue'
import { ApiError } from '../../src/api/apiError.js'

const DEBATE = { debate_id: 'MTG-PL-2026-11-25-OJ-ITM-000010', title: 'Wildfires', date: '2026-11-25' }
const KELLER = {
  politician: {
    person_id: '22858', name: 'Fabienne Keller', is_member: true, in_office: true, country: 'FRA',
    group: 'Renew', party: 'Horizons', source_url: 'https://www.europarl.europa.eu/meps/en/22858',
    parties: [
      { code: 'Horizons', name: 'Horizons', start_date: '2024-07-16', end_date: null },
      { code: 'Agir', name: 'Agir - La Droite constructive', start_date: '2019-07-02', end_date: '2024-07-15' },
    ],
    groups: [{ code: 'Renew', name: 'Renew Europe Group', start_date: '2019-07-02', end_date: null }],
  },
  counts: { speeches: 140, debates: 96, final_votes: { for: 750, against: 150, abstention: 100 } },
}
const SPEECH = { speech_id: 's1', kind: 'speech', date: '2026-11-25', language: 'fr', text: 'Madame la Présidente.', text_en: 'Madam President.', debate: DEBATE }
const VOTE = { vote_id: 'v1', date: '2026-11-25', title: 'Soil', final: true, position: 'for', votes_for: 1, votes_against: 2, votes_abstention: 3 }

const page = (results, has_more = false) => ({ results, has_more })
const NONE_CHECKED = { true: 0, false: 0, undecided: 0, checked: 0 }
const CHECKED = {
  speech_id: 's1', debate_id: DEBATE.debate_id, date: '2026-12-15', quote: 'Les prix ont augmenté de 30 %.',
  quote_en: 'Prices rose by 30%.', claim: 'French prices rose by 30% since 2021.', verdict: 'not_supported',
  tone: 'false', summary: 'HICP: 18.2% from 2021 to 2025.', answer_id: 'a7',
}
const by = (w, id) => w.find(`[data-testid="${id}"]`)

beforeEach(() => {
  vi.clearAllMocks()
  api.getPolitician.mockResolvedValue(KELLER)
  api.getPoliticianSpeeches.mockResolvedValue(page([SPEECH]))
  api.getPoliticianDebates.mockResolvedValue(page([{ ...DEBATE, contributions: 2 }]))
  api.getPoliticianVotes.mockResolvedValue(page([VOTE]))
  checksApi.getPoliticianChecks.mockResolvedValue({ ...page([]), counts: NONE_CHECKED })
})

async function mountAt(path = '/politician/22858') {
  const blank = { template: '<div />' }
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [{ path: '/politician/:id', component: PoliticianView }, { path: '/debates/:id', component: blank },
      { path: '/answers/:id', component: blank }],
  })
  await router.push(path)
  await router.isReady()
  const w = mount(PoliticianView, { global: { plugins: [router, makeTestI18n()] } })
  await flushPromises()
  return { w, router }
}

describe('PoliticianView', () => {
  it('is marked as a politician and shows the affiliation', async () => {
    const { w } = await mountAt()
    expect(w.find('.pv-eyebrow').text()).toBe('Politician')
    expect(w.find('h1').text()).toBe('Fabienne Keller')
    expect(by(w, 'group-badge').text()).toBe('Renew')
    expect(by(w, 'politician-party').text()).toBe('Horizons')
    expect(by(w, 'politician-status').find('a').attributes('href')).toContain('europarl.europa.eu/meps')
  })

  it('does not call a guest of the Parliament a politician', async () => {
    api.getPolitician.mockResolvedValue({ ...KELLER, politician: { person_id: '1', name: 'A Guest', public_office: false } })
    expect(by((await mountAt()).w, 'politician-eyebrow').exists()).toBe(false)
  })

  it('lists only the affiliations that ended as earlier ones', async () => {
    const earlier = by((await mountAt()).w, 'politician-earlier')
    expect(earlier.findAll('li')).toHaveLength(1)
    expect(earlier.text()).toContain('Agir')
  })

  it('opens on the speeches and loads the other lists only when asked', async () => {
    const { w } = await mountAt()
    expect(w.findAll('[data-testid="politician-speech"]')).toHaveLength(1)
    expect(w.text()).toContain('Madam President.')
    expect(w.find('a[href="/debates/MTG-PL-2026-11-25-OJ-ITM-000010"]').text()).toBe('Wildfires')
    expect(api.getPoliticianVotes).not.toHaveBeenCalled()
    expect(api.getPoliticianDebates).not.toHaveBeenCalled()

    await by(w, 'politician-tab-debates').trigger('click')
    await flushPromises()
    expect(by(w, 'debate-row').text()).toContain('Wildfires')
    expect(by(w, 'politician-tab-debates').attributes('aria-selected')).toBe('true')

    // Back to a list already read: shown again without asking again.
    await by(w, 'politician-tab-speeches').trigger('click')
    await flushPromises()
    expect(w.findAll('[data-testid="politician-speech"]')).toHaveLength(1)
    expect(api.getPoliticianSpeeches).toHaveBeenCalledTimes(1)
  })

  it('opens on the voting record from a link, final votes first', async () => {
    const { w } = await mountAt('/politician/22858?tab=votes')
    expect(by(w, 'vote-position').text()).toBe('For')
    expect(api.getPoliticianVotes).toHaveBeenLastCalledWith('22858', { offset: 0, final: true })
    await by(w, 'politician-every-vote').setValue(true)
    await flushPromises()
    expect(api.getPoliticianVotes).toHaveBeenLastCalledWith('22858', { offset: 0, final: false })
  })

  it('ignores a tab that does not exist', async () => {
    const { w } = await mountAt('/politician/22858?tab=toString')
    expect(by(w, 'politician-tab-speeches').attributes('aria-selected')).toBe('true')
  })

  it('draws the tally of final votes, and none where there are no votes', async () => {
    const { w } = await mountAt()
    expect(by(w, 'politician-tally').text()).toContain('750')
    expect(w.find('.pv-bar .pv-bar-for').attributes('style')).toContain('75%')
    api.getPolitician.mockResolvedValue({ ...KELLER, counts: { speeches: 1, debates: 1 } })
    expect(by((await mountAt()).w, 'politician-tally').exists()).toBe(false)
  })

  it('shows the next politician, with their own lists, when the address changes', async () => {
    const { w, router } = await mountAt()
    api.getPolitician.mockResolvedValue({ politician: { person_id: '1', name: 'Other Person' }, counts: {} })
    await router.push('/politician/1')
    await flushPromises()
    expect(w.find('h1').text()).toBe('Other Person')
    expect(api.getPoliticianSpeeches).toHaveBeenCalledTimes(2)
    expect(api.getPoliticianSpeeches).toHaveBeenLastCalledWith('1', { offset: 0 })
  })

  it('tells a politician that does not exist from a page that failed', async () => {
    api.getPolitician.mockRejectedValue(new ApiError(404, 'no such record'))
    const missing = by((await mountAt()).w, 'politician-missing').text()
    api.getPolitician.mockRejectedValue(new Error('down'))
    const broken = by((await mountAt()).w, 'politician-missing').text()
    expect(missing).not.toBe(broken)
  })
})

describe('PoliticianView fact checks', () => {
  it('shows how their checked claims fared, by colour, and lists them in a tab', async () => {
    checksApi.getPoliticianChecks.mockResolvedValue({ ...page([CHECKED]), counts: { true: 3, false: 1, undecided: 4, checked: 8 } })
    const { w } = await mountAt()
    expect(by(w, 'politician-checks-true').text()).toBe('Supported: 3')
    expect(by(w, 'politician-checks-false').text()).toBe('Not supported: 1')
    expect(by(w, 'politician-checks-undecided').text()).toBe('Undecided: 4')
    expect(by(w, 'politician-checks').text()).toContain('not about the speaker')
    await by(w, 'politician-tab-checks').trigger('click')
    await flushPromises()
    const item = by(w, 'politician-check')
    expect(item.text()).toContain('Not supported by the data')
    expect(item.text()).toContain('French prices rose by 30% since 2021.')
    expect(item.text()).toContain('Les prix ont augmenté de 30 %.')
    expect(item.find('a[href="/answers/a7"]').exists()).toBe(true)
    expect(item.find(`a[href="/debates/${DEBATE.debate_id}"]`).exists()).toBe(true)
  })

  it('has no score and no tab for someone nothing was checked of', async () => {
    const { w } = await mountAt()
    expect(by(w, 'politician-checks').exists()).toBe(false)
    expect(by(w, 'politician-tab-checks').exists()).toBe(false)
  })

  it('reads the same when the checks cannot be had', async () => {
    checksApi.getPoliticianChecks.mockRejectedValue(new Error('down'))
    const { w } = await mountAt()
    expect(by(w, 'politician-tally').exists()).toBe(true)
    expect(by(w, 'politician-checks').exists()).toBe(false)
  })
})
