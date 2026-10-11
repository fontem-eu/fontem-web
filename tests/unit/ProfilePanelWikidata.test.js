/**
 * Where a profile's Wikidata item comes from: a company's own profile
 * response, or — for an authority, whose profile the page fetched once
 * already — the `data` handed down to the panel.
 */
import { describe, it, expect, vi, afterEach } from 'vitest'
import { mount, flushPromises } from '@vue/test-utils'
import { makeTestI18n } from './helpers/i18n.js'
import ProfilePanel from '../../src/components/ProfilePanel.vue'

const GMR = '0f3b2a5e-1111-4222-8333-444455556666'
const stubs = { ContractsPanel: true, CohesionGrantsPanel: true, PocketButton: true, WikidataPanel: true }

afterEach(() => vi.unstubAllGlobals())

async function mountPanel(props, companyResponse = null) {
  const fetchMock = vi.fn().mockResolvedValue({
    ok: Boolean(companyResponse),
    json: async () => companyResponse,
  })
  vi.stubGlobal('fetch', fetchMock)
  const w = mount(ProfilePanel, {
    props: { symbol: GMR, ...props },
    global: { plugins: [makeTestI18n()], stubs },
  })
  await flushPromises()
  return { w, fetchMock }
}

describe('ProfilePanel — Wikidata', () => {
  it("shows a company's item from its own profile", async () => {
    const { w } = await mountPanel(
      { gmrId: GMR, entityKind: 'company' },
      { company_name: 'Siemens AG', wikidata_qid: 'Q81230' },
    )
    expect(w.findComponent({ name: 'WikidataPanel' }).props('qid')).toBe('Q81230')
  })

  it("shows an authority's item from the data it was given, asking nothing more", async () => {
    const { w, fetchMock } = await mountPanel({
      gmrId: GMR, entityKind: 'authority', data: { wikidata_qid: 'Q456' },
    })
    expect(w.findComponent({ name: 'WikidataPanel' }).props('qid')).toBe('Q456')
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('shows no panel for an unlinked entity', async () => {
    const { w } = await mountPanel({ gmrId: GMR, entityKind: 'company' }, { company_name: 'Acme' })
    expect(w.findComponent({ name: 'WikidataPanel' }).exists()).toBe(false)
  })
})

describe('ProfilePanel — the profile it was handed', () => {
  it('uses the company profile the page already fetched, asking nothing', async () => {
    const given = { gmr_id: GMR, company_name: 'sanofi-aventis, s.r.o.', country: 'CZE', wikidata_qid: 'Q30269317' }
    const { w, fetchMock } = await mountPanel({ gmrId: GMR, entityKind: 'company', data: { profile: given } })
    expect(fetchMock).not.toHaveBeenCalled()
    expect(w.text()).toContain('CZE')
    expect(w.findComponent({ name: 'WikidataPanel' }).props('qid')).toBe('Q30269317')
  })

  it("fetches when what it was handed is some other entity's", async () => {
    const other = { gmr_id: 'another-id', company_name: 'Someone Else', country: 'DEU' }
    const { fetchMock } = await mountPanel(
      { gmrId: GMR, entityKind: 'company', data: { profile: other } },
      { company_name: 'Siemens AG' },
    )
    expect(fetchMock).toHaveBeenCalledTimes(1)
  })
})
