/**
 * Server-rendered reading pages for the entity routes.
 *
 * What a crawler or an LLM fetcher gets for /company/:id, /authority/:id,
 * /contract/:id, /lobbyist/:id, /grant/:id, /country/:code, /countries,
 * /search and the home page. None of them run JavaScript (Googlebot does,
 * eventually and on its own budget), so before these existed every one of
 * those URLs answered with an empty shell and the site's title.
 *
 * Plain HTML strings, not Vue: the client mounts with createApp, which
 * clears #app and renders the SPA over it, so nothing here has to match
 * what the views render. It only has to say the same things — the same
 * facts the page shows, from the same endpoints — so a reader without JS
 * and a reader with it are told one story (and nothing here is cloaking:
 * every visitor receives this HTML first).
 *
 * Every value from an API passes through esc(). Every builder returns
 * { status, title, description, canonicalPath, jsonLd, html, robots? }.
 */
import { escapeHtml as esc } from './head.js'

const CANONICAL = (globalThis.process?.env?.CANONICAL_URL || 'https://dargle.eu').replace(/\/$/, '')

const EUR = new Intl.NumberFormat('en-GB', { style: 'currency', currency: 'EUR', maximumFractionDigits: 0 })
const EUR_SHORT = new Intl.NumberFormat('en-GB', {
  style: 'currency', currency: 'EUR', notation: 'compact', maximumFractionDigits: 1,
})
const INT = new Intl.NumberFormat('en-GB')

export function eur(v) {
  return Number.isFinite(Number(v)) && v !== null && v !== '' ? EUR.format(Number(v)) : ''
}

function eurShort(v) {
  return Number.isFinite(Number(v)) && v !== null && v !== '' ? EUR_SHORT.format(Number(v)) : ''
}

function int(v) {
  return Number.isFinite(Number(v)) ? INT.format(Number(v)) : ''
}

function date(v) {
  return typeof v === 'string' ? v.slice(0, 10) : ''
}

/** Trim to a whole word inside `max`, so a description never ends mid-word. */
export function clamp(text, max) {
  const clean = String(text || '').replace(/\s+/g, ' ').trim()
  if (clean.length <= max) return clean
  const cut = clean.slice(0, max - 1)
  const lastSpace = cut.lastIndexOf(' ')
  return `${(lastSpace > max * 0.6 ? cut.slice(0, lastSpace) : cut).trimEnd()}…`
}

const seg = (id) => encodeURIComponent(String(id))
export const paths = {
  company: (id) => `/company/${seg(id)}`,
  authority: (id) => `/authority/${seg(id)}`,
  contract: (id) => `/contract/${seg(id)}`,
  lobbyist: (id) => `/lobbyist/${seg(id)}`,
  grant: (id) => `/grant/${seg(id)}`,
  country: (code) => `/country/${seg(code)}`,
  story: (id) => `/stories/${seg(id)}`,
  petition: (id) => `/petitions/${seg(id)}`,
}

const link = (href, text) => `<a href="${esc(href)}">${esc(text)}</a>`
const ext = (href, text) => (/^https?:\/\//.test(String(href || ''))
  ? `<a href="${esc(href)}" rel="nofollow noopener">${esc(text)}</a>` : '')

function facts(rows) {
  const items = rows.filter(([, v]) => v !== '' && v !== null && v !== undefined)
  if (!items.length) return ''
  return `<dl class="sp-facts">${items.map(([k, v]) => `<dt>${esc(k)}</dt><dd>${v}</dd>`).join('')}</dl>`
}

function section(title, inner) {
  return inner ? `<section><h2>${esc(title)}</h2>${inner}</section>` : ''
}

function list(items) {
  return items.length ? `<ul>${items.map((i) => `<li>${i}</li>`).join('')}</ul>` : ''
}

function table(head, rows) {
  if (!rows.length) return ''
  return `<table><thead><tr>${head.map((h) => `<th scope="col">${esc(h)}</th>`).join('')}</tr></thead>`
    + `<tbody>${rows.map((r) => `<tr>${r.map((c) => `<td>${c}</td>`).join('')}</tr>`).join('')}</tbody></table>`
}

function breadcrumbsJsonLd(crumbs) {
  return {
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: crumbs.map(([name, path], i) => ({
      '@type': 'ListItem', position: i + 1, name, item: `${CANONICAL}${path}`,
    })),
  }
}

