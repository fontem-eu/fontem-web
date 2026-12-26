<script setup>
/**
 * Starts the guided tours by themselves, once each (src/onboarding/tours.js),
 * and offers the welcome tour to a newcomer who arrived on a shared link.
 * Mounted once, in the shell.
 *
 * A tour waits for three things: the cookie question to be answered (two
 * overlays at once is one too many), the account's record when signed in
 * (so a tour seen on another device is not shown again), and the element
 * it starts on (a page still loading has nothing to point at).
 *
 * A browser driven by automation — the e2e suites, a crawler's headless
 * run — sets navigator.webdriver, and gets no tour and no offer: an overlay
 * over the page would block every click a test makes. The tour tests turn
 * that flag off on purpose.
 */
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRoute, useRouter } from 'vue-router'
import { isAuthed } from '../api/session.js'
import { useToast } from '../composables/useToast.js'
import { markTour, tourSeen, useOnboarding, wireOnboarding } from '../composables/useOnboarding.js'
import { runTour, tourRunning } from '../composables/useTour.js'
import { TOURS, TOUR_IDS, selector } from '../onboarding/tours.js'

const CONSENT_KEY = 'gmr-cookie-consent'
const NO_OFFER = /^\/(login|verify-email|forgot-password|reset-password)(\/|$)/
/** How long a page may take to draw what a tour starts on. */
const READY_TIMEOUT_MS = 8000
/** A beat after it appears, so the tour does not land on a page mid-paint. */
const SETTLE_MS = 600

const { t } = useI18n()
const route = useRoute()
const router = useRouter()
const { state } = useOnboarding()

const mounted = ref(false)
const consented = ref(false)
const automated = ref(false)

function readConsent() {
  try {
    consented.value = !!localStorage.getItem(CONSENT_KEY)
  } catch {
    consented.value = true
  }
}

/** The tour this page should start, if any. */
const due = computed(() => {
  if (!mounted.value || automated.value || !consented.value || tourRunning.value) return null
  const ctx = { path: route.path, authed: isAuthed.value }
  if (ctx.authed && !state.loaded) return null
  return TOUR_IDS.find((id) => TOURS[id].auto(ctx) && !tourSeen(id)) || null
})

const offer = computed(() => mounted.value && !automated.value && consented.value
  && !isAuthed.value && !tourRunning.value && !tourSeen('welcome')
  && route.path !== '/' && !NO_OFFER.test(route.path))

function waitFor(testId, path) {
  return new Promise((resolve) => {
    const started = Date.now()
    const look = () => {
      if (route.path !== path) return resolve(false)
      if (document.querySelector(selector(testId))) return resolve(true)
      if (Date.now() - started > READY_TIMEOUT_MS) return resolve(false)
      setTimeout(look, 200)
    }
    look()
  })
}

let pending = null
watch(due, async (id) => {
  if (!id || pending === id) return
  pending = id
  const path = route.path
  try {
    if (!(await waitFor(TOURS[id].ready, path))) return
    await new Promise((r) => setTimeout(r, SETTLE_MS))
    if (due.value !== id || route.path !== path) return
    await runTour(id, { t, onEnd: (outcome) => markTour(id, outcome) })
  } finally {
    pending = null
  }
})

function takeTour() {
  void router.push('/')
}

function declineTour() {
  markTour('welcome', 'skipped')
}

function onConsent() { readConsent() }

onMounted(() => {
  automated.value = typeof navigator !== 'undefined' && navigator.webdriver === true
  readConsent()
  globalThis.addEventListener('dargle:cookie-consent', onConsent)
  wireOnboarding({ t, toast: useToast() })
  mounted.value = true
})
onBeforeUnmount(() => {
  globalThis.removeEventListener('dargle:cookie-consent', onConsent)
})
</script>

<template>
  <section v-if="offer" class="tour-offer" :aria-label="t('tours.chip')" data-testid="tour-offer">
    <button type="button" class="tour-offer-take" data-testid="tour-offer-take" @click="takeTour">
      {{ t('tours.chip') }}
    </button>
    <button type="button" class="tour-offer-decline" data-testid="tour-offer-decline" @click="declineTour">
      {{ t('tours.chip_dismiss') }}
    </button>
  </section>
</template>

<style scoped>
/* Under the header, centred: bottom-left is the assistant's and
   bottom-right the toasts', and a phone has no room for a third. */
.tour-offer {
  position: fixed;
  top: calc(var(--bezel-h, 3.25rem) + 0.6rem);
  left: 50%;
  transform: translateX(-50%);
  z-index: 40;
  display: flex;
  align-items: center;
  gap: 0.25rem;
  max-width: calc(100vw - 2rem);
  padding: 0.25rem 0.3rem 0.25rem 0.35rem;
  border: 1px solid var(--bezel-border);
  border-radius: var(--radius-sm);
  background: var(--bezel);
  box-shadow: 0 4px 16px rgb(0 0 0 / 0.18);
  font-size: 0.82rem;
}
.tour-offer button {
  border: 0;
  background: transparent;
  color: var(--text);
  cursor: pointer;
  border-radius: var(--radius-sm);
  padding: 0.35rem 0.7rem;
  font: inherit;
}
.tour-offer-take { font-weight: 600; color: var(--accent); white-space: normal; text-align: left; }
.tour-offer-take:hover { background: color-mix(in srgb, var(--accent) 12%, transparent); }
.tour-offer-decline { color: var(--muted); white-space: nowrap; }
.tour-offer-decline:hover { color: var(--text); }
.tour-offer button:focus-visible { outline: 2px solid var(--accent); outline-offset: 1px; }
</style>
