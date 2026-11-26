<script setup>
import { ref, watch, computed, nextTick, onMounted, onUnmounted } from 'vue'
import { useRouter } from 'vue-router'
import { useI18n } from 'vue-i18n'
import { searchAll } from '../api/tickers.js'
import TickerCard from './TickerCard.vue'

const props = defineProps({
  selectedSymbol: { type: String, default: null },
  compact: { type: Boolean, default: false },
})

const emit = defineEmits(['select'])

const router = useRouter()
const { t: translate } = useI18n()

const searchContainer = ref(null)
const anchorRef = ref(null)
const dropdownStyle = ref({})

function updateDropdownStyle() {
  if (!anchorRef.value || !results.value.length || window.innerWidth >= 640) {
    dropdownStyle.value = {}
    return
  }
  const rect = anchorRef.value.getBoundingClientRect()
  dropdownStyle.value = {
    position: 'fixed',
    top: `${rect.bottom + 4}px`,
    left: '0.75rem',
    right: '0.75rem',
    width: 'auto',
  }
}

const query = ref('')

// On a phone the box is a few words wide: the full placeholder would be cut off
// mid-word, so it gets the short one.
const NARROW = '(max-width: 640px)'
const narrow = ref(false)
let narrowQuery = null
const onNarrow = (e) => { narrow.value = e.matches }
const placeholder = computed(() => translate(narrow.value
  ? 'ticker_search.placeholder_short'
  : 'ticker_search.search_companies_public_entities_lobbyis'))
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
    const authorities = (data.authorities || []).map((a) => ({
      ...a,
      _type: 'authority',
      name: a.name,
      _navKey: a.authority_id,
    }))
    const persons = (data.persons || []).map((p) => ({
      ...p,
      _type: 'person',
      name: `${p.first_name || ''} ${p.name || ''}`.trim(),
      _navKey: p.person_id,
    }))
    results.value = [...companies, ...authorities, ...persons]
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

// Navigate to the full results page — the escape hatch when no autocomplete
// suggestion is the thing the user wants ("hits enter or search").
function goToResults() {
  const q = query.value.trim()
  if (!q) return
  // `ask`: the reader submitted this, so the results page may answer it
  // (AskAnswer); a link to the same URL only offers to.
  router.push({ path: '/search', query: { q }, state: { ask: true } })
  resetSearch()
}

function onKeyDown(event) {
  if (event.key === 'Enter') {
    event.preventDefault()
    if (activeIndex.value >= 0 && results.value.length) {
      const t = results.value[activeIndex.value]
      emit('select', t._navKey ?? t.ticker ?? t.symbol)
      resetSearch()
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
})
onUnmounted(() => {
  document.removeEventListener('click', onClickOutside)
  window.removeEventListener('resize', updateDropdownStyle)
  narrowQuery?.removeEventListener?.('change', onNarrow)
})
</script>

<template>
  <div ref="searchContainer">
    <!-- Search input — relative so the dropdown is anchored to it -->
    <div ref="anchorRef" class="relative">
      <button
        type="button"
        class="gmr-search-btn absolute left-1 top-1/2 -translate-y-1/2"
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
        v-model="query"
        type="search"
        class="gmr-input"
        :placeholder="placeholder"
        autocomplete="off"
        spellcheck="false"
        :aria-label="$t('ticker_search.search_the_knowledge_graph')"
        :aria-activedescendant="activeIndex >= 0 ? `result-${activeIndex}` : undefined"
        aria-autocomplete="list"
        @keydown="onKeyDown"
      />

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
          :key="t.symbol"
          :ticker="t"
          :selected="i === activeIndex"
          @select="emit('select', $event); results = []; state = 'idle'; query = ''; activeIndex = -1"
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
