/**
 * The site map the assistant navigates by.
 *
 * Built from the *real* vue-router instance rather than parsed out of
 * app.js, so it cannot disagree with what the app actually serves — the
 * manifest and the router are the same source of truth by construction.
 *
 * Descriptions live in ROUTE_DESCRIPTIONS below. They are the one part a
 * machine cannot derive: "/c/:ticker/:view" tells the agent nothing
 * about what the page is for. A route without one fails the drift test,
 * so adding a route forces you to say what it does rather than leaving
 * the agent a blind spot.
 */
import { requiresAuth } from '../router/authGate.js'

/**
 * Routes deliberately excluded from agent navigation. Being on this list
 * is a decision, not an omission — the drift test fails for any route
 * that is neither described nor listed here, so nothing stays
 * unclassified by accident.
 */
export const NOT_NAVIGABLE = new Set([
  // Reached from /my-reviews or the editor; the id is not something
  // the agent can know, so steering a user here blind is a dead end.
  '/stories/:id/reviews/:reviewId',
  '/:pathMatch(.*)*',   // 404 catch-all
  // Forwards a contract link built from its Official Journal reference;
  // the agent links contracts by the id the API gave it.
  '/contract/:year([0-9]{4})/:issue(S[^/]*)',
  '/forgot-password',   // auth utility: reached from /login, not navigated to
  // An entity's old tab URLs: they redirect to a section of its one page.
  '/company/:gmr_id/:view',
  '/authority/:authority_id/:view',
  '/c/:ticker/:view',
  '/reset-password',    // reached from an emailed token
  '/verify-email',      // reached from an emailed token
  '/admin',             // restricted; the agent should not steer users here
  '/admin/entity-resolution',
  '/admin/moderation',
  '/admin/value-review',
  '/admin/feed-queries',
  '/admin/query-groups',
  '/admin/users',       // every account's email and sign-ins: never steered to
  '/admin/ai',          // everyone's questions to the assistant: never steered to
  '/admin/data-quality/:page*',
])

