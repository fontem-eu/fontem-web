<script setup>
/**
 * Every country the trade data names: the member states, whose own customs
 * declarations it is, then every partner they trade with, then Eurostat's
 * statistical codes (stores and provisions, confidential partners), which
 * are not countries but carry real trade. Names in the reader's language.
 * Above them, the member states ranked by how concentrated their wealth is
 * (WealthComparison).
 */
import { computed, onMounted, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { listCountries } from '../api/countries.js'
import { countryName, flagOf } from '../components/country/countryNames.js'
import WealthComparison from '../components/country/WealthComparison.vue'

const { locale } = useI18n()
const countries = ref([])
const state = ref('loading')
const q = ref('')

onMounted(async () => {
  try {
    countries.value = (await listCountries()).countries
    state.value = 'ready'
  } catch {
    state.value = 'error'
  }
})

const named = computed(() => countries.value
  .map((c) => ({ ...c, name: countryName(c.code, c.iso2, c.label, locale.value) }))
  .sort((a, b) => a.name.localeCompare(b.name, locale.value)))

const matching = computed(() => {
  const needle = q.value.trim().toLocaleLowerCase(locale.value)
  return needle
    ? named.value.filter((c) => c.name.toLocaleLowerCase(locale.value).includes(needle)
        || c.code.toLowerCase().includes(needle))
    : named.value
})

const groups = computed(() => [
  { key: 'members', title: 'countries.members', rows: matching.value.filter((c) => c.reporter) },
  { key: 'partners', title: 'countries.partners',
    rows: matching.value.filter((c) => !c.reporter && c.code.length === 3) },
  { key: 'codes', title: 'countries.statistical_codes',
    rows: matching.value.filter((c) => !c.reporter && c.code.length !== 3) },
].filter((g) => g.rows.length))
</script>

<template>
  <div class="countries" data-testid="countries-view">
    <h1>{{ $t('countries.title') }}</h1>
    <p class="cs-lead">{{ $t('countries.lead') }}</p>
    <WealthComparison />
    <input
v-model="q" type="search" class="cs-search" :placeholder="$t('countries.search')"
           :aria-label="$t('countries.search')" data-testid="countries-search">
    <p v-if="state === 'loading'" class="cs-msg">{{ $t('app.loading') }}</p>
    <p v-else-if="state === 'error'" class="cs-msg cs-err">{{ $t('country.load_error') }}</p>
    <template v-else>
      <section v-for="g in groups" :key="g.key" class="cs-group" :data-testid="`countries-${g.key}`">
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
  </div>
</template>

<style scoped>
.countries { max-width: 68rem; margin: 0 auto; padding: 1.5rem 1rem 3rem; }
.countries h1 { font-size: 1.6rem; margin: 0 0 0.4rem; }
.cs-lead { color: var(--muted); margin: 0 0 1rem; max-width: 46rem; }
.cs-search { width: 100%; max-width: 24rem; padding: 0.45rem 0.6rem; font: inherit; margin: 0 0 1.25rem; }
.cs-msg { color: var(--muted); }
.cs-err { color: #dc2626; }
.cs-group h2 { font-size: 1rem; margin: 1rem 0 0.5rem; }
.cs-n { color: var(--muted); font-weight: 400; font-size: 0.85rem; }
.cs-group ul { list-style: none; margin: 0; padding: 0;
  display: grid; grid-template-columns: repeat(auto-fill, minmax(13rem, 1fr)); gap: 0.15rem 1rem; }
.cs-group a { text-decoration: none; display: block; padding: 0.2rem 0; }
.cs-flag { display: inline-block; width: 1.6rem; }
</style>
