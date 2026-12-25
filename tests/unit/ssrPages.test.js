/**
 * The server-rendered reading pages (src/ssr/pages.js) and the routing
 * that picks them (src/ssr/routes.js).
 *
 * These pages are what crawlers and LLM fetchers read, since neither runs
 * JavaScript. What has to hold: every API value is escaped, a missing
 * entity is a real 404 that nothing indexes, ids that carry slashes
 * survive as one path segment, and titles and descriptions stay inside
 * what search results show.
 */
import { describe, it, expect } from 'vitest'
import {
  answerHtml, answerPage, authorityPage, companyPage, connections, contractPage, countriesPage, countryPage,
  grantPage, homePage, lobbyistPage, notFoundPage, politicianPage, searchPage, paths,
  actPage, fundPage, sanctionPage, venuePage, MIN_INDEXED_WORDS, wordCount, contractContextSections,
} from '../../src/ssr/pages.js'
import { classify, looksAutomated } from '../../src/ssr/routes.js'
import { jsonForScript, renderHead } from '../../src/ssr/head.js'

const EVIL = '<script>alert(1)</script>"&\''
const ctx = { countryName: (c) => ({ DEU: 'Germany', PRT: 'Portugal', NLD: 'Netherlands' })[c] }

const COMPANY = {
  gmr_id: 'c1',
  company_name: 'ACME GmbH',
  country: 'DEU',
  contract_count: 3,
  total_contract_value_eur: 4_500_000,
  recent_contracts: [
    { ted_notice_id: '481931-2023', title: 'Frigates', value_eur: 4_000_000, award_date: '2023-08-08',
      authority: { authority_id: 'a1', name: 'Bundesamt' } },
  ],
  directors: [{ name: 'Jane Doe', role: 'CEO' }],
  group: { root_id: 'r1', root_name: 'ACME Holding', entity_count: 4, members: [{ gmr_id: 'm1', name: 'ACME Sub', contracts: 2 }] },
  wikidata_qid: 'Q42',
}

const GRAPH = {
  nodes: [
    { id: 'c1', type: 'Company', label: 'ACME GmbH', properties: { city: 'Berlin', lei: 'LEI123', aliases: ['ACME'] } },
    { id: 'p1', type: 'Company', label: 'Parent AG', properties: {} },
    { id: 's1', type: 'Company', label: 'Child BV', properties: {} },
    { id: 'd1', type: 'Disclosure', label: 'ACME lobbying', properties: { system: 'eu-transparency-register', disclosure_id: '123-45' } },
    { id: 'd2', type: 'Disclosure', label: 'A cohesion project', properties: { system: 'eu-cohesion', disclosure_id: 'Q99' } },
  ],
  edges: [
    { source: 'c1', target: 'p1', type: 'SUBSIDIARY_OF' },
    { source: 's1', target: 'c1', type: 'SUBSIDIARY_OF' },
    { source: 'd1', target: 'c1', type: 'FILED_BY' },
    { source: 'd2', target: 'c1', type: 'FILED_BY' },
  ],
}

describe('company page', () => {
  it('says what the profile says, with links a reader can follow', () => {
    const p = companyPage(COMPANY, GRAPH, ctx)
    expect(p.status).toBe(200)
    expect(p.canonicalPath).toBe('/company/c1')
    expect(p.html).toContain('<h1>ACME GmbH</h1>')
    expect(p.html).toContain('href="/contract/481931-2023"')
    expect(p.html).toContain('href="/authority/a1"')
    expect(p.html).toContain('href="/company/r1"') // the group's root
    expect(p.html).toContain('href="/company/m1"') // a group member
    // Ownership comes from the profile's group, never the raw edges.
    expect(p.html).not.toContain('href="/company/p1"')
    expect(p.html).toContain('href="/lobbyist/123-45"')
    expect(p.html).toContain('href="/grant/Q99"')
    expect(p.html).toContain('href="/country/DEU"')
    expect(p.description).toMatch(/registered in Germany/)
    expect(p.jsonLd.find((d) => d['@type'] === 'Organization').leiCode).toBe('LEI123')
    expect(p.jsonLd.some((d) => d['@type'] === 'BreadcrumbList')).toBe(true)
  })

  it('is a 404 that nothing indexes when the company does not exist', () => {
    // /companies/<id> answers 200 with a null name for an unknown id.
    const p = companyPage({ gmr_id: 'x', company_name: null }, null, ctx)
    expect(p.status).toBe(404)
    expect(p.robots).toBe('noindex')
    expect(p.canonicalPath).toBeNull()
  })

  it('escapes every value from the API', () => {
    const p = companyPage({ ...COMPANY, company_name: EVIL }, GRAPH, ctx)
    expect(p.html).not.toContain('<script>')
    expect(p.html).toContain('&lt;script&gt;')
  })
})

describe('connections', () => {
  it('sorts the neighbourhood into lobbying and grants', () => {
    const c = connections(GRAPH, 'c1')
    expect(c.lobbying.map((n) => n.id)).toEqual(['d1'])
    expect(c.grants.map((n) => n.id)).toEqual(['d2'])
  })
})

describe('contract lists', () => {
  it('read the flattened list shape: buyer and supplier as names beside their ids', () => {
    const p = authorityPage(
      { authority_id: 'a1', authority_name: 'IP', contract_count: 1, recent_contracts: [] },
      { contracts: [
        { ted_notice_id: 'n1', title: 'Rail', value_eur: 1e8, contractor: 'SACYR', contractor_gmr_id: 'g1', contractor_count: 6 },
        { ted_notice_id: '2017/S 250-528558', title: 'Old', value_eur: 5, value_quarantined: true },
      ] },
      ctx,
    )
    expect(p.html).toContain('<a href="/company/g1">SACYR</a> (+5)')
    expect(p.html).toContain('€100,000,000')
    // An OJ S reference links by its publication number, the form TED's URLs use.
    expect(p.html).toContain('<a href="/contract/528558-2017">Old</a>')
    expect(p.html).not.toContain('<td>€5</td>') // held back from totals, so not shown as fact
    const c = companyPage({ ...COMPANY, recent_contracts: [
      { ted_notice_id: 'n2', title: 'IRV', authority: 'Bundesamt', authority_id: 'a9', value_eur: null },
    ] }, null, ctx)
    expect(c.html).toContain('<a href="/authority/a9">Bundesamt</a>')
  })
})

describe('country names', () => {
  it('fall back to a built-in name when the trade list has none', () => {
    const p = companyPage(COMPANY, GRAPH, { countryName: () => undefined })
    expect(p.title).toBe('ACME GmbH (Germany) — Dargle')
  })

  it('drop the trade statistics\' "(incl. …)" qualifier', () => {
    const p = companyPage(COMPANY, GRAPH, { countryName: () => "Germany (incl. German Democratic Republic 'DD' from 1991)" })
    expect(p.title).toBe('ACME GmbH (Germany) — Dargle')
    expect(p.description).toMatch(/registered in Germany\./)
  })
})

