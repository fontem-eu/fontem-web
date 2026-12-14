<script setup>
/**
 * Unified search results page.
 *
 * Reached by submitting the header search bar. Fans out to the graph API
 * (companies, public bodies, lobbyists, petitions, contracts, cohesion
 * projects, sanctioned entities, legal acts, Wikidata items) and the
 * community API (public data stories) in parallel, and renders one faceted
 * result list. All filter state lives in the URL query so a search is
 * shareable and survives back/forward.
 *
 * Results near the reader rank higher (useSearchNear): their region,
 * estimated from the connection unless they picked one, is said above the
 * results and can be changed or turned off there. It is not in the URL — a
 * shared link ranks for whoever opens it.
 *
 * Advanced search (tucked behind a toggle): entity-type facets, a cascading
 * NUTS region picker (one selector per level, each gated on the level above),
 * and a date range.
 */
import { ref, computed, watch, onMounted } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { useI18n } from 'vue-i18n'
import { contractPath } from '../utils/contractPath.js'
import { useLang } from '../composables/useLang.js'
import { searchGraph, searchStories } from '../api/search.js'
import NutsRegionPicker from '../components/NutsRegionPicker.vue'
import AskAnswer from '../components/AskAnswer.vue'
import { noteMilestone } from '../composables/useOnboarding.js'
import { useSearchNear } from '../composables/useSearchNear.js'
import { fetchNutsRegions } from '../api/nuts.js'
import PoliticianIdentity from '../components/parliament/PoliticianIdentity.vue'
import { alpha2Of } from '../utils/countryCodes.js'
import { countryName, flagOf } from '../components/country/countryNames.js'

const route = useRoute()
const router = useRouter()
const { t, locale } = useI18n()

// People are the ones national company registers name (Zucman Z2).
const GRAPH_TYPES = ['company', 'authority', 'politician', 'person', 'lobbyist', 'petition', 'contract', 'cohesion', 'sanction', 'legislation',
  'debate', 'procedure', 'dataset', 'wikidata']
const ALL_TYPES = [...GRAPH_TYPES, 'story']
const LIMIT = 20

function parseTypes(v) {
  if (!v) return [...ALL_TYPES]
  const wanted = String(v).split(',').filter(Boolean)
  const picked = ALL_TYPES.filter((x) => wanted.includes(x))
  return picked.length ? picked : [...ALL_TYPES]
}

const query = ref(route.query.q || '')
const selectedTypes = ref(parseTypes(route.query.types))
const regionCode = ref(route.query.nuts || '')
const dateFrom = ref(route.query.date_from || '')
const dateTo = ref(route.query.date_to || '')
const showAdvanced = ref(Boolean(route.query.nuts || route.query.date_from
  || route.query.date_to || (route.query.types && parseTypes(route.query.types).length < ALL_TYPES.length)))

const results = ref([])
const counts = ref({})
// The kinds whose store did not answer this search in time.
const partial = ref([])
// Whether the API asked the stores themselves: every result, a story's
// included, then carries a score on one scale (fontem-api src/search).
const oneScale = ref(false)
const loading = ref(false)
const error = ref('')
const hasMore = ref(false)
const offset = ref(0)

const submittedQuery = computed(() => route.query.q || '')

// Whether the reader asked: a search submitted from a search box carries
// history state `ask` and is answered (AskAnswer); a link or a crawler's
// page view does not, and is only offered an answer. No model runs for a
// page view.
function submittedNow() {
  return Boolean(router.options.history.state?.ask)
}
const askAuto = ref(submittedNow())
watch(() => route.query.q, () => { askAuto.value = submittedNow() })

// The active region filter (a single NUTS code from the cascading picker).
const activeNuts = computed(() => regionCode.value)

function onRegionPicked(code) {
  regionCode.value = code || ''
  applyToUrl()
}

// The reader's region, for ranking (not filtering) — see useSearchNear.
const { near, off: nearOff, resolve: resolveNear, choose: chooseNear,
  turnOff: turnNearOff, useEstimate: useNearEstimate } = useSearchNear()
