<script setup>
import { ref, onMounted, computed } from 'vue'
import { useI18n } from 'vue-i18n'
import SourcePipelinePanel from '../../components/SourcePipelinePanel.vue'
import ThemeToggle from '../../components/ThemeToggle.vue'
import PocketableChart from '../../components/charts/PocketableChart.vue'
import { fmtNum, filingFieldBars, useDocTitle } from './dqFormat.js'

const { t } = useI18n()
useDocTitle('edgar_d_q.doc_title')
const data = ref(null)
const loading = ref(true)
onMounted(async () => {
  try { const r = await fetch('/api/data-quality/edgar'); if (r.ok) data.value = await r.json() } catch { /* */ }
  loading.value = false
})
const fieldBars = computed(() => filingFieldBars(t, data.value?.field_coverage))
</script>
<template>
  <div class="dq"><header class="dq-hdr"><div><router-link to="/data-quality" class="dq-back">{{ $t('nav.back_data_quality') }}</router-link><h1>{{ $t('edgar_d_q.us_edgar_financials') }}</h1><p class="dq-sub">{{ $t('edgar_d_q.sec_financial_statements_xbrl_field_cove') }}</p></div><ThemeToggle /></header>
    <div v-if="loading" class="dq-loading">{{ $t('app.loading_2') }}</div>
    <template v-else-if="data">
      <SourcePipelinePanel source-id="us-companies" />

      <div class="dq-stats"><PocketableChart
chart-key="edgar_companies"
        chart="stat"
        :chart-props="{ value: fmtNum(data.companies), label: $t('edgar_d_q.us_companies') }"
        :name="$t('edgar_d_q.us_companies')"
      /><PocketableChart
chart-key="edgar_financial_years"
        chart="stat"
        :chart-props="{ value: fmtNum(data.financial_years), label: $t('data_quality.financial_years') }"
        :name="$t('data_quality.financial_years')"
      /></div>
      <section class="dq-section"><h2>{{ $t('app.filings_by_year') }}</h2><PocketableChart
chart-key="edgar_by_year"
        chart="ts_bar"
        :chart-props="{ data: data.by_year, valueLabel: $t('data_quality.filings') }"
        :name="$t('app.filings_by_year')"
      /></section>
      <section class="dq-section"><h2>{{ $t('app.xbrl_field_coverage') }}</h2><PocketableChart
chart-key="edgar_field_coverage"
        chart="bar_h"
        :chart-props="{ data: fieldBars, format: 'pct', color: '#16a34a' }"
        :name="$t('app.xbrl_field_coverage')"
      /></section>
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
.dq-section { margin-bottom: 2rem; }
.dq-section h2 { font-size: 1rem; font-weight: 700; margin-bottom: 0.75rem; }
</style>
