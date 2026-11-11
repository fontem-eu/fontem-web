/**
 * Serialising the <head> for prerendered pages and for the SPA shell.
 *
 * Lives here rather than inside scripts/prerender.js so it can be tested
 * without a build: the canonical rule below is the one that broke
 * indexing, and it deserves coverage in the fast unit gate rather than
 * only in e2e against a deployed environment.
 */

export function escapeHtml(s) {
  // Ampersand first — any later replacement introduces one, and
  // re-escaping it would double-encode.
  return String(s)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;')
}

/**
 * JSON for inside a <script> element. JSON.stringify leaves `<` alone, so a
 * story titled `</script><script>…` would close the element and run as
 * markup; \u003c is the same string to a JSON parser and inert to HTML.
 */
export function jsonForScript(doc) {
  return JSON.stringify(doc)
    .replaceAll('<', String.raw`\u003c`)
    .replaceAll('\u2028', String.raw`\u2028`)
    .replaceAll('\u2029', String.raw`\u2029`)
}

/**
 * @param head  { title, description, canonical, ogImage, ogVideo, jsonLd, robots }
 *              ogImage and ogVideo are { url, width?, height? } (ogVideo
 *              also takes a type); a bare string still works as an image URL.
 * @param opts  { canonical: boolean } — false for the SPA fallback shell.
 *
 * Omitting the canonical is deliberate and is the whole point of the
 * shell. One static file is served for every client-routed URL, so it
 * cannot know which page it is; naming any specific URL would tell
 * Google that every story and every company page is that one page.
 * With no canonical, Google uses the request URL, which is right for
 * all of them.
 */
function dimensions(prefix, { width, height }) {
  return Number.isInteger(width) && Number.isInteger(height)
    ? [`<meta property="${prefix}:width" content="${width}"/>`, `<meta property="${prefix}:height" content="${height}"/>`]
    : []
}

export function renderHead(head, { canonical = true } = {}) {
  const parts = []
  if (head.title) {
    const t = escapeHtml(head.title)
    parts.push(
      `<title>${t}</title>`,
      `<meta property="og:title" content="${t}"/>`,
      `<meta name="twitter:title" content="${t}"/>`,
    )
  }
  if (head.description) {
    const d = escapeHtml(head.description)
    parts.push(
      `<meta name="description" content="${d}"/>`,
      `<meta property="og:description" content="${d}"/>`,
      `<meta name="twitter:description" content="${d}"/>`,
    )
  }
  if (head.canonical && canonical) {
    const c = escapeHtml(head.canonical)
    parts.push(
      `<link rel="canonical" href="${c}"/>`,
      `<meta property="og:url" content="${c}"/>`,
    )
  }
  const image = typeof head.ogImage === 'string' ? { url: head.ogImage } : head.ogImage
  if (image?.url) {
    const img = escapeHtml(image.url)
    parts.push(
      `<meta property="og:image" content="${img}"/>`,
      `<meta name="twitter:image" content="${img}"/>`,
      ...dimensions('og:image', image),
    )
  }
  // A film's file, for the fetchers that play a shared link's video in
  // place (Discord, Telegram). The others show the image.
  if (head.ogVideo?.url) {
    const v = escapeHtml(head.ogVideo.url)
    parts.push(
      `<meta property="og:video" content="${v}"/>`,
      `<meta property="og:video:secure_url" content="${v}"/>`,
      ...(head.ogVideo.type ? [`<meta property="og:video:type" content="${escapeHtml(head.ogVideo.type)}"/>`] : []),
      ...dimensions('og:video', head.ogVideo),
    )
  }
  if (head.robots) {
    parts.push(`<meta name="robots" content="${escapeHtml(head.robots)}"/>`)
  }
  parts.push(...(head.jsonLd || []).map(
    (doc) => `<script type="application/ld+json">${jsonForScript(doc)}</script>`))
  return parts.join('\n    ')
}
