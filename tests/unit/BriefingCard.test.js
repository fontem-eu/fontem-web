import { describe, it, expect } from 'vitest'
import { mount } from '@vue/test-utils'
import { createRouter, createMemoryHistory } from 'vue-router'
import { makeTestI18n } from './helpers/i18n.js'
import { createI18n } from 'vue-i18n'
import en from '../../src/locales/en.json'
import pt from '../../src/locales/pt.json'
import BriefingCard from '../../src/components/BriefingCard.vue'

const router = createRouter({
  history: createMemoryHistory(),
  routes: [{ path: '/:p(.*)*', component: { template: '<div />' } }],
})

function card(item) {
  return mount(BriefingCard, {
    props: { item: { _from: 'Public investment', _group: 'public-investment', _link: { kind: 'none' }, ...item } },
    global: { plugins: [router, makeTestI18n()] },
  })
}

const CONTRACT = {
  item_id: 'c1', item_time: '2026-09-11T00:00:00+00:00', rank_value: 34769555.3,
  title: 'Infraestruturas de Portugal S.A. awarded 34769555 EUR to CONSTRUÇÕES J.J.R. & FILHOS, S.A. and 1 other',
  summary: '10013994 - Empreitada "IP8(EN259)"',
  _where: 'Península de Setúbal › Continente',
  _link: { kind: 'internal', to: '/contract/7ff55f0d' },
}
const FACETS = {
  kind: 'contract', headline: 'Empreitada "IP8(EN259) - Limite Distrito Setúbal/Beja"',
  from: 'Infraestruturas de Portugal S.A.', from_more: 0,
  to: ['CONSTRUÇÕES J.J.R. & FILHOS, S.A.'], to_more: 1,
  value_eur: 34769555.3, red_flags: 1, single_bidder: true, tenders: 1,
}

describe('BriefingCard — hierarchy', () => {
  it('the headline is the contract title, not the sentence', () => {
    const w = card({ ...CONTRACT, facets: FACETS })
    expect(w.find('[data-testid="feed-briefing-what-c1"]').text()).toBe(FACETS.headline)
    // The sentence is gone: its parts have their own places now.
    expect(w.text()).not.toContain('awarded 34769555 EUR to')
  })

  it('the relation row is a structure: from → to +more', () => {
    const w = card({ ...CONTRACT, facets: FACETS })
    const rel = w.find('[data-testid="feed-briefing-relation-c1"]')
    expect(rel.text()).toContain('Infraestruturas de Portugal S.A.')
    expect(rel.text()).toContain('→')
    expect(rel.text()).toContain('CONSTRUÇÕES J.J.R. & FILHOS, S.A.')
    expect(rel.text()).toContain('+1')
  })

  it('the value is compact and currency-formatted', () => {
    const w = card({ ...CONTRACT, facets: FACETS })
    const v = w.find('[data-testid="feed-briefing-value-c1"]').text()
    // Intl compact notation: "€34.8M" in en. Assert the shape, not the
    // exact glyph order, which is locale data's business.
    expect(v).toMatch(/34\.8/)
    expect(v).toMatch(/M/)
    expect(v).not.toContain('34769555')
  })

  it('writes the date out, so nobody reads 11 September as 9 November', () => {
    const date = card({ ...CONTRACT, facets: FACETS }).find('time').text()
    expect(date).toMatch(/^11 Sept? 2026$/)
  })

  it('the header carries date, source and place', () => {
    const w = card({ ...CONTRACT, facets: FACETS })
    expect(w.find('[data-testid="feed-briefing-source"]').text()).toBe('Public investment')
    expect(w.find('[data-testid="feed-briefing-where-c1"]').text()).toBe('Península de Setúbal › Continente')
    expect(w.find('time').exists()).toBe(true)
  })

  it('names the platform\'s own briefing in the reader\'s language, any other as it was named', () => {
    // A Portuguese reader saw "Public investment" over every card (2026-12-05).
    const i18n = createI18n({ legacy: false, locale: 'pt', fallbackLocale: 'en', messages: { en, pt }, missingWarn: false, fallbackWarn: false })
    const source = (item) => mount(BriefingCard, {
      props: { item: { _link: { kind: 'none' }, ...CONTRACT, facets: FACETS, ...item } },
      global: { plugins: [router, i18n] },
    }).find('[data-testid="feed-briefing-source"]').text()
    expect(source({ _group: 'public-investment', _from: 'Public investment' })).toBe('Investimento público')
    expect(source({ _group: 'e2e-smoke', _from: 'E2E smoke' })).toBe('E2E smoke')
  })

  it('colours by group slug, not by the printed name', () => {
    const w = card({ ...CONTRACT, _group: 'corporate-influence', _from: 'Whatever the UI language says' })
    expect(w.classes()).toContain('bcard--corporate-influence')
  })
})

