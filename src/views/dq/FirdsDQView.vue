<script setup>
import { ref, onMounted, computed } from 'vue'
import SourcePipelinePanel from '../../components/SourcePipelinePanel.vue'
import ThemeToggle from '../../components/ThemeToggle.vue'
import PocketableChart from '../../components/charts/PocketableChart.vue'
import { fmtNum, useDocTitle } from './dqFormat.js'

useDocTitle('firds_d_q.doc_title')
const data = ref(null)
const loading = ref(true)
onMounted(async () => {
  try { const r = await fetch('/api/data-quality/firds'); if (r.ok) data.value = await r.json() } catch { /* */ }
  loading.value = false
})
const tickerPct = computed(() => data.value ? data.value.ticker_rate : 0)
const typeBars = computed(() => (data.value?.by_instrument_type || []).map(t => ({ label: t.type, value: t.count })))
const venueBars = computed(() => (data.value?.by_venue || []).map(v => ({ label: v.venue, value: v.count })))
</script>
<template>
  <div class="dq"><header class="dq-hdr"><div><router-link to="/data-quality" class="dq-back">{{ $t('nav.back_data_quality') }}</router-link><h1>{{ $t('firds_d_q.firds_instruments') }}</h1><p class="dq-sub">{{ $t('firds_d_q.esma_financial_instruments_reference_dat') }}</p></div><ThemeToggle /></header>
    <div v-if="loading" class="dq-loading">{{ $t('app.loading_2') }}</div>
    <template v-else-if="data">
      <SourcePipelinePanel source-id="firds" />

      <div class="dq-stats">
        <PocketableChart
          chart="stat"
          chart-key="firds_total"
          :chart-props="{ value: fmtNum(data.total), label: $t('firds_d_q.total_instruments_with_isin') }"
          :name="$t('firds_d_q.total_instruments_with_isin')"
        />
        <PocketableChart
          chart="stat"
          chart-key="firds_with_ticker"
          :chart-props="{ value: fmtNum(data.with_ticker), label: $t('firds_d_q.with_ticker') }"
          :name="$t('firds_d_q.with_ticker')"
        />
        <PocketableChart
          chart="stat"
          chart-key="firds_without_ticker"
          :chart-props="{ value: fmtNum(data.without_ticker), label: $t('firds_d_q.without_ticker') }"
          :name="$t('firds_d_q.without_ticker')"
        />
      </div>
      <div class="dq-gauges">
        <PocketableChart
          chart="gauge"
          chart-key="firds_ticker_coverage"
          :chart-props="{ value: tickerPct, label: $t('firds_d_q.ticker_coverage') }"
          :name="$t('firds_d_q.ticker_coverage')"
        />
      </div>
      <section class="dq-section">
        <h2>{{ $t('firds_d_q.by_instrument_type') }}</h2>
        <PocketableChart
          chart="bar_h"
          chart-key="firds_by_type"
          :chart-props="{ data: typeBars, maxBars: 15 }"
          :name="$t('firds_d_q.by_instrument_type')"
        />
      </section>
      <section class="dq-section">
        <h2>{{ $t('firds_d_q.top_trading_venues_mic') }}</h2>
        <PocketableChart
          chart="bar_h"
          chart-key="firds_by_venue"
          :chart-props="{ data: venueBars, maxBars: 10 }"
          :name="$t('firds_d_q.top_trading_venues_mic')"
        />
      </section>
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
</style>
