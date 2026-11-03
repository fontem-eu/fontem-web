<script setup>
/**
 * One structured answer, at its permanent address /answers/<id>
 * (community-api src/ask/answers.py).
 *
 * The assistant wrote it and only the assistant changes it: the people who
 * may (its owner; for a visitor's answer, administrators only) ask for a new
 * version with feedback, and every version stays readable at
 * ?revision=<n>, so a link to one keeps showing what it showed. What each
 * viewer may do comes from the answer itself (`can`), decided server-side.
 */
import { ref, computed, watch, onBeforeUnmount } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { useI18n } from 'vue-i18n'
import {
  deleteAnswer, getAnswer, publishAnswer, removeAnswer, restoreAnswer, streamRevision,
  unpublishAnswer,
} from '../api/answers.js'
import { useMyAnswers } from '../composables/useMyAnswers.js'
import AnswerBody from '../components/AnswerBody.vue'

const route = useRoute()
const router = useRouter()
const { t, locale } = useI18n()
const myAnswers = useMyAnswers()

const CHART_TOOL = 'mcp__gmr__ask_add_chart'

const answer = ref(null)
const loading = ref(true)
const notFound = ref(false)
const busy = ref(false)
const notice = ref('')
const failure = ref('')
const confirmDelete = ref(false)
const removeReason = ref('')
const copied = ref(false)

const feedback = ref('')
const revising = ref(false)
const live = ref(null)
let controller = null

const id = computed(() => String(route.params.id || ''))
const wantedRevision = computed(() => {
  const n = Number(route.query.revision)
  return Number.isInteger(n) && n > 0 ? n : null
})

const current = computed(() => answer.value?.current || null)
const can = computed(() => answer.value?.can || {})
const total = computed(() => answer.value?.revision || 0)
const shown = computed(() => answer.value?.shown_revision || 0)
const viewingOld = computed(() => shown.value && shown.value < total.value)
const permalink = computed(() => {
  const origin = typeof location !== 'undefined' ? location.origin : 'https://dargle.eu'
  return `${origin}/answers/${id.value}${shown.value ? `?revision=${shown.value}` : ''}`
})
const visibilityNote = computed(() => {
  const a = answer.value
  if (!a) return ''
  if (a.visibility === 'removed') return t('answers.removed_note')
  if (a.visibility === 'pending') return t('answers.pending_note')
  if (a.anonymous) return t('answers.anonymous_note')
  return a.visibility === 'private' ? t('answers.private_note') : ''
})
const history = computed(() => [...(answer.value?.revisions || [])].reverse())

function formatDate(iso) {
  if (!iso) return ''
  try {
    return new Date(iso).toLocaleDateString(locale.value, { year: 'numeric', month: 'short', day: 'numeric' })
  } catch { return iso.slice(0, 10) }
}

async function load() {
  loading.value = true
  notFound.value = false
  try {
    answer.value = await getAnswer(id.value, wantedRevision.value)
    if (typeof document !== 'undefined') document.title = `${answer.value.question} | Dargle`
  } catch (e) {
    answer.value = null
    notFound.value = e?.status === 404 || e?.status === 400 || e?.status === 422
    failure.value = notFound.value ? '' : t('answers.action_failed')
  } finally {
    loading.value = false
  }
}

function refusalText(e) {
  const detail = e?.body?.detail
  if (e?.status === 422 && detail?.message) return t('answers.refused', { reason: detail.message })
  if (e?.status === 503) return t('answers.check_unavailable')
  return typeof detail === 'string' ? detail : t('answers.action_failed')
}

async function act(fn, { after } = {}) {
  if (busy.value) return
  busy.value = true
  notice.value = ''
  failure.value = ''
  try {
    const view = await fn()
    if (view && view.id) {
      answer.value = view
      if (view.mine) myAnswers.upsert(view)
    }
    after?.()
  } catch (e) {
    failure.value = refusalText(e)
  } finally {
    busy.value = false
  }
}

const publish = () => act(() => publishAnswer(id.value), {
  after: () => { if (answer.value?.visibility === 'pending') notice.value = t('answers.kept_pending') },
})
const unpublish = () => act(() => unpublishAnswer(id.value))
const remove = () => act(() => removeAnswer(id.value, removeReason.value.trim()))
const restore = () => act(() => restoreAnswer(id.value))

