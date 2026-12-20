/**
 * The parts the politician and debate pages are made of: who someone is,
 * what they said, how they voted.
 */
import { describe, it, expect } from 'vitest'
import { mount, RouterLinkStub } from '@vue/test-utils'
import { makeTestI18n } from './helpers/i18n.js'
import PoliticianIdentity from '../../src/components/parliament/PoliticianIdentity.vue'
import SpeechText from '../../src/components/parliament/SpeechText.vue'
import VoteRow from '../../src/components/parliament/VoteRow.vue'
import DebateRow from '../../src/components/parliament/DebateRow.vue'
import { dayLabel, groupColour, initialsOf } from '../../src/components/parliament/groups.js'

const put = (component, props, locale) => mount(component, {
  props, global: { plugins: [makeTestI18n(locale)], stubs: { RouterLink: RouterLinkStub } },
})
const by = (w, id) => w.find(`[data-testid="${id}"]`)

const KELLER = {
  person_id: '22858', name: 'Fabienne Keller', is_member: true, country: 'FRA',
  group: 'Renew', group_name: 'Renew Europe Group', party: 'Horizons', party_name: 'Horizons',
}

describe('PoliticianIdentity', () => {
  it('shows the group, the national party and the country', () => {
    const w = put(PoliticianIdentity, { person: KELLER })
    expect(by(w, 'politician-name').text()).toBe('Fabienne Keller')
    expect(by(w, 'group-badge').text()).toBe('Renew')
    expect(by(w, 'group-badge').attributes('title')).toBe('Renew Europe Group')
    expect(by(w, 'politician-party').text()).toBe('Horizons')
    expect(by(w, 'politician-country').text()).toContain('France')
    expect(w.text()).toContain('FK')
  })

  it('says on a card that a former member is one; their page says it in a sentence', () => {
    const person = { ...KELLER, in_office: false }
    expect(by(put(PoliticianIdentity, { person }), 'politician-former').text()).toBe('Former member of the European Parliament')
    expect(by(put(PoliticianIdentity, { person, size: 'page' }), 'politician-former').exists()).toBe(false)
    expect(by(put(PoliticianIdentity, { person: KELLER }), 'politician-former').exists()).toBe(false)
    // A head of state who addressed the Parliament never sat in it.
    const guest = { name: 'Gitanas Nausėda', is_member: false, in_office: false, role: 'President of Lithuania' }
    expect(by(put(PoliticianIdentity, { person: guest }), 'politician-former').exists()).toBe(false)
  })

  it('gives someone from outside the Parliament their role in place of an affiliation', () => {
    const w = put(PoliticianIdentity, {
      person: { name: 'Maroš Šefčovič', is_member: false, role: 'Member of the Commission' },
    })
    expect(by(w, 'politician-role').text()).toBe('Member of the Commission')
    for (const id of ['group-badge', 'politician-party', 'politician-country']) expect(by(w, id).exists()).toBe(false)
  })

  it('is a heading on their own page', () => {
    expect(put(PoliticianIdentity, { person: KELLER, nameTag: 'h1' }).find('h1').text()).toBe('Fabienne Keller')
  })
})

const SPEECH = {
  speech_id: 's1', language: 'pt', text: 'Senhora Presidente.\nObrigado.', text_en: 'Madam President.\nThank you.',
  translation_origin: 'machine', report_url: 'https://www.europarl.europa.eu/doceo/x',
}

