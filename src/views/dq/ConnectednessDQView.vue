<script setup>
import { ref, onMounted, computed } from 'vue'
import { useI18n } from 'vue-i18n'
import ThemeToggle from '../../components/ThemeToggle.vue'
import PocketableChart from '../../components/charts/PocketableChart.vue'
import { fmtNum as fmt, fmtPct, fmtDateTime, useDocTitle } from './dqFormat.js'
import { apiError } from '../../api/apiError.js'

const { t } = useI18n()
useDocTitle('connectedness_d_q.doc_title')

const data = ref(null)
const loading = ref(true)
const error = ref(null)

async function load() {
  try {
    const r = await fetch('/api/data-quality/connectedness')
    if (!r.ok) throw await apiError(r)
    data.value = await r.json()
  } catch (e) {
    error.value = e.message || t('connectedness_d_q.load_failed')
  } finally {
    loading.value = false
  }
}
onMounted(load)


const totalNodes = computed(
  () => (data.value?.per_type || []).reduce((s, t) => s + (t.count || 0), 0),
)
const totalIsolated = computed(
  () => (data.value?.per_type || []).reduce((s, t) => s + (t.isolated_count || 0), 0),
)
const isolatedPct = computed(
  () => totalNodes.value ? (totalIsolated.value / totalNodes.value) * 100 : 0,
)

function histogramBars(type) {
  return type.histogram.map((b) => ({ label: b.bucket, value: b.count }))
}

const generatedAt = computed(() => {
  if (!data.value?.generated_at) return null
  return fmtDateTime(data.value.generated_at)
})
</script>

<template>
  <div class="dq">
    <header class="dq-hdr">
      <div>
        <router-link to="/data-quality" class="dq-back">{{ $t('nav.back_data_quality') }}</router-link>
        <h1>{{ $t('connectedness_d_q.graph_connectedness') }}</h1>
        <p class="dq-sub">{{ $t('connectedness_d_q.subtitle') }}</p>
      </div>
      <ThemeToggle />
    </header>

    <div v-if="loading" class="dq-loading">{{ $t('app.loading_2') }}</div>
    <div v-else-if="error" class="dq-error" role="alert">
      {{ $t('connectedness_d_q.load_error', { error }) }}
    </div>

    <template v-else-if="data">
      <div class="dq-stats">
        <PocketableChart chart-key="conn_total_nodes" chart="stat" :chart-props="{ value: fmt(totalNodes), label: $t('connectedness_d_q.total_nodes') }" :name="$t('connectedness_d_q.total_nodes')" />
        <PocketableChart chart-key="conn_isolated" chart="stat" :chart-props="{ value: fmt(totalIsolated), label: $t('connectedness_d_q.isolated') }" :name="$t('connectedness_d_q.isolated')" />
        <PocketableChart chart-key="conn_isolated_pct" chart="stat" :chart-props="{ value: fmtPct(isolatedPct), label: $t('connectedness_d_q.isolated_2') }" :name="$t('connectedness_d_q.isolated_2')" />
      </div>

      <p v-if="generatedAt" class="dq-cachenote">
        {{ $t('connectedness_d_q.snapshot_note', { when: generatedAt }) }}
      </p>

      <section class="dq-section">
        <h2>{{ $t('connectedness_d_q.per_type_summary') }}</h2>
        <div class="dq-table-wrap">
          <table class="dq-table">
            <thead>
              <tr>
                <th>{{ $t('app.entity_type') }}</th>
                <th class="num">{{ $t('connectedness_d_q.count') }}</th>
                <th class="num">{{ $t('connectedness_d_q.isolated') }}</th>
                <th class="num">{{ $t('connectedness_d_q.isolated_2') }}</th>
                <th class="num">{{ $t('connectedness_d_q.min') }}</th>
                <th class="num">{{ $t('connectedness_d_q.median') }}</th>
                <th class="num">{{ $t('connectedness_d_q.mean') }}</th>
                <th class="num">{{ $t('connectedness_d_q.p95') }}</th>
                <th class="num">{{ $t('connectedness_d_q.max') }}</th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="et in data.per_type" :key="et.entity_type">
                <td translate="no">{{ et.entity_type }}</td>
                <td class="num">{{ fmt(et.count) }}</td>
                <td class="num">{{ fmt(et.isolated_count) }}</td>
                <td class="num" :class="{ 'hot': et.isolated_pct > 50 }">
                  {{ fmtPct(et.isolated_pct) }}
                </td>
                <td class="num">{{ fmt(et.min_degree) }}</td>
                <td class="num">{{ fmt(et.median_degree) }}</td>
                <td class="num">{{ fmt(et.mean_degree, 2) }}</td>
                <td class="num">{{ fmt(et.p95_degree) }}</td>
                <td class="num">{{ fmt(et.max_degree) }}</td>
              </tr>
            </tbody>
          </table>
        </div>
      </section>

      <section class="dq-section">
        <h2>{{ $t('connectedness_d_q.degree_distribution_per_type') }}</h2>
        <p class="dq-help">{{ $t('connectedness_d_q.histogram_help') }}</p>
        <div class="dq-hist-grid">
          <div v-for="et in data.per_type" :key="et.entity_type" class="dq-hist-card">
            <h3 translate="no">{{ et.entity_type }}</h3>
            <PocketableChart chart-key="conn_histogram" :data-params="{ entity_type: et.entity_type }" chart="bar_h" :chart-props="{ data: histogramBars(et), maxBars: 8 }" :name="et.entity_type" />
          </div>
        </div>
      </section>
    </template>
  </div>
