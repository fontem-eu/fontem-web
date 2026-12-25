/**
 * Runtime SSR for the content routes.
 *
 * The rest of the site is baked at build time (scripts/prerender.js) and
 * served by nginx as static files — that stays true and is still the
 * right call for pages whose content only changes on deploy.
 *
 * These routes cannot work that way. A story is published by a user
 * minutes after a deploy, and there are millions of companies and
 * contracts; neither can be enumerated into static files. So they render
 * per request, here.
 *
 * Why it has to render at all, rather than just serving meta: GPTBot,
 * ClaudeBot, PerplexityBot and CCBot execute no JavaScript. Our
 * robots.txt invites all four explicitly. Without server rendering they
 * arrive at an empty shell — the welcome mat is out for a room with
 * nothing in it.
 *
 * Besides stories it now renders the entity pages, search, countries
 * and the home page (src/ssr/pages.js), answers a real 404 for unknown
 * URLs and missing entities, 301s the SPA's redirect-only routes, and
 * marks private pages noindex. Everything the SPA owns otherwise still
 * gets the shell, unchanged.
 *
 * Failure is never fatal to the response. Every error path falls back to
 * the SPA shell, which is exactly what the site served before this
 * existed: a browser hydrates it and the reader sees the page. A crawler
 * gets less, which is worth strictly more than a 502.
 */
import fs from 'node:fs/promises'
import http from 'node:http'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

import { renderHead } from '../src/ssr/head.js'
import { buildJsonLd } from '../src/ssr/jsonLd.js'
import {
  actPage, answerPage, authorityPage, companyPage, contractPage, countriesPage, countryPage, filmPage,
  fundPage, sanctionPage, venuePage,
  grantPage, homePage, lobbyistPage, notFoundPage, politicianPage, searchPage,
} from '../src/ssr/pages.js'
import { classify, looksAutomated } from '../src/ssr/routes.js'
import { DEFAULT_DRAIN_MS, DEFAULT_GRACE_MS, installShutdown } from './shutdown.js'
import { previewCard } from './previewCard.js'
import { crawlerPage, isIndexingCrawler } from './crawlerPage.js'
import { shellFor } from './shellHead.js'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const ROOT = path.resolve(__dirname, '..')
const DIST = process.env.SSR_DIST || path.join(ROOT, 'dist')
const PORT = Number(process.env.SSR_PORT || 8081)
const CANONICAL = (process.env.CANONICAL_URL || 'https://dargle.eu').replace(/\/$/, '')
const CAPI = (process.env.SSR_API_ORIGIN || '').replace(/\/$/, '')
// fontem-api, in-cluster: the graph behind every entity page.
const GRAPH = (process.env.SSR_GRAPH_API_ORIGIN || '').replace(/\/$/, '')

// A render costs a Vue mount plus an upstream fetch. Crawlers arrive in
// bursts on the same URLs, so a short TTL absorbs the burst without
// holding anything long enough to serve visibly stale prose.
const CACHE_TTL_MS = Number(process.env.SSR_CACHE_TTL_MS || 60_000)
// Entity pages change on ETL cadence, and a crawler walking a sitemap
// asks for each once; the longer TTL is for the bursts around them.
const ENTITY_CACHE_TTL_MS = Number(process.env.SSR_ENTITY_CACHE_TTL_MS || 600_000)
const CACHE_MAX = Number(process.env.SSR_CACHE_MAX || 2000)
// Renders in flight per pod. Past it a person still gets the shell at
// once; a crawler gets 503 + Retry-After, which every engine reads as
// "come back later" — not as a page to index.
const MAX_INFLIGHT = Number(process.env.SSR_MAX_INFLIGHT || 24)
// Upstream is in-cluster; if it cannot answer quickly the shell is the
// better answer. This bound is what stops a slow API becoming a slow site.
const FETCH_TIMEOUT_MS = Number(process.env.SSR_FETCH_TIMEOUT_MS || 3000)
// The graph's slowest page read is a country profile (4.8 s on prod,
// 2026-10-29). Inside nginx's read timeout for this upstream, and paid
// once per cache period, not per visitor.
const GRAPH_FETCH_TIMEOUT_MS = Number(process.env.SSR_GRAPH_FETCH_TIMEOUT_MS || 10_000)
const RENDER_TIMEOUT_MS = Number(process.env.SSR_RENDER_TIMEOUT_MS || 5000)
// A page's extras (accounts, ownership, Wikidata, regions…) each get this
// long, less than a required read: a slow one costs its section, not the
// page. Wikidata is asked after the profile names the item, so the two
// waits add up, and both have to fit inside nginx's 15 s for this upstream.
const EXTRA_FETCH_TIMEOUT_MS = Number(process.env.SSR_EXTRA_FETCH_TIMEOUT_MS || 4000)
// Wikidata is read from the mirror in prod Virtuoso, which stalls now and
// then (its readiness probe failed 427 times in 39 h, 2026-12-20). With the
// extras' 4 s, every page naming an item waited the whole 4 s while it did:
// 246 timeouts in 40 minutes, each page 4.3 s to a crawler. A read that runs
// over still completes in fontem-api and lands in its hour-long cache, so
// the next render has the section; this one goes without it.
const WIKIDATA_FETCH_TIMEOUT_MS = Number(process.env.SSR_WIKIDATA_FETCH_TIMEOUT_MS || 2000)
// Shutdown pacing. Kept as env knobs like the rest: the drain only has
// to outlast endpoint propagation, and the deadline only has to outlast
// the slowest render. Both must fit inside terminationGracePeriodSeconds.
const SHUTDOWN_DRAIN_MS = Number(process.env.SSR_SHUTDOWN_DRAIN_MS || DEFAULT_DRAIN_MS)
const SHUTDOWN_GRACE_MS = Number(process.env.SSR_SHUTDOWN_GRACE_MS || DEFAULT_GRACE_MS)

