<script setup>
/**
 * An EU legal act, and everything the graph ties to it: how the European
 * Parliament voted on the procedure that produced it, the lobbyists who say
 * they follow it, the sanctions designated under it and the regimes it set
 * up, the citizens' initiatives it decided, and the acts it amends, is based
 * on or corrects (and those that do so to it). The text itself is on
 * EUR-Lex, linked in the reader's language.
 */
import { computed, ref, watch } from 'vue'
import { useRoute } from 'vue-router'
import { useI18n } from 'vue-i18n'
import { getLegalAct } from '../api/entities.js'
import { useLang } from '../composables/useLang.js'
import ProfileSection from '../components/profile/ProfileSection.vue'
import SectionNav from '../components/profile/SectionNav.vue'
import VoteRow from '../components/parliament/VoteRow.vue'

const route = useRoute()
const { t, locale } = useI18n()
const { lang: uiLang } = useLang()
const celex = computed(() => String(route.params.celex || '').toUpperCase())

const state = ref('loading')
const act = ref(null)
const open = ref({})
const SHOWN = 10
let ask = 0

async function load() {
  const mine = ++ask
  state.value = 'loading'
  try {
    const a = await getLegalAct(celex.value)
    if (mine !== ask) return
    act.value = a
    open.value = {}
    state.value = 'ready'
    if (typeof document !== 'undefined') document.title = `${a.title || a.celex} | Dargle`
  } catch (err) {
    if (mine === ask) state.value = err?.status === 404 ? 'notfound' : 'error'
  }
}

const n = (v) => Number(v || 0).toLocaleString(locale.value)

// An act the graph does not hold (a vote can name one): its text is still
// on EUR-Lex.
const eurlexFallback = computed(() => `https://eur-lex.europa.eu/legal-content/${(uiLang.value || 'en').toUpperCase()}/TXT/?uri=CELEX:${encodeURIComponent(celex.value)}`)

// The order relations are listed in, and their headings.
const RELATIONS = [
  'amends', 'amended_by', 'based_on', 'basis_for', 'corrects', 'corrected_by',
  'extends_validity_of', 'validity_extended_by', 'extends_application_of', 'application_extended_by',
]
const related = computed(() => RELATIONS
  .filter((key) => act.value?.related?.[key]?.total)
  .map((key) => ({ key, ...act.value.related[key] })))

function procedureUrl(p) {
  return `https://oeil.europarl.europa.eu/oeil/${uiLang.value || 'en'}/procedure-file?reference=${encodeURIComponent(p.label || '')}`
}

const sections = computed(() => {
  const a = act.value
  if (!a) return []
  return [
    { id: 'votes', label: t('legal_act.votes'), show: a.procedures?.length > 0 },
    { id: 'lobbyists', label: t('legal_act.lobbyists'), show: a.lobbyists?.total > 0, count: a.lobbyists?.total },
    { id: 'sanctions', label: t('legal_act.sanctions'), show: a.sanctions?.total > 0 || a.regimes?.length > 0, count: a.sanctions?.total || null },
    { id: 'petitions', label: t('legal_act.petitions'), show: a.petitions?.length > 0 },
    { id: 'related', label: t('legal_act.related'), show: related.value.length > 0 },
  ].filter((s) => s.show)
})

function go(id) {
  document.getElementById(id)?.scrollIntoView({ behavior: 'smooth', block: 'start' })
}

const shown = (key, rows) => (open.value[key] ? rows : rows.slice(0, SHOWN))

watch(celex, () => { if (celex.value) load() }, { immediate: true })
watch(uiLang, () => load())
</script>