</template>

<style scoped>
.dq { max-width: 1100px; margin: 0 auto; padding: 0 1rem 4rem; }
.dq-hdr { display: flex; justify-content: space-between; align-items: flex-start; padding: 1.5rem 0 1rem; border-bottom: 1px solid var(--border); margin-bottom: 1.5rem; }
.dq-hdr h1 { font-size: 1.3rem; font-weight: 700; margin: 0.3rem 0 0; }
.dq-back { font-size: 0.85rem; color: var(--accent); text-decoration: none; }
.dq-sub { font-size: 0.82rem; color: var(--muted); margin-top: 0.15rem; max-width: 640px; line-height: 1.45; }
.dq-loading, .dq-error { text-align: center; padding: 3rem; color: var(--muted); }
.dq-error { color: #dc2626; }
.dq-cachenote { font-size: 0.75rem; color: var(--muted); margin: 0 0 1.25rem; font-style: italic; }

.dq-stats { display: flex; gap: 1rem; margin-bottom: 1rem; flex-wrap: wrap; }
.dq-section { margin-bottom: 2.5rem; }
.dq-section h2 { font-size: 1rem; font-weight: 700; margin-bottom: 0.75rem; }
.dq-help { font-size: 0.8rem; color: var(--muted); margin: -0.25rem 0 0.75rem; max-width: 640px; }

.dq-table-wrap { overflow-x: auto; border: 1px solid var(--border); border-radius: var(--radius); }
.dq-table { width: 100%; border-collapse: collapse; font-size: 0.85rem; }
.dq-table th, .dq-table td { padding: 0.5rem 0.75rem; text-align: left; border-bottom: 1px solid var(--border); }
.dq-table thead th { background: var(--surface); font-weight: 600; color: var(--muted); font-size: 0.75rem; text-transform: uppercase; letter-spacing: 0.03em; }
.dq-table tbody tr:last-child td { border-bottom: none; }
.dq-table .num { text-align: right; font-variant-numeric: tabular-nums; }
.dq-table .hot { color: #dc2626; font-weight: 600; }

.dq-hist-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(320px, 1fr)); gap: 1rem; }
.dq-hist-card { padding: 0.85rem 1rem 0.5rem; background: var(--surface); border: 1px solid var(--border); border-radius: var(--radius); }
.dq-hist-card h3 { font-size: 0.85rem; font-weight: 700; margin: 0 0 0.35rem; color: var(--accent); }
</style>
