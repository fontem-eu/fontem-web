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
 *
 * Words are scanned one at a time rather than matched with one big pattern:
 * a pattern able to find links in free text backtracks badly on long input,
 * and anyone can post long input.
 */

/** Site paths a post may cite. A path must start a word to count. */
const SITE_PATHS = ['/contract/', '/grant/', '/company/', '/authority/', '/lobbyist/',
  '/stories/', '/discussions/', '/viz/', '/studio/', '/search']
const LEADING = '([{"\'«“'
const TRAILING = '.,;:!?)]}"\'»”'
const WEB = /^https?:\/\//i

function siteHosts() {
  try {
    return new Set([globalThis.location?.host].filter(Boolean))
  } catch {
    return new Set()
  }
}

/** A word split into leading punctuation, the core, trailing punctuation. */
function trimPunctuation(word) {
  let start = 0
  let end = word.length
  while (start < end && LEADING.includes(word[start])) start += 1
  while (end > start && TRAILING.includes(word[end - 1])) end -= 1
  return [word.slice(0, start), word.slice(start, end), word.slice(end)]
}

/** The link a word is, or null. */
function linkOf(core, hosts) {
  if (SITE_PATHS.some((p) => core.startsWith(p) && core.length > p.length)) {
    return { href: core, internal: true, label: core }
  }
  if (!WEB.test(core)) return null
  let url
  try {
    url = new URL(core)
  } catch {
    return null
  }
  if (hosts.has(url.host)) {
    return { href: `${url.pathname}${url.search}${url.hash}`, internal: true, label: core }
  }
  return { href: core, internal: false, label: core }
}

/**
 * @param {string} text
 * @param {Set<string>} [hosts] hosts that count as this site
 * @returns {Array<{text: string} | {href: string, internal: boolean, label: string}>}
 */
export function postSegments(text, hosts = siteHosts()) {
  const out = []
  const addText = (piece) => {
    if (!piece) return
    const last = out.at(-1)
    if (last && 'text' in last) last.text += piece
    else out.push({ text: piece })
  }
  for (const word of String(text || '').split(/(\s+)/)) {
    const [lead, core, trail] = trimPunctuation(word)
    const link = core ? linkOf(core, hosts) : null
    if (link) {
      addText(lead)
      out.push(link)
      addText(trail)
    } else {
      addText(word)
    }
  }
  return out
}