describe('BriefingCard — integrity badge', () => {
  const badge = (facets) => card({ ...CONTRACT, facets }).find('[data-testid="feed-briefing-integrity-c1"]')

  it('zero flags is said plainly, not left to silence', () => {
    const b = badge({ ...FACETS, red_flags: 0, single_bidder: false })
    expect(b.exists()).toBe(true)
    expect(b.classes()).toContain('bcard-badge--ok')
    expect(b.text()).toContain('No risk indicators')
  })

  it('one flag is counted, and says why when it can', () => {
    const b = badge({ ...FACETS, red_flags: 1, single_bidder: true })
    expect(b.classes()).toContain('bcard-badge--warn')
    expect(b.text()).toContain('1 risk indicator')
    expect(b.text()).toContain('single bidder')
  })

  it('two or more pluralises', () => {
    const b = badge({ ...FACETS, red_flags: 3 })
    expect(b.classes()).toContain('bcard-badge--bad')
    expect(b.text()).toContain('3 risk indicators')
  })

  it('an unassessed award is not painted green by default', () => {
    expect(badge({ ...FACETS, red_flags: null }).exists()).toBe(false)
    expect(badge({ ...FACETS, red_flags: undefined }).exists()).toBe(false)
  })
})

describe('BriefingCard — items that predate facets', () => {
  it('still renders: summary as headline, sentence as the relation row', () => {
    const w = card(CONTRACT)
    expect(w.find('[data-testid="feed-briefing-what-c1"]').text()).toBe(CONTRACT.summary)
    expect(w.text()).toContain('awarded 34769555 EUR to')
    expect(w.find('[data-testid="feed-briefing-relation-c1"]').exists()).toBe(false)
    expect(w.find('[data-testid="feed-briefing-integrity-c1"]').exists()).toBe(false)
  })

  it('an item with no headline at all makes its sentence the link', () => {
    const w = card({ item_id: 'l1', title: 'A lobby update', _link: { kind: 'internal', to: '/lobbyist/x' } })
    const a = w.find('[data-testid="feed-briefing-link-l1"]')
    expect(a.exists()).toBe(true)
    expect(a.text()).toBe('A lobby update')
    expect(w.find('[data-testid="feed-briefing-detail-l1"]').exists()).toBe(false)
  })

  it('still uses rank_value for the figure when facets carry no value', () => {
    const w = card(CONTRACT)
    expect(w.find('[data-testid="feed-briefing-value-c1"]').text()).toMatch(/34\.8/)
  })
})

describe('BriefingCard — modified contracts', () => {
  const chip = (facets) => card({ ...CONTRACT, facets }).find('[data-testid="feed-briefing-modified-c1"]')

  it('says "Modified" when the chain holds more than the award', () => {
    const w = chip({ ...FACETS, modified: true, award_ingested: true })
    expect(w.exists()).toBe(true)
    expect(w.text()).toBe('Modified')
  })

  it('says the award is not on file when the contract is known only through a modification', () => {
    const w = chip({ ...FACETS, modified: true, award_ingested: false })
    expect(w.text()).toContain('award not on file')
  })

  it('is silent for an unmodified award and for items that predate the facet', () => {
    expect(chip({ ...FACETS, modified: false }).exists()).toBe(false)
    expect(chip(FACETS).exists()).toBe(false)
  })
})