const cache = new Map()

/** A cached answer: { html, status, robots }. */
function cacheGet(key) {
  const hit = cache.get(key)
  if (!hit) return null
  if (Date.now() > hit.expires) { cache.delete(key); return null }
  return hit.value
}

function cacheSet(key, value, ttl = CACHE_TTL_MS) {
  // Oldest-first eviction; insertion order is Map's iteration order.
  if (cache.size >= CACHE_MAX) cache.delete(cache.keys().next().value)
  cache.set(key, { value, expires: Date.now() + ttl })
}

async function withTimeout(promise, ms, label) {
  let timer
  try {
    return await Promise.race([
      promise,
      new Promise((_, reject) => {
        timer = setTimeout(() => reject(new Error(`${label} timed out`)), ms)
      }),
    ])
  } finally {
    clearTimeout(timer)
  }
}

/** The published story, or null. Never throws. */
async function fetchStory(id) {
  if (!CAPI) return null
  try {
    // No `/capi` here: that prefix is nginx's, and nginx strips it
    // before proxying. We talk to the service directly, which serves
    // /data-stories/... — with the prefix every call 404s and the page
    // silently falls back to the shell.
    const url = `${CAPI}/data-stories/${encodeURIComponent(id)}`
    const res = await withTimeout(fetch(url), FETCH_TIMEOUT_MS, 'story fetch')
    if (!res.ok) {
      // Logged, not swallowed. A 404 here is indistinguishable from a
      // draft or a bad id in the response — the page renders the shell
      // either way — so the log is the only place the difference shows.
      console.warn(`ssr: story ${id}: upstream ${res.status}`)
      return null
    }
    return await res.json()
  } catch (err) {
    console.warn(`ssr: story ${id}: ${err?.message || err}`)
    return null
  }
}

/**
 * GET JSON from an in-cluster API. `null` for a 404 (the entity does not
 * exist), throws for anything else — the caller serves the shell, which
 * must not be confused with "not found" and turned into a 404.
 */
async function getJson(origin, pathAndQuery, timeoutMs) {
  if (!origin) throw new Error('upstream not configured')
  const ms = timeoutMs || (origin === GRAPH ? GRAPH_FETCH_TIMEOUT_MS : FETCH_TIMEOUT_MS)
  const res = await withTimeout(fetch(`${origin}${pathAndQuery}`), ms, pathAndQuery)
  if (res.status === 404) return null
  if (!res.ok) throw new Error(`${pathAndQuery}: upstream ${res.status}`)
  return res.json()
}

/** Like getJson, for the optional extras on a page: absent rather than fatal. */
async function optionalJson(origin, pathAndQuery, timeoutMs) {
  try {
    return await getJson(origin, pathAndQuery, timeoutMs)
  } catch (err) {
    console.warn(`ssr: ${pathAndQuery}: ${err?.message || err}`)
    return null
  }
}

