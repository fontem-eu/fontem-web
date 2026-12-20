/**
 * Shared app factory — used by both the client (src/main.js) and the
 * SSR hook (pages/+onRenderHtml.js).  Keep it side-effect-free at
 * module scope: anything that touches `window`, `document`, or
 * `localStorage` MUST live inside function bodies or lifecycle hooks,
 * otherwise the Node render will crash at import time.
 */
import { isAuthed } from './api/session.js'
import { createSSRApp, createApp as createCSRApp } from 'vue'
import {
  createRouter,
  createWebHistory,
  createMemoryHistory,
} from 'vue-router'

import { requiresAuth } from './router/authGate.js'
import { scrollBehavior } from './router/scrollBehavior.js'
import { createDargleI18n } from './i18n.js'

import App from './App.vue'
import HomeView from './views/HomeView.vue'
import AboutView from './views/AboutView.vue'
import SourcesView from './views/SourcesView.vue'
import CatalogueView from './views/CatalogueView.vue'
import CommunicationsView from './views/CommunicationsView.vue'
import HelpView from './views/HelpView.vue'
import PetitionsView from './views/PetitionsView.vue'
import PetitionDetailView from './views/PetitionDetailView.vue'
import UserProfileView from './views/UserProfileView.vue'
import ContractDetailView from './views/ContractDetailView.vue'
import LobbyistView from './views/LobbyistView.vue'
import PersonView from './views/PersonView.vue'
import PoliticianView from './views/PoliticianView.vue'
import DebatesView from './views/DebatesView.vue'
import ParliamentView from './views/ParliamentView.vue'
import DebateView from './views/DebateView.vue'
import CountryView from './views/CountryView.vue'
import CountriesView from './views/CountriesView.vue'
import DiscussionView from './views/DiscussionView.vue'
import DiscussionsIndexView from './views/DiscussionsIndexView.vue'
import GrantView from './views/GrantView.vue'
import EntityResolutionView from './views/EntityResolutionView.vue'
import ValueReviewView from './views/ValueReviewView.vue'
import AdminView from './views/AdminView.vue'
import AdminUsersView from './views/AdminUsersView.vue'
import AdminAiView from './views/AdminAiView.vue'
import BriefingsView from './views/BriefingsView.vue'
import FeedQueriesView from './views/FeedQueriesView.vue'
import QueryGroupsView from './views/QueryGroupsView.vue'
import DataQualityHubView from './views/DataQualityHubView.vue'
import ContractsDQView from './views/dq/ContractsDQView.vue'
import GleifDQView from './views/dq/GleifDQView.vue'
import EdgarDQView from './views/dq/EdgarDQView.vue'
import EsefDQView from './views/dq/EsefDQView.vue'
import LobbyingDQView from './views/dq/LobbyingDQView.vue'
import TradeEdgesDQView from './views/dq/TradeEdgesDQView.vue'
import DedupDQView from './views/dq/DedupDQView.vue'
import SanctionsDQView from './views/dq/SanctionsDQView.vue'
import FirdsDQView from './views/dq/FirdsDQView.vue'
import CdpDQView from './views/dq/CdpDQView.vue'
import NutsDQView from './views/dq/NutsDQView.vue'
import EuKnowledgeGraphDQView from './views/dq/EuKnowledgeGraphDQView.vue'
import OverviewDQView from './views/dq/OverviewDQView.vue'
import LegislativeDQView from './views/dq/LegislativeDQView.vue'
import AssertionMonitorDQView from './views/dq/AssertionMonitorDQView.vue'
import ConnectednessDQView from './views/dq/ConnectednessDQView.vue'
import TriplesDQView from './views/dq/TriplesDQView.vue'
import EtlRunsDQView from './views/dq/EtlRunsDQView.vue'
import OpenFigiDQView from './views/dq/OpenFigiDQView.vue'
import PricesDQView from './views/dq/PricesDQView.vue'
import ProcurementThemeView from './views/themes/ProcurementThemeView.vue'
import ThemeScaffoldView from './views/themes/ThemeScaffoldView.vue'
import FeedView from './views/FeedView.vue'
import MyReportsView from './views/MyReportsView.vue'
import InvestigationsView from './views/InvestigationsView.vue'
import InvestigationDetailView from './views/InvestigationDetailView.vue'
import DossierView from './views/DossierView.vue'
import ReportView from './views/ReportView.vue'
import ReportEditorView from './views/ReportEditorView.vue'
import ReviewView from './views/ReviewView.vue'
import MyReviewsView from './views/MyReviewsView.vue'
import IssuesView from './views/IssuesView.vue'
import IssueDetailView from './views/IssueDetailView.vue'
import ModerationView from './views/ModerationView.vue'
import LoginView from './views/LoginView.vue'
import VerifyEmailView from './views/VerifyEmailView.vue'
import ForgotPasswordView from './views/ForgotPasswordView.vue'
import ResetPasswordView from './views/ResetPasswordView.vue'
import PrivacyView from './views/PrivacyView.vue'
import ActivityView from './views/ActivityView.vue'
import AIUsageView from './views/AIUsageView.vue'
import AccountView from './views/AccountView.vue'
import StudioHomeView from './views/StudioHomeView.vue'
import StudioProjectView from './views/StudioProjectView.vue'
import StudioQueryView from './views/StudioQueryView.vue'
import StudioPlotView from './views/StudioPlotView.vue'
import NotFoundView from './views/NotFoundView.vue'
import EntityProfileView from './views/EntityProfileView.vue'
import VenueView from './views/VenueView.vue'
import LegalActView from './views/LegalActView.vue'
import SanctionView from './views/SanctionView.vue'
import { sectionOf, sectionRedirect } from './router/entityRoutes.js'
import SearchView from './views/SearchView.vue'
import AskView from './views/AskView.vue'
import AnswerView from './views/AnswerView.vue'
import AnswersView from './views/AnswersView.vue'
import SparqlView from './views/SparqlView.vue'
import AtlasView from './views/AtlasView.vue'
import PublicSpendingView from './views/PublicSpendingView.vue'

