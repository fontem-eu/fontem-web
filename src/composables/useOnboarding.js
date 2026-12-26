/**
 * What one person has been shown and has done: the guided tours they have
 * been through, and their badges. One copy per tab, wired by
 * OnboardingHost.vue.
 *
 * Signed in, the server is the record (fontem-community-api
 * src/services/achievement_service.py), so a tour seen on the laptop is not
 * offered again on the phone. The browser keeps its own copy too:
 *
 * - tours seen while signed out — the welcome tour above all — which are
 *   handed to the server at the next sign-in;
 * - the two badges only the browser sees earned (a search, the Atlas), for
 *   the same reason;
 * - whether the Getting started card was put away.
 *
 * A tour the browser has a record of is never offered, whatever the server
 * says. That is what lets a test run pre-seed "seen" and get a page with no
 * tour on it.
 *
 * The browser's copy is read on first use, not when the host wires up: a
 * page mounts before the shell's host does, and the Atlas notes its badge
 * from its own onMounted.
 */
import { computed, reactive, watch } from 'vue'
import { isAuthed } from '../api/session.js'
import { endTour, getOnboarding, replayTours, reportAchievement } from '../api/onboarding.js'
import { CLIENT_REPORTED, GETTING_STARTED } from '../onboarding/catalogue.js'
import { onLiveChange, onLiveReset } from './useLive.js'
import { tourRunning } from './useTour.js'

export const STORAGE_KEY = 'dargle-onboarding'

/** Tours a person sees again after someone else signs in on this browser. */
const ACCOUNT_TOURS = ['account', 'story']

const empty = () => ({ tours: {}, earned: [], hidden: false })

const state = reactive({
  /** Signed in: the server's answer has arrived. */
  loaded: false,
  /** code → when it was earned. */
  earned: {},
  /** tour → 'done' | 'skipped'. */
  tours: {},
  /** The browser's own record; see above. Read by local(). */
  local: empty(),
})

let localRead = false
let wired = false
let say = () => {}

/** The browser's record, read from storage the first time it is needed. */
function local() {
  if (!localRead && globalThis.window !== undefined) {
    localRead = true
    try {
      const raw = JSON.parse(localStorage.getItem(STORAGE_KEY) || '{}')
      state.local = {
        tours: raw.tours && typeof raw.tours === 'object' ? raw.tours : {},
        earned: Array.isArray(raw.earned) ? raw.earned.filter((c) => CLIENT_REPORTED.has(c)) : [],
        hidden: raw.hidden === true,
      }
    } catch { /* unreadable or blocked: start empty */ }
  }
  return state.local
}

function saveLocal() {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(local()))
  } catch { /* private mode: this tab still remembers */ }
}

async function load() {
  try {
    const data = await getOnboarding()
    if (!isAuthed.value) return
    state.earned = Object.fromEntries((data.achievements || [])
      .map((a) => [a.code, a.awarded_at || new Date().toISOString()]))
    state.tours = { ...data.tours }
    state.loaded = true
  } catch {
    return
  }
  // What happened here before signing in becomes the account's.
  for (const [tour, status] of Object.entries(local().tours)) {
    if (!state.tours[tour]) {
      state.tours[tour] = status
      endTour(tour, status).catch(() => {})
    }
  }
  for (const code of local().earned) {
    if (!state.earned[code]) {
      state.earned[code] = new Date().toISOString()
      reportAchievement(code)
        .then((res) => { if (res?.new) say(code) })
        .catch(() => {})
    }
  }
  // Handed over: the next account on this browser did not earn them.
  if (local().earned.length) {
    local().earned = []
    saveLocal()
  }
}

function onEarned(code, at) {
  if (state.earned[code]) return
  state.earned[code] = at || new Date().toISOString()
  say(code)
}

/** How long a badge's toast stays up. */
const BADGE_TOAST_MS = 5000

/** Called once, by OnboardingHost, with the words and a way to show a toast. */
export function wireOnboarding({ t, toast }) {
  // A badge earned while a tour is showing — the story tour opens with the
  // story that earned one — would toast under the tour's backdrop, so it
  // waits for the tour to end.
  const waiting = []
  const show = (code) => toast.success(
    t('achievements.unlocked', { badge: t(`achievements.codes.${code}.title`) }),
    { durationMs: BADGE_TOAST_MS })
  say = (code) => (tourRunning.value ? waiting.push(code) : show(code))
  if (wired || globalThis.window === undefined) return
  wired = true
  watch(tourRunning, (running) => {
    if (!running) waiting.splice(0).forEach(show)
  })
  onLiveChange((event) => {
    if (event.entity_type === 'achievement' && event.action === 'created') {
      onEarned(event.entity_id, event.at)
    }
  })
  onLiveReset(() => { if (isAuthed.value) void load() })
  watch(isAuthed, (authed, was) => {
    state.earned = {}
    state.tours = {}
    state.loaded = false
    if (was && !authed) {
      // Signed out: the next person on this browser gets their own tours.
      for (const tour of ACCOUNT_TOURS) delete local().tours[tour]
      saveLocal()
    }
    if (authed) void load()
  }, { immediate: true })
}

export function tourSeen(tour) {
  return !!(local().tours[tour] || state.tours[tour])
}

export function markTour(tour, status) {
  local().tours[tour] = status
  saveLocal()
  if (isAuthed.value) {
    state.tours[tour] = status
    endTour(tour, status).catch(() => {})
  }
}

/** Every tour becomes new again. */
export async function forgetTours() {
  local().tours = {}
  state.tours = {}
  saveLocal()
  if (isAuthed.value) await replayTours().catch(() => {})
}

/**
 * A badge only the browser can see earned. Signed out — or before the
 * account's record has arrived — it is remembered and handed over when it
 * does; either way it is reported and, if the account did not have it,
 * announced.
 */
export function noteMilestone(code) {
  if (!CLIENT_REPORTED.has(code) || state.earned[code] || local().earned.includes(code)) return
  if (!isAuthed.value || !state.loaded) {
    local().earned.push(code)
    saveLocal()
    return
  }
  state.earned[code] = new Date().toISOString()
  reportAchievement(code)
    .then((res) => { if (res?.new) say(code) })
    .catch(() => { delete state.earned[code] })
}

export function hideChecklist() {
  local().hidden = true
  saveLocal()
}

export function useOnboarding() {
  local()
  const checklist = computed(() => GETTING_STARTED.map((item) => ({
    ...item, done: !!state.earned[item.code],
  })))
  const progress = computed(() => ({
    done: checklist.value.filter((i) => i.done).length,
    total: checklist.value.length,
  }))
  return { state, checklist, progress }
}

/** For tests. */
export function _resetOnboardingForTests() {
  Object.assign(state, { loaded: false, earned: {}, tours: {}, local: empty() })
  localRead = false
  wired = false
  say = () => {}
}
