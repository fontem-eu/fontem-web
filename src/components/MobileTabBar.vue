<script setup>
/**
 * The phone's bottom bar: Home, Spending, Countries, Ask, More.
 *
 * Why (2026-12-05): on a phone the menu sat behind the logo, with nothing
 * to say the logo opened anything, and the assistant's floating button
 * covered the text of every page. The places a visitor comes for are now
 * under the thumb, and the assistant is one of them.
 *
 * Search is not a tab: the header's search box is on every page already.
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
const { open: assistantOpen, toggleAssistant, closeAssistant } = useAssistantOpen()

const TABS = [
  { key: 'home', path: '/', icon: 'home', label: 'nav.home' },
  { key: 'spending', path: '/spending', icon: 'spending', label: 'nav.spending' },
  { key: 'countries', path: '/countries', icon: 'globe', label: 'nav.countries' },
]

// A country page is under Countries; a company or a contract is what
// Spending leads to.
const UNDER = {
  countries: ['/countries', '/country/'],
  spending: ['/spending', '/company/', '/authority/', '/contract/', '/search'],
}

const current = computed(() => {
  if (mobileOpen.value || assistantOpen.value) return null
  const p = route.path
  if (p === '/') return 'home'
  return Object.keys(UNDER).find((k) => UNDER[k].some((prefix) => p.startsWith(prefix))) || null
})

// A tab closes whatever the bar opened: the drawer and the assistant are
// both over the page, and going somewhere means leaving them.
function go() {
  closeMobile()
  closeAssistant()
}
function ask() {
  closeMobile()
  toggleAssistant()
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
      <RailIcon :name="tab.icon" />
      <span class="tab-label">{{ $t(tab.label) }}</span>
    </router-link>
    <button
      type="button"
      class="tab"
      :class="{ active: assistantOpen }"
      :aria-pressed="assistantOpen ? 'true' : 'false'"
      data-testid="tab-ask"
      @click="ask"
    >
      <RailIcon name="answers" />
      <span class="tab-label">{{ $t('nav.ask') }}</span>
    </button>
    <button
      type="button"
      class="tab"
      :class="{ active: mobileOpen }"
      :aria-expanded="mobileOpen ? 'true' : 'false'"
      data-testid="tab-more"
      @click="more"
    >
      <RailIcon name="menu" />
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
    /* Over the drawer (60) and its scrim (55), so More can close what it
       opened; under the assistant's panel and backdrop (99+), the cookie
       banner (1000) and the toasts. */
    z-index: 65;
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
  border-radius: 6px;
}
</style>
