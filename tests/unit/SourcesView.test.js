/**
 * The data sources page lays out what /api/sources returns: sources grouped
 * by theme, each with its use and its references as the publisher asks to
 * be credited. Nothing about a source is written in the page itself.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { mount, flushPromises } from '@vue/test-utils'
import { makeTestI18n } from './helpers/i18n.js'

vi.mock('../../src/api/sources.js', () => ({ listSources: vi.fn() }))

import * as api from '../../src/api/sources.js'
import SourcesView from '../../src/views/SourcesView.vue'

// /api/sources, cut to two sources in two themes.
const ANSWER = {
  themes: ['trade', 'geography', 'reference'],
  sources: [
    { producer: 'load_eu_trade', label: 'EU Goods Trade', theme: 'trade',
      summary: 'What each EU country imports and exports.', use: 'The country pages.',
      update_freq: 'monthly',
      references: [{ name: 'EU trade since 1988 (DS-045409), Comext', publisher: 'Eurostat',
                     url: 'https://ec.europa.eu/eurostat/web/international-trade-in-goods/database',
                     licence: 'Eurostat copyright notice',
                     licence_url: 'https://ec.europa.eu/eurostat/help/copyright-notice',
                     citation: 'Source: Eurostat, DS-045409' }] },
    { producer: 'load_conflicts', label: 'Armed Conflicts and Territorial Changes', theme: 'geography',
      summary: 'Wars since 1946.', use: 'Country timelines.', update_freq: 'monthly',
      references: [{ name: 'UCDP/PRIO Armed Conflict Dataset, version 26.1',
                     publisher: 'Uppsala Conflict Data Program', url: 'https://ucdp.uu.se/downloads/',
                     licence: 'CC BY 4.0' }] },
  ],
}

async function mountView() {
  const w = mount(SourcesView, { global: { plugins: [makeTestI18n()] } })
  await flushPromises()
  return w
}

describe('SourcesView', () => {
  beforeEach(() => { vi.clearAllMocks() })

  it('groups the sources by theme in the API\'s order, skipping empty themes', async () => {
    api.listSources.mockResolvedValue(ANSWER)
    const w = await mountView()
    const headings = w.findAll('h2').map((h) => h.text())
    expect(headings).toEqual(['Trade', 'Geography and conflicts'])
    expect(w.find('[data-testid="sources-reference"]').exists()).toBe(false)
  })

  it('shows each source\'s use and its credit, links included', async () => {
    api.listSources.mockResolvedValue(ANSWER)
    const w = await mountView()
    const trade = w.find('[data-testid="source-load_eu_trade"]')
    expect(trade.text()).toContain('What we use it for: The country pages.')
    expect(trade.find('a[href="https://ec.europa.eu/eurostat/web/international-trade-in-goods/database"]').text())
      .toBe('EU trade since 1988 (DS-045409), Comext')
    expect(trade.find('a[href="https://ec.europa.eu/eurostat/help/copyright-notice"]').text())
      .toBe('Eurostat copyright notice')
    expect(trade.text()).toContain('Cite as')
    expect(trade.text()).toContain('Source: Eurostat, DS-045409')
    const conflicts = w.find('[data-testid="source-load_conflicts"]')
    expect(conflicts.text()).toContain('CC BY 4.0')
    expect(conflicts.text()).not.toContain('Cite as')     // none given, none shown
  })

  it('says so when the list cannot be read', async () => {
    api.listSources.mockRejectedValue(new Error('HTTP 503'))
    const w = await mountView()
    expect(w.find('[data-testid="sources-error"]').exists()).toBe(true)
  })
})