const NAV = [
  ['/', 'Home'], ['/search', 'Search'], ['/countries', 'Countries'],
  ['/map', 'Map'], ['/spending', 'Spending'], ['/about', 'About'],
]

const SOURCES_NOTE = 'Built from primary sources: TED (EU public procurement), GLEIF, '
  + 'the EU Transparency Register, Kohesio (EU cohesion funding), the EU sanctions list, '
  + 'Eurostat and Wikidata.'

/**
 * The page frame: a site header with a search form that works without
 * JavaScript, breadcrumbs, the content, and a footer naming the sources.
 */
export function layout({ crumbs = [], body }) {
  const trail = crumbs.length > 1
    ? `<nav class="sp-crumbs" aria-label="Breadcrumb"><ol>${crumbs.map(([name, path], i) => (
      i === crumbs.length - 1 ? `<li aria-current="page">${esc(name)}</li>` : `<li>${link(path, name)}</li>`
    )).join('')}</ol></nav>`
    : ''
  return '<div class="sp">'
    + '<header class="sp-head">'
    + `<a class="sp-brand" href="/">Dargle</a>`
    + `<nav class="sp-nav" aria-label="Site">${NAV.map(([p, t]) => link(p, t)).join(' ')}</nav>`
    + '<form class="sp-search" action="/search" method="get">'
    + '<label for="sp-q">Search Dargle</label>'
    + '<input id="sp-q" name="q" type="search" placeholder="A company, public body, contract or lobbyist"/>'
    + '<button type="submit">Search</button></form>'
    + '</header>'
    + trail
    + `<main class="sp-main">${body}</main>`
    + `<footer class="sp-foot"><p>${esc(SOURCES_NOTE)}</p>`
    + `<p>${link('/about', 'About Dargle')} · ${link('/data-quality', 'Data quality')}`
    + ` · ${link('/llms.txt', 'Guide for AI assistants')} · ${link('/privacy', 'Privacy')}</p></footer>`
    + '</div>'
}

function page({ status = 200, title, description, canonicalPath, jsonLd = [], crumbs = [], body, robots }) {
  return {
    status,
    title: clamp(title, 60),
    description: clamp(description, 160),
    canonicalPath,
    robots,
    jsonLd: crumbs.length > 1 ? [...jsonLd, breadcrumbsJsonLd(crumbs)] : jsonLd,
    html: layout({ crumbs, body }),
  }
}

/** What every missing entity answers: a real 404 that nothing indexes. */
export function notFoundPage(what = 'page') {
  return page({
    status: 404,
    title: 'Not found — Dargle',
    description: `This ${what} does not exist on Dargle, or has been removed.`,
    canonicalPath: null,
    robots: 'noindex',
    body: `<h1>Not found</h1><p>This ${esc(what)} does not exist on Dargle, or has been removed.</p>`
      + `<p>${link('/search', 'Search Dargle')} or go to the ${link('/', 'home page')}.</p>`,
  })
}

/** "Germany (incl. German Democratic Republic 'DD' from 1991)" is
 *  Eurostat's trade-statistics label; a reader wants "Germany". */
export function cleanCountry(label) {
  return String(label || '').replace(/\s*\(incl\.[^()]*\)\s*$/, '')
}

const countryOf = (ctx, code) => (code ? cleanCountry(ctx.countryName?.(code)) || code : '')
const countryLink = (ctx, code) => (code ? link(paths.country(code), countryOf(ctx, code)) : '')

// ── company ──────────────────────────────────────────────────────────

const LOBBYING_SYSTEMS = new Set(['eu-transparency-register', 'eu_lobbying', 'eu-lobbying', 'transparency-register'])

/**
 * Group the graph neighbourhood into the sections a reader cares about.
 *
 * Ownership is deliberately not read from here: the raw SUBSIDIARY_OF
 * edges around a SAME_AS cluster can point both ways (HENSOLDT's holding
 * came out as a subsidiary of its own optronics arm), and a page that
 * crawlers quote must not say that. The profile's `group` — the root and
 * members the SPA shows — is the ownership the page states.
 */
