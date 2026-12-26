<script setup>
/**
 * One debate: what it was about, who spoke by political group, the votes and
 * laws that came of it, and what was said, in order, with the claims Dargle
 * fact-checked marked in the speeches.
 */
import { computed, ref, watch } from 'vue'
import { useRoute } from 'vue-router'
import { useI18n } from 'vue-i18n'
import { getDebate, getDebateSpeeches } from '../api/parliament.js'
import { getDebateChecks } from '../api/parliamentChecks.js'
import { useLang } from '../composables/useLang.js'
import { usePagedList } from '../composables/usePagedList.js'
import PagedList from '../components/parliament/PagedList.vue'
import PoliticianIdentity from '../components/parliament/PoliticianIdentity.vue'
import SpeechText from '../components/parliament/SpeechText.vue'
import VoteRow from '../components/parliament/VoteRow.vue'
import { dayLabel, groupColour } from '../components/parliament/groups.js'

const route = useRoute()
const { t, locale } = useI18n()
const { lang } = useLang()
const id = computed(() => String(route.params.id))
const state = ref('loading')
const found = ref(null)
const speeches = usePagedList((offset) => getDebateSpeeches(id.value, { offset }))
/** The fact checks of the debate's speeches, by speech. */
const checks = ref({})

async function loadChecks(mine) {
  checks.value = {}
  try {
    const { results = [] } = await getDebateChecks(mine)
    if (mine !== id.value) return
    const bySpeech = {}
    for (const c of results) (bySpeech[c.speech_id] ||= []).push(c)
    checks.value = bySpeech
  } catch {
    // The checks are extra: the debate reads the same without them.
  }
}

async function load() {
  const mine = id.value
  state.value = 'loading'
  try {
    const body = await getDebate(mine)
    if (mine !== id.value) return
    found.value = body
    state.value = 'ready'
    document.title = `${body.debate.title} | Dargle`
    speeches.reset()
    loadChecks(mine)
  } catch (err) {
    if (mine === id.value) state.value = err?.status === 404 || err?.status === 422 ? 'notfound' : 'error'
  }
}
watch([id, lang], load, { immediate: true })

const number = (n) => new Intl.NumberFormat(locale.value).format(n || 0)
const groups = computed(() => found.value?.groups || [])
const most = computed(() => Math.max(1, ...groups.value.map((g) => g.speakers)))
const TONES = ['true', 'false', 'undecided']
const checked = computed(() => Object.values(checks.value).flat())
const tally = computed(() => TONES.map((tone) => ({
  tone, n: checked.value.filter((c) => c.tone === tone).length,
})))
</script>