const pickingNear = ref(false)

async function onNearPicked(code) {
  if (!code) return
  let name = code
  try {
    const found = await fetchNutsRegions({ codes: [code] })
    name = found?.regions?.find((r) => r.code === code)?.name || code
  } catch { /* the code stands in for its name */ }
  chooseNear(code, name)
  runSearch(true)
}

function onNearOff() {
  pickingNear.value = false
  turnNearOff()
  runSearch(true)
}

async function onNearEstimate() {
  pickingNear.value = false
  await useNearEstimate()
  runSearch(true)
}

function storyCard(s) {
  return {
    type: 'story',
    id: s.id,
    title: s.title,
    subtitle: s.abstract || '',
    context: '',
    date: s.created_at || s.updated_at || null,
    country: null,
    score: s.score || 0,
  }
}

// One page of both services' results. On one scale they are one list, best
// first; without it (the API still reading its Postgres copy) stories lead.
function inOrder(graph, stories) {
  const cards = [...stories.map(storyCard), ...graph]
  return oneScale.value ? cards.sort((a, b) => b.score - a.score) : cards
}

// The kinds worth offering: some only where the API asks the stores
// themselves, and Wikidata items only where it does not (asked of the stores,
// an item is a way to find its entity, not a result).
const STORES_ONLY = ['debate', 'procedure', 'dataset']
const offeredTypes = computed(() => ALL_TYPES.filter((tp) => (
  STORES_ONLY.includes(tp) ? oneScale.value : tp !== 'wikidata' || !oneScale.value)))

// A store stops counting at this many matches.
const COUNT_CAP = 10_000
function typeCount(tp) {
  const n = counts.value[tp] ?? 0
  const shown = new Intl.NumberFormat(locale.value).format(n)
  return oneScale.value && n >= COUNT_CAP ? `${shown}+` : shown
}

// A result's country, once, by name: the graph API sends a company's
// alpha-3 both as its subtitle and as its country, and a card read
// "POL / POL" (2026-12-05). The name is the browser's, in the reader's
// language; a code with no alpha-2 stays a code.
function countryOf(r) {
  const a2 = alpha2Of(r.country)
  return { flag: flagOf(a2), name: a2 ? countryName(r.country, a2, r.country, locale.value) : r.country }
}
const subtitleOf = (r) => (r.subtitle && r.subtitle !== r.country ? r.subtitle : '')

// An amount the way the reader writes one ("€12.3M", "12,3 M€").
function eur(v) {
  return new Intl.NumberFormat(locale.value, {
    style: 'currency', currency: 'EUR', notation: 'compact', maximumFractionDigits: 1,
  }).format(v)
}

// The contextual line shown under a card: the backend `context` where present,
// else a formatted contract value.
const PUBLISHERS = {
  eurostat: 'Eurostat', ecb: 'ECB', oecd: 'OECD', undp: 'UNDP', wid: 'WID', taxobs: 'EU Tax Observatory',
}
function datasetContext({ source, time_min: from, time_max: to } = {}) {
  const years = [from, to].filter(Boolean).map((d) => String(d).slice(0, 4))
  return [PUBLISHERS[source] || source, [...new Set(years)].join('–')].filter(Boolean).join(' · ')
}
const count = (n) => new Intl.NumberFormat(locale.value).format(n)
function cardContext(r) {
  if (r.context) return r.context
  if (r.type === 'dataset') return datasetContext(r.meta)
  if (r.type === 'debate' && r.meta?.speeches) return t('parliament.n_speeches', { n: count(r.meta.speeches) })
  if (r.type === 'contract' && r.meta?.value_eur) return eur(r.meta.value_eur)
  return ''
}

// What a company won or a public body awarded, as its page counts it (the
// API's `figures`, counted nightly). The value is left out where none of
// the contracts has one that can be trusted.
function figuresOf(r) {
  const f = r.figures
  if (!f || !(f.contracts > 0) || !['company', 'authority'].includes(r.type)) return ''
  const n = new Intl.NumberFormat(locale.value).format(f.contracts)
  const count = t(r.type === 'authority' ? 'search.contracts_awarded' : 'search.contracts_won', { n })
  return f.value_eur > 0 ? `${count} · ${eur(f.value_eur)}` : count
}

