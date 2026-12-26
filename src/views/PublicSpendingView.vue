<script setup>
/**
 * Public spending: what Europe's public bodies awarded in contracts over
 * the last twelve months, at a glance (useSpending).
 *
 *   1. Europe's figures: value, contracts, single-bid share, countries.
 *   2. The reader's country (from their IP, or picked): its figures and
 *      rank, its biggest contracts of the last four weeks (in the reader's
 *      region when it has enough), what it buys, where, and who wins and
 *      buys most.
 *   3. Across Europe: the biggest contracts of the last four weeks, and
 *      the twelve months by country (total or per person; a country opens
 *      in section 2), by sector (opening the feed on it) and by region.
 *
 * Search is the header's, on every page; this page opens on the figures.
 */
import { computed, nextTick, onMounted, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useLang } from '../composables/useLang.js'
import { useSpending } from '../composables/useSpending.js'
import { useAnalytics } from '../composables/useAnalytics.js'
import BarList from '../components/spending/BarList.vue'
import ContractList from '../components/spending/ContractList.vue'
import { countryName, flagOf } from '../components/country/countryNames.js'
import { alpha2Of } from '../utils/countryCodes.js'
import { count, eurCompact, eurWhole, percent } from '../utils/readerNumbers.js'

/** How many countries the bar list shows before "show all". */
const COUNTRIES_SHOWN = 12

const { t, locale } = useI18n()
const { lang: uiLang } = useLang()
const { track } = useAnalytics()
const sp = useSpending()
const { overview, state, country, detected, near, nearPlace, europe, people, winners } = sp
const perPerson = ref(false)
const allCountries = ref(false)
const countrySection = ref(null)

/** The language names come back in: the reader's choice, else the page's. */
const askLang = () => uiLang.value || locale.value
onMounted(() => sp.load(askLang()))
watch(uiLang, () => sp.relabel(askLang()))

const NUTS_TO_ISO = { EL: 'GR', UK: 'GB' }
const nameOf = (a3) => {
  const iso = alpha2Of(a3)
  return iso ? countryName(a3, iso, a3, locale.value) : a3
}
const flagFor = (a3) => flagOf(alpha2Of(a3))
const flagOfNuts = (code) => {
  const p = String(code || '').slice(0, 2)
  return flagOf(NUTS_TO_ISO[p] || p)
}

const eur = (v) => eurCompact(v, locale.value)
const contractsNote = (n) => t('public_spending.n_contracts', { n: count(n, locale.value) })

function tiles(figures, extra = []) {
  if (!figures) return []
  return [
    { key: 'value', label: t('public_spending.tile_value'), value: eur(figures.value_eur) },
    { key: 'contracts', label: t('public_spending.tile_contracts'), value: count(figures.contracts, locale.value) },
    { key: 'single', label: t('public_spending.tile_single'), value: percent(figures.single_bidder_rate, locale.value),
      hint: t('public_spending.single_hint') },
    ...extra,
  ]
}

const europeTiles = computed(() => tiles(overview.value?.totals, overview.value ? [
  { key: 'countries', label: t('public_spending.tile_countries'), value: count(overview.value.totals.countries, locale.value),
    hint: t('public_spending.countries_hint') },
] : []))

const mine = computed(() => overview.value?.country || null)
const countryTiles = computed(() => tiles(mine.value, mine.value?.rank ? [
  { key: 'rank', label: t('public_spending.tile_rank'),
    value: t('public_spending.rank_of', { rank: mine.value.rank, n: overview.value.countries.length }) },
] : []))

/** The picker: every country with contracts in the window, by name. */
const pickable = computed(() => {
  const codes = new Set((overview.value?.countries || []).map((c) => c.code))
  if (country.value) codes.add(country.value)
  return [...codes].map((code) => ({ code, name: nameOf(code) }))
    .sort((a, b) => a.name.localeCompare(b.name, locale.value))
})

async function pick(code) {
  track('spending-country', { country: code })
  await sp.choose(code)
}
async function pickFromList(code) {
  await pick(code)
  await nextTick()
  countrySection.value?.scrollIntoView?.({ behavior: 'smooth', block: 'start' })
}

const isNearYou = computed(() => Boolean(country.value && detected.value?.alpha3 === country.value))
const nearTitle = computed(() => {
  const place = nearPlace.value?.kind === 'region' && nearPlace.value.name
    ? nearPlace.value.name : nameOf(country.value)
  return t('public_spending.biggest_in', { place })
})