/** path -> what a user would go there to do. Keep them short and concrete. */
export const ROUTE_DESCRIPTIONS = {
  '/': 'The feed: published data stories and briefing findings, interleaved. Add ?show=stories or ?show=briefings for one kind, or ?briefing=<slug> for a single briefing.',
  '/lobbyist/:disclosureId': 'One EU Transparency Register entry: who they are, what they declare spending on lobbying, and which organisation filed it.',
  '/person/:gmrId': 'One person a national company register names: the companies they sit on the board of and the companies they own shares in, with since when.',
  '/countries': 'The member states ranked by how much of their wealth a group holds (?wealth=top1|top10|bottom50|households), then every country in the EU goods-trade data: the 27 member states, every partner they trade with, and Eurostat\'s statistical partner codes.',
  '/country/:code/:view?': 'One country\'s goods trade (code in alpha-3, e.g. RUS). view: imports, exports, wealth (a member state\'s wealth distribution: shares of the top 10%/1%/0.001% and bottom 50%, what it takes to join each group, what households own) or finance (a member state\'s government budget, spending by function, taxes by kind, property/net-wealth/inheritance taxes, offshore wealth, profit shifting, effective tax rates and its rank among the members) — overview when omitted; ?year=&by=partner|product|chapter&product=<HS chapter or heading>&partner=<alpha-3>&metric=value|volume|price narrow the table and the monthly chart. A non-member\'s page shows its trade with the EU as declared by member states.',
  '/grant/:id': 'One EU cohesion grant: what it funds, the EU contribution and total budget, the fund and programme, who received it, and its discussions.',
  '/discussions': 'Discussions people started across the site, most recently active first; signed-in readers also see the ones they follow and what is new in them.',
  '/discussions/:id': 'One discussion people started on a story, company, authority, lobbyist, contract or grant, with its comments and voices.',
  '/about': 'What Dargle is, how it works, and how to get started.',
  '/help': 'Help and FAQ, including how to connect your own AI assistant to Dargle.',
  '/login': 'Sign in or create an account.',
  '/account': 'Account settings: display preferences, profile, and LLM provider keys.',
  '/privacy': 'Privacy policy and data handling.',
  '/communications/:film(so-much-noise)/:lang([a-z]{2})': "One of Dargle's films in one language, as a share link opens it: the Communications page with that language picked.",
  '/communications': "Dargle's films: the one-minute introduction, with a choice of the 24 EU languages, and a walkthrough of how the platform is built.",
  '/sources': 'Every data source the platform uses: what it is used for and how it is fetched, and its publisher, licence and the citation the publisher asks for.',
  '/catalogue': 'The source catalogue: every dataset and data source the platform uses, plans to use or has assessed, with whether it has been taken in (loaded, planned, not loaded, restricted). Worldwide and EU-wide sources by theme, then each kind of national source (company register, beneficial-ownership register, procurement portal, filed accounts, major holdings...) with its instance in each country.',

  '/briefings': 'Browse briefings — curated subjects you can watch to get new findings as they appear.',
  '/petitions': 'Browse and sign public petitions.',
  '/petitions/:id': 'A single petition, with its signatures and status.',
  '/parliament': "The European Parliament as a whole: seats by political group and by country, the members sitting now or before (filter with ?group=, ?country= alpha-3, ?q=, ?status=former), the latest votes on whole texts with how each group voted (?tab=votes), and the latest debates (?tab=debates).",
  '/debates': "Browse the European Parliament's plenary debates, newest first.",
  '/debates/:id': 'One debate of the European Parliament: who spoke, what was said word for word, and the votes and laws that came of it.',
  '/politician/:id': 'A politician in the European Parliament: their political group and party, what they said in plenary, the debates they took part in and how they voted.',

  '/map': 'Atlas: geographic view of the data by region.',
  '/spending': 'Public spending overview and search.',
  '/search': 'Full-text search across entities and stories.',
  '/ask': 'Ask a question or check a claim; the browser extension and the phone share sheet open it.',
  '/answers': "Questions answered by Dargle's assistant from the data: your own, and the public ones.",
  '/answers/:id': 'One structured answer: the question, the answer with its charts, and its versions.',
  '/sparql': 'Advanced: run SPARQL queries directly against the graph.',

  '/c/:ticker': "A ticker symbol: opens the company's page on its figures.",
  '/authority/:authority_id': 'A public body: everything known about it on one page — profile, contracts it awarded (and won, if it is also a company), filings, listings, ownership, map, graph and discussions. Add #contracts, #ownership, #map, #connections or #discussions to open a section.',
  '/company/:gmr_id': 'A company: everything known about it on one page — profile, financials, regulated filings, listings and trading venues, sanctions, ownership, public contracts and grants, map, graph and discussions. Add #financials, #filings, #markets, #ownership, #contracts, #map, #connections or #discussions to open a section.',
  '/fund/:gmr_id': 'An investment fund: its GLEIF record, listings, managers, umbrella, owners and holdings, and the graph around it.',
  '/venue/:mic': 'A trading venue by its MIC: kind of market, operator, segments and the companies and funds whose securities trade on it.',
  '/act/:celex': "An EU legal act by its CELEX number: Parliament's votes on it, lobbyists who follow it, sanctions under it, citizens' initiatives it decided, the acts it amends or is amended by, and a link to its text.",
  '/sanction/:id': 'One entry of the EU sanctions list: names, regime, acts, countries concerned and the companies matched to it.',
  '/contract/:noticeId': 'A single public procurement contract, with its award details.',
  '/users/:id': 'A contributor profile.',

  '/my-reviews': 'Reviews you started and reviews you were asked to read.',
  '/my-stories': 'Data stories you have written.',
  '/stories/:id': 'Read a published data story.',
  '/stories/:id/edit': 'Edit one of your data stories.',
  '/reports/:id': 'Read a data story (legacy path).',
  '/reports/:id/edit': 'Edit a data story (legacy path).',

  '/studio': 'Data Studio: build queries and plots for a data story.',
  '/studio/p/:projectId': 'A studio project.',
  '/studio/p/:projectId/plot': 'Plots in a studio project.',
  '/studio/p/:projectId/plot/:plotId': 'A single plot in a studio project.',
  '/studio/p/:projectId/q/:queryId': 'A saved query in a studio project.',

  '/investigations': 'Collaborative investigations you can see.',
  '/investigations/:id': 'A single investigation and its members and stories.',
  '/dossiers/:id': 'An entity dossier.',
  '/issues': 'Data quality issues raised by the community.',
  '/issues/:id': 'A single data quality issue and its discussion.',
  '/activity': 'Recent community activity.',
  '/ai-usage': 'Your assistant usage and token history.',

  '/data-quality': 'Data quality dashboards and coverage reports.',
  '/data-quality/overview': 'Data quality at a glance, across all sources.',
  '/data-quality/assertions': 'Automated data quality assertions and their results.',
  '/data-quality/theme/:themeId': 'Data quality for one theme.',
  '/data-quality/theme/procurement': 'Data quality for procurement and tendering data.',
  '/data-quality/contracts': 'Coverage and quality of procurement contracts.',
  '/data-quality/prices': 'Coverage and quality of the securities price layer.',
  '/data-quality/gleif': 'Coverage of GLEIF legal entity identifiers.',
  '/data-quality/openfigi': 'Coverage of OpenFIGI instrument identifiers.',
  '/data-quality/edgar': 'Coverage of SEC EDGAR filings.',
  '/data-quality/esef': 'Coverage of ESEF financial filings.',
  '/data-quality/firds': 'Coverage of FIRDS instrument reference data.',
  '/data-quality/sanctions': 'Coverage of sanctions lists and their entity links.',
  '/data-quality/lobbying': 'Coverage of lobbying and transparency register data.',
  '/data-quality/legislative': 'Coverage of legislative and CELEX documents.',
  '/data-quality/nuts': 'Coverage of NUTS regional codes.',
  '/data-quality/eu-knowledge-graph': 'Coverage of the EU knowledge graph sources.',
  '/data-quality/cdp': 'Coverage of CDP environmental disclosures.',
  '/data-quality/connectedness': 'How well entities are linked to one another.',
  '/data-quality/dedup': 'Duplicate entity detection and resolution status.',
  '/data-quality/trade-edges': 'Coverage of trade relationship edges.',
  '/data-quality/triples': 'Raw triple counts in the graph store.',
  '/data-quality/etl-runs': 'Recent ETL pipeline runs and their outcomes.',
}

