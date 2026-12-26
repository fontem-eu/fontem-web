<script setup>
/**
 * How wealth is distributed in a member state, from fontem-api
 * /countries/:code/wealth. Two sources, kept apart because they count
 * different things:
 *
 * - WID.world, per adult (20+, a couple's wealth split equally): how the
 *   wealth splits between the bottom half, the middle 40% and the top, the
 *   top group by group down to the 0.001% (how many people, what it takes
 *   to be among them), and the shares since the series begin.
 * - The ECB's distributional wealth accounts, per household, quarterly from
 *   2009: shares, median and Gini, and what the average household of each
 *   wealth group owns. Null for the six members the ECB does not cover.
 *
 * Amounts are euros at WID's base-year prices (converted at that year's
 * market rate outside the euro area), or the ECB's current euros.
 *
 * Each source sits in a frame of its own whose header says whom it counts
 * and how (owner, 2026-12-15: the design, not a paragraph, should show they
 * are two sources). Both lead with the median beside the mean: wealth has a
 * long tail that pulls the mean up, the median holds.
 */
import { computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import MultiLineChart from '../charts/MultiLineChart.vue'
import ShareableChart from '../charts/ShareableChart.vue'
import StackedShareBars from '../charts/StackedShareBars.vue'
import WealthZoom from './WealthZoom.vue'
import { getCountryWealth } from '../../api/countries.js'
import { fmtMoney } from '../../utils/format.js'
import { categorical } from '../../utils/vizPalette.js'
import { bounds, ladder, meanToMedian } from '../../utils/wealthLadder.js'

const props = defineProps({
  country: { type: Object, required: true },
  name: { type: String, required: true },
})

const { t, locale } = useI18n()
// A chart's title as a downloaded figure: whose figures, then the heading.
const titled = (heading) => `${props.name} — ${heading}`

const wealth = ref(null)
const state = ref('loading')

async function load() {
  state.value = 'loading'
  wealth.value = null
  try {
    wealth.value = await getCountryWealth(props.country.code)
    state.value = 'ready'
  } catch (err) {
    state.value = err?.status === 404 ? 'empty' : 'error'
  }
}
watch(() => props.country.code, load, { immediate: true })

/** The database's own name, in every language. */
const WID = 'WID.world'

const wid = computed(() => wealth.value?.wid || null)
const ecb = computed(() => wealth.value?.ecb || null)

// ── Formatting ────────────────────────────────────────────────────
const pct = (x, digits = 1) => (x == null ? '—' : new Intl.NumberFormat(locale.value, {
  style: 'percent', maximumFractionDigits: digits,
}).format(x))
/** A group's size: 50%, 1%, 0.001%. */
const size = (fraction) => pct(fraction, 3)
const people = (n) => (n == null ? '—' : new Intl.NumberFormat(locale.value, {
  notation: n >= 1e6 ? 'compact' : 'standard', maximumFractionDigits: 1,
}).format(n))
const euros = (v) => fmtMoney(v)

/** 'p99.9p100' → 'Top 0.1%', 'p0p50' → 'Bottom 50%', 'p50p90' → 'Middle 40%',
 *  'p90p99' → 'Next 9%' (a band of the top, below its richest part). */
function groupLabel(group) {
  const [lo, hi] = bounds(group)
  const pctText = size((hi - lo) / 100)
  if (lo === 0) return t('wealth.group_bottom', { pct: pctText })
  if (hi === 100) return t('wealth.group_top', { pct: pctText })
  if (lo >= 90) return t('wealth.group_next', { pct: pctText })
  return t('wealth.group_middle', { pct: pctText })
}
const times = (ratio) => (ratio == null ? null : t('wealth.times_median', {
  ratio: new Intl.NumberFormat(locale.value, { maximumFractionDigits: 1 }).format(ratio),
}))

// ── Adults (WID) ──────────────────────────────────────────────────
const byGroup = computed(() => Object.fromEntries((wid.value?.groups || []).map((g) => [g.group, g])))
const share = (g) => byGroup.value[g]?.share ?? null

// The median adult: the wealth it takes to enter the middle 40%, which
// begins at the 50th percentile.
const medianAdult = computed(() => byGroup.value.p50p90?.threshold_eur ?? null)

const kpis = computed(() => {
  if (!wid.value) return []
  const median = medianAdult.value
  return [
    { key: 'median', label: t('wealth.median_adult'), value: median == null ? '—' : euros(median),
      sub: t('wealth.adults_n', { n: people(wid.value.adults) }), lead: true },
    { key: 'average', label: t('wealth.average_adult'), value: euros(wid.value.average_eur),
      sub: times(meanToMedian(wid.value.average_eur, median)) },
    { key: 'top10', label: groupLabel('p90p100'), value: pct(share('p90p100')), sub: t('wealth.of_wealth') },
    { key: 'top1', label: groupLabel('p99p100'), value: pct(share('p99p100')), sub: t('wealth.of_wealth') },
    { key: 'bottom50', label: groupLabel('p0p50'), value: pct(share('p0p50')), sub: t('wealth.of_wealth') },
  ]
})

// The bottom half, the middle and the top, then the top opened level by level.
const steps = computed(() => ladder(wid.value?.groups))

// A bottom half in debt (Sweden's holds -10.9%) has no width in the bar:
// say so in words rather than let the bar suggest it holds nothing.
const negativeNote = computed(() => {
  const bottom = share('p0p50')
  return bottom != null && bottom < 0
    ? t('wealth.negative_share', { group: groupLabel('p0p50'), share: pct(bottom) })
    : null
})

const widSeries = computed(() => {
  const history = wid.value?.history || []
  const line = (key, group, i) => ({
    name: groupLabel(group), color: categorical(i),
    points: history.filter((r) => r[key] != null).map((r) => ({ x: r.year, y: r[key] })),
  })
  return [line('top10', 'p90p100', 0), line('top1', 'p99p100', 1), line('bottom50', 'p0p50', 2)]
    .filter((s) => s.points.length)
})
const firstYear = computed(() => wid.value?.history?.[0]?.year)

// ── Households (ECB) ──────────────────────────────────────────────
const ecbKpis = computed(() => (ecb.value ? [
  { key: 'median', label: t('wealth.median_household'), lead: true,
    value: ecb.value.median_eur == null ? '—' : euros(ecb.value.median_eur) },
  { key: 'average', label: t('wealth.average_household'),
    value: ecb.value.mean_eur == null ? '—' : euros(ecb.value.mean_eur),
    sub: times(meanToMedian(ecb.value.mean_eur, ecb.value.median_eur)) },
  { key: 'top10', label: groupLabel('p90p100'), value: pct(ecb.value.top10), sub: t('wealth.of_household_wealth') },
  { key: 'bottom50', label: groupLabel('p0p50'), value: pct(ecb.value.bottom50), sub: t('wealth.of_household_wealth') },
  { key: 'gini', label: t('wealth.gini'), value: ecb.value.gini == null ? '—'
    : new Intl.NumberFormat(locale.value, { maximumFractionDigits: 2 }).format(ecb.value.gini) },
] : []))

// The average household against the median one, quarter by quarter: how far
// the top pulls the average away from the household in the middle.
const ecbMeans = computed(() => {
  const history = ecb.value?.history || []
  const line = (key, name, i) => ({
    name, color: categorical(i),
    points: history.filter((r) => r[key] != null).map((r) => ({ x: r.period, y: r[key] })),
  })
  return [line('median_eur', t('wealth.series_median'), 0), line('mean_eur', t('wealth.series_average'), 1)]
    .filter((s) => s.points.length)
})

const ecbSeries = computed(() => {
  const history = ecb.value?.history || []
  const line = (key, group, i) => ({
    name: groupLabel(group), color: categorical(i),
    points: history.filter((r) => r[key] != null).map((r) => ({ x: r.period, y: r[key] })),
  })
  return [line('top10', 'p90p100', 0), line('top5', 'p95p100', 3), line('bottom50', 'p0p50', 2)]
    .filter((s) => s.points.length)
})

const ASSETS = ['housing', 'business', 'unlisted_equity', 'listed_shares', 'fund_shares',
  'deposits', 'debt_securities', 'life_insurance']
const ECB_GROUP = { B50: 'p0p50', D10: 'p90p100' }

const composition = computed(() => (ecb.value?.composition || []).map((g) => ({
  key: g.group,
  label: ECB_GROUP[g.group] ? groupLabel(ECB_GROUP[g.group])
    : t('wealth.decile', { n: g.group.slice(1) }),
  parts: g.assets_eur,
  note: t('wealth.net', { value: euros(g.net_eur) }),
})))
const assetParts = computed(() => ASSETS.map((key) => ({ key, label: t(`wealth.asset_${key}`) })))
</script>

<template>
  <section class="cw" data-testid="country-wealth">
    <p v-if="state === 'loading'" class="cw-msg">{{ $t('app.loading') }}</p>
    <p v-else-if="state === 'error'" class="cw-msg cw-err">{{ $t('wealth.load_error') }}</p>
    <p v-else-if="state === 'empty'" class="cw-msg" data-testid="country-wealth-empty">
      {{ $t(country.perspective === 'partner' ? 'wealth.members_only' : 'wealth.no_data') }}
    </p>

    <template v-else>
      <section v-if="wid" class="cw-src" data-testid="wealth-src-wid">
        <header class="cw-src-head">
          <svg class="cw-src-icon" viewBox="0 0 24 24" aria-hidden="true">
            <circle cx="12" cy="7.5" r="4" /><path d="M4 21c0-4.4 3.6-8 8-8s8 3.6 8 8z" />
          </svg>
          <div class="cw-src-title">
            <h2>{{ $t('wealth.adults_heading', { year: wid.year }) }}</h2>
            <ul class="cw-chips" data-testid="wealth-chips-wid">
              <li class="cw-chip-unit">{{ $t('wealth.unit_adult') }}</li>
              <li>{{ $t('wealth.chip_couples') }}</li>
              <li>{{ $t('wealth.chip_prices', { year: wid.price_year }) }}</li>
              <li>{{ $t('wealth.chip_wid_method') }}</li>
            </ul>
          </div>
          <span class="cw-src-badge" translate="no">{{ WID }}</span>
        </header>
        <div class="cw-kpis">
          <div
            v-for="k in kpis" :key="k.key" class="cw-kpi" :class="{ 'cw-kpi-lead': k.lead }"
            :data-testid="`wealth-kpi-${k.key}`"
          >
            <span class="cw-kpi-label">{{ k.label }}</span>
            <strong>{{ k.value }}</strong>
            <span v-if="k.sub" class="cw-kpi-sub">{{ k.sub }}</span>
          </div>
        </div>

        <template v-if="steps.base.length">
          <h3>{{ $t('wealth.split_heading') }}</h3>
          <ShareableChart :name="titled($t('wealth.split_heading'))">
            <WealthZoom
              :base="steps.base" :zooms="steps.zooms" :bands="steps.bands"
              :adults="wid.adults" :average="wid.average_eur" :label="groupLabel"
              :pct="pct" :money="euros" :people="people"
            />
          </ShareableChart>
          <p v-if="negativeNote" class="cw-fine" data-testid="wealth-negative">{{ negativeNote }}</p>
        </template>

        <h3>{{ $t('wealth.history_heading', { year: firstYear }) }}</h3>
        <ShareableChart v-if="widSeries.length" :name="titled($t('wealth.history_heading', { year: firstYear }))">
          <MultiLineChart
            :series="widSeries" x-is-numeric
            :format-value="(v) => pct(v)" :format-x="String" :format-y="(v) => pct(v, 0)"
            :x-label="$t('country.year')" :y-label="$t('wealth.col_share')"
          />
        </ShareableChart>
        <p class="cw-source">{{ $t('wealth.source_wid') }}</p>
      </section>

      <section v-if="ecb" class="cw-src" data-testid="wealth-src-ecb">
        <header class="cw-src-head">
          <svg class="cw-src-icon" viewBox="0 0 24 24" aria-hidden="true">
            <path d="M12 3 2 11h3v10h5v-6h4v6h5V11h3z" />
          </svg>
          <div class="cw-src-title">
            <h2>{{ $t('wealth.households_heading', { period: ecb.period }) }}</h2>
            <ul class="cw-chips" data-testid="wealth-chips-ecb">
              <li class="cw-chip-unit">{{ $t('wealth.unit_household') }}</li>
              <li>{{ $t('wealth.chip_quarterly') }}</li>
              <li>{{ $t('wealth.chip_current') }}</li>
              <li>{{ $t('wealth.chip_ecb_method') }}</li>
            </ul>
          </div>
          <span class="cw-src-badge">{{ $t('wealth.badge_ecb') }}</span>
        </header>
        <div class="cw-kpis">
          <div
            v-for="k in ecbKpis" :key="k.key" class="cw-kpi" :class="{ 'cw-kpi-lead': k.lead }"
            :data-testid="`wealth-ecb-${k.key}`"
          >
            <span class="cw-kpi-label">{{ k.label }}</span>
            <strong>{{ k.value }}</strong>
            <span v-if="k.sub" class="cw-kpi-sub">{{ k.sub }}</span>
          </div>
        </div>
        <template v-if="ecbMeans.length">
          <h3>{{ $t('wealth.households_means_heading') }}</h3>
          <ShareableChart :name="titled($t('wealth.households_means_heading'))">
            <MultiLineChart
              :series="ecbMeans" data-testid="wealth-ecb-means"
              :format-value="euros" :format-y="euros" :y-label="$t('wealth.wealth')"
            />
          </ShareableChart>
        </template>
        <template v-if="composition.length">
          <h3>{{ $t('wealth.composition_heading', { period: ecb.composition_period }) }}</h3>
          <p class="cw-fine">{{ $t('wealth.composition_lead') }}</p>
          <ShareableChart :name="titled($t('wealth.composition_heading', { period: ecb.composition_period }))">
            <StackedShareBars
              :rows="composition" :parts="assetParts" :format-value="euros"
              :table-label="$t('wealth.show_table')" data-testid="wealth-composition"
            />
          </ShareableChart>
        </template>
        <h3>{{ $t('wealth.households_history') }}</h3>
        <ShareableChart v-if="ecbSeries.length" :name="titled($t('wealth.households_history'))">
          <MultiLineChart
            :series="ecbSeries"
            :format-value="(v) => pct(v)" :format-y="(v) => pct(v, 0)" :y-label="$t('wealth.col_share')"
          />
        </ShareableChart>
        <p class="cw-source">{{ $t('wealth.source_ecb') }}</p>
      </section>
      <p v-else class="cw-note" data-testid="wealth-no-ecb">{{ $t('wealth.not_covered', { country: name }) }}</p>
    </template>
  </section>
</template>

<style scoped>
.cw { display: flex; flex-direction: column; gap: 0.9rem; }
.cw h2 { font-size: 1.1rem; margin: 0; }
.cw h3 { font-size: 0.95rem; margin: 0.6rem 0 0; }
/* One frame per source: whom it counts and how, in its header. */
.cw-src { display: flex; flex-direction: column; gap: 0.9rem; padding: 0.9rem 1rem 1rem;
  border: 1px solid var(--border, rgba(127, 127, 127, 0.25)); border-radius: var(--radius); }
.cw-src-head { display: grid; grid-template-columns: auto 1fr auto; gap: 0.75rem; align-items: start;
  padding-bottom: 0.75rem; border-bottom: 1px solid var(--border, rgba(127, 127, 127, 0.25)); }
.cw-src-icon { width: 2rem; height: 2rem; fill: var(--muted); }
.cw-src-title { display: flex; flex-direction: column; gap: 0.4rem; min-width: 0; }
.cw-src-badge { font-size: 0.75rem; font-weight: 700; letter-spacing: 0.02em; padding: 0.15rem 0.55rem;
  border: 1px solid var(--border, rgba(127, 127, 127, 0.35)); border-radius: var(--radius-sm); white-space: nowrap; }
.cw-chips { list-style: none; margin: 0; padding: 0; display: flex; flex-wrap: wrap; gap: 0.3rem; }
.cw-chips li { font-size: 0.75rem; padding: 0.1rem 0.55rem; border-radius: var(--radius-sm); color: var(--muted);
  background: var(--surface-2, rgba(127, 127, 127, 0.1)); }
.cw-chips .cw-chip-unit { color: var(--text); font-weight: 600; }
.cw-kpi-lead { border-color: var(--text); }
.cw-fine { margin: 0; color: var(--muted); font-size: 0.8rem; max-width: 46rem; }
.cw-msg { color: var(--muted); padding: 1rem 0; }
.cw-err { color: #dc2626; }
.cw-note { margin: 0; padding: 0.6rem 0.8rem; border-left: 3px solid var(--accent);
  background: var(--surface-2, rgba(127, 127, 127, 0.08)); font-size: 0.9rem; }
.cw-kpis { display: grid; grid-template-columns: repeat(auto-fit, minmax(9rem, 1fr)); gap: 0.6rem; }
.cw-kpi { display: flex; flex-direction: column; gap: 0.2rem; padding: 0.75rem 0.9rem;
  border: 1px solid var(--border, rgba(127, 127, 127, 0.25)); border-radius: var(--radius); }
.cw-kpi strong { font-size: 1.35rem; font-variant-numeric: tabular-nums; }
.cw-kpi-label, .cw-kpi-sub { font-size: 0.78rem; color: var(--muted); }
.cw-scroll { overflow-x: auto; }
.cw-table { border-collapse: collapse; width: 100%; font-size: 0.86rem; }
.cw-table th, .cw-table td { padding: 0.35rem 0.6rem; text-align: right; white-space: nowrap;
  border-bottom: 1px solid var(--border, rgba(127, 127, 127, 0.25)); font-variant-numeric: tabular-nums; }
.cw-table th:first-child { text-align: left; }
.cw-table thead th { font-size: 0.75rem; color: var(--muted); font-weight: 600; }
.cw-source { margin: 0; font-size: 0.78rem; color: var(--muted); }
</style>
