<script setup>
import { computed } from 'vue'
import { useRouter, useRoute } from 'vue-router'
import TickerSearch from './TickerSearch.vue'
import ProfileMenu from './ProfileMenu.vue'
import SettingsMenu from './SettingsMenu.vue'
import LanguageMenu from './LanguageMenu.vue'
import ThemeToggle from './ThemeToggle.vue'
import NotificationBell from './NotificationBell.vue'
import MosaicMark from './MosaicMark.vue'
import Wordmark from './Wordmark.vue'
import { useSidebar } from '../composables/useSidebar.js'
import { isAuthed } from '../api/session.js'
import { noteMilestone } from '../composables/useOnboarding.js'

const router = useRouter()
const route = useRoute()
const { toggleMobile, toggleCollapsed, mobileOpen } = useSidebar()

/* Login has no search; every other page has the header's. */
const showSearch = computed(() => route.path !== '/login')
const hasNav = computed(() => route.path !== '/login')
// Same test ProfileMenu uses: never on the server, where there is no session.
const authed = computed(() => typeof localStorage !== 'undefined' && isAuthed.value)

// From 900px up the mark is the rail's control: a click collapses or
// expands it. Below that the header shows the mark and the name as a link
// home instead (.header-home), the way a phone reader expects a logo to
// work: the bottom bar's More is the menu now (2026-12-09). The narrow
// branch here only answers a click the CSS no longer offers. On /login
// there's no nav, so the mark just goes home.
function onBrandClick() {
  if (!hasNav.value) { void router.push('/'); return }
  const mm = typeof globalThis !== 'undefined' && globalThis.matchMedia
  const wide = typeof mm === 'function' && mm('(min-width: 900px)').matches
  if (wide) toggleCollapsed()
  else toggleMobile()
}

/** A picked result opens the entity's page: an id its page directly (the page
 *  sorts out company, public body or fund), a ticker its company's page by
 *  way of /c/<ticker>, on the figures. One page per entity since #1005. */
function onTickerSelect(symbol) {
  noteMilestone('searched')
  const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-/i.test(symbol)
  void router.push(isUuid ? `/company/${encodeURIComponent(symbol)}` : `/c/${encodeURIComponent(symbol)}`)
}
</script>

<template>
  <header class="app-header" :class="{ 'app-header--ask-row': showSearch }" data-testid="app-header">
    <!-- Below 900px: the mark and the name, home. -->
    <router-link
      v-if="hasNav"
      to="/"
      class="header-home"
      data-testid="header-home"
      :aria-label="$t('wordmark.name')"
    >
      <MosaicMark :size="28" />
      <Wordmark size="sm" />
    </router-link>
    <button
      type="button"
      class="header-brand"
      :class="{ 'header-brand--rail': hasNav }"
      data-testid="nav-toggle"
      :aria-label="hasNav ? $t('nav.menu') : $t('wordmark.name')"
      :aria-expanded="hasNav ? String(mobileOpen) : undefined"
      @click="onBrandClick"
    >
      <MosaicMark :size="30" />
    </button>
    <h1 class="header-title">{{ $t('wordmark.name') }}</h1>

    <div v-if="showSearch" class="header-search" data-testid="header-search">
      <TickerSearch :compact="true" @select="onTickerSelect" />
    </div>

    <div class="header-right">
      <!-- A signed-out visitor: the globe, the theme switch and log in,
           on every width (log in is a door icon below the rail
           breakpoint). A reader who opened the site in the wrong language
           did not find the way to change it (2026-12-05); the gear held
           it, and only on desktop. -->
      <template v-if="!authed">
        <LanguageMenu />
        <ThemeToggle class="header-icon-button" data-testid="header-theme" />
      </template>
      <!-- Signed in: the gear before identity. Hidden below the rail
           breakpoint — see .header-settings. -->
      <div v-else class="header-settings">
        <SettingsMenu placement="header" />
      </div>
      <!-- Signed-in only, and on every width: unlike the gear, a reply is
           not something a phone user can go and look for elsewhere. -->
      <NotificationBell v-if="authed && hasNav" />
      <ProfileMenu />
    </div>
  </header>
</template>

<style scoped>
.app-header {
  position: sticky;
  top: 0;
  z-index: 70;
  height: 3.25rem;
  display: flex;
  align-items: center;
  gap: 0.6rem;
  padding: 0 0.75rem;
  background: var(--bezel);
  border-bottom: 1px solid var(--bezel-border);
}
@media (min-width: 640px) { .app-header { padding: 0 1rem; gap: 0.9rem; } }

/* The mark is the rail's control from 900px up. It reads as a button — a
   soft hover plate + a clear keyboard focus ring — because a logo that
   also works the menu isn't a convention users assume; the affordance has
   to be explicit. Below 900px it gives way to .header-home. */
