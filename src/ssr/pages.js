/**
 * Server-rendered reading pages for the entity routes.
 *
 * What a crawler or an LLM fetcher gets for /company/:id, /authority/:id,
 * /contract/:id, /lobbyist/:id, /grant/:id, /politician/:id, /country/:code,
 * /countries, /search and the home page. None of them run JavaScript (Googlebot does,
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
import { contractPath } from '../utils/contractPath.js'
import { registerOf } from '../utils/contractRegister.js'
import { declaredName } from '../utils/withheldSupplier.js'
import { FILMS, filmMedia, filmPath, isFilm } from './films.js'
import { CPV_DIVISIONS, cpvDivision } from './cpv.js'

const CANONICAL = (globalThis.process?.env?.CANONICAL_URL || 'https://dargle.eu').replace(/\/$/, '')
const SCHEMA = 'https://schema.org'

const EUR = new Intl.NumberFormat('en-GB', { style: 'currency', currency: 'EUR', maximumFractionDigits: 0 })
const EUR_SHORT = new Intl.NumberFormat('en-GB', {
  style: 'currency', currency: 'EUR', notation: 'compact', maximumFractionDigits: 1,
})
const INT = new Intl.NumberFormat('en-GB')

const isAmount = (v) => v !== null && v !== '' && v !== undefined && Number.isFinite(Number(v))

export function eur(v) {
  return isAmount(v) ? EUR.format(Number(v)) : ''
}

function eurShort(v) {
  return isAmount(v) ? EUR_SHORT.format(Number(v)) : ''
}

function int(v) {
  return Number.isFinite(Number(v)) ? INT.format(Number(v)) : ''
}

function date(v) {
  return typeof v === 'string' ? v.slice(0, 10) : ''
}

const plural = (n, word) => (Number(n) === 1 ? word : `${word}s`)

/** Trim to a whole word inside `max`, so a description never ends mid-word. */
export function clamp(text, max) {
  const clean = String(text || '').replace(/\s+/g, ' ').trim()
  if (clean.length <= max) return clean
  const cut = clean.slice(0, max - 1)
  const lastSpace = cut.lastIndexOf(' ')
  const kept = lastSpace > max * 0.6 ? cut.slice(0, lastSpace) : cut
  return `${kept.trimEnd()}…`
}

const seg = (id) => encodeURIComponent(String(id))
export const paths = {
  company: (id) => `/company/${seg(id)}`,
  authority: (id) => `/authority/${seg(id)}`,
  contract: contractPath,
  lobbyist: (id) => `/lobbyist/${seg(id)}`,
  grant: (id) => `/grant/${seg(id)}`,
  country: (code) => `/country/${seg(code)}`,
  story: (id) => `/stories/${seg(id)}`,
  answer: (id) => `/answers/${seg(id)}`,
  petition: (id) => `/petitions/${seg(id)}`,
  politician: (id) => `/politician/${seg(id)}`,
  debate: (id) => `/debates/${seg(id)}`,
  fund: (id) => `/fund/${seg(id)}`,
  venue: (mic) => `/venue/${seg(mic)}`,
  act: (celex) => `/act/${seg(celex)}`,
  sanction: (id) => `/sanction/${seg(id)}`,
  person: (id) => `/person/${seg(id)}`,
  discussion: (id) => `/discussions/${seg(id)}`,
}

// ── markup helpers ───────────────────────────────────────────────────

const attr = (name, value) => ` ${name}="${esc(value)}"`

function el(tag, inner, attrs = '') {
  return '<' + tag + attrs + '>' + inner + '</' + tag + '>'
}

const link = (href, text) => el('a', esc(text), attr('href', href))
const isHttp = (href) => /^https?:\/\//.test(String(href || ''))
const ext = (href, text) => (isHttp(href)
  ? el('a', esc(text), attr('href', href) + ' rel="nofollow noopener"')
  : '')

function facts(rows) {
  const items = rows.filter(([, v]) => v !== '' && v !== null && v !== undefined)
  if (!items.length) return ''
  return el('dl', items.map(([k, v]) => el('dt', esc(k)) + el('dd', v)).join(''), ' class="sp-facts"')
}

function section(title, inner) {
  return inner ? el('section', el('h2', esc(title)) + inner) : ''
}

function list(items) {
  return items.length ? el('ul', items.map((i) => el('li', i)).join('')) : ''
}

function table(head, rows) {
  if (!rows.length) return ''
  const thead = el('thead', el('tr', head.map((h) => el('th', esc(h), ' scope="col"')).join('')))
  const tbody = el('tbody', rows.map((r) => el('tr', r.map((c) => el('td', c)).join(''))).join(''))
  return el('table', thead + tbody)
}

const lede = (text) => el('p', esc(text), ' class="sp-lede"')
const sub = (text) => (text ? el('p', esc(text), ' class="sp-sub"') : '')
const paragraph = (text, max, lang) => el('p', esc(clamp(text, max)), lang ? attr('lang', lang) : '')

function breadcrumbsJsonLd(crumbs) {
  return {
    '@context': SCHEMA,
    '@type': 'BreadcrumbList',
    itemListElement: crumbs.map(([name, path], i) => ({
      '@type': 'ListItem', position: i + 1, name, item: CANONICAL + path,
    })),
  }
}

const wikidataUrl = (qid) => (qid ? `https://www.wikidata.org/wiki/${qid}` : '')

function address(country, city) {
  if (!country) return null
  const a = { '@type': 'PostalAddress', addressCountry: country }
  if (city) a.addressLocality = city
  return a
}

/** An object without its empty fields, for JSON-LD. */
function compact(obj) {
  return Object.fromEntries(Object.entries(obj).filter(([, v]) => v !== null && v !== undefined && v !== ''
    && !(Array.isArray(v) && !v.length)))
}

// ── frame ────────────────────────────────────────────────────────────

const NAV = [
  ['/', 'Home'], ['/search', 'Search'], ['/countries', 'Countries'],
  ['/map', 'Map'], ['/spending', 'Spending'], ['/about', 'About'],
]

const SOURCES_NOTE = 'Built from primary sources: TED (EU public procurement), GLEIF, '
  + 'the EU Transparency Register, Kohesio (EU cohesion funding), the EU sanctions list, '
  + 'the European Parliament, '
  + 'Eurostat and Wikidata.'

function trail(crumbs) {
  if (crumbs.length < 2) return ''
  const last = crumbs.length - 1
  const items = crumbs.map(([name, path], i) => (i === last
    ? el('li', esc(name), ' aria-current="page"')
    : el('li', link(path, name))))
  return el('nav', el('ol', items.join('')), ' class="sp-crumbs" aria-label="Breadcrumb"')
}

const HEADER = el('header',
  '<a class="sp-brand" href="/">Dargle</a>'
  + el('nav', NAV.map(([p, t]) => link(p, t)).join(' '), ' class="sp-nav" aria-label="Site"')
  + '<form class="sp-search" action="/search" method="get">'
  + '<label for="sp-q">Search Dargle</label>'
  + '<input id="sp-q" name="q" type="search" placeholder="A company, public body, contract or lobbyist"/>'
  + '<button type="submit">Search</button></form>',
  ' class="sp-head"')

const FOOTER = el('footer',
  el('p', esc(SOURCES_NOTE))
  + el('p', esc('Independent citizen initiative. Not affiliated with the European Union.'))
  + el('p', [
    link('/about', 'About Dargle'), link('/data-quality', 'Data quality'),
    link('/llms.txt', 'Guide for AI assistants'), link('/privacy', 'Privacy'),
  ].join(' · ')),
  ' class="sp-foot"')

/**
 * The page frame: a site header with a search form that works without
 * JavaScript, breadcrumbs, the content, and a footer naming the sources.
 */
export function layout({ crumbs = [], body }) {
  return el('div', HEADER + trail(crumbs) + el('main', body, ' class="sp-main"') + FOOTER, ' class="sp"')
}

/**
 * Fewest words a record's page must say to be offered to search engines.
 *
 * On 2026-12-24 Search Console listed more than half of what the sitemap
 * submitted as "crawled, currently not indexed". Measured on 300 sitemap
 * pages as Googlebot receives them (the text of <main>), the kinds Google
 * passed over were the thin ones: contracts (median 74 words), funds (58),
 * venues (50), most grants (134) and legal acts (124). A page that restates
 * one notice in a template gives a search engine nothing to keep, and many
 * such pages weigh on how it judges the rest of the site. Companies (median
 * 503) and public bodies (818) were mostly well above the line.
 *
 * Below it a record's page asks not to be indexed but keeps its links
 * followed, so the pages it links to are still found. The sitemap leaves
 * the thin kinds out for the same reason (fontem-api sitemap_lists).
 */
export const MIN_INDEXED_WORDS = 150

const ENTITY = /^&#?[a-z0-9]{1,8};/i
const LETTER_OR_DIGIT = /[\p{L}\p{N}]/u
const SPACE = /\s/

/**
 * Words in an HTML fragment: runs of text with a letter or digit, tags and
 * entities left out. One pass, no regular expression over the whole input:
 * a tag pattern applied to text full of "<" backtracks (SonarQube
 * javascript:S5852).
 */
export function wordCount(html) {
  const s = String(html || '')
  let count = 0
  let inWord = false
  let hasLetter = false
  const close = () => {
    if (inWord && hasLetter) count += 1
    inWord = false
    hasLetter = false
  }
  let i = 0
  while (i < s.length) {
    const ch = s[i]
    if (ch === '<') {
      close()
      const end = s.indexOf('>', i)
      i = end < 0 ? s.length : end + 1
      continue
    }
    const entity = ch === '&' ? ENTITY.exec(s.slice(i, i + 11)) : null
    if (entity) {
      close()
      i += entity[0].length
      continue
    }
    if (SPACE.test(ch)) {
      close()
    } else {
      inWord = true
      hasLetter = hasLetter || LETTER_OR_DIGIT.test(ch)
    }
    i += 1
  }
  close()
  return count
}

/**
 * `minWords`: a record's page (a company, a contract...) passes
 * MIN_INDEXED_WORDS; a thinner one is `noindex, follow`. A robots value
 * given outright wins: it says why, which a word count cannot.
 */
function page({ status = 200, title, description, canonicalPath, jsonLd = [], crumbs = [], body, robots, minWords, ogImage, ogVideo }) {
  const thin = !robots && minWords && wordCount(body) < minWords
  return {
    status,
    ogImage,
    ogVideo,
    title: clamp(title, 60),
    description: clamp(description, 160),
    canonicalPath,
    robots: thin ? 'noindex, follow' : robots,
    jsonLd: crumbs.length > 1 ? [...jsonLd, breadcrumbsJsonLd(crumbs)] : jsonLd,
    html: layout({ crumbs, body }),
  }
}

