<script setup>
/**
 * The first thing an authority page says when the authority is also a
 * company (fontem/gitops#765): that it won contracts too, how many and
 * for how much, and under which company records. A body that won more
 * than it bought is called mainly a supplier, so a page that opens on a
 * buyer's profile still reads as what the body mostly is.
 */
import { computed } from 'vue'
import { RouterLink } from 'vue-router'
import { fmtEur } from '../utils/format.js'
import { useLang } from '../composables/useLang.js'

const props = defineProps({
  authorityId: { type: String, required: true },
  // /api/authorities/<id> `as_company`.
  asCompany: { type: Object, required: true },
  // How many contracts the authority awarded.
  boughtCount: { type: Number, default: 0 },
})

const { lang } = useLang()

const won = computed(() => props.asCompany.contract_count || 0)
const wonValue = computed(() => props.asCompany.total_contract_value_eur || 0)
const mainlySupplier = computed(() => won.value > (props.boughtCount || 0))
const count = computed(() => won.value.toLocaleString(lang.value || undefined))
const recovery = computed(() => props.asCompany.recovery_fund?.total_eur || 0)
const records = computed(() => (props.asCompany.companies || []).map((c) => c.name).filter(Boolean))
</script>

<template>
  <div class="twin-summary" data-testid="twin-summary">
    <p v-if="won > 0" class="twin-summary__won" data-testid="twin-supplier-banner">
      <strong>{{ $t(mainlySupplier ? 'authority_twin.mainly_supplier' : 'authority_twin.also_supplier') }}</strong>
      <span data-testid="twin-won-count">{{ wonValue > 0
        ? $t('authority_twin.won_summary', { count, value: fmtEur(wonValue) }, won)
        : $t('authority_twin.won_count', { count }, won) }}</span>
      <RouterLink
        :to="`/authority/${authorityId}#contracts`"
        class="twin-summary__link"
        data-testid="twin-see-wins"
      >{{ $t('authority_twin.see_wins') }}</RouterLink>
    </p>
    <p v-if="recovery > 0" class="twin-summary__line" data-testid="twin-rrf-line">
      {{ $t('authority_twin.rrf_received', { amount: fmtEur(recovery) }) }}
    </p>
    <p v-if="records.length" class="twin-summary__line twin-summary__records" data-testid="twin-records">
      {{ $t('authority_twin.company_records', { names: records.join(' · ') }) }}
    </p>
  </div>
</template>

<style scoped>
.twin-summary {
  display: flex; flex-direction: column; gap: 0.3rem;
  margin: -0.5rem 0 1.25rem; padding: 0.6rem 0.8rem;
  border: 1px solid var(--border); border-left: 3px solid var(--accent);
  border-radius: var(--radius); background: var(--surface, #f6f8fa);
}
.twin-summary p { margin: 0; }
.twin-summary__won { display: flex; flex-wrap: wrap; align-items: baseline; gap: 0.4rem; font-size: 0.95rem; }
.twin-summary__link { color: var(--accent); font-size: 0.85rem; text-decoration: none; }
.twin-summary__link:hover { text-decoration: underline; }
.twin-summary__line { font-size: 0.85rem; }
.twin-summary__records { color: var(--muted); font-size: 0.8rem; }
</style>