export function connections(graph, centreId) {
  const nodes = new Map((graph?.nodes || []).map((n) => [n.id, n]))
  const out = { lobbying: [], grants: [], listings: [], sanctions: [], people: [], wikidata: null }
  for (const e of graph?.edges || []) {
    const otherId = e.source === centreId ? e.target : e.source
    const other = nodes.get(otherId)
    if (!other) continue
    const p = other.properties || {}
    switch (e.type) {
      case 'FILED_BY':
      case 'BENEFICIARY_OF':
      case 'REPRESENTS':
        if (p.system === 'eu-cohesion' || other.type === 'CohesionProject') out.grants.push(other)
        else if (LOBBYING_SYSTEMS.has(p.system) || other.type === 'Lobbyist') out.lobbying.push(other)
        break
      case 'LISTED_AS': out.listings.push(other); break
      case 'SANCTIONED': out.sanctions.push(other); break
      case 'DIRECTS': out.people.push(other); break
      case 'HAS_WIKI': out.wikidata = p.qid || null; break
      default: break
    }
  }
  return out
}

function disclosureLink(node) {
  const p = node.properties || {}
  const id = p.disclosure_id
  if (!id) return esc(node.label)
  return p.system === 'eu-cohesion' || node.type === 'CohesionProject'
    ? link(paths.grant(id), node.label) : link(paths.lobbyist(id), node.label)
}

/** A contract id the page route can address: pre-2014 OJ S references
 *  ("2017/S 153-317645") carry a slash the API cannot take as one segment. */
const addressable = (id) => Boolean(id) && !String(id).includes('/')

/** A value a reader may take at face value: published, and not held back. */
const shownValue = (c) => (c.value_quarantined ? '' : eur(c.value_eur))

// The list endpoints flatten buyer and supplier into strings beside their
// ids; the detail endpoint nests them as objects. Read both.
function party(objOrName, id, name) {
  if (objOrName && typeof objOrName === 'object') return { id: objOrName[id], name: objOrName.name }
  return { id: null, name: objOrName || name || '' }
}

function contractRows(contracts, { buyer = true, supplier = false } = {}) {
  return (contracts || []).map((c) => {
    const id = c.ted_notice_id || c.notice_id
    const title = c.title || c.title_original || c.ted_publication_number || id
    const row = [addressable(id) ? link(paths.contract(id), title) : esc(title)]
    if (buyer) {
      const a = party(c.authority, 'authority_id', c.authority_name)
      const aid = a.id || c.authority_id
      row.push(aid ? link(paths.authority(aid), a.name) : esc(a.name))
    }
    if (supplier) {
      const s = party(c.contractor, 'gmr_id', c.contractor_name)
      const sid = s.id || c.contractor_gmr_id
      const more = c.contractor_count > 1 ? ` (+${int(c.contractor_count - 1)})` : ''
      row.push(`${sid ? link(paths.company(sid), s.name) : esc(s.name)}${esc(more)}`)
    }
    row.push(esc(shownValue(c)), esc(date(c.award_date)))
    return row
  })
}

