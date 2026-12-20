<script setup>
/**
 * Who an investment fund is, as GLEIF registers it: legal form,
 * jurisdiction, address, status, when it was created, and how much hangs
 * off it in the graph. Its managers, umbrella, owners and holdings are in
 * the Ownership section of the same page.
 */
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'

const props = defineProps({
  fund: { type: Object, required: true },
})

const { locale } = useI18n()

function date(value) {
  if (!value) return null
  try {
    return new Intl.DateTimeFormat(locale.value, { dateStyle: 'medium' }).format(new Date(value))
  } catch {
    return String(value).slice(0, 10)
  }
}

const n = (v) => Number(v || 0).toLocaleString(locale.value)

const facts = computed(() => {
  const f = props.fund
  const address = [f.address, f.postal_code, f.city].filter(Boolean).join(', ')
  const head = [f.hq_address, f.hq_city, f.hq_country].filter(Boolean).join(', ')
  return [
    { key: 'lei', label: 'fund.lei', value: f.lei, code: true },
    { key: 'fund_type', label: 'fund.fund_type', value: f.fund_type },
    { key: 'legal_form', label: 'fund.legal_form', value: f.legal_form, code: true },
    { key: 'jurisdiction', label: 'fund.jurisdiction', value: f.jurisdiction, code: true },
    { key: 'status', label: 'fund.status', value: f.registration_status, code: true },
    { key: 'created', label: 'fund.created', value: date(f.entity_creation_date) },
    { key: 'address', label: 'fund.address', value: address || null },
    { key: 'hq', label: 'fund.headquarters', value: head && head !== address ? head : null },
    { key: 'aliases', label: 'fund.aliases', value: (f.aliases || []).slice(0, 5).join('; ') || null },
    { key: 'listings', label: 'fund.listings', value: f.counts?.listings ? n(f.counts.listings) : null },
    { key: 'sub_funds', label: 'fund.sub_funds', value: f.counts?.sub_funds ? n(f.counts.sub_funds) : null },
  ].filter((x) => x.value)
})
</script>

<template>
  <dl class="ff" data-testid="fund-facts">
    <template v-for="x in facts" :key="x.key">
      <dt>{{ $t(x.label) }}</dt>
      <dd :translate="x.code ? 'no' : undefined" :data-testid="`fund-fact-${x.key}`">{{ x.value }}</dd>
    </template>
    <template v-if="fund.regions?.length">
      <dt>{{ $t('fund.region') }}</dt>
      <dd>{{ fund.regions.map((r) => r.name || r.code).join('; ') }}</dd>
    </template>
  </dl>
</template>

<style scoped>
.ff { display: grid; grid-template-columns: max-content 1fr; gap: 0.4rem 1.25rem; margin: 0 0 1.25rem; }
.ff dt { color: var(--muted); font-size: 0.85rem; }
.ff dd { margin: 0; overflow-wrap: anywhere; }
@media (max-width: 560px) { .ff { grid-template-columns: 1fr; gap: 0.1rem; } .ff dd { margin-bottom: 0.4rem; } }
</style>