describe('authority, contract, lobbyist, grant, country pages', () => {
  it('authority: names its suppliers and its spend', () => {
    const p = authorityPage(
      { authority_id: 'a1', authority_name: 'Infraestruturas de Portugal', country: 'PRT', contract_count: 1494, total_spend_eur: 2e9, recent_contracts: [] },
      { contracts: [{ ted_notice_id: 'n1', title: 'Rail', value_eur: 1e8, contractor: { gmr_id: 'c9', name: 'Builder SA' } }] },
      ctx,
    )
    expect(p.html).toContain('href="/company/c9"')
    expect(p.description).toMatch(/awarded 1,494 public contracts/)
    expect(p.jsonLd[0]['@type']).toBe('GovernmentOrganization')
    expect(p.description).not.toMatch(/As a supplier/)
  })

  it('authority that is also a company: says what it won, and its Recovery Fund money', () => {
    const p = authorityPage(
      { authority_id: 'a2', authority_name: 'SWIETELSKY Rail CZ s.r.o.', country: 'CZE', contract_count: 1,
        total_spend_eur: 1e6, recent_contracts: [],
        as_company: { gmr_id: 'c1', contract_count: 17, total_contract_value_eur: 6.5e8,
          recovery_fund: { total_eur: 2.5e6 } } },
      { contracts: [] },
      ctx,
    )
    // Mainly a supplier: the wins come first, inside the clamped description.
    expect(p.description).toMatch(/in Czechia\. As a supplier it won 17 public contracts worth €650/)
    expect(p.html).toContain('<dt>Contracts won as a supplier</dt><dd>17</dd>')
    expect(p.html).toContain('<dt>EU Recovery Fund received</dt><dd>€2,500,000</dd>')
    const unpriced = authorityPage(
      { authority_id: 'a3', authority_name: 'X', contract_count: 0, recent_contracts: [],
        as_company: { contract_count: 1, total_contract_value_eur: 0 } },
      { contracts: [] }, ctx)
    expect(unpriced.description).toMatch(/As a supplier it won 1 public contract\. No contracts it awarded/)
    expect(unpriced.html).not.toContain('Won (value)')
  })

  it('contract: an OJ S reference is addressed by its publication number', () => {
    const p = contractPage({ ted_notice_id: '2017/S 153-317645', title: 'Copiers', authority: {}, contractor: {} }, ctx)
    expect(p.canonicalPath).toBe('/contract/317645-2017')
    expect(paths.contract('a/b')).toBe('/contract/a%2Fb')
  })

  it('contract: a missing one is a 404', () => {
    expect(contractPage(null, ctx).status).toBe(404)
  })

  it("contract: a register's contract, which has no TED notice, is a page of its own", () => {
    // Every BASE contract no TED notice covers answered "Not found" (404).
    const p = contractPage({
      ted_notice_id: null, contract_key: 'base-pt:10449256', source: 'base-pt',
      title: 'Aquisição de Ferramentas para a Águas do Norte', award_date: '2024-01-10',
      authority: { authority_id: 'a1', name: 'Águas do Norte, S. A.' }, contractor: null,
      register: { source_id: '10449256',
        source_url: 'https://www.base.gov.pt/Base4/pt/detalhe/?type=contratos&id=10449256' },
    }, ctx)
    expect(p.status).toBe(200)
    expect(p.canonicalPath).toBe('/contract/base-pt%3A10449256')
    expect(p.html).toContain('Aquisição de Ferramentas para a Águas do Norte')
    expect(p.html).toContain('https://www.base.gov.pt/Base4/pt/detalhe/?type=contratos&amp;id=10449256')
    expect(p.html).toContain('BASE 10449256')
    expect(p.html).not.toContain('<dt>TED notice</dt>')
  })

  it('contract: a withheld supplier says not disclosed, quoting the name given for the winning bid', () => {
    const base = { ted_notice_id: '43688-2026', title: 'Comboios', authority: {}, contractor: null }
    const withheld = (extra) => contractPage({
      ...base, suppliers_withheld: [{ name_raw: 'Preencher', reason: 'generic.org_is_form_placeholder', ...extra }],
    }, ctx).html
    expect(withheld({})).toContain('<dt>Supplier</dt><dd>Not disclosed</dd>')
    expect(withheld({ declared_name: 'preencher' })).toContain('<dt>Supplier</dt><dd>Not disclosed</dd>')
    const html = withheld({ declared_name: `Alstom Ferroviária Portugal, S.A. ${EVIL}` })
    expect(html).toContain('<dd>Not disclosed. Name given for the winning bid: “Alstom Ferroviária Portugal, S.A. &lt;script&gt;')
    expect(html).not.toContain('<script>alert(1)</script>')
    expect(html).not.toMatch(/<dd><a[^>]*>Alstom/)
  })

  it('lobbyist: spend, goals and the register entry', () => {
    const p = lobbyistPage({
      disclosure_id: '000075850398-74', name: 'Biogasrat+ e.V.', category: 'Trade and business associations',
      country_iso: 'DEU', declared_spend: { min_eur: 10000, max_eur: 24999 }, goals: 'Biogas.', goals_lang: 'de',
      interests: ['Energy'], register_url: 'https://transparency-register.europa.eu/x',
    }, ctx)
    expect(p.html).toContain('<p lang="de">Biogas.</p>')
    expect(p.html).toContain('href="https://transparency-register.europa.eu/x"')
    expect(p.description).toMatch(/Declared lobbying spend/)
  })

  it('a link only becomes a link when it is http(s)', () => {
    const p = lobbyistPage({ disclosure_id: '1', name: 'X', website: 'javascript:alert(1)' }, ctx)
    expect(p.html).not.toContain('javascript:')
  })

  it('grant: beneficiaries link to their company', () => {
    const p = grantPage({
      disclosure_id: 'Q7389050', title: 'Innovation vouchers', country: 'CZE', eu_contribution: 3786.36,
      beneficiaries: [{ name: 'H.L.F. spol. s r.o.', gmr_id: 'b1' }], kohesio_url: 'https://kohesio.ec.europa.eu/en/projects/Q7389050',
    }, ctx)
    expect(p.html).toContain('href="/company/b1"')
    expect(p.jsonLd[0]['@type']).toBe('MonetaryGrant')
  })

  it('countries and a country', () => {
    const list = [{ code: 'PRT', label: 'Portugal', reporter: true }, { code: 'AFG', label: 'Afghanistan', reporter: false }]
    const all = countriesPage(list)
    expect(all.html).toContain('href="/country/PRT"')
    expect(all.html).not.toContain('Afghanistan')
    const one = countryPage({ code: 'PRT', label: 'Portugal', years: [{ year: 2025, months: 12, exports_eur: 8e10, imports_eur: 1e11 }] })
    expect(one.description).toMatch(/In 2025 it exported/)
    expect(countryPage(null).status).toBe(404)
  })
})