<template>
  <main class="de" data-testid="debate-view">
    <p v-if="state === 'loading'" class="de-note">{{ t('app.loading') }}</p>
    <p v-else-if="state !== 'ready'" class="de-note" data-testid="debate-missing">
      {{ t(state === 'notfound' ? 'parliament.not_found' : 'parliament.load_error') }}
    </p>

    <template v-else>
      <p class="de-back"><router-link to="/debates">{{ t('parliament.all_debates') }}</router-link></p>
      <h1 data-testid="debate-title">{{ found.debate.title }}</h1>
      <p class="de-facts">
        <span>{{ dayLabel(found.debate.date, locale) }}</span>
        <span>{{ t('parliament.n_speakers', { n: number(found.debate.speakers) }) }}</span>
        <span>{{ t('parliament.n_speeches', { n: number(found.debate.speeches) }) }}</span>
        <span v-for="p in found.procedures" :key="p.process_id" translate="no">{{ p.label }}</span>
        <a v-if="found.debate.report_url" :href="found.debate.report_url" target="_blank" rel="noopener noreferrer">{{ t('parliament.official_report') }}</a>
      </p>

      <section v-if="groups.length" class="de-section">
        <h2>{{ t('parliament.who_spoke') }}</h2>
        <ul class="de-groups" data-testid="debate-groups">
          <li v-for="g in groups" :key="g.group || 'none'">
            <span class="de-group" :translate="g.group ? 'no' : undefined">{{ g.group || t('parliament.no_group') }}</span>
            <span class="de-track" aria-hidden="true"><span class="de-fill" :style="{ width: `${(100 * g.speakers) / most}%`, background: groupColour(g.group) }" /></span>
            <span class="de-n">{{ number(g.speakers) }}</span>
          </li>
        </ul>
      </section>

      <section v-if="found.laws.length" class="de-section" data-testid="debate-laws">
        <h2>{{ t('parliament.laws') }}</h2>
        <ul class="de-laws">
          <li v-for="law in found.laws" :key="law.celex">
            <a :href="law.url" target="_blank" rel="noopener noreferrer">{{ law.title || law.celex }}</a>
          </li>
        </ul>
      </section>

      <section v-if="found.votes.length" class="de-section" data-testid="debate-votes">
        <h2>{{ t('parliament.final_votes') }}</h2>
        <ul class="de-votes">
          <li v-for="v in found.votes" :key="v.vote_id"><VoteRow :vote="v" /></li>
        </ul>
      </section>

      <section class="de-section">
        <h2>{{ t('parliament.what_was_said') }}</h2>
        <p v-if="checked.length" class="de-checks" data-testid="debate-checks">
          <span>{{ t('parliament.checks.in_debate', { n: number(checked.length) }) }}</span>
          <span v-for="x in tally" :key="x.tone" class="de-tally">
            <span class="de-dot" :class="`de-dot--${x.tone}`" aria-hidden="true" />{{ t(`parliament.checks.tone.${x.tone}`) }}: {{ number(x.n) }}
          </span>
        </p>
        <PagedList v-slot="{ item }" :list="speeches" name="speeches">
          <div class="de-speech" data-testid="debate-speech">
            <router-link class="de-speaker" :to="`/politician/${encodeURIComponent(item.speaker.person_id)}`">
              <PoliticianIdentity :person="item.speaker" />
            </router-link>
            <p v-if="item.kind !== 'speech'" class="de-kind">{{ t(`parliament.kind.${item.kind}`) }}</p>
            <SpeechText :speech="item" :checks="checks[item.speech_id] || []" />
          </div>
        </PagedList>
      </section>
    </template>
  </main>
</template>

<style scoped>
.de { max-width: 860px; margin: 0 auto; padding: 1.5rem 1rem 3rem; }
.de h1 { margin: 0 0 0.5rem; font-size: 1.6rem; line-height: 1.25; overflow-wrap: anywhere; }
.de h2 { margin: 0 0 0.7rem; font-size: 1.15rem; }
.de-back { margin: 0 0 0.75rem; font-size: 0.88rem; }
.de-back a, .de-facts a, .de-laws a { color: var(--accent); }
.de-note { color: var(--muted); }
.de-facts { display: flex; flex-wrap: wrap; gap: 0.25rem 1rem; margin: 0 0 1.75rem; font-size: 0.9rem; color: var(--muted); }
.de-section { margin-bottom: 2rem; }
.de-groups, .de-laws, .de-votes { list-style: none; margin: 0; padding: 0; }
/* One grid for all rows: the bars start together, after the longest name. */
.de-groups { display: grid; grid-template-columns: fit-content(14rem) 1fr auto; align-items: center; gap: 0.35rem 0.8rem; font-size: 0.88rem; }
.de-groups li { display: contents; }
.de-track { height: 0.7rem; border-radius: var(--radius-sm); background: var(--border); overflow: hidden; }
.de-fill { display: block; height: 100%; border-radius: var(--radius-sm); }
.de-n { text-align: end; font-variant-numeric: tabular-nums; }
.de-laws { display: grid; gap: 0.4rem; }
.de-speech { border: 1px solid var(--border); border-radius: var(--radius); padding: 0.9rem 1rem; background: var(--surface); }
.de-speaker { display: block; margin-bottom: 0.7rem; color: inherit; text-decoration: none; }
.de-speaker:hover :deep(.pi-name) { color: var(--accent); text-decoration: underline; }
.de-kind { margin: 0 0 0.5rem; font-size: 0.8rem; color: var(--muted); }
.de-checks { display: flex; flex-wrap: wrap; gap: 0.2rem 1rem; margin: -0.3rem 0 1rem; font-size: 0.88rem; color: var(--muted); }
.de-tally { white-space: nowrap; }
.de-dot { display: inline-block; width: 0.65rem; height: 0.65rem; border-radius: 50%; margin-inline-end: 0.3rem; }
.de-dot--true { background: #3f9a55; }
.de-dot--false { background: #c34848; }
.de-dot--undecided { background: #8c8f94; }
@media (max-width: 520px) { .de-groups { grid-template-columns: fit-content(8rem) 1fr auto; } }
</style>
