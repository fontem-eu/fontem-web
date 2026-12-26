<script setup>
import { ref, watch, computed, nextTick, onMounted, onUnmounted } from 'vue'
import { useRouter } from 'vue-router'
import { useI18n } from 'vue-i18n'
import { searchAll } from '../api/tickers.js'
import { noteMilestone } from '../composables/useOnboarding.js'
import TickerCard from './TickerCard.vue'

const props = defineProps({
  selectedSymbol: { type: String, default: null },
  compact: { type: Boolean, default: false },
})

const emit = defineEmits(['select'])

const router = useRouter()
const { t: translate, locale } = useI18n()

const searchContainer = ref(null)
const anchorRef = ref(null)
const dropdownStyle = ref({})

function updateDropdownStyle() {
  if (!anchorRef.value || !results.value.length || window.innerWidth >= 640) {
    dropdownStyle.value = {}
    return
  }
  // Under the bar, edge to edge with it.
  const rect = anchorRef.value.getBoundingClientRect()
  dropdownStyle.value = {
    position: 'fixed',
    top: `${rect.bottom + 6}px`,
    left: `${rect.left}px`,
    width: `${rect.width}px`,
  }
}

const query = ref('')

// The full placeholder says what the box is for ("Ask anything about Europe,
// or check a claim"); where it would be cut off mid-word the box gets the
// short one. Whether it fits is measured, in the language on screen, since
// the bar is the whole width of a phone now (AppHeader, 2026-12-09): it fits
// a 390px phone in English and not in German. Until it has been measured (and
// in tests, where nothing has a width) a narrow screen gets the short one.
const LONG = 'ticker_search.search_companies_public_entities_lobbyis'
const SHORT = 'ticker_search.placeholder_short'
const NARROW = '(max-width: 640px)'
const narrow = ref(false)
let narrowQuery = null
const onNarrow = (e) => { narrow.value = e.matches }
const inputRef = ref(null)
const longFits = ref(null)
let measureCanvas = null
let resizeObserver = null
function measurePlaceholder() {
  const el = inputRef.value
  if (!el || typeof getComputedStyle !== 'function') return
  const cs = getComputedStyle(el)
  const room = el.clientWidth - Number.parseFloat(cs.paddingLeft || '0') - Number.parseFloat(cs.paddingRight || '0')
  if (Number.isNaN(room) || room <= 0) return
  measureCanvas ||= document.createElement('canvas')
  const ctx = measureCanvas.getContext?.('2d')
  if (!ctx) return
  ctx.font = `${cs.fontWeight} ${cs.fontSize} ${cs.fontFamily}`
  longFits.value = ctx.measureText(translate(LONG)).width <= room
}
watch(locale, () => nextTick(measurePlaceholder))
const placeholder = computed(() => {
  const long = longFits.value === null ? !narrow.value : longFits.value
  return translate(long ? LONG : SHORT)
})
const results = ref([])
const totalAvailable = ref(0)
// 'idle' | 'searching' | 'done' | 'error'
const state = ref('idle')

// Clear results when a ticker is selected
watch(
  () => props.selectedSymbol,
  (sym) => {
    if (sym) {
      results.value = []
      state.value = 'idle'
      query.value = ''
    }
  }
)

// Wait this long after a keystroke before asking: long enough that a word
// typed at speed is one request, short enough that the suggestions follow
// the pause (it was 280 ms; with ~0.25 s per answer through the public
// tunnel, suggestions came half a second after one stopped typing).
const DEBOUNCE_MS = 120

let debounceTimer = null
let currentRequest = 0
// The request in flight; a newer search (or leaving the box) cancels it, so
// answers nobody will see don't queue ahead of the one that matters.
let inFlight = null

function cancelInFlight() {
  inFlight?.abort()
  inFlight = null
}

watch(query, (q) => {
  clearTimeout(debounceTimer)
  if (!q.trim()) {
    cancelInFlight()
    results.value = []
    state.value = 'idle'
    return
  }
  state.value = 'searching'
  debounceTimer = setTimeout(() => doSearch(q.trim()), DEBOUNCE_MS)
})

