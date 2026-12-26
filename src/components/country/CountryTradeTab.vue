<script setup>
/**
 * One direction of a country's goods trade: a year of it, grouped by
 * partner, HS heading or chapter, filtered by commodity and partner, with
 * the selection's month-by-month line above the table.
 *
 * The selection lives in the URL (?year=&by=&product=&partner=&metric=
 * &granularity=) so a view can be shared or cited: "Hungary's crude oil
 * imports from Russia, monthly" is one link. Clicking a row narrows to it — a partner shows what
 * is traded with it, a chapter its headings, a heading who trades it.
 *
 * For a country outside the EU the figures are the mirror of what member
 * states declared (perspective 'partner'), so its "imports" are exports
 * from the EU and its partners are member states; the labels say so.
 */
import { computed, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { useI18n } from 'vue-i18n'
import MultiLineChart from '../charts/MultiLineChart.vue'
import ShareableChart from '../charts/ShareableChart.vue'
import Sparkline from '../charts/Sparkline.vue'
import GranularityToggle from './GranularityToggle.vue'
import { getCountryEvents, getCountryTrade, getCountryTradeSeries } from '../../api/countries.js'
import { fmtMoney } from '../../utils/format.js'
import { countryName, flagOf, monthLabel } from './countryNames.js'
import { atGranularity, granularityOf, granularityQuery, timelineMarks } from './tradeSeries.js'
import { eventMarks } from './countryEvents.js'
import CountryEvents from './CountryEvents.vue'

const props = defineProps({
  country: { type: Object, required: true },
  flow: { type: String, required: true },   // 'import' | 'export'
})

const route = useRoute()
const router = useRouter()
const { t, locale } = useI18n()

const mirror = computed(() => props.country.perspective === 'partner')
const years = computed(() => [...(props.country.years || [])].reverse())

// ── Selection, from and to the URL ────────────────────────────────
const year = computed(() => Number(route.query.year) || props.country.latest_full_year)
const by = computed(() => (['partner', 'product', 'chapter'].includes(route.query.by)
  ? route.query.by : 'partner'))
const product = computed(() => route.query.product || null)
const partner = computed(() => route.query.partner || null)
const metric = computed(() => (['value', 'volume', 'price'].includes(route.query.metric)
  ? route.query.metric : 'value'))
const chapter = computed(() => (product.value ? product.value.slice(0, 2) : null))
const granularity = computed(() => granularityOf(route.query))

function select(changes) {
  const query = { ...route.query, ...changes }
  for (const k of Object.keys(query)) if (query[k] == null || query[k] === '') delete query[k]
  void router.replace({ query })
}

/** Narrow to a clicked row. */
function drill(row) {
  if (by.value === 'partner') {
    select({ partner: row.code, by: product.value ? 'product' : 'chapter' })
  } else if (by.value === 'chapter') {
    select({ product: row.code, by: 'product' })
  } else {
    select({ product: row.code, by: partner.value ? 'product' : 'partner' })
  }
}

// ── Data ──────────────────────────────────────────────────────────
const table = ref(null)
const series = ref([])
const chapters = ref([])
const headings = ref([])
const partners = ref([])
const state = ref('loading')

async function loadTable() {
  state.value = 'loading'
  try {
    table.value = await getCountryTrade(props.country.code, {
      flow: props.flow, year: year.value, by: by.value,
      product: product.value, partner: partner.value, limit: 300,
    })
    state.value = table.value.rows.length ? 'ready' : 'empty'
  } catch {
    state.value = 'error'
  }
}

async function loadSeries() {
  try {
    const r = await getCountryTradeSeries(props.country.code, {
      flow: props.flow, product: product.value, partner: partner.value,
    })
    series.value = r.series
  } catch {
    series.value = []
  }
}

// The filter menus: every chapter and partner of the year, and the
// headings of the chosen chapter. Unfiltered on purpose, so a menu never
// hides the way back out of a narrow selection.
async function loadOptions() {
  const base = { flow: props.flow, year: year.value, limit: 2000 }
  const [ch, pa] = await Promise.allSettled([
    getCountryTrade(props.country.code, { ...base, by: 'chapter' }),
    getCountryTrade(props.country.code, { ...base, by: 'partner' }),
  ])
  chapters.value = ch.status === 'fulfilled' ? ch.value.rows : []
  partners.value = pa.status === 'fulfilled' ? pa.value.rows : []
}

async function loadHeadings() {
  headings.value = []
  if (!chapter.value) return
  try {
    const r = await getCountryTrade(props.country.code, {
      flow: props.flow, year: year.value, by: 'product', product: chapter.value, limit: 2000,
    })
    headings.value = r.rows
  } catch {
    headings.value = []
  }
}

watch([() => props.country.code, () => props.flow, year, by, product, partner],
  loadTable, { immediate: true })
watch([() => props.country.code, () => props.flow, product, partner], loadSeries, { immediate: true })
watch([() => props.country.code, () => props.flow, year], loadOptions, { immediate: true })
watch([() => props.country.code, () => props.flow, year, chapter], loadHeadings, { immediate: true })

// ── Presentation ──────────────────────────────────────────────────
const isPartnerRow = computed(() => by.value === 'partner')

function rowName(row) {
  if (isPartnerRow.value) return countryName(row.code, row.iso2, row.label, locale.value)
  return row.label || row.code
}

function partnerName(code) {
  const row = partners.value.find((p) => p.code === code)
  return countryName(code, row?.iso2, row?.label, locale.value)
}

function productName(code) {
  const row = [...headings.value, ...chapters.value].find((p) => p.code === code)
  return row?.label ? `${code} · ${row.label}` : code
}

const tonnes = (kg) => (kg ? kg / 1000 : 0)
function fmtTonnes(kg) {
  const n = tonnes(kg)
  if (!n) return '—'
  return `${new Intl.NumberFormat(locale.value, {
    notation: n >= 1e4 ? 'compact' : 'standard', maximumSignificantDigits: 3,
  }).format(n)} t`
}
/** Euro per tonne: whole euros below €10K, compact above. */
function fmtPerTonne(v) {
  if (v == null || !Number.isFinite(v)) return '—'
  if (v >= 1e4) return `${fmtMoney(v)}/t`
  return `${new Intl.NumberFormat(locale.value, {
    style: 'currency', currency: 'EUR', maximumFractionDigits: 0,
  }).format(v)}/t`
}
function unitValue(row) {
  return row.quantity_kg ? row.value_eur / tonnes(row.quantity_kg) : null
}
function change(row) {
  if (!row.prev_value_eur) return null
  return (row.value_eur - row.prev_value_eur) / row.prev_value_eur
}
function fmtChange(c) {
  if (c == null) return '—'
  const pct = new Intl.NumberFormat(locale.value, {
    style: 'percent', maximumFractionDigits: Math.abs(c) < 0.1 ? 1 : 0, signDisplay: 'exceptZero',
  })
  return pct.format(c)
}

const totalChange = computed(() => (table.value ? change(table.value.total) : null))
const partial = computed(() => table.value && table.value.months < 12)

function yearLabel(y) {
  return y.months < 12 ? t('country.year_partial', { year: y.year, months: y.months }) : String(y.year)
}

const chartSeries = computed(() => {
  const pick = {
    value: (p) => p.value_eur,
    volume: (p) => tonnes(p.quantity_kg),
    price: (p) => (p.quantity_kg ? p.value_eur / tonnes(p.quantity_kg) : null),
  }[metric.value]
  const points = atGranularity(series.value, granularity.value)
    .map((p) => ({ x: p.period, y: pick(p) })).filter((p) => p.y != null)
  return points.length ? [{ name: t(`country.metric_${metric.value}`), points }] : []
})
const chartFormat = computed(() => ({
  value: (v) => fmtMoney(v),
  volume: (v) => fmtTonnes(v * 1000),
  price: (v) => fmtPerTonne(v),
}[metric.value]))

// Sourced events of the country and, when the chart is filtered to one,
// the partner's: conflicts, territorial changes and sanctions.
const NONE = { events: [], sources: {} }
const own = ref(NONE)
const partnerOwn = ref(NONE)
const eventsOf = (code) => getCountryEvents(code).catch(() => NONE)
watch(() => props.country.code, async (code) => {
  own.value = NONE
  own.value = await eventsOf(code)
}, { immediate: true })
watch(partner, async (code) => {
  partnerOwn.value = NONE
  if (code) partnerOwn.value = await eventsOf(code)
}, { immediate: true })
const markedEvents = computed(() => [...own.value.events,
  ...(partner.value ? partnerOwn.value.events : [])].filter((e) => e.prominent))
const eventSources = computed(() => ({ ...own.value.sources,
  ...(partner.value ? partnerOwn.value.sources : {}) }))

// The newest month, which Eurostat publishes before every member state has
// reported in full (per year: the year in progress), and the sourced events.
const events = computed(() => {
  const periods = new Set(atGranularity(series.value, granularity.value).map((p) => p.period))
  const groups = [{ name: countryName(props.country.code, props.country.iso2, props.country.label, locale.value),
                    events: own.value.events }]
  if (partner.value) groups.push({ name: partnerName(partner.value), events: partnerOwn.value.events })
  return [
    ...timelineMarks(props.country.latest_period, granularity.value, t).filter((e) => periods.has(e.x)),
    ...eventMarks(groups, granularity.value, t, periods),
  ]
})
const latestLabel = computed(() => monthLabel(props.country.latest_period, locale.value))

const flowTitle = computed(() => t(mirror.value
  ? `country.mirror_${props.flow}s` : `country.${props.flow}s`))
// The chart's title as a downloaded figure: whose trade, which flow, at
// which step, and the product and partner it is narrowed to.
const chartTitle = computed(() => [
  countryName(props.country.code, props.country.iso2, props.country.label, locale.value),
  `${flowTitle.value} · ${t(granularity.value === 'year' ? 'country.per_year' : 'country.per_month')}`,
  product.value && productName(product.value),
  partner.value && partnerName(partner.value),
].filter(Boolean).join(' — '))
const counterpartLabel = computed(() => t(mirror.value ? 'country.member_state' : 'country.partner'))
</script>

<template>
  <section class="ct" :data-testid="`country-${flow}s`">
    <p v-if="mirror" class="ct-note" data-testid="country-mirror-note">
      {{ $t(`country.mirror_note_${flow}`, { country: countryName(country.code, country.iso2, country.label, locale) }) }}
    </p>

    <div class="ct-controls">
      <label>
        <span>{{ $t('country.year') }}</span>
        <select :value="year" data-testid="trade-year" @change="select({ year: $event.target.value })">
          <option v-for="y in years" :key="y.year" :value="y.year">{{ yearLabel(y) }}</option>
        </select>
      </label>
      <label>
        <span>{{ $t('country.commodity') }}</span>
        <select
:value="chapter || ''" data-testid="trade-chapter"
                @change="select({ product: $event.target.value || null })">
          <option value="">{{ $t('country.all_commodities') }}</option>
          <option v-for="c in chapters" :key="c.code" :value="c.code">{{ c.code }} · {{ c.label || c.code }}</option>
        </select>
      </label>
      <label v-if="chapter">
        <span>{{ $t('country.heading') }}</span>
        <select
:value="product && product.length === 4 ? product : ''" data-testid="trade-heading"
                @change="select({ product: $event.target.value || chapter })">
          <option value="">{{ $t('country.whole_chapter') }}</option>
          <option v-for="h in headings" :key="h.code" :value="h.code">{{ h.code }} · {{ h.label || h.code }}</option>
        </select>
      </label>
      <label>
        <span>{{ counterpartLabel }}</span>
        <select
:value="partner || ''" data-testid="trade-partner"
                @change="select({ partner: $event.target.value || null })">
          <option value="">{{ $t('country.all_partners') }}</option>
          <option v-for="p in partners" :key="p.code" :value="p.code">{{ countryName(p.code, p.iso2, p.label, locale) }}</option>
        </select>
      </label>
    </div>

    <div v-if="product || partner" class="ct-chips" data-testid="trade-filters">
      <button v-if="product" type="button" class="ct-chip" @click="select({ product: null })">
        {{ productName(product) }} ✕
      </button>
      <button v-if="partner" type="button" class="ct-chip" @click="select({ partner: null })">
        {{ flagOf(partners.find((p) => p.code === partner)?.iso2) }} {{ partnerName(partner) }} ✕
      </button>
    </div>

    <div class="ct-chart-head">
      <h2>{{ flowTitle }} · {{ $t(granularity === 'year' ? 'country.per_year' : 'country.per_month') }}</h2>
      <div class="ct-chart-controls">
        <GranularityToggle
          :value="granularity"
          @change="(g) => router.replace({ query: granularityQuery(route.query, g) })"
        />
        <fieldset class="ct-seg">
          <legend class="sr-only">{{ $t('country.metric') }}</legend>
          <button
            v-for="m in ['value', 'volume', 'price']"
            :key="m"
            type="button"
            :class="{ on: metric === m }"
            :aria-pressed="metric === m"
            :data-testid="`trade-metric-${m}`"
            @click="select({ metric: m === 'value' ? null : m })"
          >
            {{ $t(`country.metric_${m}`) }}
          </button>
        </fieldset>
      </div>
    </div>
    <ShareableChart v-if="chartSeries.length" :name="chartTitle">
      <MultiLineChart
        :series="chartSeries"
        :events="events"
        :format-value="chartFormat"
        :y-label="$t(`country.metric_${metric}`)"
        data-testid="trade-chart"
      />
    </ShareableChart>
    <p v-if="latestLabel" class="ct-fine" data-testid="trade-provisional">
      {{ $t('country.provisional_note', { period: latestLabel }) }}
    </p>
    <CountryEvents :events="markedEvents" :sources="eventSources" :listed="false" />
    <p v-if="metric === 'price'" class="ct-fine">{{ $t('country.price_note') }}</p>

    <div class="ct-table-head">
      <fieldset class="ct-seg">
        <legend class="sr-only">{{ $t('country.group_by') }}</legend>
        <button
          v-for="g in ['partner', 'chapter', 'product']"
          :key="g"
          type="button"
          :class="{ on: by === g }"
          :aria-pressed="by === g"
          :data-testid="`trade-by-${g}`"
          @click="select({ by: g })"
        >
          {{ g === 'partner' ? counterpartLabel : $t(`country.by_${g}`) }}
        </button>
      </fieldset>
      <p v-if="table" class="ct-total" data-testid="trade-total">
        <strong>{{ fmtMoney(table.total.value_eur) }}</strong>
        <span v-if="partial"> · {{ $t('country.months_so_far', { months: table.months }) }}</span>
        <span v-if="totalChange != null" :class="totalChange >= 0 ? 'up' : 'down'">
          · {{ fmtChange(totalChange) }} {{ $t('country.vs_prior') }}
        </span>
      </p>
    </div>

    <p v-if="state === 'loading'" class="ct-msg">{{ $t('app.loading') }}</p>
    <p v-else-if="state === 'error'" class="ct-msg ct-err">{{ $t('country.load_error') }}</p>
    <p v-else-if="state === 'empty'" class="ct-msg" data-testid="trade-empty">{{ $t('country.no_trade') }}</p>
    <div v-else class="ct-scroll">
      <table class="ct-table" data-testid="trade-table">
        <thead>
          <tr>
            <th>{{ by === 'partner' ? counterpartLabel : $t(`country.by_${by}`) }}</th>
            <th class="num">{{ $t('country.value') }}</th>
            <th class="num">{{ $t('country.change') }}</th>
            <th class="num">{{ $t('country.volume') }}</th>
            <th class="num">{{ $t('country.unit_value') }}</th>
            <th>{{ $t('country.months') }}</th>
          </tr>
        </thead>
        <tbody>
          <tr
v-for="row in table.rows" :key="row.code" class="ct-row" :data-testid="`trade-row-${row.code}`"
              tabindex="0" @click="drill(row)" @keydown.enter="drill(row)">
            <td class="ct-name">
              <span v-if="isPartnerRow" class="ct-flag">{{ flagOf(row.iso2) }}</span>
              <span v-else class="ct-code">{{ row.code }}</span>
              <span class="ct-label" :title="rowName(row)">{{ rowName(row) }}</span>
              <router-link
v-if="isPartnerRow && row.code.length === 3" :to="`/country/${row.code}`"
                           class="ct-go" :title="$t('country.open_country')" @click.stop>↗</router-link>
              <span class="ct-bar" :style="{ width: `${Math.max(row.share * 100, 0.5)}%` }" />
            </td>
            <td class="num">{{ fmtMoney(row.value_eur) }}</td>
            <td class="num" :class="change(row) == null ? '' : change(row) >= 0 ? 'up' : 'down'">
              {{ fmtChange(change(row)) }}
            </td>
            <td class="num">{{ fmtTonnes(row.quantity_kg) }}</td>
            <td class="num">{{ fmtPerTonne(unitValue(row)) }}</td>
            <td><Sparkline :values="row.monthly_value_eur" :label="rowName(row)" /></td>
          </tr>
        </tbody>
      </table>
      <p v-if="table.row_count > table.rows.length" class="ct-fine">
        {{ $t('country.showing', { shown: table.rows.length, total: table.row_count }) }}
      </p>
    </div>
    <p class="ct-fine">{{ $t('country.confidential_note') }}</p>
  </section>
</template>

<style scoped>
.ct { display: flex; flex-direction: column; gap: 0.9rem; }
.ct-note { margin: 0; padding: 0.6rem 0.8rem; border-left: 3px solid var(--accent);
  background: var(--surface-2, rgba(127, 127, 127, 0.08)); font-size: 0.9rem; }
.ct-controls { display: flex; flex-wrap: wrap; gap: 0.75rem; }
.ct-controls label { display: flex; flex-direction: column; gap: 0.2rem; font-size: 0.75rem; color: var(--muted); }
.ct-controls select { min-width: 9rem; max-width: 22rem; font-size: 0.9rem; padding: 0.3rem; color: var(--ink); }
.ct-chips { display: flex; gap: 0.4rem; flex-wrap: wrap; }
.ct-chip { border: 1px solid var(--border, rgba(127, 127, 127, 0.3)); border-radius: var(--radius-sm);
  background: none; padding: 0.15rem 0.6rem; font: inherit; font-size: 0.85rem; cursor: pointer; color: var(--ink); }
.ct-chart-head, .ct-table-head { display: flex; justify-content: space-between; align-items: center; gap: 1rem; flex-wrap: wrap; }
.ct-chart-head h2 { font-size: 1rem; margin: 0; }
.ct-chart-controls { display: flex; gap: 0.5rem; flex-wrap: wrap; }
.ct-seg { display: inline-flex; border: 1px solid var(--border, rgba(127, 127, 127, 0.3)); border-radius: var(--radius);
  overflow: hidden; margin: 0; padding: 0; min-width: 0; }
.ct-seg button { border: 0; background: none; padding: 0.25rem 0.7rem; font: inherit; font-size: 0.85rem; cursor: pointer; color: var(--ink); }
.ct-seg button.on { background: var(--accent); color: var(--on-accent); }
.ct-total { margin: 0; font-size: 0.9rem; }
.ct-msg { color: var(--muted); }
.ct-err { color: #dc2626; }
.ct-scroll { overflow-x: auto; }
.ct-table { width: 100%; border-collapse: collapse; font-size: 0.88rem; }
.ct-table th { text-align: left; font-weight: 600; color: var(--muted); font-size: 0.75rem;
  padding: 0.35rem 0.5rem; border-bottom: 1px solid var(--border, rgba(127, 127, 127, 0.3)); }
.ct-table td { padding: 0.35rem 0.5rem; border-bottom: 1px solid var(--border, rgba(127, 127, 127, 0.12)); }
.ct-row { cursor: pointer; }
.ct-row:hover, .ct-row:focus { background: var(--surface-2, rgba(127, 127, 127, 0.08)); outline: none; }
.ct-name { position: relative; min-width: 14rem; max-width: 32rem; }
.ct-label { display: inline-block; max-width: 26rem; overflow: hidden; text-overflow: ellipsis;
  white-space: nowrap; vertical-align: bottom; }
.ct-bar { position: absolute; left: 0; bottom: 0; height: 2px; background: var(--accent); opacity: 0.6; }
.ct-flag { margin-right: 0.35rem; }
.ct-code { font-variant-numeric: tabular-nums; color: var(--muted); margin-right: 0.4rem; }
.ct-go { margin-left: 0.35rem; text-decoration: none; color: var(--muted); }
.num { text-align: right; font-variant-numeric: tabular-nums; white-space: nowrap; }
.up { color: #15803d; }
.down { color: #b91c1c; }
.ct-fine { margin: 0; font-size: 0.78rem; color: var(--muted); }
</style>