<template>
  <main class="la" data-testid="legal-act-view">
    <p v-if="state === 'loading'" class="la-msg">{{ $t('app.loading') }}</p>
    <p v-else-if="state === 'notfound'" class="la-msg" data-testid="act-not-found">
      {{ $t('legal_act.not_found') }}
      <a :href="eurlexFallback" target="_blank" rel="noopener noreferrer">{{ $t('legal_act.read_on_eurlex') }}</a>
    </p>
    <p v-else-if="state === 'error'" class="la-msg">{{ $t('entity_page.load_failed') }}</p>
    <template v-else>
      <p class="la-eyebrow">{{ act.doc_type || $t('legal_act.eyebrow') }}</p>
      <h1 class="la-title" data-i18n-content data-testid="act-title">{{ act.title || act.celex }}</h1>
      <p class="la-sub">
        <span translate="no">{{ $t('legal_act.celex', { celex: act.celex }) }}</span>
        <template v-if="act.date_document"> · {{ act.date_document }}</template>
        <template v-if="act.in_force === 'true'"> · <span class="la-in-force">{{ $t('legal_act.in_force') }}</span></template>
        <template v-else-if="act.in_force === 'false'"> · {{ $t('legal_act.not_in_force') }}</template>
      </p>
      <p class="la-links">
        <a :href="act.eurlex_url" target="_blank" rel="noopener noreferrer" data-testid="act-eurlex">{{ $t('legal_act.read_on_eurlex') }}</a>
        <a v-if="act.eli" :href="act.eli" target="_blank" rel="noopener noreferrer" translate="no">{{ 'ELI' }}</a>
      </p>

      <SectionNav v-if="sections.length > 1" :sections="sections" @go="go" />

      <ProfileSection v-if="act.procedures?.length" section-id="votes" :title="$t('legal_act.votes')">
        <div v-for="p in act.procedures" :key="p.process_id" class="la-procedure">
          <p class="la-procedure-title">
            <a :href="procedureUrl(p)" target="_blank" rel="noopener noreferrer">{{ p.title || p.label }}</a>
            <span class="la-code" translate="no">{{ p.label }}</span>
          </p>
          <ul class="la-votes">
            <li v-for="v in p.votes" :key="v.vote_id"><VoteRow :vote="v" /></li>
          </ul>
          <p v-if="p.vote_total > p.votes.length" class="la-muted">{{ $t('legal_act.more_votes', { n: n(p.vote_total - p.votes.length) }) }}</p>
        </div>
      </ProfileSection>

      <ProfileSection v-if="act.lobbyists?.total" section-id="lobbyists" :title="$t('legal_act.lobbyists')">
        <p class="la-muted">{{ $t('legal_act.lobbyists_lede', { n: n(act.lobbyists.total) }) }}</p>
        <ul class="la-list" data-testid="act-lobbyists">
          <li v-for="l in shown('lobbyists', act.lobbyists.rows)" :key="l.id">
            <router-link :to="`/lobbyist/${encodeURIComponent(l.id)}`" translate="no">{{ l.name }}</router-link>
            <span v-if="l.country" class="la-muted">{{ l.country }}</span>
          </li>
        </ul>
        <button v-if="act.lobbyists.rows.length > SHOWN" type="button" class="la-more" @click="open.lobbyists = !open.lobbyists">
          {{ open.lobbyists ? $t('market.show_fewer') : $t('market.show_all', { n: n(act.lobbyists.rows.length) }) }}
        </button>
      </ProfileSection>

      <ProfileSection v-if="act.sanctions?.total || act.regimes?.length" section-id="sanctions" :title="$t('legal_act.sanctions')">
        <ul v-if="act.regimes?.length" class="la-list">
          <li v-for="g in act.regimes" :key="g.regime_id">
            {{ $t('legal_act.established_regime') }}
            <a :href="g.url" target="_blank" rel="noopener noreferrer" data-i18n-content>{{ g.title }}</a>
          </li>
        </ul>
        <template v-if="act.sanctions?.total">
          <p class="la-muted">{{ $t('legal_act.sanctions_lede', { n: n(act.sanctions.total) }) }}</p>
          <ul class="la-list" data-testid="act-sanctions">
            <li v-for="s in shown('sanctions', act.sanctions.rows)" :key="s.entity_id">
              <router-link :to="`/sanction/${encodeURIComponent(s.entity_id)}`" translate="no">{{ s.name }}</router-link>
              <span class="la-muted">{{ s.subject_type === 'person' ? $t('sanction.person') : $t('sanction.entity') }}</span>
            </li>
          </ul>
          <button v-if="act.sanctions.rows.length > SHOWN" type="button" class="la-more" @click="open.sanctions = !open.sanctions">
            {{ open.sanctions ? $t('market.show_fewer') : $t('market.show_all', { n: n(act.sanctions.rows.length) }) }}
          </button>
        </template>
      </ProfileSection>

      <ProfileSection v-if="act.petitions?.length" section-id="petitions" :title="$t('legal_act.petitions')">
        <ul class="la-list">
          <li v-for="p in act.petitions" :key="p.petition_id">
            <router-link :to="`/petitions/${encodeURIComponent(p.petition_id)}`" data-i18n-content>{{ p.title }}</router-link>
            <span class="la-muted">{{ p.decision === 'registration' ? $t('legal_act.registered_petition') : $t('legal_act.answered_petition') }}</span>
          </li>
        </ul>
      </ProfileSection>

      <ProfileSection v-if="related.length" section-id="related" :title="$t('legal_act.related')">
        <div v-for="r in related" :key="r.key" class="la-rel">
          <h3>{{ $t(`legal_act.rel.${r.key}`) }} <span class="la-muted">{{ n(r.total) }}</span></h3>
          <ul class="la-list">
            <li v-for="o in shown(r.key, r.rows)" :key="o.celex">
              <router-link :to="`/act/${encodeURIComponent(o.celex)}`" data-i18n-content>{{ o.title || o.celex }}</router-link>
              <span class="la-muted" translate="no">{{ o.celex }}</span>
              <span v-if="o.date" class="la-muted">{{ o.date }}</span>
            </li>
          </ul>
          <button v-if="r.rows.length > SHOWN" type="button" class="la-more" @click="open[r.key] = !open[r.key]">
            {{ open[r.key] ? $t('market.show_fewer') : $t('market.show_all', { n: n(r.rows.length) }) }}
          </button>
        </div>
      </ProfileSection>
    </template>
  </main>
