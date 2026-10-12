/**
 * The grant page — an EU cohesion grant of its own, which grants did not
 * have before discussions needed somewhere to live.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { mount, flushPromises } from '@vue/test-utils'
import { createRouter, createMemoryHistory } from 'vue-router'

vi.mock('../../src/api/grants.js', () => ({ getGrant: vi.fn() }))
vi.mock('../../src/api/discussions.js', async (importOriginal) => ({
  ...(await importOriginal()),
  listDiscussions: vi.fn().mockResolvedValue({ items: [], has_more: false }),
}))

import * as api from '../../src/api/grants.js'
import GrantView from '../../src/views/GrantView.vue'
import DiscussionsPanel from '../../src/components/discussions/DiscussionsPanel.vue'

// Shaped like the shared graph's answer for Q7447902 on 2026-10-12.
const ASENOVGRAD = {
  disclosure_id: 'Q7447902',
  title: 'Improvement of air quality in the municipality of Asenovgrad',
  title_original: null,
  title_lang: null,
  description: 'The overall goal of the project is to improve the air quality.',
  eu_contribution: 11899055.13,
  total_budget: 13998888.39,
  fund: 'European Regional Development Fund',
  programme: 'Environment - BG - ERDF/CF',
  start_date: '2024-03-13',
  end_date: '2029-03-13',
  nuts: 'BG421',
  country: 'BGR',
  year: 2024,
  beneficiary_qid: 'Q3883853',
  kohesio_url: 'https://kohesio.ec.europa.eu/en/projects/Q7447902',
  beneficiaries: [{ gmr_id: '048aa257-77af-520e-8b2b-0dfd27fcbae6', name: 'ОБЩИНА АСЕНОВГРАД', country: 'BGR' }],
}

async function mountView(id = 'Q7447902') {
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [
      { path: '/grant/:id', component: GrantView },
      { path: '/:rest(.*)*', component: { template: '<div />' } },
    ],
  })
  await router.push(`/grant/${id}`)
  await router.isReady()
  const w = mount(GrantView, { global: { plugins: [router] } })
  await flushPromises()
  return w
}

beforeEach(() => { vi.clearAllMocks(); api.getGrant.mockResolvedValue(ASENOVGRAD) })

describe('GrantView', () => {
  it('shows the grant, its money and who received it', async () => {
    const w = await mountView()
    expect(api.getGrant).toHaveBeenCalledWith('Q7447902')
    expect(w.find('[data-testid="grant-title"]').text()).toContain('Asenovgrad')
    expect(w.find('[data-testid="grant-fact-eu_contribution"]').text()).toMatch(/11[.,\s]?899[.,\s]?055/)
    expect(w.find('[data-testid="grant-fact-cofinancing"]').text()).toBe('85%')
    const link = w.find('[data-testid="grant-beneficiaries"] a')
    expect(link.attributes('href')).toBe('/company/048aa257-77af-520e-8b2b-0dfd27fcbae6/profile')
    expect(w.find('[data-testid="grant-kohesio"]').attributes('href')).toBe(ASENOVGRAD.kohesio_url)
  })

  it('carries the discussions on the grant', async () => {
    const w = await mountView()
    expect(w.findComponent(DiscussionsPanel).props()).toMatchObject({ entityType: 'grant', entityId: 'Q7447902' })
  })

  it('says so when the source names no beneficiary', async () => {
    api.getGrant.mockResolvedValue({ ...ASENOVGRAD, beneficiaries: [] })
    const w = await mountView()
    expect(w.text()).toContain("doesn't name who received it")
  })

  it('offers the original title next to a translation', async () => {
    api.getGrant.mockResolvedValue({ ...ASENOVGRAD, title: 'Qualité de l’air', title_original: 'Air quality' })
    const w = await mountView()
    await w.find('.gr-toggle').trigger('click')
    expect(w.find('[data-testid="grant-title"]').text()).toBe('Air quality')
  })

  it('says when there is no such grant', async () => {
    api.getGrant.mockRejectedValue(Object.assign(new Error('HTTP 404'), { status: 404 }))
    const w = await mountView('Q0')
    expect(w.find('[data-testid="grant-not-found"]').exists()).toBe(true)
  })
})
