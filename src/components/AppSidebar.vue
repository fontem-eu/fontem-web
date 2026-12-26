<script setup>
/**
 * Collapsible left navigation rail. Desktop: icon rail that expands to
 * icon+label (state persisted). Mobile: off-canvas drawer over a scrim,
 * opened by the bottom bar's More. Account/settings sits at the bottom.
 */
import { computed, onMounted } from 'vue'
import { useRoute } from 'vue-router'
import { useI18n } from 'vue-i18n'
import { isAuthed, currentUser } from '../api/session.js'
import UserAvatar from './UserAvatar.vue'
import MosaicMark from './MosaicMark.vue'
import Wordmark from './Wordmark.vue'
import RailIcon from './RailIcon.vue'
import StudioNav from './StudioNav.vue'
import AnswersNav from './AnswersNav.vue'
import { useSidebar } from '../composables/useSidebar.js'
import { useMyAnswers } from '../composables/useMyAnswers.js'
import { useAssistantOpen } from '../composables/useAssistantOpen.js'

const route = useRoute()
const { t } = useI18n()
const { collapsed, mobileOpen, toggleCollapsed, closeMobile } = useSidebar()
const { openAssistant } = useAssistantOpen()

const authed = computed(() => typeof localStorage !== 'undefined' && isAuthed.value)
// A visitor who has asked has answers of their own to get back to.
const myAnswers = useMyAnswers()
onMounted(() => myAnswers.ensureLoaded())
const showAnswersNav = computed(() => authed.value || myAnswers.items.value.length > 0)
const user = computed(() => currentUser.value)

// Sections (2026-12-05, after comparing the site with a news portal's):
//   read     Home (the front page and the feed), Answers, Petitions, the
//            European Parliament (its seats, members, votes and debates)
//   explore  Spending, Countries, Atlas: where you look things up
//   data     Dashboards, Catalogue: how good the data is, and where it
//            comes from
// then, signed in, Data Studio on its own and the things you contribute.
//
// Spending is back. It had been dropped because the header search covers
// companies and buyers, but a visitor who does not yet know a name to type
// had no way in to public money, the subject the site is about. On a phone
// it is one of the bottom tabs (MobileTabBar).
//
// Home is ONE entry. It was three — Feed, Stories, Briefings — for three
// pages over the same stream; stories-only, briefings-only and a single
// briefing are filters inside the feed now (?show= / ?briefing=).
//
// Studio is a section of its own because it carries its project tree
// with it — always open, not only while you are inside /studio — so
// your projects are one click away from anywhere.
//
// "My briefings" (/briefings) is the SUBSCRIPTION editor — your watches
// and what else there is to subscribe to — so it stays with the other
// things you configure about your own account.
// The rail draws the Data Studio tree on every page, so it shows the
// most recently updated projects rather than all of them (see StudioNav).
const STUDIO_RAIL_LIMIT = 8
// Answers sit with the reading entries: anyone can read the public ones.
// Signed in, your own questions are listed under it like the Studio tree.
const ANSWERS_RAIL_LIMIT = 8

