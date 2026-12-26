<script setup>
/**
 * A member state's public finances and how it taxes wealth, from
 * fontem-api /countries/:code/public-finance. Each section has its own
 * source and year, because the sources publish on different calendars:
 *
 * - Budget, spending by function, taxes by kind: Eurostat (euros, share
 *   of GDP).
 * - Property, net-wealth and inheritance taxes: the OECD. Only 4210 is a
 *   wealth tax on people; the page says whether the country has one.
 * - Tax havens and effective tax rates: the EU Tax Observatory, in US
 *   dollars or as rates, as published.
 * - How the country ranks among the member states on the headline figures.
 * - Who received the most EU Recovery Fund money (CountryRecoveryFund, from
 *   the graph rather than the stats store, so it loads on its own).
 *
 * Every share arrives as a fraction. A section the API returns as null is
 * left out.
 */
import { computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import MultiLineChart from '../charts/MultiLineChart.vue'
import ShareableChart from '../charts/ShareableChart.vue'
import CountryRecoveryFund from './CountryRecoveryFund.vue'
import { getCountryPublicFinance } from '../../api/countries.js'
import { fmtMoney } from '../../utils/format.js'
import { categorical } from '../../utils/vizPalette.js'

const props = defineProps({
  country: { type: Object, required: true },
  name: { type: String, required: true },
})

// A chart's title as a downloaded figure: whose figures, then the heading.
const titled = (heading) => `${props.name} — ${heading}`

const { t, locale } = useI18n()

const finance = ref(null)
const state = ref('loading')

async function load() {
  state.value = 'loading'
  finance.value = null
  try {
    finance.value = await getCountryPublicFinance(props.country.code)
    state.value = 'ready'
  } catch (err) {
    state.value = err?.status === 404 ? 'empty' : 'error'
  }
}
watch(() => props.country.code, load, { immediate: true })

const budget = computed(() => finance.value?.budget || null)
const spending = computed(() => finance.value?.spending || null)
const revenue = computed(() => finance.value?.revenue || null)
const taxes = computed(() => finance.value?.wealth_taxes || null)
const havens = computed(() => finance.value?.tax_havens || null)

// ── Formatting ────────────────────────────────────────────────────
const pct = (x, digits = 1) => (x == null ? '—' : new Intl.NumberFormat(locale.value, {
  style: 'percent', minimumFractionDigits: 0, maximumFractionDigits: digits,
}).format(x))
/** Small shares (a net-wealth tax is a few hundredths of GDP) need more digits. */
const smallPct = (x) => pct(x, Math.abs(x ?? 0) < 0.01 ? 2 : 1)
const euros = (v) => fmtMoney(v)
const dollarsBn = (v) => (v == null ? '—' : fmtMoney(v * 1e9, 'USD'))
const amount = (v, currency) => (v == null || !currency ? '—' : fmtMoney(v, currency))

// ── Budget ────────────────────────────────────────────────────────
// A figure the source has not published for the year is left out rather
// than shown as a dash (and a missing balance is neither deficit nor surplus).
const budgetKpis = computed(() => {
  const b = budget.value
  if (!b) return []
  return [
    { key: 'spending', label: t('finance.kpi_spending'), eur: b.expenditure_eur, gdp: b.expenditure_gdp },
    { key: 'revenue', label: t('finance.kpi_revenue'), eur: b.revenue_eur, gdp: b.revenue_gdp },
    { key: 'balance', label: t(b.balance_gdp < 0 ? 'finance.kpi_deficit' : 'finance.kpi_surplus'),
      eur: b.balance_eur, gdp: b.balance_gdp },
  ].filter((k) => k.gdp != null).map((k) => ({
    key: k.key, label: k.label, value: euros(k.eur), sub: t('finance.of_gdp', { share: pct(k.gdp) }),
  }))
})

const budgetSeries = computed(() => {
  const history = budget.value?.history || []
  return [['expenditure_gdp', 'finance.kpi_spending'], ['revenue_gdp', 'finance.kpi_revenue']]
    .map(([key, label], i) => ({
      name: t(label), color: categorical(i),
      points: history.filter((r) => r[key] != null).map((r) => ({ x: r.year, y: r[key] })),
    }))
    .filter((s) => s.points.length)
})
const budgetFirstYear = computed(() => budget.value?.history?.[0]?.year)

// ── Spending and revenue as bars ──────────────────────────────────
/** Rows for a bar list: width relative to the largest row. */
function barRows(items, valueOf) {
  const max = Math.max(0, ...items.map(valueOf).filter((v) => v != null))
  return items.map((item) => ({ ...item, width: max > 0 ? Math.max(0, valueOf(item)) / max : 0 }))
}
const spendingRows = computed(() => barRows(
  (spending.value?.functions || []).map((f) => ({
    key: f.function, label: t(`finance.cofog.${f.function}`),
    value: euros(f.eur), share: pct(f.share), raw: f.eur,
  })),
  (r) => r.raw,
))
const revenueRows = computed(() => barRows(
  (revenue.value?.parts || []).map((p) => ({
    key: p.item, label: t(`finance.revenue_item.${p.item}`),
    value: euros(p.eur), share: pct(p.gdp), raw: p.gdp,
  })),
  (r) => r.raw,
))

// ── Wealth taxes (OECD) ───────────────────────────────────────────
const taxRows = computed(() => (taxes.value?.categories || []).map((c) => ({
  ...c, label: t(`finance.oecd.${c.category}`),
  sub: ['T_4210', 'T_4220'].includes(c.category),
})))
const individualTax = computed(() => taxRows.value.find((c) => c.category === 'T_4210') || null)
const wealthTaxNote = computed(() => {
  if (!taxes.value) return null
  const last = taxes.value.individual_wealth_tax_last_year
  if (last != null && last === taxes.value.year && individualTax.value?.gdp) {
    return t('finance.wealth_tax_now', { country: props.name, share: smallPct(individualTax.value.gdp),
      year: last })
  }
  if (last != null) return t('finance.wealth_tax_ended', { country: props.name, year: last })
  return t('finance.wealth_tax_none', { country: props.name, year: taxes.value.history?.[0]?.year })
})
const taxSeries = computed(() => {
  const history = taxes.value?.history || []
  return ['property', 'net_wealth', 'inheritance'].map((key, i) => ({
    name: t(`finance.series_${key}`), color: categorical(i),
    points: history.filter((r) => r[key] != null).map((r) => ({ x: r.year, y: r[key] })),
  })).filter((s) => s.points.length)
})
const taxFirstYear = computed(() => taxes.value?.history?.[0]?.year)

// ── Tax havens (EU Tax Observatory) ───────────────────────────────
const offshore = computed(() => havens.value?.offshore || null)
const shifting = computed(() => havens.value?.profit_shifting || null)
const rates = computed(() => havens.value?.effective_tax || null)
const LOCATIONS = ['europe', 'swiss', 'asian', 'americ']
const offshoreRows = computed(() => barRows(
  LOCATIONS.filter((loc) => offshore.value?.by_location?.[loc] != null).map((loc) => ({
    key: loc, label: t(`finance.location.${loc}`),
    value: dollarsBn(offshore.value.by_location[loc]), raw: offshore.value.by_location[loc],
  })),
  (r) => r.raw,
))
/** Profit shifting as KPIs: what leaves the country, or for a tax haven,
 * what arrives. */
function shiftingKpis(s) {
  if (s?.profits_shifted_usd_bn != null) {
    return [
      { key: 'shifted', label: t('finance.kpi_shifted', { year: s.year }),
        value: dollarsBn(s.profits_shifted_usd_bn),
        sub: s.eu_havens_share == null ? null : t('finance.eu_havens', { share: pct(s.eu_havens_share, 0) }) },
      { key: 'tax_lost', label: t('finance.kpi_tax_lost'), value: dollarsBn(s.tax_lost_usd_bn),
        sub: s.corp_tax_lost == null ? null : t('finance.of_corporate_tax', { share: pct(s.corp_tax_lost, 0) }) },
    ]
  }
  if (s?.profits_received_usd_bn != null) {
    return [
      { key: 'received', label: t('finance.kpi_received', { year: s.year }),
        value: dollarsBn(s.profits_received_usd_bn) },
      { key: 'tax_gained', label: t('finance.kpi_tax_gained'), value: dollarsBn(s.tax_gained_usd_bn) },
    ]
  }
  return []
}
const havenKpis = computed(() => [
  ...(offshore.value ? [{ key: 'offshore', label: t('finance.kpi_offshore', { year: offshore.value.year }),
    value: dollarsBn(offshore.value.total_usd_bn) }] : []),
  ...shiftingKpis(shifting.value),
])
const RATES = ['capital', 'labour', 'corporate', 'total_ndp']
const rateKpis = computed(() => (rates.value
  ? RATES.filter((k) => rates.value[k] != null).map((k) => ({
    key: k, label: t(`finance.rate.${k}`), value: pct(rates.value[k], 0),
  }))
  : []))
const rateSeries = computed(() => {
  const history = rates.value?.history || []
  return ['capital', 'labour', 'corporate'].map((key, i) => ({
    name: t(`finance.rate.${key}`), color: categorical(i),
    points: history.filter((r) => r[key] != null).map((r) => ({ x: r.year, y: r[key] })),
  })).filter((s) => s.points.length)
})
const rateFirstYear = computed(() => rates.value?.history?.[0]?.year)

// ── Compared with the other member states ─────────────────────────
const ordinal = (n) => new Intl.NumberFormat(locale.value).format(n)
const compareRows = computed(() => (finance.value?.compare || []).map((c) => {
  const small = ['property_tax_gdp', 'net_wealth_tax_gdp', 'inheritance_tax_gdp'].includes(c.key)
  const fmt = small ? smallPct : pct
  return {
    key: c.key, label: t(`finance.compare.${c.key}`), year: c.year,
    value: fmt(c.value), median: fmt(c.median),
    rank: t('finance.rank_of', { rank: ordinal(c.rank), of: ordinal(c.of) }),
  }
}))
</script>

<template>
  <section class="cf" data-testid="country-finance">
    <p v-if="state === 'loading'" class="cf-msg">{{ $t('app.loading') }}</p>
    <p v-else-if="state === 'error'" class="cf-msg cf-err">{{ $t('finance.load_error') }}</p>
    <p v-else-if="state === 'empty'" class="cf-msg" data-testid="country-finance-empty">
      {{ $t(country.perspective === 'partner' ? 'finance.members_only' : 'finance.no_data') }}
    </p>

    <template v-else>
      <template v-if="budget">
        <h2>{{ $t('finance.budget_heading', { year: budget.year }) }}</h2>
        <p class="cf-lead">{{ $t('finance.budget_lead') }}</p>
        <div class="cf-kpis">
          <div v-for="k in budgetKpis" :key="k.key" class="cf-kpi" :data-testid="`finance-kpi-${k.key}`">
            <span class="cf-kpi-label">{{ k.label }}</span>
            <strong>{{ k.value }}</strong>
            <span class="cf-kpi-sub">{{ k.sub }}</span>
          </div>
        </div>
        <template v-if="budgetSeries.length">
          <h3>{{ $t('finance.budget_history', { year: budgetFirstYear }) }}</h3>
          <ShareableChart :name="titled($t('finance.budget_history', { year: budgetFirstYear }))">
            <MultiLineChart
              :series="budgetSeries" x-is-numeric
              :format-value="(v) => pct(v)" :format-x="String" :format-y="(v) => pct(v, 0)"
              :x-label="$t('country.year')" :y-label="$t('finance.share_of_gdp')"
            />
          </ShareableChart>
        </template>
      </template>

      <template v-if="spendingRows.length">
        <h3>{{ $t('finance.spending_heading', { year: spending.year }) }}</h3>
        <p class="cf-fine">{{ $t('finance.spending_lead') }}</p>
        <ul class="cf-bars" data-testid="finance-spending">
          <li v-for="r in spendingRows" :key="r.key" class="cf-bar">
            <span class="cf-bar-label">{{ r.label }}</span>
            <span class="cf-bar-track"><span class="cf-bar-fill" :style="{ width: `${r.width * 100}%` }" /></span>
            <span class="cf-bar-value">{{ r.value }}</span>
            <span class="cf-bar-share">{{ r.share }}</span>
          </li>
        </ul>
      </template>

      <template v-if="revenueRows.length">
        <h3>{{ $t('finance.revenue_heading', { year: revenue.year }) }}</h3>
        <p class="cf-fine">{{ $t('finance.revenue_lead', { share: pct(revenue.total_gdp), total: euros(revenue.total_eur) }) }}</p>
        <ul class="cf-bars" data-testid="finance-revenue">
          <li v-for="r in revenueRows" :key="r.key" class="cf-bar">
            <span class="cf-bar-label">{{ r.label }}</span>
            <span class="cf-bar-track"><span class="cf-bar-fill" :style="{ width: `${r.width * 100}%` }" /></span>
            <span class="cf-bar-value">{{ r.value }}</span>
            <span class="cf-bar-share">{{ r.share }}</span>
          </li>
        </ul>
      </template>
      <p v-if="budget || spending || revenue" class="cf-source">{{ $t('finance.source_eurostat') }}</p>

      <template v-if="taxes">
        <h2>{{ $t('finance.wealth_heading', { year: taxes.year }) }}</h2>
        <p class="cf-note" data-testid="finance-wealth-tax-note">{{ wealthTaxNote }}</p>
        <div class="cf-scroll">
          <table class="cf-table" data-testid="finance-wealth-taxes">
            <thead>
              <tr>
                <th scope="col">{{ $t('finance.col_tax') }}</th>
                <th scope="col">{{ $t('finance.share_of_gdp') }}</th>
                <th scope="col">{{ $t('finance.col_of_tax') }}</th>
                <th scope="col">{{ $t('finance.col_amount') }}</th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="c in taxRows" :key="c.category" :class="{ 'cf-sub': c.sub }">
                <th scope="row">{{ c.label }}</th>
                <td>{{ smallPct(c.gdp) }}</td>
                <td>{{ smallPct(c.share_of_tax) }}</td>
                <td>{{ amount(c.amount, c.currency) }}</td>
              </tr>
            </tbody>
          </table>
        </div>
        <template v-if="taxSeries.length">
          <h3>{{ $t('finance.wealth_history', { year: taxFirstYear }) }}</h3>
          <ShareableChart :name="titled($t('finance.wealth_history', { year: taxFirstYear }))">
            <MultiLineChart
              :series="taxSeries" x-is-numeric
              :format-value="(v) => smallPct(v)" :format-x="String" :format-y="(v) => smallPct(v)"
              :x-label="$t('country.year')" :y-label="$t('finance.share_of_gdp')"
            />
          </ShareableChart>
        </template>
        <p class="cf-source">{{ $t('finance.source_oecd') }}</p>
      </template>

      <template v-if="havens">
        <h2>{{ $t('finance.havens_heading') }}</h2>
        <p class="cf-lead">{{ $t('finance.havens_lead') }}</p>
        <div v-if="havenKpis.length" class="cf-kpis">
          <div v-for="k in havenKpis" :key="k.key" class="cf-kpi" :data-testid="`finance-kpi-${k.key}`">
            <span class="cf-kpi-label">{{ k.label }}</span>
            <strong>{{ k.value }}</strong>
            <span v-if="k.sub" class="cf-kpi-sub">{{ k.sub }}</span>
          </div>
        </div>
        <template v-if="offshoreRows.length">
          <h3>{{ $t('finance.offshore_where') }}</h3>
          <ul class="cf-bars" data-testid="finance-offshore">
            <li v-for="r in offshoreRows" :key="r.key" class="cf-bar cf-bar-short">
              <span class="cf-bar-label">{{ r.label }}</span>
              <span class="cf-bar-track"><span class="cf-bar-fill" :style="{ width: `${r.width * 100}%` }" /></span>
              <span class="cf-bar-value">{{ r.value }}</span>
            </li>
          </ul>
        </template>
        <p v-if="offshore?.attracted_usd_bn" class="cf-fine" data-testid="finance-attracted">
          {{ $t('finance.attracted', { value: dollarsBn(offshore.attracted_usd_bn) }) }}
        </p>
        <template v-if="rates">
          <h3>{{ $t('finance.rates_heading', { year: rates.year }) }}</h3>
          <p class="cf-fine">{{ $t('finance.rates_lead') }}</p>
          <div class="cf-kpis">
            <div v-for="k in rateKpis" :key="k.key" class="cf-kpi" :data-testid="`finance-rate-${k.key}`">
              <span class="cf-kpi-label">{{ k.label }}</span>
              <strong>{{ k.value }}</strong>
            </div>
          </div>
          <template v-if="rateSeries.length">
            <h3>{{ $t('finance.rates_history', { year: rateFirstYear }) }}</h3>
            <ShareableChart :name="titled($t('finance.rates_history', { year: rateFirstYear }))">
              <MultiLineChart
                :series="rateSeries" x-is-numeric
                :format-value="(v) => pct(v, 0)" :format-x="String" :format-y="(v) => pct(v, 0)"
                :x-label="$t('country.year')" :y-label="$t('finance.rate_axis')"
              />
            </ShareableChart>
          </template>
        </template>
        <p class="cf-source">{{ $t('finance.source_taxobs') }}</p>
      </template>

      <template v-if="compareRows.length">
        <h2>{{ $t('finance.compare_heading', { country: name }) }}</h2>
        <p class="cf-fine">{{ $t('finance.compare_lead') }}</p>
        <div class="cf-scroll">
          <table class="cf-table" data-testid="finance-compare">
            <thead>
              <tr>
                <th scope="col">{{ $t('finance.col_measure') }}</th>
                <th scope="col">{{ name }}</th>
                <th scope="col">{{ $t('finance.col_rank') }}</th>
                <th scope="col">{{ $t('finance.col_median') }}</th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="c in compareRows" :key="c.key">
                <th scope="row">{{ c.label }} <span class="cf-year">{{ c.year }}</span></th>
                <td>{{ c.value }}</td>
                <td>{{ c.rank }}</td>
                <td>{{ c.median }}</td>
              </tr>
            </tbody>
          </table>
        </div>
      </template>
    </template>

    <!-- Its own source and request: shown whatever the statistics hold. -->
    <CountryRecoveryFund :country="country" :name="name" />
  </section>
</template>

<style scoped>
.cf { display: flex; flex-direction: column; gap: 0.9rem; }
.cf h2 { font-size: 1.1rem; margin: 0.75rem 0 0; }
.cf h2:first-child { margin-top: 0; }
.cf h3 { font-size: 0.95rem; margin: 0.6rem 0 0; }
.cf-lead { margin: 0; color: var(--muted); font-size: 0.9rem; max-width: 46rem; }
.cf-fine { margin: 0; color: var(--muted); font-size: 0.8rem; max-width: 46rem; }
.cf-msg { color: var(--muted); padding: 1rem 0; }
.cf-err { color: #dc2626; }
.cf-note { margin: 0; padding: 0.6rem 0.8rem; border-left: 3px solid var(--accent);
  background: var(--surface-2, rgba(127, 127, 127, 0.08)); font-size: 0.9rem; }
.cf-kpis { display: grid; grid-template-columns: repeat(auto-fit, minmax(11rem, 1fr)); gap: 0.75rem; }
.cf-kpi { display: flex; flex-direction: column; gap: 0.2rem; padding: 0.75rem 0.9rem;
  border: 1px solid var(--border, rgba(127, 127, 127, 0.25)); border-radius: var(--radius); }
.cf-kpi strong { font-size: 1.35rem; font-variant-numeric: tabular-nums; }
.cf-kpi-label, .cf-kpi-sub { font-size: 0.78rem; color: var(--muted); }
.cf-bars { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: 0.35rem; }
.cf-bar { display: grid; grid-template-columns: minmax(8rem, 15rem) 1fr auto 3.5rem; gap: 0.6rem;
  align-items: center; font-size: 0.86rem; }
.cf-bar-short { grid-template-columns: minmax(8rem, 15rem) 1fr auto; }
.cf-bar-label { overflow-wrap: anywhere; }
.cf-bar-track { height: 0.7rem; background: var(--surface-2, rgba(127, 127, 127, 0.1)); border-radius: 4px; }
.cf-bar-fill { display: block; height: 100%; background: var(--accent); border-radius: 4px; min-width: 2px; }
.cf-bar-value, .cf-bar-share { font-variant-numeric: tabular-nums; text-align: right; white-space: nowrap; }
.cf-bar-share { color: var(--muted); }
.cf-scroll { overflow-x: auto; }
.cf-table { border-collapse: collapse; width: 100%; font-size: 0.86rem; }
.cf-table th, .cf-table td { padding: 0.35rem 0.6rem; text-align: right; white-space: nowrap;
  border-bottom: 1px solid var(--border, rgba(127, 127, 127, 0.25)); font-variant-numeric: tabular-nums; }
.cf-table th:first-child { text-align: left; white-space: normal; min-width: 11rem; }
.cf-table thead th { font-size: 0.75rem; color: var(--muted); font-weight: 600; }
.cf-sub th:first-child { padding-left: 1.4rem; font-weight: 400; }
.cf-year { color: var(--muted); font-size: 0.75rem; font-weight: 400; }
.cf-source { margin: 0; font-size: 0.78rem; color: var(--muted); }
@media (max-width: 640px) {
  .cf-bar, .cf-bar-short { grid-template-columns: 1fr auto; }
  .cf-bar-track { grid-column: 1 / -1; grid-row: 2; }
  .cf-bar-share { display: none; }
}
</style>
