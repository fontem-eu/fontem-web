<script setup>
/**
 * A country's profile: who it trades with and in what, from Eurostat's
 * Comext customs statistics. Overview, Imports and Exports tabs at
 * `/country/:code/:view?`, code in alpha-3 like everywhere else in the graph.
 * A member state also has a Wealth tab: how its wealth is distributed
 * (CountryWealthTab), and a Taxes & budget tab: what its government spends
 * and raises and how it taxes wealth (CountryFinanceTab). Both read the
 * stats store rather than the trade graph. Every country has an Ownership
 * tab: which companies own its companies, from the national registers and
 * GLEIF (CountryOwnershipTab, from the graph).
 *
 * Member states are read from their own declarations. Any other country is
 * the mirror of what members declared about it — Russia's exports are what
 * members say they imported from Russia — and the page says so in words,
 * because "imports from the EU" read as total imports is exactly the
 * mistake this data invites.
 */
import { computed, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { useI18n } from 'vue-i18n'
import MultiLineChart from '../components/charts/MultiLineChart.vue'
import ShareableChart from '../components/charts/ShareableChart.vue'
import CountryTradeTab from '../components/country/CountryTradeTab.vue'
import CountryWealthTab from '../components/country/CountryWealthTab.vue'
import CountryFinanceTab from '../components/country/CountryFinanceTab.vue'
import CountryContractsTab from '../components/country/CountryContractsTab.vue'
import CountryOwnershipTab from '../components/country/CountryOwnershipTab.vue'
import GranularityToggle from '../components/country/GranularityToggle.vue'
import CountryEvents from '../components/country/CountryEvents.vue'
import { eventMarks } from '../components/country/countryEvents.js'
import { countryName, flagOf, monthLabel } from '../components/country/countryNames.js'
import {
  atGranularity, granularityOf, granularityQuery, timelineMarks,
} from '../components/country/tradeSeries.js'
import { getCountry, getCountryEvents, getCountryTrade, getCountryTradeSeries } from '../api/countries.js'
import { fmtMoney } from '../utils/format.js'

const route = useRoute()
const router = useRouter()
const { t, locale } = useI18n()

const code = computed(() => String(route.params.code || '').toUpperCase())
const STATS_VIEWS = {
  wealth: 'country.wealth', finance: 'country.finance', contracts: 'country.contracts', ownership: 'country.ownership',
}
const view = computed(() => (['imports', 'exports', ...Object.keys(STATS_VIEWS)].includes(route.params.view)
  ? route.params.view : 'overview'))

const country = ref(null)
const state = ref('loading')

async function load() {
  state.value = 'loading'
  country.value = null
  try {
    country.value = await getCountry(code.value)
    state.value = 'ready'
  } catch (err) {
    state.value = err?.status === 404 ? 'notfound' : 'error'
  }
}
watch(code, load, { immediate: true })

const name = computed(() => (country.value
  ? countryName(country.value.code, country.value.iso2, country.value.label, locale.value)
  : code.value))
watch([name, view], ([n, v]) => {
  if (typeof document !== 'undefined') {
    document.title = `${n} — ${t(STATS_VIEWS[v] || 'country.trade')} | Dargle`
  }
})

// On a phone the tabs overflow sideways. Scroll the bar (never the page) so
// the open tab shows: a link straight to Taxes & budget otherwise lands with
// that tab past the right edge and nothing on screen says where you are.
const tabBar = ref(null)
function revealOpenTab() {
  const bar = tabBar.value
  const open = bar?.querySelector('.cv-tab.on')
  if (!open) return
  const visible = bar.getBoundingClientRect()
  const tab = open.getBoundingClientRect()
  if (tab.right > visible.right) bar.scrollLeft += tab.right - visible.right
  else if (tab.left < visible.left) bar.scrollLeft -= visible.left - tab.left
}
watch([view, state], revealOpenTab, { flush: 'post' })

const mirror = computed(() => country.value?.perspective === 'partner')
const latestLabel = computed(() => monthLabel(country.value?.latest_period, locale.value))

const tabs = computed(() => [
  { key: 'overview', to: `/country/${code.value}`, label: t('country.overview') },
  { key: 'imports', to: `/country/${code.value}/imports`,
    label: t(mirror.value ? 'country.mirror_imports' : 'country.imports') },
  { key: 'exports', to: `/country/${code.value}/exports`,
    label: t(mirror.value ? 'country.mirror_exports' : 'country.exports') },
  // Wealth, public-finance statistics and public contracts exist for the
  // member states only.
  ...(mirror.value ? [] : [
    { key: 'wealth', to: `/country/${code.value}/wealth`, label: t('country.wealth') },
    { key: 'finance', to: `/country/${code.value}/finance`, label: t('country.finance') },
    { key: 'contracts', to: `/country/${code.value}/contracts`, label: t('country.contracts') },
  ]),
  // Company ownership comes from GLEIF for every country, and from the
  // national registers loaded so far.
  { key: 'ownership', to: `/country/${code.value}/ownership`, label: t('country.ownership') },
])

// ── Overview ──────────────────────────────────────────────────────
const fullYear = computed(() => country.value?.latest_full_year)
// A mirror sums today's 27 members, but before 1999 only those that were
// members then report: ten until 1994, thirteen until 1998.
const mirrorBefore1999 = computed(() =>
  (country.value?.years || []).some((r) => r.year < 1999))
const yearRow = (y) => (country.value?.years || []).find((r) => r.year === y) || {}
const kpis = computed(() => {
  if (!fullYear.value) return []
  const now = yearRow(fullYear.value)
  const before = yearRow(fullYear.value - 1)
  const imp = now.imports_eur || 0
  const exp = now.exports_eur || 0
  const pct = (a, b) => (b ? (a - b) / b : null)
  return [
    { key: 'imports', label: t(mirror.value ? 'country.mirror_imports' : 'country.imports'),
      value: imp, change: pct(imp, before.imports_eur) },
    { key: 'exports', label: t(mirror.value ? 'country.mirror_exports' : 'country.exports'),
      value: exp, change: pct(exp, before.exports_eur) },
    { key: 'balance', label: t('country.balance'), value: exp - imp, change: null },
  ]
})

const fmtPct = (c) => new Intl.NumberFormat(locale.value, {
  style: 'percent', maximumFractionDigits: 0, signDisplay: 'exceptZero',
}).format(c)

// Per month or per year, from the URL (?granularity=year).
const granularity = computed(() => granularityOf(route.query))
function setGranularity(g) {
  router.replace({ query: granularityQuery(route.query, g) })
}

const monthly = ref({ import: [], export: [] })
const overviewSeries = computed(() => ['import', 'export']
  .map((flow, i) => ({
    name: tabs.value[i + 1].label,
    points: atGranularity(monthly.value[flow], granularity.value)
      .map((p) => ({ x: p.period, y: p.value_eur })),
  }))
  .filter((line) => line.points.length))
const tops = ref({})

async function loadOverview() {
  monthly.value = { import: [], export: [] }
  tops.value = {}
  if (!country.value || view.value !== 'overview') return
  const c = country.value.code
  const [imp, exp] = await Promise.allSettled([
    getCountryTradeSeries(c, { flow: 'import' }),
    getCountryTradeSeries(c, { flow: 'export' }),
  ])
  const months = (r) => (r.status === 'fulfilled' ? r.value.series : [])
  monthly.value = { import: months(imp), export: months(exp) }
  const year = fullYear.value
  const asks = [['import', 'partner'], ['export', 'partner'], ['import', 'product'], ['export', 'product']]
  const answers = await Promise.allSettled(asks.map(([flow, by]) =>
    getCountryTrade(c, { flow, by, year, limit: 5 })))
  const out = {}
  asks.forEach(([flow, by], i) => {
    out[`${flow}-${by}`] = answers[i].status === 'fulfilled' ? answers[i].value.rows : []
  })
  tops.value = out
}
watch([country, view], loadOverview)

// Conflicts, territorial changes and sanctions, from their datasets. A
// country without any, or an API without the route yet, shows none.
const sourced = ref({ events: [], sources: {} })
async function loadEvents() {
  sourced.value = { events: [], sources: {} }
  if (!country.value || view.value !== 'overview') return
  // On an error the trade overview stands without them.
  sourced.value = await getCountryEvents(country.value.code)
    .catch(() => ({ events: [], sources: {} }))
}
watch([country, view], loadEvents)

const chartStart = computed(() => overviewSeries.value
  .flatMap((line) => line.points.map((p) => p.x)).sort()[0] || '')

const events = computed(() => {
  const periods = new Set(overviewSeries.value.flatMap((line) => line.points.map((p) => p.x)))
  return [
    ...timelineMarks(country.value?.latest_period, granularity.value, t),
    ...eventMarks([{ name: name.value, events: sourced.value.events }], granularity.value, t, periods),
  ]
})

function topLink(flow, by, row) {
  const tab = flow === 'import' ? 'imports' : 'exports'
  const query = by === 'partner'
    ? { partner: row.code, by: 'chapter', year: fullYear.value }
    : { product: row.code, by: 'partner', year: fullYear.value }
  return { path: `/country/${code.value}/${tab}`, query }
}

function topName(by, row) {
  return by === 'partner'
    ? `${flagOf(row.iso2)} ${countryName(row.code, row.iso2, row.label, locale.value)}`
    : `${row.code} · ${row.label || row.code}`
}

const topLists = computed(() => [
  // In the mirror, the country's imports are members' exports: grouped by
  // partner, they are the member states selling to it.
  { key: 'import-partner', title: t(mirror.value ? 'country.top_members_selling' : 'country.top_suppliers') },
  { key: 'export-partner', title: t(mirror.value ? 'country.top_members_buying' : 'country.top_customers') },
  { key: 'import-product', title: t(mirror.value ? 'country.top_products_bought' : 'country.top_imports') },
  { key: 'export-product', title: t(mirror.value ? 'country.top_products_sold' : 'country.top_exports') },
])
</script>

<template>
  <div class="country" data-testid="country-view">
    <p v-if="state === 'loading'" class="cv-msg">{{ $t('app.loading') }}</p>
    <p v-else-if="state === 'notfound'" class="cv-msg" data-testid="country-not-found">
      {{ $t('country.not_found') }}
    </p>
    <p v-else-if="state === 'error'" class="cv-msg cv-err">{{ $t('country.load_error') }}</p>

    <template v-else>
      <p class="cv-eyebrow">{{ $t('country.country') }}</p>
      <h1 class="cv-name" data-testid="country-name">
        <span v-if="country.iso2" class="cv-flag">{{ flagOf(country.iso2) }}</span>{{ name }}
      </h1>
      <p class="cv-chips">
        <span class="cv-chip" data-testid="country-perspective">
          {{ $t(mirror ? 'country.not_member' : 'country.member') }}
        </span>
        <span v-if="latestLabel && !STATS_VIEWS[view]" class="cv-chip">
          {{ $t('country.data_through', { period: latestLabel }) }}
        </span>
      </p>

      <nav ref="tabBar" class="cv-tabs" :aria-label="$t('country.sections')">
        <router-link
v-for="tab in tabs" :key="tab.key" :to="tab.to" class="cv-tab"
                     :class="{ on: view === tab.key }" :data-testid="`country-tab-${tab.key}`">
          {{ tab.label }}
        </router-link>
      </nav>

      <CountryTradeTab v-if="view === 'imports'" :country="country" flow="import" />
      <CountryTradeTab v-else-if="view === 'exports'" :country="country" flow="export" />
      <CountryWealthTab v-else-if="view === 'wealth'" :country="country" :name="name" />
      <CountryFinanceTab v-else-if="view === 'finance'" :country="country" :name="name" />
      <CountryContractsTab v-else-if="view === 'contracts'" :country="country" :name="name" />
      <CountryOwnershipTab v-else-if="view === 'ownership'" :country="country" :name="name" />

      <section v-else class="cv-overview" data-testid="country-overview">
        <p v-if="mirror" class="cv-note" data-testid="country-mirror-overview">
          {{ $t('country.mirror_overview', { country: name }) }}
          {{ $t('country.mirror_confidential') }}
          <template v-if="mirrorBefore1999">{{ $t('country.mirror_coverage') }}</template>
        </p>
        <p v-if="!fullYear" class="cv-msg" data-testid="country-no-trade">{{ $t('country.no_trade') }}</p>
        <template v-else>
          <div class="cv-kpis">
            <div v-for="k in kpis" :key="k.key" class="cv-kpi" :data-testid="`country-kpi-${k.key}`">
              <span class="cv-kpi-label">{{ k.label }} · {{ fullYear }}</span>
              <strong>{{ fmtMoney(k.value) }}</strong>
              <span v-if="k.change != null" :class="k.change >= 0 ? 'up' : 'down'">
                {{ fmtPct(k.change) }} {{ $t('country.vs_year', { year: fullYear - 1 }) }}
              </span>
            </div>
          </div>

          <div class="cv-chart-head">
            <h2>{{ $t(granularity === 'year' ? 'country.yearly_trade' : 'country.monthly_trade') }}</h2>
            <GranularityToggle :value="granularity" @change="setGranularity" />
          </div>
          <ShareableChart
            v-if="overviewSeries.length"
            :name="`${name} — ${$t(granularity === 'year' ? 'country.yearly_trade' : 'country.monthly_trade')}`"
          >
            <MultiLineChart
              :series="overviewSeries"
              :events="events"
              :format-value="(v) => fmtMoney(v)"
              :y-label="$t('country.metric_value')"
            />
          </ShareableChart>
          <p v-if="latestLabel" class="cv-fine">
            {{ $t('country.provisional_note', { period: latestLabel }) }}
          </p>

          <div class="cv-tops">
            <section v-for="list in topLists" :key="list.key" class="cv-top">
              <h3>{{ list.title }} · {{ fullYear }}</h3>
              <ol>
                <li v-for="row in tops[list.key] || []" :key="row.code">
                  <router-link
                    :to="topLink(list.key.split('-')[0], list.key.split('-')[1], row)"
                    class="cv-top-name"
                    :title="topName(list.key.split('-')[1], row)"
                  >
                    {{ topName(list.key.split('-')[1], row) }}
                  </router-link>
                  <span class="cv-top-v">{{ fmtMoney(row.value_eur) }}</span>
                </li>
              </ol>
            </section>
          </div>
          <CountryEvents :events="sourced.events" :sources="sourced.sources" :since="chartStart" />
        </template>
      </section>

      <p v-if="!STATS_VIEWS[view]" class="cv-source">{{ $t('country.source') }}</p>
    </template>
  </div>
</template>

<style scoped>
.country { max-width: 68rem; margin: 0 auto; padding: 1.5rem 1rem 3rem; }
.cv-msg { color: var(--muted); padding: 1rem 0; }
.cv-err { color: #dc2626; }
.cv-eyebrow { text-transform: uppercase; letter-spacing: 0.08em; font-size: 0.75rem; color: var(--muted); margin: 0 0 0.25rem; }
.cv-name { font-size: 1.7rem; line-height: 1.2; margin: 0 0 0.5rem; }
.cv-flag { margin-right: 0.5rem; }
.cv-chips { display: flex; gap: 0.4rem; flex-wrap: wrap; margin: 0 0 1rem; }
.cv-chip { padding: 0.1rem 0.55rem; border-radius: var(--radius-sm); font-size: 0.78rem;
  background: var(--surface-2, rgba(127, 127, 127, 0.15)); }
/* Five tabs no longer fit a phone: the row scrolls sideways instead of
   wrapping a label onto three lines. */
.cv-tabs { display: flex; gap: 0.25rem; border-bottom: 1px solid var(--border, rgba(127, 127, 127, 0.3)); margin: 0 0 1.25rem;
  overflow-x: auto; scrollbar-width: none; }
.cv-tabs::-webkit-scrollbar { display: none; }
.cv-tab { padding: 0.45rem 0.9rem; text-decoration: none; color: var(--muted); border-bottom: 2px solid transparent; margin-bottom: -1px;
  white-space: nowrap; flex-shrink: 0; }
.cv-tab.on { color: var(--ink); border-bottom-color: var(--accent); font-weight: 600; }
.cv-overview { display: flex; flex-direction: column; gap: 1rem; }
.cv-overview h2 { font-size: 1rem; margin: 0; }
.cv-chart-head { display: flex; justify-content: space-between; align-items: center; gap: 1rem;
  flex-wrap: wrap; margin: 0.5rem 0 0; }
.cv-note { margin: 0; padding: 0.6rem 0.8rem; border-left: 3px solid var(--accent);
  background: var(--surface-2, rgba(127, 127, 127, 0.08)); font-size: 0.9rem; }
.cv-kpis { display: grid; grid-template-columns: repeat(auto-fit, minmax(12rem, 1fr)); gap: 0.75rem; }
.cv-kpi { display: flex; flex-direction: column; gap: 0.2rem; padding: 0.75rem 0.9rem;
  border: 1px solid var(--border, rgba(127, 127, 127, 0.25)); border-radius: var(--radius); }
.cv-kpi strong { font-size: 1.35rem; }
.cv-kpi-label { font-size: 0.78rem; color: var(--muted); }
.cv-tops { display: grid; grid-template-columns: repeat(auto-fit, minmax(15rem, 1fr)); gap: 1rem 1.5rem; }
.cv-top h3 { font-size: 0.9rem; margin: 0 0 0.4rem; }
.cv-top ol { margin: 0; padding-left: 1.2rem; font-size: 0.88rem; }
.cv-top li { padding: 0.15rem 0; display: flex; justify-content: space-between; gap: 0.5rem; }
.cv-top-name { overflow: hidden; display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; }
.cv-fine { margin: 0; font-size: 0.78rem; color: var(--muted); }
.cv-top-v { color: var(--muted); font-variant-numeric: tabular-nums; white-space: nowrap; }
.up { color: #15803d; font-size: 0.8rem; }
.down { color: #b91c1c; font-size: 0.8rem; }
.cv-source { margin: 2rem 0 0; font-size: 0.78rem; color: var(--muted); }
</style>