describe('politician page', () => {
  const KELLER = {
    politician: {
      person_id: '22858', name: 'Fabienne Keller', is_member: true, in_office: true, public_office: true,
      role: null, country: 'PRT', group: 'Renew', group_name: 'Renew Europe Group', party: 'Ren', party_name: 'Renaissance',
      groups: [{ code: 'Renew', name: 'Renew Europe Group', start_date: '2024-07-16', end_date: null }],
      parties: [{ code: 'Agir', name: 'Agir <b>', start_date: '2019-07-02', end_date: '2024-07-15' }],
      source_url: 'https://www.europarl.europa.eu/meps/en/22858',
    },
    counts: { speeches: 103, debates: 88, final_votes: { for: 1883, against: 103, abstention: 31 } },
  }
  const LISTS = {
    speeches: { results: [
      { date: '2026-11-26', language: 'fr', text: 'Monsieur le Président', text_en: 'Mr President', translation_origin: 'machine',
        debate: { debate_id: 'MTG-PL-2026-11-26-PVCRE-ITM-5', title: 'Ethical AI' } },
      { date: '2026-11-25', language: 'fr', text: EVIL, text_en: null, debate: null },
    ] },
    debates: { results: [{ debate_id: 'MTG-PL-2026-11-25-PVCRE-ITM-5', date: '2026-11-25', title: 'Own resources' }] },
    votes: { results: [{ date: '2026-11-26', title: 'Methane', position: 'against', outcome: 'adopted' }] },
  }

  it('says who they are, what they said and how they voted, and may be indexed', () => {
    // A real member's page runs to about a thousand words (2026-12-24 sample);
    // a few dozen votes bring the fixture over the thin-page line.
    const votes = Array.from({ length: 30 }, (_, i) => ({
      date: '2026-11-20', title: `Resolution ${i} on methane emissions from energy`, position: 'for', outcome: 'adopted' }))
    const p = politicianPage(KELLER, { ...LISTS, votes: { results: [...LISTS.votes.results, ...votes] } }, ctx)
    expect(p.robots).toBeUndefined()
    expect(p.canonicalPath).toBe('/politician/22858')
    expect(p.description).toContain('Fabienne Keller is a member of the European Parliament for Portugal, in the Renew Europe Group')
    expect(p.html).toContain('103 speeches in 88 debates')
    expect(p.html).toContain('1,883 for, 103 against, 31 abstained')
    expect(p.html).toContain('href="/debates/MTG-PL-2026-11-26-PVCRE-ITM-5"')
    expect(p.html).toContain('<td>Methane</td><td>Against</td><td>adopted</td>')
    expect(p.html).toContain('Agir &lt;b&gt;, 2019-07-02 to 2024-07-15')
    expect(p.jsonLd[0]).toMatchObject({ '@type': 'Person', jobTitle: 'Member of the European Parliament', sameAs: ['https://www.europarl.europa.eu/meps/en/22858'] })
  })

  it('labels a machine translation, and marks words left in their own language', () => {
    const { html } = politicianPage(KELLER, LISTS, ctx)
    expect(html).toContain('2026-11-26 (machine translation)</p><p>Mr President</p>')
    expect(html).toContain('<p lang="fr">&lt;script&gt;')
    expect(html).not.toContain('<script>alert(1)')
  })

  it('a former member is not called one now', () => {
    const p = politicianPage({ ...KELLER, politician: { ...KELLER.politician, in_office: false, role: 'Member of the Commission' } }, {}, ctx)
    expect(p.description).toContain('Fabienne Keller was a member')
    expect(p.jsonLd[0].jobTitle).toBe('Member of the Commission')
  })

  it('a guest of the Parliament stays out of search engines', () => {
    const guest = { person_id: '1', name: 'A Guest', is_member: false, public_office: false, role: 'Young Slovak born in 2004', groups: [], parties: [] }
    const p = politicianPage({ politician: guest, counts: { speeches: 1, debates: 0 } }, {}, ctx)
    expect(p.robots).toBe('noindex')
    expect(p.jsonLd.some((x) => x['@type'] === 'Person')).toBe(false)
    expect(p.html).toContain('<dd>1 speech</dd>')
    // An API that does not say yet who holds an office opens nobody's page.
    expect(politicianPage({ politician: { ...guest, public_office: undefined } }, {}, ctx).robots).toBe('noindex')
  })

  it('an unknown one is a 404', () => {
    expect(politicianPage(null, {}, ctx).status).toBe(404)
  })
})

describe('search page', () => {
  const graph = {
    results: [
      { type: 'company', id: 'c1', name: 'Siemens AG', country: 'DEU' },
      { type: 'eu_lobbying', id: '123-45', name: 'Siemens lobbying' },
      { type: 'eu_cohesion', id: 'Q1', name: 'A grant' },
      { type: 'contract', id: '2017/S 1-000002', name: 'Old notice' },
    ],
  }

  it('links each result to its page and stays out of indexes', () => {
    const p = searchPage('siemens', graph, [{ id: 's1', title: 'A story' }], ctx)
    expect(p.html).toContain('href="/company/c1"')
    expect(p.html).toContain('href="/lobbyist/123-45"')
    expect(p.html).toContain('href="/grant/Q1"')
    expect(p.html).toContain('href="/stories/s1"')
    // An OJ S reference links by its publication number.
    expect(p.html).toContain('href="/contract/000002-2017"')
    expect(p.robots).toBe('noindex, follow')
  })

  it('works without JavaScript: a GET form to /search', () => {
    const p = searchPage('', null, null, ctx)
    expect(p.html).toContain('<form class="sp-search-big" action="/search" method="get">')
    expect(p.html).toContain('name="q"')
  })

  it('escapes the query it echoes', () => {
    expect(searchPage(EVIL, { results: [] }, [], ctx).html).not.toContain('<script>')
  })

  it('a search that answered with nothing says so, and may be kept', () => {
    const p = searchPage('zzqx', { results: [] }, [], ctx)
    expect(p.html).toContain('Nothing matched')
    expect(p.transient).toBeUndefined()
    expect(searchPage('siemens', graph, [], ctx).transient).toBeUndefined()
  })

  it('a search that did not answer says so, and is transient so the server does not keep it', () => {
    const p = searchPage('siemens', null, [], ctx)
    expect(p.html).toContain('did not answer in time')
    expect(p.html).not.toContain('Nothing matched')
    expect(p.transient).toBe(true)
    expect(p.robots).toBe('noindex, follow')
    // Stories that did answer are still shown.
    const withStories = searchPage('siemens', null, [{ id: 's1', title: 'A story' }], ctx)
    expect(withStories.html).toContain('href="/stories/s1"')
    expect(withStories.transient).toBe(true)
  })
})

describe('home page', () => {
  it('says what Dargle is and lists the latest stories', () => {
    const p = homePage([{ id: 's1', title: 'Why X', abstract: 'Because Y.' }], [{ code: 'PRT', label: 'Portugal', reporter: true }])
    expect(p.html).toContain('checking claims about Europe against the numbers')
    expect(p.html).toContain('href="/stories/s1"')
    expect(p.html).toContain('href="/country/PRT"')
    expect(p.canonicalPath).toBe('/')
  })
})

describe('every page fits what a results page shows', () => {
  it('titles ≤ 60 characters, descriptions ≤ 160', () => {
    const long = 'A'.repeat(300)
    for (const p of [
      companyPage({ ...COMPANY, company_name: long }, GRAPH, ctx),
      authorityPage({ authority_id: 'a', authority_name: long, contract_count: 0 }, null, ctx),
      contractPage({ ted_notice_id: 'n', title: long }, ctx),
      lobbyistPage({ disclosure_id: '1', name: long, goals: long }, ctx),
      grantPage({ disclosure_id: 'Q', title: long, description: long }, ctx),
      politicianPage({ politician: { person_id: '1', name: long, is_member: true } }, {}, ctx),
      searchPage(long, { results: [] }, [], ctx),
      notFoundPage(),
    ]) {
      expect(p.title.length).toBeLessThanOrEqual(60)
      expect(p.description.length).toBeLessThanOrEqual(160)
    }
  })
})

