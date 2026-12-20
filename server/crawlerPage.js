/**
 * What a search engine or AI crawler gets for a server-rendered page: the
 * same HTML, without the app bundle that would replace it.
 *
 * Google and Bing index a page as it stands after its JavaScript has run.
 * The app mounts over the server-rendered HTML and fetches its data from
 * /api and /capi. Until 2026-12-20 robots.txt disallowed both, so Google's
 * renderer could not load them, and every company, authority and contract
 * page ended as the same "This page could not be loaded" (575 characters,
 * one heading: "Dargle"). Search Console reported most of them as not
 * indexed. Even with the APIs open, the indexed text would still depend on
 * a dozen requests finishing inside the renderer's time budget and under
 * the per-address rate limit. The server-rendered page already holds what
 * the page says, so a crawler keeps it as it was sent.
 *
 * The page is the same one every visitor receives first. Only the script
 * that swaps it for the interactive view is left out. Typing a crawler's
 * User-Agent gets a person the same static page, which hides nothing.
 *
 * The list is for crawlers that index or cite pages. A broad "bot" match
 * would catch headless browsers, the smoke suite among them, and hand them
 * a page with no app to drive.
 */
const CRAWLERS = new RegExp([
  'googlebot', 'google-inspectiontool', 'storebot-google',
  'bingbot', 'bingpreview', 'duckduckbot', 'applebot', 'yandexbot', 'yandexrenderer',
  'baiduspider', 'petalbot', 'qwantbot', 'seznambot',
  'gptbot', 'oai-searchbot', 'chatgpt-user',
  'claudebot', 'claude-user', 'claude-searchbot',
  'perplexitybot', 'perplexity-user', 'ccbot', 'mistralai-user', 'amazonbot',
].join('|'), 'i')

/** True for the User-Agent of a crawler that indexes or cites pages. */
export function isIndexingCrawler(userAgent) {
  return CRAWLERS.test(String(userAgent || ''))
}

// Vite's entry script and the chunks it preloads. JSON-LD and the small
// inline scripts in the head (theme, language) are not modules and stay.
const APP_BUNDLE = /<script\b[^>]*\btype="module"[^>]*>[\s\S]*?<\/script>|<link\b[^>]*\brel="modulepreload"[^>]*>/gi

/** The page as sent to everyone, minus the bundle that would replace it. */
export function crawlerPage(html) {
  return String(html).replace(APP_BUNDLE, '')
}
