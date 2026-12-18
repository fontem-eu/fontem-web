/** The European Parliament's page: the Parliament today, its seats, members, votes and debates. */
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { mount, flushPromises } from '@vue/test-utils'
import { createRouter, createMemoryHistory } from 'vue-router'
import { makeTestI18n } from './helpers/i18n.js'

vi.mock('../../src/api/parliament.js', () => ({
  getParliament: vi.fn(), listMembers: vi.fn(), listFinalVotes: vi.fn(), listDebates: vi.fn(),
}))

import * as api from '../../src/api/parliament.js'
import ParliamentView from '../../src/views/ParliamentView.vue'
import { seatPositions, seatsOf } from '../../src/components/parliament/hemicycle.js'

const OVERVIEW = {
  term: { number: 10, since: '2024-07-16' },
  seats: {
    total: 5,
    groups: [
      { code: 'PPE', name: "Group of the European People's Party", seats: 3, share: 0.6, countries: 2, parties: [{ code: 'CDU', name: 'CDU', seats: 2 }] },
      { code: 'S&D', name: 'Socialists and Democrats', seats: 2, share: 0.4, countries: 1, parties: [] },
    ],
    countries: [{ country: 'DEU', seats: 3 }, { country: 'FRA', seats: 2 }],
  },
  activity: { sittings: 130, debates: 897, speeches: 36380, votes: 7092, adopted: 711, last_sitting: '2026-12-17' },
}
const MEMBER = { person_id: '22858', name: 'Fabienne Keller', is_member: true, in_office: true, country: 'FRA', group: 'S&D', party_name: 'Renaissance' }
const VOTE = {
  vote_id: 'v1', title: 'EU-Korea Digital Trade Agreement', date: '2026-12-17', final: true, outcome: 'adopted',
  votes_for: 473, votes_against: 85, votes_abstention: 25, procedures: [], laws: [],
  groups: [
    { group: 'PPE', for: 170, against: 2, abstention: 3 },
    { group: 'PfE', for: 10, against: 70, abstention: 5 },
    { group: null, for: 0, against: 0, abstention: 1 },
  ],
}
const by = (w, id) => w.find(`[data-testid="${id}"]`)

beforeEach(() => {
  vi.clearAllMocks()
  api.getParliament.mockResolvedValue(OVERVIEW)
  api.listMembers.mockResolvedValue({ results: [MEMBER], total: 1 })
  api.listFinalVotes.mockResolvedValue({ results: [VOTE], total: 1 })
  api.listDebates.mockResolvedValue({ results: [], total: 0 })
})

async function mountAt(path) {
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [{ path: '/parliament', component: ParliamentView }, { path: '/:rest(.*)', component: { template: '<div />' } }],
  })
  await router.push(path)
  await router.isReady()
  const wrapper = mount(ParliamentView, { global: { plugins: [router, makeTestI18n()] } })
  await flushPromises()
  return { wrapper, router }
}

describe('the hemicycle', () => {
  it('has a seat for every member, left to right, on the half circle', () => {
    const seats = seatPositions(720)
    expect(seats).toHaveLength(720)
    expect(seats.every((s) => s.y >= -1e-9 && s.y <= 1 + 1e-9 && Math.abs(s.x) <= 1 + 1e-9)).toBe(true)
    // The first seats are on the left, the last on the right.
    expect(seats[0].x).toBeLessThan(0)
    expect(seats.at(-1).x).toBeGreaterThan(0)
  })

  it('gives each group a wedge of as many seats as it holds, in order', () => {
    const seats = seatsOf([{ code: 'A', seats: 3 }, { code: 'B', seats: 2 }])
    expect(seats.map((s) => s.group)).toEqual(['A', 'A', 'A', 'B', 'B'])
    expect(seatPositions(0)).toEqual([])
  })
})

describe('ParliamentView', () => {
  it('shows the Parliament today: members, countries, term and what its plenary has done', async () => {
    const { wrapper } = await mountAt('/parliament')
    expect(by(wrapper, 'parliament-term').text()).toContain('5 members from 2 countries')
    expect(by(wrapper, 'parliament-term').text()).toContain('term 10, since 16 Jul 2024')
    const stats = by(wrapper, 'parliament-stats').text()
    expect(stats).toContain('36,380')
    expect(stats).toContain('Texts adopted')
    expect(wrapper.findAll('[data-testid="hemicycle-seat"]')).toHaveLength(5)
    expect(by(wrapper, 'parliament-group-PPE').text()).toContain('3 seats')
    expect(by(wrapper, 'parliament-group-PPE').text()).toContain('CDU (2)')
  })

  it('lists the members sitting now, and a group picked lists its members, in the URL', async () => {
    const { wrapper, router } = await mountAt('/parliament')
    expect(api.listMembers).toHaveBeenCalledWith(expect.objectContaining({ status: 'current', group: '', offset: 0 }))
    expect(by(wrapper, 'parliament-member').attributes('href')).toBe('/politician/22858')
    await by(wrapper, 'parliament-group-S&D').trigger('click')
    await flushPromises()
    expect(router.currentRoute.value.query.group).toBe('S&D')
    expect(api.listMembers).toHaveBeenLastCalledWith(expect.objectContaining({ group: 'S&D' }))
    // A dot of the chamber picks its group too.
    await wrapper.findAll('[data-testid="hemicycle-seat"]')[0].trigger('click')
    await flushPromises()
    expect(router.currentRoute.value.query.group).toBe('PPE')
  })

  it('lists former members when asked', async () => {
    const { router } = await mountAt('/parliament?status=former&country=FRA')
    expect(api.listMembers).toHaveBeenCalledWith(expect.objectContaining({ status: 'former', country: 'FRA' }))
    expect(router.currentRoute.value.query.status).toBe('former')
  })

  it('shows each vote with the side most of each group took, and the full count', async () => {
    const { wrapper } = await mountAt('/parliament?tab=votes')
    expect(api.listFinalVotes).toHaveBeenCalled()
    const majorities = by(wrapper, 'parliament-vote-majorities')
    expect(majorities.text()).toContain('PPE')
    expect(majorities.find('.ep-majority--for').text()).toContain('PPE')
    expect(majorities.find('.ep-majority--against').text()).toContain('PfE')
    // Voters in no group are in the full count, not among the groups' sides.
    expect(majorities.text()).not.toContain('No group')
    expect(wrapper.findAll('[data-testid="group-vote"]')).toHaveLength(3)
  })

  it('says so when the Parliament cannot be loaded', async () => {
    api.getParliament.mockRejectedValue(new Error('down'))
    const { wrapper } = await mountAt('/parliament')
    expect(by(wrapper, 'parliament-failed').exists()).toBe(true)
  })
})