</template>

<style scoped>
.la { max-width: 60rem; margin: 0 auto; padding: 1.25rem 1rem 4rem; }
.la-msg { color: var(--muted); padding: 2rem 0; }
.la-msg a { color: var(--accent); margin-left: 0.4rem; }
.la-eyebrow { text-transform: uppercase; letter-spacing: 0.08em; font-size: 0.72rem; color: var(--muted); margin: 0 0 0.2rem; }
.la-title { font-size: 1.45rem; line-height: 1.3; margin: 0; overflow-wrap: anywhere; }
.la-sub { margin: 0.45rem 0 0; color: var(--muted); font-size: 0.88rem; }
.la-in-force { color: var(--positive, #2d7a3e); font-weight: 600; }
.la-links { display: flex; gap: 1rem; margin: 0.5rem 0 1rem; font-size: 0.88rem; }
.la-links a, .la-list a, .la-procedure-title a { color: var(--accent); text-decoration: none; }
.la-procedure { margin: 0 0 1.25rem; }
.la-procedure-title { margin: 0 0 0.35rem; font-weight: 600; display: flex; flex-wrap: wrap; gap: 0.3rem 0.6rem; align-items: baseline; }
.la-votes { list-style: none; margin: 0; padding: 0; }
.la-code { font-size: 0.72rem; font-weight: 400; padding: 0 0.3rem; border: 1px solid var(--border); border-radius: 0.25rem; color: var(--muted); }
.la-list { list-style: none; margin: 0; padding: 0; }
.la-list li { padding: 0.3rem 0; display: flex; flex-wrap: wrap; gap: 0.2rem 0.6rem; align-items: baseline; border-bottom: 1px solid var(--border); }
.la-muted { color: var(--muted); font-size: 0.84rem; }
.la-rel { margin: 0 0 1.1rem; }
.la-rel h3 { font-size: 0.95rem; margin: 0 0 0.35rem; }
.la-more { margin: 0.6rem 0 0; font: inherit; font-size: 0.82rem; padding: 0.3rem 0.8rem; border: 1px solid var(--border); border-radius: var(--radius); background: none; color: var(--text); cursor: pointer; }
</style>