const navGroups = computed(() => {
  const groups = [
    { key: 'read', items: [
      { key: 'feed', label: t('nav.home'), path: '/', icon: 'home' },
      { key: 'answers', label: t('nav.answers'), path: '/answers', icon: 'answers' },
      { key: 'petitions', label: t('nav.petitions'), path: '/petitions', icon: 'petitions' },
      // The Parliament as a whole (2026-12-18): its seats, members, votes and
      // debates; the debates list and a politician's page are under it.
      { key: 'parliament', label: t('nav.parliament'), path: '/parliament', icon: 'parliament' },
    ] },
    { key: 'explore', items: [
      { key: 'spending', label: t('nav.spending'), path: '/spending', icon: 'spending' },
      { key: 'countries', label: t('nav.countries'), path: '/countries', icon: 'globe' },
      { key: 'atlas', label: t('nav.atlas'), path: '/map', icon: 'map' },
    ] },
    { key: 'data', items: [
      { key: 'dashboards', label: t('nav.dashboards'), path: '/data-quality', icon: 'dashboards' },
      { key: 'catalogue', label: t('nav.catalogue'), path: '/catalogue', icon: 'catalogue' },
    ] },
  ]
  if (authed.value) {
    groups.push({ key: 'studio', items: [
      { key: 'studio', label: t('nav.studio'), path: '/studio', icon: 'studio' },
    ] }, { key: 'contribute', items: [
      // Phones only: the bottom bar's Ask tab became Take part
      // (2026-12-09), and the header's bar answers a question but keeps no
      // conversation. Above 900px the assistant has its own button.
      { key: 'assistant', label: t('assist.ai_assistant'), icon: 'assistant', action: openFromMenu, phoneOnly: true },
      { key: 'my-reports', label: t('nav.my_stories'), path: '/my-stories', icon: 'mystories' },
      { key: 'my-reviews', label: t('nav.my_reviews'), path: '/my-reviews', icon: 'mystories' },
      { key: 'my-briefings', label: t('nav.my_briefings'), path: '/briefings', icon: 'stories' },
    ] })
  }
  return groups
})

function openFromMenu() {
  closeMobile()
  openAssistant()
}

/** The pages an entry stands for besides its own: a debate or a politician
 *  is part of the Parliament. */
const ALSO = { '/parliament': ['/debates', '/politician/'] }

function isActive(path) {
  if (path === '/') return route.path === '/'
  return [path, ...(ALSO[path] || [])].some((p) => route.path.startsWith(p))
}
</script>

<template>
  <!-- A button, so the drawer closes from the keyboard as it does on a tap
       beside it; styled as the plain scrim it was. -->
  <button
    v-if="mobileOpen" type="button" class="rail-scrim" data-testid="rail-scrim"
    :aria-label="$t('app.close')" @click="closeMobile"
  />
  <aside
    class="rail"
    :class="{ 'rail--collapsed': collapsed, 'rail--mobile-open': mobileOpen }"
    data-testid="app-sidebar"
  >
    <router-link to="/" class="rail-head" data-testid="rail-home" @click="closeMobile">
      <!-- The mark only when collapsed. Expanded, the header already
           shows it a few pixels above, and repeating it directly beneath
           reads as a mistake rather than as branding. Collapsed there is
           no wordmark, so the mark stays as the thing you click to get
           home. -->
      <MosaicMark v-if="collapsed" :size="30" class="rail-head-mark" />
      <Wordmark v-else size="sm" class="rail-head-wm" />
    </router-link>
    <p v-if="!collapsed" class="rail-tagline" data-testid="rail-tagline">
      {{ $t('wordmark.tagline') }}
    </p>

    <nav class="rail-nav" data-testid="app-nav" :aria-label="$t('nav.menu')">
      <template v-for="(group, gi) in navGroups" :key="group.key">
        <hr v-if="gi > 0" class="rail-sep" aria-hidden="true" >
        <template v-for="item in group.items" :key="item.key">
          <button
            v-if="item.action"
            type="button"
            class="rail-item"
            :class="{ 'rail-item--phone': item.phoneOnly }"
            :data-testid="'nav-' + item.key"
            @click="item.action"
          >
            <RailIcon :name="item.icon" />
            <span class="rail-label">{{ item.label }}</span>
          </button>
          <router-link
            v-else
            :to="item.path"
            class="rail-item"
            :class="{ active: isActive(item.path) }"
            :data-testid="'nav-' + item.key"
            :title="collapsed ? item.label : null"
            @click="closeMobile"
          >
            <RailIcon :name="item.icon" />
            <span class="rail-label">{{ item.label }}</span>
          </router-link>
          <div v-if="item.key === 'studio'" class="rail-studio">
            <StudioNav :limit="STUDIO_RAIL_LIMIT" @navigate="closeMobile" />
          </div>
          <div v-if="item.key === 'answers' && showAnswersNav" class="rail-studio">
            <AnswersNav :limit="ANSWERS_RAIL_LIMIT" @navigate="closeMobile" />
          </div>
        </template>
      </template>
    </nav>

    <div class="rail-bottom">
      <!-- Help sits above the account row for the same reason settings do:
           it is not something you should have to be signed in to find, and
           the account row reads as "Log in" when you are not. -->
      <router-link
        to="/help"
        class="rail-item"
        :class="{ active: isActive('/help') }"
        data-testid="rail-help"
        :title="collapsed ? $t('app_footer.help') : null"
        @click="closeMobile"
      >
        <RailIcon name="help" />
        <span class="rail-label">{{ $t('app_footer.help') }}</span>
      </router-link>

      <router-link
        to="/account"
        class="rail-item rail-account"
        data-testid="rail-account"
        :title="collapsed ? (authed ? (user?.name || user?.email) : $t('nav.log_in_settings')) : null"
        :translate="collapsed && authed && (user?.name || user?.email) ? 'no' : null"
        @click="closeMobile"
      >
        <UserAvatar v-if="authed" :user="user" :size="24" class="rail-avatar" />
        <RailIcon v-else name="account" />
        <!-- Signed out this row says it holds the settings too: /account
             has theme, language and map palette for everyone, and on a
             phone it is where they live (the header gear is desktop-only,
             and the rail no longer carries a Preferences button). -->
        <span class="rail-label" :translate="authed && user?.name ? 'no' : null">{{ authed ? (user?.name || $t('nav.account')) : $t('nav.log_in_settings') }}</span>
      </router-link>

      <button
        type="button"
        class="rail-item rail-collapse-btn"
        data-testid="rail-collapse"
        :aria-label="$t('nav.collapse')"
        @click="toggleCollapsed"
      >
        <RailIcon name="chevron" class="rail-chevron" :class="{ flip: collapsed }" />
        <span class="rail-label">{{ $t('nav.collapse') }}</span>
      </button>
    </div>
  </aside>