export function companyPage(profile, graph, ctx = {}) {
  if (!profile?.company_name) return notFoundPage('company')
  const id = profile.gmr_id
  const name = profile.company_name
  const country = countryOf(ctx, profile.country)
  const c = connections(graph, id)
  const centre = (graph?.nodes || []).find((n) => n.id === id)?.properties || {}
  const group = profile.group
  const n = Number(profile.contract_count || 0)

  const sentence = [
    `${name} is a company${country ? ` registered in ${country}` : ''}.`,
    n ? `It won ${int(n)} public contract${n === 1 ? '' : 's'} worth ${eurShort(profile.total_contract_value_eur)} in the last five years.`
      : 'No public contracts awarded to it in the last five years are on record.',
    group?.root_name && group.root_id !== id ? `It belongs to the ${group.root_name} group (${int(group.entity_count)} companies).` : '',
    c.lobbying.length ? `It is on the EU Transparency Register.` : '',
    c.grants.length ? `It received EU cohesion funding for ${int(c.grants.length)} project${c.grants.length === 1 ? '' : 's'}.` : '',
    c.sanctions.length ? 'It appears on the EU sanctions list.' : '',
  ].filter(Boolean).join(' ')

  const listings = c.listings.map((l) => esc([l.label, l.properties?.isin, l.properties?.mic].filter(Boolean).join(' · ')))
  const body = `<h1>${esc(name)}</h1><p class="sp-lede">${esc(sentence)}</p>`
    + facts([
      ['Country', countryLink(ctx, profile.country)],
      ['City', esc(centre.city || '')],
      ['LEI', esc(centre.lei || '')],
      ['Also known as', esc((centre.aliases || []).slice(0, 5).join('; '))],
      ['Public contracts (5 years)', n ? esc(int(n)) : ''],
      ['Contract value (5 years)', n ? esc(eur(profile.total_contract_value_eur)) : ''],
      ['Corporate group', group?.root_id && group.root_id !== id ? link(paths.company(group.root_id), group.root_name) : ''],
      ['Wikidata', ext(`https://www.wikidata.org/wiki/${profile.wikidata_qid || c.wikidata}`, profile.wikidata_qid || c.wikidata || '')],
    ])
    + section('Recent public contracts', table(['Contract', 'Buyer', 'Value', 'Awarded'], contractRows(profile.recent_contracts)))
    + section('Lobbying registrations', list(c.lobbying.map(disclosureLink)))
    + section('EU cohesion funding', list(c.grants.slice(0, 25).map(disclosureLink)))
    + section('Stock market listings', list(listings))
    + section('Sanctions', list(c.sanctions.map((s) => esc(s.label))))
    + section('Directors', list((profile.directors || []).slice(0, 25).map((d) => esc([d.name, d.role].filter(Boolean).join(', ')))))
    + section('Group members', list((group?.members || []).filter((m) => m.gmr_id !== id).slice(0, 50)
      .map((m) => `${link(paths.company(m.gmr_id), m.name)}${m.contracts ? ` — ${esc(int(m.contracts))} contracts` : ''}`)))

  const org = {
    '@context': 'https://schema.org',
    '@type': 'Organization',
    name,
    url: `${CANONICAL}${paths.company(id)}`,
    ...(centre.lei ? { leiCode: centre.lei } : {}),
    ...(profile.country ? { address: { '@type': 'PostalAddress', addressCountry: profile.country, ...(centre.city ? { addressLocality: centre.city } : {}) } } : {}),
    ...(profile.wikidata_qid ? { sameAs: [`https://www.wikidata.org/wiki/${profile.wikidata_qid}`] } : {}),
    ...(group?.root_id && group.root_id !== id ? { parentOrganization: { '@type': 'Organization', name: group.root_name, url: `${CANONICAL}${paths.company(group.root_id)}` } } : {}),
  }
  return page({
    title: `${name}${country ? ` (${country})` : ''} — Dargle`,
    description: sentence,
    canonicalPath: paths.company(id),
    jsonLd: [org],
    crumbs: [['Dargle', '/'], ...(profile.country ? [[country, paths.country(profile.country)]] : []), [name, paths.company(id)]],
    body,
  })
}

// ── public body ──────────────────────────────────────────────────────

export function authorityPage(profile, contracts, ctx = {}) {
  if (!profile?.authority_name) return notFoundPage('public body')
  const id = profile.authority_id
  const name = profile.authority_name
  const original = profile.authority_name_original && profile.authority_name_original !== name
    ? profile.authority_name_original : ''
  const country = countryOf(ctx, profile.country)
  const n = Number(profile.contract_count || 0)
  const top = contracts?.contracts || []
  const sentence = [
    `${name}${original ? ` (${original})` : ''} is a public body${country ? ` in ${country}` : ''}.`,
    n ? `It awarded ${int(n)} public contract${n === 1 ? '' : 's'} worth ${eurShort(profile.total_spend_eur)} in the last five years.`
      : 'No contracts it awarded in the last five years are on record.',
  ].join(' ')
  const body = `<h1>${esc(name)}</h1>${original ? `<p class="sp-sub" lang="">${esc(original)}</p>` : ''}`
    + `<p class="sp-lede">${esc(sentence)}</p>`
    + facts([
      ['Country', countryLink(ctx, profile.country)],
      ['Contracts awarded (5 years)', n ? esc(int(n)) : ''],
      ['Spend (5 years)', n ? esc(eur(profile.total_spend_eur)) : ''],
      ['Wikidata', ext(`https://www.wikidata.org/wiki/${profile.wikidata_qid}`, profile.wikidata_qid || '')],
    ])
    + section('Largest contracts', table(['Contract', 'Supplier', 'Value', 'Awarded'], contractRows(top, { buyer: false, supplier: true })))
    + section('Most recent contracts', table(['Contract', 'Supplier', 'Value', 'Awarded'], contractRows(profile.recent_contracts, { buyer: false, supplier: true })))
  const org = {
    '@context': 'https://schema.org',
    '@type': 'GovernmentOrganization',
    name,
    ...(original ? { alternateName: original } : {}),
    url: `${CANONICAL}${paths.authority(id)}`,
    ...(profile.country ? { address: { '@type': 'PostalAddress', addressCountry: profile.country } } : {}),
    ...(profile.wikidata_qid ? { sameAs: [`https://www.wikidata.org/wiki/${profile.wikidata_qid}`] } : {}),
  }
  return page({
    title: `${name} — public contracts — Dargle`,
    description: sentence,
    canonicalPath: paths.authority(id),
    jsonLd: [org],
    crumbs: [['Dargle', '/'], ...(profile.country ? [[country, paths.country(profile.country)]] : []), [name, paths.authority(id)]],
    body,
  })
}