// The pages a Wikidata item's card can open: the entity it describes.
const WIKIDATA_LINKED_ROUTES = { company: 'company', authority: 'authority', eu_lobbying: 'lobbyist' }

// A Wikidata item opens on the page of the entity it describes; one that
// describes nothing with a page here opens on Wikidata.
function wikidataLink(r) {
  for (const l of r.meta?.links || []) {
    const route = WIKIDATA_LINKED_ROUTES[l.type]
    if (route && l.id) return { to: `/${route}/${encodeURIComponent(l.id)}` }
  }
  return r.meta?.url ? { href: r.meta.url, external: true } : null
}

// Where a result card links to. Internal detail pages return { to }; external
// sources (a legal act on EUR-Lex) return { href, external }.
// Types with no destination (sanction) return null → non-clickable.
function cardLink(r) {
  // Both land on the full entity page — profile, graph, financials,
  // procurement, business map. Companies used to go to a thinner
  // one-off view with only contracts and cohesion grants on it, and
  // authorities to the ticker-shaped URL; the semantic URLs now render
  // the same page, so a search result reaches everything known about
  // the entity.
  if (r.type === 'company') return { to: `/company/${encodeURIComponent(r.id)}` }
  if (r.type === 'authority') return { to: `/authority/${encodeURIComponent(r.id)}` }
  if (r.type === 'person') return { to: `/person/${encodeURIComponent(r.id)}` }
  if (r.type === 'politician') return { to: `/politician/${encodeURIComponent(r.id)}` }
  if (r.type === 'debate') return { to: `/debates/${encodeURIComponent(r.id)}` }
  // A procedure has no page here: its file at the Parliament's observatory.
  if (r.type === 'procedure' && r.meta?.url) return { href: r.meta.url, external: true }
  if (r.type === 'contract') return { to: contractPath(r.id) }
  if (r.type === 'story') return { to: `/stories/${encodeURIComponent(r.id)}` }
  // A cohesion project opens on its own grant page, which names who received
  // the money. It used to link to that company, so a grant whose
  // beneficiary was unnamed (a fifth of them) had nowhere to go at all.
  if (r.type === 'cohesion') return { to: `/grant/${encodeURIComponent(r.id)}` }
  // legislation → the act's authentic text on EUR-Lex (mirror provenance)
  if (r.type === 'legislation' && r.meta?.eurlex_url) {
    return { href: r.meta.eurlex_url, external: true }
  }
  // A lobbyist and a petition open on their own page, which has their goals
  // or objectives in the reader's language (the lobbyist's page links its
  // website).
  if (r.type === 'lobbyist') return { to: `/lobbyist/${encodeURIComponent(r.id)}` }
  if (r.type === 'petition') return { to: `/petitions/${encodeURIComponent(r.id)}` }
  if (r.type === 'dataset') return { to: { path: '/map', query: { dataset: r.id } } }
  if (r.type === 'wikidata') return wikidataLink(r)
  return null
}

// What a translated title says on hover: an authority's is its name.
function originalHint(r) {
  if (!r.title_original) return undefined
  const key = r.type === 'authority' ? 'title_translation.name_hint' : 'title_translation.hint'
  return t(key, { original: r.title_original })
}

// A politician's card is their own (PoliticianIdentity): initials ringed in
// their group's colour, the group, the party and the country.
const politicianOf = (r) => ({ ...r.meta, name: r.title, country: r.country })

// The tag + attributes to render the whole card as its link.
function cardTag(r) {
  const l = cardLink(r)
  return l ? (l.external ? 'a' : 'RouterLink') : 'div'
}
function cardBind(r) {
  const l = cardLink(r)
  if (!l) return {}
  if (l.external) {
    return {
      href: l.href, target: '_blank', rel: 'noopener noreferrer nofollow',
      'data-testid': 'result-external-link',
    }
  }
  return { to: l.to }
}

