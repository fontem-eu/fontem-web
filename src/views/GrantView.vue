<script setup>
/**
 * One EU cohesion grant: what it funds, how much the EU put in, who
 * received it, and the discussions about it.
 */
import { computed, onMounted, ref, watch } from 'vue'
import { useRoute } from 'vue-router'
import { useI18n } from 'vue-i18n'
import { getGrant } from '../api/grants.js'
import DiscussionsPanel from '../components/discussions/DiscussionsPanel.vue'
import { useLang } from '../composables/useLang.js'
import { fmtMoney } from '../utils/format.js'

const route = useRoute()
const { lang: uiLang } = useLang()
const { locale } = useI18n()
const grantId = computed(() => route.params.id)
const state = ref('loading')
const grant = ref(null)
const showOriginal = ref(false)

async function load() {
  try {
    grant.value = await getGrant(grantId.value)
    state.value = 'ready'
    if (typeof document !== 'undefined' && grant.value?.title) {
      document.title = `${grant.value.title} | Dargle`
    }
  } catch (err) {
    state.value = err?.status === 404 ? 'notfound' : 'error'
  }
}

const MONEY = { compact: false, decimals: 0 }

function date(value) {
  if (!value) return null
  try {
    return new Intl.DateTimeFormat(locale.value, { dateStyle: 'medium' }).format(new Date(value))
  } catch {
    return value
  }
}

const facts = computed(() => {
  const g = grant.value
  if (!g) return []
  const period = [date(g.start_date), date(g.end_date)].filter(Boolean).join(' – ')
  const rate = g.eu_contribution && g.total_budget
    ? `${Math.round((100 * g.eu_contribution) / g.total_budget)}%` : null
  return [
    { key: 'eu_contribution', label: 'grant.eu_contribution', value: g.eu_contribution != null ? fmtMoney(g.eu_contribution, 'EUR', MONEY) : null },
    { key: 'total_budget', label: 'grant.total_budget', value: g.total_budget != null ? fmtMoney(g.total_budget, 'EUR', MONEY) : null },
    { key: 'cofinancing', label: 'grant.eu_share', value: rate },
    { key: 'fund', label: 'grant.fund', value: g.fund },
    { key: 'programme', label: 'grant.programme', value: g.programme },
    { key: 'period', label: 'grant.period', value: period || null },
    { key: 'nuts', label: 'grant.region', value: g.nuts },
  ].filter((f) => f.value)
})

watch(grantId, load)
watch(uiLang, () => { showOriginal.value = false; load() })
onMounted(load)
</script>

<template>
  <main class="grant" data-testid="grant-view">
    <p v-if="state === 'loading'" class="gr-msg">{{ $t('app.loading') }}</p>
    <p v-else-if="state === 'notfound'" class="gr-msg" data-testid="grant-not-found">{{ $t('grant.not_found') }}</p>
    <p v-else-if="state === 'error'" class="gr-msg">{{ $t('grant.load_failed') }}</p>

    <template v-else>
      <p class="gr-eyebrow">{{ $t('grant.eyebrow') }}</p>
      <h1 class="gr-title" data-testid="grant-title">{{ showOriginal && grant.title_original ? grant.title_original : grant.title }}</h1>
      <p v-if="grant.title_original" class="gr-note">
        <button type="button" class="gr-toggle" @click="showOriginal = !showOriginal">
          {{ showOriginal ? $t('grant.show_translation') : $t('grant.show_original') }}
        </button>
      </p>

      <dl v-if="facts.length" class="gr-facts" data-testid="grant-facts">
        <template v-for="f in facts" :key="f.key">
          <dt>{{ $t(f.label) }}</dt>
          <dd :data-testid="`grant-fact-${f.key}`">{{ f.value }}</dd>
        </template>
      </dl>

      <section class="gr-section">
        <h2>{{ $t('grant.beneficiaries') }}</h2>
        <ul v-if="grant.beneficiaries?.length" class="gr-list" data-testid="grant-beneficiaries">
          <li v-for="b in grant.beneficiaries" :key="b.gmr_id">
            <router-link :to="`/company/${encodeURIComponent(b.gmr_id)}`">{{ b.name }}</router-link>
            <span v-if="b.country" class="gr-muted"> · {{ b.country }}</span>
          </li>
        </ul>
        <p v-else class="gr-muted">{{ $t('grant.no_beneficiary') }}</p>
      </section>

      <section v-if="grant.description" class="gr-section">
        <h2>{{ $t('grant.description') }}</h2>
        <p class="gr-prose">{{ grant.description }}</p>
      </section>

      <p v-if="grant.kohesio_url" class="gr-note">
        {{ $t('grant.source') }}
        <a :href="grant.kohesio_url" target="_blank" rel="noopener noreferrer" data-testid="grant-kohesio" translate="no">{{ 'Kohesio' }}</a>
        · {{ grant.disclosure_id }}
      </p>

      <DiscussionsPanel entity-type="grant" :entity-id="grant.disclosure_id" />
    </template>
  </main>
</template>

<style scoped>
.grant { max-width: 52rem; margin: 0 auto; padding: 1.5rem 1rem 3rem; }
.gr-msg { color: var(--muted); padding: 2rem 0; }
.gr-eyebrow {
  text-transform: uppercase; letter-spacing: 0.08em; font-size: 0.75rem; color: var(--muted); margin: 0 0 0.25rem;
}
.gr-title { font-size: 1.5rem; line-height: 1.25; margin: 0 0 0.35rem; overflow-wrap: anywhere; }
.gr-facts { display: grid; grid-template-columns: max-content 1fr; gap: 0.4rem 1.25rem; margin: 1rem 0 1.75rem; }
.gr-facts dt { color: var(--muted); font-size: 0.85rem; }
.gr-facts dd { margin: 0; overflow-wrap: anywhere; }
.gr-section { margin: 0 0 1.5rem; }
.gr-section h2 { font-size: 1rem; margin: 0 0 0.5rem; }
.gr-list { list-style: none; margin: 0; padding: 0; }
.gr-list a { color: var(--accent); text-decoration: none; }
.gr-muted { color: var(--muted); }
.gr-prose { margin: 0; white-space: pre-wrap; line-height: 1.5; }
.gr-note { font-size: 0.8rem; color: var(--muted); margin: 0 0 1rem; }
.gr-note a { color: var(--accent); }
.gr-toggle { padding: 0; border: 0; background: none; color: var(--accent); font: inherit; cursor: pointer; text-decoration: underline; }
@media (max-width: 560px) { .gr-facts { grid-template-columns: 1fr; gap: 0.1rem; } .gr-facts dd { margin-bottom: 0.4rem; } }
</style>