describe('classify', () => {
  it('picks the entity routes and decodes their id once', () => {
    expect(classify('/company/c1')).toEqual({ kind: 'company', id: 'c1' })
    expect(classify('/fund/f1')).toEqual({ kind: 'fund', id: 'f1' })
    expect(classify('/venue/XPAR')).toEqual({ kind: 'venue', id: 'XPAR' })
    expect(classify('/act/32024R1689')).toEqual({ kind: 'act', id: '32024R1689' })
    expect(classify('/sanction/s1')).toEqual({ kind: 'sanction', id: 's1' })
    expect(classify('/authority/a1/')).toEqual({ kind: 'authority', id: 'a1' })
    expect(classify('/contract/317645-2017')).toEqual({ kind: 'contract', id: '317645-2017' })
    expect(classify('/lobbyist/123-45')).toEqual({ kind: 'lobbyist', id: '123-45' })
    expect(classify('/grant/Q1')).toEqual({ kind: 'grant', id: 'Q1' })
    expect(classify('/politician/22858')).toEqual({ kind: 'politician', id: '22858' })
    expect(classify('/country/prt')).toEqual({ kind: 'country', id: 'prt' })
    expect(classify('/stories/s1')).toEqual({ kind: 'story', id: 's1' })
  })

  it("moves an entity's old tab URL to the section that took its place", () => {
    expect(classify('/company/c1/contracts')).toEqual({ kind: 'redirect', location: '/company/c1#contracts' })
    expect(classify('/company/c1/income')).toEqual({ kind: 'redirect', location: '/company/c1#financials' })
    expect(classify('/company/c1/profile')).toEqual({ kind: 'redirect', location: '/company/c1' })
    expect(classify('/authority/a%2F1/graph/')).toEqual({ kind: 'redirect', location: '/authority/a%2F1#connections' })
    expect(classify('/company/c1/nonsense')).toEqual({ kind: 'redirect', location: '/company/c1' })
  })

  it('sends a link built from an OJ S reference to the publication number', () => {
    const to = { kind: 'redirect', location: '/contract/484950-2019' }
    expect(classify('/contract/2019%2FS%20200-484950')).toEqual(to)
    expect(classify('/contract/2019/S%20200-484950')).toEqual(to)
    expect(classify('/contract/2019/S%20200-484950/')).toEqual(to)
    expect(classify('/contract/2019/S%20200-48495').kind).toBe('app') // not a reference
  })

  it('home, search, countries', () => {
    expect(classify('/').kind).toBe('home')
    expect(classify('/search').kind).toBe('search')
    expect(classify('/countries').kind).toBe('countries')
  })

  it('private pages are not rendered, and are marked for no index', () => {
    for (const p of ['/admin', '/admin/users', '/account', '/login', '/my-stories', '/studio/p/1', '/stories/s1/edit', '/stories/s1/reviews/r1']) {
      expect(classify(p).kind, p).toBe('private')
    }
  })

  it('a person\'s page is kept out of search engines', () => {
    // People national registers name (Zucman Z2) are searchable on Dargle;
    // whether engines may index them is the owner's call, not made yet.
    expect(classify('/person/908812c5-8c02-50bb-ba65-069693f48715').kind).toBe('private')
  })

  it('everything else is the SPA\'s to answer', () => {
    expect(classify('/about').kind).toBe('app')
    expect(classify('/no-such-page').kind).toBe('app')
    expect(classify('/company/%E0%A4%A').kind).toBe('app') // undecodable id
  })
})

describe('looksAutomated', () => {
  it('tells crawlers from browsers', () => {
    expect(looksAutomated('Mozilla/5.0 (compatible; GPTBot/1.2; +https://openai.com/gptbot)')).toBe(true)
    expect(looksAutomated('Mozilla/5.0 AppleWebKit/537.36 (KHTML, like Gecko; compatible; ClaudeBot/1.0)')).toBe(true)
    expect(looksAutomated('Mozilla/5.0 (X11; Linux x86_64; rv:130.0) Gecko/20100101 Firefox/130.0')).toBe(false)
  })
})

describe('head', () => {
  it('JSON-LD cannot close its own script element', () => {
    const out = jsonForScript({ headline: '</script><script>alert(1)</script>' })
    expect(out).not.toContain('</script>')
    expect(JSON.parse(out).headline).toBe('</script><script>alert(1)</script>')
    expect(renderHead({ jsonLd: [{ a: '</script>' }] })).not.toMatch(/<\/script><\/script>/)
  })

  it('carries a robots directive when the page sets one', () => {
    expect(renderHead({ title: 't', robots: 'noindex' })).toContain('<meta name="robots" content="noindex"/>')
    expect(renderHead({ title: 't' })).not.toContain('name="robots"')
  })
})