// A corporate-influence card: the registrant, and — the reason the
// summaries were made — what it lobbies for, in the reader's language.
describe('BriefingCard — what a lobby works for', () => {
  const LOBBY = {
    item_id: 'lobby:50878746386-39:2026-10-09', item_time: '2026-10-09T00:00:00+00:00',
    rank_value: 99999, title: 'Deutscher Brauer-Bund e.V. updated its EU lobbying declaration',
    summary: 'Trade and business associations',
    _from: 'Corporate influence', _group: 'corporate-influence',
    _link: { kind: 'internal', to: '/lobbyist/50878746386-39' },
    facets: { kind: 'lobby', headline: 'Deutscher Brauer-Bund e.V.', from: 'Deutscher Brauer-Bund e.V.',
      to: [], value_eur: 99999 },
  }
  const SUMMARY = 'Vertritt die Interessen der deutschen Brauwirtschaft gegenüber der EU.'

  it('says what the lobby works for, under its name, marked as machine-written', () => {
    const w = card({ ...LOBBY, facets: { ...LOBBY.facets, machine_summary: SUMMARY, machine_summary_lang: 'de' } })
    const summary = w.find(`[data-testid="feed-briefing-summary-${LOBBY.item_id}"]`)
    expect(summary.text()).toContain(SUMMARY)
    expect(summary.find('[lang="de"]').exists()).toBe(true)
    expect(summary.text()).toContain('Summary written by machine')
    expect(w.find(`[data-testid="feed-briefing-what-${LOBBY.item_id}"]`).text()).toBe('Deutscher Brauer-Bund e.V.')
  })

  it('says nothing more when no summary was found', () => {
    const w = card(LOBBY)
    expect(w.find(`[data-testid="feed-briefing-summary-${LOBBY.item_id}"]`).exists()).toBe(false)
  })

  it('does not repeat the lobby\'s name under its name', () => {
    const w = card({ ...LOBBY, facets: { ...LOBBY.facets, machine_summary: SUMMARY } })
    expect(w.find(`[data-testid="feed-briefing-relation-${LOBBY.item_id}"]`).exists()).toBe(false)
    // A contract's buyer → supplier row stays.
    const c = card({ ...CONTRACT, facets: FACETS })
    expect(c.find(`[data-testid="feed-briefing-relation-${CONTRACT.item_id}"]`).exists()).toBe(true)
  })
})

describe('BriefingCard — a debate', () => {
  const DEBATE = {
    item_id: 'd1', item_time: '2026-11-25T00:00:00+00:00', rank_value: 61, title: 'Wildfires: the European Parliament debated it',
    _from: 'European Parliament', _group: 'eu-parliament', _where: 'Portugal, Spain and 12 more',
    _link: { kind: 'internal', to: '/debates/MTG-PL-1' },
    facets: { kind: 'debate', headline: 'Wildfires', speakers: 61, speeches: 74 },
  }

  it('shows what was debated and how many spoke, never its rank as money', () => {
    const w = card(DEBATE)
    expect(w.find('[data-testid="feed-briefing-what-d1"]').text()).toBe('Wildfires')
    expect(w.find('[data-testid="feed-briefing-speakers-d1"]').text()).toBe('Speakers: 61')
    expect(w.find('[data-testid="feed-briefing-value-d1"]').exists()).toBe(false)
    expect(w.text()).not.toContain('€')
  })

  it('names no place and no parties: it has neither', () => {
    const w = card(DEBATE)
    expect(w.find('[data-testid="feed-briefing-where-d1"]').exists()).toBe(false)
    expect(w.find('[data-testid="feed-briefing-relation-d1"]').exists()).toBe(false)
  })
})
