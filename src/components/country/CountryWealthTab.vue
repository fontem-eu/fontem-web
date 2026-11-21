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
 */
import { computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import MultiLineChart from '../charts/MultiLineChart.vue'
import ShareableChart from '../charts/ShareableChart.vue'
import StackedShareBars from '../charts/StackedShareBars.vue'
import { getCountryWealth } from '../../api/countries.js'
import { fmtMoney } from '../../utils/format.js'
import { categorical, SEQUENTIAL_BLUE } from '../../utils/vizPalette.js'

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
    state.value = /HTTP 404/.test(err.message) ? 'empty' : 'error'
  }
}
watch(() => props.country.code, load, { immediate: true })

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

/** 'p99.9p100' → 'Top 0.1%', 'p0p50' → 'Bottom 50%', 'p50p90' → 'Middle 40%'. */
function groupLabel(group) {
  const [lo, hi] = group.slice(1).split('p').map(Number)
  const pctText = size((hi - lo) / 100)
  if (lo === 0) return t('wealth.group_bottom', { pct: pctText })
  if (hi === 100) return t('wealth.group_top', { pct: pctText })
  return t('wealth.group_middle', { pct: pctText })
}

// ── Adults (WID) ──────────────────────────────────────────────────
const byGroup = computed(() => Object.fromEntries((wid.value?.groups || []).map((g) => [g.group, g])))
const share = (g) => byGroup.value[g]?.share ?? null

const kpis = computed(() => {
  if (!wid.value) return []
  return [
    { key: 'top10', label: groupLabel('p90p100'), value: pct(share('p90p100')), sub: t('wealth.of_wealth') },
    { key: 'top1', label: groupLabel('p99p100'), value: pct(share('p99p100')), sub: t('wealth.of_wealth') },
    { key: 'bottom50', label: groupLabel('p0p50'), value: pct(share('p0p50')), sub: t('wealth.of_wealth') },
    { key: 'average', label: t('wealth.average_adult'), value: euros(wid.value.average_eur),
      sub: t('wealth.adults_n', { n: people(wid.value.adults) }) },
  ]
})

// Adults against their wealth, bottom to top: one bar each, the same four
// groups, so the step from 50% of the people to 5% of the wealth is seen.
const SPLIT = [
  { key: 'bottom', size: 0.5, label: 'wealth.group_bottom' },
  { key: 'middle', size: 0.4, label: 'wealth.group_middle' },
  { key: 'next', size: 0.09, label: 'wealth.group_next' },
  { key: 'top', size: 0.01, label: 'wealth.group_top' },
]
const split = computed(() => {
  const [b, m, top10, top1] = ['p0p50', 'p50p90', 'p90p100', 'p99p100'].map(share)
  if ([b, m, top10, top1].some((v) => v == null) || !wid.value.adults) return null
  const wealthShares = { bottom: b, middle: m, next: top10 - top1, top: top1 }
  const adults = wid.value.adults
  const total = (wid.value.average_eur || 0) * adults
  return {
    parts: SPLIT.map((p, i) => ({
      key: p.key, color: SEQUENTIAL_BLUE[i + 2], label: t(p.label, { pct: size(p.size) }),
    })),
    rows: [
      { key: 'adults', label: t('wealth.adults'),
        parts: Object.fromEntries(SPLIT.map((p) => [p.key, p.size * adults])), format: people },
      { key: 'wealth', label: t('wealth.wealth'),
        parts: Object.fromEntries(SPLIT.map((p) => [p.key, wealthShares[p.key] * total])), format: euros },
    ],
  }
})

// A bottom half in debt (Sweden's holds -10.9%) has no width in the bar:
// say so in words rather than let the bar suggest it holds nothing.
const negativeNote = computed(() => {
  const bottom = share('p0p50')
  return bottom != null && bottom < 0
    ? t('wealth.negative_share', { group: groupLabel('p0p50'), share: pct(bottom) })
    : null
})