/** What every missing entity answers: a real 404 that nothing indexes. */
export function notFoundPage(what = 'page') {
  const text = `This ${what} does not exist on Dargle, or has been removed.`
  return page({
    status: 404,
    title: 'Not found — Dargle',
    description: text,
    canonicalPath: null,
    robots: 'noindex',
    body: el('h1', 'Not found') + el('p', esc(text))
      + el('p', link('/search', 'Search Dargle') + ' or go to the ' + link('/', 'home page') + '.'),
  })
}

// ── countries ────────────────────────────────────────────────────────

/** "Germany (incl. German Democratic Republic 'DD' from 1991)" is
 *  Eurostat's trade-statistics label; a reader wants "Germany". */
export function cleanCountry(label) {
  const s = String(label || '')
  const at = s.indexOf(' (incl.')
  return at > 0 && s.endsWith(')') ? s.slice(0, at) : s
}

// The covered countries' alpha-2, so a name never depends on the trade
// list: environments without trade data serve an empty one, and a fetch
// that fails would otherwise put "DEU" in a page title.
const ALPHA2 = {
  AUT: 'AT', BEL: 'BE', BGR: 'BG', HRV: 'HR', CYP: 'CY', CZE: 'CZ', DNK: 'DK', EST: 'EE',
  FIN: 'FI', FRA: 'FR', DEU: 'DE', GRC: 'GR', HUN: 'HU', IRL: 'IE', ITA: 'IT', LVA: 'LV',
  LTU: 'LT', LUX: 'LU', MLT: 'MT', NLD: 'NL', POL: 'PL', PRT: 'PT', ROU: 'RO', SVK: 'SK',
  SVN: 'SI', ESP: 'ES', SWE: 'SE', ISL: 'IS', LIE: 'LI', NOR: 'NO', CHE: 'CH', GBR: 'GB',
  USA: 'US', CHN: 'CN', JPN: 'JP', CAN: 'CA', AUS: 'AU', IND: 'IN', BRA: 'BR', TUR: 'TR',
  UKR: 'UA', SRB: 'RS', ALB: 'AL', MKD: 'MK', MNE: 'ME', BIH: 'BA', MDA: 'MD', GEO: 'GE',
}
const REGION_NAMES = new Intl.DisplayNames(['en'], { type: 'region' })

function builtInName(code) {
  const a2 = ALPHA2[code]
  return a2 ? REGION_NAMES.of(a2) : ''
}

const countryOf = (ctx, code) => {
  if (!code) return ''
  return cleanCountry(ctx.countryName?.(code)) || builtInName(code) || code
}
const countryLink = (ctx, code) => (code ? link(paths.country(code), countryOf(ctx, code)) : '')

function countryCrumb(ctx, code) {
  return code ? [[countryOf(ctx, code), paths.country(code)]] : []
}

// ── contracts in lists ───────────────────────────────────────────────


/** A value a reader may take at face value: published, and not held back. */
const shownValue = (c) => (c.value_quarantined ? '' : eur(c.value_eur))

// The list endpoints flatten buyer and supplier into strings beside their
// ids; the detail endpoint nests them as objects. Read both.
function party(objOrName, idKey, flatId, flatName) {
  if (objOrName && typeof objOrName === 'object') {
    return { id: objOrName[idKey] || flatId, name: objOrName.name || '' }
  }
  return { id: flatId, name: objOrName || flatName || '' }
}

const partyCell = (p, toPath) => (p.id ? link(toPath(p.id), p.name) : esc(p.name))

function contractTitleCell(c) {
  const id = c.ted_notice_id || c.notice_id || c.contract_key
  const title = c.title || c.title_original || c.ted_publication_number || id
  return id ? link(paths.contract(id), title) : esc(title)
}

function supplierCell(c) {
  const s = party(c.contractor, 'gmr_id', c.contractor_gmr_id, c.contractor_name)
  const more = c.contractor_count > 1 ? ` (+${int(c.contractor_count - 1)})` : ''
  return partyCell(s, paths.company) + esc(more)
}

function contractRows(contracts, { buyer = true, supplier = false } = {}) {
  return (contracts || []).map((c) => {
    const row = [contractTitleCell(c)]
    if (buyer) row.push(partyCell(party(c.authority, 'authority_id', c.authority_id, c.authority_name), paths.authority))
    if (supplier) row.push(supplierCell(c))
    row.push(esc(shownValue(c)), esc(date(c.award_date)))
    return row
  })
}

// ── what the profile endpoints add ───────────────────────────────────
//
// The app's sections, read from the same endpoints: who owns and runs the
// entity, its accounts, what Wikidata says about it, whom it trades with and
// in which sectors, where, its EU grants and its discussions. A section with
// nothing to say is left out (section() drops an empty body).

const pct = (v) => (isAmount(v) ? `${Number(v).toLocaleString('en-GB', { maximumFractionDigits: 2 })}%` : '')

/** A compact amount in its own currency (EDGAR filers report in dollars). */
function money(v, currency = 'EUR') {
  if (!isAmount(v)) return ''
  try {
    // Both bounds: left to the default, the minimum differs between ICU
    // versions ("US$3.0bn" on Node 22, "US$3bn" on 24).
    return new Intl.NumberFormat('en-GB', {
      style: 'currency', currency, notation: 'compact', minimumFractionDigits: 0, maximumFractionDigits: 1,
    }).format(Number(v))
  } catch {
    return eurShort(v)
  }
}

const PARTY_PATH = {
  company: paths.company, fund: paths.fund, person: paths.person, authority: paths.authority,
}

/** An owner, holding, director or subsidiary, linked to its page when it has one. */
function partyLink(p) {
  const to = PARTY_PATH[p?.kind]
  return p?.id && to ? link(to(p.id), p.name || '') : esc(p?.name || '')
}

const capitalise = (text) => (text ? text.charAt(0).toUpperCase() + text.slice(1) : '')

// ── Wikidata

function wikiValue(v) {
  if (isHttp(v.url)) return ext(v.url, v.url.replace(/^https?:\/\/(www\.)?/, '').replace(/\/$/, ''))
  return esc(v.label || v.value || '')
}

/** A Wikidata statement's first plain value ("1987" for P571), or ''. */
export function wikiFact(w, property) {
  const fact = (w?.facts || []).find((f) => f.property === property)
  const v = fact?.values?.[0]
  return v ? String(v.value || v.label || v.url || '') : ''
}

function wikidataSection(w) {
  const rows = (w?.facts || [])
    .filter((f) => f.property !== 'P17' && f.values?.length)
    .map((f) => [capitalise(f.label || f.property), f.values.slice(0, 8).map(wikiValue).join(', ')])
  const intro = w?.description ? el('p', esc(`${capitalise(w.description)}.`)) : ''
  if (!intro && !rows.length) return ''
  const credit = el('p', esc('From ') + ext(w.url || wikidataUrl(w.qid), 'Wikidata') + esc(' (CC0).'), ' class="sp-source"')
  return section('About', intro + facts(rows) + credit)
}

// ── accounts

const FIN_COLUMNS = [
  ['Revenue', 'revenue'], ['Gross profit', 'gross_profit'], ['Net income', 'net_income'],
  ['Operating cash flow', 'operating_cashflow'], ['Free cash flow', 'free_cashflow'],
  ['Total assets', 'total_assets'], ['Equity', 'equity'],
]
const FIN_SOURCES = {
  esef: 'the annual financial reports it filed in ESEF, the EU single electronic format',
  edgar: 'its filings with the US SEC (EDGAR)',
}

function financialYears(f) {
  return (f?.per_year || []).filter((y) => FIN_COLUMNS.some(([, k]) => isAmount(y[k]))).slice(0, 10)
}

function marketFacts(f) {
  const snap = f.market_snapshot || {}
  const cur = snap.currency || f.currency || 'EUR'
  const low = money(snap.week_52_low, cur)
  const high = money(snap.week_52_high, cur)
  const r = f.ratios_summary || {}
  return facts([
    ['Market capitalisation', esc(money(snap.market_cap, cur))],
    ['Share price', esc(isAmount(snap.current_price) ? `${Number(snap.current_price).toFixed(2)} ${cur}` : '')],
    ['52-week range', low && high ? esc(`${low} – ${high}`) : ''],
    ['Return on equity (average)', esc(pct(r.avg_roe))],
    ['Net margin (average)', esc(pct(r.avg_npm))],
    ['Revenue growth (average a year)', esc(pct(r.avg_revenue_growth))],
  ])
}

function financialsSection(f) {
  const years = financialYears(f)
  if (!years.length) return ''
  const cur = f.currency || 'EUR'
  const cols = FIN_COLUMNS.filter(([, k]) => years.some((y) => isAmount(y[k])))
  const rows = years.map((y) => [esc(String(y.year)), ...cols.map(([, k]) => esc(money(y[k], y.currency || cur)))])
  const source = FIN_SOURCES[f.data_source] ? el('p', esc(`From ${FIN_SOURCES[f.data_source]}.`), ' class="sp-source"') : ''
  return section('Financials', table(['Year', ...cols.map(([h]) => h)], rows) + marketFacts(f) + source)
}

/** "In 2025 it reported revenue of €80.8B and net income of €10.9B." or ''. */
function financialSentence(f) {
  const y = financialYears(f)[0]
  if (!y) return ''
  const cur = y.currency || f.currency || 'EUR'
  const parts = []
  if (isAmount(y.revenue)) parts.push(`revenue of ${money(y.revenue, cur)}`)
  if (isAmount(y.net_income)) parts.push(`net income of ${money(y.net_income, cur)}`)
  return parts.length ? `In ${y.year} it reported ${parts.join(' and ')}.` : ''
}

// ── ownership

const stakeRow = (x) => [partyLink(x.party), esc(pct(x.stake?.pct_capital)), esc(pct(x.stake?.pct_votes)), esc(date(x.stake?.as_of))]
const seatItem = (x) => partyLink(x.party) + esc(x.seat?.role ? `, ${x.seat.role}` : '')
const DIRECTION = { up: 'rose above', down: 'fell below' }

function changeRow(c) {
  const crossed = (c.thresholds || []).map((t) => `${t}%`).join(', ')
  const what = [DIRECTION[c.direction], crossed].filter(Boolean).join(' ')
  const notice = isHttp(c.url) ? ext(c.url, c.notice || 'notice') : esc(c.notice || '')
  return [esc(date(c.date)), esc(c.holder || c.declarant || ''), esc(what), esc(pct(c.pct_capital)), notice]
}

function moreNote(shown, total, what) {
  return Number(total) > shown ? el('p', esc(`Showing ${int(shown)} of ${int(total)} ${what}.`)) : ''
}

function subsidiariesSection(o) {
  const subs = o.group?.subsidiaries || {}
  const items = (subs.items || []).slice(0, 60)
  return section('Subsidiaries', list(items.map((x) => partyLink(x.party))) + moreNote(items.length, subs.total, 'subsidiaries'))
}

