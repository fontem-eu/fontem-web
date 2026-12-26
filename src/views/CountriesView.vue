<script setup>
/**
 * The countries page: every country, the European ones as cards with their
 * figures (/countries/indicators: population, GDP, GDP per person, Human
 * Development Index, area, each the newest a published dataset has), the
 * rest of the world and Eurostat's statistical codes as plain lists.
 *
 *   - EU member states: cards;
 *   - other European countries the statistics cover (EFTA, candidates):
 *     cards;
 *   - every other trading partner, then Eurostat's statistical codes
 *     (stores and provisions, confidential partners), which are not
 *     countries but carry real trade: lists.
 *
 * The cards sort by name or by any figure (largest first; a country
 * without that figure last). The list comes from the trade data
 * (/countries) and the figures from the statistics store; either failing
 * leaves the other. Below everything, the member states compared by how
 * concentrated their wealth is (WealthComparison).
 */
import { computed, onMounted, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { listCountries, listCountryIndicators } from '../api/countries.js'
import { countryName, flagOf } from '../components/country/countryNames.js'
import CountryCard from '../components/country/CountryCard.vue'
import WealthComparison from '../components/country/WealthComparison.vue'

const { locale } = useI18n()
const countries = ref([])
const figures = ref({})
const sources = ref([])
const state = ref('loading')
const q = ref('')
const sortBy = ref('name')

const SORTS = [
  { key: 'name', label: 'countries.sort_name' },
  { key: 'population', label: 'countries.stat_population' },
  { key: 'gdp_eur', label: 'countries.stat_gdp' },
  { key: 'gdp_per_person_eur', label: 'countries.stat_gdp_per_person' },
  { key: 'hdi', label: 'countries.stat_hdi' },
  { key: 'area_km2', label: 'countries.stat_area' },
]

onMounted(async () => {
  const [list, indicators] = await Promise.allSettled([listCountries(), listCountryIndicators()])
  if (list.status === 'fulfilled') {
    countries.value = list.value.countries || []
    state.value = 'ready'
  } else {
    state.value = 'error'
  }
  if (indicators.status === 'fulfilled') {
    figures.value = Object.fromEntries((indicators.value.countries || []).map((c) => [c.code, c]))
    sources.value = indicators.value.sources || []
  }
})

const named = computed(() => countries.value
  .map((c) => ({ ...c, name: countryName(c.code, c.iso2, c.label, locale.value), figures: figures.value[c.code] || null }))
  .sort((a, b) => a.name.localeCompare(b.name, locale.value)))

const matching = computed(() => {
  const needle = q.value.trim().toLocaleLowerCase(locale.value)
  return needle
    ? named.value.filter((c) => c.name.toLocaleLowerCase(locale.value).includes(needle)
        || c.code.toLowerCase().includes(needle))
    : named.value
})

/** Largest first by the chosen figure; a country without it last, by name. */
function sorted(rows) {
  if (sortBy.value === 'name') return rows
  const value = (c) => c.figures?.[sortBy.value]?.value
  return [...rows].sort((a, b) => {
    const va = value(a)
    const vb = value(b)
    if (va == null && vb == null) return 0
    if (va == null) return 1
    if (vb == null) return -1
    return vb - va
  })
}

const cardGroups = computed(() => [
  { key: 'members', title: 'countries.members', rows: sorted(matching.value.filter((c) => c.reporter)) },
  { key: 'europe', title: 'countries.other_europe',
    rows: sorted(matching.value.filter((c) => !c.reporter && c.figures)) },
].filter((g) => g.rows.length))

const listGroups = computed(() => [
  { key: 'partners', title: 'countries.partners',
    rows: matching.value.filter((c) => !c.reporter && !c.figures && c.code.length === 3) },
  { key: 'codes', title: 'countries.statistical_codes',
    rows: matching.value.filter((c) => !c.reporter && c.code.length !== 3) },
].filter((g) => g.rows.length))
</script>

<template>
  <div class="countries" data-testid="countries-view">
    <h1>{{ $t('countries.title') }}</h1>
    <p class="cs-lead">{{ $t('countries.lead') }}</p>

    <div class="cs-controls">
      <input
v-model="q" type="search" class="cs-search" :placeholder="$t('countries.search')"
             :aria-label="$t('countries.search')" data-testid="countries-search">
      <label class="cs-sort">
        <span>{{ $t('countries.sort_by') }}</span>
        <select v-model="sortBy" data-testid="countries-sort">
          <option v-for="s in SORTS" :key="s.key" :value="s.key">{{ $t(s.label) }}</option>
        </select>
      </label>
    </div>

    <p v-if="state === 'loading'" class="cs-msg">{{ $t('app.loading') }}</p>
    <p v-else-if="state === 'error'" class="cs-msg cs-err">{{ $t('country.load_error') }}</p>
    <template v-else>
      <section v-for="g in cardGroups" :key="g.key" class="cs-group" :data-testid="`countries-${g.key}`">
        <h2>{{ $t(g.title) }} <span class="cs-n">{{ g.rows.length }}</span></h2>
        <div class="cs-cards">
          <CountryCard
v-for="c in g.rows" :key="c.code" :code="c.code" :name="c.name" :flag="flagOf(c.iso2)"
                       :figures="c.figures" :sorted-by="sortBy" />
        </div>
      </section>
      <p v-if="sources.length && cardGroups.length" class="cs-sources" data-testid="countries-sources">
        {{ $t('countries.sources_note') }}
      </p>
      <section v-for="g in listGroups" :key="g.key" class="cs-group" :data-testid="`countries-${g.key}`">
        <h2>{{ $t(g.title) }} <span class="cs-n">{{ g.rows.length }}</span></h2>
        <ul>
          <li v-for="c in g.rows" :key="c.code">
            <router-link :to="`/country/${c.code}`">
              <span class="cs-flag">{{ flagOf(c.iso2) }}</span>{{ c.name }}
            </router-link>
          </li>
        </ul>
      </section>
    </template>

    <WealthComparison class="cs-wealth" />
  </div>
</template>

<style scoped>
.countries { max-width: 72rem; margin: 0 auto; padding: 1.5rem 1rem 3rem; }
.countries h1 { font-size: 1.6rem; margin: 0 0 0.4rem; }
.cs-lead { color: var(--muted); margin: 0 0 1rem; max-width: 46rem; }
.cs-controls { display: flex; flex-wrap: wrap; gap: 0.75rem 1.25rem; align-items: center; margin: 0 0 1.25rem; }
.cs-search { flex: 1 1 16rem; max-width: 24rem; padding: 0.45rem 0.6rem; font: inherit; }
.cs-sort { display: flex; align-items: center; gap: 0.45rem; font-size: 0.9rem; color: var(--muted); }
.cs-sort select { font: inherit; padding: 0.35rem 0.5rem; border: 1px solid var(--border); border-radius: var(--radius);
  background: var(--surface); color: var(--text); }
.cs-msg { color: var(--muted); }
.cs-err { color: #dc2626; }
.cs-group h2 { font-size: 1.05rem; margin: 1.4rem 0 0.7rem; }
.cs-n { color: var(--muted); font-weight: 400; font-size: 0.85rem; }
.cs-cards { display: grid; grid-template-columns: repeat(auto-fill, minmax(15.5rem, 1fr)); gap: 0.75rem; }
.cs-group ul { list-style: none; margin: 0; padding: 0;
  display: grid; grid-template-columns: repeat(auto-fill, minmax(13rem, 1fr)); gap: 0.15rem 1rem; }
.cs-group ul a { text-decoration: none; display: block; padding: 0.2rem 0; }
.cs-flag { display: inline-block; width: 1.6rem; }
.cs-sources { color: var(--muted); font-size: 0.78rem; margin: 0.9rem 0 0; max-width: 52rem; }
.cs-wealth { margin-top: 2.5rem; padding-top: 1.5rem; border-top: 1px solid var(--border); }
@media (max-width: 520px) {
  .cs-cards { grid-template-columns: 1fr; }
}
</style>
