<script setup>
/**
 * The member states ranked by how much of their wealth a group holds, from
 * fontem-api /countries/wealth: the top 1%, the top 10% or the bottom 50%
 * of adults (WID.world), or the top 10% of households (ECB, 21 members).
 * The measure lives in the URL (?wealth=top1) so a ranking can be linked.
 * Each row opens the country's Wealth tab.
 */
import { computed, onMounted, ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { useI18n } from 'vue-i18n'
import { listCountryWealth } from '../../api/countries.js'
import { categorical } from '../../utils/vizPalette.js'
import { countryName, flagOf } from './countryNames.js'

const route = useRoute()
const router = useRouter()
const { t, locale } = useI18n()

const rows = ref([])
const state = ref('loading')

onMounted(async () => {
  try {
    rows.value = (await listCountryWealth()).countries
    state.value = rows.value.length ? 'ready' : 'empty'
  } catch {
    state.value = 'error'
  }
})

const pct = (x, digits = 1) => new Intl.NumberFormat(locale.value, {
  style: 'percent', maximumFractionDigits: digits,
}).format(x)

const METRICS = [
  { key: 'top1', source: 'wid', field: 'top1', group: 'group_top', size: 0.01 },
  { key: 'top10', source: 'wid', field: 'top10', group: 'group_top', size: 0.1 },
  { key: 'bottom50', source: 'wid', field: 'bottom50', group: 'group_bottom', size: 0.5 },
  { key: 'households', source: 'ecb', field: 'top10', group: 'group_top', size: 0.1 },
]
const metrics = computed(() => METRICS.map((m) => ({
  ...m,
  label: m.source === 'ecb' ? t('wealth.top_households', { pct: pct(m.size) })
    : t(`wealth.${m.group}`, { pct: pct(m.size, 3) }),
})))
const metric = computed(() => metrics.value.find((m) => m.key === route.query.wealth) || metrics.value[0])

function choose(key) {
  void router.replace({ query: { ...route.query, wealth: key === 'top1' ? undefined : key } })
}

const ranked = computed(() => {
  const m = metric.value
  const out = rows.value
    .filter((c) => c[m.source]?.[m.field] != null)
    .map((c) => ({
      code: c.code, value: c[m.source][m.field],
      when: m.source === 'ecb' ? c.ecb.period : c.wid.year,
      name: `${flagOf(c.iso2)} ${countryName(c.code, c.iso2, c.code, locale.value)}`,
    }))
    .sort((a, b) => b.value - a.value)
  const max = Math.max(...out.map((r) => r.value), 0) || 1
  return out.map((r) => ({ ...r, width: (r.value / max) * 100 }))
})

/** The year or quarter most rows are from, for the caption. */
const when = computed(() => {
  const counts = new Map()
  for (const r of ranked.value) counts.set(r.when, (counts.get(r.when) || 0) + 1)
  return [...counts.entries()].sort((a, b) => b[1] - a[1])[0]?.[0]
})
const barColor = computed(() => categorical(0))
</script>

<template>
  <section class="wc" data-testid="wealth-comparison">
    <h2>{{ $t('countries.wealth_heading') }}</h2>
    <p class="wc-lead">{{ $t('countries.wealth_lead') }}</p>
    <p v-if="state === 'loading'" class="wc-msg">{{ $t('app.loading') }}</p>
    <p v-else-if="state === 'error'" class="wc-msg">{{ $t('wealth.load_error') }}</p>
    <template v-else-if="state === 'ready'">
      <fieldset class="wc-chips">
        <legend class="sr-only">{{ $t('countries.wealth_measure') }}</legend>
        <button
          v-for="m in metrics" :key="m.key" type="button" class="wc-chip"
          :class="{ on: m.key === metric.key }" :aria-pressed="m.key === metric.key"
          :data-testid="`wealth-metric-${m.key}`" @click="choose(m.key)"
        >
          {{ m.label }}
        </button>
      </fieldset>
      <p class="wc-caption">
        {{ $t(metric.source === 'ecb' ? 'countries.wealth_caption_households' : 'countries.wealth_caption',
              { group: metric.label, when }) }}
      </p>
      <ol class="wc-list" data-testid="wealth-ranking">
        <li v-for="r in ranked" :key="r.code">
          <router-link :to="`/country/${r.code}/wealth`" class="wc-name">{{ r.name }}</router-link>
          <span class="wc-track"><span class="wc-bar" :style="{ width: `${r.width}%`, background: barColor }" /></span>
          <span class="wc-v">{{ pct(r.value) }}<small v-if="r.when !== when"> · {{ r.when }}</small></span>
        </li>
      </ol>
      <p class="wc-source">
        {{ $t(metric.source === 'ecb' ? 'wealth.source_ecb' : 'wealth.source_wid') }}
      </p>
    </template>
  </section>
</template>

<style scoped>
.wc { margin: 0 0 1.75rem; }
.wc h2 { font-size: 1.1rem; margin: 0 0 0.3rem; }
.wc-lead { color: var(--muted); margin: 0 0 0.75rem; max-width: 46rem; font-size: 0.9rem; }
.wc-msg { color: var(--muted); }
.wc-chips { display: flex; flex-wrap: wrap; gap: 0.35rem; margin: 0 0 0.6rem; padding: 0; border: 0; min-width: 0; }
.wc-chip { font: inherit; font-size: 0.8rem; padding: 0.2rem 0.7rem; border-radius: var(--radius-sm); cursor: pointer;
  border: 1px solid var(--border, rgba(127, 127, 127, 0.35)); background: transparent; color: var(--text); }
.wc-chip.on { background: var(--accent); border-color: var(--accent); color: var(--bg); font-weight: 600; }
.wc-chip:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; }
.wc-caption { margin: 0 0 0.4rem; font-size: 0.78rem; color: var(--muted); }
.wc-list { list-style: none; margin: 0; padding: 0; display: grid; gap: 0.2rem;
  grid-template-columns: minmax(9rem, 13rem) 1fr auto; column-gap: 0.75rem; }
.wc-list li { display: contents; }
.wc-name { text-decoration: none; font-size: 0.86rem; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.wc-track { display: flex; align-items: center; }
.wc-bar { display: block; height: 0.75rem; border-radius: 0 4px 4px 0; min-width: 2px; }
.wc-v { font-size: 0.82rem; font-variant-numeric: tabular-nums; text-align: right; white-space: nowrap; }
.wc-v small { color: var(--muted); }
.wc-source { margin: 0.6rem 0 0; font-size: 0.78rem; color: var(--muted); }
@media (max-width: 30rem) {
  .wc-list { grid-template-columns: minmax(7rem, 1fr) 1fr auto; }
}
</style>
