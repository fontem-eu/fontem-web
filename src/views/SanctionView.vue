<script setup>
/**
 * One entry of the EU sanctions list: who or what is sanctioned, under
 * which regime and acts, the countries it concerns, and the companies in
 * the graph matched to it. A sanctioned person's page is kept out of search
 * engines, as every person's page is (the SSR page says noindex).
 */
import { computed, ref, watch } from 'vue'
import { useRoute } from 'vue-router'
import { useI18n } from 'vue-i18n'
import { getSanction } from '../api/entities.js'
import { useLang } from '../composables/useLang.js'
import { alpha2Of } from '../utils/countryCodes.js'
import { entityPath } from '../utils/entityPath.js'
import ProfileSection from '../components/profile/ProfileSection.vue'

const route = useRoute()
const { t, locale } = useI18n()
const { lang: uiLang } = useLang()
const entryId = computed(() => String(route.params.id || ''))

const state = ref('loading')
const entry = ref(null)
const allNames = ref(false)
let ask = 0

async function load() {
  const mine = ++ask
  state.value = 'loading'
  try {
    const e = await getSanction(entryId.value)
    if (mine !== ask) return
    entry.value = e
    allNames.value = false
    state.value = 'ready'
    if (typeof document !== 'undefined') document.title = `${e.name} | Dargle`
  } catch (err) {
    if (mine === ask) state.value = err?.status === 404 ? 'notfound' : 'error'
  }
}

function countryName(code) {
  const a2 = code ? alpha2Of(code) : null
  try {
    return a2 ? new Intl.DisplayNames([locale.value], { type: 'region' }).of(a2) : code
  } catch {
    return code
  }
}

const NAMES = 8
const aliases = computed(() => (entry.value?.aliases || []).filter((a) => a !== entry.value?.name))
const shownAliases = computed(() => (allNames.value ? aliases.value : aliases.value.slice(0, NAMES)))

const facts = computed(() => {
  const e = entry.value
  if (!e) return []
  return [
    { key: 'regime', label: 'sanction.regime', value: e.sanction_regime, code: true },
    { key: 'designated', label: 'sanction.designated', value: e.designation_date },
    { key: 'reference', label: 'sanction.eu_reference', value: e.eu_reference, code: true },
    { key: 'basis', label: 'sanction.legal_basis', value: e.legal_basis, code: true },
    { key: 'nationality', label: e.subject_type === 'person' ? 'sanction.nationality' : 'sanction.country', value: e.nationality ? countryName(e.nationality) : null },
    { key: 'reason', label: 'sanction.reason', value: e.listing_reason },
  ].filter((x) => x.value)
})

const kindLabel = computed(() => (entry.value?.subject_type === 'person' ? t('sanction.person') : t('sanction.entity')))

watch(entryId, () => { if (entryId.value) load() }, { immediate: true })
watch(uiLang, () => load())
</script>