async function doSearch(q) {
  const reqId = ++currentRequest
  cancelInFlight()
  const controller = new AbortController()
  inFlight = controller
  try {
    const data = await searchAll(q, 10, { signal: controller.signal })
    if (reqId !== currentRequest) return
    // Merge companies + authorities into a single results list
    const companies = (data.companies || []).map((c) => ({
      ...c,
      _type: 'company',
      // By gmr_id: a ticker names a listing, and the same ticker can be
      // a different company on another exchange (AMP is Ameriprise in
      // New York and Amplifon in Milan), so a ticker URL can land on the
      // wrong one.
      _navKey: c.gmr_id || c.ticker || c.symbol,
    }))
    // The others open their own page, as on the search page: the company
    // route (AppHeader's) would not know an authority, a person or a
    // Member of the European Parliament.
    const opens = (type, path, id) => ({ _type: type, _navKey: id, _to: `/${path}/${encodeURIComponent(id)}` })
    const authorities = (data.authorities || []).map((a) => ({
      ...a, ...opens('authority', 'authority', a.authority_id),
    }))
    const politicians = (data.politicians || []).map((p) => ({
      ...p, ...opens('politician', 'politician', p.person_id),
    }))
    // `name` is the whole name.
    const persons = (data.persons || []).map((p) => ({
      ...p, ...opens('person', 'person', p.person_id),
    }))
    results.value = [...companies, ...authorities, ...politicians, ...persons]
    totalAvailable.value = results.value.length
    state.value = 'done'
  } catch {
    // An aborted request was superseded: the newer one owns the state.
    if (reqId !== currentRequest || controller.signal.aborted) return
    results.value = []
    state.value = 'error'
  }
}

const statusText = computed(() => {
  if (state.value === 'searching') return 'Searching\u2026'
  if (state.value === 'error') return 'Error fetching results.'
  if (state.value === 'done' && results.value.length > 0) {
    const n = results.value.length
    return `${n} result${n === 1 ? '' : 's'}`
  }
  return ''
})

function onClickOutside(event) {
  if (searchContainer.value && !searchContainer.value.contains(event.target)) {
    results.value = []
    state.value = 'idle'
    query.value = ''
    activeIndex.value = -1
  }
}

// ── Keyboard navigation ──────────────────────────────────────
const activeIndex = ref(-1)

// Reset highlighted index whenever results change
watch(results, () => {
  activeIndex.value = -1
  nextTick(updateDropdownStyle)
})

function resetSearch() {
  // Invalidate any in-flight request AND the pending debounce so a search
  // that was mid-flight can't repopulate the dropdown after we navigate away.
  currentRequest += 1
  clearTimeout(debounceTimer)
  cancelInFlight()
  results.value = []
  state.value = 'idle'
  query.value = ''
  activeIndex.value = -1
}

// A suggestion taken: a company goes to the page that called the box (the
// company page keeps the reader's tab), anything else to its own page.
function choose(t) {
  if (t._to) {
    noteMilestone('searched')
    void router.push(t._to)
  } else {
    emit('select', t._navKey ?? t.ticker ?? t.symbol)
  }
  resetSearch()
}

// Navigate to the full results page — the escape hatch when no autocomplete
// suggestion is the thing the user wants ("hits enter or search").
function goToResults() {
  const q = query.value.trim()
  if (!q) return
  // `ask`: the reader submitted this, so the results page may answer it
  // (AskAnswer); a link to the same URL only offers to.
  void router.push({ path: '/search', query: { q }, state: { ask: true } })
  resetSearch()
}

function onKeyDown(event) {
  if (event.key === 'Enter') {
    event.preventDefault()
    if (activeIndex.value >= 0 && results.value.length) {
      choose(results.value[activeIndex.value])
    } else {
      goToResults()
    }
    return
  }
  if (!results.value.length) return
  if (event.key === 'ArrowDown') {
    event.preventDefault()
    activeIndex.value = Math.min(activeIndex.value + 1, results.value.length - 1)
    scrollActiveIntoView()
  } else if (event.key === 'ArrowUp') {
    event.preventDefault()
    activeIndex.value = Math.max(activeIndex.value - 1, 0)
    scrollActiveIntoView()
  } else if (event.key === 'Escape') {
    resetSearch()
  }
}

function scrollActiveIntoView() {
  nextTick(() => {
    const dropdown = anchorRef.value?.querySelector('[role="list"]')
    const item = dropdown?.children[activeIndex.value]
    item?.scrollIntoView?.({ block: 'nearest' })
  })
}

onMounted(() => {
  narrowQuery = globalThis.matchMedia?.(NARROW) || null
  narrow.value = Boolean(narrowQuery?.matches)
  narrowQuery?.addEventListener?.('change', onNarrow)
  document.addEventListener('click', onClickOutside)
  window.addEventListener('resize', updateDropdownStyle)
  if (typeof ResizeObserver === 'function' && inputRef.value) {
    resizeObserver = new ResizeObserver(() => measurePlaceholder())
    resizeObserver.observe(inputRef.value)
  }
  measurePlaceholder()
  // The web font changes the width once it arrives.
  void document.fonts?.ready?.then(measurePlaceholder)
})
onUnmounted(() => {
  document.removeEventListener('click', onClickOutside)
  window.removeEventListener('resize', updateDropdownStyle)
  narrowQuery?.removeEventListener?.('change', onNarrow)
  resizeObserver?.disconnect()
})
</script>

