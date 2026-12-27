/**
 * A company's EU Transparency Register entries, from fontem-api
 * GET /companies/:id/lobbying. The fixture is that endpoint's shape, trimmed
 * from Opella's entry (prod, 2026-12-26), with an older entry whose values
 * the page has to fall back from, and one that gives next to nothing.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { mount, flushPromises, RouterLinkStub } from '@vue/test-utils'
import { makeTestI18n } from './helpers/i18n.js'

vi.mock('../../src/api/companies.js', () => ({ getCompanyLobbying: vi.fn() }))

import * as api from '../../src/api/companies.js'
import LobbyingPanel from '../../src/components/profile/LobbyingPanel.vue'
import { ApiError } from '../../src/api/apiError.js'

const act = (i) => ({
  celex: `3202${i}R000${i}`, title: `Regulation ${i} on health data`, doc_type: 'Regulation',
  date: `202${i}-02-11`, in_force: 'true',
})

const OPELLA = {
  disclosure_id: '2269134103674-43',
  name: 'Opella Healthcare Group SAS',
  acronym: null,
  category: 'Companies & groups',
  entity_form: 'SAS, société par actions simplifiée',
  country: 'FRANCE',
  country_code: 'FR',
  city: 'Neuilly-sur-Seine',
  registered_on: '2026-03-20',
  last_updated: null,
  active: true,
  declared_spend: { min_eur: 100000, max_eur: 199999, currency: 'EUR' },
  members_fte: 0.45,
  persons_involved: 3,
  ep_passes: 0,
  interests: ['Public health', 'Single market', 'A new area'],
  levels_of_interest: ['national', 'european'],
  goals: 'Opella est le challenger de l’automédication.',
  goals_original: 'Opella is the self-care challenger.',
  goals_lang: 'en',
  goals_translated: true,
  goals_summary: 'Opella fait pression pour des soins personnels simples.',
  goals_summary_lang: 'fr',
  website: 'https://www.opella.com',
  register_url: 'https://transparency-register.europa.eu/search-register-or-update/organisation-detail_en?id=2269134103674-43',
  page: '/lobbyist/2269134103674-43',
  filed_by: ['opella'],
  follows: {
    legal_acts: { total: 21, items: [1, 2, 3, 4, 5, 6, 7, 8].map(act) },
    procedures: {
      total: 2,
      items: [
        { process_id: '2025-0102', label: '2025/0102(COD)', stage: 'RDG1',
          title: 'Security of supply of critical medicinal products',
          url: 'https://oeil.europarl.europa.eu/oeil/en/procedure-file?reference=2025/0102(COD)' },
        { process_id: '2023-0131', label: '2023/0131(COD)', stage: null, title: null, url: null },
      ],
    },
  },
}

const OLD = {
  ...OPELLA,
  disclosure_id: '111-11',
  name: 'Opella Old Office',
  acronym: 'OOO',
  category: 'A category added since',
  country_code: 'not a code',
  city: null,
  active: false,
  registered_on: 'sometime in 2019',
  declared_spend: null,
  members_fte: null,
  persons_involved: null,
  ep_passes: null,
  interests: [],
  goals: 'Our goals, as written.',
  goals_original: 'Our goals, as written.',
  goals_translated: false,
  goals_summary: 'We lobby in English.',
  goals_summary_lang: 'en',
  website: null,
  page: '/lobbyist/111-11',
  follows: {
    legal_acts: { total: 1, items: [{ ...act(9), title: null }] },
    procedures: { total: 3, items: [{ process_id: '2019-0001', label: null, stage: null, title: 'A procedure', url: null }] },
  },
}

const BARE = {
  disclosure_id: '222-22',
  name: null,
  acronym: null,
  category: null,
  country: null,
  country_code: null,
  city: null,
  registered_on: null,
  active: null,
  declared_spend: null,
  members_fte: null,
  persons_involved: null,
  ep_passes: null,
  interests: null,
  goals: null,
  goals_summary: null,
  website: null,
  register_url: null,
  page: '/lobbyist/222-22',
  filed_by: ['opella-lei'],
  follows: { legal_acts: { total: 0, items: [] }, procedures: { total: 0, items: [] } },
}

const BODY = {
  gmr_id: 'opella', name: 'OPELLA HEALTHCARE GROUP SAS', registrations: [OPELLA, OLD, BARE],
  sources: [
    { name: 'Transparency Register', url: 'https://transparency-register.europa.eu/' },
    { name: 'A source without a page' },
  ],
}

beforeEach(() => { vi.clearAllMocks(); api.getCompanyLobbying.mockResolvedValue(BODY) })

async function mountPanel(gmrId = 'opella') {
  const wrapper = mount(LobbyingPanel, {
    props: { gmrId },
    global: { plugins: [makeTestI18n()], stubs: { RouterLink: RouterLinkStub } },
  })
  await flushPromises()
  return wrapper
}

const cards = (w) => w.findAll('[data-testid="company-lobbying-card"]')
const links = (el) => el.findAllComponents(RouterLinkStub).map((l) => l.props('to'))

describe('LobbyingPanel', () => {
  it('asks for the company by its gmr_id and reports how many entries it has', async () => {
    const w = await mountPanel()
    expect(api.getCompanyLobbying).toHaveBeenCalledWith('opella')
    expect(w.emitted('count')[0]).toEqual([3])
    expect(w.find('[data-testid="company-lobbying"]').exists()).toBe(true)
    expect(cards(w)).toHaveLength(3)
  })

  it('names each entry, links it to its lobbyist page, says since when and where', async () => {
    const card = cards(await mountPanel())[0]
    const name = card.find('[data-testid="company-lobbying-name"]')
    expect(name.text()).toBe('Opella Healthcare Group SAS')
    expect(links(card)).toContain('/lobbyist/2269134103674-43')
    expect(card.find('[data-testid="company-lobbying-category"]').text()).toBe('Companies & groups')
    expect(card.find('[data-testid="company-lobbying-since"]').text()).toBe('Registered on Mar 20, 2026')
    expect(card.text()).toContain('Neuilly-sur-Seine, France')
  })

  it('gives the declared figures, the spend band exactly, a zero as zero', async () => {
    const card = cards(await mountPanel())[0]
    expect(card.find('[data-testid="company-lobbying-spend"]').text()).toBe('€100,000 – €199,999')
    expect(card.find('[data-testid="company-lobbying-fte"]').text()).toBe('0.45')
    expect(card.find('[data-testid="company-lobbying-persons"]').text()).toBe('3')
    expect(card.find('[data-testid="company-lobbying-passes"]').text()).toBe('0')
  })

  it('shows interests as chips in the reader\'s language, a new one as written', async () => {
    const chips = cards(await mountPanel())[0].findAll('[data-testid="company-lobbying-interests"] li')
    expect(chips.map((c) => c.text())).toEqual(['Public health', 'Single market', 'A new area'])
  })

  it('gives the summary marked as machine-written, and its language when not the reader\'s', async () => {
    const card = cards(await mountPanel())[0]
    const summary = card.find('[data-testid="company-lobbying-summary"]')
    expect(summary.text()).toContain(OPELLA.goals_summary)
    expect(summary.text()).toContain('Summary written by machine')
    expect(card.find('[data-testid="company-lobbying-summary-lang"]').text()).toBe('Summary in French')
  })

  it('keeps the goals one click away, translated with the original on demand', async () => {
    const card = cards(await mountPanel())[0]
    expect(card.find('[data-testid="company-lobbying-goals-text"]').text()).toBe(OPELLA.goals)
    expect(card.find('[data-testid="company-lobbying-goals-note"]').text()).toContain('Machine translation (original: EN)')
    await card.find('[data-testid="company-lobbying-goals-toggle"]').trigger('click')
    expect(card.find('[data-testid="company-lobbying-goals-original"]').text()).toBe(OPELLA.goals_original)
    expect(card.find('[data-testid="company-lobbying-goals-toggle"]').text()).toBe('Hide original')
  })

  it('lists the legal acts it follows, each linking to its page, the first few until asked', async () => {
    const card = cards(await mountPanel())[0]
    const acts = card.findAll('[data-testid="company-lobbying-act"]')
    expect(acts).toHaveLength(6)
    expect(acts[0].text()).toContain('Regulation 1 on health data')
    expect(acts[0].text()).toContain('32021R0001')
    expect(links(card)).toContain('/act/32021R0001')
    expect(card.find('[data-testid="company-lobbying-files"]').text()).toContain('21 in all')
    const all = card.find('[data-testid="company-lobbying-files-all"]')
    expect(all.text()).toBe('Show all (10)')
    await all.trigger('click')
    expect(card.findAll('[data-testid="company-lobbying-act"]')).toHaveLength(8)
    expect(all.text()).toBe('Show fewer')
  })

  it('links a procedure to its file at the Observatory, by its title or else its number', async () => {
    const procedures = cards(await mountPanel())[0].findAll('[data-testid="company-lobbying-procedure"]')
    expect(procedures).toHaveLength(2)
    expect(procedures[0].find('a').attributes('href')).toBe(OPELLA.follows.procedures.items[0].url)
    expect(procedures[0].text()).toContain('Security of supply of critical medicinal products')
    expect(procedures[1].find('a').exists()).toBe(false)
    expect(procedures[1].text()).toContain('2023/0131(COD)')
  })

  it('links the full entry on the site and on the register', async () => {
    const card = cards(await mountPanel())[0]
    expect(card.find('[data-testid="company-lobbying-entry"]').text()).toBe('Full register entry')
    expect(card.find('[data-testid="company-lobbying-register"]').attributes('href')).toBe(OPELLA.register_url)
  })

  it('falls back to what the register wrote where the page cannot read a value', async () => {
    const card = cards(await mountPanel())[1]
    expect(card.text()).toContain('(OOO)')
    expect(card.text()).toContain('Inactive')
    expect(card.find('[data-testid="company-lobbying-category"]').text()).toBe('A category added since')
    expect(card.find('[data-testid="company-lobbying-since"]').text()).toBe('Registered on sometime in 2019')
    expect(card.text()).toContain('FRANCE')
    expect(card.find('dl').exists()).toBe(false)
    expect(card.find('[data-testid="company-lobbying-summary"]').text()).toContain('We lobby in English.')
    expect(card.find('[data-testid="company-lobbying-summary-lang"]').exists()).toBe(false)
    expect(card.find('[data-testid="company-lobbying-goals-text"]').text()).toBe('Our goals, as written.')
    expect(card.find('[data-testid="company-lobbying-goals-note"]').exists()).toBe(false)
    expect(card.find('[data-testid="company-lobbying-act"]').text()).toContain('32029R0009')
    expect(card.find('[data-testid="company-lobbying-files"]').text()).toContain('3 in all')
    expect(card.find('[data-testid="company-lobbying-files"]').text()).not.toContain('1 in all')
    expect(card.find('[data-testid="company-lobbying-procedure"]').text()).toBe('A procedure')
    expect(card.find('[data-testid="company-lobbying-files-all"]').exists()).toBe(false)
  })

  it('leaves out what an entry does not give', async () => {
    const card = cards(await mountPanel())[2]
    expect(card.find('[data-testid="company-lobbying-name"]').text()).toBe('222-22')
    expect(card.find('[data-testid="company-lobbying-category"]').exists()).toBe(false)
    expect(card.find('[data-testid="company-lobbying-since"]').exists()).toBe(false)
    expect(card.find('.lob-meta').text()).toBe('')
    expect(card.find('[data-testid="company-lobbying-interests"]').exists()).toBe(false)
    expect(card.find('[data-testid="company-lobbying-summary"]').exists()).toBe(false)
    expect(card.find('[data-testid="company-lobbying-goals"]').exists()).toBe(false)
    expect(card.find('[data-testid="company-lobbying-files"]').exists()).toBe(false)
    expect(card.find('[data-testid="company-lobbying-register"]').exists()).toBe(false)
    expect(links(card)).toEqual(['/lobbyist/222-22', '/lobbyist/222-22'])
  })

  it('credits the register', async () => {
    const w = await mountPanel()
    const sources = w.find('[data-testid="company-lobbying-sources"]')
    expect(sources.find('a').attributes('href')).toBe('https://transparency-register.europa.eu/')
    expect(sources.text()).toContain('Transparency Register; A source without a page')
  })

  it('reports nothing for a company without an entry, so the section leaves the page', async () => {
    api.getCompanyLobbying.mockResolvedValue({ ...BODY, registrations: [], sources: [] })
    const w = await mountPanel()
    expect(w.emitted('count')[0]).toEqual([0])
    expect(cards(w)).toHaveLength(0)
  })

  it('reports nothing for an unknown company', async () => {
    api.getCompanyLobbying.mockRejectedValue(new ApiError(404, 'no such company'))
    const w = await mountPanel()
    expect(w.emitted('count')[0]).toEqual([0])
    expect(w.find('[data-testid="company-lobbying-error"]').exists()).toBe(false)
  })

  it('says so when the entries cannot be loaded', async () => {
    api.getCompanyLobbying.mockRejectedValue(new ApiError(503, 'down'))
    const w = await mountPanel()
    expect(w.find('[data-testid="company-lobbying-error"]').text()).toBe('The lobbying register entries could not be loaded.')
    expect(w.emitted('count')[0]).toEqual([0])
  })

  it('asks again for another company, and keeps only the answer for the one it shows', async () => {
    let answerFirst
    let failSecond
    api.getCompanyLobbying
      .mockReturnValueOnce(new Promise((resolve) => { answerFirst = resolve }))
      .mockReturnValueOnce(new Promise((_resolve, reject) => { failSecond = reject }))
      .mockResolvedValueOnce({ ...BODY, registrations: [BARE] })
    const w = mount(LobbyingPanel, {
      props: { gmrId: 'first' },
      global: { plugins: [makeTestI18n()], stubs: { RouterLink: RouterLinkStub } },
    })
    await w.setProps({ gmrId: 'second' })
    await w.setProps({ gmrId: 'third' })
    await flushPromises()
    answerFirst(BODY)
    failSecond(new ApiError(503, 'down'))
    await flushPromises()
    expect(api.getCompanyLobbying).toHaveBeenLastCalledWith('third')
    expect(cards(w)).toHaveLength(1)
    expect(w.emitted('count')).toEqual([[1]])
  })
})
