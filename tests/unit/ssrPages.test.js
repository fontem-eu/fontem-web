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
    const p = politicianPage(KELLER, LISTS, ctx)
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
    expect(classify('/company/c1/contracts')).toEqual({ kind: 'company', id: 'c1' })
    expect(classify('/authority/a1/')).toEqual({ kind: 'authority', id: 'a1' })
    expect(classify('/contract/317645-2017')).toEqual({ kind: 'contract', id: '317645-2017' })
    expect(classify('/lobbyist/123-45')).toEqual({ kind: 'lobbyist', id: '123-45' })
    expect(classify('/grant/Q1')).toEqual({ kind: 'grant', id: 'Q1' })
    expect(classify('/politician/22858')).toEqual({ kind: 'politician', id: '22858' })
    expect(classify('/country/prt')).toEqual({ kind: 'country', id: 'prt' })
    expect(classify('/stories/s1')).toEqual({ kind: 'story', id: 's1' })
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

  it('shows each claim with what the data shows, and never a verdict', () => {
    const p = answerPage(ANSWER)
    expect(p.html).toContain('<h2>What the data shows</h2>')
    expect(p.html).toContain('<li><strong>Most</strong> — Yes.</li>')
    expect(p.html).not.toContain('Verdicts')
    expect(p.html).not.toContain('Supported')
    expect(p.html).not.toContain('supported')
    // Not in the structured data either, which is what a search engine keeps.
    expect(JSON.stringify(p.jsonLd)).not.toMatch(/verdict|supported/i)
  })

  it.each(['supported', 'partly_supported', 'missing_context', 'not_supported', 'cant_check', 'not_a_claim'])(
    'a kept claim marked %s shows no label', (verdict) => {
      const p = answerPage({ ...ANSWER, current: { ...ANSWER.current,
        verdicts: [{ claim: 'A claim', verdict, summary: 'The data.' }] } })
      expect(p.html).toContain('<li><strong>A claim</strong> — The data.</li>')
      expect(p.html).not.toContain(verdict)
      expect(p.html).not.toMatch(/Supported|Missing context|Can't check|Can&#39;t check|Not a factual claim/)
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