// Country names for alpha-3 codes, from the same list the SPA reads.
let countries = { at: 0, list: [], names: new Map() }
async function countryList() {
  if (Date.now() - countries.at < 6 * 3600_000 && countries.list.length) return countries
  const body = await optionalJson(GRAPH, '/countries')
  const list = body?.countries || []
  if (list.length) countries = { at: Date.now(), list, names: new Map(list.map((c) => [c.code, c.label])) }
  return countries
}

const enc = encodeURIComponent
const GRAPH_TYPES = 'Company,Authority,Lobbyist,CohesionProject,Listing,SanctionedEntity,Person,NUTSRegion,WikidataItem,Disclosure'

/** What Wikidata says about an item, or null: an extra, never fatal. */
function wikidataOf(qid) {
  return /^Q\d+$/.test(String(qid || ''))
    ? optionalJson(GRAPH, `/wikidata/${qid}?lang=en`, WIKIDATA_FETCH_TIMEOUT_MS)
    : Promise.resolve(null)
}

/** The item a company's HAS_WIKI edge names, when its profile carries none. */
function wikidataQidOf(graph, centreId) {
  const nodes = new Map((graph?.nodes || []).map((n) => [n.id, n]))
  for (const e of graph?.edges || []) {
    if (e.type !== 'HAS_WIKI') continue
    const other = nodes.get(e.source === centreId ? e.target : e.source)
    if (other?.properties?.qid) return other.properties.qid
  }
  return null
}

/** The public discussions about an entity, most voiced first, or null. */
function discussionsOf(kind, id) {
  return optionalJson(CAPI, `/discussions?entity_type=${kind}&entity_id=${enc(id)}&sort=voices&limit=10`,
    EXTRA_FETCH_TIMEOUT_MS)
}

/** A company's page: its profile and every section the app shows, read at once. */
async function buildCompany(id, ctx) {
  const extra = (path) => optionalJson(GRAPH, path, EXTRA_FETCH_TIMEOUT_MS)
  const profileP = getJson(GRAPH, `/companies/${enc(id)}?lang=en`)
  const graphP = optionalJson(GRAPH, `/graph/${enc(id)}?depth=1&types=${GRAPH_TYPES}&lang=en`)
  // Asked as soon as the profile names the item, beside the other reads;
  // only a company whose profile names none waits for the graph's edge.
  const wikidataP = profileP.then((p) => (p?.wikidata_qid
    ? wikidataOf(p.wikidata_qid)
    : graphP.then((g) => wikidataOf(wikidataQidOf(g, id))))).catch(() => null)
  const rest = Promise.all([
    graphP,
    extra(`/companies/${enc(id)}/filings?limit=15&lang=en`),
    extra(`/companies/${enc(id)}/market`),
    extra(`/companies/${enc(id)}/contracts?limit=100&sort=value_desc&lang=en`),
    extra(`/companies/${enc(id)}/ownership`),
    extra(`/${enc(id)}/fundamentals?years=10&lang=en`),
    extra(`/companies/${enc(id)}/cohesion-grants?limit=25&lang=en`),
    extra(`/geo/entity/${enc(id)}/aggregate?level=0&metric=contracts&lang=en`),
    discussionsOf('company', id),
    wikidataP,
  ])
  // An unknown id is a 404 at once, not after the extras (which are already
  // under way and never reject).
  const profile = await profileP
  if (!profile?.company_name) return companyPage(profile, null, ctx)
  const [graph, filings, market, largest, ownership, fundamentals, grants, regions, discussions, wikidata] = await rest
  return companyPage(profile, graph, ctx, {
    filings, market, largest, ownership, fundamentals, grants, regions, discussions, wikidata,
  })
}

/** A fund's page, with its listings, owners and Wikidata. */
async function buildFund(id, ctx) {
  const fundP = getJson(GRAPH, `/funds/${enc(id)}`)
  const wikidataP = fundP.then((f) => wikidataOf(f?.wikidata_qid)).catch(() => null)
  const rest = Promise.all([
    optionalJson(GRAPH, `/companies/${enc(id)}/market`),
    optionalJson(GRAPH, `/companies/${enc(id)}/ownership`, EXTRA_FETCH_TIMEOUT_MS),
    wikidataP,
  ])
  const fund = await fundP
  if (!fund?.name) return fundPage(fund, null, ctx)
  const [market, ownership, wikidata] = await rest
  return fundPage(fund, market, ctx, { ownership, wikidata })
}

