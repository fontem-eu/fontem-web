<script setup>
import { ref, onMounted, computed } from 'vue'
import { useI18n } from 'vue-i18n'
import ThemeToggle from '../../components/ThemeToggle.vue'
import PocketableChart from '../../components/charts/PocketableChart.vue'
import { fmtNum, fmtDate, fmtDateTime, useDocTitle } from './dqFormat.js'

const { t } = useI18n()

useDocTitle('legislative_d_q.doc_title')
const data = ref(null)
const loading = ref(true)
onMounted(async () => {
  try { const r = await fetch('/api/data-quality/legislative'); if (r.ok) data.value = await r.json() } catch { /* */ }
  loading.value = false
})
const eliPct = computed(() => data.value?.eli_coverage != null ? Math.round(data.value.eli_coverage * 100) : 0)
const decadeBars = computed(() => (data.value?.works_by_decade || []).map(d => ({ label: d.decade, value: d.works })))
const yearBars = computed(() => (data.value?.works_by_year || []).map(d => ({ label: d.year, value: d.works })))
const lastRun = computed(() => data.value?.pipeline?.last_run || null)
const pipelineState = computed(() => {
  if (!data.value?.pipeline) return 'unknown'
  if (!lastRun.value) return 'never'
  return lastRun.value.status === 'success' ? 'ok' : lastRun.value.status
})
// A run's status as events.etl_run records it; any other value as sent.
const RUN_STATUS_KEYS = {
  failed: 'legislative_d_q.run_failed',
  running: 'legislative_d_q.run_running',
}
const runStatusLabel = (status) => (RUN_STATUS_KEYS[status] ? t(RUN_STATUS_KEYS[status]) : status)
</script>
<template>
  <div class="dq"><header class="dq-hdr"><div><router-link to="/data-quality" class="dq-back">{{ $t('nav.back_data_quality') }}</router-link><h1>{{ $t('legislative_d_q.title') }}</h1><p class="dq-sub">{{ $t('legislative_d_q.subtitle') }}</p></div><ThemeToggle /></header>
    <div v-if="loading" class="dq-loading">{{ $t('app.loading_2') }}</div>
    <template v-else-if="data">
      <div v-if="pipelineState !== 'unknown'" class="dq-section">
        <div :class="['dq-alert', pipelineState === 'ok' ? 'dq-alert-ok' : '']">
          <template v-if="pipelineState === 'ok'">✓ {{ $t('legislative_d_q.pipeline_ok_at', { when: fmtDateTime(lastRun.finished_at || lastRun.started_at) }) }}</template>
          <template v-else-if="pipelineState === 'never'">⚠ {{ $t('legislative_d_q.pipeline_never') }}</template>
          <template v-else>⚠ {{ $t('legislative_d_q.pipeline_bad_status', { status: runStatusLabel(lastRun.status), when: fmtDateTime(lastRun.started_at) }) }}</template>
        </div>
      </div>

      <div class="dq-stats">
        <PocketableChart
chart="stat" chart-key="leg_latest"
          :chart-props="{ value: data.latest_work_date ? fmtDate(data.latest_work_date) : '—', label: $t('legislative_d_q.latest_act') }" :name="$t('legislative_d_q.latest_act')" />
        <PocketableChart
chart="stat" chart-key="leg_works"
          :chart-props="{ value: fmtNum(data.works), label: $t('legislative_d_q.legal_acts_works') }" :name="$t('legislative_d_q.legal_acts_works')" />
        <PocketableChart
chart="stat" chart-key="leg_expressions"
          :chart-props="{ value: fmtNum(data.expressions), label: $t('legislative_d_q.language_versions') }" :name="$t('legislative_d_q.language_versions')" />
        <PocketableChart
chart="stat" chart-key="leg_manifestations"
          :chart-props="{ value: fmtNum(data.manifestations), label: $t('legislative_d_q.published_formats') }" :name="$t('legislative_d_q.published_formats')" />
        <PocketableChart
chart="stat" chart-key="leg_triples"
          :chart-props="{ value: fmtNum(data.triples), label: $t('legislative_d_q.mirror_triples') }" :name="$t('legislative_d_q.mirror_triples')" />
      </div>

      <div class="dq-gauges">
        <PocketableChart
chart="gauge" chart-key="leg_eli_gauge"
          :chart-props="{ value: eliPct, label: $t('legislative_d_q.acts_with_eli') }" :name="$t('legislative_d_q.acts_with_eli')" />
      </div>

      <div v-if="decadeBars.length" class="dq-section">
        <h2>{{ $t('legislative_d_q.by_decade') }}</h2>
        <PocketableChart chart="bars" chart-key="leg_by_decade" :chart-props="{ items: decadeBars }" :name="$t('legislative_d_q.by_decade')" />
      </div>

      <div v-if="yearBars.length" class="dq-section">
        <h2>{{ $t('legislative_d_q.by_year') }}</h2>
        <PocketableChart chart="bars" chart-key="leg_by_year" :chart-props="{ items: yearBars }" :name="$t('legislative_d_q.by_year')" />
      </div>

      <div class="dq-section">
        <h2>{{ $t('legislative_d_q.detail') }}</h2>
        <p class="dq-sub">
          {{ $t('legislative_d_q.span_range', {
            from: data.earliest_work_date ? fmtDate(data.earliest_work_date) : '—',
            to: data.latest_work_date ? fmtDate(data.latest_work_date) : '—',
          }) }} ·
          <i18n-t keypath="legislative_d_q.named_graph" tag="span">
            <template #graph><code>{{ data.graph }}</code></template>
          </i18n-t>
        </p>
        <p class="dq-sub">{{ $t('legislative_d_q.eli_note') }}</p>
      </div>
    </template>
    <div v-else class="dq-loading">{{ $t('legislative_d_q.unavailable') }}</div>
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
.dq-gauges { display: flex; gap: 1rem; margin-bottom: 1.5rem; flex-wrap: wrap; }
.dq-section { margin-bottom: 1.75rem; }
.dq-section h2 { font-size: 1rem; font-weight: 600; margin-bottom: 0.6rem; }
.dq-alert { padding: 0.6rem 0.9rem; border-radius: var(--radius); font-size: 0.85rem; background: color-mix(in srgb, var(--accent) 12%, transparent); border: 1px solid var(--border); }
.dq-alert-ok { background: color-mix(in srgb, #2da44e 10%, transparent); }
code { font-size: 0.78rem; }
</style>
