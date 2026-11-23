<script setup>
/**
 * What the company records of a public body add to its authority page
 * (fontem/gitops#765): EU Recovery Fund receipts, who owns it and what it
 * owns (national registers and GLEIF), and its stock-market listings.
 * Each section shows only when there is something in it.
 */
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { RouterLink } from 'vue-router'
import { fmtEur } from '../utils/format.js'
import { useLang } from '../composables/useLang.js'

const props = defineProps({
  // /api/authorities/<id> `as_company`.
  asCompany: { type: Object, required: true },
})

const { t } = useI18n()
const { lang } = useLang()

/** The export date ("2026-11-22") as the reader writes dates. */
function fmtDate(iso) {
  const d = new Date(`${iso}T00:00:00Z`)
  if (Number.isNaN(d.getTime())) return iso
  return d.toLocaleDateString(lang.value || undefined, { dateStyle: 'medium', timeZone: 'UTC' })
}

const recovery = computed(() => props.asCompany.recovery_fund || null)
// The measures a recipient was paid under, once each across its rows.
const measures = computed(() => [
  ...new Set((recovery.value?.disclosures || []).flatMap((d) => d.measures || [])),
])

// How a tie reads from this body's side: a register shareholding (OWNS)
// or a GLEIF consolidation (SUBSIDIARY_OF, direct or ultimate).
const RELATIONS = {
  owner: {
    shares: 'authority_twin.rel_shareholder',
    direct: 'authority_twin.rel_direct_parent',
    ultimate: 'authority_twin.rel_ultimate_parent',
  },
  holding: {
    shares: 'authority_twin.rel_shareholding',
    direct: 'authority_twin.rel_direct_subsidiary',
    ultimate: 'authority_twin.rel_ultimate_subsidiary',
  },
}

function relationText(side, relations) {
  return (relations || [])
    .map((r) => RELATIONS[side][r])
    .filter(Boolean)
    .map((key) => t(key))
    .join(' · ')
}

const sides = computed(() => [
  { key: 'owners', side: 'owner', heading: 'authority_twin.owned_by', ...props.asCompany.owners },
  { key: 'holdings', side: 'holding', heading: 'authority_twin.owns', ...props.asCompany.holdings },
].filter((s) => (s.count || 0) > 0))

const listings = computed(() => props.asCompany.listings || [])
</script>

<template>
  <div class="twin-facts">
    <section v-if="recovery" class="twin-facts__section" data-testid="twin-rrf">
      <h3>{{ $t('authority_twin.rrf_heading') }}</h3>
      <p class="twin-facts__lead">
        {{ recovery.snapshot_date
          ? $t('authority_twin.rrf_received_as_of', { amount: fmtEur(recovery.total_eur), date: fmtDate(recovery.snapshot_date) })
          : $t('authority_twin.rrf_received', { amount: fmtEur(recovery.total_eur) }) }}
      </p>
      <ul v-if="measures.length" class="twin-facts__list">
        <li v-for="m in measures" :key="m">{{ m }}</li>
      </ul>
      <p class="twin-facts__note">{{ $t('authority_twin.rrf_note') }}</p>
    </section>

    <section v-if="sides.length" class="twin-facts__section" data-testid="twin-ownership">
      <h3>{{ $t('authority_twin.ownership_heading') }}</h3>
      <div v-for="s in sides" :key="s.key" class="twin-facts__side" :data-testid="`twin-${s.key}`">
        <h4>{{ $t(s.heading) }}</h4>
        <ul class="twin-facts__list twin-facts__list--plain">
          <li v-for="o in s.items" :key="o.gmr_id">
            <RouterLink :to="`/company/${o.gmr_id}`" class="twin-facts__link">{{ o.name || o.gmr_id }}</RouterLink>
            <span v-if="o.country" class="twin-facts__tag">{{ o.country }}</span>
            <span class="twin-facts__muted">{{ relationText(s.side, o.relations) }}</span>
          </li>
        </ul>
        <p v-if="s.count > s.items.length" class="twin-facts__muted">
          {{ $t('authority_twin.and_more', { n: s.count - s.items.length }) }}
        </p>
      </div>
    </section>

    <section v-if="listings.length" class="twin-facts__section" data-testid="twin-listings">
      <h3>{{ $t('authority_twin.listings_heading') }}</h3>
      <ul class="twin-facts__list twin-facts__list--plain">
        <li v-for="l in listings" :key="l.ticker">
          <RouterLink
            :to="`/c/${encodeURIComponent(l.ticker)}/summary`"
            class="twin-facts__link"
            :title="$t('authority_twin.listing_hint')"
          >{{ l.ticker }}</RouterLink>
          <span v-if="l.exchange" class="twin-facts__tag">{{ l.exchange }}</span>
          <span v-if="l.currency" class="twin-facts__muted">{{ l.currency }}</span>
        </li>
      </ul>
    </section>
  </div>
</template>

<style scoped>
.twin-facts__section { margin-bottom: 1.5rem; }
.twin-facts__section h3 {
  font-size: 0.8rem; font-weight: 700; text-transform: uppercase;
  letter-spacing: 0.04em; color: var(--muted);
  margin-bottom: 0.6rem; padding-bottom: 0.3rem;
  border-bottom: 1px solid var(--border);
}
.twin-facts__side h4 { font-size: 0.85rem; font-weight: 700; margin: 0.5rem 0 0.3rem; }
.twin-facts__lead { font-size: 0.9rem; margin: 0 0 0.4rem; }
.twin-facts__list { margin: 0 0 0.4rem; padding-left: 1.1rem; font-size: 0.85rem; }
.twin-facts__list--plain { list-style: none; padding-left: 0; }
.twin-facts__list--plain li {
  display: flex; flex-wrap: wrap; align-items: center; gap: 0.5rem; padding: 0.2rem 0;
}
.twin-facts__link { color: var(--accent); text-decoration: none; }
.twin-facts__link:hover { text-decoration: underline; }
.twin-facts__tag {
  font-size: 0.7rem; padding: 0.05rem 0.35rem; border: 1px solid var(--border);
  border-radius: 3px; color: var(--muted);
}
.twin-facts__muted, .twin-facts__note { font-size: 0.75rem; color: var(--muted); }
.twin-facts__note { margin: 0; }
</style>