function ownershipSections(o) {
  if (!o) return ''
  const stakeHead = ['Capital', 'Votes', 'As of']
  const directors = (o.directors?.items || []).slice(0, 40)
  const seats = (o.board_seats?.items || []).slice(0, 40)
  const body = section('Shareholders', table(['Shareholder', ...stakeHead], (o.owners?.items || []).slice(0, 30).map(stakeRow)))
    + section('Stakes it holds', table(['Company', ...stakeHead], (o.holdings?.items || []).slice(0, 30).map(stakeRow)))
    + section('Parent companies', list((o.group?.parents || []).map((x) => partyLink(x.party))))
    + subsidiariesSection(o)
    + section('Board and management', list(directors.map(seatItem)) + moreNote(directors.length, o.directors?.total, 'people'))
    + section('Board seats in other companies', list(seats.map(seatItem)) + moreNote(seats.length, o.board_seats?.total, 'seats'))
    + section('Declared changes in its shareholding',
      table(['Date', 'Holder', 'Threshold', 'Capital after', 'Notice'], (o.declared_changes || []).slice(0, 15).map(changeRow)))
  if (!body) return ''
  const sources = (o.sources || []).map((x) => ext(x.url, x.name) || esc(x.name || '')).filter(Boolean)
  return body + (sources.length ? el('p', esc('Ownership from ') + sources.join(', ') + '.', ' class="sp-source"') : '')
}

// ── whom it trades with, in which sectors, where

function counterpartyOf(c, side) {
  return side === 'buyer'
    ? party(c.authority, 'authority_id', c.authority_id, c.authority_name)
    : party(c.contractor, 'gmr_id', c.contractor_gmr_id, c.contractor_name)
}

function tally(contracts, keyOf) {
  const out = new Map()
  for (const c of contracts) {
    const key = keyOf(c)
    if (!key) continue
    const t = out.get(key.id) || { ...key, n: 0, eur: 0 }
    t.n += 1
    t.eur += c.value_quarantined || !isAmount(c.value_eur) ? 0 : Number(c.value_eur)
    out.set(key.id, t)
  }
  return [...out.values()].sort((a, b) => b.eur - a.eur || b.n - a.n)
}

function counterpartyKey(c, side) {
  const p = counterpartyOf(c, side)
  return p.name ? { id: p.id || p.name, p } : null
}

function sectorKey(c) {
  const d = cpvDivision(c.cpv)
  return d ? { id: d, label: CPV_DIVISIONS[d] } : null
}

const countValueRow = (first, t) => [first, esc(int(t.n)), esc(t.eur ? eur(t.eur) : '')]

/** Main buyers (or suppliers) and sectors, over the contracts the page read. */
function tradeSections(largest, side) {
  const rows = largest?.contracts || []
  if (!rows.length) return ''
  const toPath = side === 'buyer' ? paths.authority : paths.company
  const who = tally(rows, (c) => counterpartyKey(c, side)).slice(0, 10)
    .map((t) => countValueRow(partyCell(t.p, toPath), t))
  const sectors = tally(rows, sectorKey).slice(0, 8).map((t) => countValueRow(esc(t.label), t))
  const basis = rows.length < Number(largest.contract_count || 0)
    ? el('p', esc(`Counted over its ${int(rows.length)} largest contracts by value.`), ' class="sp-source"') : ''
  const head = side === 'buyer' ? 'Buyer' : 'Supplier'
  return section(side === 'buyer' ? 'Main buyers' : 'Main suppliers', table([head, 'Contracts', 'Value'], who) + basis)
    + section('Main sectors', table(['Sector (CPV division)', 'Contracts', 'Value'], sectors) + basis)
}

function regionsSection(geo, title) {
  const rows = (geo?.regions || [])
    .filter((r) => Number(r.value) > 0)
    .sort((a, b) => Number(b.value) - Number(a.value))
    .slice(0, 25)
    .map((r) => [esc(r.label || r.nuts_code || ''), esc(int(r.value))])
  return section(title, table(['Region', 'Contracts'], rows))
}

// ── EU grants and discussions

function grantRow(g) {
  const title = g.title || g.title_original || g.disclosure_id
  return [
    g.disclosure_id ? link(paths.grant(g.disclosure_id), title) : esc(title),
    esc(g.programme || g.fund || ''),
    esc(eur(g.eu_contribution)),
    esc(g.year ? String(g.year) : ''),
  ]
}

function grantsSection(grants, nodes) {
  const items = (grants?.grants || []).slice(0, 25)
  if (items.length) {
    return section('EU cohesion funding', table(['Project', 'Programme', 'EU contribution', 'Year'], items.map(grantRow))
      + moreNote(items.length, grants.grant_count, 'projects'))
  }
  return section('EU cohesion funding', list((nodes || []).slice(0, 25).map(disclosureLink)))
}

function discussionItem(t) {
  const n = Number(t.comments || 0)
  return link(paths.discussion(t.id), t.title || '') + esc(n ? ` — ${int(n)} ${plural(n, 'comment')}` : '')
}

function discussionsSection(d) {
  return section('Discussions', list((d?.items || []).filter((t) => t.id && t.title).slice(0, 10).map(discussionItem)))
}

// ── company ──────────────────────────────────────────────────────────

const LOBBYING_SYSTEMS = new Set(['eu-transparency-register', 'eu_lobbying', 'eu-lobbying', 'transparency-register'])

function isGrant(node) {
  return node.properties?.system === 'eu-cohesion' || node.type === 'CohesionProject'
}

function isLobbying(node) {
  return LOBBYING_SYSTEMS.has(node.properties?.system) || node.type === 'Lobbyist'
}

const EDGE_SECTION = { LISTED_AS: 'listings', SANCTIONED: 'sanctions', DIRECTS: 'people' }
const DISCLOSURE_EDGES = new Set(['FILED_BY', 'BENEFICIARY_OF', 'REPRESENTS'])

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
    const other = nodes.get(e.source === centreId ? e.target : e.source)
    if (!other) continue
    if (e.type === 'HAS_WIKI') {
      out.wikidata = other.properties?.qid || null
    } else if (DISCLOSURE_EDGES.has(e.type)) {
      if (isGrant(other)) out.grants.push(other)
      else if (isLobbying(other)) out.lobbying.push(other)
    } else if (EDGE_SECTION[e.type]) {
      out[EDGE_SECTION[e.type]].push(other)
    }
  }
  return out
}

function disclosureLink(node) {
  const id = node.properties?.disclosure_id
  if (!id) return esc(node.label)
  return isGrant(node) ? link(paths.grant(id), node.label) : link(paths.lobbyist(id), node.label)
}

function companySentence(profile, c, country, extras = {}) {
  const n = Number(profile.contract_count || 0)
  const group = profile.group
  const where = country ? ` registered in ${country}` : ''
  const parts = [`${profile.company_name} is a company${where}.`]
  parts.push(n
    ? `It won ${int(n)} public ${plural(n, 'contract')} worth ${eurShort(profile.total_contract_value_eur)} in the last five years.`
    : 'No public contracts awarded to it in the last five years are on record.')
  if (group?.root_name && group.root_id !== profile.gmr_id) {
    parts.push(`It belongs to the ${group.root_name} group (${int(group.entity_count)} companies).`)
  }
  if (c.lobbying.length) parts.push('It is on the EU Transparency Register.')
  if (c.grants.length) parts.push(`It received EU cohesion funding for ${int(c.grants.length)} ${plural(c.grants.length, 'project')}.`)
  const sanctioned = extras.market ? extras.market.sanctions?.length : c.sanctions.length
  if (sanctioned) parts.push('It appears on the EU sanctions list.')
  const filed = Number(extras.filings?.total || 0)
  if (filed) parts.push(`It filed ${int(filed)} regulated ${plural(filed, 'document')} with France's AMF.`)
  const venues = extras.market?.operated_venues?.length || 0
  if (venues) parts.push(`It operates ${int(venues)} trading ${plural(venues, 'venue')}.`)
  const accounts = financialSentence(extras.fundamentals)
  if (accounts) parts.splice(1, 0, accounts)
  return parts.join(' ')
}

function companyFacts(profile, centre, c, ctx) {
  const n = Number(profile.contract_count || 0)
  const group = profile.group
  const inGroup = group?.root_id && group.root_id !== profile.gmr_id
  const qid = profile.wikidata_qid || c.wikidata
  return facts([
    ['Country', countryLink(ctx, profile.country)],
    ['City', esc(centre.city || '')],
    ['LEI', esc(centre.lei || '')],
    ['Also known as', esc((centre.aliases || []).slice(0, 5).join('; '))],
    ['Public contracts (5 years)', n ? esc(int(n)) : ''],
    ['Contract value (5 years)', n ? esc(eur(profile.total_contract_value_eur)) : ''],
    ['Corporate group', inGroup ? link(paths.company(group.root_id), group.root_name) : ''],
    ['Wikidata', ext(wikidataUrl(qid), qid || '')],
  ])
}

function groupMember(m) {
  const count = m.contracts ? ` — ${int(m.contracts)} contracts` : ''
  return link(paths.company(m.gmr_id), m.name) + esc(count)
}

/** A regulated filing as a line: date, kind, and the title linking to the document. */
function filingItem(f) {
  const head = esc([date(f.date), f.kind_label || f.kind].filter(Boolean).join(' — '))
  const lang = f.title_lang ? attr('lang', f.title_lang) : ''
  const title = isHttp(f.url)
    ? el('a', esc(f.title || ''), attr('href', f.url) + ' rel="nofollow noopener"' + lang)
    : esc(f.title || '')
  return `${head}: ${title}`
}

function filingsSection(filings) {
  const items = (filings?.items || []).map(filingItem)
  if (!items.length) return ''
  const more = Number(filings.total || 0) > items.length
    ? el('p', esc(`Showing the latest ${int(items.length)} of ${int(filings.total)}.`)) : ''
  return section("Regulated filings (France's AMF)", list(items) + more)
}

/** Listings with their venues, venues operated and sanctions entries, from /market. */
function marketSections(market) {
  if (!market) return ''
  const listings = (market.listings?.rows || []).slice(0, 40).map((l) => [
    esc(l.isin || ''), esc(l.ticker || ''),
    l.venue_known ? link(paths.venue(l.mic), l.venue || l.mic) : esc(l.mic || ''),
    esc(l.currency || ''),
  ])
  const operated = (market.operated_venues || []).map((v) => link(paths.venue(v.mic), `${v.name} (${v.mic})`))
  const sanctions = (market.sanctions || []).map((x) => link(paths.sanction(x.entity_id), x.name))
  return section('Sanctions', list(sanctions))
    + section('Stock market listings', table(['ISIN', 'Ticker', 'Venue', 'Currency'], listings))
    + section('Trading venues it operates', list(operated))
}

function directorsSection(profile, ownership) {
  if (ownership?.directors?.items?.length) return ''  // ownershipSections names them, linked
  const directors = (profile.directors || []).slice(0, 25).map((d) => esc([d.name, d.role].filter(Boolean).join(', ')))
  return section('Directors', list(directors))
}

