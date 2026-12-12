/**
 * The front page above the feed (2026-12-05): a lead story, Europe's
 * biggest contracts of the week, and the visitor's own country.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { mount, flushPromises } from '@vue/test-utils'
import { createRouter, createMemoryHistory } from 'vue-router'
import { makeTestI18n } from './helpers/i18n.js'

vi.mock('../../src/api/community.js', () => ({
  listReports: vi.fn(),
  getBriefing: vi.fn(),
}))
vi.mock('../../src/api/geo.js', () => ({
  fetchClientRegion: vi.fn(),
}))
vi.mock('../../src/api/cpv.js', () => ({
  fetchCpvDivisions: vi.fn(() => Promise.resolve([
    { code: '33', label: 'Medical equipments, pharmaceuticals and personal care products' },
    { code: '45', label: 'Construction work' },
    { code: '72', label: 'IT services: consulting, software development, Internet and support' },
  ])),
}))
// The front page's figures strip loads on its own; not under test here.
vi.mock('../../src/api/contracts.js', () => ({ fetchDailyFigures: vi.fn(() => Promise.resolve({ days: [], biggest: null })) }))

import { listReports, getBriefing } from '../../src/api/community.js'
import { fetchClientRegion } from '../../src/api/geo.js'
import FrontPage from '../../src/components/front/FrontPage.vue'
import { biggestOf, themesOf } from '../../src/components/front/useFrontPage.js'

const NOW = Date.parse('2026-12-05T12:00:00Z')
const daysAgo = (n) => new Date(NOW - n * 86_400_000).toISOString()

/** A contract finding as the briefing API serves it. */
function item(id, valueEur, { days = 1, nuts = 'PT170', kind = 'contract', from = 'Câmara Municipal', to = ['Construtora SA'] } = {}) {
  return {
    item_id: id,
    item_time: daysAgo(days),
    nuts: [nuts],
    rank_value: valueEur,
    link: `https://dargle.eu/contract/${id}`,
    summary: `Original title ${id}`,
    facets: { kind, headline: `Contract ${id}`, value_eur: valueEur, from, to },
  }
}

const STORIES = [
  { id: 's1', title: 'Where the money went', abstract: 'Seven countries changed the law.', updated_at: '2026-12-01', tags: ['procurement'] },
  { id: 's2', title: 'One million signatures', updated_at: '2026-11-20' },
  { id: 's3', title: 'Follow the money', updated_at: '2026-11-10' },
]

async function mountFront() {
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [{ path: '/:p(.*)*', component: { template: '<div />' } }],
  })
  await router.push('/'); await router.isReady()
  const w = mount(FrontPage, { global: { plugins: [router, makeTestI18n()] } })
  await flushPromises()
  return w
}

describe('biggestOf', () => {
  it('keeps the window\'s valued contracts, largest first, as many as asked', () => {
    const items = [
      item('small', 1e6), item('old', 9e9, { days: 9 }), item('big', 5e8),
      item('lobby', 7e9, { kind: 'lobby' }), item('mid', 2e7), item('future', 8e9, { days: -30 }),
      { ...item('novalue', 1), rank_value: null, facets: { kind: 'contract', headline: 'x' } },
    ]
    const got = biggestOf(items, { days: 7, count: 2, now: NOW })
    expect(got.map((i) => i.item_id)).toEqual(['big', 'mid'])
    // The card gets a router path, not the stored absolute link.
    expect(got[0]._link).toEqual({ kind: 'internal', to: '/contract/big' })
  })
})

describe('themesOf', () => {
  it('ranks the CPV divisions by how many of the contracts buy in them', () => {
    const cpv = (code) => ({ facets: { cpv: code } })
    const items = [cpv('45233120'), cpv('33600000'), cpv('45000000'), cpv('72000000'),
      cpv('33100000'), cpv('45100000'), { facets: {} }, cpv('x1')]
    expect(themesOf(items)).toEqual(['45', '33', '72'])
    expect(themesOf(items, 2)).toEqual(['45', '33'])
    expect(themesOf(undefined)).toEqual([])
  })
})