async function runSearch(reset = true) {
  const q = submittedQuery.value
  if (!q) { results.value = []; counts.value = {}; partial.value = []; return }
  noteMilestone('searched')
  if (reset) offset.value = 0
  loading.value = true
  error.value = ''
  try {
    const graphTypes = selectedTypes.value.filter((x) => GRAPH_TYPES.includes(x))
    const region = activeNuts.value
    // A region filter is a geo narrowing; stories have no geography, so they
    // drop out of a region-filtered search (mirrors the graph backend).
    const wantStories = selectedTypes.value.includes('story') && !region
    const [g, s] = await Promise.all([
      graphTypes.length
        ? searchGraph({
          q, types: graphTypes, nuts: region || undefined, near: near.value?.code,
          dateFrom: dateFrom.value || undefined, dateTo: dateTo.value || undefined,
          limit: LIMIT, offset: offset.value,
        })
        : Promise.resolve({ results: [], counts: {}, has_more: false }),
      wantStories
        ? searchStories({
          q, dateFrom: dateFrom.value || undefined, dateTo: dateTo.value || undefined,
          limit: LIMIT, offset: offset.value,
        })
        : Promise.resolve([]),
    ])
    oneScale.value = g.mode === 'stores'
    partial.value = g.partial || []
    const page = inOrder(g.results || [], s || [])
    results.value = reset ? page : [...results.value, ...page]
    counts.value = { ...(g.counts || {}), story: (s || []).length }
    hasMore.value = Boolean(g.has_more) || (s || []).length >= LIMIT
  } catch (e) {
    error.value = e?.message || String(e)
  } finally {
    loading.value = false
  }
}

function applyToUrl() {
  const q = {}
  if (query.value.trim()) q.q = query.value.trim()
  if (selectedTypes.value.length && selectedTypes.value.length < ALL_TYPES.length) {
    q.types = selectedTypes.value.join(',')
  }
  if (activeNuts.value) q.nuts = activeNuts.value
  if (dateFrom.value) q.date_from = dateFrom.value
  if (dateTo.value) q.date_to = dateTo.value
  router.push({ path: '/search', query: q, state: { ask: true } })
}

function onSubmit() { applyToUrl() }

function toggleType(tp) {
  const s = new Set(selectedTypes.value)
  if (s.has(tp)) s.delete(tp)
  else s.add(tp)
  selectedTypes.value = ALL_TYPES.filter((x) => s.has(x))
  applyToUrl()
}

function loadMore() {
  offset.value += LIMIT
  runSearch(false)
}

function clearFilters() {
  selectedTypes.value = [...ALL_TYPES]
  regionCode.value = ''
  dateFrom.value = ''
  dateTo.value = ''
  applyToUrl()
}

watch(() => route.query, () => {
  query.value = route.query.q || ''
  selectedTypes.value = parseTypes(route.query.types)
  regionCode.value = route.query.nuts || ''
  dateFrom.value = route.query.date_from || ''
  dateTo.value = route.query.date_to || ''
  runSearch(true)
})

// A new UI language: contract and grant titles come back in that language.
const { lang: uiLang } = useLang()
watch(uiLang, () => runSearch(true))

onMounted(async () => {
  await resolveNear()
  runSearch(true)
})
</script>