describe('answerPage', () => {
  const ID = '2f1c0d5e-8a7b-4c3d-9e0f-1a2b3c4d5e6f'
  const ANSWER = {
    id: ID, question: `Did ${EVIL} get the most?`, quote: '', anonymous: true, listed: true,
    revision: 2, summary: 'Germany received the most.', created_at: '2026-11-01T09:00:00Z',
    current: {
      n: 2, created_at: '2026-11-01T10:00:00Z',
      body_md: '## Evidence\n\n- **1,234** contracts\n- 2 [sources](https://x)\n\n[[chart: By year]]\n\n'
        + `| a | b |\n|---|---|\n| ${EVIL} | 2 |\n\nPlain ${EVIL} text.`,
      // As kept before 2026-11-17: with a verdict, which is never shown.
      verdicts: [{ claim: 'Most', verdict: 'supported', summary: 'Yes.' }],
      gaps: [{ missing: 'plant progress', dataset: '' }],
    },
  }

  it('is routed by a UUID only', () => {
    expect(classify(`/answers/${ID}`)).toEqual({ kind: 'answer', id: ID })
    expect(classify('/answers/not-a-uuid').kind).toBe('app')
    expect(classify('/answers').kind).toBe('app')
  })

  it('writes the answer as escaped HTML, with its charts named', () => {
    const html = answerHtml(ANSWER.current.body_md)
    expect(html).toContain('<h2>Evidence</h2>')
    expect(html).toContain('<li><strong>1,234</strong> contracts</li>')
    expect(html).toContain('<li>2 sources</li>')
    expect(answerHtml('See [the notice](https://ted) and [x] [y](z) then [[[[ok')).toBe(
      '<p>See the notice and [x] y then [[[[ok</p>')
    expect(html).toContain('Chart: By year')
    expect(html).toContain('<table>')
    expect(html).not.toContain('<script>')
    expect(html).not.toContain('|---|')
  })

  it('a listed answer is a QAPage with its canonical address', () => {
    const p = answerPage(ANSWER)
    expect(p.status).toBe(200)
    expect(p.canonicalPath).toBe(`/answers/${ID}`)
    expect(p.robots).toBeUndefined()
    expect(p.description).toBe('Germany received the most.')
    expect(p.html).not.toContain('<script>alert')
    expect(p.html).toContain('published by the person who asked')
    const qa = p.jsonLd.find((j) => j['@type'] === 'QAPage')
    expect(qa.mainEntity.acceptedAnswer.author.name).toBe('Dargle')
    expect(p.title.length).toBeLessThanOrEqual(60)
  })

  it('shows each claim with its verdict and what the data shows', () => {
    const p = answerPage(ANSWER)
    expect(p.html).toContain('<h2>What the data shows</h2>')
    expect(p.html).toContain('<li>Supported: <strong>Most</strong> — Yes.</li>')
  })

  it.each([['not_supported', 'Not supported'], ['cant_check', 'Can&#39;t check yet'],
    ['missing_context', 'Missing context']])('a claim the check found %s says so', (verdict, label) => {
    const p = answerPage({ ...ANSWER, current: { ...ANSWER.current,
      verdicts: [{ claim: 'A claim', verdict, summary: 'The data.' }] } })
    expect(p.html).toContain(`<li>${label}: <strong>A claim</strong> — The data.</li>`)
  })

  it('a claim with no verdict, or one not known, has no label', () => {
    const p = answerPage({ ...ANSWER, current: { ...ANSWER.current,
      verdicts: [{ claim: 'A claim', summary: 'The data.' }, { claim: 'B', verdict: 'lie' }] } })
    expect(p.html).toContain('<li><strong>A claim</strong> — The data.</li>')
    expect(p.html).toContain('<li><strong>B</strong></li>')
  })

  it('a claim without a summary shows the claim alone', () => {
    const p = answerPage({ ...ANSWER, current: { ...ANSWER.current, verdicts: [{ claim: 'Alone' }] } })
    expect(p.html).toContain('<li><strong>Alone</strong></li>')
  })

  it('an answer not listed is not indexed and carries no QAPage', () => {
    const p = answerPage({ ...ANSWER, listed: false })
    expect(p.robots).toBe('noindex')
    expect(p.jsonLd.find((j) => j['@type'] === 'QAPage')).toBeUndefined()
  })

  it('no answer is a 404', () => {
    expect(answerPage(null).status).toBe(404)
  })
})

describe('company page, everything on one page', () => {
  const FILINGS = {
    total: 1141,
    items: [{ id: 'ACT/1', date: '2026-01-29', kind: 'Inside Information', kind_label: 'Inside Information',
      title: 'RESULTATS ANNUELS 2025', title_lang: 'fr', url: 'https://echanges.dila.gouv.fr/x.pdf' }],
  }
  const MARKET = {
    listings: { total: 1, rows: [{ isin: 'FR0000121014', ticker: 'MC', mic: 'XPAR', venue: 'EURONEXT PARIS', venue_known: true }] },
    operated_venues: [{ mic: 'ALXP', name: 'EURONEXT GROWTH PARIS' }],
    sanctions: [{ entity_id: 's1', name: 'ACME (sanctioned)' }],
  }

  it('lists the filings, the listings with their venues, venues operated and sanctions', () => {
    const p = companyPage(COMPANY, GRAPH, ctx, { filings: FILINGS, market: MARKET })
    expect(p.html).toContain('Regulated filings (France&#39;s AMF)')
    expect(p.html).toContain('href="https://echanges.dila.gouv.fr/x.pdf"')
    expect(p.html).toContain('lang="fr"')
    expect(p.html).toContain('Showing the latest 1 of 1,141.')
    expect(p.html).toContain('href="/venue/XPAR"')
    expect(p.html).toContain('href="/venue/ALXP"')
    expect(p.html).toContain('href="/sanction/s1"')
    expect(p.html).toContain('It appears on the EU sanctions list. It filed 1,141 regulated documents')
  })

  it('reads as before when the extra reads are missing', () => {
    const p = companyPage(COMPANY, GRAPH, ctx)
    expect(p.html).not.toContain('Regulated filings')
  })
})

describe('the new entity pages', () => {
  it('a fund: canonical URL, facts, listings', () => {
    const p = fundPage({ gmr_id: 'f1', name: 'ISHARES III', lei: 'L1', country: 'IRL', counts: { listings: 3 } },
      { listings: { total: 3, rows: [{ isin: 'IE1', mic: 'XLON', venue: 'LSE', venue_known: true }] } }, ctx)
    expect(p.canonicalPath).toBe('/fund/f1')
    expect(p.html).toContain('<h1>ISHARES III</h1>')
    expect(p.html).toContain('href="/venue/XLON"')
    expect(p.jsonLd[0].leiCode).toBe('L1')
    expect(fundPage(null).status).toBe(404)
  })

  it('a venue: its kind, operator and who trades there', () => {
    const p = venuePage({ mic: 'XPAR', name: 'EURONEXT PARIS', market_category: 'RMKT', country: 'FRA',
      operator: { kind: 'company', id: 'op1', name: 'EURONEXT PARIS SA' }, listings: 31, segments: [] },
    { rows: [{ party: { kind: 'fund', id: 'f1', name: 'A FUND' }, listings: 2 }] }, ctx)
    expect(p.description).toContain('is a regulated market')
    expect(p.html).toContain('href="/company/op1"')
    expect(p.html).toContain('href="/fund/f1"')
    expect(venuePage(null).status).toBe(404)
  })

  it('a legal act: Legislation JSON-LD, votes, lobbyists, related acts', () => {
    const p = actPage({
      celex: '32024R1689', title: 'Artificial Intelligence Act', doc_type: 'Regulation', date_document: '2024-06-13',
      in_force: 'true', eurlex_url: 'https://eur-lex.europa.eu/legal-content/EN/TXT/?uri=CELEX:32024R1689',
      lobbyists: { total: 1, rows: [{ id: 'l1', name: 'A Lobby' }] }, sanctions: { total: 0, rows: [] },
      procedures: [{ label: '2021/0106(COD)', title: 'AI Act', votes: [{ date: '2024-03-13', votes_for: 523, votes_against: 46, votes_abstention: 49 }] }],
      related: { amended_by: { total: 1, rows: [{ celex: '32025R0001', title: 'Amendment' }] } }, petitions: [],
    })
    expect(p.jsonLd[0]['@type']).toBe('Legislation')
    expect(p.jsonLd[0].legislationLegalForce).toBe('InForce')
    expect(p.html).toContain('href="/lobbyist/l1"')
    expect(p.html).toContain('href="/act/32025R0001"')
    expect(p.html).toContain('523 for, 46 against, 49 abstentions')
    expect(p.description).toContain('1 lobbyist on the EU Transparency Register')
  })

  it("a sanctioned person's page is kept out of search engines; an entity's is not", () => {
    const person = sanctionPage({ entity_id: 's1', name: EVIL, subject_type: 'person', aliases: [] }, ctx)
    expect(person.robots).toBe('noindex')
    expect(person.jsonLd.map((j) => j['@type'])).toEqual(['BreadcrumbList'])
    expect(person.html).not.toContain('<script>alert(1)</script>')
    // An entity's page answers to the length rule like any record's.
    const entity = sanctionPage({ entity_id: 's2', name: 'Rosbank', subject_type: 'entity', aliases: ['Rosbank PJSC'],
      acts: [{ celex: '32014R0269', title: 'Regulation 269/2014' }] }, ctx)
    expect(entity.robots).toBe('noindex, follow')
    expect(entity.html).toContain('href="/act/32014R0269"')
    const aliases = Array.from({ length: 30 }, (_, i) => `Rosbank public joint stock company branch ${i}`)
    const full = sanctionPage({ entity_id: 's2', name: 'Rosbank', subject_type: 'entity', aliases,
      listing_reason: 'A bank owned by a sanctioned group, providing services to the defence sector.' }, ctx)
    expect(full.robots).toBeUndefined()
    expect(sanctionPage(null).status).toBe(404)
  })

  it('paths for the new kinds encode their id as one segment', () => {
    expect(paths.venue('XPAR')).toBe('/venue/XPAR')
    expect(paths.act('32024R1689')).toBe('/act/32024R1689')
    expect(paths.sanction('a/b')).toBe('/sanction/a%2Fb')
    expect(paths.fund('f 1')).toBe('/fund/f%201')
  })
})


