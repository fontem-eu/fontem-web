/**
 * A post's text, split into what to show as text and what to show as a
 * link — so a comment can cite a contract, a grant, a chart or a source.
 *
 * Posts are plain text and are never rendered as HTML. Links are found
 * here and rendered as elements by the template, so nothing a writer types
 * can become markup.
 *
 * A link to this site (an absolute URL on one of our hosts, or a path such
 * as /contract/013031-2020) opens inside the app. Anything else opens in a
 * new tab, marked as user content and not endorsed (rel="ugc nofollow").
 */

// http(s) URLs, and site paths that start a word: /contract/…, /grant/…
const LINK = /(https?:\/\/[^\s<>"')\]]+)|(?<![\w/])(\/(?:contract|grant|company|authority|lobbyist|stories|discussions|viz|studio|search)\/[^\s<>"')\]]+)/g
// Punctuation that ends a sentence rather than the link.
const TRAILING = /[.,;:!?]+$/

function siteHosts() {
  try {
    return new Set([globalThis.location?.host].filter(Boolean))
  } catch {
    return new Set()
  }
}

/**
 * @param {string} text
 * @param {Set<string>} [hosts] hosts that count as this site
 * @returns {Array<{text: string} | {href: string, internal: boolean, label: string}>}
 */
export function postSegments(text, hosts = siteHosts()) {
  const out = []
  let last = 0
  for (const m of String(text || '').matchAll(LINK)) {
    let raw = m[0]
    const trail = raw.match(TRAILING)?.[0] || ''
    if (trail) raw = raw.slice(0, -trail.length)
    if (m.index > last) out.push({ text: text.slice(last, m.index) })
    if (m[2]) {
      out.push({ href: raw, internal: true, label: raw })
    } else {
      let url
      try { url = new URL(raw) } catch { url = null }
      if (url && hosts.has(url.host)) {
        const path = `${url.pathname}${url.search}${url.hash}`
        out.push({ href: path, internal: true, label: raw })
      } else {
        out.push({ href: raw, internal: false, label: raw })
      }
    }
    if (trail) out.push({ text: trail })
    last = m.index + m[0].length
  }
  if (last < String(text || '').length) out.push({ text: text.slice(last) })
  return out
}
