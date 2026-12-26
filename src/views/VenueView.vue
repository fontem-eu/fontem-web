<script setup>
/**
 * A trading venue (ISO 10383): what kind of market it is, who operates it,
 * the market it is a segment of or its own segments, and the companies and
 * funds whose securities trade on it.
 */
import { computed, ref, watch } from 'vue'
import { useRoute } from 'vue-router'
import { useI18n } from 'vue-i18n'
import { getVenue, getVenueIssuers } from '../api/entities.js'
import { alpha2Of } from '../utils/countryCodes.js'
import { entityPath } from '../utils/entityPath.js'
import { categoryKey, statusKey, venuePath } from '../utils/venue.js'
import ProfileSection from '../components/profile/ProfileSection.vue'

const route = useRoute()
const { t, locale } = useI18n()
const mic = computed(() => String(route.params.mic || '').toUpperCase())

const state = ref('loading')
const venue = ref(null)
const issuers = ref({ total: 0, rows: [] })
const PAGE = 50
let ask = 0

async function load() {
  const mine = ++ask
  state.value = 'loading'
  try {
    const [v, who] = await Promise.all([
      getVenue(mic.value),
      getVenueIssuers(mic.value, { limit: PAGE }).catch(() => ({ total: 0, rows: [] })),
    ])
    if (mine !== ask) return
    venue.value = v
    issuers.value = who
    state.value = 'ready'
    if (typeof document !== 'undefined') document.title = `${v.name} (${v.mic}) | Dargle`
  } catch (err) {
    if (mine === ask) state.value = err?.status === 404 ? 'notfound' : 'error'
  }
}

async function more() {
  const next = await getVenueIssuers(mic.value, { limit: PAGE, offset: issuers.value.rows.length })
  issuers.value = { ...next, rows: [...issuers.value.rows, ...next.rows] }
}

const n = (v) => Number(v || 0).toLocaleString(locale.value)

function countryName(code) {
  const a2 = code ? alpha2Of(code) : null
  try {
    return a2 ? new Intl.DisplayNames([locale.value], { type: 'region' }).of(a2) : code
  } catch {
    return code
  }
}

function website(raw) {
  if (!raw) return null
  const host = String(raw).trim().toLowerCase()
  return /^https?:\/\//.test(host) ? host : `https://${host}`
}

const category = computed(() => {
  const key = categoryKey(venue.value?.market_category)
  return key ? t(key) : venue.value?.market_category || null
})

const facts = computed(() => {
  const v = venue.value
  if (!v) return []
  const status = statusKey(v.status)
  return [
    { key: 'mic', label: 'venue.mic', value: v.mic, code: true },
    { key: 'acronym', label: 'venue.acronym', value: v.acronym, code: true },
    { key: 'category', label: 'venue.kind', value: category.value },
    { key: 'level', label: 'venue.level', value: v.level ? t(v.level === 'SGMT' ? 'venue.segment' : 'venue.operating') : null },
    { key: 'status', label: 'venue.status_label', value: status ? t(status) : v.status },
    { key: 'city', label: 'venue.city', value: v.city, code: true },
    { key: 'created', label: 'venue.created', value: v.created },
    { key: 'expires', label: 'venue.expires', value: v.expires },
    { key: 'listings', label: 'venue.listings', value: v.listings ? n(v.listings) : null },
  ].filter((x) => x.value)
})

watch(mic, () => { if (mic.value) load() }, { immediate: true })
</script>