/**
 * @param {import('vue-router').Router} router
 * @returns {{generated_from: string, routes: Array}}
 */
export function buildRouteManifest(router) {
  const routes = router
    .getRoutes()
    // vue-router expands aliases into their own records; the canonical
    // path is enough for navigation and duplicates only confuse the model.
    .filter((r) => !r.aliasOf)
    .map((r) => {
      const params = (r.path.match(/:\w+/g) || []).map((p) => p.slice(1))
      const entry = {
        path: r.path,
        // A redirect target is where the user actually lands, so the agent
        // should navigate straight there rather than via a bouncing alias.
        redirects_to: typeof r.redirect === 'string' ? r.redirect : undefined,
        params: params.length ? params : undefined,
        requires_auth: requiresAuth(r.path.replace(/:\w+/g, 'x')) || undefined,
        description: ROUTE_DESCRIPTIONS[r.path],
      }
      Object.keys(entry).forEach((k) => entry[k] === undefined && delete entry[k])
      return entry
    })
    .sort((a, b) => a.path.localeCompare(b.path))

  return { generated_from: 'createDargleRouter()', routes }
}

/** Routes an agent may navigate to: real destinations, not redirect stubs
 *  and not the deliberately excluded ones. */
export function navigableRoutes(manifest) {
  return manifest.routes.filter((r) => !r.redirects_to && !NOT_NAVIGABLE.has(r.path))
}

/**
 * Does `path` match a route the agent is allowed to send the user to?
 *
 * The backend validates too, against the same manifest this sends it. This
 * is not redundant: the browser is the process that actually moves the
 * user, and a path arriving over the wire is not something it should
 * follow on trust — an off-site "navigation" is an open redirect.
 */
export function isNavigable(path, manifest) {
  return matchRoute(path, manifest) !== null
}

/**
 * The manifest entry `path` resolves to, or null.
 *
 * Same matching as isNavigable — one implementation, so a path can never be
 * navigable but undescribable, or described by a route it would not go to.
 */
export function matchRoute(path, manifest) {
  if (typeof path !== 'string' || !path.startsWith('/') || path.startsWith('//')) return null
  if (path.includes('://')) return null
  const clean = path.split('?')[0].split('#')[0]
  return navigableRoutes(manifest).find((r) => {
    const re = new RegExp(
      '^' + r.path.split('/').filter(Boolean)
        .map((seg) => (seg.startsWith(':') ? '[^/]+' : seg.replace(/[.*+?^${}()|[\]\\]/g, String.raw`\$&`)))
        .map((seg) => '/' + seg).join('') + '/?$',
    )
    return r.path === '/' ? clean === '/' : re.test(clean)
  }) || null
}

/**
 * A human label for a destination, for the confirmation prompt.
 *
 * Falls back to the path itself: "Dargle wants to open /studio/x" is worse
 * than "the Data Studio" but far better than an empty sentence, and the
 * manifest does not describe every route.
 */
export function describeRoute(path, manifest) {
  return matchRoute(path, manifest)?.description || null
}