import { contractPath, isOjsReference } from './utils/contractPath.js'
import './assets/main.css'

const ROUTES = [
  // Landing — the mixed feed: articles AND briefings. The previous
  // "Home" (carousel + chips + how-it-works + 45s tour) moved to
  // /about and is reachable from the footer link.
  //
  // One feed with a filter in the URL: everything, ?show=stories,
  // ?show=briefings, or ?briefing=<slug> for one briefing. Signed out the
  // briefings are the public default — ten a week of public investment
  // from your country, three from the EU — so a first-time visitor never
  // lands on an empty page.
  { path: '/', component: FeedView },

  // Stories and the briefings reader used to be pages of their own, three
  // menu entries over one stream. They are views of the feed now; the old
  // addresses land on the matching filter so links and bookmarks keep
  // working.
  { path: '/stories-feed', redirect: '/?show=stories' },

  // About — the marketing/onboarding page that used to live at `/`.
  { path: '/about', component: AboutView },

  // Communications — Dargle's films: the promo in 24 languages and the
  // how-we-build walkthrough. It was /development, which still redirects.
  { path: '/communications', component: CommunicationsView },
  // A film in one language: what a share link opens (the renderer gives it
  // that language's card, src/ssr/films.js).
  { path: '/communications/:film(so-much-noise)/:lang([a-z]{2})', component: CommunicationsView, props: true },
  { path: '/development', redirect: '/communications' },

  // Data sources — every source the platform uses, with its credit; from the
  // footer.
  { path: '/sources', component: SourcesView },
  // The source catalogue — every dataset and data source, loaded or not, and
  // each country's instance of the national kinds (fontem-api /catalogue/sources).
  { path: '/catalogue', component: CatalogueView },

  // Help / FAQ, including how to connect your own AI client.
  { path: '/help', component: HelpView },

  // Legacy aliases: existing bookmarks land on the right page.
  { path: '/feed', redirect: '/' },
  { path: '/atlas', redirect: '/map' },
  { path: '/public-spending', redirect: '/spending' },

  // Admin area — auth-guarded (see AUTH_REQUIRED below).
  { path: '/briefings', component: BriefingsView },
  { path: '/my-briefings', redirect: '/?show=briefings' },
  { path: '/admin', component: AdminView },
  { path: '/admin/users', component: AdminUsersView },
  { path: '/admin/ai', component: AdminAiView },
  { path: '/admin/entity-resolution', component: EntityResolutionView },
  { path: '/admin/value-review', component: ValueReviewView },
  { path: '/admin/moderation', component: ModerationView },
  { path: '/admin/feed-queries', component: FeedQueriesView },
  { path: '/admin/query-groups', component: QueryGroupsView },

  // Explore ("Stats") was a hub of three cards: Dashboards, SPARQL
  // and the geographic explorer. Dashboards is in the nav, SPARQL in
  // the footer, and the geographic explorer is retired, so the hub
  // is gone and old links land on the dashboards.
  { path: '/explore', redirect: '/data-quality' },

  // Data quality — public. The "Dashboards" nav entry.
  { path: '/data-quality', component: DataQualityHubView },
  { path: '/data-quality/theme/procurement', component: ProcurementThemeView },
  { path: '/data-quality/theme/:themeId', component: ThemeScaffoldView },
  { path: '/data-quality/overview', component: OverviewDQView },
  { path: '/data-quality/legislative', component: LegislativeDQView },
  { path: '/data-quality/assertions', component: AssertionMonitorDQView },
  { path: '/data-quality/contracts', component: ContractsDQView },
  { path: '/data-quality/gleif', component: GleifDQView },
  { path: '/data-quality/edgar', component: EdgarDQView },
  { path: '/data-quality/esef', component: EsefDQView },
  { path: '/data-quality/lobbying', component: LobbyingDQView },
  { path: '/data-quality/trade-edges', component: TradeEdgesDQView },
  { path: '/data-quality/dedup', component: DedupDQView },
  { path: '/data-quality/sanctions', component: SanctionsDQView },
  { path: '/data-quality/firds', component: FirdsDQView },
  { path: '/data-quality/cdp', component: CdpDQView },
  { path: '/data-quality/nuts', component: NutsDQView },
  { path: '/data-quality/eu-knowledge-graph', component: EuKnowledgeGraphDQView },
  { path: '/data-quality/connectedness', component: ConnectednessDQView },
  { path: '/data-quality/triples', component: TriplesDQView },
  { path: '/data-quality/openfigi', component: OpenFigiDQView },
  { path: '/data-quality/prices', component: PricesDQView },
  { path: '/data-quality/etl-runs', component: EtlRunsDQView },
  { path: '/admin/data-quality/:page*', redirect: (to) => `/data-quality/${to.params.page || ''}` },

  // Auth
  { path: '/login', component: LoginView },
  { path: '/verify-email', component: VerifyEmailView },
  { path: '/forgot-password', component: ForgotPasswordView },
  { path: '/reset-password', component: ResetPasswordView },

  // Legal
  { path: '/privacy', component: PrivacyView },

  // Donations — public

  // SPARQL — public graph query surface
  { path: '/sparql', component: SparqlView },

  // The geographic explorer is retired: Data Studio plots the same
  // aggregates, and more, so old links go there.
  { path: '/geo', redirect: '/studio' },
  { path: '/search', component: SearchView },
  // Structured answers: the search bar's questions, answered and kept
  // (community-api src/ask/answers.py). /answers/<uuid> is permanent.
  // Where the browser extension and the phone's share sheet send selected text.
  { path: '/ask', component: AskView },
  { path: '/answers', component: AnswersView },
  { path: '/answers/:id', component: AnswerView },

  // User
  { path: '/activity', component: ActivityView },
  { path: '/ai-usage', component: AIUsageView },
  { path: '/account', component: AccountView },
  { path: '/studio', component: StudioHomeView },
  { path: '/studio/p/:projectId', component: StudioProjectView },
  { path: '/studio/p/:projectId/plot', component: StudioPlotView },
  { path: '/studio/p/:projectId/plot/:plotId', component: StudioPlotView },
  { path: '/studio/p/:projectId/q/:queryId', component: StudioQueryView },

  // Issues
  { path: '/issues', component: IssuesView },
  { path: '/issues/:id', component: IssueDetailView },

  // Map — interactive map of the curated Eurostat datasets
  // (renamed from /atlas; old path redirects above).
  { path: '/map', component: AtlasView },

  // Spending — search the procurement graph + country-scoped
  // "of interest" lists (renamed from /public-spending).
  { path: '/spending', component: PublicSpendingView },

  // Petitions — first-class civic data, peer of data stories.
  { path: '/petitions', component: PetitionsView },
  { path: '/petitions/:id', component: PetitionDetailView },

  // The European Parliament: the whole of it (seats, members, votes) and its
  // plenary's debates, and who speaks in them.
  { path: '/parliament', component: ParliamentView },
  { path: '/debates', component: DebatesView },
  { path: '/debates/:id', component: DebateView },
  { path: '/politician/:id', component: PoliticianView },

  // Data stories — canonical paths. Legacy /reports* paths redirect
  // for one release so external links and bookmarks keep working.
  { path: '/my-stories', component: MyReportsView },
  { path: '/users/:id', component: UserProfileView },
  { path: '/investigations', component: InvestigationsView },
  { path: '/investigations/:id', component: InvestigationDetailView },
  { path: '/dossiers/:id', component: DossierView },
  { path: '/stories', redirect: '/my-stories' },
  { path: '/stories/:id', component: ReportView },
  { path: '/stories/:id/edit', component: ReportEditorView },
  { path: '/stories/:id/reviews/:reviewId', component: ReviewView },
  { path: '/my-reviews', component: MyReviewsView },
  { path: '/my-reports', redirect: '/my-stories' },
  { path: '/reports', redirect: '/my-stories' },
  { path: '/reports/:id', redirect: (to) => `/stories/${to.params.id}` },
  { path: '/reports/:id/edit', redirect: (to) => `/stories/${to.params.id}/edit` },

  // Entity pages: one URL per company, public body and investment fund,
  // with everything known about it on the page (EntityProfileView). What
  // search results link to and what the sitemap shards advertise. The old
  // per-tab URLs (/company/<id>/ownership) redirect to the section that
  // took the tab's place (#ownership).
  { path: '/company/:gmr_id', component: EntityProfileView, meta: { entityKind: 'company' } },
  { path: '/company/:gmr_id/:view', redirect: sectionRedirect('/company', 'gmr_id') },
  { path: '/authority/:authority_id', component: EntityProfileView, meta: { entityKind: 'authority' } },
  { path: '/authority/:authority_id/:view', redirect: sectionRedirect('/authority', 'authority_id') },
  { path: '/fund/:gmr_id', component: EntityProfileView, meta: { entityKind: 'fund' } },
  // A trading venue by its MIC, a legal act by its CELEX number, an entry
  // of the EU sanctions list by its id: pages for what the graph links to
  // and nothing showed before.
  { path: '/venue/:mic', component: VenueView },
  { path: '/act/:celex', component: LegalActView },
  { path: '/sanction/:id', component: SanctionView },
  // Pre-eForms contracts are stored under their Official Journal reference
  // ("2019/S 200-484950"); their pages live under the publication number
  // ("484950-2019"), which carries no slash. A link built from the
  // reference, encoded or not, still lands on the page.
  {
    path: '/contract/:noticeId',
    component: ContractDetailView,
    beforeEnter: (to) => (isOjsReference(to.params.noticeId) ? contractPath(to.params.noticeId) : true),
  },
  {
    path: '/contract/:year([0-9]{4})/:issue(S[^/]*)',
    redirect: (to) => contractPath(`${to.params.year}/${to.params.issue}`),
  },

  // Lobbyist — the EU Transparency Register entry, keyed on
  // disclosure_id because that is the only identifier these records
  // carry (they have no gmr_id). Only ~1 in 5 registrants resolves to
  // a company, so this is the destination for the other four.
  { path: '/lobbyist/:disclosureId', component: LobbyistView },
  // A person a national company register names (Zucman Z2): their board
  // seats and shareholdings. Keyed by the person's gmr_id.
  { path: '/person/:gmrId', component: PersonView },

  // Countries and their goods trade (Eurostat Comext). Keyed on alpha-3,
  // the graph's country code. Member states are read from their own customs
  // declarations; any other country is the mirror of what members declared.
  { path: '/countries', component: CountriesView },
  { path: '/country/:code/:view?', component: CountryView },

  // An EU cohesion grant (a Kohesio project), keyed on its disclosure_id —
  // the project's Kohesio id. Grants had no page of their own before
  // discussions needed somewhere to live.
  { path: '/grant/:id', component: GrantView },

  // Discussions anywhere on the site, and the ones a reader follows.
  { path: '/discussions', component: DiscussionsIndexView },
  // One discussion, on whichever entity it was started.
  { path: '/discussions/:id', component: DiscussionView },
  // A ticker: its company's page, once the ticker is resolved (HomeView).
  { path: '/c/:ticker', component: HomeView },
  { path: '/c/:ticker/:view', redirect: (to) => ({ path: `/c/${encodeURIComponent(to.params.ticker)}`, hash: sectionOf('', '', to.params.view).hash }) },

  // 404 — must be last
  { path: '/:pathMatch(.*)*', name: 'not-found', component: NotFoundView },
]

