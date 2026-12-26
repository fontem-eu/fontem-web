<script setup>
import { ref, computed, onMounted } from 'vue'
import { useI18n } from 'vue-i18n'
import ThemeToggle from '../../components/ThemeToggle.vue'
import PocketableChart from '../../components/charts/PocketableChart.vue'
import { fetchEtlRuns } from '../../api/atlas.js'
import { currentLang } from '../../composables/useLang.js'
import { fmtNum, useDocTitle } from './dqFormat.js'

const { t } = useI18n()
useDocTitle('etl_runs_d_q.doc_title')

const RUN_LIMIT = 100

const loading = ref(true)
const error = ref(null)
const runs = ref([])
const statusFilter = ref('') // '' | 'running' | 'success' | 'failed'

async function load() {
  loading.value = true
  error.value = null
  try {
    const data = await fetchEtlRuns({
      status: statusFilter.value || undefined,
      limit: RUN_LIMIT,
    })
    runs.value = Array.isArray(data) ? data : []
  } catch (e) {
    error.value = e.message
  } finally {
    loading.value = false
  }
}

onMounted(load)

// ── Derived stats ────────────────────────────────────────────────
// "Crashed" = status='running' AND started_at older than 6 hours.
// The longest activeDeadlineSeconds in the chart is 4h (GLEIF), so
// 6h is a safe upper bound — anything older than that without a
// finished_at means the pod died before RunLog.__exit__ could fire
// (SIGKILL, OOM, node eviction). The dashboard surfaces these
// distinct from "in progress" so an operator can spot the
// difference at a glance.
const SIX_HOURS_MS = 6 * 60 * 60 * 1000

function isCrashed(run) {
  if (run.status !== 'running') return false
  const started = new Date(run.started_at).getTime()
  return Number.isFinite(started) && (Date.now() - started) > SIX_HOURS_MS
}

const stats = computed(() => {
  const t = { total: runs.value.length, success: 0, failed: 0, running: 0, crashed: 0 }
  for (const r of runs.value) {
    if (isCrashed(r)) t.crashed++
    else if (r.status === 'running') t.running++
    else if (r.status === 'success') t.success++
    else if (r.status === 'failed') t.failed++
  }
  return t
})

// "850 ms", "42 s", "7 min", "1.5 h", with the units in the reader's language.
function fmtUnit(value, unit, digits = 0) {
  return new Intl.NumberFormat(currentLang() || undefined, {
    style: 'unit', unit, unitDisplay: 'short', maximumFractionDigits: digits,
  }).format(value)
}

function fmtDuration(run) {
  if (!run.finished_at) return run.status === 'running' ? '…' : '—'
  const ms = new Date(run.finished_at) - new Date(run.started_at)
  if (!Number.isFinite(ms) || ms < 0) return '—'
  if (ms < 1000) return fmtUnit(ms, 'millisecond')
  const sec = Math.round(ms / 1000)
  if (sec < 60) return fmtUnit(sec, 'second')
  const min = Math.round(sec / 60)
  if (min < 60) return fmtUnit(min, 'minute')
  return fmtUnit(min / 60, 'hour', 1)
}

function fmtStarted(run) {
  const d = new Date(run.started_at)
  if (Number.isNaN(d.getTime())) return run.started_at || ''
  return d.toISOString().slice(0, 16).replace('T', ' ')
}

function rowStatus(run) {
  if (isCrashed(run)) return 'crashed'
  return run.status
}

// The statuses events.etl_run records (plus the derived "crashed"); any
// other value is shown as sent.
const STATUS_KEYS = {
  success: 'etl_runs_d_q.success',
  failed: 'etl_runs_d_q.failed',
  running: 'etl_runs_d_q.running',
  crashed: 'etl_runs_d_q.status_crashed',
}
function statusLabel(status) {
  return STATUS_KEYS[status] ? t(STATUS_KEYS[status]) : status
}
</script>