// ── contract ─────────────────────────────────────────────────────────

export function contractPage(c, ctx = {}) {
  if (!c?.ted_notice_id) return notFoundPage('contract')
  const id = c.ted_notice_id
  const title = c.title || c.title_original || `Contract ${id}`
  const buyer = c.authority || {}
  const supplier = c.contractor || {}
  const integ = c.integrity || {}
  const country = countryOf(ctx, buyer.country || supplier.country)
  const sentence = [
    `Public contract "${title}"`,
    buyer.name ? ` awarded by ${buyer.name}` : '',
    supplier.name ? ` to ${supplier.name}` : '',
    c.award_date ? ` on ${date(c.award_date)}` : '',
    c.value_eur ? `, worth ${eurShort(c.value_eur)}` : '',
    '.',
    integ.tenders_received ? ` Tenders received: ${int(integ.tenders_received)}.` : '',
  ].join('')
  const withheld = (c.suppliers_withheld || []).length || c.supplier_not_disclosed
  const body = `<h1>${esc(title)}</h1>`
    + (c.title_original && c.title_original !== title ? `<p class="sp-sub">${esc(c.title_original)}</p>` : '')
    + `<p class="sp-lede">${esc(sentence)}</p>`
    + facts([
      ['Buyer', buyer.authority_id ? link(paths.authority(buyer.authority_id), buyer.name) : esc(buyer.name || '')],
      ['Supplier', supplier.gmr_id ? link(paths.company(supplier.gmr_id), supplier.name) : esc(supplier.name || (withheld ? 'Not disclosed' : ''))],
      ['Supplier country', countryLink(ctx, supplier.country)],
      ['Value', esc(shownValue(c))],
      ['Awarded', esc(date(c.award_date))],
      ['Procedure', esc(c.procedure_type || integ.procedure_type || '')],
      ['Tenders received', integ.tenders_received ? esc(int(integ.tenders_received)) : ''],
      ['Main CPV code', esc(c.cpv_main || '')],
      ['Framework agreement', c.framework || integ.is_framework ? 'Part of a framework agreement' : ''],
      ['TED notice', c.ted_url ? ext(c.ted_url, c.ted_publication_number || id) : esc(c.ted_publication_number || id)],
    ])
    + (c.description ? section('Description', `<p>${esc(clamp(c.description, 2000))}</p>`) : '')
    + (c.value_quarantine_reason ? `<p class="sp-note">The published value is held back from totals: ${esc(c.value_quarantine_reason)}</p>` : '')
  return page({
    title: `${title} — Dargle`,
    description: sentence,
    canonicalPath: paths.contract(id),
    crumbs: [['Dargle', '/'],
      ...(buyer.authority_id ? [[buyer.name || 'Buyer', paths.authority(buyer.authority_id)]] : country ? [[country, paths.country(buyer.country || supplier.country)]] : []),
      [title, paths.contract(id)]],
    body,
  })
}

// ── lobbyist ─────────────────────────────────────────────────────────