describe('what the profile endpoints add', () => {
  const FUNDAMENTALS = {
    currency: 'EUR', data_source: 'esef',
    market_snapshot: { market_cap: 179e9, current_price: 360.2, currency: 'EUR', week_52_low: 357, week_52_high: 654 },
    ratios_summary: { avg_roe: 22.1356, avg_npm: 16.48 },
    per_year: [
      { year: 2025, revenue: 80.8e9, net_income: 10.9e9, total_assets: 142e9, equity: 67.5e9 },
      { year: 2024, revenue: 84.7e9, net_income: 12.6e9, total_assets: 149e9, equity: 67.5e9 },
    ],
  }
  const OWNERSHIP = {
    owners: { total: 1, items: [{ party: { kind: 'company', id: 'd1', name: 'DIOR SE' }, stake: { pct_capital: 42.48, pct_votes: 56.38, as_of: '2026-11-26' } }] },
    holdings: { total: 0, items: [] },
    directors: { total: 1, items: [{ party: { kind: 'person', id: 'p9', name: 'Ann Smith' }, seat: { role: 'Administrateur' } }] },
    board_seats: { total: 1, items: [{ party: { kind: 'company', id: 'k1', name: 'KENZO' }, seat: { role: 'Administrateur' } }] },
    group: { parents: [], subsidiaries: { total: 70, items: [{ party: { kind: 'company', id: 's1', name: 'CELINE' } }] } },
    declared_changes: [{ date: '2026-11-20', holder: 'Agache', direction: 'up', thresholds: [5], pct_capital: 7.28, notice: '226C2162', url: 'https://bdif.amf-france.org/x.pdf' }],
    sources: [{ name: 'GLEIF Level 2', url: 'https://www.gleif.org/l2' }],
  }
  const WIKIDATA = {
    qid: 'Q42', url: 'https://www.wikidata.org/wiki/Q42', description: 'french luxury conglomerate',
    facts: [
      { property: 'P571', label: 'inception', values: [{ value: '1987' }] },
      { property: 'P17', label: 'country', values: [{ qid: 'Q142', label: 'France' }] },
      { property: 'P856', label: 'official website', values: [{ url: 'https://www.acme.example/' }] },
    ],
  }
  const LARGEST = {
    contract_count: 40,
    contracts: [
      { ted_notice_id: 'n1', title: 'Fuel', value_eur: 5e6, cpv: '09134100', authority: 'Bundesamt', authority_id: 'a1' },
      { ted_notice_id: 'n2', title: 'Fuel 2', value_eur: 2e6, cpv: '09130000', authority: 'Bundesamt', authority_id: 'a1' },
      { ted_notice_id: 'n3', title: 'Roads', value_eur: 3e6, cpv: '45233120', authority: 'Stadt Köln', authority_id: 'a2' },
      { ted_notice_id: 'n4', title: 'Held', value_eur: 9e9, value_quarantined: true, cpv: '45000000', authority: 'Stadt Köln', authority_id: 'a2' },
    ],
  }
  const extras = {
    fundamentals: FUNDAMENTALS, ownership: OWNERSHIP, wikidata: WIKIDATA, largest: LARGEST,
    regions: { regions: [{ nuts_code: 'DE', label: 'Germany', value: 12 }, { nuts_code: 'AT', label: 'Austria', value: 0 }] },
    grants: { grant_count: 1, grants: [{ disclosure_id: 'Q7', title: 'Innovation voucher', programme: 'Competitiveness CZ', eu_contribution: 3786, year: 2023 }] },
    discussions: { items: [{ id: 'd77', title: 'Who pays for the fuel?', comments: 3 }] },
  }
  const p = companyPage(COMPANY, GRAPH, ctx, extras)

  it('states the accounts, year by year, and says where they come from', () => {
    expect(p.html).toContain('<h2>Financials</h2>')
    expect(p.html).toContain('<td>2025</td><td>€80.8bn</td>')
    expect(p.html).toContain('22.14%')
    expect(p.html).toContain('ESEF')
    expect(p.description).toMatch(/In 2025 it reported revenue of €80.8bn and net income of €10.9bn\./)
  })

  it('names owners with their stakes, and links people, subsidiaries and seats', () => {
    expect(p.html).toContain('<a href="/company/d1">DIOR SE</a></td><td>42.48%</td><td>56.38%</td>')
    expect(p.html).toContain('<a href="/person/p9">Ann Smith</a>, Administrateur')
    expect(p.html).toContain('<a href="/company/s1">CELINE</a>')
    expect(p.html).toContain('Showing 1 of 70 subsidiaries.')
    expect(p.html).toContain('<a href="/company/k1">KENZO</a>')
    expect(p.html).toContain('rose above 5%')
    expect(p.html).toContain('href="https://bdif.amf-france.org/x.pdf"')
    // The profile's own lists step aside for the linked ones.
    expect(p.html).not.toContain('<h2>Directors</h2>')
    expect(p.html).not.toContain('<h2>Group members</h2>')
  })

  it('says what Wikidata says, and carries it into the structured data', () => {
    expect(p.html).toContain('<h2>About</h2>')
    expect(p.html).toContain('French luxury conglomerate.')
    expect(p.html).toContain('acme.example')
    expect(p.html).not.toContain('<dt>Country</dt><dd>France</dd>') // the page's own country stands
    const org = p.jsonLd.find((d) => d['@type'] === 'Organization')
    expect(org.description).toBe('French luxury conglomerate')
    expect(org.foundingDate).toBe('1987')
    expect(org.sameAs).toEqual(['https://www.wikidata.org/wiki/Q42', 'https://www.acme.example/'])
    expect(org.subOrganization).toEqual([{ '@type': 'Organization', name: 'CELINE', url: 'https://dargle.eu/company/s1' }])
  })

  it('ranks buyers and sectors by value, never counting a held-back value', () => {
    expect(p.html).toContain('<h2>Main buyers</h2>')
    expect(p.html).toContain('<a href="/authority/a1">Bundesamt</a></td><td>2</td><td>€7,000,000</td>')
    expect(p.html).toContain('<a href="/authority/a2">Stadt Köln</a></td><td>2</td><td>€3,000,000</td>')
    expect(p.html).toContain('Petroleum products, fuel, electricity and other sources of energy</td><td>2</td>')
    expect(p.html).toContain('Construction work</td><td>2</td><td>€3,000,000</td>')
    expect(p.html).toContain('Counted over its 4 largest contracts by value.')
    expect(p.html).toContain('<h2>Largest public contracts</h2>')
  })

  it('lists regions with contracts, EU grants and discussions', () => {
    expect(p.html).toContain('<td>Germany</td><td>12</td>')
    expect(p.html).not.toContain('<td>Austria</td>')
    expect(p.html).toContain('<a href="/grant/Q7">Innovation voucher</a></td><td>Competitiveness CZ</td><td>€3,786</td><td>2023</td>')
    expect(p.html).toContain('<a href="/discussions/d77">Who pays for the fuel?</a> — 3 comments')
  })

  it('leaves out what it was not told, and escapes what it was', () => {
    const bare = companyPage(COMPANY, GRAPH, ctx, {})
    for (const h of ['Financials', 'About', 'Shareholders', 'Main buyers', 'Discussions']) {
      expect(bare.html).not.toContain(`<h2>${h}</h2>`)
    }
    const evil = companyPage(COMPANY, GRAPH, ctx, {
      ownership: { owners: { items: [{ party: { kind: 'company', id: 'x', name: EVIL }, stake: {} }] } },
      wikidata: { description: EVIL, facts: [{ property: 'P1', label: EVIL, values: [{ value: EVIL }] }] },
      discussions: { items: [{ id: 'd', title: EVIL }] },
    })
    expect(evil.html).not.toContain('<script>alert(1)</script>')
  })

  it('states the accounts in the currency they were filed in', () => {
    const usd = companyPage(COMPANY, GRAPH, ctx, { fundamentals: { currency: 'USD', per_year: [{ year: 2024, revenue: 3e9 }] } })
    expect(usd.html).toContain('<td>2024</td><td>US$3bn</td>')
  })
})

