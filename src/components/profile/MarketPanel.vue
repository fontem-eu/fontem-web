<script setup>
/**
 * Where an entity stands in the markets: whether it is on the EU sanctions
 * list, where its securities trade (each venue linking to its own page, with
 * who runs it), and the trading venues it operates itself.
 */
import { computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { getMarket } from '../../api/entities.js'
import { categoryKey, venuePath } from '../../utils/venue.js'
import { entityPath } from '../../utils/entityPath.js'

const props = defineProps({
  gmrId: { type: String, required: true },
})

const emit = defineEmits(['counts'])

const ROWS = 25

const { t, locale } = useI18n()
const state = ref('loading')
const market = ref(null)
const allRows = ref(false)
let ask = 0

async function load() {
  const mine = ++ask
  state.value = 'loading'
  try {
    const m = await getMarket(props.gmrId)
    if (mine !== ask) return
    market.value = m
    state.value = 'done'
    emit('counts', {
      listings: m.listings?.total || 0,
      venues: m.operated_venues?.length || 0,
      sanctions: m.sanctions?.length || 0,
    })
  } catch {
    if (mine !== ask) return
    state.value = 'error'
    emit('counts', { listings: 0, venues: 0, sanctions: 0 })
  }
}

const listings = computed(() => market.value?.listings?.rows || [])
const shownListings = computed(() => (allRows.value ? listings.value : listings.value.slice(0, ROWS)))
const listingTotal = computed(() => market.value?.listings?.total || 0)
const venues = computed(() => market.value?.operated_venues || [])
const sanctions = computed(() => market.value?.sanctions || [])

function category(code) {
  const key = categoryKey(code)
  return key ? t(key) : code || ''
}

const n = (v) => Number(v || 0).toLocaleString(locale.value)

watch(() => props.gmrId, () => { allRows.value = false; void load() }, { immediate: true })
</script>

<template>
  <div class="mp" data-testid="market-panel">
    <p v-if="state === 'loading'" class="mp-muted">{{ $t('app.loading') }}</p>
    <p v-else-if="state === 'error'" class="mp-muted">{{ $t('market.load_failed') }}</p>
    <template v-else>
      <div v-if="sanctions.length" class="mp-sanctions" role="note" data-testid="market-sanctions">
        <strong>{{ $t('market.sanctioned') }}</strong>
        <ul>
          <li v-for="s in sanctions" :key="s.entity_id">
            <router-link :to="`/sanction/${encodeURIComponent(s.entity_id)}`" translate="no">{{ s.name }}</router-link>
            <span class="mp-muted">
              · {{ $t('market.sanction_regime', { regime: s.regime || '—' }) }}
              <template v-if="s.designated"> · {{ $t('market.designated_on', { date: s.designated }) }}</template>
            </span>
          </li>
        </ul>
      </div>

      <div v-if="venues.length" class="mp-block" data-testid="market-operated">
        <h3>{{ $t('market.operates') }}</h3>
        <ul class="mp-venues">
          <li v-for="v in venues" :key="v.mic">
            <router-link :to="venuePath(v.mic)" translate="no">{{ v.name }}</router-link>
            <span class="mp-mic" translate="no">{{ v.mic }}</span>
            <span class="mp-muted">{{ category(v.category) }}</span>
            <span v-if="v.listings" class="mp-muted">· {{ $t('market.listings_n', { n: n(v.listings) }) }}</span>
          </li>
        </ul>
      </div>

      <div v-if="listings.length" class="mp-block" data-testid="market-listings">
        <h3>{{ $t('market.listings') }}</h3>
        <div class="mp-table-wrap">
          <table class="mp-table">
            <thead>
              <tr>
                <th scope="col">{{ $t('market.isin') }}</th>
                <th scope="col">{{ $t('market.ticker') }}</th>
                <th scope="col">{{ $t('market.venue') }}</th>
                <th scope="col">{{ $t('market.currency') }}</th>
                <th scope="col">{{ $t('market.status') }}</th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="(l, i) in shownListings" :key="`${l.isin}-${l.mic}-${l.ticker}-${i}`">
                <td translate="no">{{ l.isin || '—' }}</td>
                <td translate="no">{{ l.ticker || '—' }}</td>
                <td>
                  <router-link v-if="l.venue_known" :to="venuePath(l.mic)" translate="no">{{ l.venue || l.mic }}</router-link>
                  <span v-else translate="no">{{ l.mic || '—' }}</span>
                  <span v-if="l.operator" class="mp-muted"> · <router-link :to="entityPath(l.operator)" translate="no">{{ l.operator.name }}</router-link></span>
                </td>
                <td translate="no">{{ l.currency || '—' }}</td>
                <td>{{ l.active === false ? $t('market.inactive') : $t('market.active') }}</td>
              </tr>
            </tbody>
          </table>
        </div>
        <button
          v-if="listings.length > ROWS"
          type="button"
          class="mp-more"
          @click="allRows = !allRows"
        >{{ allRows ? $t('market.show_fewer') : $t('market.show_all', { n: n(listings.length) }) }}</button>
        <p v-if="listingTotal > listings.length" class="mp-muted mp-note">
          {{ $t('market.showing_of', { shown: n(listings.length), total: n(listingTotal) }) }}
        </p>
      </div>

      <p v-if="!sanctions.length && !venues.length && !listings.length" class="mp-muted">{{ $t('market.none') }}</p>
    </template>
  </div>
</template>

<style scoped>
.mp-muted { color: var(--muted); }
.mp-block { margin: 0 0 1.25rem; }
.mp-block h3 { font-size: 0.95rem; margin: 0 0 0.5rem; }
.mp-sanctions {
  margin: 0 0 1.25rem; padding: 0.75rem 1rem; border-radius: var(--radius);
  border: 1px solid color-mix(in srgb, var(--negative) 55%, transparent);
  background: color-mix(in srgb, var(--negative) 8%, transparent);
}
.mp-sanctions ul { margin: 0.35rem 0 0; padding-left: 1.1rem; }
.mp-sanctions a, .mp-venues a, .mp-table a { color: var(--accent); text-decoration: none; }
.mp-venues { list-style: none; margin: 0; padding: 0; }
.mp-venues li { padding: 0.3rem 0; display: flex; flex-wrap: wrap; gap: 0.2rem 0.5rem; align-items: baseline; }
.mp-mic { font-size: 0.72rem; padding: 0 0.3rem; border: 1px solid var(--border); border-radius: 0.25rem; color: var(--muted); }
.mp-table-wrap { overflow-x: auto; }
.mp-table { width: 100%; border-collapse: collapse; font-size: 0.85rem; }
.mp-table th { text-align: left; font-weight: 600; color: var(--muted); padding: 0.35rem 0.5rem; border-bottom: 1px solid var(--border); }
.mp-table td { padding: 0.35rem 0.5rem; border-bottom: 1px solid var(--border); vertical-align: top; }
.mp-more {
  margin: 0.6rem 0 0; font: inherit; font-size: 0.82rem; padding: 0.3rem 0.8rem;
  border: 1px solid var(--border); border-radius: var(--radius); background: none; color: var(--text); cursor: pointer;
}
.mp-note { font-size: 0.78rem; margin: 0.4rem 0 0; }
</style>