.header-brand {
  display: inline-flex; align-items: center; justify-content: center;
  width: 2.4rem; height: 2.4rem; flex-shrink: 0; padding: 0;
  border: 0; background: transparent; cursor: pointer; border-radius: var(--radius);
  transition: background 120ms ease;
}
.header-brand:hover { background: color-mix(in srgb, var(--accent) 12%, transparent); }
.header-brand:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; }
.header-brand :deep(.mosaic-mark) { transition: transform 140ms ease; }
.header-brand:hover :deep(.mosaic-mark) { transform: rotate(8deg); }
@media (prefers-reduced-motion: reduce) {
  .header-brand :deep(.mosaic-mark) { transition: none; }
  .header-brand:hover :deep(.mosaic-mark) { transform: none; }
}
/* The wordmark still exists for SEO + screen readers, but the name now
   lives inside the menu (rail head), not the top bar. */
.header-title {
  position: absolute; width: 1px; height: 1px; padding: 0; margin: -1px;
  overflow: hidden; clip: rect(0 0 0 0); white-space: nowrap; border: 0;
}
.header-search { flex: 1; min-width: 0; max-width: 36rem; }
/* Desktop (persistent rail from 900px): centre the search in the bar,
   independent of the brand/profile widths on either side. */
@media (min-width: 900px) {
  .app-header { position: relative; }
  .header-search {
    position: absolute; left: 50%; transform: translateX(-50%);
    flex: none; width: min(36rem, 46vw);
  }
}

.header-home { display: none; }

/* A phone (2026-12-09): two rows. The first has the mark and the name,
   home, and the visitor's icons; the second is the bar, the whole width
   of the screen. The bar is where a reader asks (the bottom bar's Ask tab
   is gone), so it gets the room: it was ~226px between the mark and three
   icons, and said only "Ask anything". At 390px the whole placeholder now
   fits in English (TickerSearch measures it), with ~3px to spare: the
   side paddings here and in .gmr-input are that tight on purpose.
   Sticky with a negative top: the first row scrolls away with the page
   and the bar stays at the top. The bar's row has the same padding above
   and below it, so once pinned the pill sits in an even band: the space
   above it had been the first row's, and scrolled away with it, leaving
   the pill against the top of the screen (owner, 2026-12-09). Every
   height is fixed so App.vue's --bezel-h (6.6rem below 900px) is the
   header's height before any scrolling. */
@media (max-width: 899px) {
  .app-header--ask-row {
    --header-row1: 2.75rem;
    --header-pad: 0.6rem;
    top: calc(-1 * var(--header-row1));
    height: auto;
    display: grid;
    grid-template-columns: minmax(0, 1fr) auto;
    grid-template-areas: "home right" "search search";
    gap: 0 0.5rem;
    padding: 0 0.6rem var(--header-pad);
  }
  .app-header--ask-row .header-brand--rail { display: none; }
  .app-header--ask-row .header-home {
    grid-area: home;
    justify-self: start;
    display: inline-flex;
    align-items: center;
    gap: 0.45rem;
    height: var(--header-row1);
    padding: 0 0.35rem 0 0.1rem;
    border-radius: var(--radius);
    color: var(--text);
    text-decoration: none;
  }
  .app-header--ask-row .header-home:focus-visible { outline: 2px solid var(--accent); outline-offset: -2px; }
  .app-header--ask-row .header-right { grid-area: right; height: var(--header-row1); }
  .app-header--ask-row .header-search { grid-area: search; max-width: none; padding-top: var(--header-pad); }
}

/* The bar itself: a pill on the bezel, in both layouts. */
.header-search :deep(.gmr-input) { height: 2.65rem; }
@media (min-width: 900px) {
  .header-search :deep(.gmr-input) { height: 2.4rem; }
}

.header-right { display: flex; align-items: center; gap: 0.35rem; flex-shrink: 0; margin-left: auto; }

/* The icons on the right are one quiet set on every width: round, no
   frame, a wash on hover. They were four bordered squares of two sizes
   (2026-12-09). The rules live here, not in each component, because the
   look is the header's: LanguageMenu, ThemeToggle, NotificationBell,
   SettingsMenu and the phone's log-in door are drawn only in this bar. */
.header-right :deep(.header-icon-button),
.header-right :deep(.bell-trigger),
.header-right :deep(.settings-trigger) {
  box-sizing: border-box;
  width: 2.25rem;
  height: 2.25rem;
  padding: 0;
  border-color: transparent;
  border-radius: var(--radius-sm);
  color: var(--text);
}
.header-right :deep(.header-icon-button:hover),
.header-right :deep(.bell-trigger:hover),
.header-right :deep(.settings-trigger:hover) {
  border-color: transparent;
  background: color-mix(in srgb, var(--accent) 12%, transparent);
  color: var(--accent);
}
@media (max-width: 899px) {
  .header-right :deep(.profile-login) {
    width: 2.25rem;
    height: 2.25rem;
    border-color: transparent;
    border-radius: var(--radius-sm);
  }
  .header-right :deep(.profile-login:hover) {
    background: color-mix(in srgb, var(--accent) 12%, transparent);
  }
}

/* The header gear is desktop-only, at the same 900px breakpoint where
   the rail stops being a drawer. It was hidden because at 412px it took
   the search box under the 200px responsive.spec.js enforces; the bar has
   its own row now, but the same preferences are on /account, which the
   drawer's account row opens ("Log in · Settings" when signed out). */
@media (max-width: 899px) {
  .header-settings { display: none; }
}
</style>