/** A public body's page: what it bought, from whom, where, and what it won. */
async function buildAuthority(id, ctx) {
  const extra = (path) => optionalJson(GRAPH, path, EXTRA_FETCH_TIMEOUT_MS)
  const of = `/authorities/${enc(id)}`
  const profileP = getJson(GRAPH, `${of}?lang=en`)
  // Both follow from the profile, and are asked beside the other reads.
  const wikidataP = profileP.then((p) => wikidataOf(p?.wikidata_qid)).catch(() => null)
  const winsP = profileP.then((p) => (p?.as_company?.gmr_id
    ? extra(`/companies/${enc(p.as_company.gmr_id)}/contracts?limit=25&sort=value_desc&lang=en`)
    : null)).catch(() => null)
  const rest = Promise.all([
    optionalJson(GRAPH, `${of}/contracts?limit=100&sort=value_desc&lang=en`),
    extra(`${of}/contracts?limit=25&sort=recent&lang=en`),
    extra(`/geo/entity/${enc(id)}/aggregate?level=2&metric=contracts&lang=en`),
    extra(`/geo/entity/${enc(id)}/aggregate?level=0&metric=contracts&lang=en`),
    discussionsOf('authority', id),
    wikidataP,
    winsP,
  ])
  const profile = await profileP
  if (!profile?.authority_name) return authorityPage(profile, null, ctx)
  const [largest, recent, regions, countries, discussions, wikidata, wins] = await rest
  return authorityPage(profile, largest, ctx, { recent, regions, countries, discussions, wikidata, wins })
}

/** The page for one classified URL, or null when this server has none. */
async function buildPage(route, searchParams) {
  const { names, list } = await countryList()
  const ctx = { countryName: (code) => names.get(code) }
  const id = route.id
  switch (route.kind) {
    case 'home': {
      const stories = await optionalJson(CAPI, '/data-stories?scope=public&limit=20')
      const p = homePage(Array.isArray(stories) ? stories : [], list)
      return { ...p, jsonLd: buildJsonLd({ path: '/' }, { stories: Array.isArray(stories) ? stories : [] }) }
    }
    case 'venue': {
      const mic = id.toUpperCase()
      if (!/^[A-Z0-9]{4}$/.test(mic)) return notFoundPage('venue')
      const [venue, issuers] = await Promise.all([
        getJson(GRAPH, `/venues/${enc(mic)}`),
        optionalJson(GRAPH, `/venues/${enc(mic)}/issuers?limit=50`),
      ])
      return venuePage(venue, issuers, ctx)
    }
    case 'company':
      return buildCompany(id, ctx)
    case 'fund':
      return buildFund(id, ctx)
    case 'authority':
      return buildAuthority(id, ctx)
    case 'act':
      return actPage(await getJson(GRAPH, `/legal-acts/${enc(id.toUpperCase())}?lang=en`))
    case 'sanction':
      return sanctionPage(await getJson(GRAPH, `/sanctions/${enc(id)}?lang=en`), ctx)
    case 'answer':
      return answerPage(await getJson(CAPI, `/answers/${enc(id)}`))
    case 'contract': {
      // The notice, and what the record says around it (absent, not fatal).
      const [detail, context] = await Promise.all([
        getJson(GRAPH, `/contracts/${enc(id)}?lang=en`),
        optionalJson(GRAPH, `/contracts/${enc(id)}/context?lang=en`, EXTRA_FETCH_TIMEOUT_MS),
      ])
      const built = contractPage(detail, ctx, context)
      // Built without its context (the endpoint did not answer in time):
      // sent, not kept, so the next request asks again instead of serving
      // the thinner page for the cache's ten minutes.
      return detail && !context ? { ...built, transient: true } : built
    }
    case 'lobbyist':
      return lobbyistPage(await getJson(GRAPH, `/lobbyists/${enc(id)}?lang=en`), ctx)
    case 'grant':
      return grantPage(await getJson(GRAPH, `/cohesion-grants/${enc(id)}?lang=en`), ctx)
    case 'politician': {
      // The API answers 422 to anything else, which is no reason for a shell.
      if (!/^\d{1,10}$/.test(id)) return notFoundPage('politician')
      const of = `/politicians/${id}`
      const [profile, speeches, debates, votes] = await Promise.all([
        getJson(GRAPH, `${of}?lang=en`),
        optionalJson(GRAPH, `${of}/speeches?limit=5&lang=en`),
        optionalJson(GRAPH, `${of}/debates?limit=10&lang=en`),
        optionalJson(GRAPH, `${of}/votes?limit=15&lang=en`),
      ])
      return politicianPage(profile, { speeches, debates, votes }, ctx)
    }
    case 'countries':
      return countriesPage(list)
    case 'film':
      return filmPage(id, route.lang)
    case 'country': {
      const code = id.toUpperCase()
      if (list.length && !names.has(code)) return notFoundPage('country')
      return countryPage(await getJson(GRAPH, `/countries/${enc(code)}`))
    }
    case 'search': {
      const q = (searchParams.get('q') || '').trim().slice(0, 200)
      if (!q) return searchPage('', null, null, ctx)
      const [graph, stories] = await Promise.all([
        optionalJson(GRAPH, `/search/results?q=${enc(q)}&limit=30&lang=en`),
        optionalJson(CAPI, `/data-stories/search?q=${enc(q)}&limit=10`),
      ])
      return searchPage(q, graph, Array.isArray(stories) ? stories : [], ctx)
    }
    default:
      return null
  }
}

