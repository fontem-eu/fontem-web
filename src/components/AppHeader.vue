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
import { useSidebar } from '../composables/useSidebar.js'
import { isAuthed } from '../api/session.js'
import { noteMilestone } from '../composables/useOnboarding.js'

const router = useRouter()
const route = useRoute()
const { toggleMobile, toggleCollapsed, mobileOpen } = useSidebar()

/* Login has no search; the Spending tab has its own centered search
 * card so the header search is redundant there. */
const showSearch = computed(() => route.path !== '/login' && route.path !== '/spending')
const hasNav = computed(() => route.path !== '/login')
// Same test ProfileMenu uses: never on the server, where there is no session.
const authed = computed(() => typeof localStorage !== 'undefined' && isAuthed.value)

// The mark IS the menu control. Below the desktop breakpoint (the rail
// is persistent from 900px up) a click opens the mobile drawer; above
// it, a click collapses/expands the persistent rail. On /login there's
// no nav, so the mark just goes home.
function onBrandClick() {
  if (!hasNav.value) { router.push('/'); return }
  const mm = typeof globalThis !== 'undefined' && globalThis.matchMedia
  const wide = typeof mm === 'function' && mm('(min-width: 900px)').matches
  if (wide) toggleCollapsed()
  else toggleMobile()
}

function onTickerSelect(symbol) {
  noteMilestone('searched')
  const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-/i.test(symbol)
  const currentView = route.params.view
  const view = isUuid ? 'profile' : (currentView || 'summary')
  router.push('/c/' + symbol + '/' + view)
}
</script>

<template>
  <header class="app-header" data-testid="app-header">
    <button
      type="button"
      class="header-brand"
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

    <div class="header-right" :class="{ 'header-right--visitor': !authed }">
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

/* The mark is the menu control. It reads as a button — a soft hover
   plate + a clear keyboard focus ring — because a logo that also opens
   the menu isn't a convention users assume; the affordance has to be
   explicit. Present on every breakpoint (mobile: opens the drawer;
   desktop: collapses the persistent rail). */
.header-brand {
  display: inline-flex; align-items: center; justify-content: center;
  width: 2.4rem; height: 2.4rem; flex-shrink: 0; padding: 0;
  border: 0; background: transparent; cursor: pointer; border-radius: 9px;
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
.header-right { display: flex; align-items: center; gap: 0.5rem; flex-shrink: 0; margin-left: auto; }
/* A visitor's three icons sit closer on a phone, giving the search box
   the width. Measured 2026-12-05 at 412px: 226px in every language, where
   the written-out Log in left 206px in English and 150px in Portuguese. */
@media (max-width: 899px) { .header-right--visitor { gap: 0.25rem; } }

/* The header gear is desktop-only, at the same 900px breakpoint where
   the rail stops being a drawer.
   Why: at 412px the bar had ~6px of slack. Adding the gear (32px + a
   10px gap) took the search input from 206px to 167px, under the 200px
   minimum responsive.spec.js enforces — a genuinely unusable search box
   on a phone, not just a failing assertion. On a phone the same
   preferences are on /account, which the drawer's account row opens
   ("Log in · Settings" when signed out). */
@media (max-width: 899px) {
  .header-settings { display: none; }
}
</style>