function groupSection(profile, ownership) {
  if (ownership?.group?.subsidiaries?.items?.length) return ''  // listed as subsidiaries
  const members = (profile.group?.members || []).filter((m) => m.gmr_id !== profile.gmr_id).slice(0, 50)
  return section('Group members', list(members.map(groupMember)))
}

function contractsSections(profile, largest) {
  const head = ['Contract', 'Buyer', 'Value', 'Awarded']
  return section('Largest public contracts', table(head, contractRows((largest?.contracts || []).slice(0, 25))))
    + section('Recent public contracts', table(head, contractRows(profile.recent_contracts)))
    + tradeSections(largest, 'buyer')
}

function companySections(profile, c, extras = {}) {
  const listings = c.listings.map((l) => esc([l.label, l.properties?.isin, l.properties?.mic].filter(Boolean).join(' · ')))
  const market = extras.market
    ? marketSections(extras.market)
    : section('Stock market listings', list(listings)) + section('Sanctions', list(c.sanctions.map((x) => esc(x.label))))
  return wikidataSection(extras.wikidata)
    + financialsSection(extras.fundamentals)
    + contractsSections(profile, extras.largest)
    + regionsSection(extras.regions, 'Where its buyers are')
    + filingsSection(extras.filings)
    + market
    + ownershipSections(extras.ownership)
    + directorsSection(profile, extras.ownership)
    + groupSection(profile, extras.ownership)
    + grantsSection(extras.grants, c.grants)
    + section('Lobbying registrations', list(c.lobbying.map(disclosureLink)))
    + discussionsSection(extras.discussions)
}

/** The entity's own site and its Wikidata item, for sameAs. */
function sameAsOf(qid, wikidata) {
  const site = (wikidata?.facts || []).find((f) => f.property === 'P856')?.values?.[0]?.url
  const out = [qid ? wikidataUrl(qid) : '', isHttp(site) ? site : ''].filter(Boolean)
  return out.length ? out : null
}

function companyJsonLd(profile, centre, extras = {}) {
  const group = profile.group
  const inGroup = group?.root_id && group.root_id !== profile.gmr_id
  const subs = (extras.ownership?.group?.subsidiaries?.items || []).slice(0, 20)
    .filter((x) => x.party?.id && x.party.kind === 'company')
    .map((x) => ({ '@type': 'Organization', name: x.party.name, url: CANONICAL + paths.company(x.party.id) }))
  return compact({
    '@context': SCHEMA,
    '@type': 'Organization',
    name: profile.company_name,
    url: CANONICAL + paths.company(profile.gmr_id),
    description: extras.wikidata?.description ? capitalise(extras.wikidata.description) : null,
    foundingDate: wikiFact(extras.wikidata, 'P571') || null,
    leiCode: centre.lei,
    address: address(profile.country, centre.city),
    sameAs: sameAsOf(profile.wikidata_qid, extras.wikidata),
    parentOrganization: inGroup
      ? { '@type': 'Organization', name: group.root_name, url: CANONICAL + paths.company(group.root_id) }
      : null,
    subOrganization: subs.length ? subs : null,
  })
}

export function companyPage(profile, graph, ctx = {}, extras = {}) {
  if (!profile?.company_name) return notFoundPage('company')
  const id = profile.gmr_id
  const name = profile.company_name
  const country = countryOf(ctx, profile.country)
  const c = connections(graph, id)
  const centre = (graph?.nodes || []).find((n) => n.id === id)?.properties || {}
  const sentence = companySentence(profile, c, country, extras)
  const suffix = country ? ` (${country})` : ''
  return page({
    minWords: MIN_INDEXED_WORDS,
    title: `${name}${suffix} — Dargle`,
    description: sentence,
    canonicalPath: paths.company(id),
    jsonLd: [companyJsonLd(profile, centre, extras)],
    crumbs: [['Dargle', '/'], ...countryCrumb(ctx, profile.country), [name, paths.company(id)]],
    body: el('h1', esc(name)) + lede(sentence) + companyFacts(profile, centre, c, ctx) + companySections(profile, c, extras),
  })
}

// ── public body ──────────────────────────────────────────────────────

// A public body that is also a company (fontem/gitops#765) won contracts
// as well; a page that only said what it bought would describe a mainly-
// supplier body as a buyer.
function supplierSentence(side) {
  const n = Number(side?.contract_count || 0)
  if (!n) return ''
  const worth = side.total_contract_value_eur > 0 ? ` worth ${eurShort(side.total_contract_value_eur)}` : ''
  return ` As a supplier it won ${int(n)} public ${plural(n, 'contract')}${worth}.`
}

function authoritySentence(profile, original, country) {
  const n = Number(profile.contract_count || 0)
  const aka = original ? ` (${original})` : ''
  const where = country ? ` in ${country}` : ''
  const spend = n
    ? `It awarded ${int(n)} public ${plural(n, 'contract')} worth ${eurShort(profile.total_spend_eur)} in the last five years.`
    : 'No contracts it awarded in the last five years are on record.'
  const won = supplierSentence(profile.as_company)
  // A body that won more than it bought is described as the supplier it
  // mostly is: its wins first, where the clamped description still has them.
  const mainlySupplier = Number(profile.as_company?.contract_count || 0) > n
  const tail = mainlySupplier ? `${won.trim()} ${spend}` : `${spend}${won}`
  return `${profile.authority_name}${aka} is a public body${where}. ${tail}`
}

function supplierFacts(side) {
  const won = Number(side?.contract_count || 0)
  return [
    ['Contracts won as a supplier', won ? esc(int(won)) : ''],
    ['Won (value)', won && side.total_contract_value_eur > 0 ? esc(eur(side.total_contract_value_eur)) : ''],
    ['EU Recovery Fund received', esc(eur(side?.recovery_fund?.total_eur))],
  ]
}

function authoritySections(profile, largest, extras = {}) {
  const head = ['Contract', 'Supplier', 'Value', 'Awarded']
  const asSupplier = { buyer: false, supplier: true }
  const recent = extras.recent?.contracts?.length ? extras.recent.contracts : profile.recent_contracts
  const regions = extras.regions?.regions?.length ? extras.regions : extras.countries
  const wins = (extras.wins?.contracts || []).slice(0, 25)
  return wikidataSection(extras.wikidata)
    + section('Largest contracts', table(head, contractRows((largest?.contracts || []).slice(0, 25), asSupplier)))
    + section('Most recent contracts', table(head, contractRows((recent || []).slice(0, 25), asSupplier)))
    + tradeSections(largest, 'supplier')
    + regionsSection(regions, 'Where its suppliers are')
    + section('Contracts it won as a supplier', table(['Contract', 'Buyer', 'Value', 'Awarded'], contractRows(wins)))
    + discussionsSection(extras.discussions)
}

export function authorityPage(profile, contracts, ctx = {}, extras = {}) {
  if (!profile?.authority_name) return notFoundPage('public body')
  const id = profile.authority_id
  const name = profile.authority_name
  const original = profile.authority_name_original === name ? '' : profile.authority_name_original || ''
  const country = countryOf(ctx, profile.country)
  const n = Number(profile.contract_count || 0)
  const sentence = authoritySentence(profile, original, country)
  const body = el('h1', esc(name)) + sub(original) + lede(sentence)
    + facts([
      ['Country', countryLink(ctx, profile.country)],
      ['Contracts awarded (5 years)', n ? esc(int(n)) : ''],
      ['Spend (5 years)', n ? esc(eur(profile.total_spend_eur)) : ''],
      ...supplierFacts(profile.as_company),
      ['Wikidata', ext(wikidataUrl(profile.wikidata_qid), profile.wikidata_qid || '')],
    ])
    + authoritySections(profile, contracts, extras)
  const org = compact({
    '@context': SCHEMA,
    '@type': 'GovernmentOrganization',
    name,
    alternateName: original,
    url: CANONICAL + paths.authority(id),
    description: extras.wikidata?.description ? capitalise(extras.wikidata.description) : null,
    address: address(profile.country),
    sameAs: sameAsOf(profile.wikidata_qid, extras.wikidata),
  })
  return page({
    minWords: MIN_INDEXED_WORDS,
    title: `${name} — public contracts — Dargle`,
    description: sentence,
    canonicalPath: paths.authority(id),
    jsonLd: [org],
    crumbs: [['Dargle', '/'], ...countryCrumb(ctx, profile.country), [name, paths.authority(id)]],
    body,
  })
}

// ── contract ─────────────────────────────────────────────────────────

function contractSentence(c, title) {
  const buyer = c.authority?.name
  const supplier = c.contractor?.name
  const tenders = c.integrity?.tenders_received
  const parts = [`Public contract "${title}"`]
  if (buyer) parts.push(` awarded by ${buyer}`)
  if (supplier) parts.push(` to ${supplier}`)
  if (c.award_date) parts.push(` on ${date(c.award_date)}`)
  if (c.value_eur && !c.value_quarantined) parts.push(`, worth ${eurShort(c.value_eur)}`)
  parts.push('.')
  if (tenders) parts.push(` Tenders received: ${int(tenders)}.`)
  return parts.join('')
}

function supplierFact(c) {
  const s = c.contractor || {}
  if (s.gmr_id) return link(paths.company(s.gmr_id), s.name)
  if (s.name) return esc(s.name)
  const withheld = Array.isArray(c.suppliers_withheld) ? c.suppliers_withheld : []
  if (!withheld.length && !c.supplier_not_disclosed) return ''
  // The buyer's own name for the winning bid, quoted like the view does:
  // text from the notice, not an identified company.
  const declared = [...new Set(withheld.map((w) => declaredName(w)).filter(Boolean))]
  if (!declared.length) return 'Not disclosed'
  const quoted = declared.map((d) => '“' + esc(d) + '”').join(', ')
  return `Not disclosed. Name given for the winning bid: ${quoted}`
}

/** "09300000 (Petroleum products, fuel, electricity …)": the code in words. */
function cpvFact(code) {
  const d = cpvDivision(code)
  return d ? `${code} (${CPV_DIVISIONS[d]})` : (code || '')
}

function contractFacts(c, ctx) {
  const id = c.ted_notice_id
  const buyer = c.authority || {}
  const integ = c.integrity || {}
  const notice = c.ted_publication_number || id
  const entry = c.register?.source_url
  return facts([
    ['Buyer', buyer.authority_id ? link(paths.authority(buyer.authority_id), buyer.name) : esc(buyer.name || '')],
    ['Supplier', supplierFact(c)],
    ['Supplier country', countryLink(ctx, c.contractor?.country)],
    ['Value', esc(shownValue(c))],
    ['Awarded', esc(date(c.award_date))],
    ['Procedure', esc(c.procedure_type || integ.procedure_type || '')],
    ['Tenders received', integ.tenders_received ? esc(int(integ.tenders_received)) : ''],
    ['Main CPV code', esc(cpvFact(c.cpv_main))],
    ['Framework agreement', c.framework || integ.is_framework ? 'Part of a framework agreement' : ''],
    ['TED notice', c.ted_url ? ext(c.ted_url, notice) : esc(notice || '')],
    // A national register (Portugal's BASE, France's DECP): its own entry.
    ['Register entry', entry ? ext(entry, `${registerOf(c.register.source || c.source)?.tag || ''} ${c.register.source_id || ''}`.trim()) : ''],
  ])
}

