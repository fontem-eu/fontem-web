/**
 * Per-route <title> and <meta name="description"> values.
 *
 * Keyed on the route object — components can own their own meta via
 * `document.title` assignments too (they do today), but those run on
 * the client; for SSR / crawlers we need deterministic, server-known
 * strings injected into the HTML template before hydration.
 *
 * Keep the entries short — titles under ~60 characters, descriptions
 * under ~160 — per the universal SEO rules of thumb. Google truncates
 * past roughly those lengths, so an over-long entry is not just untidy:
 * the end of it never reaches a reader. tests/unit/coreSsrI18n.test.js
 * enforces both bounds, because three entries had quietly drifted over
 * while the tests pinned their exact text and never measured it.
 */

const TITLES = {
  // Stories — public feed — is the new landing.
  // The homepage title is the brand line, matching index.html, which a
  // crawler may reach first. The motto lives on the About page.
  '/': 'Dargle — Europe, on the record.',
  '/about': 'About — Dargle',
  '/privacy': 'Privacy policy — Dargle',
  '/data-quality': 'Data quality — Dargle',
  '/sparql': 'SPARQL — Dargle',
  '/map': 'Map — European statistics on Dargle',
  '/spending': 'Spending — EU procurement on Dargle',
  '/debates': 'European Parliament debates — Dargle',
  '/login': 'Sign in — Dargle',
  '/communications': 'Communications — Dargle',
  '/sources': 'Data sources — Dargle',
  '/catalogue': 'Catalogue of data sources — Dargle',
  '/answers': 'Answers — questions checked against the data — Dargle',
}

const DESCRIPTIONS = {
  '/': 'Check claims about Europe against the numbers: public contracts, companies, lobbying, EU funding and statistics, linked to their primary sources.',
  '/about': 'A citizen initiative for checking claims about Europe against the numbers. Contracts, companies, lobbying, EU funding and statistics, linked to their sources.',
  '/privacy': 'How Dargle handles personal data: what is kept, for how long, and your rights.',
  '/data-quality': 'Coverage, freshness, and source breakdowns for every dataset in the Dargle knowledge graph. Transparency about transparency.',
  '/sparql': 'Query the open datasets Dargle mirrors — EU law from EUR-Lex (CELLAR), EuroVoc and Wikidata — directly via SPARQL.',
  '/map': 'Interactive choropleth of curated Eurostat datasets at NUTS level — population, GDP, unemployment, R&D and more, mapped across Europe.',
  '/spending': 'Search EU companies, contracting authorities, lobbyists and EU-funded projects. Plus what is big in your country.',
  '/debates': 'What the European Parliament debates in plenary, word for word: who spoke, for which political group, and the votes and laws that came of it.',
  '/login': 'Sign in to Dargle to publish data stories, raise issues, and save your research.',
  '/communications': "Dargle's films: a one-minute introduction in all 24 EU languages, and a look at how the platform is built.",
  '/sources': 'Every data source Dargle uses, what we use it for and how, with its publisher, licence and the citation the publisher asks for.',
  '/catalogue': 'Every dataset and data source Dargle uses, plans to use or has assessed, and for each country its company register, beneficial-ownership register, procurement portal and more: what exists and whether it has been taken in.',
  '/answers': "Questions about public spending, EU funds, companies and lobbying, answered by Dargle's assistant from the data, with charts and the sources of every figure.",
}

export const DEFAULT_TITLE = 'Dargle — check claims about Europe against the numbers'
const DEFAULT_DESCRIPTION =
  'Dargle links public records about Europe to their primary sources, so that a claim can be checked against the numbers. Independent, and free to use.'

/** Trim to a whole word inside `max`, so a description never ends mid-word. */
function clamp(text, max) {
  const clean = String(text || '').replace(/\s+/g, ' ').trim()
  if (clean.length <= max) return clean
  const cut = clean.slice(0, max - 1)
  const lastSpace = cut.lastIndexOf(' ')
  return `${(lastSpace > max * 0.6 ? cut.slice(0, lastSpace) : cut).trimEnd()}…`
}

/**
 * `context.story` is populated by the SSR server for /stories/:id.
 * Without it — a client-side navigation, or the shell — the static map
 * answers, which is why every caller can still pass a route alone.
 */
export function titleForPath(route, context = {}) {
  if (context.story?.title) return clamp(`${context.story.title} — Dargle`, 60)
  return TITLES[route.path] || DEFAULT_TITLE
}

export function descriptionForPath(route, context = {}) {
  const story = context.story
  if (story) {
    // Abstract first; it is written as a summary. A story with none
    // falls back to its opening prose rather than to site boilerplate,
    // which would read identically across every story.
    const source = story.abstract || story.summary || ''
    if (source.trim()) return clamp(source, 160)
  }
  return DESCRIPTIONS[route.path] || DEFAULT_DESCRIPTION
}
