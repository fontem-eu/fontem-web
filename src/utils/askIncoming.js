/**
 * What reached /ask from outside the site, and how it is read.
 *
 * Three clients open /ask, and each passes the selected text its own way:
 *
 *   the browser extension   /ask#quote=…&source=…&auto=1
 *                           The fragment never leaves the browser, so nothing
 *                           selected on a page reaches a server until the
 *                           reader asks.
 *   the phone's share sheet /ask?title=…&text=…&url=…
 *                           Web Share Target allows a query string or a POST
 *                           that needs a service worker. nginx keeps no access
 *                           log for /ask, and the page clears it at once.
 *   a link                  /ask?q=…
 *
 * Pure, so it is tested without a browser.
 */

/** What the API accepts (community-api src/api/routers/ask.py). */
export const MAX_QUESTION = 1000
export const MAX_QUOTE = 4000
export const MAX_SOURCE = 2000

/**
 * The page a text came from, without its query string or fragment: those are
 * where session tokens and tracking ids live, and a visitor's answer is
 * public, source included. Only http(s) addresses count.
 */
export function cleanSource(raw) {
  const text = String(raw || '').trim()
  if (!text) return ''
  try {
    const u = new URL(text)
    if (u.protocol !== 'http:' && u.protocol !== 'https:') return ''
    return `${u.origin}${u.pathname}`.slice(0, MAX_SOURCE)
  } catch {
    return ''
  }
}

/** Android shares a selection as `"the text"\nhttps://the/page`: split that. */
function splitShared(text) {
  const lines = String(text || '').trim().split('\n')
  const last = lines.at(-1)?.trim() || ''
  const source = cleanSource(last)
  const body = (source ? lines.slice(0, -1) : lines).join('\n').trim()
  const unquoted = body.length > 1 && body.startsWith('"') && body.endsWith('"') ? body.slice(1, -1).trim() : body
  return { text: unquoted, source }
}

/**
 * @param {string} search    location.search
 * @param {string} hash      location.hash
 * @returns {{question: string, quote: string, source: string, auto: boolean, trimmed: boolean}}
 */
export function readIncoming(search = '', hash = '') {
  const q = new URLSearchParams(search)
  const h = new URLSearchParams(String(hash).replace(/^#/, ''))
  const shared = splitShared(q.get('text'))
  const quote = (h.get('quote') || shared.text || '').trim()
  const source = cleanSource(h.get('source') || q.get('url')) || shared.source
  return {
    question: (h.get('q') || q.get('q') || '').trim().slice(0, MAX_QUESTION),
    quote: quote.slice(0, MAX_QUOTE),
    source,
    // Only the extension's "Is this correct?" asks at once: it was one click
    // on one thing. Anything arriving by link waits for the reader.
    auto: h.get('auto') === '1',
    trimmed: quote.length > MAX_QUOTE,
  }
}
