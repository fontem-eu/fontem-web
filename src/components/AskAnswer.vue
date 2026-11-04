<script setup>
/**
 * Ask Dargle: the answer above the search results.
 *
 * The search bar keeps its keyword results; this panel is what a question
 * or a claim gets on top of them (community-api src/ask). Submitted from the
 * search box (`autoStart`), the query goes straight to /ask/stream, which
 * routes it and either answers or reports that it is a lookup. Reached any
 * other way (a shared link, a crawler rendering the page), it only asks the
 * cheap router and offers a button: no model runs for a page view.
 *
 * An answer is kept: it streams in here and lives on at /answers/<id>, private
 * until whoever asked makes it public, which they can do from right here
 * (AnswerVisibility). The text and its charts are drawn by AnswerBody, as on the
 * answer's page.
 */
import { ref, computed, watch, onBeforeUnmount } from 'vue'
import { useI18n } from 'vue-i18n'
import { isAuthed } from '../api/session.js'
import { askAllowance, routeQuery, streamAsk } from '../api/ask.js'
import { useMyAnswers } from '../composables/useMyAnswers.js'
import { allowanceDate, isSpendCap } from '../utils/answerRefusal.js'
import { ensureVisitorKey } from '../utils/visitorKey.js'
import AnswerBody from './AnswerBody.vue'
import AnswerVisibility from './AnswerVisibility.vue'

const props = defineProps({
  query: { type: String, default: '' },
  // True when the reader submitted the search; false for a page view.
  autoStart: { type: Boolean, default: false },
  // Selected text the question is about, and the page it came from (/ask).
  quote: { type: String, default: '' },
  sourceUrl: { type: String, default: '' },
})

const { t, locale } = useI18n()
const myAnswers = useMyAnswers()

const CHART_TOOL = 'mcp__gmr__ask_add_chart'

// offer | routing | answering | done | lookup | out_of_scope | declined
// | error | refused | hidden
const state = ref('hidden')
const routeName = ref('')
const answer = ref('')
const charts = ref([])
const verdicts = ref([])
const grounding = ref(null)
const gaps = ref([])
const kept = ref(null)
const declinedText = ref('')
const allowance = ref(null)
const errorText = ref('')
const spentUntil = ref(null)
const capped = ref(false)
let controller = null

function reset() {
  routeName.value = ''
  answer.value = ''
  charts.value = []
  verdicts.value = []
  grounding.value = null
  gaps.value = []
  kept.value = null
  declinedText.value = ''
  errorText.value = ''
}

function captureChart(data) {
  if (data.tool !== CHART_TOOL) return
  let chart = null
  try { chart = typeof data.result === 'string' ? JSON.parse(data.result) : data.result } catch { chart = null }
  if (!chart || chart.error || !chart.name || !chart.spec?.chart) return
  charts.value = [...charts.value.filter((c) => c.name !== chart.name), chart]
}

// What each event of the stream does to the panel.
const HANDLERS = {
  ask_route(data) {
    routeName.value = data.route
    if (!data.answers) state.value = data.route === 'out_of_scope' ? 'out_of_scope' : 'lookup'
  },
  ask_refused(data) {
    state.value = 'declined'
    declinedText.value = t('answers.declined', { reason: data.message || '' })
  },
  ask_answer(data) { kept.value = data },
  ask_started() { state.value = 'answering' },
  status(data) {
    // Words before a tool call are the model working, not the answer; the
    // service keeps only what follows the last one. The call itself can be a
    // SQL query, which is not what a reader should watch go by: they get the
    // one translated line (ask.thinking) until the answer starts.
    // A reply sent back to be finished is being written again.
    if (data.phase === 'tool_use' || data.phase === 'sent_back') answer.value = ''
  },
  chunk(data) { answer.value += data.text || '' },
  tool_result: captureChart,
  ask_verdicts(data) { verdicts.value = data.claims || [] },
  ask_grounding(data) { grounding.value = data },
  ask_done(data) {
    // What was kept, which is not always the last thing the model wrote.
    if (data.body) answer.value = data.body
    gaps.value = data.gaps || []
    for (const c of data.charts || []) captureChart({ tool: CHART_TOOL, result: c })
    if (data.answer_id) kept.value = { ...kept.value, ...data }
    if (state.value === 'answering') state.value = data.answered ? 'done' : 'error'
  },
  error(data) { errorText.value = data.error || '' },
}