<template>
  <main class="search-view" data-testid="search-view">
    <form class="search-hero" @submit.prevent="onSubmit">
      <input
        v-model="query"
        type="search"
        class="search-hero-input"
        data-testid="search-input"
        :placeholder="t('search.placeholder')"
        :aria-label="t('search.placeholder')"
      />
      <button type="submit" class="btn-primary" data-testid="search-submit">
        {{ t('search.button') }}
      </button>
    </form>

    <p v-if="submittedQuery" class="search-summary" data-testid="search-summary">
      {{ t('search.results_for') }} <strong>“{{ submittedQuery }}”</strong>
    </p>

    <AskAnswer v-if="submittedQuery" :query="submittedQuery" :auto-start="askAuto" />

    <div v-if="submittedQuery" class="search-near" data-testid="search-near">
      <p class="search-near-line">
        <template v-if="near">
          <span data-testid="near-region">{{ t('search.near.ranked', { region: near.name }) }}</span>
          <span v-if="near.estimated" class="search-near-note">{{ t('search.near.estimated') }}</span>
          <button type="button" class="link-btn" data-testid="near-change" @click="pickingNear = !pickingNear">
            {{ t('search.near.change') }}
          </button>
          <button type="button" class="link-btn" data-testid="near-off" @click="onNearOff">
            {{ t('search.near.off') }}
          </button>
        </template>
        <template v-else>
          <button type="button" class="link-btn" data-testid="near-choose" @click="pickingNear = !pickingNear">
            {{ t('search.near.choose') }}
          </button>
          <button v-if="nearOff" type="button" class="link-btn" data-testid="near-estimate" @click="onNearEstimate">
            {{ t('search.near.use_estimate') }}
          </button>
        </template>
        <RouterLink to="/privacy#location" class="search-near-note">{{ t('search.near.how') }}</RouterLink>
      </p>
      <div v-if="pickingNear" class="search-near-picker" data-testid="near-picker">
        <NutsRegionPicker :model-value="near?.code || ''" @update:model-value="onNearPicked" />
        <button type="button" class="link-btn" data-testid="near-done" @click="pickingNear = false">
          {{ t('search.near.done') }}
        </button>
      </div>
    </div>

    <div class="search-body">
      <aside class="search-facets" data-testid="search-facets">
        <button
          type="button"
          class="advanced-toggle"
          data-testid="advanced-toggle"
          :aria-expanded="showAdvanced"
          @click="showAdvanced = !showAdvanced"
        >
          {{ showAdvanced ? '▾' : '▸' }} {{ t('search.advanced') }}
        </button>

        <div v-if="showAdvanced" class="advanced-drawer" data-testid="advanced-drawer">
          <div class="adv-group">
            <span class="adv-group-title">{{ t('search.filter_by_type') }}</span>
            <ul class="facet-list">
              <li v-for="tp in offeredTypes" :key="tp">
                <label class="facet-check">
                  <input
                    type="checkbox"
                    :checked="selectedTypes.includes(tp)"
                    :data-testid="`facet-${tp}`"
                    @change="toggleType(tp)"
                  />
                  <span class="facet-name">{{ t(`search.type.${tp}`) }}</span>
                  <span class="facet-count">{{ typeCount(tp) }}</span>
                </label>
              </li>
            </ul>
          </div>

          <div class="adv-group">
            <span class="adv-group-title">{{ t('search.region') }}</span>
            <NutsRegionPicker :model-value="regionCode" @update:model-value="onRegionPicked" />
          </div>

          <div class="adv-group">
            <label class="adv-field">
              <span>{{ t('search.date_from') }}</span>
              <input v-model="dateFrom" type="date" class="adv-input" data-testid="adv-date-from" @change="applyToUrl" />
            </label>
            <label class="adv-field">
              <span>{{ t('search.date_to') }}</span>
              <input v-model="dateTo" type="date" class="adv-input" data-testid="adv-date-to" @change="applyToUrl" />
            </label>
          </div>

          <button type="button" class="clear-filters" data-testid="clear-filters" @click="clearFilters">
            {{ t('search.clear_filters') }}
          </button>
        </div>
      </aside>

      <section class="search-results" data-testid="search-results">
        <p v-if="partial.length" class="search-status" data-testid="search-partial">{{ t('search.partial') }}</p>
        <p v-if="error" class="search-error" data-testid="search-error">{{ error }}</p>
        <p v-else-if="loading && !results.length" class="search-status">{{ t('search.loading') }}</p>
        <p v-else-if="submittedQuery && !results.length" class="search-status" data-testid="search-empty">
          {{ t('search.no_results') }}
        </p>

        <ul v-if="results.length" class="result-list">
          <li v-for="(r, i) in results" :key="`${r.type}-${r.id}-${i}`" :data-testid="`result-${r.type}`">
            <component
              :is="cardTag(r)"
              v-bind="cardBind(r)"
              class="result-card"
              :class="{ 'result-card--link': cardLink(r) }"
            >
              <span class="result-type" :class="`type-${r.type}`">{{ t(`search.type.${r.type}`) }}</span>
              <PoliticianIdentity v-if="r.type === 'politician'" :person="politicianOf(r)" class="result-body" />
              <div v-else class="result-body">
                <span class="result-title" :title="originalHint(r)">
                  {{ r.title }}
                  <span v-if="cardLink(r)?.external" class="result-ext" aria-hidden="true">↗</span>
                </span>
                <p v-if="subtitleOf(r)" class="result-subtitle">{{ subtitleOf(r) }}</p>
                <p
                  v-if="subtitleOf(r) && r.subtitle_is_summary"
                  class="result-note"
                  data-testid="result-machine-summary"
                >{{ t('search.machine_summary') }}</p>
                <p v-if="cardContext(r)" class="result-context" data-testid="result-context">{{ cardContext(r) }}</p>
                <p v-if="r.matched" class="result-context" data-testid="result-matched">{{ t('search.matched', { text: r.matched }) }}</p>
                <p v-else-if="r.other_names?.length" class="result-context" data-testid="result-names">{{ t('search.also_named', { names: r.other_names.join(' · ') }) }}</p>
                <p v-if="r.type === 'procedure' && r.meta?.votes" class="result-context" data-testid="result-votes">{{ t('search.votes', { n: count(r.meta.votes) }) }}</p>
                <p v-if="figuresOf(r)" class="result-figures" data-testid="result-figures">{{ figuresOf(r) }}</p>
                <p class="result-meta">
                  <span v-if="r.country" class="result-country" data-testid="result-country"><span v-if="countryOf(r).flag" aria-hidden="true">{{ countryOf(r).flag + ' ' }}</span>{{ countryOf(r).name }}</span>
                  <span v-if="r.date" class="result-date">{{ r.date }}</span>
                </p>
              </div>
            </component>
          </li>
        </ul>

        <button
          v-if="hasMore && results.length"
          type="button"
          class="load-more"
          data-testid="load-more"
          :disabled="loading"
          @click="loadMore"
        >
          {{ loading ? t('search.loading') : t('search.load_more') }}
        </button>
      </section>
    </div>
  </main>
