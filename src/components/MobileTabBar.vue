<script setup>
/**
 * The phone's bottom bar: Home, Spending, Countries, Take part, More.
 *
 * Why (2026-12-05): on a phone the menu sat behind the logo, with nothing
 * to say the logo opened anything, and the assistant's floating button
 * covered the text of every page. The places a visitor comes for are now
 * under the thumb.
 *
 * Take part replaced Ask (2026-12-09). The header's bar already answers a
 * question typed into it, so a tab that opened a second way of asking was
 * the same door twice. Taking part is the thing a visitor had no door to:
 * petitions now, more ways to act later, under the one tab. Signed in, the
 * assistant's conversations are in the menu (More).
 *
 * Search is not a tab: the header's bar is on every page already.
 * More opens the drawer (AppSidebar), which still holds everything else.
 * Shown below the rail's breakpoint (900px) only; above it the rail is
 * the menu.
 */
import { computed } from 'vue'
import { useRoute } from 'vue-router'
import { useSidebar } from '../composables/useSidebar.js'
import { useAssistantOpen } from '../composables/useAssistantOpen.js'
import RailIcon from './RailIcon.vue'

const route = useRoute()
const { mobileOpen, toggleMobile, closeMobile } = useSidebar()
const { open: assistantOpen, closeAssistant } = useAssistantOpen()

const TABS = [
  { key: 'home', path: '/', icon: 'home', label: 'nav.home' },
  { key: 'spending', path: '/spending', icon: 'spending', label: 'nav.spending' },
  { key: 'countries', path: '/countries', icon: 'globe', label: 'nav.countries' },
  { key: 'take-part', path: '/petitions', icon: 'takepart', label: 'nav.take_part' },
]

// A country page is under Countries; a company or a contract is what
// Spending leads to; a petition is a way to take part, and what Parliament
// debates is listed under the petitions.
const UNDER = {
  countries: ['/countries', '/country/'],
  spending: ['/spending', '/company/', '/authority/', '/contract/', '/search'],
  'take-part': ['/petitions', '/parliament', '/debates', '/politician/'],
}

const current = computed(() => {
  if (mobileOpen.value || assistantOpen.value) return null
  const p = route.path
  if (p === '/') return 'home'
  return Object.keys(UNDER).find((k) => UNDER[k].some((prefix) => p.startsWith(prefix))) || null
})

// A tab closes whatever is over the page: the drawer, and the assistant
// when the menu opened it. Going somewhere means leaving them.
function go() {
  closeMobile()
  closeAssistant()
}
function more() {
  closeAssistant()
  toggleMobile()
}
</script>

<template>
  <nav class="tabbar" data-testid="tab-bar" :aria-label="$t('nav.tabs')">
    <router-link
      v-for="tab in TABS"
      :key="tab.key"
      :to="tab.path"
      class="tab"
      :class="{ active: current === tab.key }"
      :aria-current="current === tab.key ? 'page' : null"
      :data-testid="`tab-${tab.key}`"
      @click="go"
    >
      <span class="tab-icon"><RailIcon :name="tab.icon" /></span>
      <span class="tab-label">{{ $t(tab.label) }}</span>
    </router-link>
    <button
      type="button"
      class="tab"
      :class="{ active: mobileOpen }"
      :aria-expanded="mobileOpen ? 'true' : 'false'"
      data-testid="tab-more"
      @click="more"
    >
      <span class="tab-icon"><RailIcon name="menu" /></span>
      <span class="tab-label">{{ $t('nav.more') }}</span>
    </button>
  </nav>
</template>

<style scoped>
.tabbar {
  display: none;
}
@media (max-width: 899px) {
  .tabbar {
    position: fixed;
    left: 0;
    right: 0;
    bottom: 0;
    /* Over the drawer (74) and its scrim (72), which on a phone cover the
       header (70), so More can close what it opened; under the assistant's
       panel and backdrop (99+), the cookie banner (1000) and the toasts. */
    z-index: 76;
    display: grid;
    grid-template-columns: repeat(5, 1fr);
    height: calc(var(--tabbar-h) + var(--safe-bottom, 0px));
    padding-bottom: var(--safe-bottom, 0px);
    background: var(--bezel);
    border-top: 1px solid var(--bezel-border);
    box-shadow: 0 -2px 10px rgba(0, 0, 0, 0.06);
  }
}
.tab {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 0.15rem;
  min-width: 0;
  padding: 0.3rem 0.15rem 0.25rem;
  border: 0;
  background: transparent;
  color: var(--text-muted, var(--text));
  font: inherit;
  font-size: 0.68rem;
  line-height: 1.1;
  text-decoration: none;
  cursor: pointer;
  -webkit-tap-highlight-color: transparent;
}
.tab-icon {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  padding: 0.18rem 0.95rem;
  border-radius: var(--radius-sm);
  transition: background 0.15s ease;
}
.tab.active .tab-icon {
  background: color-mix(in srgb, var(--accent) 16%, transparent);
}
.tab-label {
  max-width: 100%;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.tab.active {
  color: var(--accent);
  font-weight: 600;
}
.tab:focus-visible {
  outline: 2px solid var(--accent);
  outline-offset: -3px;
  border-radius: var(--radius);
}
</style>