function assemble(template, built) {
  const head = {
    title: built.title,
    description: built.description,
    canonical: built.canonicalPath ? `${CANONICAL}${built.canonicalPath}` : null,
    ogImage: built.ogImage || { url: `${CANONICAL}/og-card.png` },
    ogVideo: built.ogVideo,
    jsonLd: built.jsonLd,
    robots: built.robots,
  }
  return template
    .replace(/<!--ssr-head-->[\s\S]*?<!--\/ssr-head-->/, renderHead(head, { canonical: Boolean(head.canonical) }))
    .replace('<!--ssr-outlet-->', built.html)
}

async function renderStory(render, template, shell, url, id) {
  const story = await fetchStory(id)
  // No story — a bad id, a draft, or the API being slow. The shell is
  // right: it carries no canonical, so nothing claims this URL is a
  // page that exists.
  if (!story) return shell

  const u = new URL(CANONICAL)
  const ctx = {
    story,
    requestHost: u.host,
    requestProto: u.protocol.replace(':', ''),
  }
  const { html, head } = await withTimeout(render(url, ctx), RENDER_TIMEOUT_MS, 'render')
  return template
    .replace(/<!--ssr-head-->[\s\S]*?<!--\/ssr-head-->/, renderHead(head))
    .replace('<!--ssr-outlet-->', html)
}