<template>
  <main class="sv" data-testid="sanction-view">
    <p v-if="state === 'loading'" class="sv-msg">{{ $t('app.loading') }}</p>
    <p v-else-if="state === 'notfound'" class="sv-msg" data-testid="sanction-not-found">{{ $t('sanction.not_found') }}</p>
    <p v-else-if="state === 'error'" class="sv-msg">{{ $t('entity_page.load_failed') }}</p>
    <template v-else>
      <p class="sv-eyebrow">{{ $t('sanction.eyebrow') }} · {{ kindLabel }}</p>
      <h1 class="sv-title" translate="no" data-testid="sanction-title">{{ entry.name }}</h1>

      <dl class="sv-facts" data-testid="sanction-facts">
        <template v-for="x in facts" :key="x.key">
          <dt>{{ $t(x.label) }}</dt>
          <dd :translate="x.code ? 'no' : undefined">{{ x.value }}</dd>
        </template>
      </dl>

      <ProfileSection v-if="aliases.length" section-id="names" :title="$t('sanction.also_known_as')">
        <ul class="sv-names" translate="no">
          <li v-for="a in shownAliases" :key="a">{{ a }}</li>
        </ul>
        <button v-if="aliases.length > NAMES" type="button" class="sv-more" @click="allNames = !allNames">
          {{ allNames ? $t('market.show_fewer') : $t('market.show_all', { n: aliases.length }) }}
        </button>
      </ProfileSection>

      <ProfileSection v-if="entry.matched?.length" section-id="matched" :title="$t('sanction.matched')">
        <ul class="sv-list" data-testid="sanction-matched">
          <li v-for="m in entry.matched" :key="m.id">
            <router-link :to="entityPath(m)" translate="no">{{ m.name }}</router-link>
            <span v-if="m.country" class="sv-muted">{{ countryName(m.country) }}</span>
          </li>
        </ul>
      </ProfileSection>

      <ProfileSection v-if="entry.acts?.length || entry.regimes?.length" section-id="acts" :title="$t('sanction.legal_acts')">
        <ul v-if="entry.regimes?.length" class="sv-list">
          <li v-for="g in entry.regimes" :key="g.regime_id">
            <a :href="g.url" target="_blank" rel="noopener noreferrer" data-i18n-content>{{ g.title }}</a>
            <span v-if="g.adopted_by" class="sv-muted">{{ $t('sanction.adopted_by', { by: g.adopted_by }) }}</span>
          </li>
        </ul>
        <ul class="sv-list" data-testid="sanction-acts">
          <li v-for="a in entry.acts" :key="a.celex">
            <router-link :to="`/act/${encodeURIComponent(a.celex)}`" data-i18n-content>{{ a.title || a.celex }}</router-link>
            <span class="sv-muted" translate="no">{{ a.celex }}</span>
          </li>
        </ul>
      </ProfileSection>

      <ProfileSection v-if="entry.countries?.length" section-id="countries" :title="$t('sanction.countries')">
        <ul class="sv-chips">
          <li v-for="c in entry.countries" :key="c.code">
            <router-link :to="`/country/${encodeURIComponent(c.code)}`">{{ countryName(c.code) || c.name }}</router-link>
          </li>
        </ul>
      </ProfileSection>

      <p class="sv-note">{{ $t('sanction.source') }}</p>
    </template>
  </main>
</template>

<style scoped>
.sv { max-width: 56rem; margin: 0 auto; padding: 1.25rem 1rem 4rem; }
.sv-msg { color: var(--muted); padding: 2rem 0; }
.sv-eyebrow { text-transform: uppercase; letter-spacing: 0.08em; font-size: 0.72rem; color: var(--negative); margin: 0 0 0.2rem; }
.sv-title { font-size: 1.6rem; line-height: 1.2; margin: 0 0 1rem; overflow-wrap: anywhere; }
.sv-facts { display: grid; grid-template-columns: max-content 1fr; gap: 0.4rem 1.25rem; margin: 0 0 1.25rem; }
.sv-facts dt { color: var(--muted); font-size: 0.85rem; }
.sv-facts dd { margin: 0; overflow-wrap: anywhere; }
.sv-names { margin: 0; padding-left: 1.1rem; columns: 2 18rem; }
.sv-list { list-style: none; margin: 0 0 0.75rem; padding: 0; }
.sv-list li { padding: 0.3rem 0; display: flex; flex-wrap: wrap; gap: 0.2rem 0.6rem; align-items: baseline; border-bottom: 1px solid var(--border); }
.sv-list a, .sv-chips a { color: var(--accent); text-decoration: none; }
.sv-chips { list-style: none; display: flex; flex-wrap: wrap; gap: 0.4rem; margin: 0; padding: 0; }
.sv-chips li { border: 1px solid var(--border); border-radius: var(--radius-sm); padding: 0.15rem 0.6rem; font-size: 0.85rem; }
.sv-muted { color: var(--muted); font-size: 0.84rem; }
.sv-more { margin: 0.5rem 0 0; font: inherit; font-size: 0.82rem; padding: 0.3rem 0.8rem; border: 1px solid var(--border); border-radius: var(--radius); background: none; color: var(--text); cursor: pointer; }
.sv-note { font-size: 0.8rem; color: var(--muted); margin: 1.25rem 0 0; }
@media (max-width: 560px) { .sv-facts { grid-template-columns: 1fr; gap: 0.1rem; } .sv-facts dd { margin-bottom: 0.4rem; } }
</style>
