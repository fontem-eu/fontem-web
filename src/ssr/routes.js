/**
 * Which kind of answer a navigation gets from the SSR server.
 *
 * Matched on the raw (still percent-encoded) path, so an id that carries
 * a slash or a space arrives as one segment and is decoded once here.
 */
import { contractPath, isOjsReference } from '../utils/contractPath.js'
import { sectionOf } from '../router/entityRoutes.js'

const ENTITY_ROUTES = [
  ['story', /^\/stories\/([^/]+)\/?$/],
  ['answer', /^\/answers\/([0-9a-fA-F-]{36})\/?$/],
  ['company', /^\/company\/([^/]+)\/?$/],
  ['authority', /^\/authority\/([^/]+)\/?$/],
  ['fund', /^\/fund\/([^/]+)\/?$/],
  ['venue', /^\/venue\/([^/]+)\/?$/],
  ['act', /^\/act\/([^/]+)\/?$/],
  ['sanction', /^\/sanction\/([^/]+)\/?$/],
  ['contract', /^\/contract\/([^/]+)\/?$/],
  ['lobbyist', /^\/lobbyist\/([^/]+)\/?$/],
  ['grant', /^\/grant\/([^/]+)\/?$/],
  ['politician', /^\/politician\/([^/]+)\/?$/],
  ['country', /^\/country\/([^/]+)(?:\/[^/]+)?\/?$/],
]

/**
 * Pages for one signed-in person, or for running the site. They render
 * as the SPA shell like before, plus `X-Robots-Tag: noindex`: robots.txt
 * keeps polite crawlers out, this keeps the URLs out of an index when
 * someone links to them anyway.
 */
const PRIVATE = [
  /^\/admin(?:\/|$)/, /^\/account\/?$/, /^\/activity\/?$/, /^\/ai-usage\/?$/,
  /^\/login\/?$/, /^\/verify-email\/?$/, /^\/forgot-password\/?$/, /^\/reset-password\/?$/,
  /^\/my-/, /^\/studio(?:\/|$)/, /^\/investigations(?:\/|$)/, /^\/dossiers\//,
  /^\/stories\/[^/]+\/(?:edit|reviews)(?:\/|$)/,
  // A person a national company register names (Zucman Z2): searchable on
  // Dargle, kept out of search engines until the owner decides otherwise.
  /^\/person\//,
]

function decode(s) {
  try {
    return decodeURIComponent(s)
  } catch {
    return null
  }
}

/**
 * A contract link built from its Official Journal reference
 * ("/contract/2019/S 200-484950", slash raw or encoded): the page for it
 * lives under the publication number, so this is where to send it.
 */
function legacyContract(pathname) {
  const prefix = '/contract/'
  if (!pathname.startsWith(prefix)) return null
  const id = decode(pathname.slice(prefix.length).replace(/\/$/, ''))
  return id && isOjsReference(id) ? contractPath(id) : null
}

/**
 * An old tab URL of an entity (/company/<id>/ownership): one page per
 * entity now, so it moves to the section that took the tab's place.
 */
const TAB = /^\/(company|authority)\/([^/]+)\/([^/]+)\/?$/

function oldTab(pathname) {
  const m = TAB.exec(pathname)
  if (!m) return null
  const id = decode(m[2])
  if (!id) return null
  const { path, hash } = sectionOf(`/${m[1]}`, id, m[3])
  return `${path}${hash}`
}

/**
 * @returns {{kind: string, id?: string, location?: string}}
 *   kind: 'home' | 'search' | 'countries' | 'film' | an ENTITY_ROUTES kind
 *         | 'redirect' (to location) | 'private'
 *         | 'app' (anything else; the router decides 404)
 */
export function classify(pathname) {
  if (pathname === '/' || pathname === '') return { kind: 'home' }
  const legacy = legacyContract(pathname) || oldTab(pathname)
  if (legacy) return { kind: 'redirect', location: legacy }
  if (/^\/search\/?$/.test(pathname)) return { kind: 'search' }
  if (/^\/countries\/?$/.test(pathname)) return { kind: 'countries' }
  const film = /^\/communications\/([a-z0-9-]+)\/([a-z]{2})\/?$/.exec(pathname)
  if (film) return { kind: 'film', id: film[1], lang: film[2] }
  if (PRIVATE.some((re) => re.test(pathname))) return { kind: 'private' }
  for (const [kind, re] of ENTITY_ROUTES) {
    const m = re.exec(pathname)
    if (m) {
      const id = decode(m[1])
      return id ? { kind, id } : { kind: 'app' }
    }
  }
  return { kind: 'app' }
}

const BOT = /bot|crawl|spider|slurp|fetch|scrape|python|curl|wget|httpx|go-http|java\/|headless/i

/** Crawler-ish User-Agents. Only ever used to choose WHICH failure to
 *  send when the renderer is saturated — never what content to send.
 *  (server/crawlerPage.js is the other User-Agent check, and it changes no
 *  content either: an indexing crawler gets the rendered page without the
 *  app bundle that would replace it.) */
export function looksAutomated(userAgent) {
  return BOT.test(String(userAgent || ''))
}