async function main() {
  const { render, resolveRoute } = await import(path.join(DIST, 'server/entry-server.js'))
  // The PRISTINE template, not dist/client/index.html — that file is
  // the prerendered homepage (prerender.js writes route '/' over it),
  // so its markers are already consumed and every replace here would
  // no-op into serving the homepage for every story.
  const template = await fs.readFile(path.join(DIST, 'server/template.html'), 'utf-8')
  for (const marker of ['<!--ssr-head-->', '<!--ssr-outlet-->']) {
    if (!template.includes(marker)) {
      // Refuse to start rather than serve wrong pages quietly. A
      // template without its markers renders as "the homepage, for
      // everything", which looks like a working server.
      throw new Error(`template is missing ${marker} — dist/server/template.html is not pristine`)
    }
  }
  const shell = await fs.readFile(path.join(DIST, 'client/spa.html'), 'utf-8')

  // Flipped by the shutdown handler. Only /healthz reads it: the pod
  // keeps serving real traffic all the way through the drain, and it is
  // the readiness probe going red that takes it out of the endpoints.
  let draining = false

  // Renders in flight on this pod; see MAX_INFLIGHT.
  let inflight = 0

  const server = http.createServer(async (req, res) => {
    // The raw path, still percent-encoded: classify() decodes ids itself,
    // so one that carries a slash stays one segment.
    const parsed = new URL(req.url || '/', 'http://ssr.invalid')
    const url = parsed.pathname

    if (url === '/healthz') {
      const code = draining ? 503 : 200
      res.writeHead(code, { 'Content-Type': 'text/plain' })
      res.end(draining ? 'draining' : 'ok')
      return
    }

    // `page`: html is a page this server rendered, not the SPA shell. A
    // crawler gets a rendered page without the app bundle (crawlerPage.js);
    // the shell is nothing without it, so it always keeps it.
    const send = (html, { status = 200, cached = false, robots, page = false } = {}) => {
      res.writeHead(status, {
        'Content-Type': 'text/html; charset=utf-8',
        // Same posture as the static HTML: personalised once hydrated,
        // so never in a shared cache.
        'Cache-Control': 'no-store',
        'Vary': 'User-Agent',
        'X-SSR-Cache': cached ? 'hit' : 'miss',
        ...(robots ? { 'X-Robots-Tag': robots } : {}),
      })
      // Set by the access gate, never by us: see previewCard.js.
      if (req.headers['x-dargle-preview'] === '1') res.end(previewCard(html))
      else if (page && isIndexingCrawler(req.headers['user-agent'])) res.end(crawlerPage(html))
      else res.end(html)
    }

    const route = classify(url)
    if (route.kind === 'redirect') {
      res.writeHead(301, { Location: route.location, 'Cache-Control': 'no-store' })
      res.end()
      return
    }
    if (route.kind === 'private') {
      send(shell, { robots: 'noindex' })
      return
    }
    if (route.kind === 'app') {
      // The SPA owns it. Ask its router whether the URL exists at all, so
      // an unknown one is a 404 rather than a 200 shell (a "soft 404"
      // that search engines index as an empty page).
      let resolved
      try {
        resolved = resolveRoute(`${url}${parsed.search}`)
      } catch (err) {
        console.error(`ssr: resolve ${url}: ${err?.message || err}`)
        resolved = { known: true }
      }
      if (resolved.redirect) {
        res.writeHead(301, { Location: resolved.redirect, 'Cache-Control': 'no-store' })
        res.end()
      } else if (resolved.known) {
        send(shellFor(url, { template, shell, canonicalOrigin: CANONICAL }))
      } else {
        send(shell, { status: 404, robots: 'noindex' })
      }
      return
    }

    const key = route.kind === 'search' ? `${url}${parsed.search}` : url
    const hit = cacheGet(key)
    if (hit) { send(hit.html, { status: hit.status, robots: hit.robots, cached: true, page: true }); return }

    if (inflight >= MAX_INFLIGHT) {
      if (looksAutomated(req.headers['user-agent'])) {
        res.writeHead(503, { 'Retry-After': '120', 'Cache-Control': 'no-store', 'Content-Type': 'text/plain' })
        res.end('Busy; please retry shortly.')
      } else {
        send(shell)
      }
      return
    }

    inflight += 1
    try {
      let out = null
      if (route.kind === 'story') {
        const html = await renderStory(render, template, shell, url, route.id)
        if (html !== shell) out = { html, status: 200 }
      } else {
        const built = await buildPage(route, parsed.searchParams)
        if (built) {
          out = { html: assemble(template, built), status: built.status, robots: built.robots }
          // A page built while an upstream did not answer is sent, not kept:
          // the next request asks again (pages.js searchPage).
          if (built.transient) { send(out.html, { status: out.status, robots: out.robots, page: true }); return }
        }
      }
      if (!out) { send(shell); return }
      // Answers change when someone publishes one or asks for a new version,
      // like stories: the short TTL.
      const ttl = ['story', 'home', 'answer'].includes(route.kind) ? CACHE_TTL_MS : ENTITY_CACHE_TTL_MS
      cacheSet(key, out, ttl)
      send(out.html, { status: out.status, robots: out.robots, page: true })
    } catch (err) {
      // Renders must not take the page down. Serving the shell here is
      // the behaviour the site had before SSR existed.
      console.error(`ssr: ${url}: ${err?.message || err}`)
      send(shell)
    } finally {
      inflight -= 1
    }
  })

  // Node is PID 1 in this container, so an unhandled SIGTERM is
  // ignored outright and the process only ever dies on SIGKILL. See
  // server/shutdown.js.
  installShutdown({
    server,
    onDraining: () => { draining = true },
    drainMs: SHUTDOWN_DRAIN_MS,
    graceMs: SHUTDOWN_GRACE_MS,
  })

  server.listen(PORT, () => {
    // eslint-disable-next-line no-console
    console.log(`ssr listening on :${PORT} (api=${CAPI || 'unset'}, graph=${GRAPH || 'unset'}, canonical=${CANONICAL})`)
  })
}

main().catch((err) => {
  console.error('ssr failed to start:', err)
  process.exit(1)
})
