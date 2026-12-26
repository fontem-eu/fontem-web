<script setup>
/**
 * Admin: AI activity — everything anyone asked the assistant and everything it
 * said, with or without an account.
 *
 * The record is community-api's (src/assistant/audit_log.py), kept for its
 * retention period whatever its owners delete; the server decides who may read
 * it. This page renders it: totals and a per-day chart for a period, a list
 * with filters, and one interaction in full. Questions and replies are shown as
 * plain text: they are other people's words and a model's, never markup.
 */
import { computed, onMounted, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import MultiLineChart from '../components/charts/MultiLineChart.vue'
import StatCard from '../components/charts/StatCard.vue'
import { getAiInteraction, getAiSummary, listAiInteractions } from '../api/community.js'

const { t, locale } = useI18n()

const PERIODS = [7, 30, 90]
const PAGE_SIZE = 50
const SURFACES = ['chat', 'ask', 'ask_revision']
const ASKERS = ['visitor', 'user']
const STATUSES = ['ok', 'empty', 'error', 'cancelled', 'routed', 'refused']

const days = ref(30)
const summary = ref(null)
const rows = ref([])
const next = ref(null)
const filters = ref({ surface: '', asker: '', status: '', q: '' })
const search = ref('')
const loading = ref(true)
const loadingMore = ref(false)
const refused = ref(false)
const error = ref(null)
const selected = ref(null)
const detail = ref(null)
const detailError = ref(null)

function fail(err) {
  // A 403 is the server answering the question, not something going wrong.
  if (err.status === 403) refused.value = true
  else error.value = err.message
}

async function loadSummary() {
  try {
    summary.value = await getAiSummary({ days: days.value })
  } catch (err) {
    summary.value = null
    fail(err)
  }
}

async function loadList() {
  try {
    const page = await listAiInteractions({ ...filters.value, limit: PAGE_SIZE })
    rows.value = page.interactions
    next.value = page.next
  } catch (err) {
    rows.value = []
    next.value = null
    fail(err)
  }
}

async function loadAll() {
  loading.value = true
  error.value = null
  refused.value = false
  await Promise.all([loadSummary(), loadList()])
  loading.value = false
}

async function loadMore() {
  if (!next.value) return
  loadingMore.value = true
  try {
    const page = await listAiInteractions({ ...filters.value, before: next.value, limit: PAGE_SIZE })
    rows.value = [...rows.value, ...page.interactions]
    next.value = page.next
  } catch (err) {
    fail(err)
  } finally {
    loadingMore.value = false
  }
}

function choosePeriod(n) {
  if (days.value === n) return
  days.value = n
  loadSummary()
}

function runSearch() {
  filters.value = { ...filters.value, q: search.value.trim() }
}

watch(filters, () => {
  selected.value = null
  loadList()
}, { deep: true })

async function open(row) {
  if (selected.value === row.id) {
    selected.value = null
    return
  }
  selected.value = row.id
  detail.value = null
  detailError.value = null
  try {
    const found = await getAiInteraction(row.id)
    if (selected.value === row.id) detail.value = found
  } catch (err) {
    if (selected.value === row.id) detailError.value = err.message
  }
}

// ── formatting ────────────────────────────────────────────────

const money = computed(() => new Intl.NumberFormat(locale.value, {
  style: 'currency', currency: 'EUR', minimumFractionDigits: 2, maximumFractionDigits: 4,
}))

function euros(micro) {
  return money.value.format((micro || 0) / 1_000_000)
}

function seconds(ms) {
  if (ms == null) return '—'
  if (ms < 1000) return t('admin.ai_ms', { n: ms })
  const s = ms / 1000
  if (s < 60) return t('admin.ai_seconds', { n: s.toFixed(s < 10 ? 1 : 0) })
  return t('admin.ai_minutes', { m: Math.floor(s / 60), s: Math.round(s % 60) })
}

function moment(iso) {
  return iso ? new Date(iso).toLocaleString(locale.value, { dateStyle: 'medium', timeStyle: 'short' }) : '—'
}

function dayLabel(day) {
  return new Date(`${day}T00:00:00Z`).toLocaleDateString(locale.value, { month: 'short', day: 'numeric', timeZone: 'UTC' })
}

const surfaceLabel = (s) => t(`admin.ai_surface_${s}`)
const askerLabel = (a) => t(`admin.ai_asker_${a}`)
const statusLabel = (s) => t(`admin.ai_status_${s}`)

function who(row) {
  if (!row.user) return askerLabel('visitor')
  return row.user.name || row.user.email || row.user.id
}

// ── the summary ───────────────────────────────────────────────

const totals = computed(() => summary.value?.totals || null)
const failed = computed(() => totals.value?.by_status?.error || 0)

const series = computed(() => {
  const byDay = summary.value?.by_day || []
  return SURFACES.map((s) => ({
    name: surfaceLabel(s),
    points: byDay.map((d) => ({ x: dayLabel(d.day), y: d[s] })),
  }))
})

const models = computed(() => summary.value?.by_model || [])

onMounted(() => {
  document.title = t('admin.ai')
  loadAll()
})
</script>

<template>
  <div class="aia">
    <header class="aia-header">
      <router-link to="/admin" class="aia-back">{{ $t('nav.back_admin') }}</router-link>
      <h1>{{ $t('admin.ai') }}</h1>
      <p class="aia-sub">{{ $t('admin.ai_intro') }}</p>
    </header>

    <p v-if="loading" class="aia-note">{{ $t('app.loading_2') }}</p>
    <p v-else-if="refused" class="aia-note" data-testid="admin-ai-refused">{{ $t('admin.ai_refused') }}</p>
    <p v-else-if="error" class="aia-error" data-testid="admin-ai-error">{{ error }}</p>

    <template v-else>
      <section v-if="totals" class="aia-summary" data-testid="admin-ai-summary">
        <div class="aia-periods" role="group" :aria-label="$t('admin.ai_period')">
          <button
            v-for="n in PERIODS" :key="n" type="button" class="aia-period"
            :class="{ active: days === n }" :aria-pressed="days === n"
            :data-testid="`admin-ai-period-${n}`" @click="choosePeriod(n)"
          >{{ $t('admin.ai_days', { n }) }}</button>
        </div>
        <div class="aia-kpis">
          <StatCard
            :value="totals.interactions.toLocaleString(locale)" :label="$t('admin.ai_kpi_interactions')"
            :sub="$t('admin.ai_kpi_interactions_sub', { chat: totals.by_surface.chat || 0, ask: totals.by_surface.ask || 0, revisions: totals.by_surface.ask_revision || 0 })"
          />
          <StatCard
            :value="totals.visitors.toLocaleString(locale)" :label="$t('admin.ai_kpi_visitors')"
            :sub="$t('admin.ai_kpi_signed_in', { n: totals.signed_in, accounts: totals.users })"
          />
          <StatCard
            :value="failed.toLocaleString(locale)" :label="$t('admin.ai_kpi_failed')"
            :sub="$t('admin.ai_kpi_failed_sub', { cancelled: totals.by_status.cancelled || 0, refused: totals.by_status.refused || 0 })"
          />
          <StatCard :value="euros(totals.cost_micro_eur)" :label="$t('admin.ai_kpi_spend')" />
          <StatCard
            :value="seconds(totals.p50_ms)" :label="$t('admin.ai_kpi_time')"
            :sub="$t('admin.ai_kpi_time_sub', { t: seconds(totals.p95_ms) })"
          />
        </div>

        <h2 class="aia-h2">{{ $t('admin.ai_per_day') }}</h2>
        <p v-if="!totals.interactions" class="aia-note" data-testid="admin-ai-quiet">{{ $t('admin.ai_quiet') }}</p>
        <MultiLineChart
          v-else :series="series" :x-label="$t('admin.ai_day')" :y-label="$t('admin.ai_kpi_interactions')"
          data-testid="admin-ai-chart"
        />

        <template v-if="models.length">
          <h2 class="aia-h2">{{ $t('admin.ai_by_model') }}</h2>
          <div class="aia-scroll">
            <table class="aia-table" data-testid="admin-ai-models">
              <thead>
                <tr>
                  <th scope="col">{{ $t('admin.ai_col_model') }}</th>
                  <th scope="col" class="aia-num">{{ $t('admin.ai_kpi_interactions') }}</th>
                  <th scope="col" class="aia-num">{{ $t('admin.ai_kpi_spend') }}</th>
                  <th scope="col" class="aia-num">{{ $t('admin.ai_kpi_time') }}</th>
                </tr>
              </thead>
              <tbody>
                <tr v-for="m in models" :key="m.model">
                  <td>{{ m.model }}</td>
                  <td class="aia-num">{{ m.interactions }}</td>
                  <td class="aia-num">{{ euros(m.cost_micro_eur) }}</td>
                  <td class="aia-num">{{ seconds(m.p50_ms) }}</td>
                </tr>
              </tbody>
            </table>
          </div>
        </template>
      </section>

      <section class="aia-list">
        <h2 class="aia-h2">{{ $t('admin.ai_list') }}</h2>
        <form class="aia-filters" @submit.prevent="runSearch">
          <label>
            <span>{{ $t('admin.ai_filter_surface') }}</span>
            <select v-model="filters.surface" data-testid="admin-ai-filter-surface">
              <option value="">{{ $t('admin.ai_filter_all') }}</option>
              <option v-for="s in SURFACES" :key="s" :value="s">{{ surfaceLabel(s) }}</option>
            </select>
          </label>
          <label>
            <span>{{ $t('admin.ai_filter_asker') }}</span>
            <select v-model="filters.asker" data-testid="admin-ai-filter-asker">
              <option value="">{{ $t('admin.ai_filter_all') }}</option>
              <option v-for="a in ASKERS" :key="a" :value="a">{{ askerLabel(a) }}</option>
            </select>
          </label>
          <label>
            <span>{{ $t('admin.ai_filter_status') }}</span>
            <select v-model="filters.status" data-testid="admin-ai-filter-status">
              <option value="">{{ $t('admin.ai_filter_all') }}</option>
              <option v-for="s in STATUSES" :key="s" :value="s">{{ statusLabel(s) }}</option>
            </select>
          </label>
          <label class="aia-search">
            <span>{{ $t('admin.ai_search') }}</span>
            <input v-model="search" type="search" maxlength="200" data-testid="admin-ai-search">
          </label>
          <button type="submit" data-testid="admin-ai-search-go">{{ $t('admin.ai_search_go') }}</button>
        </form>

        <p v-if="!rows.length" class="aia-note" data-testid="admin-ai-empty">{{ $t('admin.ai_empty') }}</p>
        <ul v-else class="aia-rows" data-testid="admin-ai-rows">
          <li v-for="row in rows" :key="row.id" class="aia-row" :class="{ open: selected === row.id }">
            <button
              type="button" class="aia-row-head" :aria-expanded="selected === row.id"
              :data-testid="`admin-ai-row-${row.id}`" @click="open(row)"
            >
              <span class="aia-meta">
                <span>{{ moment(row.created_at) }}</span>
                <span class="aia-tag">{{ surfaceLabel(row.surface) }}</span>
                <span :class="row.user ? 'aia-user' : 'aia-visitor'">{{ who(row) }}</span>
                <span class="aia-status" :class="`is-${row.status}`">{{ statusLabel(row.status) }}</span>
                <span v-if="row.duration_ms != null">{{ seconds(row.duration_ms) }}</span>
                <span v-if="row.cost_micro_eur">{{ euros(row.cost_micro_eur) }}</span>
              </span>
              <span class="aia-question">{{ row.question || '—' }}</span>
              <span v-if="row.reply" class="aia-reply">{{ row.reply }}</span>
            </button>

            <div v-if="selected === row.id" class="aia-detail" data-testid="admin-ai-detail">
              <p v-if="detailError" class="aia-error">{{ detailError }}</p>
              <p v-else-if="!detail" class="aia-note">{{ $t('app.loading_2') }}</p>
              <template v-else>
                <dl class="aia-facts">
                  <template v-if="detail.user">
                    <dt>{{ $t('admin.ai_filter_asker') }}</dt>
                    <dd translate="no">{{ detail.user.name }} · {{ detail.user.email }}</dd>
                  </template>
                  <template v-if="detail.model">
                    <dt>{{ $t('admin.ai_col_model') }}</dt>
                    <dd>{{ detail.model }}<template v-if="detail.locale"> · {{ detail.locale }}</template></dd>
                  </template>
                  <template v-if="detail.tokens_in != null">
                    <dt>{{ $t('admin.ai_tokens') }}</dt>
                    <dd>{{ $t('admin.ai_tokens_value', { inp: detail.tokens_in, out: detail.tokens_out ?? 0 }) }}</dd>
                  </template>
                  <template v-if="detail.route">
                    <dt>{{ $t('admin.ai_route') }}</dt>
                    <dd>{{ detail.route }}</dd>
                  </template>
                  <template v-if="detail.details?.check">
                    <dt>{{ $t('admin.ai_check') }}</dt>
                    <dd>{{ detail.details.check.message }}</dd>
                  </template>
                  <template v-if="detail.details?.source_url">
                    <dt>{{ $t('admin.ai_source') }}</dt>
                    <dd class="aia-break">{{ detail.details.source_url }}</dd>
                  </template>
                </dl>
                <h3>{{ $t('admin.ai_asked') }}</h3>
                <blockquote v-if="detail.details?.quote" class="aia-text aia-quote">{{ detail.details.quote }}</blockquote>
                <p class="aia-text" data-testid="admin-ai-detail-question">{{ detail.question }}</p>
                <h3>{{ $t('admin.ai_replied') }}</h3>
                <p class="aia-text" data-testid="admin-ai-detail-reply">{{ detail.reply || $t('admin.ai_no_reply') }}</p>
                <template v-if="detail.error">
                  <h3>{{ $t('admin.ai_error') }}</h3>
                  <p class="aia-text aia-error">{{ detail.error }}</p>
                </template>
                <template v-if="detail.tools.length">
                  <h3>{{ $t('admin.ai_tools', { n: detail.tools.length }) }}</h3>
                  <ol class="aia-tools" data-testid="admin-ai-detail-tools">
                    <li v-for="(tool, i) in detail.tools" :key="i">
                      <code>{{ tool.tool }}</code> <span class="aia-args">{{ tool.args }}</span>
                    </li>
                  </ol>
                </template>
                <router-link
                  v-if="detail.answer_id" :to="`/answers/${detail.answer_id}`" class="aia-link"
                  data-testid="admin-ai-detail-answer"
                >{{ $t('admin.ai_open_answer') }}</router-link>
              </template>
            </div>
          </li>
        </ul>
        <button
          v-if="next" type="button" class="aia-more" :disabled="loadingMore"
          data-testid="admin-ai-more" @click="loadMore"
        >{{ $t('admin.ai_more') }}</button>
      </section>
    </template>
  </div>
</template>

<style scoped>
.aia { max-width: 1100px; margin: 0 auto; padding: 0 1rem 4rem; }
.aia-header { padding: 1.5rem 0 1rem; border-bottom: 1px solid var(--border); margin-bottom: 1rem; }
.aia-header h1 { font-size: 1.4rem; font-weight: 700; margin: 0.3rem 0 0; }
.aia-back { font-size: 0.85rem; color: var(--accent); text-decoration: none; }
.aia-sub { font-size: 0.85rem; color: var(--muted); }
.aia-note { color: var(--muted); }
.aia-error { color: var(--danger, #b91c1c); }
.aia-h2 { font-size: 1.05rem; font-weight: 700; margin: 1.5rem 0 0.6rem; }
.aia-periods { display: flex; gap: 0.4rem; margin-bottom: 1rem; }
.aia-period { padding: 0.3rem 0.75rem; border: 1px solid var(--border); border-radius: var(--radius-sm); background: none; color: inherit; font: inherit; font-size: 0.85rem; cursor: pointer; }
.aia-period.active { border-color: var(--accent); color: var(--accent); font-weight: 600; }
.aia-kpis { display: grid; grid-template-columns: repeat(auto-fit, minmax(170px, 1fr)); gap: 0.75rem; }
.aia-scroll { overflow-x: auto; }
.aia-table { width: 100%; border-collapse: collapse; font-size: 0.85rem; }
.aia-table th, .aia-table td { text-align: left; padding: 0.45rem 0.6rem; border-bottom: 1px solid var(--border); }
.aia-num { text-align: right !important; font-variant-numeric: tabular-nums; }
.aia-filters { display: flex; flex-wrap: wrap; gap: 0.6rem; align-items: flex-end; margin-bottom: 0.75rem; }
.aia-filters label { display: flex; flex-direction: column; gap: 0.2rem; font-size: 0.8rem; color: var(--muted); }
.aia-filters select, .aia-filters input, .aia-filters button { font: inherit; font-size: 0.85rem; padding: 0.3rem 0.5rem; border: 1px solid var(--border); border-radius: var(--radius); background: var(--bg, transparent); color: var(--ink, inherit); }
.aia-search { flex: 1 1 14rem; }
.aia-filters button { cursor: pointer; }
.aia-rows { list-style: none; margin: 0; padding: 0; border-top: 1px solid var(--border); }
.aia-row { border-bottom: 1px solid var(--border); }
.aia-row-head { display: flex; flex-direction: column; gap: 0.25rem; width: 100%; text-align: left; padding: 0.7rem 0.4rem; background: none; border: 0; color: inherit; font: inherit; cursor: pointer; }
.aia-row-head:hover, .aia-row.open .aia-row-head { background: var(--surface, rgba(127, 127, 127, 0.06)); }
.aia-meta { display: flex; flex-wrap: wrap; gap: 0.3rem 0.7rem; font-size: 0.78rem; color: var(--muted); }
.aia-tag { font-weight: 600; color: var(--ink, inherit); }
.aia-user { color: var(--accent); }
.aia-status.is-error, .aia-status.is-refused { color: var(--danger, #b91c1c); }
.aia-status.is-cancelled, .aia-status.is-empty { color: #b45309; }
.aia-question { font-weight: 600; overflow-wrap: anywhere; }
.aia-reply { font-size: 0.85rem; color: var(--muted); overflow-wrap: anywhere; }
.aia-detail { padding: 0.4rem 0.6rem 1rem; }
.aia-detail h3 { font-size: 0.85rem; font-weight: 700; margin: 0.9rem 0 0.3rem; }
.aia-facts { display: grid; grid-template-columns: max-content 1fr; gap: 0.2rem 0.8rem; font-size: 0.82rem; margin: 0; }
.aia-facts dt { color: var(--muted); }
.aia-facts dd { margin: 0; }
.aia-text { white-space: pre-wrap; overflow-wrap: anywhere; font-size: 0.88rem; margin: 0; }
.aia-quote { border-left: 3px solid var(--border); padding-left: 0.6rem; color: var(--muted); margin: 0 0 0.4rem; }
.aia-break { overflow-wrap: anywhere; }
.aia-tools { margin: 0; padding-left: 1.2rem; font-size: 0.82rem; }
.aia-args { color: var(--muted); overflow-wrap: anywhere; }
.aia-link { display: inline-block; margin-top: 0.8rem; color: var(--accent); }
.aia-more { margin-top: 1rem; font: inherit; padding: 0.4rem 0.9rem; border: 1px solid var(--border); border-radius: var(--radius); background: none; color: inherit; cursor: pointer; }
@media (max-width: 640px) {
  .aia-kpis { grid-template-columns: repeat(2, minmax(0, 1fr)); }
  .aia-filters label, .aia-search { flex: 1 1 100%; }
}
</style>
