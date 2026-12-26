<script setup>
/**
 * A listed company's figures on its page: price and summary first, the
 * statements a click away inside the section. What used to be six entries
 * of the left-hand menu, each its own URL, is one section of the page.
 */
import { ref } from 'vue'
import TickerFinancials from '../TickerFinancials.vue'

defineProps({
  symbol: { type: String, required: true },
})

const VIEWS = [
  { key: 'summary', label: 'home.summary' },
  { key: 'fundamentals', label: 'home.fundamentals' },
  { key: 'income', label: 'home.income' },
  { key: 'cashflow', label: 'home.cash_flow' },
  { key: 'balance', label: 'home.balance' },
  { key: 'valuation', label: 'home.valuation' },
]

const view = ref('summary')
</script>

<template>
  <div class="fs" data-testid="financials-section">
    <div class="fs-views" role="tablist" :aria-label="$t('home.financials')">
      <button
        v-for="v in VIEWS"
        :key="v.key"
        type="button"
        role="tab"
        class="fs-view"
        :class="{ 'fs-view--on': view === v.key }"
        :aria-selected="view === v.key"
        :data-testid="`financials-view-${v.key}`"
        @click="view = v.key"
      >{{ $t(v.label) }}</button>
    </div>
    <TickerFinancials :symbol="symbol" :view="view" kind="company" embedded />
  </div>
</template>

<style scoped>
.fs-views { display: flex; flex-wrap: wrap; gap: 0.3rem; margin: 0 0 0.75rem; }
.fs-view {
  font: inherit; font-size: 0.8rem; padding: 0.25rem 0.65rem; border-radius: var(--radius);
  border: 1px solid var(--border); background: none; color: var(--text); cursor: pointer;
}
.fs-view--on { border-color: var(--accent); background: color-mix(in srgb, var(--accent) 14%, transparent); }
</style>