describe('the public body page, in full', () => {
  const PROFILE = {
    authority_id: 'a1', authority_name: 'Bundesamt', country: 'DEU', contract_count: 40, total_spend_eur: 9e6,
    recent_contracts: [{ ted_notice_id: 'old', title: 'Profile recent' }], wikidata_qid: 'Q5',
    as_company: { gmr_id: 'c9', contract_count: 2, total_contract_value_eur: 1e6 },
  }
  const LARGEST = { contract_count: 40, contracts: [
    { ted_notice_id: 'n1', title: 'Ships', value_eur: 8e6, cpv: '34500000', contractor: 'Werft AG', contractor_gmr_id: 'w1' },
    { ted_notice_id: 'n2', title: 'Withheld', value_eur: 1e6, cpv: '34500000', contractor: null, supplier_withheld_count: 1 },
  ] }
  const p = authorityPage(PROFILE, LARGEST, ctx, {
    recent: { contracts: [{ ted_notice_id: 'r1', title: 'Newest', contractor: 'Werft AG', contractor_gmr_id: 'w1' }] },
    regions: { regions: [] },
    countries: { regions: [{ nuts_code: 'DE', label: 'Germany', value: 30 }] },
    wins: { contracts: [{ ted_notice_id: 'won1', title: 'Consulting', authority: 'Land Berlin', authority_id: 'b1', value_eur: 1e6 }] },
    wikidata: { qid: 'Q5', description: 'federal agency', facts: [] },
    discussions: { items: [] },
  })

  it('ranks its suppliers and sectors, skipping a supplier the notice withheld', () => {
    expect(p.html).toContain('<h2>Main suppliers</h2>')
    expect(p.html).toContain('<a href="/company/w1">Werft AG</a></td><td>1</td><td>€8,000,000</td>')
    expect(p.html).toContain('Transport equipment and auxiliary products to transportation</td><td>2</td><td>€9,000,000</td>')
  })

  it('reads the recent list the page asked for, regions by country when none finer, and what it won', () => {
    expect(p.html).toContain('<a href="/contract/r1">Newest</a>')
    expect(p.html).not.toContain('Profile recent')
    expect(p.html).toContain('<h2>Where its suppliers are</h2>')
    expect(p.html).toContain('<td>Germany</td><td>30</td>')
    expect(p.html).toContain('<h2>Contracts it won as a supplier</h2>')
    expect(p.html).toContain('<a href="/authority/b1">Land Berlin</a>')
    expect(p.html).toContain('Federal agency.')
    expect(p.jsonLd[0].description).toBe('Federal agency')
  })
})

describe('the fund page, with its owners and Wikidata', () => {
  it('adds them when the endpoints have them', () => {
    const p = fundPage({ gmr_id: 'f1', name: 'ISHARES III', country: 'IRL', wikidata_qid: 'Q8' }, null, ctx, {
      ownership: { group: { parents: [{ party: { kind: 'fund', id: 'u1', name: 'ISHARES UMBRELLA' } }], subsidiaries: { items: [] } } },
      wikidata: { qid: 'Q8', description: 'irish umbrella fund', facts: [] },
    })
    expect(p.html).toContain('<h2>Parent companies</h2>')
    expect(p.html).toContain('<a href="/fund/u1">ISHARES UMBRELLA</a>')
    expect(p.html).toContain('Irish umbrella fund.')
  })
})

describe('thin pages', () => {
  // 2026-12-24: Search Console left most thin record pages "crawled,
  // currently not indexed". A record page under MIN_INDEXED_WORDS asks not
  // to be indexed and keeps its links followed.
  const contracts = (n) => Array.from({ length: n }, (_, i) => ({
    ted_notice_id: `${100000 + i}-2023`, title: `Maintenance of municipal heating plants, lot ${i}`,
    value_eur: 100_000 + i, award_date: '2023-08-08', authority: { authority_id: `a${i}`, name: `Stadt Musterhausen ${i}` } }))

  it('counts the words a page says, not its markup', () => {
    expect(wordCount('<p class="x">Two <a href="/y">words</a></p> &amp; — ·')).toBe(2)
    expect(wordCount('<td>€4,000,000</td><td>2023-08-08</td>')).toBe(2)
    expect(wordCount('Citizens&#39; initiatives &quot;now&quot;')).toBe(3)
  })

  it('counts in one pass, however many unclosed "<" it is given', () => {
    const t = Date.now()
    expect(wordCount('<'.repeat(200_000) + ' word')).toBe(0)
    // An unclosed tag runs to the end, as it would for a parser.
    expect(wordCount('a <'.repeat(100_000))).toBe(1)
    expect(wordCount('a <b> '.repeat(100_000))).toBe(100_000)
    expect(Date.now() - t).toBeLessThan(1000)
  })

  it('a company with little to say is followed but not indexed', () => {
    const p = companyPage({ gmr_id: 'c9', company_name: 'Tiny GmbH', country: 'DEU', contract_count: 1,
      total_contract_value_eur: 10_000, recent_contracts: contracts(1) }, { nodes: [], edges: [] }, ctx)
    expect(wordCount(p.html.split('<main')[1])).toBeLessThan(MIN_INDEXED_WORDS + 40)
    expect(p.robots).toBe('noindex, follow')
  })

  it('a company with enough to say may be indexed', () => {
    const p = companyPage({ ...COMPANY, recent_contracts: contracts(12) }, GRAPH, ctx)
    expect(p.robots).toBeUndefined()
  })

  it('a contract that only restates its notice is followed but not indexed', () => {
    const p = contractPage(CONTRACT_024281, ctx)
    expect(p.robots).toBe('noindex, follow')
  })

  it('a contract with what the record says around it may be indexed', () => {
    const p = contractPage({ ...CONTRACT_024281, cpv_main: '09300000' }, ctx, CONTEXT_024281)
    expect(wordCount(p.html.split('<main')[1])).toBeGreaterThan(MIN_INDEXED_WORDS + 50)
    expect(p.robots).toBeUndefined()
  })

  it('a robots value given outright wins over the count', () => {
    expect(notFoundPage('company').robots).toBe('noindex')
    const guest = sanctionPage({ entity_id: 's1', name: 'Someone', subject_type: 'person' }, ctx)
    expect(guest.robots).toBe('noindex')
  })

  it('pages that are not records keep their own rules', () => {
    expect(homePage([], []).robots).toBeUndefined()
    expect(countriesPage([]).robots).toBeUndefined()
  })
})