function onEvent(name, data) {
  HANDLERS[name]?.(data)
}

async function loadAllowance() {
  if (isAuthed.value) return
  try { allowance.value = await askAllowance() } catch { allowance.value = null }
}

function askBody(forcedRoute) {
  return {
    query: props.query,
    ...(props.quote ? { quote: props.quote } : {}),
    ...(props.sourceUrl ? { source_url: props.sourceUrl } : {}),
    ...(forcedRoute ? { route: forcedRoute } : {}),
  }
}

function noteFailure(e) {
  const spent = e?.status === 429
  state.value = spent ? 'refused' : 'error'
  errorText.value = spent ? '' : (e?.message || '')
  spentUntil.value = spent ? e?.detail?.reset_at : null
  capped.value = isSpendCap(e)
}

async function start(forcedRoute = null) {
  controller?.abort()
  controller = new AbortController()
  reset()
  state.value = 'routing'
  // What makes the answer theirs, if they have no account.
  if (!isAuthed.value) ensureVisitorKey()
  try {
    await streamAsk(askBody(forcedRoute), onEvent, { signal: controller.signal })
    if (state.value === 'routing' || state.value === 'answering') state.value = 'error'
  } catch (e) {
    if (e?.name === 'AbortError') return
    noteFailure(e)
  }
  if (state.value === 'done') myAnswers.refresh()
  if (state.value === 'done' || state.value === 'refused') loadAllowance()
}

async function offer() {
  // A page view: ask only the router, which runs no model.
  state.value = 'hidden'
  try {
    const decision = await routeQuery(props.query)
    if (decision?.answers) state.value = 'offer'
  } catch { state.value = 'hidden' }
}

const working = computed(() => state.value === 'routing' || state.value === 'answering')
const showAnswer = computed(() => ['answering', 'done', 'error', 'refused'].includes(state.value))
const allowanceText = computed(() => {
  const a = allowance.value
  if (!a || a.unlimited) return ''
  return t(`ask.allowance_left_${a.window}`, { remaining: a.remaining, limit: a.limit })
})

watch(() => props.query, (q) => {
  controller?.abort()
  reset()
  if (!q) { state.value = 'hidden'; return }
  if (props.autoStart) start()
  else offer()
}, { immediate: true })

onBeforeUnmount(() => controller?.abort())
</script>

