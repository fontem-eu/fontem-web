<script setup>
import { ref, onMounted } from 'vue'
import ThemeToggle from '../components/ThemeToggle.vue'
import { fmtMoney } from '../utils/format.js'
import { fmtNum, useDocTitle } from './dq/dqFormat.js'
import { apiError } from '../api/apiError.js'

useDocTitle('data_quality.doc_title')

const data = ref(null)
const state = ref('loading')

onMounted(async () => {
  try {
    const res = await fetch('/api/data-quality')
    if (!res.ok) throw await apiError(res)
    data.value = await res.json()
    state.value = 'done'
  } catch {
    state.value = 'error'
  }
})
</script>

<template>
  <div class="dq">
    <header class="dq-header">
      <div>
        <router-link to="/admin" class="dq-back">{{ $t('nav.back_home') }}</router-link>
        <h1>{{ $t('data_quality.data_quality_dashboard') }}</h1>
        <p class="dq-subtitle">{{ $t('data_quality.platform_health_data_coverage_and_transp') }}</p>
      </div>
      <ThemeToggle />
    </header>

    <div v-if="state === 'loading'" class="dq-msg">{{ $t('data_quality.loading_metrics') }}</div>
    <div v-else-if="state === 'error'" class="dq-msg">{{ $t('data_quality.failed_to_load_data_quality_metrics') }}</div>

    <div v-else-if="data" class="dq-grid">
      <!-- ── Graph Stats ── -->
      <section class="dq-section">
        <h2>{{ $t('data_quality.knowledge_graph') }}</h2>
        <div class="dq-stats">
          <div v-for="(count, label) in data.graph.nodes" :key="label" class="dq-stat">
            <span class="dq-stat__num">{{ fmtNum(count) }}</span>
            <!-- A graph label (:Company, :Contract): an identifier. -->
            <span class="dq-stat__label" translate="no">{{ label }}</span>
          </div>
          <div class="dq-stat">
            <span class="dq-stat__num">{{ fmtNum(data.graph.relationships) }}</span>
            <span class="dq-stat__label">{{ $t('data_quality.relationships') }}</span>
          </div>
        </div>
      </section>

      <!-- ── Data Freshness ── -->
      <section class="dq-section">
        <h2>{{ $t('data_quality.data_freshness') }}</h2>
        <div class="dq-kv">
          <div class="dq-kv__row">
            <span>{{ $t('data_quality.contract_date_range') }}</span>
            <span>{{ $t('data_quality.date_range', { from: data.freshness.contract_date_range?.earliest || '—', to: data.freshness.contract_date_range?.latest || '—' }) }}</span>
          </div>
          <div class="dq-kv__row">
            <span>{{ $t('data_quality.last_data_load') }}</span>
            <span>{{ data.freshness.latest_contract_load?.substring(0, 19) || '—' }}</span>
          </div>
          <div v-for="src in data.freshness.financial_sources" :key="src.source" class="dq-kv__row">
            <span>{{ $t('data_quality.source_financials', { source: src.source }) }}</span>
            <span>{{ $t('data_quality.years_count', { count: fmtNum(src.n) }, src.n ?? 0) }}</span>
          </div>
        </div>
      </section>

      <!-- ── Entity Resolution ── -->
      <section class="dq-section">
        <h2>{{ $t('app.entity_resolution') }}</h2>
        <div class="dq-stats">
          <div class="dq-stat">
            <span class="dq-stat__num">{{ fmtNum(data.matching.companies_with_lei) }}</span>
            <span class="dq-stat__label">{{ $t('data_quality.companies_with_lei') }}</span>
          </div>
          <div class="dq-stat">
            <span class="dq-stat__num">{{ fmtNum(data.matching.companies_with_vat) }}</span>
            <span class="dq-stat__label">{{ $t('data_quality.companies_with_vat') }}</span>
          </div>
          <div class="dq-stat">
            <span class="dq-stat__num">{{ fmtNum(data.matching.procurement_only_companies) }}</span>
            <span class="dq-stat__label">{{ $t('data_quality.procurement_only') }}</span>
          </div>
          <div class="dq-stat" :class="{'dq-stat--warn': data.matching.same_as_pending > 0}">
            <router-link to="/admin/entity-resolution" style="text-decoration: none; color: inherit">
              <span class="dq-stat__num">{{ fmtNum(data.matching.same_as_pending) }}</span>
              <span class="dq-stat__label">{{ $t('data_quality.pending_review_same_as') }}</span>
            </router-link>
          </div>
        </div>
      </section>

      <!-- ── Coverage by Country ── -->
      <section class="dq-section dq-section--wide">
        <h2>{{ $t('data_quality.procurement_coverage_by_country') }}</h2>
        <div class="dq-table-wrap">
          <table class="dq-table">
            <thead>
              <tr>
                <th>{{ $t('data_quality.country') }}</th>
                <th>{{ $t('app.contracts') }}</th>
                <th>{{ $t('app.total_value_eur') }}</th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="row in data.coverage.contracts_by_country" :key="row.country">
                <td>{{ row.country }}</td>
                <td class="num">{{ fmtNum(row.contracts) }}</td>
                <td class="num">{{ row.total_value ? fmtMoney(row.total_value) : '—' }}</td>
              </tr>
            </tbody>
          </table>
        </div>
      </section>

      <!-- ── Top Sectors ── -->
      <section class="dq-section dq-section--wide">
        <h2>{{ $t('data_quality.top_procurement_sectors_cpv') }}</h2>
        <div class="dq-table-wrap">
          <table class="dq-table">
            <thead>
              <tr>
                <th>{{ $t('data_quality.cpv_code') }}</th>
                <th>{{ $t('app.description') }}</th>
                <th>{{ $t('app.contracts') }}</th>
                <th>{{ $t('app.total_value_eur') }}</th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="row in data.coverage.top_cpv_sectors" :key="row.code">
                <td class="mono">{{ row.code }}</td>
                <td>{{ row.description || '—' }}</td>
                <td class="num">{{ fmtNum(row.contracts) }}</td>
                <td class="num">{{ row.total_value ? fmtMoney(row.total_value) : '—' }}</td>
              </tr>
            </tbody>
          </table>
        </div>
      </section>

      <!-- ── Transparency note ── -->
      <section class="dq-section dq-section--wide dq-note">
        <h2>{{ $t('data_quality.about_this_data') }}</h2>
        <i18n-t keypath="data_quality.sources_note" tag="p">
          <template #ted><a href="https://ted.europa.eu" target="_blank" rel="noopener">{{ $t('data_quality.ted_tenders_electronic_daily') }}</a></template>
          <template #gleif><a href="https://www.gleif.org" target="_blank" rel="noopener">{{ $t('app.gleif') }}</a></template>
          <template #edgar><a href="https://www.sec.gov/edgar" target="_blank" rel="noopener">{{ $t('data_quality.sec_edgar') }}</a></template>
          <template #esef><a href="https://filings.xbrl.org" target="_blank" rel="noopener">{{ $t('app.esef') }}</a></template>
        </i18n-t>
        <p>{{ $t('data_quality.this_dashboard_shows_the_current_state') }}</p>
      </section>
    </div>
  </div>