async function destroy() {
  if (!confirmDelete.value) { confirmDelete.value = true; return }
  await act(() => deleteAnswer(id.value), {
    after: () => {
      myAnswers.forget(id.value)
      router.push({ path: '/answers', query: { deleted: '1' } })
    },
  })
}

// ── a new version, streamed ─────────────────────────────────

function liveChart(data) {
  if (data.tool !== CHART_TOOL) return
  let chart = null
  try { chart = typeof data.result === 'string' ? JSON.parse(data.result) : data.result } catch { chart = null }
  if (chart && !chart.error && chart.name && chart.spec?.chart) {
    live.value.charts = [...live.value.charts.filter((c) => c.name !== chart.name), chart]
  }
}

const LIVE = {
  status(data) {
    if (data.detail) live.value.progress = data.detail
    // Words before a tool call are the model working, not the new version.
    if (data.phase === 'tool_use') live.value.markdown = ''
  },
  chunk(data) { live.value.markdown += data.text || '' },
  tool_result: liveChart,
  ask_verdicts(data) { live.value.verdicts = data.claims || [] },
  ask_done(data) { live.value.done = data },
}

async function revise() {
  const text = feedback.value.trim()
  if (!text || revising.value) return
  controller?.abort()
  controller = new AbortController()
  revising.value = true
  failure.value = ''
  notice.value = ''
  // The earlier charts, so a kept one is drawn while the new text streams.
  live.value = { markdown: '', charts: [...(current.value?.charts || [])], verdicts: [], progress: '', done: null }
  try {
    await streamRevision(id.value, text, (name, data) => LIVE[name]?.(data), { signal: controller.signal })
    if (live.value?.done?.answered) {
      feedback.value = ''
      if (route.query.revision) await router.replace({ query: {} })
      await load()
      if (answer.value?.mine) myAnswers.upsert(answer.value)
    } else {
      failure.value = t('ask.error')
    }
  } catch (e) {
    if (e?.name !== 'AbortError') failure.value = refusalText(e)
  } finally {
    revising.value = false
    live.value = null
  }
}

async function copyLink() {
  try {
    await navigator.clipboard.writeText(permalink.value)
    copied.value = true
    setTimeout(() => { copied.value = false }, 1500)
  } catch { copied.value = false }
}

watch([id, wantedRevision], () => {
  confirmDelete.value = false
  if (id.value) load()
}, { immediate: true })

onBeforeUnmount(() => controller?.abort())
</script>

