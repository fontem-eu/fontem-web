<script setup>
import { ref, onMounted, computed } from 'vue'
import ThemeToggle from '../../components/ThemeToggle.vue'
import PocketableChart from '../../components/charts/PocketableChart.vue'
import { fmtNum, fmtDate, useDocTitle } from './dqFormat.js'

useDocTitle('prices_d_q.doc_title')
const data = ref(null)
const loading = ref(true)
onMounted(async () => {
  try { const r = await fetch('/api/data-quality/price-layer'); if (r.ok) data.value = await r.json() } catch { /* */ }
  loading.value = false
})
const freshPct = computed(() => data.value ? Math.round(data.value.fresh_ratio * 100) : 0)
const coveragePct = computed(() => data.value ? Math.round(data.value.universe_coverage_ratio * 100) : 0)
const pipelineDown = computed(() => data.value && (!data.value.index_present || !data.value.universe_present))
</script>
<template>
  <div class="dq"><header class="dq-hdr"><div><router-link to="/data-quality" class="dq-back">{{ $t('nav.back_data_quality') }}</router-link><h1>{{ $t('prices_d_q.title') }}</h1><p class="dq-sub">{{ $t('prices_d_q.subtitle') }}</p></div><ThemeToggle /></header>
    <div v-if="loading" class="dq-loading">{{ $t('app.loading_2') }}</div>
    <template v-else-if="data">
      <div v-if="pipelineDown" class="dq-section">
        <i18n-t keypath="prices_d_q.files_missing" tag="div" class="dq-alert">
          <template #index>{{ data.index_present ? $t('prices_d_q.file_ok') : $t('prices_d_q.file_missing') }}</template>
          <template #universe>{{ data.universe_present ? $t('prices_d_q.file_ok') : $t('prices_d_q.file_missing') }}</template>
          <template #universe_job><code>{{ 'etl-price-universe' }}</code></template>
          <template #fetcher_job><code>{{ 'usa-stock-price-fetcher' }}</code></template>
        </i18n-t>
      </div>

      <div class="dq-stats">
        <PocketableChart
chart="stat" chart-key="px_tracked"
          :chart-props="{ value: fmtNum(data.tracked), label: $t('prices_d_q.tickers_tracked') }" :name="$t('prices_d_q.tickers_tracked')" />
        <PocketableChart
chart="stat" chart-key="px_fresh"
          :chart-props="{ value: fmtNum(data.fresh_7d), label: $t('prices_d_q.fresh_7d') }" :name="$t('prices_d_q.fresh_7d')" />
        <PocketableChart
chart="stat" chart-key="px_stale"
          :chart-props="{ value: fmtNum(data.stale_30d), label: $t('prices_d_q.stale_30d') }" :name="$t('prices_d_q.stale_30d')" />
        <PocketableChart
chart="stat" chart-key="px_nodata"
          :chart-props="{ value: fmtNum(data.no_data), label: $t('prices_d_q.no_data_on_yahoo') }" :name="$t('prices_d_q.no_data_on_yahoo')" />
        <PocketableChart
chart="stat" chart-key="px_backlog"
          :chart-props="{ value: fmtNum(data.universe_backlog), label: $t('prices_d_q.universe_backlog') }" :name="$t('prices_d_q.universe_backlog')" />
      </div>

      <div class="dq-gauges">
        <PocketableChart
chart="gauge" chart-key="px_fresh_gauge"
          :chart-props="{ value: freshPct, label: $t('prices_d_q.freshness_7d') }" :name="$t('prices_d_q.freshness_7d')" />
        <PocketableChart
chart="gauge" chart-key="px_coverage_gauge"
          :chart-props="{ value: coveragePct, label: $t('prices_d_q.graph_universe_coverage') }" :name="$t('prices_d_q.graph_universe_coverage')" />
      </div>

      <div class="dq-section">
        <h2>{{ $t('prices_d_q.detail') }}</h2>
        <p class="dq-sub">
          {{ $t('prices_d_q.coverage_detail', {
            symbols: fmtNum(data.universe_symbols),
            covered: fmtNum(data.universe_covered),
            latest: data.latest_date_overall ? fmtDate(data.latest_date_overall) : '—',
            never: fmtNum(data.never_fetched),
          }, data.universe_symbols) }}
        </p>
      </div>
    </template>
  </div>
</template>
<style scoped>
.dq { max-width: 900px; margin: 0 auto; padding: 0 1rem 4rem; }
.dq-hdr { display: flex; justify-content: space-between; align-items: flex-start; padding: 1.5rem 0 1rem; border-bottom: 1px solid var(--border); margin-bottom: 1.5rem; }
.dq-hdr h1 { font-size: 1.3rem; font-weight: 700; margin: 0.3rem 0 0; }
.dq-back { font-size: 0.85rem; color: var(--accent); text-decoration: none; }
.dq-sub { font-size: 0.82rem; color: var(--muted); margin-top: 0.15rem; }
.dq-loading { text-align: center; padding: 3rem; color: var(--muted); }
.dq-stats { display: flex; gap: 1rem; margin-bottom: 1.5rem; flex-wrap: wrap; }
.dq-gauges { display: flex; gap: 2rem; justify-content: center; margin-bottom: 2rem; }
.dq-section { margin-bottom: 2rem; }
.dq-section h2 { font-size: 1rem; font-weight: 700; margin-bottom: 0.75rem; }
.dq-alert { background: color-mix(in srgb, var(--accent) 12%, transparent); border: 1px solid var(--accent); border-radius: var(--radius); padding: 0.75rem 1rem; font-size: 0.9rem; }
</style>
