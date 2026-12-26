<script setup>
import { computed, onMounted, watch } from 'vue'
import { useRoute } from 'vue-router'
import { CACHED_VIEWS, viewKey } from './router/cachedViews.js'
import { useTheme } from './composables/useTheme.js'
import { useDocumentMeta } from './composables/useDocumentMeta.js'
import AppHeader from './components/AppHeader.vue'
import AppSidebar from './components/AppSidebar.vue'
import MobileTabBar from './components/MobileTabBar.vue'
import { useSidebar } from './composables/useSidebar.js'
import { useVisibleViewportHeight } from './composables/useVisibleViewportHeight.js'
import AppFooter from './components/AppFooter.vue'
import VerifyEmailBanner from './components/VerifyEmailBanner.vue'
import CookieConsentBanner from './components/CookieConsentBanner.vue'
import AssistPanel from './components/AssistPanel.vue'
import ToastStack from './components/ToastStack.vue'
import OnboardingHost from './components/OnboardingHost.vue'
import { rateLimited } from './api/_retry.js'
import I18nPluralProbe from './components/I18nPluralProbe.vue'
import { startLive } from './composables/useLive.js'
import { useI18n } from 'vue-i18n'
import { sessionEnded } from './api/session.js'
import { useToast } from './composables/useToast.js'
const { init: initTheme } = useTheme()
// The UI language is settled in main.js, before the app mounts — not
// here: a parent's onMounted runs after its children's, so every page
// had already sent its first requests without a language.
onMounted(() => {
  initTheme()
  // One live stream per tab, while signed in: Data Studio, stories and the
  // bell hear of changes without a reload. See composables/useLive.js.
  startLive()
})

// Per-route document.title + meta description, reactive to locale switch.
useDocumentMeta()

// A session that ends on its own (expired, or revoked) is said once, and stays
// until dismissed: without it the next request just goes out signed out.
const { t } = useI18n()
const toast = useToast()
watch(sessionEnded, (ended) => {
  if (ended) toast.info(t('login.session_ended'), { durationMs: 0 })
})

const route = useRoute()
// Footer is visible everywhere except the login page (where it would
// displace the form and add link noise during sign-in).
const showFooter = computed(() => route.path !== '/login')
const showSidebar = computed(() => route.path !== '/login')
// Hidden on /login only: an assistant that can navigate the app is no use
// to someone who cannot yet get into it, and the panel's own requests need
// a token anyway.
const showAssistant = computed(() => route.path !== '/login')
const { collapsed } = useSidebar()

// Publishes --visible-vh for the whole app. Only the assistant's own
// full-height panel uses it now — the rail and the toggle moved to static
// svh/lvh units, because anything that tracks the address bar live moves
// on every scroll. The shell is still where a document-level variable
// belongs.
useVisibleViewportHeight()
</script>

