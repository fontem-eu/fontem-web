<script setup>
/**
 * One country on the countries page: its flag and name, and the five
 * figures /countries/indicators gives (population, GDP, GDP per person,
 * Human Development Index with its rank, area), each the newest its source
 * has, its year on hover. The figure the list is sorted by is the one the
 * eye lands on. A country without figures (indicators not loaded, or a
 * country the stats store does not cover) is its name alone.
 */
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { compact, eurCompact, eurWhole, decimal, count } from '../../utils/readerNumbers.js'

const props = defineProps({
  code: { type: String, required: true },
  name: { type: String, required: true },
  flag: { type: String, default: '' },
  figures: { type: Object, default: null },
  // The key the list is sorted by: population, gdp_eur, gdp_per_person_eur, hdi, area_km2.
  sortedBy: { type: String, default: '' },
})

const { t, locale } = useI18n()

const rows = computed(() => {
  const f = props.figures
  if (!f) return []
  const loc = locale.value
  return [
    { key: 'population', label: t('countries.stat_population'), at: f.population,
      text: f.population && compact(f.population.value, loc) },
    { key: 'gdp_eur', label: t('countries.stat_gdp'), at: f.gdp_eur,
      text: f.gdp_eur && eurCompact(f.gdp_eur.value, loc) },
    { key: 'gdp_per_person_eur', label: t('countries.stat_gdp_per_person'), at: f.gdp_per_person_eur,
      text: f.gdp_per_person_eur && eurWhole(f.gdp_per_person_eur.value, loc) },
    { key: 'hdi', label: t('countries.stat_hdi'), at: f.hdi,
      text: f.hdi && decimal(f.hdi.value, loc, 3),
      extra: f.hdi?.rank ? t('countries.hdi_rank', { rank: count(f.hdi.rank, loc) }) : '' },
    { key: 'area_km2', label: t('countries.stat_area'), at: f.area_km2,
      text: f.area_km2 && t('countries.km2', { n: count(f.area_km2.value, loc) }) },
  ].filter((r) => r.at)
})

const yearHint = (r) => t('countries.figure_year', { year: r.at.year })
</script>

<template>
  <router-link :to="`/country/${code}`" class="cc" :data-testid="`country-card-${code}`">
    <span class="cc-head">
      <span class="cc-flag" aria-hidden="true">{{ flag }}</span>
      <span class="cc-name">{{ name }}</span>
    </span>
    <dl v-if="rows.length" class="cc-figs">
      <div
v-for="r in rows" :key="r.key" class="cc-fig" :class="{ on: r.key === sortedBy }"
           :title="yearHint(r)" :data-testid="`country-card-${code}-${r.key}`">
        <dt>{{ r.label }}</dt>
        <dd>{{ r.text }}<span v-if="r.extra" class="cc-extra"> · {{ r.extra }}</span></dd>
      </div>
    </dl>
  </router-link>
</template>

<style scoped>
.cc {
  display: flex; flex-direction: column; gap: 0.6rem;
  padding: 0.85rem 0.95rem; border: 1px solid var(--border); border-radius: var(--radius);
  background: var(--surface); color: var(--text); text-decoration: none;
  transition: border-color 0.12s, box-shadow 0.12s;
}
.cc:hover, .cc:focus-visible { border-color: var(--accent, #0a66c2); box-shadow: 0 1px 6px rgba(0, 0, 0, 0.06); }
.cc-head { display: flex; align-items: center; gap: 0.5rem; }
.cc-flag { font-size: 1.35rem; line-height: 1; }
.cc-name { font-weight: 600; font-size: 1rem; }
.cc-figs { display: grid; grid-template-columns: 1fr 1fr; gap: 0.45rem 0.8rem; margin: 0; }
.cc-fig { min-width: 0; }
.cc-fig dt { font-size: 0.72rem; color: var(--muted); margin: 0; }
.cc-fig dd { margin: 0; font-size: 0.92rem; overflow-wrap: anywhere; }
.cc-fig.on dd { font-weight: 700; color: var(--accent, #0a66c2); }
.cc-extra { color: var(--muted); font-size: 0.8rem; }
/* A phone shows one card a row: three figures abreast keep it short. */
@media (max-width: 520px) {
  .cc { padding: 0.7rem 0.8rem; gap: 0.45rem; }
  .cc-figs { grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 0.35rem 0.6rem; }
  .cc-fig dd { font-size: 0.88rem; }
}
</style>