</template>

<style scoped>
.search-view { max-width: 1000px; margin: 0 auto; padding: 1.5rem 1rem 3rem; }
.search-hero { display: flex; gap: 0.5rem; margin-bottom: 0.75rem; }
.search-hero-input {
  flex: 1; padding: 0.7rem 0.9rem; font-size: 1rem;
  border: 1px solid var(--border); border-radius: 10px; background: var(--surface, transparent); color: var(--text);
}
.btn-primary {
  padding: 0.7rem 1.2rem; border: none; border-radius: 10px; cursor: pointer;
  background: var(--accent); color: #fff; font-weight: 600;
}
.search-summary { color: var(--text); font-size: 0.95rem; margin: 0 0 1rem; }
.search-near { margin: 0 0 1rem; font-size: 0.85rem; color: var(--text); }
.search-near-line { margin: 0; display: flex; flex-wrap: wrap; align-items: baseline; gap: 0.25rem 0.75rem; }
.search-near-note { opacity: 0.65; font-size: 0.8rem; color: var(--text); }
.search-near-picker { margin-top: 0.5rem; display: flex; flex-wrap: wrap; align-items: center; gap: 0.5rem; }
.link-btn {
  background: none; border: none; padding: 0; cursor: pointer; font-size: inherit;
  color: var(--accent); text-decoration: underline; text-underline-offset: 2px;
}
/* Filters sit above the results, not beside them. As a 240px side column
   they held the results off to the right on every search — even closed,
   when the column carried nothing but its toggle. Open, they lay out
   across the page; on a phone they stack. */