<template>
  <div class="dq">
    <header class="dq-hdr">
      <div>
        <router-link to="/data-quality" class="dq-back">{{ $t('nav.back_data_quality') }}</router-link>
        <h1>{{ $t('etl_runs_d_q.etl_runs') }}</h1>
        <i18n-t keypath="etl_runs_d_q.subtitle" tag="p" class="dq-sub">
          <template #table><code>{{ 'events.etl_run' }}</code></template>
        </i18n-t>
      </div>
      <ThemeToggle />
    </header>

    <div v-if="loading" class="dq-loading">{{ $t('app.loading_2') }}</div>
    <div v-else-if="error" class="dq-error">{{ $t('etl_runs_d_q.load_error', { error }) }}</div>
    <template v-else>
      <div class="dq-stats">
        <PocketableChart :savable="false" chart="stat" :chart-props="{ value: fmtNum(stats.total), label: $t('etl_runs_d_q.runs_last_n', { count: fmtNum(RUN_LIMIT) }) }" :name="$t('etl_runs_d_q.runs_last_n', { count: fmtNum(RUN_LIMIT) })" />
        <PocketableChart :savable="false" chart="stat" :chart-props="{ value: fmtNum(stats.success), label: $t('etl_runs_d_q.successful') }" :name="$t('etl_runs_d_q.successful')" />
        <PocketableChart :savable="false" chart="stat" :chart-props="{ value: fmtNum(stats.failed), label: $t('etl_runs_d_q.failed') }" :name="$t('etl_runs_d_q.failed')" />
        <PocketableChart :savable="false" chart="stat" :chart-props="{ value: fmtNum(stats.running), label: $t('etl_runs_d_q.in_progress') }" :name="$t('etl_runs_d_q.in_progress')" />
        <PocketableChart :savable="false" chart="stat" :chart-props="{ value: fmtNum(stats.crashed), label: $t('etl_runs_d_q.crashed_running_6h') }" :name="$t('etl_runs_d_q.crashed_running_6h')" />
      </div>

      <div class="dq-filters">
        <label>{{ $t('etl_runs_d_q.status') }}<select v-model="statusFilter" @change="load">
            <option value="">{{ $t('app.all') }}</option>
            <option value="success">{{ $t('etl_runs_d_q.success') }}</option>
            <option value="failed">{{ $t('etl_runs_d_q.failed') }}</option>
            <option value="running">{{ $t('etl_runs_d_q.running') }}</option>
          </select>
        </label>
        <button class="dq-refresh" @click="load">{{ $t('etl_runs_d_q.refresh') }}</button>
      </div>

      <section class="dq-section">
        <h2>{{ $t('etl_runs_d_q.recent_runs') }}</h2>
        <i18n-t v-if="runs.length === 0" keypath="etl_runs_d_q.no_runs" tag="div" class="dq-empty">
          <template #table><code>{{ 'events.etl_run' }}</code></template>
        </i18n-t>
        <table v-else class="dq-table">
          <thead>
            <tr>
              <th>{{ $t('etl_runs_d_q.cronjob') }}</th>
              <th>{{ $t('etl_runs_d_q.started') }}</th>
              <th>{{ $t('etl_runs_d_q.duration') }}</th>
              <th>{{ $t('etl_runs_d_q.status_2') }}</th>
              <th>{{ $t('app.image') }}</th>
              <th>{{ $t('etl_runs_d_q.summary') }}</th>
            </tr>
          </thead>
          <tbody>
            <tr
              v-for="r in runs"
              :key="r.run_id"
              :class="['row', `row-${rowStatus(r)}`]"
            >
              <td class="mono" translate="no">{{ r.cronjob_name }}</td>
              <td class="mono">{{ fmtStarted(r) }}</td>
              <td>{{ fmtDuration(r) }}</td>
              <td>
                <span :class="['pill', `pill-${rowStatus(r)}`]">{{ statusLabel(rowStatus(r)) }}</span>
              </td>
              <td class="mono" translate="no">{{ r.image_tag || '—' }}</td>
              <td class="summary">
                <template v-if="r.status === 'failed' && r.error_message">
                  <details>
                    <summary class="err">{{ r.error_message.split('\n').pop().slice(0, 100) }}</summary>
                    <pre>{{ r.error_message }}</pre>
                  </details>
                </template>
                <template v-else>{{ r.summary || '—' }}</template>
              </td>
            </tr>
          </tbody>
        </table>
      </section>
    </template>
  </div>
</template>

<style scoped>
.dq { max-width: 1100px; margin: 0 auto; padding: 0 1rem 4rem; }
.dq-hdr { display: flex; justify-content: space-between; align-items: flex-start; padding: 1.5rem 0 1rem; border-bottom: 1px solid var(--border); margin-bottom: 1.5rem; }
.dq-hdr h1 { font-size: 1.3rem; font-weight: 700; margin: 0.3rem 0 0; }
.dq-back { font-size: 0.85rem; color: var(--accent); text-decoration: none; }
.dq-sub { font-size: 0.82rem; color: var(--muted); margin-top: 0.15rem; }
.dq-loading, .dq-empty, .dq-error { text-align: center; padding: 3rem; color: var(--muted); }
.dq-error { color: var(--danger, #c44); }
.dq-stats { display: flex; gap: 1rem; margin-bottom: 1.5rem; flex-wrap: wrap; }
.dq-filters { display: flex; gap: 1rem; align-items: center; margin-bottom: 1rem; font-size: 0.85rem; }
.dq-filters select { padding: 0.3rem 0.5rem; border-radius: 4px; border: 1px solid var(--border); background: var(--bg); color: var(--fg); }
.dq-refresh { padding: 0.3rem 0.8rem; border-radius: 4px; border: 1px solid var(--border); background: var(--bg); color: var(--fg); cursor: pointer; }
.dq-refresh:hover { background: var(--bg-hover, var(--border)); }
.dq-section { margin-bottom: 2rem; }
.dq-section h2 { font-size: 1rem; font-weight: 700; margin-bottom: 0.75rem; }
.dq-table { width: 100%; border-collapse: collapse; font-size: 0.82rem; }
.dq-table th, .dq-table td { padding: 0.5rem 0.6rem; text-align: left; border-bottom: 1px solid var(--border); vertical-align: top; }
.dq-table th { font-weight: 600; color: var(--muted); }
.mono { font-family: var(--font-mono); }
.summary { max-width: 28rem; overflow-wrap: anywhere; }
.summary pre { background: var(--bg-code, rgba(0,0,0,.04)); padding: 0.5rem; border-radius: 4px; font-size: 0.75rem; white-space: pre-wrap; margin: 0.4rem 0 0; }
.summary details summary { cursor: pointer; }
.err { color: var(--danger, #c44); }
.pill { display: inline-block; padding: 0.1rem 0.55rem; border-radius: var(--radius-sm); font-size: 0.75rem; font-weight: 600; }
.pill-success { background: rgba(34,139,34,.15); color: #1f7a1f; }
.pill-failed  { background: rgba(204,68,68,.15); color: #c44; }
.pill-running { background: rgba(70,130,180,.15); color: #46658b; }
.pill-crashed { background: rgba(204,68,68,.25); color: #a22; }
.row-failed td { background: rgba(204,68,68,.04); }
.row-crashed td { background: rgba(204,68,68,.07); }
</style>
