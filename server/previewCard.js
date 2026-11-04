/**
 * What a link-preview fetcher gets when it isn't otherwise allowed in.
 *
 * The site is open to the European statistical space (fontem-api
 * src/data/eu_gate.py). LinkedIn, X, Slack, Discord, Bluesky and Reddit fetch
 * previews from outside it and publish no address list to verify against, so
 * a link shared from Europe, to Europeans, showed no card at all. The gate
 * lets those User-Agents through for page requests and marks them with
 * X-Dargle-Preview, and this reduces the page to its title, description and
 * image: what the preview shows anyway. Typing one of those User-Agents gets
 * a person a card, not the site.
 */
const CARD_TAGS = /<title>[\s\S]*?<\/title>|<meta\b[^>]*>|<link\b[^>]*\brel="canonical"[^>]*>/gi

export function previewCard(html) {
  const head = String(html).split('</head>')[0]
  const tags = head.match(CARD_TAGS) || []
  return `<!doctype html><html><head>${tags.join('')}</head><body></body></html>`
}
