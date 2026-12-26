<script setup>
/**
 * What the record says around a contract, beyond its notice: the buyer's
 * other contracts with this supplier, the supplier's public contracts and
 * its most frequent buyers, and the buyer's other contracts in the same
 * CPV division. Each figure spans every record of the same organisation,
 * as the company and authority pages count.
 *
 * The server-rendered page says the same, from the same endpoint
 * (contractContextSections in src/ssr/pages.js). Absent rather than an
 * error when the endpoint does not answer: the contract stands without it.
 */
import { ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { fmtEur } from '../utils/format.js'
import { contractId, contractPath } from '../utils/contractPath.js'
import { withLang } from '../api/_lang.js'
import { useLang } from '../composables/useLang.js'

const props = defineProps({
  /** The id the contract page was reached by. */
  contractKey: { type: String, required: true },
})

const { t } = useI18n()
const { lang } = useLang()
const context = ref(null)
let latest = 0

async function load() {
  const mine = ++latest
  context.value = null
  try {
    const res = await fetch(withLang(`/api/contracts/${encodeURIComponent(props.contractKey)}/context`))
    if (mine !== latest || !res?.ok) return
    const body = await res.json()
    if (mine === latest) context.value = body
  } catch {
    // The page stands without these sections.
  }
}

watch(() => [props.contractKey, lang.value], load, { immediate: true })

const day = (d) => (d ? String(d).substring(0, 10) : '')
const period = (p) => (day(p.first) === day(p.last) ? day(p.first) : `${day(p.first)} – ${day(p.last)}`)
</script>

<template>
  <div v-if="context" class="cc" data-testid="contract-context">
    <section v-if="context.supplier" class="cc-box" data-testid="context-pair">
      <h2 class="cc-head">
        {{ t('contract.context.pair_heading', { buyer: context.buyer?.name, supplier: context.supplier.name }) }}
      </h2>
      <p v-if="!context.pair?.contracts" class="cc-note" data-testid="context-pair-none">
        {{ t('contract.context.pair_none') }}
      </p>
      <template v-else>
        <dl class="cc-facts">
          <dt>{{ t('contract.context.pair_contracts') }}</dt><dd>{{ context.pair.contracts }}</dd>
          <template v-if="context.pair.value_eur">
            <dt>{{ t('contract.context.total_value') }}</dt><dd>{{ fmtEur(context.pair.value_eur) }}</dd>
          </template>
          <template v-if="context.pair.first">
            <dt>{{ t('contract.context.period') }}</dt><dd>{{ period(context.pair) }}</dd>
          </template>
        </dl>
        <h3 class="cc-sub">{{ t('contract.context.recent') }}</h3>
        <ul class="cc-list" data-testid="context-pair-items">
          <li v-for="(row, i) in context.pair.items" :key="contractId(row) || i">
            <RouterLink v-if="contractId(row)" :to="contractPath(contractId(row))">
              {{ row.title || t('contract_detail.untitled_contract') }}
            </RouterLink>
            <span v-else>{{ row.title || t('contract_detail.untitled_contract') }}</span>
            <span class="cc-meta">
              <span v-if="row.award_date">{{ day(row.award_date) }}</span>
              <span v-if="row.value_eur != null">{{ fmtEur(row.value_eur) }}</span>
            </span>
          </li>
        </ul>
      </template>
    </section>

    <section v-if="context.supplier?.contracts" class="cc-box" data-testid="context-supplier">
      <h2 class="cc-head">{{ t('contract.context.supplier_heading', { supplier: context.supplier.name }) }}</h2>
      <dl class="cc-facts">
        <dt>{{ t('contract.context.contracts_won') }}</dt><dd>{{ context.supplier.contracts }}</dd>
        <template v-if="context.supplier.value_eur">
          <dt>{{ t('contract.context.total_value') }}</dt><dd>{{ fmtEur(context.supplier.value_eur) }}</dd>
        </template>
        <dt>{{ t('contract.context.buyers') }}</dt><dd>{{ context.supplier.buyers }}</dd>
      </dl>
      <template v-if="context.supplier.top_buyers?.length">
        <h3 class="cc-sub">{{ t('contract.context.top_buyers') }}</h3>
        <table class="cc-table" data-testid="context-top-buyers">
          <thead>
            <tr>
              <th scope="col">{{ t('contract_detail.buyer') }}</th>
              <th scope="col">{{ t('contract.context.contracts') }}</th>
              <th scope="col">{{ t('contract.context.total_value') }}</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="b in context.supplier.top_buyers" :key="b.authority_id">
              <td>
                <RouterLink v-if="b.authority_id" :to="`/authority/${encodeURIComponent(b.authority_id)}`">{{ b.name }}</RouterLink>
                <span v-else>{{ b.name }}</span>
              </td>
              <td>{{ b.contracts }}</td>
              <td>{{ b.value_eur ? fmtEur(b.value_eur) : '' }}</td>
            </tr>
          </tbody>
        </table>
      </template>
    </section>

    <section v-if="context.cpv?.division" class="cc-box" data-testid="context-sector">
      <h2 class="cc-head">
        {{ t('contract.context.sector_heading', { buyer: context.buyer?.name, division: context.cpv.division }) }}
      </h2>
      <p v-if="!context.sector?.contracts" class="cc-note" data-testid="context-sector-none">
        {{ t('contract.context.sector_none') }}
      </p>
      <template v-else>
        <dl class="cc-facts">
          <dt>{{ t('contract.context.contracts') }}</dt><dd>{{ context.sector.contracts }}</dd>
          <template v-if="context.sector.value_eur">
            <dt>{{ t('contract.context.total_value') }}</dt><dd>{{ fmtEur(context.sector.value_eur) }}</dd>
          </template>
          <dt>{{ t('contract.context.suppliers') }}</dt><dd>{{ context.sector.suppliers }}</dd>
        </dl>
        <h3 class="cc-sub">{{ t('contract.context.recent') }}</h3>
        <ul class="cc-list" data-testid="context-sector-items">
          <li v-for="(row, i) in context.sector.items" :key="contractId(row) || i">
            <RouterLink v-if="contractId(row)" :to="contractPath(contractId(row))">
              {{ row.title || t('contract_detail.untitled_contract') }}
            </RouterLink>
            <span v-else>{{ row.title || t('contract_detail.untitled_contract') }}</span>
            <span class="cc-meta">
              <RouterLink v-if="row.supplier?.gmr_id" :to="`/company/${encodeURIComponent(row.supplier.gmr_id)}`">{{ row.supplier.name }}</RouterLink>
              <span v-else-if="row.supplier?.name">{{ row.supplier.name }}</span>
              <span v-if="row.award_date">{{ day(row.award_date) }}</span>
              <span v-if="row.value_eur != null">{{ fmtEur(row.value_eur) }}</span>
            </span>
          </li>
        </ul>
      </template>
    </section>

    <p class="cc-note">{{ t('contract.context.counted') }}</p>
  </div>
</template>

<style scoped>
.cc { margin-bottom: 1.25rem; }
.cc-box { border: 1px solid var(--border, #e5e7eb); border-radius: var(--radius); padding: 1rem; margin-bottom: 1.25rem; }
.cc-head { font-size: 1rem; font-weight: 700; margin: 0 0 .6rem; }
.cc-sub { font-size: .9rem; font-weight: 700; margin: 1rem 0 .4rem; }
.cc-facts { display: grid; grid-template-columns: max-content 1fr; gap: .35rem 1rem; margin: 0; }
.cc-facts dt { color: var(--muted, #6b7280); }
.cc-facts dd { margin: 0; }
.cc-list { list-style: none; padding: 0; margin: 0; }
.cc-list li { padding: .35rem 0; border-top: 1px solid var(--border, #e5e7eb); }
.cc-list a, .cc-table a { color: var(--accent, #2563eb); text-decoration: none; }
.cc-meta { display: flex; flex-wrap: wrap; gap: .5rem; font-size: .8rem; color: var(--muted, #6b7280); }
.cc-table { width: 100%; border-collapse: collapse; font-size: .9rem; }
.cc-table th { text-align: left; color: var(--muted, #6b7280); font-weight: 600; }
.cc-table th, .cc-table td { padding: .3rem .5rem .3rem 0; border-top: 1px solid var(--border, #e5e7eb); }
.cc-note { font-size: .8rem; color: var(--muted, #6b7280); margin: .5rem 0 0; }
</style>