export function lobbyistPage(l, ctx = {}) {
  if (!l?.disclosure_id || !l.name) return notFoundPage('lobbyist')
  const id = l.disclosure_id
  const country = countryOf(ctx, l.country_iso) || l.country || ''
  const spend = l.declared_spend || {}
  const spendText = spend.min_eur != null && spend.max_eur != null
    ? `${eur(spend.min_eur)}–${eur(spend.max_eur)}` : eur(spend.min_eur ?? spend.max_eur)
  const sentence = [
    `${l.name} is registered on the EU Transparency Register`,
    l.category ? ` as "${l.category}"` : '',
    country ? `, based in ${country}` : '',
    '.',
    spendText ? ` Declared lobbying spend: ${spendText} a year.` : '',
    (l.interests || []).length ? ` Fields of interest: ${(l.interests || []).slice(0, 4).join(', ')}.` : '',
  ].join('')
  const goals = l.goals || l.goals_summary
  const body = `<h1>${esc(l.name)}</h1>${l.acronym ? `<p class="sp-sub">${esc(l.acronym)}</p>` : ''}`
    + `<p class="sp-lede">${esc(sentence)}</p>`
    + facts([
      ['Category', esc(l.category || '')],
      ['Interests represented', esc(l.interest_represented || '')],
      ['Country', l.country_iso ? countryLink(ctx, l.country_iso) : esc(country)],
      ['City', esc(l.city || '')],
      ['Declared lobbying spend', esc(spendText)],
      ['People involved', l.persons_involved ? esc(int(l.persons_involved)) : ''],
      ['Full-time equivalent', l.members_fte ? esc(String(l.members_fte)) : ''],
      ['European Parliament passes', l.ep_passes ? esc(int(l.ep_passes)) : ''],
      ['Registered', esc(date(l.registered_on))],
      ['Last updated', esc(date(l.last_updated))],
      ['Website', ext(l.website, l.website || '')],
      ['Register entry', ext(l.register_url, id)],
    ])
    + (goals ? section('Goals', `<p${l.goals_lang ? ` lang="${esc(l.goals_lang)}"` : ''}>${esc(clamp(goals, 3000))}</p>`) : '')
    + section('Fields of interest', list((l.interests || []).map(esc)))
    + (l.eu_legislative_proposals ? section('EU legislation followed', `<p>${esc(clamp(l.eu_legislative_proposals, 2000))}</p>`) : '')
    + (l.organisation_members ? section('Member of', `<p>${esc(clamp(l.organisation_members, 1000))}</p>`) : '')
  const org = {
    '@context': 'https://schema.org',
    '@type': 'Organization',
    name: l.name,
    ...(l.acronym ? { alternateName: l.acronym } : {}),
    url: `${CANONICAL}${paths.lobbyist(id)}`,
    ...(l.website ? { sameAs: [l.website, ...(l.wikidata_qid ? [`https://www.wikidata.org/wiki/${l.wikidata_qid}`] : [])] } : {}),
    ...(l.country_iso ? { address: { '@type': 'PostalAddress', addressCountry: l.country_iso, ...(l.city ? { addressLocality: l.city } : {}) } } : {}),
  }
  return page({
    title: `${l.name} — EU lobbying — Dargle`,
    description: sentence,
    canonicalPath: paths.lobbyist(id),
    jsonLd: [org],
    crumbs: [['Dargle', '/'], ...(l.country_iso ? [[country, paths.country(l.country_iso)]] : []), [l.name, paths.lobbyist(id)]],
    body,
  })
}

// ── cohesion grant ───────────────────────────────────────────────────

export function grantPage(g, ctx = {}) {
  if (!g?.disclosure_id || !g.title) return notFoundPage('grant')
  const id = g.disclosure_id
  const country = countryOf(ctx, g.country)
  const who = (g.beneficiaries || []).map((b) => b.name).filter(Boolean)
  const sentence = [
    `EU cohesion project "${g.title}"`,
    country ? ` in ${country}` : '',
    g.eu_contribution ? `, with ${eurShort(g.eu_contribution)} of EU funding` : '',
    g.total_budget ? ` from a total budget of ${eurShort(g.total_budget)}` : '',
    '.',
    who.length ? ` Beneficiary: ${who.slice(0, 3).join(', ')}.` : '',
  ].join('')
  const body = `<h1>${esc(g.title)}</h1>`
    + (g.title_original && g.title_original !== g.title ? `<p class="sp-sub">${esc(g.title_original)}</p>` : '')
    + `<p class="sp-lede">${esc(sentence)}</p>`
    + facts([
      ['Beneficiaries', (g.beneficiaries || []).map((b) => (b.gmr_id ? link(paths.company(b.gmr_id), b.name) : esc(b.name))).join(', ')],
      ['Country', countryLink(ctx, g.country)],
      ['Region (NUTS)', esc(g.nuts || '')],
      ['EU contribution', esc(eur(g.eu_contribution))],
      ['Total budget', esc(eur(g.total_budget))],
      ['Fund', esc(g.fund || '')],
      ['Programme', esc(g.programme || '')],
      ['Start', esc(date(g.start_date))],
      ['End', esc(date(g.end_date))],
      ['Kohesio', ext(g.kohesio_url, id)],
    ])
    + (g.description ? section('Description', `<p>${esc(clamp(g.description, 3000))}</p>`) : '')
  const grant = {
    '@context': 'https://schema.org',
    '@type': 'MonetaryGrant',
    name: g.title,
    url: `${CANONICAL}${paths.grant(id)}`,
    funder: { '@type': 'GovernmentOrganization', name: 'European Union' },
    ...(g.eu_contribution ? { amount: { '@type': 'MonetaryAmount', currency: 'EUR', value: g.eu_contribution } } : {}),
    ...(who.length ? { fundedItem: who.map((name) => ({ '@type': 'Organization', name })) } : {}),
    ...(g.kohesio_url ? { sameAs: [g.kohesio_url] } : {}),
  }
  return page({
    title: `${g.title} — EU funding — Dargle`,
    description: sentence,
    canonicalPath: paths.grant(id),
    jsonLd: [grant],
    crumbs: [['Dargle', '/'], ...(g.country ? [[country, paths.country(g.country)]] : []), [g.title, paths.grant(id)]],
    body,
  })
}

