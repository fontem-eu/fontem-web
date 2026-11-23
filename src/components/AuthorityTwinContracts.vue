<script setup>
/**
 * Both sides of a public body that is also a company: the contracts it
 * awarded as a buyer and the contracts its company records won as a
 * supplier (fontem/gitops#765). The company page redirects to the
 * authority's, so without this a mainly-supplier body - Swietelsky Rail CZ
 * won 42 contracts and bought 2 - showed only its two purchases.
 *
 * The bigger side comes first. Wins are listed from the company endpoint,
 * which reads the whole identity class from any of its members and counts
 * each contract once, so two records of one supplier never double a total.
 */
import { computed } from 'vue'
import ContractsPanel from './ContractsPanel.vue'

const props = defineProps({
  // The authority's own id: what it awarded.
  authorityId: { type: String, required: true },
  // /api/authorities/<id> `as_company`: `gmr_id` and `contract_count` here.
  asCompany: { type: Object, required: true },
  // How many contracts the authority awarded.
  boughtCount: { type: Number, default: 0 },
})

const sections = computed(() => {
  const won = props.asCompany.contract_count || 0
  const bought = {
    key: 'bought', heading: 'authority_twin.bought_heading', symbol: props.authorityId, kind: 'authority',
  }
  if (!won || !props.asCompany.gmr_id) return [bought]
  const asSupplier = {
    key: 'won', heading: 'authority_twin.won_heading', symbol: props.asCompany.gmr_id, kind: 'company',
  }
  return won > (props.boughtCount || 0) ? [asSupplier, bought] : [bought, asSupplier]
})
</script>

<template>
  <div class="twin-contracts" data-testid="twin-contracts">
    <section
      v-for="s in sections"
      :key="s.key"
      class="twin-contracts__side"
      :data-testid="`twin-contracts-${s.key}`"
    >
      <h4 class="twin-contracts__heading">{{ $t(s.heading) }}</h4>
      <ContractsPanel :symbol="s.symbol" :entity-kind="s.kind" />
    </section>
  </div>
</template>

<style scoped>
.twin-contracts { display: flex; flex-direction: column; gap: 1.25rem; }
.twin-contracts__heading {
  font-size: 0.85rem; font-weight: 700; margin: 0 0 0.5rem;
  color: var(--text);
}
</style>
