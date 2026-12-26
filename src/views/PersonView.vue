<script setup>
/**
 * A person a national company register names (Zucman Z2, the owner's
 * decision of 2026-11-25): the companies they sit on the board of and the
 * companies they own shares in, as the register states them.
 *
 * The API never sends what a register publishes to identify a person (a
 * masked personal code, a birth date); this page would not show it if it did.
 */
import { ref, computed, onMounted, watch } from 'vue'
import { useRoute } from 'vue-router'
import { useI18n } from 'vue-i18n'
import { getPerson } from '../api/persons.js'

const route = useRoute()
const { t, locale } = useI18n()
const gmrId = computed(() => route.params.gmrId)

/** The sources people come from, by their dataset name. */
const SOURCE_LABELS = {
  'amf-bdif': 'company_ownership.source_amf',
  lv_business_register: 'company_ownership.source_lv',
  'inpi-rne': 'company_ownership.source_inpi',
}
const sourceLabel = (ds) => (SOURCE_LABELS[ds] ? t(SOURCE_LABELS[ds]) : ds)
const state = ref('loading')
const person = ref(null)
const roles = ref([])

async function load() {
  state.value = 'loading'
  try {
    const body = await getPerson(gmrId.value)
    person.value = body.person
    roles.value = body.roles || []
    state.value = 'ready'
  } catch (err) {
    state.value = err?.status === 404 ? 'notfound' : 'error'
  }
}

onMounted(load)
watch(gmrId, load)

/** A country named in the reader's language by its alpha-3 code. */
function countryName(code) {
  if (!code) return null
  try {
    const alpha2 = code.length === 3 ? ALPHA3_TO_2[code] || null : code
    return alpha2 ? new Intl.DisplayNames([locale.value], { type: 'region' }).of(alpha2) : code
  } catch {
    return code
  }
}

// The registers Dargle loads people from, and the countries people from
// them most often live in or hold.
const ALPHA3_TO_2 = {
  LVA: 'LV', LTU: 'LT', EST: 'EE', POL: 'PL', CZE: 'CZ', SVK: 'SK', CYP: 'CY',
  DEU: 'DE', FIN: 'FI', SWE: 'SE', RUS: 'RU', UKR: 'UA', BLR: 'BY', GBR: 'GB',
  NLD: 'NL', DNK: 'DK', NOR: 'NO', FRA: 'FR', ITA: 'IT', ESP: 'ES', USA: 'US',
  AUT: 'AT', BEL: 'BE', IRL: 'IE', LUX: 'LU', CHE: 'CH', ISR: 'IL', KAZ: 'KZ',
}

const facts = computed(() => {
  const p = person.value
  if (!p) return []
  return [
    { key: 'nationality', label: 'person.nationality', value: countryName(p.nationality) },
    { key: 'country', label: 'data_quality.country', value: countryName(p.country) },
    { key: 'register', label: 'person.register', value: sourceLabel(p.source_dataset) },
  ].filter((f) => f.value)
})

const seats = computed(() => roles.value.filter((r) => r.kind === 'director'))
const stakes = computed(() => roles.value.filter((r) => r.kind === 'owner'))

function when(r) {
  if (r.as_of) return { key: 'company_ownership.as_of', args: { date: r.as_of } }
  if (r.start_date && r.end_date) return { key: 'person.from_to', args: { from: r.start_date, to: r.end_date } }
  if (r.start_date) return { key: 'person.since', args: { date: r.start_date } }
  return null
}

const fmtPct = (x) => new Intl.NumberFormat(locale.value, {
  style: 'percent', maximumFractionDigits: 2,
}).format(x / 100)

/** A stake as its source states it (docs/ownership-model.md in fontem-api):
 *  a declaration's percentages of capital and votes, else a register's
 *  share count, else the nominal value of the holding. */
function stakeParts(r) {
  const pctCapital = r.pct_capital ?? r.percentage
  const parts = []
  if (pctCapital != null) parts.push({ key: 'company_ownership.pct_capital', args: { pct: fmtPct(pctCapital) } })
  if (r.pct_votes != null) parts.push({ key: 'company_ownership.pct_votes', args: { pct: fmtPct(r.pct_votes) } })
  const shares = r.shares ?? r.shares_count
  if (!parts.length && shares != null) parts.push({ key: 'person.shares', args: { count: shares.toLocaleString(locale.value) } })
  if (!parts.length && r.shares_value != null) {
    parts.push({ key: 'company_ownership.nominal', args: { value: r.shares_value, currency: r.shares_currency || '' } })
  }
  return parts
}
</script>

