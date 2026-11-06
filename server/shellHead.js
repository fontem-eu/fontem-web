/**
 * The SPA shell, with the page's own title and description where it has them.
 *
 * Routes the SPA owns are answered with spa.html, whose head carries the site
 * defaults. For a page with its own entry in src/ssr/meta.js, that drops the
 * page's identity wherever no JavaScript runs: for a crawler, and in the card a
 * link-preview fetcher gets, since nginx sends those here even for pages that
 * have a prerendered file (see nginx.conf). A shared /about previewed as
 * "Dargle — check claims about Europe against the numbers".
 *
 * Like the shell itself, this carries no canonical: the request URL is right.
 */
import { renderHead } from '../src/ssr/head.js'
import { descriptionForPath, titleForPath } from '../src/ssr/meta.js'

const HEAD = /<!--ssr-head-->[\s\S]*?<!--\/ssr-head-->/
// An unrouted path, so this is the title every page without its own gets.
const UNROUTED = { path: '/__spa_shell__' }

export function shellFor(pathname, { template, shell, canonicalOrigin }) {
  const route = { path: String(pathname).replace(/\/+$/, '') || '/' }
  const title = titleForPath(route)
  if (title === titleForPath(UNROUTED)) return shell
  const head = {
    title,
    description: descriptionForPath(route),
    ogImage: `${canonicalOrigin}/og-card.png`,
  }
  return template
    .replace(HEAD, renderHead(head, { canonical: false }))
    .replace('<!--ssr-outlet-->', '')
}