</template>

<style scoped>
.dq { max-width: 1100px; margin: 0 auto; padding: 0 1rem 4rem; }

.dq-header {
  display: flex; justify-content: space-between; align-items: flex-start;
  padding: 1.5rem 0 1rem; border-bottom: 1px solid var(--border);
  margin-bottom: 1.5rem;
}
.dq-header h1 { font-size: 1.4rem; font-weight: 700; margin: 0.3rem 0 0; }
.dq-back { font-size: 0.85rem; color: var(--accent); text-decoration: none; }
.dq-back:hover { text-decoration: underline; }
.dq-subtitle { font-size: 0.85rem; color: var(--muted); margin-top: 0.2rem; }

.dq-msg { text-align: center; padding: 4rem 1rem; color: var(--muted); }

.dq-grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(300px, 1fr));
  gap: 1.25rem;
}

.dq-section {
  background: var(--surface, #f6f8fa);
  border: 1px solid var(--border);
  border-radius: var(--radius);
  padding: 1.25rem;
}
.dq-section--wide { grid-column: 1 / -1; }
.dq-section h2 {
  font-size: 0.9rem; font-weight: 700; text-transform: uppercase;
  letter-spacing: 0.04em; color: var(--muted); margin-bottom: 0.75rem;
}

.dq-stats {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(130px, 1fr));
  gap: 0.6rem;
}
.dq-stat {
  display: flex; flex-direction: column;
  padding: 0.5rem 0.7rem;
  background: var(--bg, #fff);
  border: 1px solid var(--border);
  border-radius: var(--radius);
}
.dq-stat--warn { border-color: var(--warning, #d29922); }
.dq-stat__num { font-size: 1.2rem; font-weight: 700; color: var(--accent); }
.dq-stat--warn .dq-stat__num { color: var(--warning, #d29922); }
.dq-stat__label { font-size: 0.72rem; color: var(--muted); }

.dq-kv { display: flex; flex-direction: column; gap: 0.4rem; }
.dq-kv__row {
  display: flex; justify-content: space-between;
  padding: 0.35rem 0;
  border-bottom: 1px solid var(--border);
  font-size: 0.85rem;
}
.dq-kv__row:last-child { border-bottom: none; }

.dq-table-wrap { overflow-x: auto; }
.dq-table { width: 100%; border-collapse: collapse; font-size: 0.82rem; }
.dq-table th {
  text-align: left; padding: 0.4rem 0.5rem;
  border-bottom: 2px solid var(--border);
  font-weight: 600;
}
.dq-table td {
  padding: 0.35rem 0.5rem;
  border-bottom: 1px solid var(--border);
}
.num { text-align: right; font-variant-numeric: tabular-nums; }
.mono { font-family: var(--font-mono); font-size: 0.8rem; }

.dq-note { font-size: 0.85rem; color: var(--muted); }
.dq-note p { margin: 0.4rem 0; }
.dq-note a { color: var(--accent); }

@media (max-width: 640px) {
  .dq-grid { grid-template-columns: 1fr; }
}
</style>