<template>
  <section
    v-if="state !== 'hidden'"
    class="ask-answer"
    :class="`ask-answer--${state}`"
    data-testid="ask-answer"
    :data-state="state"
    :data-route="routeName"
    aria-live="polite"
  >
    <div v-if="state === 'offer'" class="ask-offer">
      <span>{{ t('ask.offer') }}</span>
      <button type="button" class="ask-btn ask-btn--primary" data-testid="ask-start" @click="start()">
        {{ t('ask.ask_button') }}
      </button>
    </div>

    <div v-else-if="state === 'lookup'" class="ask-offer ask-offer--quiet" data-testid="ask-lookup">
      <span>{{ t('ask.lookup_hint') }}</span>
      <button type="button" class="ask-btn" data-testid="ask-instead" @click="start('research')">
        {{ t('ask.ask_button') }}
      </button>
    </div>

    <p v-else-if="state === 'out_of_scope'" class="ask-offer ask-offer--quiet" data-testid="ask-out-of-scope">
      {{ t('ask.out_of_scope') }}
    </p>

    <p v-else-if="state === 'declined'" class="ask-offer ask-offer--quiet" data-testid="ask-declined">
      {{ declinedText }}
    </p>

    <template v-else>
      <header class="ask-head">
        <span class="ask-title">{{ t('ask.title') }}</span>
        <span v-if="routeName === 'fact_check'" class="ask-kind">{{ t('ask.kind_fact_check') }}</span>
      </header>

      <p v-if="working" class="ask-progress" data-testid="ask-progress">
        <span class="ask-spinner" aria-hidden="true" />{{ t('ask.thinking') }}
      </p>

      <AnswerBody
        v-if="showAnswer"
        :markdown="answer"
        :charts="charts"
        :verdicts="verdicts"
        :grounding="grounding"
        :gaps="gaps"
        :final="state === 'done'"
      />

      <p v-if="state === 'error'" class="ask-error" data-testid="ask-error">{{ errorText || t('ask.error') }}</p>
      <p v-if="state === 'refused'" class="ask-error" data-testid="ask-refused">
        <template v-if="capped">{{ t('ask.spend_cap', { date: allowanceDate(spentUntil, locale) }) }}</template>
        <template v-else>
          {{ t('ask.allowance_spent', { date: allowanceDate(spentUntil, locale) }) }}
          <RouterLink to="/login">{{ t('ask.sign_in') }}</RouterLink>
        </template>
      </p>

      <AnswerVisibility
        v-if="state === 'done' && kept?.answer_id"
        :answer-id="kept.answer_id"
        :visibility="kept.visibility"
        :anonymous="kept.anonymous"
        @changed="(view) => { kept = { ...kept, visibility: view.visibility } }"
      />

      <footer v-if="state === 'done'" class="ask-actions">
        <RouterLink v-if="kept?.path" :to="kept.path" class="ask-btn" data-testid="ask-open-answer">
          {{ t('answers.open') }}
        </RouterLink>
        <RouterLink v-if="!isAuthed" to="/login" class="ask-btn" data-testid="ask-sign-in">
          {{ t('ask.sign_in_for_more') }}
        </RouterLink>
        <span v-if="allowanceText && !isAuthed" class="ask-allowance" data-testid="ask-allowance">
          {{ allowanceText }}
        </span>
      </footer>
    </template>
  </section>
</template>

<style scoped>
.ask-answer {
  border: 1px solid var(--border); border-radius: 12px; padding: 1rem 1.1rem; margin-bottom: 1rem;
  background: var(--surface, transparent); color: var(--text);
}
.ask-answer--offer, .ask-answer--lookup, .ask-answer--out_of_scope, .ask-answer--declined { padding: 0.6rem 0.9rem; }
.ask-offer { display: flex; align-items: center; gap: 0.75rem; flex-wrap: wrap; margin: 0; font-size: 0.92rem; }
.ask-offer--quiet { opacity: 0.85; }
.ask-head { display: flex; align-items: center; gap: 0.6rem; margin-bottom: 0.5rem; }
.ask-title { font-weight: 700; }
.ask-kind { font-size: 0.78rem; text-transform: uppercase; letter-spacing: 0.03em; opacity: 0.7; }
.ask-progress { display: flex; align-items: center; gap: 0.5rem; opacity: 0.8; font-size: 0.9rem; margin: 0.25rem 0 0.75rem; }
.ask-spinner {
  width: 0.9rem; height: 0.9rem; border-radius: 50%; border: 2px solid var(--border);
  border-top-color: var(--accent); animation: ask-spin 0.8s linear infinite;
}
@keyframes ask-spin { to { transform: rotate(360deg); } }
@media (prefers-reduced-motion: reduce) { .ask-spinner { animation: none; } }
.ask-error { color: #c0392b; font-size: 0.9rem; }
.ask-actions { display: flex; flex-wrap: wrap; align-items: center; gap: 0.5rem; margin-top: 0.85rem; }
.ask-btn {
  background: none; border: 1px solid var(--border); border-radius: 8px; padding: 0.45rem 0.8rem;
  cursor: pointer; color: var(--text); font-size: 0.88rem; text-decoration: none;
}
.ask-btn--primary { background: var(--accent); border-color: var(--accent); color: #fff; font-weight: 600; }
.ask-btn:disabled { opacity: 0.6; cursor: progress; }
.ask-allowance, .ask-kept { font-size: 0.82rem; opacity: 0.7; }
</style>
