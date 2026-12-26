<script setup>
/**
 * What a country's public buyers award, from fontem-api
 * /countries/:code/contracts (computed nightly):
 *
 * - per year, the contracts TED publishes and the ones only the national
 *   register has (Portugal's BASE, France's DECP); one in both counts once;
 * - how many were awarded without a call for tenders;
 * - the largest buyers, and the largest suppliers to them.
 *
 * Without a register the figures are TED's, which has only contracts above
 * the EU's thresholds, and the lead says so. A framework agreement's amount
 * is a ceiling: the value of the year says how much of it that is.
 */
import { computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { getCountryContracts } from '../../api/countries.js'
import { fmtMoney } from '../../utils/format.js'
import { registerOf } from '../../utils/contractRegister.js'
import MultiLineChart from '../charts/MultiLineChart.vue'
import ShareableChart from '../charts/ShareableChart.vue'

const props = defineProps({
  country: { type: Object, required: true },
  name: { type: String, required: true },
})

const { t, locale } = useI18n()

const data = ref(null)
const state = ref('loading')
const measure = ref('contracts')

async function load() {
  state.value = 'loading'
  data.value = null
  try {
    data.value = await getCountryContracts(props.country.code)
    state.value = data.value?.years?.length ? 'ready' : 'empty'
  } catch (err) {
    state.value = err?.status === 404 ? 'empty' : 'error'
  }
}
watch(() => props.country.code, load, { immediate: true })

const num = (n) => new Intl.NumberFormat(locale.value).format(n)
const pct = (x) => new Intl.NumberFormat(locale.value, {
  style: 'percent', maximumFractionDigits: x > 0 && x < 0.1 ? 1 : 0,
}).format(x)

/** The national register's short name, as it is in every language; null
 *  where the figures are TED's alone. */
const register = computed(() => registerOf(data.value?.registers?.[0])?.tag || null)

const PUBLISHED = ['ted', 'both', 'register']
const total = (year, key) => PUBLISHED.reduce((s, p) => s + year[p][key], 0)

// The year the profile was computed in is not over: charts stop before it.
const years = computed(() => {
  const current = Number(String(data.value?.computed_at || '').slice(0, 4)) || Infinity
  return (data.value?.years || []).filter((y) => y.year < current)
})
const last = computed(() => years.value[years.value.length - 1] || null)

const kpis = computed(() => {
  const y = last.value
  if (!y) return []
  const contracts = total(y, 'contracts')
  const out = [
    { key: 'contracts', label: t('publicContracts.kpi_contracts', { year: y.year }), value: num(contracts) },
    { key: 'value', label: t('publicContracts.kpi_value', { year: y.year }),
      value: fmtMoney(total(y, 'value_eur')),
      sub: y.framework.value_eur
        ? t('publicContracts.kpi_framework', { value: fmtMoney(y.framework.value_eur) }) : null },
  ]
  if (y.call_known.contracts) {
    out.push({ key: 'no_call', label: t('publicContracts.kpi_no_call'),
      value: pct(y.no_call.contracts / y.call_known.contracts),
      sub: t('publicContracts.kpi_no_call_of', { n: num(y.call_known.contracts), year: y.year }) })
  }
  if (register.value && contracts) {
    out.push({ key: 'register', label: t('publicContracts.only_in', { register: register.value }),
      value: pct(y.register.contracts / contracts),
      sub: t('publicContracts.kpi_register_of', { year: y.year }) })
  }
  return out
})

const perYear = computed(() => {
  const key = measure.value === 'value' ? 'value_eur' : 'contracts'
  const line = (name, pick) => ({ name, points: years.value.map((y) => ({ x: y.year, y: pick(y) })) })
  const inTed = line(t('publicContracts.in_ted'), (y) => y.ted[key] + y.both[key])
  if (!register.value) return [inTed]
  return [inTed, line(t('publicContracts.only_in', { register: register.value }), (y) => y.register[key])]
})
const measureLabel = computed(() => t(`publicContracts.measure_${measure.value}`))
const fmtMeasure = (v) => (measure.value === 'value' ? fmtMoney(v) : num(v))

// A handful of contracts makes any share: a year counts from a hundred.
const noCall = computed(() => {
  const points = years.value.filter((y) => y.call_known.contracts >= 100)
    .map((y) => ({ x: y.year, y: y.no_call.contracts / y.call_known.contracts }))
  return points.length > 1 ? [{ name: t('publicContracts.kpi_no_call'), points }] : []
})

/** Rows of a bar list: width relative to the largest. */
function bars(items, linkTo) {
  const max = Math.max(0, ...items.map((i) => i.value_eur))
  return items.map((i) => ({
    ...i, to: linkTo(i), width: max > 0 ? i.value_eur / max : 0,
    value: fmtMoney(i.value_eur), count: t('publicContracts.contracts_n', { n: num(i.contracts) }),
  }))
}
const lists = computed(() => [
  { key: 'buyers', heading: t('publicContracts.buyers_heading'), lead: t('publicContracts.buyers_lead'),
    rows: bars(data.value?.top_buyers || [], (b) => `/authority/${b.id}`) },
  { key: 'suppliers', heading: t('publicContracts.suppliers_heading'),
    lead: t('publicContracts.suppliers_lead', { country: props.name }),
    rows: bars(data.value?.top_suppliers || [], (s) => `/company/${s.id}`) },
].filter((l) => l.rows.length))
const sources = computed(() => data.value?.sources || [])
</script>

<template>
  <section class="cc" data-testid="country-contracts">
    <p v-if="state === 'loading'" class="cc-msg">{{ $t('app.loading') }}</p>
    <p v-else-if="state === 'error'" class="cc-msg cc-err">{{ $t('publicContracts.load_error') }}</p>
    <p v-else-if="state === 'empty'" class="cc-msg" data-testid="country-contracts-empty">
      {{ $t('publicContracts.empty', { country: name }) }}
    </p>

    <template v-else>
      <h2>{{ $t('publicContracts.heading', { country: name }) }}</h2>
      <p class="cc-lead" data-testid="contracts-lead">
        {{ register ? $t('publicContracts.lead_register', { country: name, register }) : $t('publicContracts.lead_ted', { country: name }) }}
      </p>
      <div class="cc-kpis">
        <div v-for="k in kpis" :key="k.key" class="cc-kpi" :data-testid="`contracts-kpi-${k.key}`">
          <span class="cc-kpi-label">{{ k.label }}</span>
          <strong>{{ k.value }}</strong>
          <span v-if="k.sub" class="cc-kpi-label">{{ k.sub }}</span>
        </div>
      </div>

      <template v-if="years.length > 1">
        <div class="cc-row">
          <h3>{{ $t('publicContracts.by_year') }}</h3>
          <fieldset class="cc-toggle">
            <legend class="sr-only">{{ $t('publicContracts.by_year') }}</legend>
            <button
v-for="m in ['contracts', 'value']" :key="m" type="button" :class="{ on: measure === m }"
                    :aria-pressed="measure === m" :data-testid="`contracts-measure-${m}`" @click="measure = m">
              {{ $t(`publicContracts.measure_${m}`) }}
            </button>
          </fieldset>
        </div>
        <ShareableChart :name="`${name} — ${$t('publicContracts.by_year')}`">
          <MultiLineChart
            :series="perYear" x-is-numeric :format-value="fmtMeasure" :format-x="String"
            :x-label="$t('country.year')" :y-label="measureLabel"
          />
        </ShareableChart>
        <p class="cc-fine">{{ $t('publicContracts.value_note') }}</p>
        <p v-if="register" class="cc-fine">{{ $t('publicContracts.growth_note', { register }) }}</p>
      </template>

      <template v-if="noCall.length">
        <h3>{{ $t('publicContracts.no_call_heading') }}</h3>
        <p class="cc-fine">{{ $t('publicContracts.no_call_lead') }}</p>
        <ShareableChart :name="`${name} — ${$t('publicContracts.no_call_heading')}`">
          <MultiLineChart
            :series="noCall" x-is-numeric :format-value="pct" :format-x="String" :format-y="pct"
            :x-label="$t('country.year')" :y-label="$t('publicContracts.measure_contracts')"
          />
        </ShareableChart>
      </template>

      <template v-for="l in lists" :key="l.key">
        <h3>{{ l.heading }}</h3>
        <p class="cc-fine">{{ l.lead }}</p>
        <ol class="cc-bars" :data-testid="`contracts-${l.key}`">
          <li v-for="r in l.rows" :key="r.id" class="cc-bar" :title="`${r.name}: ${r.value}`">
            <span class="cc-bar-label">
              <router-link :to="r.to" class="cc-name" translate="no">{{ r.name }}</router-link>
              <span class="cc-count">{{ r.count }}</span>
            </span>
            <span class="cc-bar-track"><span class="cc-bar-fill" :style="{ width: `${r.width * 100}%` }" /></span>
            <span class="cc-bar-value">{{ r.value }}</span>
          </li>
        </ol>
      </template>

      <p class="cc-fine">
        {{ $t('ownership.sources') }}
        <template v-for="(s, i) in sources" :key="s.url">
          <a :href="s.url" target="_blank" rel="noopener" translate="no">{{ s.name }}</a><template v-if="i < sources.length - 1">; </template>
        </template>
      </p>
    </template>
  </section>
</template>

<style scoped>
.cc { display: flex; flex-direction: column; gap: 0.9rem; }
.cc h2 { font-size: 1.1rem; margin: 0; }
.cc h3 { font-size: 0.95rem; margin: 0.6rem 0 0; }
.cc-lead { margin: 0; color: var(--muted); font-size: 0.9rem; max-width: 46rem; }
.cc-fine { margin: 0; color: var(--muted); font-size: 0.8rem; max-width: 46rem; }
.cc-msg { color: var(--muted); padding: 1rem 0; }
.cc-err { color: #dc2626; }
.cc-kpis { display: grid; grid-template-columns: repeat(auto-fit, minmax(11rem, 1fr)); gap: 0.75rem; }
.cc-kpi { display: flex; flex-direction: column; gap: 0.2rem; padding: 0.75rem 0.9rem;
  border: 1px solid var(--border, rgba(127, 127, 127, 0.25)); border-radius: var(--radius); }
.cc-kpi strong { font-size: 1.35rem; font-variant-numeric: tabular-nums; }
.cc-kpi-label { font-size: 0.78rem; color: var(--muted); }
.cc-row { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 0.5rem; }
.cc-toggle { display: inline-flex; border: 1px solid var(--border, rgba(127, 127, 127, 0.3)); border-radius: var(--radius);
  overflow: hidden; margin: 0; padding: 0; min-width: 0; }
.cc-toggle button { border: 0; background: none; padding: 0.25rem 0.7rem; font: inherit; font-size: 0.85rem; cursor: pointer; color: var(--ink); }
.cc-toggle button.on { background: var(--accent); color: var(--on-accent); }
.cc-bars { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: 0.45rem; }
.cc-bar { display: grid; grid-template-columns: minmax(10rem, 24rem) 1fr auto; gap: 0.6rem; align-items: center; font-size: 0.86rem; }
.cc-bar-label { display: flex; flex-wrap: wrap; align-items: baseline; gap: 0.3rem; overflow-wrap: anywhere; }
.cc-name { color: inherit; }
.cc-count { color: var(--muted); font-size: 0.78rem; }
.cc-bar-track { height: 0.7rem; background: var(--surface-2, rgba(127, 127, 127, 0.1)); border-radius: 4px; }
.cc-bar-fill { display: block; height: 100%; background: var(--accent); border-radius: 4px; min-width: 2px; }
.cc-bar-value { font-variant-numeric: tabular-nums; text-align: right; white-space: nowrap; }
@media (max-width: 640px) {
  .cc-bar { grid-template-columns: 1fr auto; }
  .cc-bar-track { grid-column: 1 / -1; grid-row: 2; }
}
</style>