function contractCrumbs(c, ctx, title) {
  const buyer = c.authority || {}
  const id = c.ted_notice_id || c.contract_key
  if (buyer.authority_id) return [['Dargle', '/'], [buyer.name || 'Buyer', paths.authority(buyer.authority_id)], [title, paths.contract(id)]]
  const code = buyer.country || c.contractor?.country
  return [['Dargle', '/'], ...countryCrumb(ctx, code), [title, paths.contract(id)]]
}

// ── a contract among the others: the same sections as ContractContext.vue

const contractRowLink = (row) => {
  const id = row.ted_notice_id || row.contract_key
  const title = row.title || 'Untitled contract'
  return id ? link(paths.contract(id), title) : esc(title)
}

const worth = (v) => (isAmount(v) && Number(v) > 0 ? `, worth ${eur(v)} in all` : '')

function between(p) {
  const first = date(p.first)
  const last = date(p.last)
  if (!first) return ''
  return first === last ? `, on ${first}` : `, between ${first} and ${last}`
}

function pairSection(x, buyer) {
  const supplier = x.supplier?.name
  if (!supplier) return ''
  const p = x.pair || {}
  const n = Number(p.contracts || 0)
  const heading = `${buyer} and ${supplier}`
  if (!n) return section(heading, el('p', esc(`No other contract between ${buyer} and ${supplier} is on record.`)))
  const items = p.items || []
  const shown = items.length < n ? ` The ${items.length} most recent:` : ''
  const lead = `Besides this contract, ${buyer} has awarded ${supplier} ${int(n)} other ${plural(n, 'contract')}`
    + `${worth(p.value_eur)}${between(p)}.${shown}`
  return section(heading, el('p', esc(lead))
    + table(['Awarded', 'Contract', 'Value'], items.map((r) => [esc(date(r.award_date)), contractRowLink(r), esc(eur(r.value_eur))])))
}

function supplierSection(x) {
  const s = x.supplier
  const n = Number(s?.contracts || 0)
  if (!n) return ''
  const buyers = Number(s.buyers || 0)
  const lead = `${s.name} has won ${int(n)} public ${plural(n, 'contract')} on record${worth(s.value_eur)}, `
    + `from ${int(buyers)} ${plural(buyers, 'buyer')}.`
  const top = (s.top_buyers || []).map((b) => [
    b.authority_id ? link(paths.authority(b.authority_id), b.name) : esc(b.name || ''),
    esc(int(b.contracts)), esc(isAmount(b.value_eur) && Number(b.value_eur) > 0 ? eur(b.value_eur) : ''),
  ])
  const more = s.gmr_id ? el('p', esc('The full record: ') + link(paths.company(s.gmr_id), s.name) + '.') : ''
  return section(`Public contracts won by ${s.name}`, el('p', esc(lead))
    + (top.length ? el('h3', esc('Most frequent buyers')) + table(['Buyer', 'Contracts', 'Value'], top) : '')
    + more)
}

function sectorSection(x, buyer) {
  const code = x.cpv?.code
  const d = cpvDivision(code)
  if (!d) return ''
  const sec = x.sector || {}
  const n = Number(sec.contracts || 0)
  const intro = `The contract's main CPV code, ${code}, falls in division ${d}: ${CPV_DIVISIONS[d]}.`
  const heading = `Other contracts from ${buyer} in CPV division ${d}`
  if (!n) return section(heading, el('p', esc(`${intro} No other contract from ${buyer} in this division is on record.`)))
  const suppliers = Number(sec.suppliers || 0)
  const lead = `${intro} ${buyer} has awarded ${int(n)} other ${plural(n, 'contract')} in this division`
    + `${worth(sec.value_eur)}, to ${int(suppliers)} ${plural(suppliers, 'supplier')}. The most recent:`
  const rows = (sec.items || []).map((r) => [
    esc(date(r.award_date)), contractRowLink(r),
    r.supplier?.gmr_id ? link(paths.company(r.supplier.gmr_id), r.supplier.name) : esc(r.supplier?.name || ''),
    esc(eur(r.value_eur)),
  ])
  return section(heading, el('p', esc(lead)) + table(['Awarded', 'Contract', 'Supplier', 'Value'], rows))
}

/** What /contracts/{id}/context adds to the notice; '' without it. */
export function contractContextSections(c, x) {
  if (!x) return ''
  const buyer = x.buyer?.name || c?.authority?.name || 'The buyer'
  const body = pairSection(x, buyer) + supplierSection(x) + sectorSection(x, buyer)
  return body ? body + el('p', esc('Each contract is counted once, across every record of the same organisation. '
    + 'Values flagged as unreliable are left out of the totals.'), ' class="sp-source"') : ''
}

export function contractPage(c, ctx = {}, context = null) {
  // A TED contract by its notice; a register's (BASE, DECP), which has
  // none, by its contract_key ("base-pt:11486932").
  const id = c?.ted_notice_id || c?.contract_key
  if (!id) return notFoundPage('contract')
  const title = c.title || c.title_original || `Contract ${id}`
  const sentence = contractSentence(c, title)
  const original = c.title_original === title ? '' : c.title_original
  const quarantine = c.value_quarantine_reason
    ? el('p', esc(`The published value is held back from totals: ${c.value_quarantine_reason}`), ' class="sp-note"')
    : ''
  const body = el('h1', esc(title)) + sub(original) + lede(sentence) + contractFacts(c, ctx)
    + (c.description ? section('Description', paragraph(c.description, 2000)) : '')
    + quarantine
    + contractContextSections(c, context)
  return page({
    minWords: MIN_INDEXED_WORDS,
    title: `${title} — Dargle`,
    description: sentence,
    canonicalPath: paths.contract(id),
    crumbs: contractCrumbs(c, ctx, title),
    body,
  })
}

// ── lobbyist ─────────────────────────────────────────────────────────

function spendRange(spend) {
  if (!spend) return ''
  if (spend.min_eur != null && spend.max_eur != null) return `${eur(spend.min_eur)}–${eur(spend.max_eur)}`
  return eur(spend.min_eur ?? spend.max_eur)
}

function lobbyistSentence(l, country, spendText) {
  const parts = [`${l.name} is registered on the EU Transparency Register`]
  if (l.category) parts.push(` as "${l.category}"`)
  if (country) parts.push(`, based in ${country}`)
  parts.push('.')
  if (spendText) parts.push(` Declared lobbying spend: ${spendText} a year.`)
  const interests = (l.interests || []).slice(0, 4)
  if (interests.length) parts.push(` Fields of interest: ${interests.join(', ')}.`)
  return parts.join('')
}

function lobbyistFacts(l, ctx, country, spendText) {
  return facts([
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
    ['Register entry', ext(l.register_url, l.disclosure_id)],
  ])
}

function lobbyistSections(l) {
  const goals = l.goals || l.goals_summary
  return (goals ? section('Goals', paragraph(goals, 3000, l.goals_lang)) : '')
    + section('Fields of interest', list((l.interests || []).map(esc)))
    + (l.eu_legislative_proposals ? section('EU legislation followed', paragraph(l.eu_legislative_proposals, 2000)) : '')
    + (l.organisation_members ? section('Member of', paragraph(l.organisation_members, 1000)) : '')
}

function lobbyistJsonLd(l) {
  const sameAs = [isHttp(l.website) ? l.website : null, wikidataUrl(l.wikidata_qid)].filter(Boolean)
  return compact({
    '@context': SCHEMA,
    '@type': 'Organization',
    name: l.name,
    alternateName: l.acronym,
    url: CANONICAL + paths.lobbyist(l.disclosure_id),
    sameAs,
    address: address(l.country_iso, l.city),
  })
}

export function lobbyistPage(l, ctx = {}) {
  if (!l?.disclosure_id || !l.name) return notFoundPage('lobbyist')
  const id = l.disclosure_id
  const country = countryOf(ctx, l.country_iso) || l.country || ''
  const spendText = spendRange(l.declared_spend)
  const sentence = lobbyistSentence(l, country, spendText)
  return page({
    minWords: MIN_INDEXED_WORDS,
    title: `${l.name} — EU lobbying — Dargle`,
    description: sentence,
    canonicalPath: paths.lobbyist(id),
    jsonLd: [lobbyistJsonLd(l)],
    crumbs: [['Dargle', '/'], ...countryCrumb(ctx, l.country_iso), [l.name, paths.lobbyist(id)]],
    body: el('h1', esc(l.name)) + sub(l.acronym) + lede(sentence) + lobbyistFacts(l, ctx, country, spendText)
      + lobbyistSections(l),
  })
}

// ── politician ───────────────────────────────────────────────────────

const SIDES = [['for', 'for'], ['against', 'against'], ['abstention', 'abstained']]

/** Who they are, in one sentence: member or former member, country, group
 *  and party, or the office they spoke from. */
function politicianSentence(p, country) {
  if (!p.is_member) {
    const as = p.role ? `, ${p.role},` : ''
    return p.name + as + ' has spoken in the European Parliament.'
  }
  const parts = [`${p.name} ${p.in_office ? 'is' : 'was'} a member of the European Parliament`]
  if (country) parts.push(` for ${country}`)
  if (p.group_name || p.group) parts.push(`, in the ${p.group_name || p.group}`)
  if (p.party_name || p.party) parts.push(` (national party: ${p.party_name || p.party})`)
  parts.push('.')
  if (p.role) parts.push(` Role: ${p.role}.`)
  return parts.join('')
}

function politicianCounts(counts) {
  const votes = counts.final_votes || {}
  const total = SIDES.reduce((sum, [side]) => sum + (votes[side] || 0), 0)
  const spoke = `${int(counts.speeches)} ${counts.speeches === 1 ? 'speech' : 'speeches'}`
  const where = counts.debates ? ` in ${int(counts.debates)} ${plural(counts.debates, 'debate')}` : ''
  return {
    said: counts.speeches ? spoke + where : '',
    voted: total ? SIDES.map(([side, word]) => `${int(votes[side] || 0)} ${word}`).join(', ') : '',
  }
}

/** What they said, in English where the Parliament has it, with its word for
 *  who made the English: most of it is a machine's. */
function speechItem(s) {
  const english = s.text_en || ''
  const where = s.debate ? link(paths.debate(s.debate.debate_id), s.debate.title || 'Debate') + ', ' : ''
  const note = english && s.translation_origin === 'machine' ? ' (machine translation)' : ''
  return el('p', where + esc(date(s.date)) + esc(note), ' class="sp-meta"')
    + paragraph(english || s.text, 700, english ? '' : s.language)
}

