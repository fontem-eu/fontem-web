/**
 * "From Wikidata" on a profile. The item shape is what /api/wikidata/{qid}
 * returned for Siemens and Lyon on 2026-10-11.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { mount, flushPromises } from '@vue/test-utils'
import { makeTestI18n } from './helpers/i18n.js'

vi.mock('../../src/api/wikidata.js', () => ({ getWikidataItem: vi.fn() }))

import * as api from '../../src/api/wikidata.js'
import WikidataPanel from '../../src/components/WikidataPanel.vue'

const SIEMENS = {
  qid: 'Q81230',
  url: 'https://www.wikidata.org/wiki/Q81230',
  label: 'Siemens AG',
  description: 'German multinational conglomerate company',
  facts: [
    { property: 'P17', label: 'country', values: [{ qid: 'Q183', label: 'Germany' }] },
    { property: 'P571', label: 'inception', values: [{ value: '1847' }] },
    { property: 'P355', label: 'subsidiary', values: [{ qid: 'Q1', label: 'Siemens Mobility' }], more: 29 },
    { property: 'P856', label: 'official website', values: [{ url: 'https://www.siemens.com/' }] },
    { property: 'P6', label: 'head of government', values: [{ qid: 'Q3117020', label: 'Grégory Doucet', party: 'Les Écologistes' }] },
  ],
  source: 'Wikidata',
}

async function mountPanel(qid = 'Q81230') {
  const w = mount(WikidataPanel, { props: { qid }, global: { plugins: [makeTestI18n()] } })
  await flushPromises()
  return w
}

beforeEach(() => { vi.clearAllMocks(); api.getWikidataItem.mockResolvedValue(SIEMENS) })

describe('WikidataPanel', () => {
  it('shows the item description and its facts, labelled', async () => {
    const w = await mountPanel()
    expect(api.getWikidataItem).toHaveBeenCalledWith('Q81230')
    expect(w.find('h3').text()).toBe('From Wikidata')
    expect(w.text()).toContain('German multinational conglomerate company')
    expect(w.find('[data-testid="wikidata-fact-P17"]').text()).toBe('Germany')
    expect(w.find('[data-testid="wikidata-fact-P571"]').text()).toBe('1847')
  })

  it('links items and websites out, and counts what it does not list', async () => {
    const w = await mountPanel()
    const country = w.find('[data-testid="wikidata-fact-P17"] a')
    expect(country.attributes('href')).toBe('https://www.wikidata.org/wiki/Q183')
    expect(country.attributes('rel')).toContain('noopener')
    expect(w.find('[data-testid="wikidata-fact-P856"] a').attributes('href')).toBe('https://www.siemens.com/')
    expect(w.find('[data-testid="wikidata-fact-P355"]').text()).toContain('and 29 more')
  })

  it("names a head of government's party", async () => {
    const w = await mountPanel()
    expect(w.find('[data-testid="wikidata-fact-P6"]').text()).toBe('Grégory Doucet (Les Écologistes)')
  })

  it('says the facts are Wikidata\'s, not checked by Dargle, and links the item', async () => {
    const w = await mountPanel()
    expect(w.text()).toContain("Not checked against Dargle's sources.")
    expect(w.find('[data-testid="wikidata-link"]').attributes('href')).toBe(SIEMENS.url)
  })

  it('renders nothing when the item cannot be read', async () => {
    api.getWikidataItem.mockResolvedValue(null)
    expect((await mountPanel()).find('[data-testid="wikidata-panel"]').exists()).toBe(false)
    api.getWikidataItem.mockRejectedValue(new Error('HTTP 503'))
    expect((await mountPanel()).find('[data-testid="wikidata-panel"]').exists()).toBe(false)
  })

  it('reloads when the item changes', async () => {
    const w = await mountPanel()
    await w.setProps({ qid: 'Q456' })
    await flushPromises()
    expect(api.getWikidataItem).toHaveBeenLastCalledWith('Q456')
  })
})
