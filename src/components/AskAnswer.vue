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
 * The answer streams in as markdown. Its charts are Studio plots the
 * assistant made during the turn; each is drawn where the answer placed its
 * `[[chart: name]]` marker, as soon as the plot exists, by the same
 * PipelineEmbed a data story uses.
 */
import { ref, computed, watch, onBeforeUnmount } from 'vue'
import { useI18n } from 'vue-i18n'
import { marked } from 'marked'
import { sanitizeMarkdown } from '../utils/sanitize.js'
import { isAuthed } from '../api/session.js'
import { askAllowance, routeQuery, saveAskStory, streamAsk } from '../api/ask.js'
import { specToPipelineConfig } from '../composables/studioPlot.js'
import { requestAssist } from '../composables/useAssistantContext.js'
import PipelineEmbed from '../widgets/PipelineEmbed.vue'

const props = defineProps({
  query: { type: String, default: '' },
  // True when the reader submitted the search; false for a page view.
  autoStart: { type: Boolean, default: false },
})

const { t } = useI18n()

const PLOT_TOOLS = new Set(['mcp__gmr__studio_add_plot', 'mcp__gmr__studio_update_plot'])
const MARKER = /\[\[chart ?\d*(?::([^\]]*))?\]\]/g

// offer | routing | answering | done | lookup | out_of_scope | error | refused | hidden
const state = ref('hidden')
const routeName = ref('')
const answer = ref('')
const progress = ref('')
const charts = ref({})
const verdicts = ref([])
const grounding = ref(null)
const gaps = ref([])
const story = ref(null)
const askId = ref('')
const conversationKey = ref('')
const allowance = ref(null)
const errorText = ref('')
const savingStory = ref(false)
let controller = null

function reset() {
  routeName.value = ''
  answer.value = ''
  progress.value = ''
  charts.value = {}
  verdicts.value = []
  grounding.value = null
  gaps.value = []
  story.value = null
  askId.value = ''
  conversationKey.value = ''
  errorText.value = ''
}

function chartKey(name) {
  return String(name || '').trim().toLowerCase()
}

function captureChart(data) {
  if (!PLOT_TOOLS.has(data.tool)) return
  let plot = null
  try { plot = typeof data.result === 'string' ? JSON.parse(data.result) : data.result } catch { plot = null }
  if (!plot || plot.error || !plot.name || !plot.spec?.chart) return
  charts.value = { ...charts.value, [chartKey(plot.name)]: { name: plot.name, config: specToPipelineConfig(plot.spec) } }
}

function addFinalCharts(list) {
  for (const c of list || []) {
    const key = chartKey(c.name)
    if (!charts.value[key]) {
      charts.value = { ...charts.value, [key]: { name: c.name, config: { data_params: c.data_params, ui_params: c.ui_params } } }
    }
  }
}