describe('SpeechText', () => {
  it('opens in English for a reader of another language, and says a machine made it', async () => {
    const w = put(SpeechText, { speech: SPEECH })
    expect(w.text()).toContain('Madam President.')
    expect(w.find('[lang="en"]').exists()).toBe(true)
    expect(by(w, 'speech-translated').text()).toMatch(/machine/i)
    expect(by(w, 'speech-language').text()).toContain('Portuguese')
    await by(w, 'speech-language').trigger('click')
    expect(w.text()).toContain('Senhora Presidente.')
    expect(w.find('[lang="pt"]').exists()).toBe(true)
    expect(by(w, 'speech-translated').exists()).toBe(false)
  })

  it('opens in the original for a reader of that language', () => {
    expect(put(SpeechText, { speech: SPEECH }, 'pt').text()).toContain('Senhora Presidente.')
  })

  it('does not call a translator\'s work a machine\'s', () => {
    const w = put(SpeechText, { speech: { ...SPEECH, translation_origin: 'human' } })
    expect(by(w, 'speech-translated').text()).not.toMatch(/machine/i)
  })

  it('offers no other language where there is only the original', () => {
    const w = put(SpeechText, { speech: { ...SPEECH, text_en: null } })
    expect(w.text()).toContain('Senhora Presidente.')
    expect(by(w, 'speech-language').exists()).toBe(false)
  })

  it('cuts a long speech until asked for the rest', async () => {
    expect(by(put(SpeechText, { speech: SPEECH }), 'speech-more').exists()).toBe(false)
    const w = put(SpeechText, { speech: { ...SPEECH, text_en: 'word '.repeat(200) } })
    expect(w.find('.sx-words--cut').exists()).toBe(true)
    await by(w, 'speech-more').trigger('click')
    expect(w.find('.sx-words--cut').exists()).toBe(false)
    expect(by(w, 'speech-more').attributes('aria-expanded')).toBe('true')
  })

  it('prints what was said as text, never as markup', () => {
    const w = put(SpeechText, { speech: { ...SPEECH, text_en: '<img src=x onerror=alert(1)>' } })
    expect(w.find('img').exists()).toBe(false)
  })
})

describe('SpeechText with fact checks', () => {
  const SAID = {
    speech_id: 's9', kind: 'speech', language: 'de',
    text: 'Die Preise stiegen um 30 %. Die Arbeitslosigkeit liegt bei 6 %.',
    text_en: 'Prices rose by 30%. Unemployment is at 6%.', translation_origin: 'machine',
  }
  const CHECKS = [
    { speech_id: 's9', quote: 'Die Preise stiegen um 30 %.', quote_en: 'Prices rose by 30%.', claim: 'German prices rose by 30%.',
      verdict: 'not_supported', tone: 'false', summary: 'HICP: 21.4% from 2021 to 2025.', answer_id: 'a1' },
    { speech_id: 's9', quote: 'Die Arbeitslosigkeit liegt bei 6 %.', quote_en: 'Unemployment is at 6%.', claim: 'German unemployment is 6%.',
      verdict: 'cant_check', tone: 'undecided', summary: '', answer_id: null },
  ]
  const marks = (w) => w.findAll('[data-testid="speech-mark"]').map((m) => [m.text(), m.attributes('data-tone')])

  it('marks the checked words in the English it opens in, red, green or grey', () => {
    const w = put(SpeechText, { speech: SAID, checks: CHECKS })
    expect(marks(w)).toEqual([['Prices rose by 30%.', 'false'], ['Unemployment is at 6%.', 'undecided']])
    expect(w.find('[data-testid="speech-mark"]').attributes('title')).toBe('Not supported by the data')
  })

  it('marks the words as said in the original', async () => {
    const w = put(SpeechText, { speech: SAID, checks: CHECKS })
    await by(w, 'speech-language').trigger('click')
    expect(marks(w)[0]).toEqual(['Die Preise stiegen um 30 %.', 'false'])
  })

  it('opens the checks at a claim from the button at the end of its words, with how it was checked', async () => {
    const w = put(SpeechText, { speech: SAID, checks: CHECKS })
    expect(by(w, 'speech-checks').attributes('open')).toBeUndefined()
    const buttons = w.findAll('[data-testid="speech-mark-open"]')
    expect(buttons.map((b) => b.text())).toEqual(['1', '2'])
    expect(buttons[0].element.tagName).toBe('BUTTON')
    expect(buttons[0].attributes('aria-label')).toBe('Claim 1: Not supported by the data')
    await buttons[0].trigger('click')
    expect(by(w, 'speech-checks').attributes('open')).toBeDefined()
    const items = w.findAll('[data-testid="speech-check"]')
    expect(items[0].classes()).toContain('sx-check--chosen')
    expect(items[0].text()).toContain('HICP: 21.4% from 2021 to 2025.')
    expect(items[0].findComponent(RouterLinkStub).props('to')).toBe('/answers/a1')
    // A page the question check held is not linked.
    expect(items[1].findComponent(RouterLinkStub).exists()).toBe(false)
    expect(by(w, 'speech-checks').text()).toContain('Claims checked: 2')
  })

  it('shows no checks, and no marks, where nothing was checked', () => {
    const w = put(SpeechText, { speech: SAID })
    expect(by(w, 'speech-checks').exists()).toBe(false)
    expect(w.findAll('[data-testid="speech-mark"]')).toHaveLength(0)
  })
})