describe('FrontPage', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(NOW)
    listReports.mockReset().mockResolvedValue({ reports: STORIES })
    getBriefing.mockReset().mockImplementation(async (slug, { nuts } = {}) => ({
      items: nuts?.length
        ? [item('pt1', 4e7, { days: 3 }), item('pt2', 5.5e7, { days: 4 }), item('pt3', 2e6, { days: 13 }), item('pt-old', 9e9, { days: 20 })]
        : [item('it', 2e9, { nuts: 'ITI43' }), item('gr', 1.5e9, { nuts: 'EL303' }), item('at', 8.3e8, { nuts: 'AT130' })],
    }))
    fetchClientRegion.mockReset().mockResolvedValue({ country_alpha3: 'PRT', nuts0: 'PT' })
  })
  afterEach(() => { vi.useRealTimers() })

  it('leads with the newest data story, and lists the next two under it', async () => {
    const w = await mountFront()
    const lead = w.find('[data-testid="front-lead"]')
    expect(lead.find('[data-testid="front-lead-link"]').text()).toBe('Where the money went')
    expect(lead.find('[data-testid="front-lead-link"]').attributes('href')).toBe('/stories/s1')
    expect(lead.text()).toContain('Seven countries changed the law.')
    expect(w.find('[data-testid="front-story-s2"]').attributes('href')).toBe('/stories/s2')
    expect(w.find('[data-testid="front-story-s3"]').exists()).toBe(true)
    expect(listReports).toHaveBeenCalledWith({ scope: 'public', limit: 3 })
  })

  it('heads the lead with its cover, one of its charts, where the story has one', async () => {
    let w = await mountFront()
    expect(w.find('[data-testid="front-lead-cover"]').exists()).toBe(false)
    listReports.mockResolvedValue({ reports: [{ ...STORIES[0], cover_image: 'https://x/c.png?sig=1' }, ...STORIES.slice(1)] })
    w = await mountFront()
    const img = w.find('[data-testid="front-lead-cover"]')
    expect(img.attributes('src')).toBe('https://x/c.png?sig=1')
    // The title is the link a reader is told about; the picture is decoration.
    expect(img.attributes('alt')).toBe('')
  })

  it('ranks Europe\'s biggest contracts of the week, each with its country by name', async () => {
    const w = await mountFront()
    const rows = w.findAll('[data-testid="front-biggest"] .front-rank-item')
    expect(rows.map((r) => r.find('.front-rank-title').text())).toEqual(['Contract it', 'Contract gr', 'Contract at'])
    // NUTS says EL for Greece; the reader reads "Greece".
    expect(rows[1].find('.front-country').text()).toContain('Greece')
    expect(rows[0].find('.front-amount').text()).toMatch(/€\s?2(\.0)?B/)
    expect(rows[0].find('.front-parties').text()).toBe('Câmara Municipal → Construtora SA')
    expect(w.find('[data-testid="front-biggest-link-1"]').attributes('href')).toBe('/contract/it')
    // EU-wide: no region asked for.
    expect(getBriefing).toHaveBeenCalledWith('public-investment', { volume: 20 })
  })

  it('shows the visitor\'s country: its biggest of the last two weeks, and the way into its pages', async () => {
    const w = await mountFront()
    const local = w.find('[data-testid="front-local"]')
    expect(local.find('.front-h').text()).toContain('Portugal')
    expect(local.findAll('.front-card-title').map((c) => c.text())).toEqual(['Contract pt2', 'Contract pt1', 'Contract pt3'])
    expect(getBriefing).toHaveBeenCalledWith('public-investment', { nuts: ['PT'], volume: 10 })
    const links = local.findAll('a[data-testid^="front-country-"]').map((a) => a.attributes('href'))
    expect(links).toEqual(['/country/PRT', '/country/PRT/imports', '/country/PRT/wealth', '/country/PRT/finance', '/country/PRT/contracts', '/country/PRT/ownership', '/spending'])
  })

  it('names up to the winners the briefing lists, and counts the rest', async () => {
    const many = item('many', 3e9, { to: ['A SA', 'B SA'] })
    many.facets.to_more = 2
    getBriefing.mockResolvedValue({ items: [many] })
    const w = await mountFront()
    expect(w.find('[data-testid="front-biggest"] .front-parties').text()).toBe('Câmara Municipal → A SA, B SA +2')
  })

  it('offers wealth and public finance for member states only', async () => {
    fetchClientRegion.mockResolvedValue({ country_alpha3: 'NOR', nuts0: 'NO' })
    const w = await mountFront()
    const links = w.findAll('a[data-testid^="front-country-"]').map((a) => a.attributes('href'))
    expect(links).toContain('/country/NOR/imports')
    expect(links.some((h) => /wealth|finance/.test(h))).toBe(false)
  })

  it('leaves the country out when it cannot tell where the visitor is', async () => {
    fetchClientRegion.mockResolvedValue({ country_alpha3: null, nuts0: null })
    const w = await mountFront()
    expect(w.find('[data-testid="front-local"]').exists()).toBe(false)
    expect(getBriefing).toHaveBeenCalledTimes(1)
    expect(w.find('[data-testid="front-biggest"]').exists()).toBe(true)
  })

  it('keeps what loaded when a part fails, and draws nothing when nothing did', async () => {
    getBriefing.mockRejectedValue(new Error('503'))
    let w = await mountFront()
    expect(w.find('[data-testid="front-lead"]').exists()).toBe(true)
    expect(w.find('[data-testid="front-biggest"]').exists()).toBe(false)

    listReports.mockRejectedValue(new Error('503'))
    w = await mountFront()
    expect(w.find('[data-testid="front-page"]').exists()).toBe(false)
  })

  it('offers the divisions Europe buys most in, each opening the feed on it', async () => {
    const withCpv = (id, value, cpv) => ({ ...item(id, value), facets: { ...item(id, value).facets, cpv } })
    getBriefing.mockImplementation(async (slug, { nuts } = {}) => ({
      items: nuts?.length ? [] : [withCpv('a', 2e9, '45233120'), withCpv('b', 1e9, '72000000'),
        withCpv('c', 9e8, '45000000'), item('d', 5e8)],
    }))
    const w = await mountFront()
    const chips = w.findAll('[data-testid^="theme-chip-"]')
    expect(chips.map((c) => c.text())).toEqual(['Construction work',
      'IT services: consulting, software development, Internet and support'])
    expect(chips.map((c) => c.attributes('href'))).toEqual(['/?cpv=45', '/?cpv=72'])
    // A long official name is cut on screen, whole on hover.
    expect(chips[1].attributes('title')).toContain('Internet and support')
  })

  it('uses its own test ids, never the feed\'s', async () => {
    const w = await mountFront()
    expect(w.findAll('[data-testid^="feed-"]')).toHaveLength(0)
  })
})