<template>
  <div class="answer-page" data-testid="answer-page">
    <p v-if="loading && !answer" class="ap-muted">{{ t('answers.loading') }}</p>
    <p v-else-if="notFound" class="ap-muted" data-testid="answer-not-found">{{ t('answers.not_found') }}</p>

    <article v-else-if="answer" :data-visibility="answer.visibility" :data-revision="shown">
      <header class="ap-head">
        <span class="ap-badge" :class="`ap-badge--${answer.visibility}`" data-testid="answer-visibility">
          {{ t(`answers.visibility.${answer.visibility}`) }}
        </span>
        <span v-if="answer.route === 'fact_check'" class="ap-kind">{{ t('ask.kind_fact_check') }}</span>
        <h1 class="ap-question" data-testid="answer-question">{{ answer.question }}</h1>
        <blockquote v-if="answer.quote" class="ap-quote">{{ answer.quote }}</blockquote>
        <p v-if="answer.source_url" class="ap-source">
          <a :href="answer.source_url" rel="nofollow noopener" target="_blank">{{ answer.source_url }}</a>
        </p>
        <p v-if="visibilityNote" class="ap-note" data-testid="answer-note">{{ visibilityNote }}</p>
        <p v-if="answer.removed_reason" class="ap-note">{{ answer.removed_reason }}</p>
        <p class="ap-meta">
          {{ t('answers.by_assistant') }} ·
          {{ t('answers.revision_of', { n: shown, total }) }}
          <template v-if="current?.created_at"> · {{ formatDate(current.created_at) }}</template>
        </p>
      </header>

      <p v-if="viewingOld && !live" class="ap-old" data-testid="answer-old">
        {{ t('answers.viewing_old') }}
        <RouterLink :to="{ query: {} }">{{ t('answers.show_latest') }}</RouterLink>
      </p>

      <section v-if="live" class="ap-body" data-testid="answer-live">
        <p class="ap-progress"><span class="ap-spinner" aria-hidden="true" />{{ live.progress || t('answers.revising') }}</p>
        <AnswerBody :markdown="live.markdown" :charts="live.charts" :verdicts="live.verdicts" :final="false" />
      </section>
      <section v-else-if="current" class="ap-body">
        <AnswerBody
          :markdown="current.body_md"
          :charts="current.charts"
          :verdicts="current.verdicts"
          :grounding="current.grounding"
          :gaps="current.gaps"
        />
      </section>

      <p v-if="notice" class="ap-notice" data-testid="answer-notice">{{ notice }}</p>
      <p v-if="failure" class="ap-error" data-testid="answer-error">{{ failure }}</p>

      <section v-if="can.revise" class="ap-panel" data-testid="answer-revise-panel">
        <h2>{{ t('answers.revise_title') }}</h2>
        <p class="ap-hint">{{ t('answers.revise_hint') }}</p>
        <textarea
          v-model="feedback"
          class="ap-feedback"
          rows="3"
          maxlength="2000"
          :placeholder="t('answers.revise_placeholder')"
          :disabled="revising"
          data-testid="answer-feedback"
        />
        <button
          type="button"
          class="ap-btn ap-btn--primary"
          :disabled="revising || feedback.trim().length < 3"
          data-testid="answer-revise"
          @click="revise"
        >{{ revising ? t('answers.revising') : t('answers.revise_button') }}</button>
      </section>

      <section v-if="can.publish || can.unpublish || can.remove || can.restore || can.delete" class="ap-actions">
        <template v-if="can.publish">
          <button type="button" class="ap-btn ap-btn--primary" :disabled="busy" data-testid="answer-publish" @click="publish">
            {{ t('answers.publish') }}
          </button>
          <span class="ap-hint">{{ t('answers.publish_hint') }}</span>
        </template>
        <button v-if="can.unpublish" type="button" class="ap-btn" :disabled="busy" data-testid="answer-unpublish" @click="unpublish">
          {{ t('answers.unpublish') }}
        </button>
        <button v-if="can.restore" type="button" class="ap-btn" :disabled="busy" data-testid="answer-restore" @click="restore">
          {{ t('answers.restore') }}
        </button>
        <span v-if="can.remove" class="ap-remove">
          <input
            v-model="removeReason"
            class="ap-input"
            maxlength="500"
            :placeholder="t('answers.remove_reason')"
            data-testid="answer-remove-reason"
          >
          <button type="button" class="ap-btn" :disabled="busy" data-testid="answer-remove" @click="remove">
            {{ t('answers.remove') }}
          </button>
        </span>
        <button
          v-if="can.delete"
          type="button"
          class="ap-btn ap-btn--danger"
          :disabled="busy"
          :data-testid="confirmDelete ? 'answer-delete-confirm' : 'answer-delete'"
          @click="destroy"
        >{{ confirmDelete ? t('answers.confirm_delete') : t('answers.delete') }}</button>
      </section>

      <footer class="ap-foot">
        <div class="ap-cite">
          <span class="ap-cite-label">{{ t('answers.cite') }}</span>
          <code class="ap-cite-link" data-testid="answer-permalink">{{ permalink }}</code>
          <button type="button" class="ap-btn ap-btn--small" data-testid="answer-copy" @click="copyLink">
            {{ copied ? t('answers.copied') : t('answers.copy') }}
          </button>
        </div>
        <div v-if="history.length > 1" class="ap-history" data-testid="answer-history">
          <h2>{{ t('answers.history') }}</h2>
          <ol reversed>
            <li v-for="r in history" :key="r.n" :class="{ current: r.n === shown }">
              <RouterLink :to="{ query: r.n === total ? {} : { revision: r.n } }" :data-testid="`answer-rev-${r.n}`">
                {{ t('answers.revision_of', { n: r.n, total }) }}
              </RouterLink>
              <span class="ap-muted"> · {{ formatDate(r.created_at) }}</span>
              <span class="ap-instruction">
                {{ r.instruction ? t('answers.revision_asked', { instruction: r.instruction }) : t('answers.revision_first') }}
              </span>
            </li>
          </ol>
        </div>
      </footer>
    </article>

    <p v-else-if="failure" class="ap-error">{{ failure }}</p>
  </div>
</template>

