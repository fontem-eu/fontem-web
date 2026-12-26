<script setup>
/**
 * A company's entries in the EU Transparency Register, from fontem-api
 * GET /companies/:id/lobbying: one card per registration filed by any of
 * the company's records, with what it declares (category, spend band,
 * people, Parliament passes, interests, its goals in the reader's language)
 * and the legislative files it follows. A legal act links to its page here,
 * a procedure to its file at the Parliament's Legislative Observatory, and
 * the whole entry to the lobbyist page.
 *
 * A company with no entry emits a count of 0 and its section leaves the page.
 */
import { ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { getCompanyLobbying } from '../../api/companies.js'
import { registerTerm, spendBand } from '../../utils/transparencyRegister.js'

const props = defineProps({
  gmrId: { type: String, required: true },
})

const emit = defineEmits(['count'])

/** Files listed per kind before "show all". */
const PREVIEW = 6

const { t, te, locale } = useI18n()

const state = ref('loading')
const registrations = ref([])
const sources = ref([])
// Per entry (disclosure_id): every file shown; the goals as written.
const allFiles = ref({})
const original = ref({})
let ask = 0

async function load() {
  const mine = ++ask
  state.value = 'loading'
  registrations.value = []
  sources.value = []
  allFiles.value = {}
  original.value = {}
  try {
    const got = await getCompanyLobbying(props.gmrId)
    if (mine !== ask) return
    registrations.value = got.registrations
    sources.value = got.sources
    state.value = 'ready'
    emit('count', got.registrations.length)
  } catch (err) {
    if (mine !== ask) return
    state.value = err?.status === 404 ? 'empty' : 'error'
    emit('count', 0)
  }
}
watch(() => props.gmrId, load, { immediate: true })

const term = (kind, value) => registerTerm({ t, te }, kind, value)

/** A country or a language named in the reader's language by its code. */
function displayName(type, code) {
  if (!code) return null
  try {
    return new Intl.DisplayNames([locale.value], { type }).of(code)
  } catch {
    return null
  }
}

/** A day as the reader writes it; one the browser cannot read, as written. */
function fmtDate(value) {
  try {
    return new Intl.DateTimeFormat(locale.value, { dateStyle: 'medium', timeZone: 'UTC' })
      .format(new Date(`${String(value).slice(0, 10)}T00:00:00Z`))
  } catch {
    return value
  }
}

const fmtNumber = (n) => new Intl.NumberFormat(locale.value, { maximumFractionDigits: 2 }).format(n)

const place = (r) => [r.city, displayName('region', r.country_code) || r.country].filter(Boolean).join(', ')

/** Where the summary is not in the reader's language, the one it is in. */
const summaryLang = (r) => (r.goals_summary_lang === locale.value
  ? null : displayName('language', r.goals_summary_lang))

/** The declared figures, each skipped when the register gives none. */
function facts(r) {
  return [
    { key: 'spend', label: t('lobbyist.declared_spend'), value: spendBand(r.declared_spend) },
    { key: 'fte', label: t('lobbyist.members_fte'), value: r.members_fte == null ? null : fmtNumber(r.members_fte) },
    { key: 'persons', label: t('company_lobbying.persons'), value: r.persons_involved == null ? null : fmtNumber(r.persons_involved) },
    { key: 'passes', label: t('company_lobbying.ep_passes'), value: r.ep_passes == null ? null : fmtNumber(r.ep_passes) },
  ].filter((f) => f.value)
}

const acts = (r) => r.follows.legal_acts.items
const procedures = (r) => r.follows.procedures.items
const actTotal = (r) => r.follows.legal_acts.total
const procedureTotal = (r) => r.follows.procedures.total
/** A procedure by its title, or else its number. */
const procedureTitle = (p) => p.title || p.label
const follows = (r) => acts(r).length + procedures(r).length > 0

/** A list's files to show: the first few, all once asked. */
const shown = (r, rows) => (allFiles.value[r.disclosure_id] ? rows : rows.slice(0, PREVIEW))
const hasMore = (r) => Math.max(acts(r).length, procedures(r).length) > PREVIEW
function toggleFiles(r) {
  allFiles.value = { ...allFiles.value, [r.disclosure_id]: !allFiles.value[r.disclosure_id] }
}

const showsOriginal = (r) => r.goals_translated && original.value[r.disclosure_id]
function toggleOriginal(r) {
  original.value = { ...original.value, [r.disclosure_id]: !original.value[r.disclosure_id] }
}
</script>

<template>
  <div class="lob" data-testid="company-lobbying">
    <p v-if="state === 'loading'" class="lob-muted">{{ $t('app.loading') }}</p>
    <p v-else-if="state === 'error'" class="lob-muted" data-testid="company-lobbying-error">{{ $t('company_lobbying.load_error') }}</p>

    <template v-else-if="state === 'ready' && registrations.length">
      <p class="lob-lead">{{ $t('company_lobbying.lead') }}</p>

      <article
        v-for="r in registrations"
        :key="r.disclosure_id"
        class="lob-card"
        data-testid="company-lobbying-card"
      >
        <h3 class="lob-name">
          <router-link :to="r.page" data-testid="company-lobbying-name">{{ r.name || r.disclosure_id }}</router-link>
          <span v-if="r.acronym" class="lob-acronym">({{ r.acronym }})</span>
        </h3>
        <p class="lob-meta">
          <span v-if="r.category" class="lob-chip" data-testid="company-lobbying-category">{{ term('category_values', r.category) }}</span>
          <span v-if="r.active === false" class="lob-chip">{{ $t('ticker_card.inactive') }}</span>
          <span v-if="r.registered_on" data-testid="company-lobbying-since">{{ $t('company_lobbying.since', { date: fmtDate(r.registered_on) }) }}</span>
          <span v-if="place(r)">{{ place(r) }}</span>
        </p>

        <dl v-if="facts(r).length" class="lob-facts">
          <template v-for="f in facts(r)" :key="f.key">
            <dt>{{ f.label }}</dt>
            <dd :data-testid="`company-lobbying-${f.key}`">{{ f.value }}</dd>
          </template>
        </dl>

        <ul v-if="r.interests?.length" class="lob-interests" :aria-label="$t('lobbyist.interests')" data-testid="company-lobbying-interests">
          <li v-for="i in r.interests" :key="i">{{ term('interest_values', i) }}</li>
        </ul>

        <div v-if="r.goals_summary" class="lob-summary" data-testid="company-lobbying-summary">
          <p class="lob-summary-text" :lang="r.goals_summary_lang">{{ r.goals_summary }}</p>
          <p class="lob-note">
            {{ $t('lobbyist.machine_summary') }}
            <span v-if="summaryLang(r)" data-testid="company-lobbying-summary-lang">{{ $t('lobbyist.summary_lang', { lang: summaryLang(r) }) }}</span>
          </p>
        </div>

        <details v-if="r.goals" class="lob-goals" data-testid="company-lobbying-goals">
          <summary>{{ $t('lobbyist.goals') }}</summary>
          <p v-if="showsOriginal(r)" class="lob-prose" :lang="r.goals_lang" data-testid="company-lobbying-goals-original">{{ r.goals_original }}</p>
          <p v-else class="lob-prose" data-testid="company-lobbying-goals-text">{{ r.goals }}</p>
          <p v-if="r.goals_translated" class="lob-note" data-testid="company-lobbying-goals-note">
            {{ $t('lobbyist.machine_translated', { lang: r.goals_lang?.toUpperCase() }) }}
            <button
              type="button"
              class="lob-toggle"
              data-testid="company-lobbying-goals-toggle"
              @click="toggleOriginal(r)"
            >{{ showsOriginal(r) ? $t('lobbyist.hide_original') : $t('lobbyist.show_original') }}</button>
          </p>
        </details>

        <div v-if="follows(r)" class="lob-files" data-testid="company-lobbying-files">
          <h4>{{ $t('company_lobbying.follows') }}</h4>
          <p class="lob-note">{{ $t('company_lobbying.follows_lead') }}</p>
          <template v-if="acts(r).length">
            <p class="lob-kind">
              {{ $t('company_lobbying.legal_acts') }}
              <span v-if="actTotal(r) > acts(r).length" class="lob-count">{{ $t('company_lobbying.in_all', { n: fmtNumber(actTotal(r)) }) }}</span>
            </p>
            <ul class="lob-list">
              <li v-for="a in shown(r, acts(r))" :key="a.celex" data-testid="company-lobbying-act">
                <router-link :to="`/act/${encodeURIComponent(a.celex)}`">{{ a.title || a.celex }}</router-link>
                <span class="lob-code" translate="no">{{ a.celex }}</span>
              </li>
            </ul>
          </template>
          <template v-if="procedures(r).length">
            <p class="lob-kind">
              {{ $t('company_lobbying.procedures') }}
              <span v-if="procedureTotal(r) > procedures(r).length" class="lob-count">{{ $t('company_lobbying.in_all', { n: fmtNumber(procedureTotal(r)) }) }}</span>
            </p>
            <ul class="lob-list">
              <li v-for="p in shown(r, procedures(r))" :key="p.process_id" data-testid="company-lobbying-procedure">
                <a v-if="p.url" :href="p.url" target="_blank" rel="noopener noreferrer">{{ procedureTitle(p) }}</a>
                <span v-else>{{ procedureTitle(p) }}</span>
                <span v-if="p.label" class="lob-code" translate="no">{{ p.label }}</span>
              </li>
            </ul>
          </template>
          <button
            v-if="hasMore(r)"
            type="button"
            class="lob-toggle"
            data-testid="company-lobbying-files-all"
            @click="toggleFiles(r)"
          >{{ allFiles[r.disclosure_id] ? $t('company_lobbying.show_fewer') : $t('company_lobbying.show_all', { n: fmtNumber(acts(r).length + procedures(r).length) }) }}</button>
        </div>

        <p class="lob-links">
          <router-link :to="r.page" data-testid="company-lobbying-entry">{{ $t('company_lobbying.full_entry') }}</router-link>
          <a
            v-if="r.register_url"
            :href="r.register_url"
            target="_blank"
            rel="noopener noreferrer nofollow"
            data-testid="company-lobbying-register"
          >{{ $t('lobbyist.register_entry') }}</a>
          <a
            v-if="r.website"
            :href="r.website"
            target="_blank"
            rel="noopener noreferrer nofollow"
          >{{ $t('lobbyist.website') }}</a>
        </p>
      </article>

      <p v-if="sources.length" class="lob-sources" data-testid="company-lobbying-sources">
        {{ $t('ownership.sources') }}
        <template v-for="(src, i) in sources" :key="src.url || src.name">
          <a v-if="src.url" :href="src.url" target="_blank" rel="noopener noreferrer">{{ src.name }}</a>
          <span v-else>{{ src.name }}</span><span v-if="i < sources.length - 1">; </span>
        </template>
      </p>
    </template>
  </div>
</template>

<style scoped>
.lob { padding: 4px 0 16px; }
.lob-muted { color: var(--muted); }
.lob-lead { margin: 0 0 12px; font-size: .85rem; color: var(--muted); }
.lob-card { margin: 0 0 16px; padding: 14px 16px; border: 1px solid var(--border); border-radius: var(--radius); background: var(--surface); }
.lob-name { font-size: 1.05rem; margin: 0 0 4px; line-height: 1.3; }
.lob-name a, .lob-list a, .lob-links a, .lob-sources a { color: var(--accent); }
.lob-acronym { color: var(--muted); font-weight: 400; margin-left: .3rem; }
.lob-meta { margin: 0 0 10px; font-size: .82rem; color: var(--muted); display: flex; flex-wrap: wrap; align-items: center; gap: .3rem .8rem; }
.lob-chip { display: inline-block; font-size: .74rem; padding: 1px 7px; border-radius: var(--radius-sm); background: color-mix(in srgb, var(--border) 60%, transparent); color: var(--text); }
.lob-facts { display: grid; grid-template-columns: max-content 1fr; gap: .3rem 1.1rem; margin: 0 0 10px; font-size: .9rem; }
.lob-facts dt { color: var(--muted); font-size: .82rem; }
.lob-facts dd { margin: 0; font-variant-numeric: tabular-nums; }
.lob-interests { list-style: none; margin: 0 0 10px; padding: 0; display: flex; flex-wrap: wrap; gap: .3rem; }
.lob-interests li { padding: .1rem .5rem; border-radius: var(--radius-sm); background: color-mix(in srgb, var(--border) 60%, transparent); color: var(--text); font-size: .8rem; }
.lob-summary { margin: 0 0 8px; }
.lob-summary-text { margin: 0; line-height: 1.5; }
.lob-note { margin: .3rem 0 0; color: var(--muted); font-size: .78rem; }
.lob-goals { margin: 0 0 8px; font-size: .9rem; }
.lob-goals summary { cursor: pointer; color: var(--accent); font-size: .85rem; }
.lob-prose { margin: .4rem 0 0; white-space: pre-wrap; }
.lob-toggle { margin-left: .4rem; padding: 0; border: 0; background: none; color: var(--accent); font: inherit; cursor: pointer; text-decoration: underline; }
.lob-files { margin: 10px 0 0; }
.lob-files h4 { font-size: .92rem; margin: 0; }
.lob-files > .lob-toggle { margin: 4px 0 0; font-size: .85rem; text-decoration: none; }
.lob-kind { margin: 8px 0 2px; font-size: .8rem; font-weight: 600; color: var(--muted); }
.lob-count { font-weight: 400; margin-left: .3rem; }
.lob-list { margin: 0; padding: 0 0 0 1.1rem; font-size: .88rem; }
.lob-list li { padding: 2px 0; }
.lob-code { margin-left: .4rem; font-size: .75rem; color: var(--muted); white-space: nowrap; }
.lob-links { display: flex; flex-wrap: wrap; gap: .4rem 1.2rem; margin: 12px 0 0; font-size: .88rem; }
.lob-sources { font-size: .8rem; color: var(--muted); margin: 0; }
@media (max-width: 640px) {
  .lob-card { padding: 12px; }
  .lob-facts { grid-template-columns: 1fr; gap: .1rem; }
  .lob-facts dd { margin-bottom: .3rem; }
}
</style>
