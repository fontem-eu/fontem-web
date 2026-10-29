/**
 * Render entry — imported by scripts/prerender.js at build time.
 *
 * Runs the Vue app through vue/server-renderer's renderToString for a
 * given URL and returns { html, head } with per-route meta. No runtime
 * server uses this anymore; everything is baked into static HTML at
 * build time and served by nginx.
 */
import { renderToString } from 'vue/server-renderer'
import { createDargleApp, createDargleRouter } from './app.js'
import { buildJsonLd } from './ssr/jsonLd.js'
import { titleForPath, descriptionForPath } from './ssr/meta.js'

/**
 * Render one request.  Returns { html, head } where `head` carries the
 * per-page `<title>`, `<meta name="description">`, and JSON-LD that
 * the server injects into the HTML template.
 */
export async function render(url, context = {}) {
  const { app, router } = createDargleApp(true)

  // Drive Vue Router to the target URL — this resolves which view
  // component gets rendered by <router-view>.
  await router.push(url)
  await router.isReady()

  const currentRoute = router.currentRoute.value

  const html = await renderToString(app, context)
  const jsonLd = buildJsonLd(currentRoute, context)
  // Build absolute URLs (og:url, canonical, og:image) from the origin
  // the prerender script passes in — production bakes `www.fontem.eu`.
  // The defensive fallback to CANONICAL_URL env stays for local dev +
  // preview runs where no request context is supplied.
  const origin = absoluteOrigin(context.requestHost, context.requestProto)
  const head = {
    // `context` carries whatever the SSR server prefetched (currently
    // `story` for /stories/:id). Both fall back to the static per-route
    // map when it is absent, so a prerendered page is unaffected.
    title: titleForPath(currentRoute, context),
    description: descriptionForPath(currentRoute, context),
    jsonLd,
    canonical: `${origin}${url}`,
    origin,
    ogImage: `${origin}/og-card.png`,
  }
  return { html, head }
}

/**
 * What the SPA router makes of a URL, for the SSR server to answer with
 * the right status: `known: false` is the catch-all not-found route (a
 * 404, not a 200 shell), and `redirect` the target of a route that only
 * redirects (a 301 for crawlers, rather than a client-side hop).
 */
export function resolveRoute(url) {
  const router = createDargleRouter(true)
  const resolved = router.resolve(url)
  if (resolved.name === 'not-found') return { known: false }
  const record = resolved.matched[0]
  let redirect = record?.redirect
  if (typeof redirect === 'function') redirect = redirect(resolved)
  if (redirect && typeof redirect === 'object') redirect = router.resolve(redirect).fullPath
  return { known: true, ...(typeof redirect === 'string' ? { redirect } : {}) }
}

function absoluteOrigin(requestHost, requestProto) {
  if (requestHost) {
    const scheme = requestProto || 'https'
    return `${scheme}://${requestHost}`
  }
  const fallback = globalThis.process?.env?.CANONICAL_URL || 'https://www.dargle.eu'
  return fallback.replace(/\/$/, '')
}