const topRows = computed(() => (wid.value?.groups || []).map((g) => ({ ...g, label: groupLabel(g.group) })))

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
  { key: 'top10', label: groupLabel('p90p100'), value: pct(ecb.value.top10), sub: t('wealth.of_household_wealth') },
  { key: 'bottom50', label: groupLabel('p0p50'), value: pct(ecb.value.bottom50), sub: t('wealth.of_household_wealth') },
  { key: 'median', label: t('wealth.median_household'), value: euros(ecb.value.median_eur) },
  { key: 'gini', label: t('wealth.gini'), value: ecb.value.gini == null ? '—'
    : new Intl.NumberFormat(locale.value, { maximumFractionDigits: 2 }).format(ecb.value.gini) },
] : []))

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
      <template v-if="wid">
        <h2>{{ $t('wealth.adults_heading', { year: wid.year }) }}</h2>
        <p class="cw-lead">{{ $t('wealth.adults_lead', { year: wid.price_year }) }}</p>
        <div class="cw-kpis">
          <div v-for="k in kpis" :key="k.key" class="cw-kpi" :data-testid="`wealth-kpi-${k.key}`">
            <span class="cw-kpi-label">{{ k.label }}</span>
            <strong>{{ k.value }}</strong>
            <span v-if="k.sub" class="cw-kpi-sub">{{ k.sub }}</span>
          </div>
        </div>

        <template v-if="split">
          <h3>{{ $t('wealth.split_heading') }}</h3>
          <ShareableChart :name="titled($t('wealth.split_heading'))">
            <StackedShareBars
              :rows="split.rows" :parts="split.parts" :table-label="$t('wealth.show_table')"
              data-testid="wealth-split"
            />
          </ShareableChart>
          <p v-if="negativeNote" class="cw-fine" data-testid="wealth-negative">{{ negativeNote }}</p>
        </template>

        <h3>{{ $t('wealth.top_heading') }}</h3>
        <div class="cw-scroll">
          <table class="cw-table" data-testid="wealth-groups">
            <thead>
              <tr>
                <th scope="col">{{ $t('wealth.col_group') }}</th>
                <th scope="col">{{ $t('wealth.col_adults') }}</th>
                <th scope="col">{{ $t('wealth.col_threshold') }}</th>
                <th scope="col">{{ $t('wealth.col_average') }}</th>
                <th scope="col">{{ $t('wealth.col_share') }}</th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="g in topRows" :key="g.group">
                <th scope="row">{{ g.label }}</th>
                <td>{{ people(g.adults) }}</td>
                <td>{{ g.threshold_eur == null ? '—' : euros(g.threshold_eur) }}</td>
                <td>{{ euros(g.average_eur) }}</td>
                <td>{{ pct(g.share) }}</td>
              </tr>
            </tbody>
          </table>
        </div>

        <h3>{{ $t('wealth.history_heading', { year: firstYear }) }}</h3>
        <ShareableChart v-if="widSeries.length" :name="titled($t('wealth.history_heading', { year: firstYear }))">
          <MultiLineChart
            :series="widSeries" x-is-numeric
            :format-value="(v) => pct(v)" :format-x="String" :format-y="(v) => pct(v, 0)"
            :x-label="$t('country.year')" :y-label="$t('wealth.col_share')"
          />
        </ShareableChart>
        <p class="cw-source">{{ $t('wealth.source_wid') }}</p>
      </template>

      <template v-if="ecb">
        <h2>{{ $t('wealth.households_heading', { period: ecb.period }) }}</h2>
        <p class="cw-lead">{{ $t('wealth.households_lead') }}</p>
        <div class="cw-kpis">
          <div v-for="k in ecbKpis" :key="k.key" class="cw-kpi" :data-testid="`wealth-ecb-${k.key}`">
            <span class="cw-kpi-label">{{ k.label }}</span>
            <strong>{{ k.value }}</strong>
            <span v-if="k.sub" class="cw-kpi-sub">{{ k.sub }}</span>
          </div>
        </div>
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
      </template>
      <p v-else class="cw-note" data-testid="wealth-no-ecb">{{ $t('wealth.not_covered', { country: name }) }}</p>
    </template>
  </section>
</template>

<style scoped>
.cw { display: flex; flex-direction: column; gap: 0.9rem; }
.cw h2 { font-size: 1.1rem; margin: 0.75rem 0 0; }
.cw h2:first-child { margin-top: 0; }
.cw h3 { font-size: 0.95rem; margin: 0.6rem 0 0; }
.cw-lead { margin: 0; color: var(--muted); font-size: 0.9rem; max-width: 46rem; }
.cw-fine { margin: 0; color: var(--muted); font-size: 0.8rem; max-width: 46rem; }
.cw-msg { color: var(--muted); padding: 1rem 0; }
.cw-err { color: #dc2626; }
.cw-note { margin: 0; padding: 0.6rem 0.8rem; border-left: 3px solid var(--accent);
  background: var(--surface-2, rgba(127, 127, 127, 0.08)); font-size: 0.9rem; }
.cw-kpis { display: grid; grid-template-columns: repeat(auto-fit, minmax(11rem, 1fr)); gap: 0.75rem; }
.cw-kpi { display: flex; flex-direction: column; gap: 0.2rem; padding: 0.75rem 0.9rem;
  border: 1px solid var(--border, rgba(127, 127, 127, 0.25)); border-radius: 8px; }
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