.search-body { display: flex; flex-direction: column; gap: 1rem; }
.search-facets { width: 100%; }
.advanced-toggle, .clear-filters, .load-more {
  background: none; border: 1px solid var(--border); border-radius: 8px;
  padding: 0.5rem 0.75rem; cursor: pointer; color: var(--text); font-size: 0.88rem;
}
.advanced-toggle { text-align: left; font-weight: 600; }
.advanced-drawer {
  margin-top: 0.5rem; display: grid; grid-template-columns: minmax(0, 2fr) minmax(0, 1fr) minmax(0, 1fr);
  gap: 1rem 1.5rem; align-items: start; border: 1px solid var(--border); border-radius: 10px; padding: 0.85rem;
}
.adv-group { display: flex; flex-direction: column; gap: 0.4rem; }
.adv-group-title { font-size: 0.78rem; text-transform: uppercase; letter-spacing: 0.03em; opacity: 0.65; }
.facet-list { list-style: none; padding: 0; margin: 0; display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 0.3rem 1.25rem; }
.facet-check { display: flex; align-items: center; gap: 0.5rem; font-size: 0.9rem; cursor: pointer; }
.facet-name { flex: 1; }
.facet-count { opacity: 0.6; font-variant-numeric: tabular-nums; font-size: 0.82rem; }
.adv-field { display: flex; flex-direction: column; gap: 0.2rem; font-size: 0.82rem; }
.adv-input { padding: 0.4rem 0.5rem; border: 1px solid var(--border); border-radius: 6px; background: var(--surface, transparent); color: var(--text); width: 100%; }
.adv-input:disabled { opacity: 0.45; cursor: not-allowed; }
.clear-filters { grid-column: 1 / -1; justify-self: start; }
.search-results { flex: 1; min-width: 0; }
.search-status, .search-error { color: var(--text); opacity: 0.8; }
.search-error { color: #c0392b; opacity: 1; }
.result-list { list-style: none; padding: 0; margin: 0; display: flex; flex-direction: column; gap: 0.6rem; }
.result-figures { margin: 0.25rem 0 0; font-size: 0.85rem; font-weight: 600; font-variant-numeric: tabular-nums; color: var(--text); }
.result-card { display: flex; gap: 0.75rem; padding: 0.85rem; border: 1px solid var(--border); border-radius: 10px; background: var(--surface, transparent); color: var(--text); text-decoration: none; }
.result-card--link { cursor: pointer; transition: border-color 0.15s ease, background 0.15s ease, box-shadow 0.15s ease; }
.result-card--link:hover { border-color: var(--accent); background: var(--surface-hover, rgba(127, 127, 127, 0.06)); box-shadow: 0 1px 6px rgba(0, 0, 0, 0.06); }
.result-card--link:hover .result-title { color: var(--accent); }
.result-card--link:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; }
.result-type { flex: 0 0 auto; align-self: flex-start; font-size: 0.7rem; text-transform: uppercase; letter-spacing: 0.03em; padding: 0.15rem 0.45rem; border-radius: 6px; background: var(--accent); color: #fff; opacity: 0.9; }
.result-body { min-width: 0; }
.result-title { font-weight: 600; color: var(--text); text-decoration: none; }
.result-ext { font-size: 0.85em; opacity: 0.65; margin-left: 0.15rem; }
.result-subtitle { margin: 0.2rem 0 0; font-size: 0.88rem; opacity: 0.85; }
.result-note { margin: 0.1rem 0 0; font-size: 0.75rem; opacity: 0.6; }
.result-context { margin: 0.25rem 0 0; font-size: 0.85rem; opacity: 0.7; overflow: hidden; text-overflow: ellipsis; display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; }
.result-meta { margin: 0.3rem 0 0; font-size: 0.8rem; opacity: 0.6; display: flex; gap: 0.75rem; }
.load-more { margin-top: 1rem; width: 100%; }
@media (max-width: 700px) { .advanced-drawer { grid-template-columns: minmax(0, 1fr); } }
</style>