// What each event of the stream does to the panel.
const HANDLERS = {
  ask_route(data) {
    routeName.value = data.route
    askId.value = data.ask_id || ''
    if (!data.answers) state.value = data.route === 'out_of_scope' ? 'out_of_scope' : 'lookup'
  },
  ask_started(data) {
    state.value = 'answering'
    conversationKey.value = data.conversation_key || ''
  },
  status(data) { if (data.detail) progress.value = data.detail },
  chunk(data) { answer.value += data.text || '' },
  tool_result: captureChart,
  ask_verdicts(data) { verdicts.value = data.claims || [] },
  ask_grounding(data) { grounding.value = data },
  ask_story(data) { story.value = data },
  ask_done(data) {
    gaps.value = data.gaps || []
    addFinalCharts(data.charts)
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

async function start(forcedRoute = null) {
  controller?.abort()
  controller = new AbortController()
  reset()
  state.value = 'routing'
  try {
    const body = { query: props.query, ...(forcedRoute ? { route: forcedRoute } : {}) }
    await streamAsk(body, onEvent, { signal: controller.signal })
    if (state.value === 'routing' || state.value === 'answering') state.value = 'error'
  } catch (e) {
    if (e?.name === 'AbortError') return
    state.value = e?.status === 429 ? 'refused' : 'error'
    errorText.value = e?.status === 429 ? '' : (e?.message || '')
  }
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

async function saveStory() {
  if (!askId.value || savingStory.value) return
  savingStory.value = true
  try { story.value = await saveAskStory(askId.value) } catch { errorText.value = t('ask.error') } finally { savingStory.value = false }
}

function continueInChat() {
  requestAssist({ prompt: '', conversationKey: conversationKey.value })
}

function dismiss() {
  controller?.abort()
  state.value = 'hidden'
}

// The answer, cut at its chart markers: markdown runs and the charts placed
// between them. A marker whose plot does not exist yet holds its place.
const segments = computed(() => {
  const out = []
  const used = new Set()
  let last = 0
  for (const match of answer.value.matchAll(MARKER)) {
    out.push({ kind: 'md', text: answer.value.slice(last, match.index) })
    const key = chartKey(match[1])
    used.add(key)
    out.push({ kind: 'chart', name: match[1] || '', chart: charts.value[key] || null })
    last = match.index + match[0].length
  }
  out.push({ kind: 'md', text: answer.value.slice(last) })
  if (state.value === 'done') {
    for (const [key, chart] of Object.entries(charts.value)) {
      if (!used.has(key)) out.push({ kind: 'chart', name: chart.name, chart })
    }
  }
  return out
    .filter((s) => s.kind === 'chart' || s.text.trim())
    .map((s) => (s.kind === 'md' ? { ...s, html: sanitizeMarkdown(marked.parse(s.text)) } : s))
})

const working = computed(() => state.value === 'routing' || state.value === 'answering')
const showAnswer = computed(() => ['answering', 'done', 'error', 'refused'].includes(state.value))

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

    <template v-else>
      <header class="ask-head">
        <span class="ask-title">{{ t('ask.title') }}</span>
        <span v-if="routeName === 'fact_check'" class="ask-kind">{{ t('ask.kind_fact_check') }}</span>
        <button type="button" class="ask-link" data-testid="ask-dismiss" @click="dismiss">{{ t('ask.dismiss') }}</button>
      </header>

      <p v-if="working" class="ask-progress" data-testid="ask-progress">
        <span class="ask-spinner" aria-hidden="true" />{{ progress || t('ask.thinking') }}
      </p>

      <ul v-if="verdicts.length" class="ask-verdicts" data-testid="ask-verdicts">
        <li v-for="(c, i) in verdicts" :key="i" class="ask-verdict">
          <span class="verdict-chip" :class="`verdict-chip--${c.verdict}`" :data-testid="`ask-verdict-${c.verdict}`">
            {{ t(`ask.verdict.${c.verdict}`) }}
          </span>
          <span class="verdict-claim">{{ c.claim }}</span>
          <span class="verdict-summary">{{ c.summary }}</span>
        </li>
      </ul>

      <div v-if="showAnswer" class="ask-body" data-testid="ask-body">
        <template v-for="(seg, i) in segments" :key="i">
          <!-- Sanitised: marked's output goes through DOMPurify, as in the assistant panel. -->
          <!-- eslint-disable-next-line vue/no-v-html -->
          <div v-if="seg.kind === 'md'" class="ask-md" v-html="seg.html" />
          <figure v-else class="ask-chart" data-testid="ask-chart">
            <PipelineEmbed v-if="seg.chart" :config="seg.chart.config" />
            <p v-else class="ask-chart-pending">{{ t('ask.chart_pending') }}</p>
            <figcaption>{{ seg.chart?.name || seg.name }}</figcaption>
          </figure>
        </template>
      </div>

      <p v-if="grounding && grounding.checked" class="ask-grounding" data-testid="ask-grounding">
        {{ t('ask.figures_traced', { traced: grounding.traced, checked: grounding.checked }) }}
        <span v-if="grounding.untraced?.length" class="ask-untraced">
          {{ t('ask.figures_untraced', { list: grounding.untraced.join(', ') }) }}
        </span>
      </p>

      <div v-if="gaps.length" class="ask-gaps" data-testid="ask-gaps">
        <span class="ask-gaps-title">{{ t('ask.missing_data') }}</span>
        <ul>
          <li v-for="(g, i) in gaps" :key="i">{{ g.missing }}<span v-if="g.dataset"> ({{ g.dataset }})</span></li>
        </ul>
      </div>

      <p v-if="state === 'error'" class="ask-error" data-testid="ask-error">{{ errorText || t('ask.error') }}</p>
      <p v-if="state === 'refused'" class="ask-error" data-testid="ask-refused">
        {{ t('ask.allowance_spent') }}
        <RouterLink to="/login">{{ t('ask.sign_in') }}</RouterLink>
      </p>

      <footer v-if="state === 'done'" class="ask-actions">
        <RouterLink v-if="story" :to="story.path" class="ask-btn ask-btn--primary" data-testid="ask-open-story">
          {{ t('ask.open_story') }}
        </RouterLink>
        <button
          v-else-if="isAuthed"
          type="button"
          class="ask-btn"
          :disabled="savingStory"
          data-testid="ask-save-story"
          @click="saveStory"
        >
          {{ savingStory ? t('ask.saving') : t('ask.save_story') }}
        </button>
        <button v-if="isAuthed && conversationKey" type="button" class="ask-btn" data-testid="ask-continue" @click="continueInChat">
          {{ t('ask.continue_chat') }}
        </button>
        <RouterLink v-if="!isAuthed" to="/login" class="ask-btn" data-testid="ask-sign-in">
          {{ t('ask.sign_in_for_more') }}
        </RouterLink>
        <span v-if="allowance && !isAuthed" class="ask-allowance" data-testid="ask-allowance">
          {{ t('ask.allowance_left', { remaining: allowance.remaining, limit: allowance.limit }) }}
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
.ask-answer--offer, .ask-answer--lookup, .ask-answer--out_of_scope { padding: 0.6rem 0.9rem; }
.ask-offer { display: flex; align-items: center; gap: 0.75rem; flex-wrap: wrap; margin: 0; font-size: 0.92rem; }
.ask-offer--quiet { opacity: 0.85; }
.ask-head { display: flex; align-items: center; gap: 0.6rem; margin-bottom: 0.5rem; }
.ask-title { font-weight: 700; }
.ask-kind { font-size: 0.78rem; text-transform: uppercase; letter-spacing: 0.03em; opacity: 0.7; }
.ask-link { margin-left: auto; background: none; border: none; color: var(--text); opacity: 0.7; cursor: pointer; font-size: 0.85rem; text-decoration: underline; }
.ask-progress { display: flex; align-items: center; gap: 0.5rem; opacity: 0.8; font-size: 0.9rem; margin: 0.25rem 0 0.75rem; }
.ask-spinner {
  width: 0.9rem; height: 0.9rem; border-radius: 50%; border: 2px solid var(--border);
  border-top-color: var(--accent); animation: ask-spin 0.8s linear infinite;
}
@keyframes ask-spin { to { transform: rotate(360deg); } }
@media (prefers-reduced-motion: reduce) { .ask-spinner { animation: none; } }
.ask-verdicts { list-style: none; padding: 0; margin: 0 0 0.75rem; display: flex; flex-direction: column; gap: 0.4rem; }
.ask-verdict { display: flex; flex-wrap: wrap; align-items: baseline; gap: 0.5rem; }
.verdict-chip { font-size: 0.75rem; font-weight: 700; padding: 0.15rem 0.5rem; border-radius: 999px; border: 1px solid var(--border); white-space: nowrap; }
.verdict-chip--supported { border-color: #2e7d32; color: #2e7d32; }
.verdict-chip--partly_supported, .verdict-chip--missing_context { border-color: #b26a00; color: #b26a00; }
.verdict-chip--not_supported { border-color: #c0392b; color: #c0392b; }
.verdict-claim { font-weight: 600; }
.verdict-summary { opacity: 0.85; }
.ask-body :deep(p) { margin: 0.4rem 0; line-height: 1.55; }
.ask-body :deep(h2), .ask-body :deep(h3) { font-size: 1rem; margin: 1rem 0 0.3rem; }
.ask-body :deep(table) { border-collapse: collapse; margin: 0.5rem 0; font-size: 0.88rem; }
.ask-body :deep(th), .ask-body :deep(td) { border: 1px solid var(--border); padding: 0.25rem 0.5rem; text-align: left; }
.ask-body :deep(a) { color: var(--accent); }
.ask-chart { margin: 0.75rem 0; }
.ask-chart figcaption { font-size: 0.82rem; opacity: 0.7; margin-top: 0.25rem; }
.ask-chart-pending { opacity: 0.6; font-size: 0.85rem; }
.ask-grounding { font-size: 0.82rem; opacity: 0.75; margin: 0.6rem 0 0; }
.ask-untraced { display: block; }
.ask-gaps { font-size: 0.85rem; margin-top: 0.6rem; }
.ask-gaps-title { font-weight: 600; }
.ask-gaps ul { margin: 0.2rem 0 0; padding-left: 1.2rem; }
.ask-error { color: #c0392b; font-size: 0.9rem; }
.ask-actions { display: flex; flex-wrap: wrap; align-items: center; gap: 0.5rem; margin-top: 0.85rem; }
.ask-btn {
  background: none; border: 1px solid var(--border); border-radius: 8px; padding: 0.45rem 0.8rem;
  cursor: pointer; color: var(--text); font-size: 0.88rem; text-decoration: none;
}
.ask-btn--primary { background: var(--accent); border-color: var(--accent); color: #fff; font-weight: 600; }
.ask-btn:disabled { opacity: 0.6; cursor: progress; }
.ask-allowance { font-size: 0.82rem; opacity: 0.7; }
</style>
