<script setup>
/**
 * Who owns a country's companies, as far as the graph knows, from
 * fontem-api /countries/:code/ownership:
 *
 * - shareholders a national business register names (FollowTheMoney
 *   exports, via OpenSanctions), a stake of any size;
 * - holders declared to a market authority (France's AMF);
 * - the direct or ultimate accounting parent a company reported to GLEIF;
 * - people the registers name as shareholders or board members (shown since
 *   the owner's decision of 2026-12-10), counted apart from the corporate
 *   groups.
 *
 * Every figure is a lower bound; the copy says so. An owner the graph holds as two records is one group,
 * and a company held as two records counts once (the API merges them).
 * Owners abroad that a register export gives no country for are counted
 * apart rather than as domestic.
 */
import { computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { getCountryOwnership } from '../../api/countries.js'
import { countryName, flagOf } from './countryNames.js'

const props = defineProps({
  country: { type: Object, required: true },
  name: { type: String, required: true },
})

const { t, locale } = useI18n()

const data = ref(null)
const state = ref('loading')

async function load() {
  state.value = 'loading'
  data.value = null
  try {
    data.value = await getCountryOwnership(props.country.code)
    const known = Boolean(data.value?.owned?.owned || data.value?.people?.companies_owned)
    state.value = known ? 'ready' : 'empty'
  } catch {
    state.value = 'error'
  }
}
watch(() => props.country.code, load, { immediate: true })

const num = (n) => (n == null ? '—' : new Intl.NumberFormat(locale.value).format(n))
/** A share; under 10% it keeps a decimal, so 0.4% does not read as 0%. */
function pct(x) {
  if (x == null) return '—'
  const digits = x < 0.1 ? 1 : 0
  return new Intl.NumberFormat(locale.value, { style: 'percent', maximumFractionDigits: digits }).format(x)
}
const ratio = (a, b) => (b ? a / b : null)
const place = (code, iso2) => countryName(code, iso2, code, locale.value)

const owned = computed(() => data.value?.owned || {})
const kpis = computed(() => {
  const d = data.value
  if (!d) return []
  const o = owned.value
  const out = [
    { key: 'companies', label: t('ownership.kpi_companies'), value: num(d.companies) },
    { key: 'owned', label: t('ownership.kpi_owned'), value: num(o.owned),
      sub: t('ownership.of_companies', { share: pct(ratio(o.owned, d.companies)) }) },
  ]
  if (o.register) {
    out.push({ key: 'register', label: t('ownership.kpi_register'), value: num(o.register) })
  }
  if (o.gleif) out.push({ key: 'gleif', label: t('ownership.kpi_gleif'), value: num(o.gleif) })
  out.push({ key: 'foreign', label: t('ownership.kpi_foreign'), value: num(o.foreign),
    sub: t('ownership.of_owned', { share: pct(ratio(o.foreign, o.owned)) }) })
  if (d.directed?.companies) {
    out.push({ key: 'directors', label: t('ownership.kpi_directors'), value: num(d.directed.companies) })
  }
  // People the registers name: companies with a person among the
  // shareholders or on the board, and how many such people.
  const people = d.people || {}
  if (people.companies_owned) {
    out.push({ key: 'people_owned', label: t('ownership.kpi_people_owned'),
      value: num(people.companies_owned), sub: t('ownership.people_n', { n: num(people.shareholders) }) })
  }
  if (people.companies_directed) {
    out.push({ key: 'people_directed', label: t('ownership.kpi_people_directed'),
      value: num(people.companies_directed), sub: t('ownership.people_n', { n: num(people.board_members) }) })
  }
  return out
})

/** Rows for a bar list: width relative to the largest row. */
function bars(items, valueOf) {
  const max = Math.max(0, ...items.map(valueOf))
  return items.map((item) => ({ ...item, width: max > 0 ? valueOf(item) / max : 0 }))
}
const linkOf = (g) => (g.authority_id ? `/authority/${g.authority_id}` : `/company/${g.gmr_id}`)
const groups = computed(() => bars((data.value?.groups || []).map((g) => ({
  ...g,
  to: linkOf(g),
  flag: flagOf(g.iso2),
  where: g.country ? place(g.country, g.iso2) : t('ownership.country_unknown'),
  value: num(g.owned),
  vias: [
    ...(g.register ? [t('ownership.via_register', { n: num(g.register) })] : []),
    ...(g.gleif ? [t('ownership.via_gleif', { n: num(g.gleif) })] : []),
  ],
})), (g) => g.owned))
const foreign = computed(() => bars((data.value?.foreign_parents || []).map((f) => ({
  ...f,
  to: `/country/${f.country}/ownership`,
  flag: flagOf(f.iso2),
  label: place(f.country, f.iso2),
  value: num(f.companies),
  owners: t('ownership.owners_n', { n: num(f.owners) }),
})), (f) => f.companies))
const sources = computed(() => data.value?.sources || [])
</script>

<template>
  <section class="co" data-testid="country-ownership">
    <p v-if="state === 'loading'" class="co-msg">{{ $t('app.loading') }}</p>
    <p v-else-if="state === 'error'" class="co-msg co-err">{{ $t('ownership.load_error') }}</p>
    <p v-else-if="state === 'empty'" class="co-msg" data-testid="country-ownership-empty">
      {{ $t('ownership.empty', { country: name }) }}
    </p>

    <template v-else>
      <h2>{{ $t('ownership.heading', { country: name }) }}</h2>
      <p class="co-lead">{{ $t('ownership.lead') }}</p>
      <div class="co-kpis">
        <div v-for="k in kpis" :key="k.key" class="co-kpi" :data-testid="`ownership-kpi-${k.key}`">
          <span class="co-kpi-label">{{ k.label }}</span>
          <strong>{{ k.value }}</strong>
          <span v-if="k.sub" class="co-kpi-sub">{{ k.sub }}</span>
        </div>
      </div>

      <template v-if="groups.length">
        <h3>{{ $t('ownership.groups_heading') }}</h3>
        <p class="co-fine">{{ $t('ownership.groups_lead', { country: name }) }}</p>
        <ol class="co-bars" data-testid="ownership-groups">
          <li
v-for="g in groups" :key="g.gmr_id" class="co-bar"
              :title="`${g.name}: ${g.value}`">
            <span class="co-bar-label">
              <router-link :to="g.to" class="co-name" translate="no">{{ g.name }}</router-link>
              <span class="co-where">{{ g.flag }} {{ g.where }}</span>
              <span v-for="v in g.vias" :key="v" class="co-chip">{{ v }}</span>
            </span>
            <span class="co-bar-track"><span class="co-bar-fill" :style="{ width: `${g.width * 100}%` }" /></span>
            <span class="co-bar-value">{{ g.value }}</span>
          </li>
        </ol>
      </template>

      <template v-if="foreign.length">
        <h3>{{ $t('ownership.foreign_heading') }}</h3>
        <p class="co-fine">{{ $t('ownership.foreign_lead', { country: name }) }}</p>
        <ol class="co-bars" data-testid="ownership-foreign">
          <li
v-for="f in foreign" :key="f.country" class="co-bar co-bar-foreign"
              :title="`${f.label}: ${f.value}`">
            <span class="co-bar-label">
              <router-link :to="f.to" class="co-name">{{ f.flag }} {{ f.label }}</router-link>
              <span class="co-where">{{ f.owners }}</span>
            </span>
            <span class="co-bar-track"><span class="co-bar-fill" :style="{ width: `${f.width * 100}%` }" /></span>
            <span class="co-bar-value">{{ f.value }}</span>
          </li>
        </ol>
      </template>
      <p v-if="owned.unknown" class="co-fine" data-testid="ownership-unknown">
        {{ $t('ownership.unknown_note', { n: num(owned.unknown) }) }}
      </p>

      <p class="co-fine">{{ $t('ownership.lower_bound') }}</p>
      <p class="co-source">
        {{ $t('ownership.sources') }}
        <template v-for="(s, i) in sources" :key="s.url">
          <a :href="s.url" target="_blank" rel="noopener" translate="no">{{ s.name }}</a><template v-if="i < sources.length - 1">; </template>
        </template>
      </p>
    </template>
  </section>
</template>

<style scoped>
.co { display: flex; flex-direction: column; gap: 0.9rem; }
.co h2 { font-size: 1.1rem; margin: 0; }
.co h3 { font-size: 0.95rem; margin: 0.6rem 0 0; }
.co-lead { margin: 0; color: var(--muted); font-size: 0.9rem; max-width: 46rem; }
.co-fine { margin: 0; color: var(--muted); font-size: 0.8rem; max-width: 46rem; }
.co-msg { color: var(--muted); padding: 1rem 0; }
.co-err { color: #dc2626; }
.co-kpis { display: grid; grid-template-columns: repeat(auto-fit, minmax(11rem, 1fr)); gap: 0.75rem; }
.co-kpi { display: flex; flex-direction: column; gap: 0.2rem; padding: 0.75rem 0.9rem;
  border: 1px solid var(--border, rgba(127, 127, 127, 0.25)); border-radius: var(--radius); }
.co-kpi strong { font-size: 1.35rem; font-variant-numeric: tabular-nums; }
.co-kpi-label, .co-kpi-sub { font-size: 0.78rem; color: var(--muted); }
.co-bars { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: 0.45rem; }
.co-bar { display: grid; grid-template-columns: minmax(10rem, 24rem) 1fr auto; gap: 0.6rem;
  align-items: center; font-size: 0.86rem; }
.co-bar-foreign { grid-template-columns: minmax(8rem, 15rem) 1fr auto; }
.co-bar-label { display: flex; flex-wrap: wrap; align-items: baseline; gap: 0.3rem; overflow-wrap: anywhere; }
.co-name { color: inherit; }
.co-where { color: var(--muted); font-size: 0.78rem; }
.co-chip { font-size: 0.7rem; color: var(--muted); padding: 0 0.35rem;
  border: 1px solid var(--border, rgba(127, 127, 127, 0.25)); border-radius: var(--radius-sm); white-space: nowrap; }
.co-bar-track { height: 0.7rem; background: var(--surface-2, rgba(127, 127, 127, 0.1)); border-radius: 4px; }
.co-bar-fill { display: block; height: 100%; background: var(--accent); border-radius: 4px; min-width: 2px; }
.co-bar-value { font-variant-numeric: tabular-nums; text-align: right; white-space: nowrap; }
.co-source { margin: 0; font-size: 0.78rem; color: var(--muted); }
@media (max-width: 640px) {
  .co-bar, .co-bar-foreign { grid-template-columns: 1fr auto; }
  .co-bar-track { grid-column: 1 / -1; grid-row: 2; }
}
</style>