// ── countries ────────────────────────────────────────────────────────

export function countriesPage(countries) {
  const reporters = (countries || []).filter((c) => c.reporter)
  const body = '<h1>Countries</h1>'
    + '<p class="sp-lede">Each country page shows its trade in goods with the rest of the world, '
    + 'year by year: partners, products and the balance, from Eurostat.</p>'
    + section('European countries', list(reporters.map((c) => link(paths.country(c.code), cleanCountry(c.label)))))
  return page({
    title: 'Countries — Dargle',
    description: 'European countries on Dargle: trade in goods with the rest of the world, partners, products and the balance, from Eurostat.',
    canonicalPath: '/countries',
    crumbs: [['Dargle', '/'], ['Countries', '/countries']],
    body,
  })
}

export function countryPage(raw) {
  if (!raw?.label) return notFoundPage('country')
  const country = { ...raw, label: cleanCountry(raw.label) }
  const code = country.code
  const years = (country.years || []).filter((y) => y.months === 12)
  const last = years[years.length - 1]
  const sentence = [
    `${country.label}${country.description ? ` (${country.description})` : ''} on Dargle.`,
    last ? ` In ${last.year} it exported ${eurShort(last.exports_eur)} and imported ${eurShort(last.imports_eur)} of goods (Eurostat).` : '',
  ].join('')
  const rows = years.slice(-10).reverse().map((y) => [esc(String(y.year)), esc(eur(y.exports_eur)), esc(eur(y.imports_eur))])
  const body = `<h1>${esc(country.label)}</h1><p class="sp-lede">${esc(sentence)}</p>`
    + facts([
      ['ISO code', esc(`${code}${country.iso2 ? ` / ${country.iso2}` : ''}`)],
      ['Latest trade data', esc(country.latest_period || '')],
    ])
    + section('Trade in goods by year', table(['Year', 'Exports', 'Imports'], rows))
    + `<p>${link(`/search?q=${encodeURIComponent(country.label)}`, `Search Dargle for ${country.label}`)}</p>`
  return page({
    title: `${country.label} — trade in goods — Dargle`,
    description: sentence,
    canonicalPath: paths.country(code),
    jsonLd: [{ '@context': 'https://schema.org', '@type': 'Country', name: country.label, url: `${CANONICAL}${paths.country(code)}` }],
    crumbs: [['Dargle', '/'], ['Countries', '/countries'], [country.label, paths.country(code)]],
    body,
  })
}

// ── search ───────────────────────────────────────────────────────────

const TYPE_LABEL = {
  company: 'Company', authority: 'Public body', contract: 'Contract', eu_lobbying: 'Lobbyist',
  lobbyist: 'Lobbyist', eu_cohesion: 'EU grant', cohesion: 'EU grant', petition: 'Petition',
  story: 'Data story', person: 'Person', sanction: 'Sanctioned entity', fund: 'Fund', legislation: 'EU law',
}

function resultHref(r) {
  switch (r.type) {
    case 'company': return paths.company(r.id)
    case 'authority': return paths.authority(r.id)
    case 'contract': return String(r.id).includes('/') ? null : paths.contract(r.id)
    case 'eu_lobbying': case 'lobbyist': return paths.lobbyist(r.id)
    case 'eu_cohesion': case 'cohesion': return paths.grant(r.id)
    case 'petition': return paths.petition(r.id)
    case 'legislation': return r.meta?.eurlex_url || null
    default: return null
  }
}

