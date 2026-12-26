<script setup>
import { ref, onMounted, computed, watch } from 'vue'
import { useRoute } from 'vue-router'
import { useI18n } from 'vue-i18n'
import { getLobbyist } from '../api/lobbyists.js'
import WikidataPanel from '../components/WikidataPanel.vue'
import DiscussionsPanel from '../components/discussions/DiscussionsPanel.vue'
import { useLang } from '../composables/useLang.js'
import { fmtMoney } from '../utils/format.js'

const route = useRoute()
const { lang: uiLang } = useLang()
const { t, te, locale } = useI18n()
const disclosureId = computed(() => route.params.disclosureId)
const state = ref('loading')
const lobbyist = ref(null)
// The goals come back in the reader's language where translated; the
// original stays one click away, as the register states it.
const showOriginal = ref(false)

async function load() {
  try {
    lobbyist.value = await getLobbyist(disclosureId.value)
    state.value = 'ready'
  } catch (err) {
    state.value = err?.status === 404 ? 'notfound' : 'error'
  }
}

onMounted(load)
// A new UI language means the goals in that language.
watch(uiLang, () => { showOriginal.value = false; load() })

/**
 * The register records a BAND, not a figure, and often only one end of
 * it. Rendering both ends where they are known, and one where only one
 * is, keeps the page as precise as the source and no more.
 *
 * Exact figures, not the compact default. The register's bands are
 * contiguous — 10,000–24,999, then 25,000–49,999 — so abbreviating
 * rounds 24,999 to "€25K" and makes the top of one band read as the
 * bottom of the next.
 */
const MONEY = { compact: false, decimals: 0 }

const spend = computed(() => {
  const s = lobbyist.value?.declared_spend
  if (!s) return null
  const lo = s.min_eur == null ? null : fmtMoney(s.min_eur, s.currency, MONEY)
  const hi = s.max_eur == null ? null : fmtMoney(s.max_eur, s.currency, MONEY)
  if (lo && hi) return `${lo} – ${hi}`
  return lo || hi
})

/**
 * The register's fixed vocabularies (13 categories, 40 interest areas),
 * named in the reader's language; a value the register added since, as
 * written. The key is the English value, lower-cased, runs of anything
 * else turned into one underscore.
 */
function inVocabulary(kind, value) {
  if (!value) return value
  const key = `lobbyist.${kind}.${value.toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '')}`
  return te(key, 'en') ? t(key) : value
}

/** A country or a language named in the reader's language by its code. */
function displayName(type, code) {
  if (!code) return null
  try {
    return new Intl.DisplayNames([locale.value], { type }).of(code) || null
  } catch {
    return null
  }
}

const interests = computed(() => (lobbyist.value?.interests || [])
  .map((i) => inVocabulary('interest_values', i)))

/** Where the summary is not in the reader's language, the one it is in. */
const summaryLang = computed(() => {
  const code = lobbyist.value?.goals_summary_lang
  if (!code || code === locale.value) return null
  return displayName('language', code)
})

/** Rows that are simply label + value, skipped when the value is absent. */
const facts = computed(() => {
  const l = lobbyist.value
  if (!l) return []
  return [
    { key: 'category', label: 'lobbyist.category', value: inVocabulary('category_values', l.category) },
    { key: 'entity_form', label: 'lobbyist.entity_form', value: l.entity_form },
    { key: 'country', label: 'data_quality.country', value: displayName('region', l.country_code) || l.country },
    { key: 'city', label: 'lobbyist.city', value: l.city },
    { key: 'spend', label: 'lobbyist.declared_spend', value: spend.value },
    { key: 'members', label: 'lobbyist.members_fte', value: l.members_fte },
    { key: 'registered', label: 'lobbyist.registered_on', value: l.registered_on },
    { key: 'updated', label: 'lobbyist.last_updated', value: l.last_updated },
  ].filter((f) => f.value !== null && f.value !== undefined && f.value !== '')
})
</script>