const VOTE = {
  vote_id: 'v1', date: '2026-11-25', title: 'A10-0211/2026', final: true, outcome: 'adopted',
  votes_for: 512, votes_against: 78, votes_abstention: 41,
}

describe('VoteRow', () => {
  it('names the procedure rather than the document number, with the result', () => {
    const w = put(VoteRow, { vote: { ...VOTE, position: 'against', procedures: [{ title: 'Soil monitoring' }] } })
    expect(by(w, 'vote-title').text()).toBe('Soil monitoring')
    expect(by(w, 'vote-position').text()).toBe('Against')
    expect(w.text()).toContain('512')
    expect(w.text()).toContain('25 Nov 2026')
  })

  it('has no position on a debate\'s page, where the vote is everyone\'s', () => {
    const w = put(VoteRow, { vote: VOTE })
    expect(by(w, 'vote-position').exists()).toBe(false)
    expect(by(w, 'vote-title').text()).toBe('A10-0211/2026')
  })

  it('says when they declared afterwards that they had meant another vote', () => {
    const w = put(VoteRow, { vote: { ...VOTE, position: 'for', meant: 'against' } })
    expect(by(w, 'vote-position').text()).toBe('For')
    expect(by(w, 'vote-meant').text()).toContain('Against')
  })

  it("says which amendment a vote was on, and links the law's page", () => {
    const w = put(VoteRow, { vote: {
      ...VOTE, final: false, subject: 'Am 12', laws: [{ celex: '32026R0001', url: 'https://eur-lex.europa.eu/x' }],
    } })
    expect(w.text()).toContain('Am 12')
    expect(w.findComponent(RouterLinkStub).props('to')).toBe('/act/32026R0001')
  })

  it('leaves out an outcome it has no word for, rather than printing a code', () => {
    const w = put(VoteRow, { vote: { ...VOTE, outcome: 'something_new' } })
    expect(by(w, 'vote-outcome').exists()).toBe(false)
    expect(w.text()).not.toContain('something_new')
  })
})

describe('DebateRow', () => {
  const debate = { debate_id: 'MTG-PL-2026-11-25-OJ-ITM-000010', title: 'Wildfires', date: '2026-11-25', speakers: 61, speeches: 74 }

  it('opens the debate, with its date and how many spoke', () => {
    const w = put(DebateRow, { debate })
    expect(w.findComponent(RouterLinkStub).props('to')).toBe('/debates/MTG-PL-2026-11-25-OJ-ITM-000010')
    expect(w.text()).toContain('61')
    expect(by(w, 'debate-law').exists()).toBe(false)
    expect(by(w, 'debate-contributions').exists()).toBe(false)
  })

  it('says how often a politician spoke in it, and that a law came of it', () => {
    const w = put(DebateRow, { debate: { ...debate, contributions: 3, laws: [{ celex: 'x' }] } })
    expect(by(w, 'debate-contributions').text()).toContain('3')
    expect(by(w, 'debate-law').exists()).toBe(true)
  })
})

describe('groups', () => {
  it('gives a group it does not know the neutral colour', () => {
    expect(groupColour('PPE')).not.toBe(groupColour('A new group'))
    expect(groupColour('A new group')).toBe(groupColour(undefined))
  })

  it('takes initials from the first and last name', () => {
    expect(initialsOf('Maria da Graça Carvalho')).toBe('MC')
    expect(initialsOf('Plato')).toBe('P')
    expect(initialsOf('')).toBe('?')
  })

  it('writes the day first, and keeps the day whatever the reader\'s clock', () => {
    expect(dayLabel('2026-11-25', 'en')).toBe('25 Nov 2026')
    expect(dayLabel(null, 'en')).toBe('')
    expect(dayLabel('soon', 'en')).toBe('soon')
  })
})
