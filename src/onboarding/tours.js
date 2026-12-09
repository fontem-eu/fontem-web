/**
 * The guided tours: what each one points at, and where it starts by itself.
 *
 * Each step names the element it highlights by data-testid, and the locale
 * keys of its words (tours.<tour>.<key>_title / _body). A step with no
 * element is a centred card. `only` keeps a step to one side of the 900px
 * breakpoint, where the rail turns into a drawer: a phone gets a shorter
 * tour that points at the menu instead of into it.
 *
 * Steps whose element is not on screen when the tour starts are dropped
 * (see visibleSteps), so a tour never highlights nothing. That is also how
 * the story tour picks between the visibility select and the kebab menu it
 * moves into on a phone.
 */

/** Pages a tour must not start on by itself: no shell, or a page with its own. */
const NOT_HERE = /^\/(login|verify-email|forgot-password|reset-password)(\/|$)/
const STORY_EDITOR = /^\/stories\/[^/]+\/edit$/

export const TOURS = {
  // A first visit, signed out. Only on the home page: a visitor arriving on
  // a shared link came for that page, and is offered the tour instead.
  welcome: {
    auto: ({ path, authed }) => !authed && path === '/',
    ready: 'feed',
    steps: [
      { key: 'intro' },
      { el: 'header-search', key: 'search', only: 'wide' },
      // On a phone the header's bar is where one asks: the bottom bar has
      // no Ask tab (MobileTabBar), and the floating button is desktop-only.
      { el: 'header-search', key: 'ask', only: 'narrow' },
      { el: 'feed-filter', key: 'feed', only: 'wide' },
      { el: 'nav-atlas', key: 'atlas', only: 'wide' },
      { el: 'assist-toggle', key: 'assistant', only: 'wide' },
      { el: 'tab-take-part', key: 'take_part', only: 'narrow' },
      { el: 'header-login', key: 'join', only: 'wide' },
      { el: 'tab-more', key: 'menu', only: 'narrow' },
    ],
  },
  // Once per account, on the first page after signing in — including for
  // people who had an account before the tours existed.
  account: {
    auto: ({ path, authed }) => authed && !NOT_HERE.test(path) && !STORY_EDITOR.test(path),
    ready: 'app-header',
    steps: [
      { key: 'intro' },
      { el: 'nav-studio', key: 'studio', only: 'wide' },
      { el: 'nav-my-reports', key: 'stories', only: 'wide' },
      { el: 'notifications-bell', key: 'bell' },
      { el: 'profile-trigger', key: 'profile' },
      { el: 'tab-more', key: 'menu', only: 'narrow' },
    ],
  },
  // The first time someone opens the story editor.
  story: {
    auto: ({ path, authed }) => authed && STORY_EDITOR.test(path),
    ready: 'story-title-input',
    steps: [
      { el: 'story-title-input', key: 'title' },
      { el: 'tb-widget', key: 'data' },
      { el: 'editor-body', key: 'write', only: 'wide' },
      { el: 'visibility-select', key: 'visibility' },
      { el: 'header-kebab', key: 'menu' },
      { el: 'review-story', key: 'review' },
    ],
  },
}

/** The order tours are offered in when more than one could start. */
export const TOUR_IDS = ['welcome', 'account', 'story']

export const WIDE_QUERY = '(min-width: 900px)'

export function selector(testId) {
  return `[data-testid="${testId}"]`
}

function onScreen(el) {
  if (!el) return false
  const r = el.getBoundingClientRect()
  const vw = globalThis.innerWidth || document.documentElement.clientWidth
  return r.width > 0 && r.height > 0 && r.right > 0 && r.left < vw
}

/** The steps of a tour that make sense on this screen, right now. */
export function visibleSteps(tourId, { wide, find = (s) => document.querySelector(s) } = {}) {
  const side = wide ? 'wide' : 'narrow'
  return TOURS[tourId].steps
    .filter((s) => !s.only || s.only === side)
    .filter((s) => !s.el || onScreen(find(selector(s.el))))
}
