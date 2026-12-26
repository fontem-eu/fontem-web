<script setup>
/**
 * A politician: who they are and which group and party they belong to, what
 * they said in the European Parliament, the debates they took part in, how
 * they voted, and how what they said fared when Dargle checked it against the
 * data (supported, not supported, or undecided), each check one click away.
 *
 * Everything here is the Parliament's public record. Their life outside it
 * is not: the API holds no birth date, address or contact, and this page
 * has nowhere to show one.
 */
import { computed, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { useI18n } from 'vue-i18n'
import {
  getPolitician, getPoliticianDebates, getPoliticianSpeeches, getPoliticianVotes,
} from '../api/parliament.js'
import { getPoliticianChecks } from '../api/parliamentChecks.js'
import { useLang } from '../composables/useLang.js'
import { usePagedList } from '../composables/usePagedList.js'
import DebateRow from '../components/parliament/DebateRow.vue'
import PagedList from '../components/parliament/PagedList.vue'
import PoliticianIdentity from '../components/parliament/PoliticianIdentity.vue'
import SpeechText from '../components/parliament/SpeechText.vue'
import VoteRow from '../components/parliament/VoteRow.vue'
import { dayLabel } from '../components/parliament/groups.js'

const route = useRoute()
const router = useRouter()
const { t, locale } = useI18n()
const { lang } = useLang()

const id = computed(() => String(route.params.id))
const state = ref('loading')
const person = ref(null)
const counts = ref({})
/** Votes on amendments too: nine in ten, so off until asked for. */
const everyVote = ref(false)

const speeches = usePagedList((offset) => getPoliticianSpeeches(id.value, { offset }))
const debates = usePagedList((offset) => getPoliticianDebates(id.value, { offset }))
const votes = usePagedList((offset) => getPoliticianVotes(id.value, { offset, final: !everyVote.value }))
const checks = usePagedList((offset) => getPoliticianChecks(id.value, { offset }))
const LISTS = { speeches, debates, votes, checks }
/** Their checked claims by colour (community-api src/parliament_checks). */
const NO_CHECKS = { true: 0, false: 0, undecided: 0, checked: 0 }
const checkCounts = ref(NO_CHECKS)

async function loadCheckCounts(mine) {
  checkCounts.value = NO_CHECKS
  try {
    const body = await getPoliticianChecks(mine, { limit: 1 })
    if (mine === id.value) checkCounts.value = { ...NO_CHECKS, ...body.counts }
  } catch {
    // The checks are extra: the page reads the same without them.
  }
}

// The tab is in the URL, so a voting record can be linked to.
const tab = computed(() => (Object.hasOwn(LISTS, route.query.tab) ? route.query.tab : 'speeches'))
const setTab = (key) => router.replace({ query: { ...route.query, tab: key === 'speeches' ? undefined : key } })

/** The lists this page has loaded for who it shows: each on first sight. */
let loaded = new Set()
function show(key) {
  if (loaded.has(key)) return
  loaded.add(key)
  LISTS[key].reset()
}

async function load() {
  const mine = id.value
  state.value = 'loading'
  loaded = new Set()
  try {
    const body = await getPolitician(mine)
    if (mine !== id.value) return
    person.value = body.politician
    counts.value = body.counts || {}
    state.value = 'ready'
    document.title = `${body.politician.name} | Dargle`
    show(tab.value)
    loadCheckCounts(mine)
  } catch (err) {
    if (mine === id.value) state.value = err?.status === 404 || err?.status === 422 ? 'notfound' : 'error'
  }
}
// Another politician, or the same in another language: titles are the API's.
watch([id, lang], load, { immediate: true })
watch(tab, (key) => { if (state.value === 'ready') show(key) })
watch(everyVote, () => votes.reset())

const number = (n) => new Intl.NumberFormat(locale.value).format(n || 0)
const status = computed(() => {
  if (!person.value?.is_member) return ''
  return t(person.value.in_office ? 'parliament.member' : 'parliament.former_member')
})

const SIDES = ['for', 'against', 'abstention']
const final = computed(() => counts.value.final_votes || {})
const finalTotal = computed(() => SIDES.reduce((sum, side) => sum + (final.value[side] || 0), 0))
const share = (side) => `${(100 * (final.value[side] || 0)) / (finalTotal.value || 1)}%`

/** What they belonged to before, newest first, without the present ones. */
const earlier = computed(() => [...(person.value?.parties || []), ...(person.value?.groups || [])]
  .filter((m) => m.end_date)
  .sort((a, b) => b.end_date.localeCompare(a.end_date)))

const TONES = ['true', 'false', 'undecided']
const checkShare = (tone) => `${(100 * checkCounts.value[tone]) / (checkCounts.value.checked || 1)}%`

const tabs = computed(() => [
  { key: 'speeches', label: t('parliament.speeches'), count: counts.value.speeches },
  { key: 'debates', label: t('parliament.debates'), count: counts.value.debates },
  { key: 'votes', label: t('parliament.votes'), count: null },
  ...(checkCounts.value.checked || tab.value === 'checks'
    ? [{ key: 'checks', label: t('parliament.checks.tab'), count: checkCounts.value.checked }] : []),
])
</script>

<template>
  <main class="pv" data-testid="politician-view">
    <p v-if="state === 'loading'" class="pv-note">{{ t('app.loading') }}</p>
    <p v-else-if="state !== 'ready'" class="pv-note" data-testid="politician-missing">
      {{ t(state === 'notfound' ? 'parliament.not_found' : 'parliament.load_error') }}
    </p>

    <template v-else>
      <header class="pv-head">
        <!-- Not over a guest of the Parliament, a survivor or a student. -->
        <p v-if="person.public_office !== false" class="pv-eyebrow" data-testid="politician-eyebrow">{{ t('parliament.politician') }}</p>
        <PoliticianIdentity :person="person" size="page" name-tag="h1" />
        <p class="pv-note" data-testid="politician-status">
          <template v-if="status">{{ status }}. </template>{{ t('parliament.source_note') }}
          <a v-if="person.source_url" :href="person.source_url" target="_blank" rel="noopener noreferrer">{{ t('parliament.official_page') }}</a>
        </p>
        <details v-if="earlier.length" class="pv-earlier" data-testid="politician-earlier">
          <summary>{{ t('parliament.earlier') }}</summary>
          <ul>
            <li v-for="m in earlier" :key="`${m.code}-${m.start_date}`">
              <span translate="no">{{ m.name || m.code }}</span>
              <span class="pv-when">{{ dayLabel(m.start_date, locale) }} – {{ dayLabel(m.end_date, locale) }}</span>
            </li>
          </ul>
        </details>
      </header>

      <section v-if="finalTotal" class="pv-votes" data-testid="politician-tally" :aria-label="t('parliament.votes')">
        <div class="pv-bar" aria-hidden="true">
          <span v-for="side in SIDES" :key="side" :class="`pv-bar-${side}`" :style="{ width: share(side) }" />
        </div>
        <p class="pv-legend">
          <span v-for="side in SIDES" :key="side">
            <span class="pv-key" :class="`pv-bar-${side}`" aria-hidden="true" />
            {{ t(`parliament.position.${side}`) }}: <strong>{{ number(final[side]) }}</strong>
          </span>
        </p>
      </section>

      <section v-if="checkCounts.checked" class="pv-checks" data-testid="politician-checks" :aria-label="t('parliament.checks.title')">
        <h2 class="pv-checks-title">{{ t('parliament.checks.title') }}</h2>
        <div class="pv-bar" aria-hidden="true">
          <span v-for="tone in TONES" :key="tone" :class="`pv-tone-${tone}`" :style="{ width: checkShare(tone) }" />
        </div>
        <p class="pv-legend">
          <span v-for="tone in TONES" :key="tone" :data-testid="`politician-checks-${tone}`">
            <span class="pv-key" :class="`pv-tone-${tone}`" aria-hidden="true" />
            {{ t(`parliament.checks.tone.${tone}`) }}: <strong>{{ number(checkCounts[tone]) }}</strong>
          </span>
        </p>
        <p class="pv-note">{{ t('parliament.checks.note') }}</p>
      </section>

      <div class="pv-tabs" role="tablist" :aria-label="person.name">
        <button
          v-for="x in tabs"
          :id="`pv-tab-${x.key}`"
          :key="x.key"
          type="button"
          role="tab"
          class="pv-tab"
          :aria-selected="tab === x.key"
          aria-controls="pv-panel"
          :data-testid="`politician-tab-${x.key}`"
          @click="setTab(x.key)"
        >{{ x.label }}<span v-if="x.count != null" class="pv-count">{{ number(x.count) }}</span></button>
      </div>

      <section id="pv-panel" role="tabpanel" :aria-labelledby="`pv-tab-${tab}`">
        <PagedList v-if="tab === 'speeches'" v-slot="{ item }" :list="speeches" name="speeches">
          <div class="pv-speech" data-testid="politician-speech">
            <p class="pv-speech-head">
              <router-link v-if="item.debate" :to="`/debates/${encodeURIComponent(item.debate.debate_id)}`">{{ item.debate.title }}</router-link>
              <span class="pv-when">{{ dayLabel(item.date, locale) }}<template v-if="item.kind !== 'speech'"> · {{ t(`parliament.kind.${item.kind}`) }}</template></span>
            </p>
            <SpeechText :speech="item" />
          </div>
        </PagedList>
        <PagedList v-else-if="tab === 'checks'" v-slot="{ item }" :list="checks" name="checks">
          <div class="pv-check" data-testid="politician-check">
            <p class="pv-check-head">
              <span class="pv-verdict" :class="`pv-soft-${item.tone}`">{{ t(`parliament.checks.verdict.${item.verdict}`) }}</span>
              <router-link :to="`/debates/${encodeURIComponent(item.debate_id)}`">{{ dayLabel(item.date, locale) }}</router-link>
            </p>
            <p class="pv-check-claim" lang="en">{{ item.claim }}</p>
            <blockquote v-if="item.quote" class="pv-check-quote">{{ item.quote }}</blockquote>
            <p v-if="item.summary" class="pv-check-summary" lang="en">{{ item.summary }}</p>
            <router-link v-if="item.answer_id" class="pv-check-how" :to="`/answers/${encodeURIComponent(item.answer_id)}`">{{ t('parliament.checks.how') }}</router-link>
          </div>
        </PagedList>
        <PagedList v-else-if="tab === 'debates'" v-slot="{ item }" :list="debates" name="debates">
          <DebateRow :debate="item" />
        </PagedList>
        <template v-else>
          <p class="pv-note">{{ t('parliament.votes_note') }}</p>
          <label class="pv-every">
            <input v-model="everyVote" type="checkbox" data-testid="politician-every-vote">
            {{ t('parliament.every_vote') }}
          </label>
          <PagedList v-slot="{ item }" :list="votes" name="votes">
            <VoteRow :vote="item" />
          </PagedList>
        </template>
      </section>
    </template>
  </main>
</template>

<style scoped>
.pv { max-width: 860px; margin: 0 auto; padding: 1.5rem 1rem 3rem; }
.pv-head { margin-bottom: 1.25rem; }
.pv-eyebrow { margin: 0 0 0.6rem; font-size: 0.75rem; letter-spacing: 0.06em; text-transform: uppercase; color: var(--muted); }
.pv-note { margin: 0.8rem 0; font-size: 0.88rem; color: var(--muted); }
.pv-note a { color: var(--accent); }
.pv-earlier { font-size: 0.88rem; }
.pv-earlier summary { cursor: pointer; color: var(--accent); }
.pv-earlier ul { list-style: none; margin: 0.5rem 0 0; padding: 0; display: grid; gap: 0.3rem; }
.pv-earlier li { display: flex; flex-wrap: wrap; gap: 0 0.7rem; }
.pv-when { color: var(--muted); font-size: 0.83rem; }
.pv-votes { margin: 0 0 1.5rem; }
.pv-bar { display: flex; height: 0.75rem; border-radius: var(--radius-sm); overflow: hidden; background: var(--border); }
.pv-bar-for { background: #3f9a55; }
.pv-bar-against { background: #c34848; }
.pv-bar-abstention { background: #a3a6aa; }
.pv-legend { display: flex; flex-wrap: wrap; gap: 0.2rem 1.2rem; margin: 0.5rem 0 0; font-size: 0.88rem; }
.pv-key { display: inline-block; width: 0.65rem; height: 0.65rem; border-radius: 2px; margin-inline-end: 0.2rem; }
.pv-tabs { display: flex; gap: 0.25rem; margin-bottom: 1rem; border-bottom: 1px solid var(--border); overflow-x: auto; }
.pv-tab {
  flex: none; padding: 0.6rem 0.8rem; background: none; border: 0; border-bottom: 3px solid transparent;
  font: inherit; color: var(--muted); cursor: pointer;
}
.pv-tab[aria-selected='true'] { color: var(--text); font-weight: 600; border-bottom-color: var(--accent); }
.pv-tab:focus-visible { outline: 2px solid var(--accent); outline-offset: -2px; }
.pv-count { margin-inline-start: 0.4rem; font-size: 0.8rem; font-weight: 400; color: var(--muted); }
.pv-speech { border: 1px solid var(--border); border-radius: var(--radius); padding: 0.9rem 1rem; background: var(--surface); }
.pv-speech-head { display: flex; flex-direction: column; gap: 0.15rem; margin: 0 0 0.6rem; }
.pv-speech-head a { font-weight: 600; color: var(--text); text-decoration: none; }
.pv-speech-head a:hover { color: var(--accent); text-decoration: underline; }
.pv-checks { margin: 0 0 1.5rem; }
.pv-checks-title { margin: 0 0 0.5rem; font-size: 1rem; }
.pv-tone-true { background: #3f9a55; }
.pv-tone-false { background: #c34848; }
.pv-tone-undecided { background: #8c8f94; }
.pv-soft-true { background: rgba(63, 154, 85, 0.2); }
.pv-soft-false { background: rgba(195, 72, 72, 0.2); }
.pv-soft-undecided { background: rgba(140, 143, 148, 0.22); }
.pv-check { border: 1px solid var(--border); border-radius: var(--radius); padding: 0.8rem 1rem; background: var(--surface); }
.pv-check-head { display: flex; flex-wrap: wrap; gap: 0.3rem 0.8rem; align-items: baseline; margin: 0 0 0.4rem; font-size: 0.85rem; }
.pv-check-head a { color: var(--muted); }
.pv-verdict { padding: 0 0.45rem; border-radius: 4px; font-weight: 600; font-size: 0.8rem; }
.pv-check-claim { margin: 0 0 0.35rem; font-weight: 600; }
.pv-check-quote { margin: 0 0 0.35rem; padding-inline-start: 0.7rem; border-inline-start: 3px solid var(--border); font-style: italic; color: var(--muted); }
.pv-check-summary { margin: 0 0 0.35rem; font-size: 0.88rem; }
.pv-check-how { font-size: 0.85rem; color: var(--accent); }
.pv-every { display: inline-flex; gap: 0.5rem; align-items: center; margin-bottom: 0.5rem; font-size: 0.88rem; cursor: pointer; }
</style>