<template>
  <main class="person" data-testid="person-view">
    <p v-if="state === 'loading'" class="ps-msg">{{ $t('app.loading') }}</p>
    <p v-else-if="state === 'notfound' || state === 'error'" class="ps-msg" data-testid="person-not-found">
      {{ $t('person.not_found') }}
    </p>

    <template v-else>
      <p class="ps-eyebrow">{{ $t('person.person') }}</p>
      <h1 class="ps-name" translate="no" data-testid="person-name">{{ person.name }}</h1>
      <p class="ps-note">{{ $t('person.source_note') }}</p>

      <dl v-if="facts.length" class="ps-facts">
        <template v-for="f in facts" :key="f.key">
          <dt>{{ $t(f.label) }}</dt>
          <dd :data-testid="`person-fact-${f.key}`" translate="no">{{ f.value }}</dd>
        </template>
      </dl>

      <section class="ps-section">
        <h2>{{ $t('person.board_seats') }}</h2>
        <ul v-if="seats.length" class="ps-roles">
          <li v-for="r in seats" :key="`${r.gmr_id}-${r.role}-${r.start_date}`" data-testid="person-board-seat">
            <router-link :to="`/company/${encodeURIComponent(r.gmr_id)}`" translate="no">{{ r.company_name || r.gmr_id }}</router-link>
            <span v-if="r.role" class="ps-role" translate="no">{{ r.role }}</span>
            <span v-if="when(r)" class="ps-when">{{ $t(when(r).key, when(r).args) }}</span>
            <span v-if="r.current === false" class="ps-former" data-testid="person-former">{{ $t('profile_panel.former') }}</span>
          </li>
        </ul>
        <p v-else class="ps-empty">{{ $t('person.no_roles') }}</p>
      </section>

      <section class="ps-section">
        <h2>{{ $t('person.shareholdings') }}</h2>
        <ul v-if="stakes.length" class="ps-roles">
          <li v-for="r in stakes" :key="`${r.gmr_id}-${r.start_date}`" data-testid="person-shareholding">
            <router-link :to="`/company/${encodeURIComponent(r.gmr_id)}`" translate="no">{{ r.company_name || r.gmr_id }}</router-link>
            <span v-for="p in stakeParts(r)" :key="p.key" class="ps-role" data-testid="person-stake">{{ $t(p.key, p.args) }}</span>
            <span v-if="when(r)" class="ps-when">{{ $t(when(r).key, when(r).args) }}</span>
            <span v-if="r.source_dataset" class="ps-source" data-testid="person-stake-source">{{ sourceLabel(r.source_dataset) }}</span>
            <span v-if="r.current === false" class="ps-former" data-testid="person-former">{{ $t('profile_panel.former') }}</span>
          </li>
        </ul>
        <p v-else class="ps-empty">{{ $t('person.no_roles') }}</p>
      </section>
    </template>
  </main>
</template>

<style scoped>
.person { max-width: 860px; margin: 0 auto; padding: 24px 16px 48px; }
.ps-msg { color: var(--text-muted, #666); }
.ps-eyebrow { text-transform: uppercase; letter-spacing: .06em; font-size: .75rem; color: var(--text-muted, #666); margin: 0 0 4px; }
.ps-name { margin: 0 0 4px; font-size: 1.8rem; }
.ps-note { margin: 0 0 16px; font-size: .85rem; color: var(--text-muted, #666); }
.ps-facts { display: grid; grid-template-columns: max-content 1fr; gap: 4px 16px; margin: 0 0 24px; }
.ps-facts dt { color: var(--text-muted, #666); }
.ps-facts dd { margin: 0; }
.ps-section { margin: 0 0 24px; }
.ps-section h2 { font-size: 1.1rem; margin: 0 0 8px; }
.ps-roles { list-style: none; padding: 0; margin: 0; display: grid; gap: 6px; }
.ps-roles li { display: flex; flex-wrap: wrap; gap: 8px; align-items: baseline; }
.ps-role, .ps-when { font-size: .85rem; color: var(--text-muted, #666); }
.ps-former, .ps-source { font-size: .75rem; padding: 1px 6px; border-radius: var(--radius); background: color-mix(in srgb, var(--border) 60%, transparent); color: var(--text); }
.ps-empty { color: var(--text-muted, #666); font-size: .9rem; }
</style>