const sectorRows = (rows) => (rows || []).map((s) => ({
  key: s.division, label: s.label, value: s.value_eur, note: contractsNote(s.contracts), to: `/?cpv=${s.division}`,
}))
const regionRows = (rows) => (rows || []).map((r) => ({
  key: r.nuts, label: `${flagOfNuts(r.nuts)} ${r.label}`, value: r.value_eur, note: contractsNote(r.contracts),
}))
function coverage(regions, totalValue) {
  if (!regions || !totalValue) return ''
  return t('public_spending.region_coverage', { share: percent(regions.known_value_eur / totalValue, locale.value) })
}

const hasPeople = computed(() => Object.keys(people.value).length > 0)
const countryRows = computed(() => {
  const rows = (overview.value?.countries || []).map((c) => {
    const pop = people.value[c.code]
    return {
      key: c.code, label: `${flagFor(c.code)} ${nameOf(c.code)}`,
      value: perPerson.value ? (pop ? c.value_eur / pop : null) : c.value_eur,
      note: contractsNote(c.contracts),
    }
  }).filter((r) => r.value != null)
  return perPerson.value ? rows.sort((a, b) => b.value - a.value) : rows
})
const countriesShown = computed(() => (allCountries.value ? countryRows.value : countryRows.value.slice(0, COUNTRIES_SHOWN)))
const countryFormat = (v) => (perPerson.value ? eurWhole(v, locale.value) : eur(v))
const selectLabel = (r) => t('public_spending.show_country', { country: nameOf(r.key) })

