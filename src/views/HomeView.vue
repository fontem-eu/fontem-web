<script setup>
/**
 * A ticker's URL (/c/:ticker). Kept as `HomeView` to avoid renaming churn.
 *
 * A ticker is a way to name a company, not a page of its own: once the
 * fundamentals answer says which company it is, the reader goes to that
 * company's page (EntityProfileView), on the section the URL asked for.
 * A ticker with no company record behind it (an EDGAR filer the graph does
 * not hold) keeps a page with its figures.
 *
 * This used to be the tabbed entity shell, with a left-hand menu whose
 * every entry was a URL of its own; every entity has one page now.
 */
import { ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { fetchFundamentals } from '../api/gmr.js'
import FinancialsSection from '../components/profile/FinancialsSection.vue'

const route = useRoute()
const router = useRouter()
const state = ref('resolving') // 'resolving' | 'figures'
let ask = 0
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

watch(() => route.params.ticker, async (ticker) => {
  if (!ticker) return
  const mine = ++ask
  state.value = 'resolving'
  // An entity's id under /c/ (how every entity was once linked): its page
  // sorts out whether it is a company, a public body or a fund.
  if (UUID_RE.test(ticker)) {
    router.replace({ path: `/company/${encodeURIComponent(ticker)}`, hash: route.hash })
    return
  }
  const found = await fetchFundamentals(ticker, 1).catch(() => null)
  if (mine !== ask) return
  if (found?.gmr_id) {
    router.replace({ path: `/company/${encodeURIComponent(found.gmr_id)}`, hash: route.hash || '#financials' })
    return
  }
  state.value = 'figures'
  if (typeof document !== 'undefined') document.title = `${ticker} | Dargle`
}, { immediate: true })
</script>

<template>
  <main class="tk" data-testid="ticker-detail">
    <p v-if="state === 'resolving'" class="tk-msg">{{ $t('app.loading') }}</p>
    <template v-else>
      <h1 class="tk-title" translate="no">{{ route.params.ticker }}</h1>
      <FinancialsSection :symbol="route.params.ticker" />
    </template>
  </main>
</template>

<style scoped>
.tk { max-width: 72rem; margin: 0 auto; padding: 1.25rem 1rem 4rem; }
.tk-msg { color: var(--muted); padding: 2rem 0; }
.tk-title { font-size: 1.5rem; margin: 0 0 1rem; }
</style>