export function searchPage(q, graph, stories, ctx = {}) {
  const query = String(q || '').trim()
  const form = '<form class="sp-search-big" action="/search" method="get">'
    + '<label for="sp-q2">Search companies, public bodies, contracts, lobbyists, EU grants and data stories</label>'
    + `<input id="sp-q2" name="q" type="search" value="${esc(query)}"/>`
    + '<button type="submit">Search</button></form>'
  if (!query) {
    return page({
      title: 'Search — Dargle',
      description: 'Search EU companies, public bodies, public contracts, lobbyists, EU grants and data stories on Dargle.',
      canonicalPath: '/search',
      crumbs: [['Dargle', '/'], ['Search', '/search']],
      body: `<h1>Search</h1>${form}<p>Every result links to a page with the facts and the primary sources behind them.</p>`,
    })
  }
  const results = (graph?.results || []).map((r) => {
    const href = resultHref(r)
    const name = r.name || r.title || r.label || r.id
    const bits = [TYPE_LABEL[r.type] || r.type, countryOf(ctx, r.country), r.meta?.date || r.date || '']
      .filter(Boolean).map(esc).join(' · ')
    return `${href ? (/^https?:/.test(href) ? ext(href, name) : link(href, name)) : esc(name)} <span class="sp-meta">${bits}</span>`
  })
  const storyItems = (stories || []).map((s) => `${link(paths.story(s.id), s.title)} <span class="sp-meta">Data story</span>`)
  const total = results.length + storyItems.length
  const body = `<h1>Search results for “${esc(query)}”</h1>${form}`
    + `<p class="sp-lede">${total ? `${int(total)} result${total === 1 ? '' : 's'} shown.` : 'Nothing matched. Try fewer or different words.'}</p>`
    + section('Data stories', list(storyItems))
    + section('Entities', list(results))
  return page({
    title: `${query} — search — Dargle`,
    description: `Dargle search results for "${query}": companies, public bodies, contracts, lobbyists and EU grants.`,
    canonicalPath: `/search?q=${encodeURIComponent(query)}`,
    // Readable by anyone who asks for it (an assistant fetching a search
    // for a person); kept out of indexes, as search engines ask of sites.
    robots: 'noindex, follow',
    crumbs: [['Dargle', '/'], ['Search', '/search']],
    body,
  })
}

// ── home ─────────────────────────────────────────────────────────────

const INTRO = 'Dargle is a public platform for checking claims about Europe '
  + 'against the numbers. It links public procurement, companies and their owners, lobbying, '
  + 'EU cohesion funding, sanctions, trade and official statistics into one graph, and every '
  + 'figure points back to its primary source.'

export function homePage(stories, countries) {
  const storyItems = (stories || []).slice(0, 20).map((s) => {
    const lede = s.abstract || s.summary || ''
    return `${link(paths.story(s.id), s.title)}${s.created_at ? ` <span class="sp-meta">${esc(date(s.created_at))}</span>` : ''}`
      + (lede ? `<p>${esc(clamp(lede, 240))}</p>` : '')
  })
  const reporters = (countries || []).filter((c) => c.reporter)
  const body = '<h1>Dargle — Discover. Argue. Learn. Enjoy.</h1>'
    + `<p class="sp-lede">${esc(INTRO)}</p>`
    + section('What you can look up', list([
      `${link('/search', 'Search')} millions of companies and public contracts, hundreds of thousands of public bodies and EU-funded projects, and every lobbyist on the EU Transparency Register`,
      `${link('/countries', 'Countries')}: trade in goods per country, partners and products`,
      `${link('/map', 'The map')}: Eurostat statistics by region`,
      `${link('/spending', 'Public spending')}: who buys what, from whom`,
      `${link('/data-quality', 'Data quality')}: coverage and freshness of every source`,
    ]))
    + section('Latest data stories', list(storyItems))
    + section('Countries', list(reporters.map((c) => link(paths.country(c.code), cleanCountry(c.label)))))
  return page({
    title: 'Dargle — Discover. Argue. Learn. Enjoy.',
    description: 'Check claims about Europe against the numbers: public contracts, companies, lobbying, EU funding and statistics, linked to their primary sources.',
    canonicalPath: '/',
    body,
  })
}