const windowNote = computed(() => {
  const w = overview.value?.window
  if (!w) return ''
  const fmt = (iso, shift = 0) => {
    const d = new Date(`${iso}T12:00:00Z`)
    d.setUTCDate(d.getUTCDate() + shift)
    try {
      return d.toLocaleDateString(locale.value === 'en' ? 'en-GB' : locale.value, { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' })
    } catch {
      return iso
    }
  }
  return t('public_spending.method_note', { since: fmt(w.since), until: fmt(w.until, -1) })
})

function originalName(a) {
  return a.name_original ? t('title_translation.name_hint', { original: a.name_original }) : undefined
}
</script>

<template>
  <div class="ps" data-testid="public-spending">
    <header class="ps-head">
      <h1>{{ $t('public_spending.public_spending') }}</h1>
      <p class="ps-lead">{{ $t('public_spending.lead') }}</p>
    </header>

    <p v-if="state === 'loading'" class="ps-msg">{{ $t('public_spending.loading') }}</p>
    <p v-else-if="state === 'error'" class="ps-msg ps-err" data-testid="ps-error">{{ $t('public_spending.load_error') }}</p>

    <!-- 1. Europe's twelve months -->
    <section v-if="overview" class="ps-tiles-wrap" :aria-label="$t('public_spending.europe_label')">
      <p class="ps-kicker">{{ $t('public_spending.europe_label') }}</p>
      <dl class="ps-tiles" data-testid="ps-europe-tiles">
        <div v-for="tile in europeTiles" :key="tile.key" class="ps-tile" :title="tile.hint" :data-testid="`ps-europe-${tile.key}`">
          <dt>{{ tile.label }}</dt>
          <dd>{{ tile.value }}</dd>
        </div>
      </dl>
    </section>

    <!-- 2. The reader's country -->
    <section ref="countrySection" class="ps-country" data-testid="ps-country">
      <div class="ps-country-head">
        <div>
          <p v-if="isNearYou" class="ps-kicker">{{ $t('public_spending.near_you') }}</p>
          <h2 v-if="country" class="ps-h2" data-testid="ps-country-name">
            <span aria-hidden="true">{{ flagFor(country) }}</span> {{ nameOf(country) }}
          </h2>
          <h2 v-else class="ps-h2">{{ $t('public_spending.pick_a_country_to_see') }}</h2>
        </div>
        <label class="ps-picker">
          <span>{{ $t('public_spending.country_label') }}</span>
          <select :value="country || ''" data-testid="ps-country-select" @change="pick($event.target.value)">
            <option value="">{{ $t('public_spending.pick_a_country') }}</option>
            <option v-for="c in pickable" :key="c.code" :value="c.code">{{ c.name }}</option>
          </select>
        </label>
      </div>

      <template v-if="country">
        <dl v-if="mine" class="ps-tiles ps-tiles--country" data-testid="ps-country-tiles">
          <div v-for="tile in countryTiles" :key="tile.key" class="ps-tile" :title="tile.hint" :data-testid="`ps-country-${tile.key}`">
            <dt>{{ tile.label }}</dt>
            <dd>{{ tile.value }}</dd>
          </div>
        </dl>

        <div class="ps-grid">
          <div class="ps-panel" data-testid="ps-near">
            <h3 class="ps-h3">{{ nearTitle }}</h3>
            <p class="ps-sub">{{ $t('public_spending.last_four_weeks') }}</p>
            <ContractList v-if="near.length" :items="near" testid="ps-near-list" />
            <p v-else class="ps-msg">{{ $t('public_spending.none_recent') }}</p>
          </div>
          <div v-if="mine?.sectors?.length" class="ps-panel" data-testid="ps-country-sectors">
            <h3 class="ps-h3">{{ $t('public_spending.by_sector') }}</h3>
            <p class="ps-sub">{{ $t('public_spending.last_twelve_months') }}</p>
            <BarList :rows="sectorRows(mine.sectors)" :format="eur" testid="ps-country-sector" />
          </div>
          <div v-if="mine?.regions?.rows?.length" class="ps-panel" data-testid="ps-country-regions">
            <h3 class="ps-h3">{{ $t('public_spending.by_region') }}</h3>
            <p class="ps-sub">{{ coverage(mine.regions, mine.value_eur) }}</p>
            <BarList :rows="regionRows(mine.regions.rows)" :format="eur" testid="ps-country-region" />
          </div>
          <div v-if="winners.companies.length || winners.authorities.length" class="ps-panel" data-testid="ps-winners">
            <h3 class="ps-h3">{{ $t('public_spending.who_wins') }}</h3>
            <p class="ps-sub">{{ $t('public_spending.by_total_eu_procurement_contract_value_won') }}</p>
            <ol class="ps-names" data-testid="ps-companies">
              <li v-for="c in winners.companies" :key="c.id">
                <router-link :to="`/company/${encodeURIComponent(c.id)}`" :data-testid="`ps-company-${c.id}`">{{ c.name }}</router-link>
                <span class="ps-names-fig">{{ eur(c.total_value_eur) }}</span>
              </li>
            </ol>
            <h3 class="ps-h3 ps-h3--gap">{{ $t('public_spending.who_buys') }}</h3>
            <p class="ps-sub">{{ $t('public_spending.by_total_contract_value_awarded') }}</p>
            <ol class="ps-names" data-testid="ps-authorities">
              <li v-for="a in winners.authorities" :key="a.id">
                <router-link :to="`/authority/${encodeURIComponent(a.id)}`" :title="originalName(a)" :data-testid="`ps-authority-${a.id}`">{{ a.name }}</router-link>
                <span class="ps-names-fig">{{ eur(a.total_value_eur) }}</span>
              </li>
            </ol>
          </div>
        </div>
      </template>
    </section>

    <!-- 3. Across Europe -->
    <section class="ps-europe" data-testid="ps-europe">
      <h2 class="ps-h2">{{ $t('public_spending.across_europe') }}</h2>
      <div class="ps-grid">
        <div class="ps-panel" data-testid="ps-europe-biggest">
          <h3 class="ps-h3">{{ $t('public_spending.biggest_europe') }}</h3>
          <p class="ps-sub">{{ $t('public_spending.last_four_weeks') }}</p>
          <ContractList v-if="europe.length" :items="europe" testid="ps-europe-list" />
          <p v-else class="ps-msg">{{ $t('public_spending.none_recent') }}</p>
        </div>
        <div v-if="overview?.countries?.length" class="ps-panel" data-testid="ps-by-country">
          <div class="ps-panel-head">
            <h3 class="ps-h3">{{ $t('public_spending.by_country') }}</h3>
            <div v-if="hasPeople" class="ps-toggle" role="group" :aria-label="$t('public_spending.by_country')">
              <button type="button" :aria-pressed="!perPerson" data-testid="ps-total" @click="perPerson = false">{{ $t('public_spending.total') }}</button>
              <button type="button" :aria-pressed="perPerson" data-testid="ps-per-person" @click="perPerson = true">{{ $t('public_spending.per_person') }}</button>
            </div>
          </div>
          <p class="ps-sub">{{ perPerson ? $t('public_spending.per_person_note') : $t('public_spending.last_twelve_months') }}</p>
          <BarList
            :rows="countriesShown" :format="countryFormat" testid="ps-country-bar" selectable
            :selected="country" :select-label="selectLabel" @select="pickFromList"
          />
          <button
            v-if="countryRows.length > COUNTRIES_SHOWN" type="button" class="ps-more" data-testid="ps-countries-more"
            @click="allCountries = !allCountries"
          >{{ allCountries ? $t('public_spending.show_fewer') : $t('public_spending.show_all', { n: countryRows.length }) }}</button>
        </div>
        <div v-if="overview?.sectors?.length" class="ps-panel" data-testid="ps-sectors">
          <h3 class="ps-h3">{{ $t('public_spending.by_sector') }}</h3>
          <p class="ps-sub">{{ $t('public_spending.last_twelve_months') }}</p>
          <BarList :rows="sectorRows(overview.sectors)" :format="eur" testid="ps-sector" />
        </div>
        <div v-if="overview?.regions?.rows?.length" class="ps-panel" data-testid="ps-regions">
          <h3 class="ps-h3">{{ $t('public_spending.by_region') }}</h3>
          <p class="ps-sub">{{ coverage(overview.regions, overview.totals.value_eur) }}</p>
          <BarList :rows="regionRows(overview.regions.rows)" :format="eur" testid="ps-region" />
        </div>
      </div>
    </section>

    <p v-if="windowNote" class="ps-method" data-testid="ps-method">{{ windowNote }}</p>
  </div>
</template>

<style scoped>
.ps { max-width: 72rem; margin: 0 auto; padding: 1.5rem 1rem 4rem; display: flex; flex-direction: column; gap: 1.75rem; }
.ps-head h1 { font-size: 1.6rem; margin: 0 0 0.35rem; }
.ps-lead { color: var(--muted); margin: 0; max-width: 46rem; }
.ps-msg { color: var(--muted); font-size: 0.88rem; margin: 0.3rem 0; }
.ps-err { color: var(--err, #b3261e); }
.ps-kicker { margin: 0 0 0.35rem; font-size: 0.74rem; font-weight: 700; letter-spacing: 0.04em; text-transform: uppercase; color: var(--muted); }
.ps-h2 { font-size: 1.25rem; margin: 0; }
.ps-h3 { font-size: 1rem; margin: 0; }
.ps-h3--gap { margin-top: 1rem; }
.ps-sub { font-size: 0.78rem; color: var(--muted); margin: 0.15rem 0 0.6rem; }

.ps-tiles { display: grid; grid-template-columns: repeat(auto-fit, minmax(9.5rem, 1fr)); gap: 0.6rem; margin: 0; }
.ps-tile { border: 1px solid var(--border); border-radius: var(--radius); padding: 0.7rem 0.85rem; background: var(--surface); }
.ps-tile dt { font-size: 0.75rem; color: var(--muted); }
.ps-tile dd { margin: 0.15rem 0 0; font-size: 1.45rem; font-weight: 700; }
.ps-tiles--country { margin: 0.9rem 0 0.2rem; }
.ps-tiles--country .ps-tile dd { font-size: 1.2rem; }

.ps-country, .ps-europe { display: flex; flex-direction: column; gap: 0.6rem; scroll-margin-top: 4.5rem; }
.ps-country { border-top: 1px solid var(--border); padding-top: 1.25rem; }
.ps-europe { border-top: 1px solid var(--border); padding-top: 1.25rem; }
.ps-country-head { display: flex; flex-wrap: wrap; justify-content: space-between; align-items: flex-end; gap: 0.6rem 1.25rem; }
.ps-picker { display: flex; align-items: center; gap: 0.45rem; font-size: 0.88rem; color: var(--muted); }
.ps-picker select { font: inherit; padding: 0.35rem 0.5rem; border: 1px solid var(--border); border-radius: var(--radius); background: var(--surface); color: var(--text); max-width: 15rem; }

.ps-grid { display: grid; grid-template-columns: 1fr; gap: 1rem; margin-top: 0.5rem; }
@media (min-width: 900px) { .ps-grid { grid-template-columns: 1fr 1fr; } }
.ps-panel { border: 1px solid var(--border); border-radius: var(--radius); padding: 0.9rem 1rem; background: var(--surface); min-width: 0; }
.ps-panel-head { display: flex; justify-content: space-between; align-items: center; gap: 0.75rem; flex-wrap: wrap; }
.ps-toggle { display: inline-flex; border: 1px solid var(--border); border-radius: var(--radius-sm); overflow: hidden; }
.ps-toggle button { font: inherit; font-size: 0.78rem; padding: 0.2rem 0.7rem; border: 0; background: none; color: var(--muted); cursor: pointer; }
.ps-toggle button[aria-pressed="true"] { background: var(--accent, #0a66c2); color: var(--on-accent); }
.ps-more { margin-top: 0.4rem; font: inherit; font-size: 0.82rem; border: 0; background: none; color: var(--accent, #0a66c2); cursor: pointer; padding: 0.25rem 0.45rem; }

.ps-names { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; }
.ps-names li { display: flex; justify-content: space-between; gap: 0.75rem; padding: 0.35rem 0; border-top: 1px solid var(--border); font-size: 0.88rem; }
.ps-names li:first-child { border-top: 0; }
.ps-names a { color: var(--text); text-decoration: none; overflow-wrap: anywhere; }
.ps-names a:hover { text-decoration: underline; }
.ps-names-fig { white-space: nowrap; color: var(--muted); font-variant-numeric: tabular-nums; }
.ps-method { font-size: 0.76rem; color: var(--muted); max-width: 52rem; margin: 0; }
</style>