function voteRow(v) {
  const position = { for: 'For', against: 'Against', abstention: 'Abstained' }[v.position] || ''
  return [esc(date(v.date)), esc(v.title || ''), esc(position), esc(v.outcome || '')]
}

function politicianJsonLd(p) {
  const org = (name) => (name ? { '@type': 'Organization', name } : null)
  return compact({
    '@context': SCHEMA,
    '@type': 'Person',
    name: p.name,
    url: CANONICAL + paths.politician(p.person_id),
    jobTitle: p.role || (p.in_office ? 'Member of the European Parliament' : ''),
    memberOf: [org(p.group_name), org(p.party_name)].filter(Boolean),
    sameAs: isHttp(p.source_url) ? [p.source_url] : null,
  })
}

/**
 * A politician's public record. `public_office` false is someone who is
 * none: the plenary hears guests too, a Holocaust survivor or a student, and
 * their page must not be what a search for their name finds.
 */
export function politicianPage(profile, { speeches, debates, votes } = {}, ctx = {}) {
  const p = profile?.politician
  if (!p?.person_id || !p.name) return notFoundPage('politician')
  const country = countryOf(ctx, p.country)
  const sentence = politicianSentence(p, country)
  const { said, voted } = politicianCounts(profile.counts || {})
  const earlier = [...(p.groups || []), ...(p.parties || [])].filter((m) => m.end_date)
    .sort((a, b) => b.end_date.localeCompare(a.end_date))
    .map((m) => esc(`${m.name || m.code}, ${date(m.start_date)} to ${date(m.end_date)}`))
  const body = el('h1', esc(p.name)) + lede(sentence)
    + facts([
      ['Role', esc(p.role || '')],
      ['Country', countryLink(ctx, p.country)],
      ['Political group', esc(p.group_name || p.group || '')],
      ['National party', esc(p.party_name || p.party || '')],
      ['In plenary', esc(said)],
      ['Votes on whole texts', esc(voted)],
      ['European Parliament', ext(p.source_url, 'Official page')],
    ])
    + section('Latest speeches', (speeches?.results || []).map(speechItem).join(''))
    + section('Latest debates', list((debates?.results || [])
      .map((d) => link(paths.debate(d.debate_id), d.title || d.debate_id) + esc(`, ${date(d.date)}`))))
    + section('Latest votes on whole texts',
      table(['Date', 'Text', 'Their vote', 'Outcome'], (votes?.results || []).map(voteRow)))
    + section('Earlier groups and parties', list(earlier))
    + el('p', esc('From the Parliament’s verbatim reports and roll calls. Votes by show of hands leave no names.'), ' class="sp-note"')
  return page({
    minWords: MIN_INDEXED_WORDS,
    title: `${p.name} — European Parliament — Dargle`,
    description: [sentence, said && `On Dargle: ${said}.`].filter(Boolean).join(' '),
    canonicalPath: paths.politician(p.person_id),
    robots: p.public_office ? undefined : 'noindex',
    jsonLd: p.public_office ? [politicianJsonLd(p)] : [],
    crumbs: [['Dargle', '/'], ['Debates', '/debates'], [p.name, paths.politician(p.person_id)]],
    body,
  })
}

// ── cohesion grant ───────────────────────────────────────────────────

function grantSentence(g, country, who) {
  const parts = [`EU cohesion project "${g.title}"`]
  if (country) parts.push(` in ${country}`)
  if (g.eu_contribution) parts.push(`, with ${eurShort(g.eu_contribution)} of EU funding`)
  if (g.total_budget) parts.push(` from a total budget of ${eurShort(g.total_budget)}`)
  parts.push('.')
  if (who.length) parts.push(` Beneficiary: ${who.slice(0, 3).join(', ')}.`)
  return parts.join('')
}

function grantJsonLd(g, who) {
  return compact({
    '@context': SCHEMA,
    '@type': 'MonetaryGrant',
    name: g.title,
    url: CANONICAL + paths.grant(g.disclosure_id),
    funder: { '@type': 'GovernmentOrganization', name: 'European Union' },
    amount: g.eu_contribution ? { '@type': 'MonetaryAmount', currency: 'EUR', value: g.eu_contribution } : null,
    fundedItem: who.map((name) => ({ '@type': 'Organization', name })),
    sameAs: isHttp(g.kohesio_url) ? [g.kohesio_url] : null,
  })
}