</template>

<style scoped>
/* Brand line under the wordmark. Muted on purpose: it orients a
   first-time visitor without competing with the nav. */
.rail-tagline {
  margin: 0.15rem 0 0.6rem;
  padding: 0 0.75rem;
  font-size: 0.7rem;
  line-height: 1.35;
  color: var(--muted);
  text-wrap: balance;
}
.rail-head {
  display: flex; align-items: center; gap: 0.55rem; text-decoration: none;
  padding: 0.55rem 0.7rem; margin-bottom: 0.35rem; border-radius: var(--radius);
  color: var(--text);
}
.rail-head:hover { background: color-mix(in srgb, var(--accent) 10%, transparent); }
.rail-head:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; }
.rail-head-mark { flex: none; }
.rail--collapsed .rail-head { justify-content: center; padding-inline: 0; }

.rail {
  display: flex;
  flex-direction: column;
  width: 15rem;
  flex-shrink: 0;
  background: var(--bezel);
  border-right: 1px solid var(--bezel-border);
  padding: 0.75rem 0.5rem;
  /* Clear the cookie banner. It is `position: fixed; z-index: 1000` along
     the bottom edge, and the rail runs full height, so without this it
     sits on top of the rail's bottom rows — account, settings, collapse.
     On mobile that made the settings gear literally unclickable:
     elementFromPoint at its centre returned the banner, not the button.
     ToastStack and AssistPanel already consume this var; the rail was
     the one full-height surface that never adopted it. */
  padding-bottom: calc(0.75rem + var(--cookie-banner-h, 0px) + var(--safe-bottom, 0px));
  gap: 0.25rem;
  position: sticky;
  top: var(--bezel-h, 3.25rem);
  height: calc(100vh - var(--bezel-h, 3.25rem));
  /* svh is the viewport with the address bar SHOWING — the smallest
     it gets, and a CONSTANT. Sizing to it puts the rail's bottom rows
     on screen before any scrolling, and stops the rail resizing when
     the bar slides away.
     It was --visible-vh, which tracked the bar live: the rail grew as
     you scrolled, which is the gap that opened underneath it and why
     everything shifted. A static height cannot do that. */
  height: calc(100svh - var(--bezel-h, 3.25rem));
  overflow-y: auto;
  transition: width 0.16s ease;
}
.rail--collapsed { width: 3.5rem; }