<template>
  <div class="min-h-screen app-shell" :class="{ 'shell-has-rail': showSidebar, 'shell-rail-collapsed': collapsed }" style="background: var(--bg)">
    <!-- Skip-link: first focusable element on every page.  Hidden until
         keyboard focus lands on it.  Pressing Enter jumps past the
         header + nav straight to the page's main content — the single
         biggest keyboard-a11y win for an SPA with a persistent nav. -->
    <a href="#main" class="skip-link" data-testid="skip-to-main">{{ $t('app.skip_to_main_content') }}</a>
    <AppHeader />
    <VerifyEmailBanner />
    <I18nPluralProbe />
    <div class="app-body">
      <AppSidebar v-if="showSidebar" />
      <div class="app-content">
        <main id="main" tabindex="-1">
          <router-view v-slot="{ Component, route: viewRoute }">
            <!-- Only the kept-alive feeds are keyed by path; every other
                 view keeps its instance across its own paths. Why both
                 halves matter is written on viewKey. -->
            <KeepAlive :include="CACHED_VIEWS">
              <component :is="Component" :key="viewKey(Component, viewRoute)" />
            </KeepAlive>
          </router-view>
        </main>
        <AppFooter v-if="showFooter" />
      </div>
    </div>
    <!-- On a phone, the menu: Home, Spending, Countries, Take part, More.
         Where the rail is (900px and up) it is not drawn. -->
    <MobileTabBar v-if="showSidebar" />
    <CookieConsentBanner />
    <ToastStack />
    <!-- Guided tours and the "New here?" offer; see OnboardingHost.vue. -->
    <OnboardingHost />
    <!-- The platform rate-limits its own API per client IP. When a burst
         trips it, the retry wrapper absorbs the 429 — this note is the
         only sign it happened, instead of a silently empty widget. -->
    <div
      v-if="rateLimited"
      class="rate-limited-note"
      role="status"
      data-testid="rate-limited-note"
    >
      {{ $t('app.rate_limited_retrying') }}
    </div>
    <!-- The assistant is part of the shell, not of any one page. It was
         mounted inside ReportEditorView, so it existed only while you were
         editing an article — the one moment you least need help finding
         your way around. It teleports to <body> and owns its own toggle,
         so the shell renders it once; editing surfaces publish their state
         through useAssistantContext rather than passing props down. -->
    <AssistPanel v-if="showAssistant" />
  </div>
</template>

<style>
.rate-limited-note {
  position: fixed;
  bottom: var(--tabbar-h, 0px);
  left: 0;
  right: 0;
  z-index: 60;
  padding: 6px 16px;
  font-size: 0.8rem;
  text-align: center;
  color: #7f1d1d;
  background: #fee2e2;
  border-top: 1px solid #fca5a5;
}
.dark .rate-limited-note {
  color: #fecaca;
  background: #450a0a;
  border-top-color: #7f1d1d;
}

.app-shell {
  display: flex;
  flex-direction: column;
  min-height: 100vh;
  --bezel-h: 3.25rem;
}
/* The phone's tab bar (MobileTabBar) is fixed over the bottom of the
   page: the content ends above it, and so do the other things that sit
   on the bottom edge (toasts, the rate-limit note, the assistant). */
:root { --tabbar-h: 0px; }
@media (max-width: 899px) {
  :root:has(.app-shell.shell-has-rail) { --tabbar-h: 3.5rem; }
  /* The header is two rows on a phone, the bar under the name (AppHeader):
     its height before the first row scrolls away. */
  .app-shell.shell-has-rail { --bezel-h: 6.6rem; }
  .app-shell.shell-has-rail .app-content { padding-bottom: calc(var(--tabbar-h) + var(--safe-bottom, 0px)); }
}
@media (min-width: 900px) {
  .app-shell.shell-has-rail { --rail-w: 15rem; }
  .app-shell.shell-has-rail.shell-rail-collapsed { --rail-w: 3.5rem; }
}
.app-body { display: flex; align-items: stretch; flex: 1 0 auto; min-height: 0; }
.app-content { flex: 1 1 auto; min-width: 0; display: flex; flex-direction: column; }
.app-content > main { flex: 1 0 auto; }
.app-content > .app-footer { margin-top: auto; }

/* Focusable main — when the skip-link is used, #main receives focus.
   We don't want a default focus ring on a container, so suppress it
   only on the landmark itself (still visible on children). */
main#main:focus { outline: none; }

/* Skip-link — off-screen by default, visible on keyboard focus.
   Styled for contrast in both themes via theme tokens. */
.skip-link {
  position: absolute;
  top: 0;
  left: 0;
  padding: 0.5rem 1rem;
  background: var(--accent);
  color: var(--on-accent);
  font-weight: 600;
  font-size: 0.9rem;
  border-radius: 0 0 4px 0;
  text-decoration: none;
  transform: translateY(-110%);
  transition: transform 0.15s;
  z-index: 100;
}
.skip-link:focus {
  transform: translateY(0);
  outline: 2px solid var(--text);
  outline-offset: 2px;
}
</style>