<style scoped>
.answer-page { max-width: 820px; margin: 0 auto; padding: 1.25rem 1rem 3rem; color: var(--text); }
.ap-head { margin-bottom: 1rem; }
.ap-badge { display: inline-block; font-size: 0.75rem; font-weight: 700; padding: 0.15rem 0.55rem; border-radius: 999px; border: 1px solid var(--border); margin-right: 0.5rem; }
.ap-badge--public { border-color: #2e7d32; color: #2e7d32; }
.ap-badge--pending { border-color: #b26a00; color: #b26a00; }
.ap-badge--removed { border-color: #c0392b; color: #c0392b; }
.ap-kind { font-size: 0.78rem; text-transform: uppercase; letter-spacing: 0.03em; opacity: 0.7; }
.ap-question { font-size: 1.6rem; line-height: 1.25; margin: 0.6rem 0 0.4rem; overflow-wrap: anywhere; }
.ap-quote { margin: 0.5rem 0; padding: 0.4rem 0.8rem; border-left: 3px solid var(--border); opacity: 0.9; white-space: pre-wrap; }
.ap-source { font-size: 0.85rem; overflow-wrap: anywhere; margin: 0.2rem 0; }
.ap-source a { color: var(--accent); }
.ap-note { font-size: 0.88rem; opacity: 0.85; margin: 0.4rem 0; }
.ap-meta, .ap-muted { font-size: 0.82rem; opacity: 0.7; }
.ap-old { font-size: 0.88rem; padding: 0.5rem 0.75rem; border: 1px dashed var(--border); border-radius: 8px; }
.ap-old a { color: var(--accent); margin-left: 0.4rem; }
.ap-body { margin: 1rem 0; }
.ap-progress { display: flex; align-items: center; gap: 0.5rem; opacity: 0.8; font-size: 0.9rem; }
.ap-spinner { width: 0.9rem; height: 0.9rem; border-radius: 50%; border: 2px solid var(--border); border-top-color: var(--accent); animation: ap-spin 0.8s linear infinite; }
@keyframes ap-spin { to { transform: rotate(360deg); } }
@media (prefers-reduced-motion: reduce) { .ap-spinner { animation: none; } }
.ap-notice { font-size: 0.9rem; }
.ap-error { color: #c0392b; font-size: 0.9rem; }
.ap-panel { border: 1px solid var(--border); border-radius: 12px; padding: 0.9rem 1rem; margin: 1.25rem 0; }
.ap-panel h2, .ap-history h2 { font-size: 1rem; margin: 0 0 0.4rem; }
.ap-hint { font-size: 0.84rem; opacity: 0.75; margin: 0.2rem 0 0.6rem; }
.ap-feedback { width: 100%; box-sizing: border-box; font: inherit; padding: 0.5rem 0.6rem; border: 1px solid var(--border); border-radius: 8px; background: var(--bg); color: var(--text); margin-bottom: 0.6rem; resize: vertical; }
.ap-actions { display: flex; flex-wrap: wrap; align-items: center; gap: 0.6rem; margin: 1rem 0; }
.ap-remove { display: inline-flex; flex-wrap: wrap; gap: 0.4rem; }
.ap-input { font: inherit; font-size: 0.88rem; padding: 0.4rem 0.6rem; border: 1px solid var(--border); border-radius: 8px; background: var(--bg); color: var(--text); min-width: 0; }
.ap-btn { background: none; border: 1px solid var(--border); border-radius: 8px; padding: 0.45rem 0.8rem; cursor: pointer; color: var(--text); font-size: 0.88rem; }
.ap-btn--primary { background: var(--accent); border-color: var(--accent); color: #fff; font-weight: 600; }
.ap-btn--danger { border-color: #c0392b; color: #c0392b; }
.ap-btn--small { padding: 0.2rem 0.55rem; font-size: 0.8rem; }
.ap-btn:disabled { opacity: 0.6; cursor: progress; }
.ap-foot { border-top: 1px solid var(--border); margin-top: 1.5rem; padding-top: 1rem; }
.ap-cite { display: flex; flex-wrap: wrap; align-items: center; gap: 0.5rem; font-size: 0.85rem; }
.ap-cite-label { font-weight: 600; }
.ap-cite-link { overflow-wrap: anywhere; font-size: 0.8rem; opacity: 0.85; }
.ap-history { margin-top: 1rem; }
.ap-history ol { padding-left: 1.4rem; margin: 0; }
.ap-history li { margin: 0.35rem 0; font-size: 0.88rem; }
.ap-history li.current > a { font-weight: 700; }
.ap-history a { color: var(--accent); }
.ap-instruction { display: block; opacity: 0.8; overflow-wrap: anywhere; }
</style>
