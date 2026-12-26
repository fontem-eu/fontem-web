<script setup>
import { ref, onMounted, computed } from 'vue'
import ThemeToggle from '../../components/ThemeToggle.vue'
import PocketableChart from '../../components/charts/PocketableChart.vue'
import { fmtNum, fmtPct, useDocTitle } from './dqFormat.js'

useDocTitle('dedup_d_q.doc_title')
const data = ref(null)
const loading = ref(true)
onMounted(async () => {
  try { const r = await fetch('/api/data-quality/dedup'); if (r.ok) data.value = await r.json() } catch { /* */ }
  loading.value = false
})
const pendingPct = computed(() => data.value && data.value.total > 0 ? Math.round(data.value.pending / data.value.total * 100) : 0)
</script>
<template>
  <div class="dq"><header class="dq-hdr"><div><router-link to="/data-quality" class="dq-back">{{ $t('nav.back_data_quality') }}</router-link><h1>{{ $t('dedup_d_q.deduplication') }}</h1><p class="dq-sub">{{ $t('dedup_d_q.same_as_queue_duplicate_entity_resolutio') }}</p></div><ThemeToggle /></header>
    <div v-if="loading" class="dq-loading">{{ $t('app.loading_2') }}</div>
    <template v-else-if="data">
      <div class="dq-stats"><PocketableChart chart-key="dedup_pending" chart="stat" :chart-props="{ value: fmtNum(data.pending), label: $t('dedup_d_q.pending_review'), color: '#d97706' }" :name="$t('dedup_d_q.pending_review')" /><PocketableChart chart-key="dedup_reviewed" chart="stat" :chart-props="{ value: fmtNum(data.reviewed), label: $t('dedup_d_q.reviewed'), color: '#16a34a' }" :name="$t('dedup_d_q.reviewed')" /><PocketableChart chart-key="dedup_total" chart="stat" :chart-props="{ value: fmtNum(data.total), label: $t('dedup_d_q.total_same_as') }" :name="$t('dedup_d_q.total_same_as')" /></div>
      <div class="dq-bar-wrap">
        <div class="dq-bar">
          <div class="dq-bar-fill dq-bar-reviewed" :style="{ width: (100 - pendingPct) + '%' }"></div>
          <div class="dq-bar-fill dq-bar-pending" :style="{ width: pendingPct + '%' }"></div>
        </div>
        <div class="dq-bar-legend"><span class="dq-legend-dot" style="background:#16a34a"></span> {{ $t('dedup_d_q.reviewed_share', { pct: fmtPct(100 - pendingPct, 0) }) }} <span class="dq-legend-dot" style="background:#d97706;margin-left:1rem"></span> {{ $t('dedup_d_q.pending_share', { pct: fmtPct(pendingPct, 0) }) }}</div>
      </div>
      <i18n-t keypath="dedup_d_q.review_tool_note" tag="p" class="dq-note"><template #tool><router-link to="/admin/entity-resolution">{{ $t('app.entity_resolution') }}</router-link></template></i18n-t>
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
.dq-bar-wrap { margin-bottom: 1.5rem; }
.dq-bar { display: flex; height: 20px; border-radius: var(--radius); overflow: hidden; background: var(--surface); border: 1px solid var(--border); }
.dq-bar-reviewed { background: #16a34a; }
.dq-bar-pending { background: #d97706; }
.dq-bar-legend { font-size: 0.75rem; color: var(--muted); margin-top: 0.4rem; display: flex; align-items: center; }
.dq-legend-dot { display: inline-block; width: 10px; height: 10px; border-radius: 50%; margin-right: 0.3rem; }
.dq-note { font-size: 0.82rem; color: var(--muted); }
.dq-note a { color: var(--accent); }
</style>