<template>
  <div ref="searchContainer">
    <!-- Search input — relative so the dropdown is anchored to it -->
    <div ref="anchorRef" class="relative">
      <button
        type="button"
        class="gmr-search-btn absolute top-1/2 -translate-y-1/2"
        style="color: var(--muted)"
        :aria-label="$t('ticker_search.search_the_knowledge_graph')"
        data-testid="ticker-search-btn"
        @click="goToResults"
      >
        <svg width="15" height="15" viewBox="0 0 16 16" fill="currentColor" aria-hidden="true">
          <path
            d="M11.742 10.344a6.5 6.5 0 1 0-1.397 1.398h-.001c.03.04.062.078.098.115l3.85 3.85a1 1 0 0 0 1.415-1.414l-3.85-3.85a1.007 1.007 0 0 0-.115-.099zm-5.242 1.156a5.5 5.5 0 1 1 0-11 5.5 5.5 0 0 1 0 11z"
          />
        </svg>
      </button>
      <input
        id="search"
        ref="inputRef"
        v-model="query"
        type="search"
        enterkeyhint="search"
        class="gmr-input"
        :placeholder="placeholder"
        autocomplete="off"
        spellcheck="false"
        :aria-label="$t('ticker_search.search_the_knowledge_graph')"
        :aria-activedescendant="activeIndex >= 0 ? `result-${activeIndex}` : undefined"
        aria-autocomplete="list"
        @keydown="onKeyDown"
      />
      <!-- Once there is something to send: the way to send it, for a reader
           who does not know Enter asks (or has no Enter key to see). -->
      <button
        v-if="query.trim()"
        type="button"
        class="gmr-ask-btn"
        :aria-label="$t('nav.ask')"
        :title="$t('nav.ask')"
        data-testid="ticker-search-ask"
        @click="goToResults"
      >
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
          <line x1="5" y1="12" x2="19" y2="12" /><polyline points="12 5 19 12 12 19" />
        </svg>
      </button>

      <!-- Results dropdown — floats over page content, never displaces it -->
      <ul
        v-if="results.length > 0"
        aria-live="polite"
        :aria-label="$t('ticker_search.search_results')"
        class="gmr-results"
        :style="dropdownStyle"
      >
        <TickerCard
          v-for="(t, i) in results"
          :id="`result-${i}`"
          :key="`${t._type}:${t._navKey ?? t.symbol}`"
          :ticker="t"
          :selected="i === activeIndex"
          @select="choose(t)"
        />
      </ul>
    </div>

    <!-- Status line -->
    <div v-if="!compact" class="gmr-status mt-2" :class="{ 'gmr-status--err': state === 'error' }">
      {{ statusText }}
    </div>

    <!-- Empty state -->
    <div v-if="!compact && results.length === 0 && query.trim() && state === 'done'" class="gmr-empty">
      <svg
        width="28"
        height="28"
        viewBox="0 0 16 16"
        fill="currentColor"
        style="opacity: 0.35; margin: 0 auto 0.6rem"
      >
        <path
          d="M11.742 10.344a6.5 6.5 0 1 0-1.397 1.398h-.001c.03.04.062.078.098.115l3.85 3.85a1 1 0 0 0 1.415-1.414l-3.85-3.85a1.007 1.007 0 0 0-.115-.099zm-5.242 1.156a5.5 5.5 0 1 1 0-11 5.5 5.5 0 0 1 0 11z"
        />
      </svg>
      <p class="text-sm">{{ $t('ticker_search.no_tickers_found_for_ldquo') }}<strong>{{ query }}</strong
        >&rdquo;
      </p>
    </div>
  </div>
</template>

<style scoped>
.gmr-search-btn {
  left: 0.8rem;
  display: inline-flex;
  padding: 0;
  border: 0;
  background: transparent;
  cursor: pointer;
}
.gmr-ask-btn {
  position: absolute;
  right: 0.3rem;
  top: 50%;
  transform: translateY(-50%);
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 2rem;
  height: 2rem;
  padding: 0;
  border: 0;
  border-radius: var(--radius-sm);
  background: var(--accent);
  color: var(--bg);
  cursor: pointer;
  transition: filter 0.15s ease;
}
.gmr-ask-btn:hover { filter: brightness(1.1); }
.gmr-ask-btn:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; }
</style>
