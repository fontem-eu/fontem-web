/**
 * The figures strip at the top of the front page (2026-12-05): the latest
 * day's contracts at a glance, its biggest, and the days before it.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { mount, flushPromises } from '@vue/test-utils'
import { createRouter, createMemoryHistory } from 'vue-router'
import { makeTestI18n } from './helpers/i18n.js'

vi.mock('../../src/api/contracts.js', () => ({ fetchDailyFigures: vi.fn() }))

import { fetchDailyFigures } from '../../src/api/contracts.js'
import FiguresStrip from '../../src/components/front/FiguresStrip.vue'

const FIGURES = {
  days: [
    { date: '2026-12-04', contracts: 1657, value_eur: 7631056665.78, countries: 31 },
    { date: '2026-12-03', contracts: 1787, value_eur: 5342726515.1, countries: 29 },
    { date: '2026-12-02', contracts: 1658, value_eur: 4461543198, countries: 29 },
  ],
  biggest: {
    ted_notice_id: '9a381e41', contract_key: 'fd70b466', title: 'Cable link Corinth–Kos',
    title_original: 'Καλωδιακή σύνδεση', value_eur: 1.483e9, country: 'GRC', authority: 'ADMIE',
  },
}

async function mountStrip() {
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [{ path: '/:p(.*)*', component: { template: '<div />' } }],
  })
  await router.push('/'); await router.isReady()
  const w = mount(FiguresStrip, { global: { plugins: [router, makeTestI18n()] } })
  await flushPromises()
  return w
}

describe('FiguresStrip', () => {
  beforeEach(() => { fetchDailyFigures.mockReset().mockResolvedValue(FIGURES) })

  it('shows the latest day by its date, with its count, value and countries under labels', async () => {
    const w = await mountStrip()
    const latest = w.find('[data-testid="front-figures-latest"]')
    // The last day anything was published, named as a date: a weekend
    // makes "yesterday" wrong.
    expect(latest.find('.figs-day').text()).toBe('Friday 4 December')
    expect(latest.find('[data-testid="front-figures-contracts"]').text()).toBe('1,657')
    expect(latest.find('[data-testid="front-figures-value"]').text()).toBe('€7.6B')
    expect(latest.find('[data-testid="front-figures-countries"]').text()).toBe('31')
    expect(latest.findAll('dt').map((d) => d.text())).toEqual(['Contracts', 'Value', 'Countries'])
    expect(fetchDailyFigures).toHaveBeenCalledWith(7)
  })

  it('names the day\'s biggest, links it, and offers the published title on hover', async () => {
    const w = await mountStrip()
    const big = w.find('[data-testid="front-figures-biggest"]')
    expect(big.text()).toContain('€1.5B')
    expect(big.text()).toContain('Greece')
    expect(big.text()).toContain('ADMIE')
    const link = big.find('[data-testid="front-figures-biggest-link"]')
    expect(link.attributes('href')).toBe('/contract/9a381e41')
    expect(link.attributes('title')).toContain('Καλωδιακή σύνδεση')
  })

  it('reaches a register\'s contract, which has no TED notice, by its key', async () => {
    fetchDailyFigures.mockResolvedValue({ ...FIGURES, biggest: { ...FIGURES.biggest, ted_notice_id: null, contract_key: 'base-pt:11486932' } })
    const w = await mountStrip()
    expect(w.find('[data-testid="front-figures-biggest-link"]').attributes('href')).toBe('/contract/base-pt%3A11486932')
  })

  it('lists the days before the latest, each with its value and count', async () => {
    const w = await mountStrip()
    const chips = w.findAll('.figs-chip')
    expect(chips.map((c) => c.attributes('data-testid'))).toEqual(['front-figures-day-2026-12-03', 'front-figures-day-2026-12-02'])
    expect(chips[0].text()).toContain('€5.3B')
    expect(chips[0].text()).toContain('Contracts: 1,787')
  })

  it('draws nothing when there is no day to show, or the figures do not load', async () => {
    fetchDailyFigures.mockResolvedValue({ days: [], biggest: null })
    expect((await mountStrip()).find('[data-testid="front-figures"]').exists()).toBe(false)
    fetchDailyFigures.mockRejectedValue(new Error('404'))
    expect((await mountStrip()).find('[data-testid="front-figures"]').exists()).toBe(false)
  })
})