// Auth-gate predicate lives in src/router/authGate.js so unit tests
// can exercise it without dragging the full Vue/component graph in.

/**
 * Build a router.  On the server we use an in-memory history so we can
 * `router.push(url)` without touching the DOM; on the client we use
 * web history for proper back/forward behaviour.
 */
export function createDargleRouter(ssr = false) {
  const router = createRouter({
    history: ssr ? createMemoryHistory() : createWebHistory(),
    routes: ROUTES,
    scrollBehavior,
  })

  router.beforeEach((to) => {
    // localStorage doesn't exist during SSR — skip the guard on the
    // server and let the client redirect after hydration if needed.
    if (typeof localStorage === 'undefined') return
    if (requiresAuth(to.path) && !isAuthed.value) return '/login'
  })

  return router
}

/**
 * Build a Vue app.  Used on the client with ``ssr=false`` for standalone
 * mount, and with ``ssr=true`` for hydration after SSR.
 */
export function createDargleApp(ssr = false) {
  const app = ssr ? createSSRApp(App) : createCSRApp(App)
  const router = createDargleRouter(ssr)
  const i18n = createDargleI18n()
  app.use(router)
  app.use(i18n)
  // `i18n` is returned whole for main.js to hand to useLang's init():
  // `globalProperties.$i18n` is a wrapper that only exposes the
  // read-only display props (locale, t, n, d), not setLocaleMessage /
  // global, which are what activateLocale needs.
  return { app, router, i18n }
}