.rail-nav { display: flex; flex-direction: column; gap: 0.15rem; flex: 1; }
.rail-sep { height: 1px; border: 0; background: var(--bezel-border); margin: 0.45rem 0.35rem; flex: none; }
.rail-bottom { display: flex; flex-direction: column; gap: 0.15rem; border-top: 1px solid var(--bezel-border); padding-top: 0.4rem; margin-top: 0.4rem; }

.rail-item {
  display: flex; align-items: center; gap: 0.7rem;
  padding: 0.55rem 0.6rem; border-radius: var(--radius);
  color: var(--muted); text-decoration: none; font-size: 0.9rem; font-weight: 500;
  white-space: nowrap; border: 0; background: transparent; cursor: pointer; width: 100%;
  transition: background 0.12s, color 0.12s;
}
.rail-item:hover { background: color-mix(in srgb, var(--accent) 12%, transparent); color: var(--text); }
.rail-item.active { background: color-mix(in srgb, var(--accent) 18%, transparent); color: var(--text); font-weight: 600; }
.rail-icon { width: 20px; height: 20px; flex-shrink: 0; }
.rail-avatar { flex-shrink: 0; }
.rail-label { overflow: hidden; text-overflow: ellipsis; }
.rail-chevron { transition: transform 0.16s; }
.rail-chevron.flip { transform: rotate(180deg); }

/* Collapsed (desktop): icons only, labels hidden, centred */
.rail--collapsed .rail-label { display: none; }
.rail--collapsed .rail-studio { display: none; }
.rail--collapsed .rail-item { justify-content: center; gap: 0; padding: 0.55rem; }

.rail-scrim { display: none; }
/* An entry the drawer has and the rail does not: above 900px what it
   opens has a button of its own. */
@media (min-width: 900px) { .rail-item--phone { display: none; } }

/* ── Mobile: off-canvas drawer ─────────────────────────────── */
@media (max-width: 899px) {
  /* A sheet from the left edge, over the header: on a phone the header is
     two rows until the first one scrolls away (AppHeader), so no fixed
     offset under it is right both ways. The sheet starts with the
     wordmark, so the header is not missed while it is open. */
  .rail {
    position: fixed;
    top: 0;
    left: 0;
    height: 100vh;
    /* svh is the viewport with the address bar SHOWING — the smallest
       it gets, and a CONSTANT. Sizing to it puts the rail's bottom rows
       on screen before any scrolling, and stops the rail resizing when
       the bar slides away.
       It was --visible-vh, which tracked the bar live: the rail grew as
       you scrolled, which is the gap that opened underneath it and why
       everything shifted. A static height cannot do that. */
    height: 100svh;
    width: 15rem;
    transform: translateX(-100%);
    transition: transform 0.2s ease;
    z-index: 74;
    box-shadow: 2px 0 12px rgba(0,0,0,0.18);
    /* The drawer ends above the tab bar (MobileTabBar), which stays over
       it so More can close what it opened. */
    padding-bottom: calc(0.75rem + max(var(--cookie-banner-h, 0px), var(--tabbar-h, 0px)) + var(--safe-bottom, 0px));
  }
  .rail--collapsed { width: 15rem; } /* on mobile the drawer always shows labels */
  .rail--collapsed .rail-label { display: inline; }
  .rail--collapsed .rail-studio { display: block; }
  .rail--collapsed .rail-item { justify-content: flex-start; gap: 0.7rem; padding: 0.55rem 0.6rem; }
  .rail--mobile-open { transform: translateX(0); }
  .rail-collapse-btn { display: none; } /* no icon-collapse on mobile */
  .rail-scrim {
    display: block; position: fixed; inset: 0;
    background: rgba(0,0,0,0.4); z-index: 72;
    width: 100%; height: 100%; margin: 0; padding: 0;
    border: 0; border-radius: 0; appearance: none;
  }
}
</style>