// 024281-2014 as prod answered on 2026-12-25 (trimmed): the notice, then
// what /contracts/{id}/context adds to it.
const CONTRACT_024281 = {
  ted_notice_id: '024281-2014', title: 'Dostawa energii elektrycznej',
  authority: { authority_id: 'a1', name: 'Częstochowa University of Technology' },
  contractor: { gmr_id: 'c1', name: 'PGE Obrót S.A.' },
  value_eur: 498_791, award_date: '2014-01-23', integrity: { tenders_received: 6 },
}
const CONTEXT_024281 = {
  ted_notice_id: '024281-2014', contract_key: '024281-2014',
  cpv: { code: '09300000', division: '09' },
  buyer: { authority_id: 'a1', name: 'Częstochowa University of Technology' },
  supplier: {
    gmr_id: 'c1', name: 'PGE Obrót S.A.', country: 'POL', contracts: 1210, value_eur: 2.5e8, buyers: 444,
    top_buyers: [
      { authority_id: 'b1', name: 'Grodzisk Mazowiecki Commune', contracts: 12, value_eur: 18_343_253.51 },
      { authority_id: 'b2', name: 'Mazowiecka Energy Agency Ltd.', contracts: 9, value_eur: 20_000_053.38 },
      { authority_id: 'b3', name: 'Nicolaus Copernicus University in Toruń', contracts: 8, value_eur: 10_562_924.74 },
    ],
  },
  pair: {
    contracts: 2, value_eur: 1_004_322.91, first: '2015-12-26', last: '2020-02-10',
    items: [
      { ted_notice_id: '064209-2020', contract_key: '064209-2020', award_date: '2020-02-10', value_eur: 599_609.36,
        title: 'Dostawa energii elektrycznej do zasilania obiektów Politechniki Częstochowskiej' },
      { ted_notice_id: '457457-2015', contract_key: '457457-2015', award_date: '2015-12-26', value_eur: 404_713.55,
        title: 'Dostawa energii elektrycznej do zasilania obiektów Politechniki Częstochowskiej.' },
    ],
  },
  sector: {
    contracts: 14, value_eur: 3_200_000, suppliers: 4,
    items: [
      { ted_notice_id: null, contract_key: 'base-pt:1', award_date: '2021-03-01', value_eur: null, title: 'Gas fuel',
        supplier: { gmr_id: 'c2', name: 'PGNiG Obrót Detaliczny' } },
      { ted_notice_id: '1-2019', contract_key: '1-2019', award_date: '2019-01-01', value_eur: 120_000, title: 'Heating oil',
        supplier: null },
    ],
  },
}

describe('a contract among the others', () => {
  const html = (x = CONTEXT_024281) => contractContextSections(CONTRACT_024281, x)

  it('tells what this buyer has awarded this supplier before and since', () => {
    const out = html()
    expect(out).toContain('<h2>Częstochowa University of Technology and PGE Obrót S.A.</h2>')
    expect(out).toContain('Besides this contract, Częstochowa University of Technology has awarded PGE Obrót S.A. '
      + '2 other contracts, worth €1,004,323 in all, between 2015-12-26 and 2020-02-10.')
    expect(out).toContain('href="/contract/064209-2020"')
    expect(out).toContain('€599,609')
  })

  it('says when the pair has nothing else together', () => {
    const out = html({ ...CONTEXT_024281, pair: { contracts: 0, value_eur: 0, first: null, last: null, items: [] } })
    expect(out).toContain('No other contract between Częstochowa University of Technology and PGE Obrót S.A. is on record.')
  })

  it('says how many it lists when there are more than it shows', () => {
    const pair = { ...CONTEXT_024281.pair, contracts: 40, first: '2009-01-01' }
    expect(html({ ...CONTEXT_024281, pair })).toContain('between 2009-01-01 and 2020-02-10. The 2 most recent:')
  })

  it('gives the supplier at a glance, its main buyers linked', () => {
    const out = html()
    expect(out).toContain('<h2>Public contracts won by PGE Obrót S.A.</h2>')
    expect(out).toContain('PGE Obrót S.A. has won 1,210 public contracts on record, worth €250,000,000 in all, from 444 buyers.')
    expect(out).toContain('href="/authority/b1">Grodzisk Mazowiecki Commune</a>')
    expect(out).toContain('href="/company/c1">PGE Obrót S.A.</a>')
  })

  it('names the sector in words and lists the buyer\'s others in it', () => {
    const out = html()
    expect(out).toContain('<h2>Other contracts from Częstochowa University of Technology in CPV division 09</h2>')
    expect(out).toContain('The contract&#39;s main CPV code, 09300000, falls in division 09: '
      + 'Petroleum products, fuel, electricity and other sources of energy.')
    expect(out).toContain('has awarded 14 other contracts in this division, worth €3,200,000 in all, to 4 suppliers.')
    expect(out).toContain('href="/contract/base-pt%3A1"')
    expect(out).toContain('href="/company/c2">PGNiG Obrót Detaliczny</a>')
  })

  it('leaves out what it has nothing for', () => {
    const none = html({ ...CONTEXT_024281, supplier: null, cpv: { code: null, division: null } })
    expect(none).toBe('')
    expect(contractContextSections(CONTRACT_024281, null)).toBe('')
    const noSector = html({ ...CONTEXT_024281, sector: { contracts: 0, value_eur: 0, suppliers: 0, items: [] } })
    expect(noSector).toContain('No other contract from Częstochowa University of Technology in this division is on record.')
  })

  it('escapes what the record holds', () => {
    const out = html({ ...CONTEXT_024281, buyer: { authority_id: 'a1', name: '<script>x</script>' } })
    expect(out).not.toContain('<script>x')
    expect(out).toContain('&lt;script&gt;x')
  })

  it('reads the main CPV code in words among the facts', () => {
    const p = contractPage({ ...CONTRACT_024281, cpv_main: '09300000' }, ctx)
    expect(p.html).toContain('09300000 (Petroleum products, fuel, electricity and other sources of energy)')
  })
})