<template>
  <main class="lobbyist" data-testid="lobbyist-view">
    <p v-if="state === 'loading'" class="lb-msg">{{ $t('app.loading') }}</p>
    <p v-else-if="state === 'notfound'" class="lb-msg" data-testid="lobbyist-not-found">
      {{ $t('lobbyist.not_found') }}
    </p>
    <p v-else-if="state === 'error'" class="lb-msg lb-error" data-testid="lobbyist-error">
      {{ $t('lobbyist.not_found') }}
    </p>

    <template v-else>
      <p class="lb-eyebrow">{{ $t('lobbyist.lobbyist') }}</p>
      <h1 class="lb-name" data-testid="lobbyist-name">
        {{ lobbyist.name }}
        <span v-if="lobbyist.acronym" class="lb-acronym">({{ lobbyist.acronym }})</span>
      </h1>
      <p class="lb-id">
        {{ lobbyist.disclosure_id }}
        <span
          v-if="lobbyist.active !== null && lobbyist.active !== undefined"
          class="lb-chip"
        >{{ lobbyist.active ? $t('ticker_card.active') : $t('ticker_card.inactive') }}</span>
      </p>

      <dl v-if="facts.length" class="lb-facts" data-testid="lobbyist-facts">
        <template v-for="f in facts" :key="f.key">
          <dt>{{ $t(f.label) }}</dt>
          <dd :data-testid="`lobbyist-fact-${f.key}`">{{ f.value }}</dd>
        </template>
      </dl>

      <!-- Who filed this declaration. Most registrants resolve to
           nothing we hold, so the empty case is stated rather than
           hidden — a reader should be able to tell "no link recorded"
           from "we did not look". -->
      <section class="lb-section" data-testid="lobbyist-filed-for">
        <h2>{{ $t('lobbyist.filed_for') }}</h2>
        <ul v-if="lobbyist.filed_for.length" class="lb-filers">
          <li v-for="f in lobbyist.filed_for" :key="f.name">
            <router-link v-if="f.profile" :to="f.profile" data-testid="lobbyist-filer-link">
              {{ f.name }}
            </router-link>
            <span v-else>{{ f.name }}</span>
          </li>
        </ul>
        <p v-else class="lb-empty">{{ $t('lobbyist.no_filers') }}</p>
      </section>

      <WikidataPanel v-if="lobbyist.wikidata_qid" :qid="lobbyist.wikidata_qid" />

      <section v-if="lobbyist.goals_summary" class="lb-section" data-testid="lobbyist-summary">
        <h2>{{ $t('lobbyist.summary') }}</h2>
        <p class="lb-lead" :lang="lobbyist.goals_summary_lang || undefined">{{ lobbyist.goals_summary }}</p>
        <p class="lb-note">
          {{ $t('lobbyist.machine_summary') }}
          <span v-if="summaryLang" data-testid="lobbyist-summary-lang">{{ $t('lobbyist.summary_lang', { lang: summaryLang }) }}</span>
        </p>
      </section>

      <section v-if="lobbyist.goals" class="lb-section" data-testid="lobbyist-goals">
        <h2>{{ $t('lobbyist.goals') }}</h2>
        <p
          v-if="lobbyist.goals_translated && showOriginal"
          class="lb-prose"
          :lang="lobbyist.goals_lang || undefined"
          data-testid="lobbyist-goals-original"
        >{{ lobbyist.goals_original }}</p>
        <p v-else class="lb-prose" data-testid="lobbyist-goals-text">{{ lobbyist.goals }}</p>
        <p v-if="lobbyist.goals_translated" class="lb-note" data-testid="lobbyist-goals-note">
          {{ $t('lobbyist.machine_translated', { lang: (lobbyist.goals_lang || '').toUpperCase() }) }}
          <button
            type="button"
            class="lb-toggle"
            data-testid="lobbyist-goals-toggle"
            @click="showOriginal = !showOriginal"
          >{{ showOriginal ? $t('lobbyist.hide_original') : $t('lobbyist.show_original') }}</button>
        </p>
      </section>

      <section v-if="interests.length" class="lb-section">
        <h2>{{ $t('lobbyist.interests') }}</h2>
        <ul class="lb-interests" data-testid="lobbyist-interests">
          <li v-for="i in interests" :key="i">{{ i }}</li>
        </ul>
      </section>

      <p class="lb-links">
        <a
          v-if="lobbyist.website"
          :href="lobbyist.website"
          target="_blank"
          rel="noopener noreferrer nofollow"
          data-testid="lobbyist-website"
        >{{ $t('lobbyist.website') }}</a>
        <a
          v-if="lobbyist.register_url"
          :href="lobbyist.register_url"
          target="_blank"
          rel="noopener noreferrer nofollow"
          data-testid="lobbyist-register"
        >{{ $t('lobbyist.register_entry') }}</a>
      </p>

      <DiscussionsPanel entity-type="lobbyist" :entity-id="lobbyist.disclosure_id" />
    </template>
  </main>
</template>

<style scoped>
.lobbyist { max-width: 52rem; margin: 0 auto; padding: 1.5rem 1rem 3rem; }
.lb-msg { color: var(--muted); padding: 2rem 0; }
.lb-error { color: #dc2626; }
.lb-eyebrow {
  text-transform: uppercase; letter-spacing: 0.08em;
  font-size: 0.75rem; color: var(--muted); margin: 0 0 0.25rem;
}
.lb-name { font-size: 1.6rem; line-height: 1.25; margin: 0 0 0.35rem; }
.lb-acronym { color: var(--muted); font-weight: 400; }
.lb-id { font-size: 0.8rem; color: var(--muted); margin: 0 0 1.5rem; }
.lb-chip {
  margin-left: 0.5rem; padding: 0.1rem 0.45rem; border-radius: var(--radius-sm);
  background: var(--surface-2, rgba(127, 127, 127, 0.15)); font-size: 0.72rem;
}
.lb-facts {
  display: grid; grid-template-columns: max-content 1fr;
  gap: 0.4rem 1.25rem; margin: 0 0 1.75rem;
}
.lb-facts dt { color: var(--muted); font-size: 0.85rem; }
.lb-facts dd { margin: 0; }
.lb-section { margin: 0 0 1.75rem; }
.lb-section h2 { font-size: 1rem; margin: 0 0 0.5rem; }
.lb-filers { list-style: none; margin: 0; padding: 0; }
.lb-filers li { padding: 0.2rem 0; }
.lb-empty { color: var(--muted); margin: 0; }
.lb-prose { margin: 0; white-space: pre-wrap; }
.lb-lead { margin: 0; font-size: 1.05rem; line-height: 1.5; }
.lb-note { margin: 0.4rem 0 0; color: var(--muted); font-size: 0.8rem; }
.lb-toggle {
  margin-left: 0.5rem; padding: 0; border: 0; background: none;
  color: var(--accent); font: inherit; cursor: pointer; text-decoration: underline;
}
.lb-interests {
  list-style: none; margin: 0; padding: 0; display: flex; flex-wrap: wrap; gap: 0.35rem;
}
.lb-interests li {
  padding: 0.1rem 0.55rem; border-radius: var(--radius-sm);
  background: var(--surface-2, rgba(127, 127, 127, 0.15)); font-size: 0.85rem;
}
.lb-links { display: flex; gap: 1.25rem; flex-wrap: wrap; }
</style>