export function grantPage(g, ctx = {}) {
  if (!g?.disclosure_id || !g.title) return notFoundPage('grant')
  const id = g.disclosure_id
  const country = countryOf(ctx, g.country)
  const who = (g.beneficiaries || []).map((b) => b.name).filter(Boolean)
  const sentence = grantSentence(g, country, who)
  const original = g.title_original === g.title ? '' : g.title_original
  const beneficiaries = (g.beneficiaries || []).map((b) => partyCell({ id: b.gmr_id, name: b.name }, paths.company))
  const body = el('h1', esc(g.title)) + sub(original) + lede(sentence)
    + facts([
      ['Beneficiaries', beneficiaries.join(', ')],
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
    + (g.description ? section('Description', paragraph(g.description, 3000)) : '')
  return page({
    minWords: MIN_INDEXED_WORDS,
    title: `${g.title} — EU funding — Dargle`,
    description: sentence,
    canonicalPath: paths.grant(id),
    jsonLd: [grantJsonLd(g, who)],
    crumbs: [['Dargle', '/'], ...countryCrumb(ctx, g.country), [g.title, paths.grant(id)]],
    body,
  })
}

// ── countries ────────────────────────────────────────────────────────

const countryItem = (c) => link(paths.country(c.code), cleanCountry(c.label))

// ── investment fund ──────────────────────────────────────────────────

function fundSentence(f, country, market) {
  const where = country ? ` registered in ${country}` : ''
  const parts = [`${f.name} is an investment fund${where}.`]
  const listed = Number(market?.listings?.total || f.counts?.listings || 0)
  if (listed) parts.push(`Its units trade in ${int(listed)} ${plural(listed, 'listing')}.`)
  if (f.counts?.sub_funds) parts.push(`It has ${int(f.counts.sub_funds)} ${plural(f.counts.sub_funds, 'sub-fund')}.`)
  return parts.join(' ')
}

export function fundPage(f, market, ctx = {}, extras = {}) {
  if (!f?.name) return notFoundPage('fund')
  const country = countryOf(ctx, f.country)
  const sentence = fundSentence(f, country, market)
  return page({
    minWords: MIN_INDEXED_WORDS,
    title: `${f.name} — investment fund — Dargle`,
    description: sentence,
    canonicalPath: paths.fund(f.gmr_id),
    jsonLd: [compact({
      '@context': SCHEMA, '@type': 'Organization', additionalType: 'InvestmentFund', name: f.name,
      url: CANONICAL + paths.fund(f.gmr_id), leiCode: f.lei, address: address(f.country, f.city),
      alternateName: (f.aliases || []).slice(0, 5),
      description: extras.wikidata?.description ? capitalise(extras.wikidata.description) : null,
      sameAs: sameAsOf(f.wikidata_qid, extras.wikidata),
    })],
    crumbs: [['Dargle', '/'], ...countryCrumb(ctx, f.country), [f.name, paths.fund(f.gmr_id)]],
    body: el('h1', esc(f.name)) + lede(sentence) + facts([
      ['Country', countryLink(ctx, f.country)],
      ['LEI', esc(f.lei || '')],
      ['Fund type', esc(f.fund_type || '')],
      ['Legal form', esc(f.legal_form || '')],
      ['Status', esc(f.registration_status || '')],
      ['Created', esc(date(f.entity_creation_date))],
      ['Address', esc([f.address, f.postal_code, f.city].filter(Boolean).join(', '))],
      ['Wikidata', ext(wikidataUrl(f.wikidata_qid), f.wikidata_qid || '')],
    ]) + wikidataSection(extras.wikidata) + marketSections(market) + ownershipSections(extras.ownership),
  })
}

// ── trading venue ────────────────────────────────────────────────────

const VENUE_KINDS = {
  RMKT: 'regulated market', MLTF: 'multilateral trading facility', OTFS: 'organised trading facility',
  SINT: 'systematic internaliser', ATSS: 'alternative trading system', APPA: 'approved publication arrangement',
  CASP: 'crypto-asset service provider', DCMS: 'designated contract market', IDQS: 'inter-dealer quotation system',
  RMOS: 'recognised market operator', SEFS: 'swap execution facility', TRFS: 'trade reporting facility',
}

/** A company's or a fund's page, by the party's kind. */
const holderPath = (party) => (party.kind === 'fund' ? paths.fund(party.id) : paths.company(party.id))

export function venuePage(v, issuers, ctx = {}) {
  if (!v?.mic) return notFoundPage('venue')
  const country = countryOf(ctx, v.country)
  const kind = VENUE_KINDS[v.market_category] || 'trading venue'
  const where = country ? ` in ${country}` : ''
  const parts = [`${v.name} (MIC ${v.mic}) is a ${kind}${where}.`]
  if (v.operator?.name || v.operator_name) parts.push(`It is operated by ${v.operator?.name || v.operator_name}.`)
  if (v.listings) parts.push(`${int(v.listings)} ${plural(v.listings, 'listing')} trade on it.`)
  const sentence = parts.join(' ')
  const operator = v.operator?.id ? link(holderPath(v.operator), v.operator.name) : esc(v.operator_name || '')
  const who = (issuers?.rows || []).map((r) => link(holderPath(r.party), r.party.name)
    + esc(` — ${int(r.listings)} ${plural(r.listings, 'listing')}`))
  return page({
    minWords: MIN_INDEXED_WORDS,
    title: `${v.name} (${v.mic}) — Dargle`,
    description: sentence,
    canonicalPath: paths.venue(v.mic),
    jsonLd: [compact({
      '@context': SCHEMA, '@type': 'Organization', additionalType: 'https://www.iso20022.org/market-identifier-codes',
      name: v.name, identifier: v.mic, url: CANONICAL + paths.venue(v.mic),
      address: address(v.country, v.city),
      parentOrganization: v.operator?.id ? { '@type': 'Organization', name: v.operator.name, url: CANONICAL + paths.company(v.operator.id) } : null,
    })],
    crumbs: [['Dargle', '/'], ...countryCrumb(ctx, v.country), [v.name, paths.venue(v.mic)]],
    body: el('h1', esc(v.name)) + lede(sentence) + facts([
      ['MIC', esc(v.mic)],
      ['Kind of market', esc(kind)],
      ['Operator', operator],
      ['Part of', v.operating_venue ? link(paths.venue(v.operating_venue.mic), v.operating_venue.name) : ''],
      ['Country', countryLink(ctx, v.country)],
      ['City', esc(v.city || '')],
      ['Status', esc(v.status || '')],
      ['Website', v.website ? ext(`https://${String(v.website).toLowerCase().replace(/^https?:\/\//, '')}`, String(v.website).toLowerCase()) : ''],
    ])
      + section('Segments', list((v.segments || []).map((x) => link(paths.venue(x.mic), `${x.name} (${x.mic})`))))
      + section('Who trades here', list(who)),
  })
}

// ── legal act ────────────────────────────────────────────────────────

const RELATION_TITLES = [
  ['amends', 'Amends'], ['amended_by', 'Amended by'], ['based_on', 'Based on'], ['basis_for', 'Basis for'],
  ['corrects', 'Corrects'], ['corrected_by', 'Corrected by'],
  ['extends_validity_of', 'Extends the validity of'], ['validity_extended_by', 'Validity extended by'],
  ['extends_application_of', 'Extends the application of'], ['application_extended_by', 'Application extended by'],
]

/** EUR-Lex's in_force flag: schema.org's legal force, and the word for it. */
const IN_FORCE = { true: ['InForce', 'Yes'], false: ['NotInForce', 'No'] }

function actSentence(a) {
  const kind = String(a.doc_type || 'legal act').toLowerCase()
  const when = a.date_document ? ` of ${a.date_document}` : ''
  const parts = [`${a.title || a.celex} (CELEX ${a.celex}) is an EU ${kind}${when}.`]
  if (a.lobbyists?.total) parts.push(`${int(a.lobbyists.total)} ${plural(a.lobbyists.total, 'lobbyist')} on the EU Transparency Register say they follow it.`)
  const n = Number(a.sanctions?.total || 0)
  if (n) parts.push(`${int(n)} sanctions list ${n === 1 ? 'entry was' : 'entries were'} designated under it.`)
  if (a.procedures?.length) parts.push('The European Parliament voted on the procedure that produced it.')
  return parts.join(' ')
}

export function actPage(a) {
  if (!a?.celex) return notFoundPage('act')
  const sentence = actSentence(a)
  const votes = (a.procedures || []).flatMap((p) => (p.votes || []).slice(0, 10).map((v) => esc(
    `${date(v.date)} — ${v.title || p.title || p.label}: ${int(v.votes_for)} for, ${int(v.votes_against)} against, ${int(v.votes_abstention)} abstentions`)))
  const related = RELATION_TITLES.map(([key, title]) => section(title, list(
    (a.related?.[key]?.rows || []).slice(0, 25).map((o) => link(paths.act(o.celex), o.title || o.celex)))))
  return page({
    minWords: MIN_INDEXED_WORDS,
    title: `${a.title || a.celex} — Dargle`,
    description: sentence,
    canonicalPath: paths.act(a.celex),
    jsonLd: [compact({
      '@context': SCHEMA, '@type': 'Legislation', name: a.title, legislationIdentifier: a.celex,
      legislationDate: a.date_document, legislationType: a.doc_type, legislationJurisdiction: 'EU',
      legislationLegalForce: IN_FORCE[a.in_force]?.[0] ?? null,
      url: CANONICAL + paths.act(a.celex), sameAs: [a.eurlex_url, a.eli].filter(isHttp),
    })],
    crumbs: [['Dargle', '/'], [a.celex, paths.act(a.celex)]],
    body: el('h1', esc(a.title || a.celex)) + lede(sentence) + facts([
      ['CELEX', esc(a.celex)],
      ['Type', esc(a.doc_type || '')],
      ['Date', esc(a.date_document || '')],
      ['In force', esc(IN_FORCE[a.in_force]?.[1] ?? '')],
      ['Text', ext(a.eurlex_url, 'EUR-Lex')],
    ])
      + section('How the European Parliament voted', list(votes))
      + section('Lobbyists who follow it', list((a.lobbyists?.rows || []).slice(0, 50).map((l) => link(paths.lobbyist(l.id), l.name))))
      + section('Sanctions designated under it', list((a.sanctions?.rows || []).filter((x) => x.subject_type !== 'person').slice(0, 50).map((x) => link(paths.sanction(x.entity_id), x.name))))
      + section("Citizens' initiatives", list((a.petitions || []).map((x) => link(paths.petition(x.petition_id), x.title || x.petition_id))))
      + related.join(''),
  })
}

// ── sanctions list entry ─────────────────────────────────────────────

export function sanctionPage(e, ctx = {}) {
  if (!e?.entity_id) return notFoundPage('sanction')
  const person = e.subject_type === 'person'
  const where = e.nationality ? countryOf(ctx, e.nationality) : ''
  const regime = e.sanction_regime ? ` (regime ${e.sanction_regime})` : ''
  const designated = e.designation_date ? `, designated on ${e.designation_date}` : ''
  const sentence = `${e.name} is on the EU sanctions list${regime}${designated}.`
  return page({
    minWords: MIN_INDEXED_WORDS,
    title: `${e.name} — EU sanctions list — Dargle`,
    description: sentence,
    canonicalPath: paths.sanction(e.entity_id),
    // A person's page stays out of search engines, as every person's does.
    robots: person ? 'noindex' : undefined,
    jsonLd: person ? [] : [compact({
      '@context': SCHEMA, '@type': 'Organization', name: e.name, url: CANONICAL + paths.sanction(e.entity_id),
      alternateName: (e.aliases || []).filter((x) => x !== e.name).slice(0, 10),
    })],
    crumbs: [['Dargle', '/'], [e.name, paths.sanction(e.entity_id)]],
    body: el('h1', esc(e.name)) + lede(sentence) + facts([
      ['Regime', esc(e.sanction_regime || '')],
      ['Designated', esc(e.designation_date || '')],
      ['EU reference', esc(e.eu_reference || '')],
      ['Legal basis', esc(e.legal_basis || '')],
      [person ? 'Nationality' : 'Country', esc(where)],
      ['Reason', esc(e.listing_reason || '')],
    ])
      + section('Also known as', list((e.aliases || []).filter((x) => x !== e.name).slice(0, 30).map(esc)))
      + section('Companies matched to it', list((e.matched || []).map((m) => link(m.kind === 'fund' ? paths.fund(m.id) : paths.company(m.id), m.name))))
      + section('Legal acts', list((e.acts || []).map((x) => link(paths.act(x.celex), x.title || x.celex))))
      + section('Countries concerned', list((e.countries || []).map((x) => countryLink(ctx, x.code)))),
  })
}

export function countriesPage(countries) {
  const reporters = (countries || []).filter((c) => c.reporter)
  const body = el('h1', 'Countries')
    + lede('Each country page shows its trade in goods with the rest of the world, '
      + 'year by year: partners, products and the balance, from Eurostat.')
    + section('European countries', list(reporters.map(countryItem)))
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
  const label = cleanCountry(raw.label)
  const code = raw.code
  const years = (raw.years || []).filter((y) => y.months === 12)
  const last = years.at(-1)
  const kind = raw.description ? ` (${raw.description})` : ''
  const trade = last
    ? ` In ${last.year} it exported ${eurShort(last.exports_eur)} and imported ${eurShort(last.imports_eur)} of goods (Eurostat).`
    : ''
  const sentence = `${label}${kind} on Dargle.${trade}`
  const rows = years.slice(-10).reverse().map((y) => [esc(String(y.year)), esc(eur(y.exports_eur)), esc(eur(y.imports_eur))])
  const iso = raw.iso2 ? `${code} / ${raw.iso2}` : code
  const body = el('h1', esc(label)) + lede(sentence)
    + facts([['ISO code', esc(iso)], ['Latest trade data', esc(raw.latest_period || '')]])
    + section('Trade in goods by year', table(['Year', 'Exports', 'Imports'], rows))
    + el('p', link(`/search?q=${encodeURIComponent(label)}`, `Search Dargle for ${label}`))
  return page({
    title: `${label} — trade in goods — Dargle`,
    description: sentence,
    canonicalPath: paths.country(code),
    jsonLd: [{ '@context': SCHEMA, '@type': 'Country', name: label, url: CANONICAL + paths.country(code) }],
    crumbs: [['Dargle', '/'], ['Countries', '/countries'], [label, paths.country(code)]],
    body,
  })
}

// ── search ───────────────────────────────────────────────────────────

const TYPE_LABEL = {
  company: 'Company', authority: 'Public body', contract: 'Contract', eu_lobbying: 'Lobbyist',
  lobbyist: 'Lobbyist', eu_cohesion: 'EU grant', cohesion: 'EU grant', petition: 'Petition',
  story: 'Data story', person: 'Person', politician: 'Politician', sanction: 'Sanctioned entity', fund: 'Fund', legislation: 'EU law',
  dataset: 'Data set', debate: 'European Parliament debate', procedure: 'Legislative procedure',
}

const RESULT_PATH = {
  company: paths.company,
  authority: paths.authority,
  contract: paths.contract,
  eu_lobbying: paths.lobbyist,
  lobbyist: paths.lobbyist,
  eu_cohesion: paths.grant,
  cohesion: paths.grant,
  petition: paths.petition,
  dataset: (code) => `/map?dataset=${encodeURIComponent(code)}`,
  politician: paths.politician,
  debate: paths.debate,
}

function resultLink(r, name) {
  if (r.type === 'legislation') return ext(r.meta?.eurlex_url, name) || esc(name)
  if (r.type === 'procedure') return ext(r.meta?.url, name) || esc(name)
  const href = RESULT_PATH[r.type]?.(r.id)
  return href ? link(href, name) : esc(name)
}

function resultItem(r, ctx) {
  const name = r.name || r.title || r.label || r.id
  const bits = [TYPE_LABEL[r.type] || r.type, countryOf(ctx, r.country), r.meta?.date || r.date || '']
    .filter(Boolean).join(' · ')
  return resultLink(r, name) + ' ' + el('span', esc(bits), ' class="sp-meta"')
}

function searchForm(query) {
  return '<form class="sp-search-big" action="/search" method="get">'
    + '<label for="sp-q2">Search companies, public bodies, contracts, lobbyists, EU grants and data stories</label>'
    + '<input id="sp-q2" name="q" type="search"' + attr('value', query) + '/>'
    + '<button type="submit">Search</button></form>'
}

function emptySearchPage() {
  return page({
    title: 'Search — Dargle',
    description: 'Search EU companies, public bodies, public contracts, lobbyists, EU grants and data stories on Dargle.',
    canonicalPath: '/search',
    crumbs: [['Dargle', '/'], ['Search', '/search']],
    body: el('h1', 'Search') + searchForm('')
      + el('p', 'Every result links to a page with the facts and the primary sources behind them.'),
  })
}

/**
 * `graph` is null when the search did not answer (a timeout, a 504): the
 * page says so rather than "Nothing matched", and is `transient`, which the
 * server does not cache. A cold search runs out of its 5 s budget once, then
 * answers in milliseconds; cached, the empty page stood for ten minutes for
 * everyone who searched the same words (smoke "search works without
 * JavaScript", 2026-12-05).
 */
export function searchPage(q, graph, stories, ctx = {}) {
  const query = String(q || '').trim()
  if (!query) return emptySearchPage()
  const unanswered = graph == null
  const results = (graph?.results || []).map((r) => resultItem(r, ctx))
  const storyItems = (stories || []).map((s) => link(paths.story(s.id), s.title) + ' ' + el('span', 'Data story', ' class="sp-meta"'))
  const total = results.length + storyItems.length
  let summary = 'Nothing matched. Try fewer or different words.'
  if (total) summary = `${int(total)} ${plural(total, 'result')} shown.`
  if (unanswered) summary = (total ? summary + ' ' : '') + 'The search did not answer in time; try again in a moment.'
  const body = el('h1', esc(`Search results for “${query}”`)) + searchForm(query) + lede(summary)
    + section('Data stories', list(storyItems))
    + section('Entities', list(results))
  const built = page({
    title: `${query} — search — Dargle`,
    description: `Dargle search results for "${query}": companies, public bodies, contracts, lobbyists and EU grants.`,
    canonicalPath: `/search?q=${encodeURIComponent(query)}`,
    // Readable by anyone who asks for it (an assistant fetching a search
    // for a person); kept out of indexes, as search engines ask of sites.
    robots: 'noindex, follow',
    crumbs: [['Dargle', '/'], ['Search', '/search']],
    body,
  })
  return unanswered ? { ...built, transient: true } : built
}

// ── home ─────────────────────────────────────────────────────────────

const INTRO = 'Dargle is a public platform for checking claims about Europe '
  + 'against the numbers. It links public procurement, companies and their owners, lobbying, '
  + 'EU cohesion funding, sanctions, trade and official statistics, and every figure points '
  + 'back to its primary source. It is a citizen initiative, funded by the individuals who '
  + 'develop it, and not affiliated with the European Union.'

const LOOK_UP = [
  link('/search', 'Search') + ' millions of companies and public contracts, hundreds of thousands of public bodies '
    + 'and EU-funded projects, and every lobbyist on the EU Transparency Register',
  link('/countries', 'Countries') + ': trade in goods per country, partners and products',
  link('/map', 'The map') + ': Eurostat statistics by region',
  link('/spending', 'Public spending') + ': who buys what, from whom',
  link('/data-quality', 'Data quality') + ': coverage and freshness of every source',
]

function storyItem(s) {
  const when = s.created_at ? ' ' + el('span', esc(date(s.created_at)), ' class="sp-meta"') : ''
  const summary = s.abstract || s.summary || ''
  return link(paths.story(s.id), s.title) + when + (summary ? el('p', esc(clamp(summary, 240))) : '')
}

export function homePage(stories, countries) {
  const reporters = (countries || []).filter((c) => c.reporter)
  const body = el('h1', 'Dargle — Europe, on the record.')
    + lede(INTRO)
    + section('What you can look up', list(LOOK_UP))
    + section('Latest data stories', list((stories || []).slice(0, 20).map(storyItem)))
    + section('Countries', list(reporters.map(countryItem)))
  return page({
    title: 'Dargle — Europe, on the record.',
    description: 'Check claims about Europe against the numbers: public contracts, companies, lobbying, EU funding and statistics, linked to their primary sources.',
    canonicalPath: '/',
    body,
  })
}


// ── structured answer ────────────────────────────────────────────────

const CHART_LINE = '[[chart:'

/** Markdown links `[text](url)` as their text, by scanning forward: no
 *  pattern to backtrack over a long run of brackets. */
function linkTexts(text) {
  let out = ''
  let rest = String(text)
  for (;;) {
    const mid = rest.indexOf('](')
    const open = mid < 0 ? -1 : rest.lastIndexOf('[', mid)
    const end = mid < 0 ? -1 : rest.indexOf(')', mid + 2)
    if (open < 0 || end < 0) return out + rest
    out += rest.slice(0, open) + rest.slice(open + 1, mid)
    rest = rest.slice(end + 1)
  }
}

/** One line of answer markdown as escaped HTML: **bold** kept, links as
 *  their text. Escaped first, so nothing from the answer reaches the page
 *  as markup. */
function inline(text) {
  const parts = esc(linkTexts(text)).split('**')
  return parts.map((p, i) => (i % 2 ? el('strong', p) : p)).join('')
}

const BULLETS = ['- ', '* ', '+ ']
const ORDERED = /^\d{1,3}[.)] /

/** A list item's text, or null when the line is not one. */
function itemText(line) {
  const text = line.trim()
  const bullet = BULLETS.find((b) => text.startsWith(b))
  if (bullet) return text.slice(bullet.length)
  const ordered = ORDERED.exec(text)
  return ordered ? text.slice(ordered[0].length) : null
}

const isTableRule = (line) => line.includes('-') && [...line.trim()].every((c) => '|:- '.includes(c))

function cells(line) {
  let text = line.trim()
  if (text.startsWith('|')) text = text.slice(1)
  if (text.endsWith('|')) text = text.slice(0, -1)
  return text.split('|').map((c) => inline(c.trim()))
}

function headingLevel(line) {
  let n = 0
  while (line[n] === '#') n += 1
  return n
}

function answerBlock(lines) {
  if (!lines.length) return ''
  const first = lines[0].trim()
  if (first.startsWith('#')) {
    const level = headingLevel(first)
    const head = el(level <= 2 ? 'h2' : 'h3', inline(first.slice(level).trim()))
    return head + answerBlock(lines.slice(1))
  }
  if (first.startsWith(CHART_LINE) && first.endsWith(']]')) {
    return el('p', esc(`Chart: ${first.slice(CHART_LINE.length, -2).trim()}`), ' class="sp-sub"')
  }
  const items = lines.map(itemText)
  if (items.every((i) => i !== null)) {
    const tag = ORDERED.test(first) ? 'ol' : 'ul'
    return el(tag, items.map((i) => el('li', inline(i))).join(''))
  }
  if (first.startsWith('|')) {
    const rows = lines.filter((l) => !isTableRule(l)).map(cells)
    return el('table', el('tbody', rows.map((r) => el('tr', r.map((c) => el('td', c)).join(''))).join('')))
  }
  if (first.startsWith('>')) {
    return el('blockquote', inline(lines.map((l) => l.trim().slice(1).trim()).join(' ')))
  }
  return el('p', inline(lines.join(' ')))
}

/** An answer's markdown as plain, escaped HTML for readers without
 *  JavaScript: headings, lists, tables, paragraphs, and a line naming each
 *  chart (the charts themselves need the app). Blocks are runs of non-blank
 *  lines. */
export function answerHtml(md) {
  const blocks = [[]]
  for (const line of String(md || '').split('\n')) {
    if (line.trim()) blocks.at(-1).push(line)
    else if (blocks.at(-1).length) blocks.push([])
  }
  return blocks.map(answerBlock).join('')
}

function answerJsonLd(a, rev, url) {
  return compact({
    '@context': SCHEMA,
    '@type': 'QAPage',
    mainEntity: compact({
      '@type': 'Question',
      name: a.question,
      text: a.quote ? `${a.question}\n\n${a.quote}` : a.question,
      answerCount: 1,
      dateCreated: a.created_at,
      acceptedAnswer: compact({
        '@type': 'Answer',
        text: clamp(rev.body_md || a.summary || '', 5000),
        dateCreated: rev.created_at,
        url,
        author: { '@type': 'Organization', name: 'Dargle', url: CANONICAL },
      }),
    }),
  })
}

/**
 * /answers/:id — a structured answer, written by the Dargle assistant
 * (community-api src/ask/answers.py). The API answers 404 for one this
 * server may not show (private, removed): that is a 404 here too, and the
 * app, which has the reader's session, takes it from there. Held answers
 * render but are kept out of indexes; only listed ones carry the QAPage.
 */
/** The fact check's verdicts as a page without JavaScript says them. */
const VERDICT_LABEL = {
  supported: 'Supported', partly_supported: 'Partly supported', missing_context: 'Missing context',
  not_supported: 'Not supported', cant_check: "Can't check yet", not_a_claim: 'Not a factual claim',
}

export function answerPage(a) {
  if (!a?.id || !a.question) return notFoundPage('answer')
  const rev = a.current || {}
  const path = paths.answer(a.id)
  // Each quoted claim, the fact check's verdict on it and what the data shows.
  const claims = (rev.verdicts || []).map((c) => (VERDICT_LABEL[c.verdict] ? esc(`${VERDICT_LABEL[c.verdict]}: `) : '')
    + el('strong', esc(c.claim)) + (c.summary ? ` — ${esc(c.summary)}` : ''))
  const gaps = (rev.gaps || []).map((g) => esc(g.missing) + (g.dataset ? ` (${esc(g.dataset)})` : ''))
  const by = a.anonymous
    ? 'Asked without an account, and published by the person who asked.'
    : 'Published by the person who asked.'
  return page({
    title: `${a.question} — Dargle`,
    description: a.summary || `What Dargle's data says: ${a.question}`,
    canonicalPath: path,
    robots: a.listed ? undefined : 'noindex',
    jsonLd: a.listed ? [answerJsonLd(a, rev, CANONICAL + path)] : [],
    crumbs: [['Dargle', '/'], ['Answers', '/answers'], [clamp(a.question, 60), path]],
    body: el('h1', esc(a.question))
      + (a.quote ? el('blockquote', esc(a.quote)) : '')
      + sub(`Written by the Dargle assistant from Dargle's data. Version ${int(a.revision)}. ${by}`)
      + section('What the data shows', list(claims))
      + el('div', answerHtml(rev.body_md), ' class="sp-answer"')
      + section("Data Dargle doesn't hold yet", list(gaps)),
  })
}

// ── films ────────────────────────────────────────────────────────────

/**
 * One film in one language: what a shared link opens. The card carries the
 * film's title, description and poster in that language, and the video for
 * the fetchers that play one inline. The app then shows the same page with
 * that language picked.
 */
export function filmPage(film, lang) {
  if (!isFilm(film, lang)) return notFoundPage('film')
  const f = FILMS[film]
  const { title, description } = f.text[lang]
  const { video, poster } = filmMedia(film, lang)
  const path = filmPath(film, lang)
  return page({
    title: `${title} — Dargle`,
    description,
    canonicalPath: path,
    ogImage: { url: CANONICAL + poster, width: f.posterWidth, height: f.posterHeight },
    ogVideo: { url: CANONICAL + video, type: 'video/mp4', width: f.width, height: f.height },
    crumbs: [['Dargle', '/'], ['Communications', '/communications'], [title, path]],
    body: el('h1', esc(title))
      + el('p', esc(description))
      + el('video', '', attr('src', video) + attr('poster', poster) + ' controls preload="none" playsinline'
        + attr('lang', lang) + ' width="100%"')
      + el('p', link('/communications', 'All of Dargle\'s films')),
  })
}