<template>
  <main class="ev" data-testid="venue-view">
    <p v-if="state === 'loading'" class="ev-msg">{{ $t('app.loading') }}</p>
    <p v-else-if="state === 'notfound'" class="ev-msg" data-testid="venue-not-found">{{ $t('venue.not_found') }}</p>
    <p v-else-if="state === 'error'" class="ev-msg">{{ $t('entity_page.load_failed') }}</p>
    <template v-else>
      <p class="ev-eyebrow">{{ $t('venue.eyebrow') }}</p>
      <h1 class="ev-title" translate="no" data-testid="venue-title">{{ venue.name }}</h1>
      <p class="ev-sub">
        <router-link v-if="venue.country" :to="`/country/${encodeURIComponent(venue.country)}`">{{ countryName(venue.country) }}</router-link>
        <template v-if="category"> · {{ category }}</template>
        <template v-if="venue.website"> · <a :href="website(venue.website)" target="_blank" rel="noopener noreferrer" translate="no">{{ venue.website.toLowerCase() }}</a></template>
      </p>

      <dl class="ev-facts" data-testid="venue-facts">
        <dt v-if="venue.operator || venue.operator_name">{{ $t('venue.operator') }}</dt>
        <dd v-if="venue.operator">
          <router-link :to="entityPath(venue.operator)" translate="no" data-testid="venue-operator">{{ venue.operator.name }}</router-link>
        </dd>
        <dd v-else-if="venue.operator_name" translate="no">{{ venue.operator_name }}</dd>
        <template v-if="venue.operating_venue">
          <dt>{{ $t('venue.part_of') }}</dt>
          <dd><router-link :to="venuePath(venue.operating_venue.mic)" translate="no">{{ venue.operating_venue.name }}</router-link></dd>
        </template>
        <template v-for="x in facts" :key="x.key">
          <dt>{{ $t(x.label) }}</dt>
          <dd :translate="x.code ? 'no' : undefined">{{ x.value }}</dd>
        </template>
      </dl>
      <p v-if="venue.comments" class="ev-note" translate="no" data-i18n-content>{{ venue.comments }}</p>

      <ProfileSection v-if="venue.segments?.length" section-id="segments" :title="$t('venue.segments')">
        <ul class="ev-list">
          <li v-for="s in venue.segments" :key="s.mic">
            <router-link :to="venuePath(s.mic)" translate="no">{{ s.name }}</router-link>
            <span class="ev-code" translate="no">{{ s.mic }}</span>
            <span v-if="s.listings" class="ev-muted">{{ $t('market.listings_n', { n: n(s.listings) }) }}</span>
          </li>
        </ul>
      </ProfileSection>

      <ProfileSection section-id="issuers" :title="$t('venue.issuers')">
        <p v-if="!issuers.rows.length" class="ev-muted">{{ $t('venue.no_issuers') }}</p>
        <template v-else>
          <p class="ev-muted">{{ $t('venue.issuers_lede', { n: n(issuers.total) }) }}</p>
          <ol class="ev-list" data-testid="venue-issuers">
            <li v-for="r in issuers.rows" :key="r.party.id">
              <router-link :to="entityPath(r.party)" translate="no">{{ r.party.name }}</router-link>
              <span v-if="r.party.country" class="ev-muted">{{ r.party.country }}</span>
              <span class="ev-muted">· {{ $t('market.listings_n', { n: n(r.listings) }) }}</span>
            </li>
          </ol>
          <button v-if="issuers.rows.length < issuers.total" type="button" class="ev-more" @click="more">
            {{ $t('filings.show_more', { shown: n(issuers.rows.length), total: n(issuers.total) }) }}
          </button>
        </template>
      </ProfileSection>

      <p class="ev-note">{{ $t('venue.source') }} <a href="https://www.iso20022.org/market-identifier-codes" target="_blank" rel="noopener noreferrer" translate="no">{{ 'ISO 10383' }}</a></p>
    </template>
  </main>
</template>

<style scoped>
.ev { max-width: 60rem; margin: 0 auto; padding: 1.25rem 1rem 4rem; }
.ev-msg { color: var(--muted); padding: 2rem 0; }
.ev-eyebrow { text-transform: uppercase; letter-spacing: 0.08em; font-size: 0.72rem; color: var(--muted); margin: 0 0 0.2rem; }
.ev-title { font-size: 1.6rem; line-height: 1.2; margin: 0; overflow-wrap: anywhere; }
.ev-sub { margin: 0.4rem 0 1rem; color: var(--muted); font-size: 0.9rem; }
.ev-sub a, .ev-facts a, .ev-list a, .ev-note a { color: var(--accent); text-decoration: none; }
.ev-facts { display: grid; grid-template-columns: max-content 1fr; gap: 0.4rem 1.25rem; margin: 0 0 1.25rem; }
.ev-facts dt { color: var(--muted); font-size: 0.85rem; }
.ev-facts dd { margin: 0; overflow-wrap: anywhere; }
.ev-list { list-style: none; margin: 0; padding: 0; }
.ev-list li { padding: 0.3rem 0; display: flex; flex-wrap: wrap; gap: 0.2rem 0.5rem; align-items: baseline; border-bottom: 1px solid var(--border); }
.ev-code { font-size: 0.72rem; padding: 0 0.3rem; border: 1px solid var(--border); border-radius: 0.25rem; color: var(--muted); }
.ev-muted { color: var(--muted); font-size: 0.85rem; }
.ev-more { margin: 0.75rem 0 0; font: inherit; font-size: 0.85rem; padding: 0.35rem 0.85rem; border: 1px solid var(--border); border-radius: var(--radius); background: none; color: var(--text); cursor: pointer; }
.ev-note { font-size: 0.8rem; color: var(--muted); margin: 1.25rem 0 0; }
@media (max-width: 560px) { .ev-facts { grid-template-columns: 1fr; gap: 0.1rem; } .ev-facts dd { margin-bottom: 0.4rem; } }
</style>
