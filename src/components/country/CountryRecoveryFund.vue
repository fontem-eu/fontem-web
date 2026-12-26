<script setup>
/**
 * Who received the most EU Recovery and Resilience Facility money in a
 * member state, from fontem-api /countries/:code/rrf-recipients: the
 * hundred largest final recipients the government reports to the
 * Commission's Scoreboard, each read with what else the graph holds about
 * it, so a claim about where the money went can be checked against the
 * recipient's other public money:
 *
 * - a public body: the recipient also publishes TED notices as a
 *   contracting authority;
 * - TED award notices naming it as a winner, or that it published as a
 *   buyer (notices counted, never summed);
 * - EU cohesion projects it benefits from (Kohesio).
 *
 * The Scoreboard lists the 100 largest recipients only, not the whole plan;
 * the copy says so. A member state with nothing loaded shows nothing.
 */
import { computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { getCountryRrfRecipients } from '../../api/countries.js'
import { fmtMoney } from '../../utils/format.js'

const props = defineProps({
  country: { type: Object, required: true },
  name: { type: String, required: true },
})

const { t, locale } = useI18n()

/** Rows shown before "Show all". */
const FIRST = 15

const data = ref(null)
const state = ref('loading')
const showAll = ref(false)

async function load() {
  state.value = 'loading'
  data.value = null
  showAll.value = false
  try {
    data.value = await getCountryRrfRecipients(props.country.code)
    state.value = 'ready'
  } catch (err) {
    state.value = err?.status === 404 ? 'empty' : 'error'
  }
}
watch(() => props.country.code, load, { immediate: true })

const num = (n) => (n == null ? '—' : new Intl.NumberFormat(locale.value).format(n))
const pct = (x, digits = 1) => (x == null ? '—' : new Intl.NumberFormat(locale.value, {
  style: 'percent', maximumFractionDigits: digits,
}).format(x))
const euros = (v) => fmtMoney(v)
const dateLabel = (iso) => (iso
  ? new Intl.DateTimeFormat(locale.value, { dateStyle: 'long' }).format(new Date(`${iso}T12:00:00Z`))
  : '—')

const total = computed(() => data.value?.total_eur || 0)
const count = computed(() => data.value?.recipients_count || 0)
const asOf = computed(() => dateLabel(data.value?.snapshot_date))

/** A kind of recipient as a KPI, left out when none is of that kind (a
 * zero there is more often "not linked yet" than "none"). */
function share(bucket) {
  return bucket && total.value ? bucket.eur / total.value : null
}
const kpis = computed(() => {
  const d = data.value
  if (!d) return []
  const out = [
    { key: 'total', label: t('rrf.kpi_total', { n: num(count.value) }), value: euros(total.value),
      sub: t('rrf.as_of', { date: asOf.value }) },
    { key: 'top', label: t('rrf.kpi_top', { n: num(d.top_share?.recipients) }),
      value: pct(d.top_share?.share, 0), sub: t('rrf.of_listed') },
  ]
  for (const [key, bucket] of [['public', d.public_bodies], ['ted', d.ted_winners],
    ['cohesion', d.cohesion]]) {
    if (bucket?.recipients) {
      out.push({ key, label: t(`rrf.kpi_${key}`),
        value: t('rrf.n_of_total', { n: num(bucket.recipients), total: num(count.value) }),
        sub: t('rrf.of_money', { share: pct(share(bucket), 0) }) })
    }
  }
  return out
})

const linkOf = (r) => (r.authority_id ? `/authority/${r.authority_id}` : `/company/${r.gmr_id}`)
const rows = computed(() => {
  const list = data.value?.recipients || []
  const max = Math.max(0, ...list.map((r) => r.eur || 0))
  return (showAll.value ? list : list.slice(0, FIRST)).map((r) => ({
    ...r,
    to: linkOf(r),
    width: max > 0 ? (r.eur || 0) / max : 0,
    value: euros(r.eur),
    pct: pct(r.share),
    chips: [
      ...(r.authority_id ? [t('rrf.chip_public')] : []),
      ...(r.ted_awards_won ? [t('rrf.chip_won', { n: num(r.ted_awards_won) })] : []),
      ...(r.ted_notices ? [t('rrf.chip_notices', { n: num(r.ted_notices) })] : []),
      ...(r.cohesion ? [t('rrf.chip_cohesion', { n: num(r.cohesion) })] : []),
    ],
  }))
})
const more = computed(() => count.value > FIRST)
</script>

<template>
  <section v-if="state === 'ready' && data" class="rrf" data-testid="country-rrf">
    <h2>{{ $t('rrf.heading') }}</h2>
    <p class="rrf-lead">{{ $t('rrf.lead', { n: num(count), country: name }) }}</p>
    <div class="rrf-kpis">
      <div v-for="k in kpis" :key="k.key" class="rrf-kpi" :data-testid="`rrf-kpi-${k.key}`">
        <span class="rrf-kpi-label">{{ k.label }}</span>
        <strong>{{ k.value }}</strong>
        <span class="rrf-kpi-sub">{{ k.sub }}</span>
      </div>
    </div>

    <h3>{{ $t('rrf.top_heading') }}</h3>
    <ol class="rrf-bars" data-testid="rrf-recipients">
      <li
v-for="r in rows" :key="r.rank" class="rrf-bar"
          :title="`${r.name}: ${r.value} (${r.pct})`">
        <span class="rrf-bar-label">
          <span class="rrf-rank">{{ num(r.rank) }}</span>
          <span class="rrf-who">
            <router-link :to="r.to" class="rrf-name" translate="no">{{ r.name }}</router-link>
            <span v-for="c in r.chips" :key="c" class="rrf-chip">{{ c }}</span>
          </span>
        </span>
        <span class="rrf-bar-track"><span class="rrf-bar-fill" :style="{ width: `${r.width * 100}%` }" /></span>
        <span class="rrf-bar-value">{{ r.value }}</span>
        <span class="rrf-bar-share">{{ r.pct }}</span>
      </li>
    </ol>
    <button
v-if="more" type="button" class="rrf-more" data-testid="rrf-show-all"
            @click="showAll = !showAll">
      {{ showAll ? $t('rrf.show_fewer') : $t('rrf.show_all', { n: num(count) }) }}
    </button>
    <p class="rrf-fine">{{ $t('rrf.note') }}</p>
    <p class="rrf-source">{{ $t('rrf.source', { date: asOf }) }}</p>
  </section>
  <p v-else-if="state === 'error'" class="rrf-msg">{{ $t('rrf.load_error') }}</p>
</template>

<style scoped>
.rrf { display: flex; flex-direction: column; gap: 0.9rem; }
.rrf h2 { font-size: 1.1rem; margin: 0.75rem 0 0; }
.rrf h3 { font-size: 0.95rem; margin: 0.6rem 0 0; }
.rrf-lead { margin: 0; color: var(--muted); font-size: 0.9rem; max-width: 46rem; }
.rrf-fine { margin: 0; color: var(--muted); font-size: 0.8rem; max-width: 46rem; }
.rrf-msg { color: var(--muted); padding: 1rem 0; }
.rrf-kpis { display: grid; grid-template-columns: repeat(auto-fit, minmax(11rem, 1fr)); gap: 0.75rem; }
.rrf-kpi { display: flex; flex-direction: column; gap: 0.2rem; padding: 0.75rem 0.9rem;
  border: 1px solid var(--border, rgba(127, 127, 127, 0.25)); border-radius: var(--radius); }
.rrf-kpi strong { font-size: 1.35rem; font-variant-numeric: tabular-nums; }
.rrf-kpi-label, .rrf-kpi-sub { font-size: 0.78rem; color: var(--muted); }
.rrf-bars { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: 0.45rem; }
.rrf-bar { display: grid; grid-template-columns: minmax(10rem, 22rem) 1fr auto 3.5rem; gap: 0.6rem;
  align-items: center; font-size: 0.86rem; }
/* The rank keeps its own column, so a long name wraps beside it, not under it. */
.rrf-bar-label { display: grid; grid-template-columns: 1.8rem 1fr; align-items: baseline; }
.rrf-who { display: flex; flex-wrap: wrap; align-items: baseline; gap: 0.3rem; overflow-wrap: anywhere; }
.rrf-rank { color: var(--muted); font-variant-numeric: tabular-nums; }
.rrf-name { color: inherit; }
.rrf-chip { font-size: 0.7rem; color: var(--muted); padding: 0 0.35rem;
  border: 1px solid var(--border, rgba(127, 127, 127, 0.25)); border-radius: var(--radius-sm); white-space: nowrap; }
.rrf-bar-track { height: 0.7rem; background: var(--surface-2, rgba(127, 127, 127, 0.1)); border-radius: 4px; }
.rrf-bar-fill { display: block; height: 100%; background: var(--accent); border-radius: 4px; min-width: 2px; }
.rrf-bar-value, .rrf-bar-share { font-variant-numeric: tabular-nums; text-align: right; white-space: nowrap; }
.rrf-bar-share { color: var(--muted); }
.rrf-more { align-self: flex-start; background: none; border: 1px solid var(--border, rgba(127, 127, 127, 0.35));
  border-radius: var(--radius); padding: 0.3rem 0.7rem; color: inherit; cursor: pointer; font-size: 0.85rem; }
.rrf-source { margin: 0; font-size: 0.78rem; color: var(--muted); }
@media (max-width: 640px) {
  .rrf-bar { grid-template-columns: 1fr auto; }
  .rrf-bar-track { grid-column: 1 / -1; grid-row: 2; }
  .rrf-bar-share { display: none; }
}
</style>
