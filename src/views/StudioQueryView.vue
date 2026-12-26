<script setup>
/**
 * Data Studio — single-query editor (server-backed). Pick a language, write the
 * query, run it against the read-only proxy, and preview the result table.
 * The recipe autosaves to its project. Inline name + two-click delete (no
 * browser dialogs).
 *
 * The assistant can propose new text for the open query. The proposal never
 * touches `draft` (which autosaves) until the user accepts it: the editor
 * draws it as a diff, Run and the language switch wait, and the bar above
 * the editor decides — all of it or none of it.
 */
import { ref, reactive, watch, computed, nextTick, onBeforeUnmount, onMounted } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { useI18n } from 'vue-i18n'
import { useStudio } from '../composables/useStudio.js'
import { registerStudioContext, requestAssist } from '../composables/useAssistantContext.js'
import { useStudioProposal } from '../composables/useStudioProposal.js'
import { ENGINES, engine, runSource } from '../composables/studioEngines.js'
import QueryEditor from '../components/QueryEditor.vue'
import SchemaPanel from '../components/SchemaPanel.vue'
import LiveChangeBar from '../components/LiveChangeBar.vue'
import { markEntitySeen } from '../composables/useUnseen.js'

const route = useRoute()
const router = useRouter()
const studio = useStudio()
const { t, locale } = useI18n()
const fmtCount = (n) => new Intl.NumberFormat(locale.value || undefined).format(n)
const proposals = useStudioProposal()

const draft = reactive({ name: '', lang: 'cypher', query: '' })
const run = reactive({ result: null, error: null, loading: false })
const project = ref(null)
const query = ref(null)
const ready = ref(false)
const confirmDelete = ref(false)
const showSchema = ref(true)
// The version this editor's text is based on. Every save says so, and a
// save over a newer one — the assistant's, a co-editor's — is refused
// (409) instead of silently replacing it.
const base = ref(null)
// The query changed under unsaved edits: { current, by }. The bar decides.
const conflict = ref(null)
// It changed with nothing unsaved here, and was simply updated: who did it,
// shown for a moment. 'agent' | 'someone' | null.
const updatedBy = ref(null)
const removed = ref(false)
let updatedTimer = null
const canEdit = computed(() => project.value?.my_access?.can_edit !== false)

// The proposal that concerns THIS query. The pending one is a singleton and
// survives navigation, so a proposal for q1 must not be drawn over q2.
const proposalFor = computed(() => (
  proposals.pending.value && proposals.pending.value.queryId === route.params.queryId
    ? proposals.pending.value : null
))

// What the assistant knows about this page. Re-registered on every hydrate
// because the same component instance serves one query after another; the
// snapshot is a getter so the assistant reads the draft as it is when the
// user sends, not as it was when the page opened. Viewers register the
// project (the conversation is still theirs) but no query: nothing to
// propose into when nothing can be saved.
let disposeContext = null
function registerContext() {
  if (disposeContext) disposeContext()
  const { projectId, queryId } = route.params
  disposeContext = registerStudioContext({
    projectId,
    projectName: project.value?.name,
    getQuery: canEdit.value
      ? () => ({ id: queryId, name: draft.name, lang: draft.lang, text: draft.query,
        lastError: run.error, columns: run.result?.columns ?? null })
      : () => null,
  })
}

async function hydrate() {
  ready.value = false
  await studio.ensureLoaded()
  const { projectId, queryId } = route.params
  project.value = await studio.ensureProject(projectId)
  query.value = studio.getQuery(projectId, queryId)
  if (!project.value) { router.replace('/studio'); return }
  if (!query.value) { router.replace(`/studio/p/${projectId}`); return }
  draft.name = query.value.name
  draft.lang = query.value.lang
  draft.query = query.value.query
  base.value = query.value.updated_at ?? null
  conflict.value = null
  updatedBy.value = null
  removed.value = false
  run.result = null; run.error = null; run.loading = false
  registerContext()
  await nextTick() // let the hydrate-driven draft watch flush before enabling autosave
  ready.value = true
  markEntitySeen('data_query', queryId)
}
onMounted(hydrate)
watch(() => route.params.queryId, hydrate)
onBeforeUnmount(() => { if (disposeContext) disposeContext() })

let saveTimer = null
let saving = false
// Edits not yet stored: the debounce is running or a save is in flight.
const unsaved = () => saveTimer !== null || saving

async function save(body, { force = false } = {}) {
  const { projectId, queryId } = route.params
  saving = true
  try {
    const q = await studio.updateQuery(projectId, queryId,
      force ? body : { ...body, base_updated_at: base.value })
    base.value = q.updated_at ?? base.value
    conflict.value = null
    return q
  } catch (e) {
    if (e?.status === 409 && e.body?.current) {
      conflict.value = { current: e.body.current, by: conflict.value?.by || 'someone' }
      return null
    }
    throw e
  } finally {
    saving = false
  }
}

function persist({ force = false } = {}) {
  if (!canEdit.value || removed.value) return Promise.resolve()
  return save({ name: draft.name.trim() || 'Untitled', lang: draft.lang, query: draft.query }, { force })
}
watch(draft, () => {
  if (!ready.value) return
  clearTimeout(saveTimer)
  saveTimer = setTimeout(() => {
    saveTimer = null
    persist().catch(() => {})
  }, 500)
})
onBeforeUnmount(() => { clearTimeout(saveTimer); clearTimeout(updatedTimer) })

// Somebody else changed this query (the assistant, a co-editor, this user
// in another tab). With nothing unsaved here the editor just takes it; with
// edits in progress it asks, rather than either side losing work.
async function adopt(fresh) {
  ready.value = false
  draft.name = fresh.name
  draft.lang = fresh.lang
  draft.query = fresh.query
  base.value = fresh.updated_at ?? base.value
  conflict.value = null
  await nextTick()
  ready.value = true
}
const disposeRemote = studio.onRemoteChange(async (event, fresh) => {
  if (event.entity_type !== 'data_query' || event.entity_id !== route.params.queryId) return
  if (!fresh) { removed.value = true; clearTimeout(saveTimer); saveTimer = null; return }
  if (fresh.updated_at && fresh.updated_at === base.value) return
  const by = event.actor_kind === 'agent' ? 'agent' : 'someone'
  if (unsaved()) { conflict.value = { current: { ...fresh }, by }; return }
  await adopt(fresh)
  updatedBy.value = by
  clearTimeout(updatedTimer)
  updatedTimer = setTimeout(() => { updatedBy.value = null }, 6000)
  markEntitySeen('data_query', event.entity_id)
})
onBeforeUnmount(disposeRemote)

async function takeTheirs() {
  if (!conflict.value) return
  clearTimeout(saveTimer); saveTimer = null
  await adopt(conflict.value.current)
  markEntitySeen('data_query', route.params.queryId)
}
async function keepMine() {
  clearTimeout(saveTimer); saveTimer = null
  conflict.value = null
  await persist({ force: true })
}
const conflictMessage = computed(() => (conflict.value?.by === 'agent'
  ? t('live.query_changed_by_assistant') : t('live.query_changed_by_someone')))

// Accepting a proposal, here, where the query is open: the editor text, the
// autosave and the server move together. Setting the draft schedules the
// debounced save; that timer is cancelled and the write made at once, so
// there is exactly one PUT and the user is not left wondering for half a
// second whether it took. A proposal for some other query is declined and
// the composable writes it to the store directly.
const disposeApplier = proposals.registerApplier(async (p) => {
  const { projectId, queryId } = route.params
  if (p.projectId !== projectId || p.queryId !== queryId) return false
  if (p.lang) draft.lang = p.lang
  draft.query = p.query
  await nextTick()
  clearTimeout(saveTimer); saveTimer = null
  await save({ name: draft.name.trim() || 'Untitled', lang: draft.lang, query: p.query })
  return true
})
onBeforeUnmount(disposeApplier)

async function acceptProposal() { await proposals.accept() }

// The two doors into the assistant: "write it for me", always there for an
// editor, and "fix it" once a run has failed. Both only prefill the
// composer — the user sees the question and sends it themselves. The write
// prompt names no language: which store answers the question (the graph,
// the statistics, Virtuoso's legislation and Wikidata) is the assistant's
// call, and a prompt that said "Cypher" pinned it to the wrong one.
function askToWrite() {
  requestAssist({ prompt: t('studio_query.assist_prompt_write') })
}
function askToFix() {
  requestAssist({ prompt: t('studio_query.assist_prompt_fix', { error: run.error }) })
}

const activeEngine = computed(() => engine(draft.lang))
// A proposal may change the language as well as the text; while it is on
// screen the editor highlights it in the language it will be saved in.
const proposalSwitchesStore = computed(() => Boolean(
  proposalFor.value?.lang && proposalFor.value.lang !== draft.lang))
const proposedEngine = computed(() => engine(proposalFor.value?.lang || draft.lang))
const proposalLang = computed(() => (proposalSwitchesStore.value ? proposalFor.value.lang : draft.lang))
function pickLang(k) {
  const prev = engine(draft.lang)
  draft.lang = k
  if (!draft.query.trim() || draft.query === prev.sample) draft.query = engine(k).sample
}

async function execute() {
  // Also reached by the editor's Ctrl/Cmd+Enter, which the disabled Run
  // button does not cover: nothing runs (or autosaves) while a proposal waits.
  if (!draft.query.trim() || run.loading || proposalFor.value) return
  run.loading = true; run.error = null; run.result = null
  // Running saves what is run. The save and the run go out together, and
  // the result is shown once the save has landed: a reader who reloads
  // (or shares the link) as soon as the table appears must find the query
  // they just ran. Showing the result first let a fast run beat its own
  // save — a reload then opened the previous text (the STUDIO e2e flake).
  clearTimeout(saveTimer)
  const stored = persist().catch(() => {})
  try {
    const result = await runSource(draft.lang, draft.query)
    await stored
    run.result = result
  } catch (e) { run.error = e.message } finally { run.loading = false }
}

async function duplicate() {
  const copy = await studio.duplicateQuery(route.params.projectId, route.params.queryId)
  if (copy) router.push(`/studio/p/${route.params.projectId}/q/${copy.id}`)
}
async function remove() {
  if (!confirmDelete.value) { confirmDelete.value = true; setTimeout(() => { confirmDelete.value = false }, 3000); return }
  const pid = route.params.projectId
  await studio.deleteQuery(pid, route.params.queryId)
  router.replace(`/studio/p/${pid}`)
}
</script>

<template>
  <div v-if="ready && query" class="qview" data-testid="studio-query-view">
    <nav class="crumbs">
      <router-link to="/studio">{{ $t('studio_query.studio') }}</router-link>
      <span class="sep">/</span>
      <router-link :to="`/studio/p/${route.params.projectId}`">{{ project?.name }}</router-link>
    </nav>

    <div class="qhead">
      <input v-model="draft.name" class="qname" data-testid="query-name" spellcheck="false" :aria-label="$t('studio_query.query_name')" :readonly="!canEdit" />
      <div class="qactions">
        <button v-if="canEdit" type="button" class="sbtn" data-testid="query-duplicate" @click="duplicate">{{ $t('studio_query.duplicate') }}</button>
        <button v-if="canEdit" type="button" class="sbtn sbtn--danger" data-testid="query-delete" @click="remove">{{ confirmDelete ? $t('studio_query.confirm_delete') : $t('studio_query.delete') }}</button>
      </div>
    </div>

    <div class="qlangs" role="tablist" :aria-label="$t('studio_query.query_language')">
      <button
        v-for="e in ENGINES" :key="e.key" type="button" class="lang"
        :class="{ active: draft.lang === e.key }" :data-testid="'query-lang-' + e.key" :disabled="!!proposalFor"
        @click="pickLang(e.key)"
      >{{ e.label }}</button>
      <span class="qstore">→ {{ activeEngine.store }}</span>
      <button type="button" class="sbtn schema-toggle" data-testid="schema-toggle" @click="showSchema = !showSchema">{{ showSchema ? $t('studio_query.hide_schema') : $t('studio_query.schema') }}</button>
    </div>

    <div class="qbody">
      <div class="qedit">
        <LiveChangeBar
          v-if="removed"
          :message="$t('live.query_deleted')"
          test-id="query-removed"
        />
        <LiveChangeBar
          v-else-if="conflict"
          :message="conflictMessage"
          :primary-label="$t('live.load_latest')"
          :secondary-label="$t('live.keep_mine')"
          test-id="query-conflict"
          @primary="takeTheirs"
          @secondary="keepMine"
        />
        <LiveChangeBar
          v-else-if="updatedBy"
          tone="info"
          :message="updatedBy === 'agent' ? $t('live.updated_by_assistant') : $t('live.updated_by_someone')"
          test-id="query-updated"
        />
        <div v-if="proposalFor" class="qproposal" data-testid="query-proposal">
          <strong>{{ $t('studio_query.proposal_title') }}</strong>
          <p class="qproposal-why" data-testid="query-proposal-explanation">{{ proposalFor.explanation }}</p>
          <!-- The assistant picked a different store than the query had.
               Engine labels and stores are proper names, not prose. -->
          <p v-if="proposalSwitchesStore" class="qproposal-lang" data-testid="query-proposal-lang">
            {{ activeEngine.label }} → {{ proposedEngine.label }} · {{ proposedEngine.store }}
          </p>
          <p class="qproposal-note">{{ $t('studio_query.proposal_note') }}</p>
          <div class="qproposal-actions">
            <button type="button" class="sbtn sbtn--primary" data-testid="query-proposal-accept" :disabled="proposals.busy.value" @click="acceptProposal">
              {{ proposals.busy.value ? $t('studio_query.proposal_applying') : $t('studio_query.proposal_accept') }}
            </button>
            <button type="button" class="sbtn" data-testid="query-proposal-reject" @click="proposals.reject()">{{ $t('studio_query.proposal_reject') }}</button>
            <span v-if="proposals.error.value" class="qerr" data-testid="query-proposal-error">{{ $t('studio_query.proposal_error', { error: proposals.error.value }) }}</span>
          </div>
        </div>

        <QueryEditor v-model="draft.query" :lang="proposalLang" :placeholder="$t('studio_query.write_your_query_shortcut')" :proposal="proposalFor?.query ?? null" @run="execute" />

        <!-- Always offered to an editor, not only on an empty query: asking
             for a rewrite of a query that already has text is the common
             case. Hidden only while a proposal waits — the assistant is
             locked then, and the bar above is the decision to make. -->
        <div v-if="!proposalFor && canEdit" class="qassist" data-testid="query-assist-hint">
          <span>{{ $t('studio_query.assist_hint') }}</span>
          <button type="button" class="sbtn" data-testid="query-assist-ask" @click="askToWrite">{{ $t('studio_query.assist_ask') }}</button>
        </div>

        <div class="qrun">
          <button type="button" class="sbtn sbtn--primary" data-testid="query-run" :disabled="run.loading || !draft.query.trim() || !!proposalFor" @click="execute">
            {{ run.loading ? $t('studio_query.running') : $t('studio_query.run_query') }}
          </button>
          <kbd class="qhint">{{ 'Ctrl/Cmd+Enter' }}</kbd>
          <span v-if="run.result" class="qmeta" data-testid="query-meta">{{ $t('studio_query.rows_count', { count: fmtCount(run.result.rows.length) }, run.result.rows.length) }} · {{ $t('studio_query.columns_count', run.result.columns.length, { count: fmtCount(run.result.columns.length) }) }}</span>
          <span v-if="run.error" class="qerr" data-testid="query-error">{{ run.error }}</span>
          <button v-if="run.error && canEdit" type="button" class="sbtn" data-testid="query-assist-fix" @click="askToFix">{{ $t('studio_query.assist_fix') }}</button>
        </div>

        <div v-if="run.result" class="qresult" data-testid="query-result">
      <div v-if="!run.result.rows.length" class="qempty">{{ $t('studio_query.query_ran_no_rows') }}</div>
      <div v-else class="twrap">
        <table class="ttable">
          <thead><tr><th v-for="c in run.result.columns" :key="c">{{ c }}</th></tr></thead>
          <tbody>
            <tr v-for="(row, i) in run.result.rows.slice(0, 100)" :key="i">
              <td v-for="(cell, j) in row" :key="j">{{ cell }}</td>
            </tr>
          </tbody>
        </table>
        <div v-if="run.result.rows.length > 100" class="qtrunc">{{ $t('studio_query.showing_first_100_of') }} {{ run.result.rows.length }} {{ $t('studio_query.rows_2') }}</div>
      </div>
    </div>
      </div>
      <SchemaPanel v-if="showSchema" :lang="draft.lang" class="qschema" />
    </div>
  </div>
  <p v-else class="qloading" data-testid="query-loading">{{ $t('studio_query.loading') }}</p>
</template>

<style scoped>
.qview { max-width: 60rem; margin: 0 auto; padding: 0.5rem 1rem 4rem; }
.qloading { max-width: 60rem; margin: 2rem auto; padding: 0 1rem; color: var(--muted); }
.crumbs { font-size: 0.8rem; color: var(--muted); padding: 0.6rem 0; }
.crumbs a { color: var(--muted); text-decoration: none; }
.crumbs a:hover { color: var(--text); text-decoration: underline; }
.sep { margin: 0 0.4rem; }
.qhead { display: flex; align-items: center; gap: 1rem; justify-content: space-between; flex-wrap: wrap; }
.qname { font-size: 1.15rem; font-weight: 700; border: 1px solid transparent; border-radius: var(--radius); padding: 0.3rem 0.5rem; background: transparent; color: var(--text); flex: 1; min-width: 12rem; }
.qname:hover { border-color: var(--border); }
.qname:focus { border-color: var(--accent); outline: none; background: var(--bg); }
.qactions { display: flex; gap: 0.4rem; }
.qlangs { display: flex; align-items: center; gap: 0.4rem; margin: 0.7rem 0; flex-wrap: wrap; }
.lang { border: 1px solid var(--border); background: var(--bg); color: var(--muted); border-radius: var(--radius); padding: 0.3rem 0.7rem; font-size: 0.8rem; font-weight: 600; cursor: pointer; }
.lang.active { border-color: var(--accent); color: var(--text); background: color-mix(in srgb, var(--accent) 12%, var(--bg)); }
.qstore { font-size: 0.76rem; color: var(--muted); font-family: var(--font-mono); }
.editor { width: 100%; box-sizing: border-box; font-family: var(--font-mono); font-size: 0.85rem; border: 1px solid var(--border); border-radius: var(--radius); padding: 0.7rem; background: var(--bg); color: var(--text); resize: vertical; }
.qbody { display: grid; grid-template-columns: 1fr; gap: 1rem; margin-top: 0.3rem; }
@media (min-width: 900px) { .qbody { grid-template-columns: minmax(0, 1fr) 16rem; align-items: start; } }
.qedit { min-width: 0; }
.qschema { min-width: 0; }
.schema-toggle { margin-left: auto; }
.qhint { font-size: 0.7rem; color: var(--muted); font-family: var(--font-mono); }
.qrun { display: flex; align-items: center; gap: 0.8rem; margin-top: 0.7rem; flex-wrap: wrap; }
.qmeta { font-size: 0.78rem; color: var(--muted); font-family: var(--font-mono); }
.qerr { font-size: 0.82rem; color: #dc2626; }
.qproposal { border: 1px solid var(--accent); border-radius: var(--radius); padding: 0.7rem 0.9rem; margin-bottom: 0.6rem; background: color-mix(in srgb, var(--accent) 6%, var(--bg)); font-size: 0.85rem; }
.qproposal-why { margin: 0.3rem 0; }
.qproposal-lang { margin: 0 0 0.3rem; font-family: var(--font-mono); font-size: 0.78rem; color: var(--accent); }
.qproposal-note { margin: 0 0 0.6rem; color: var(--muted); font-size: 0.78rem; }
.qproposal-actions { display: flex; align-items: center; gap: 0.6rem; flex-wrap: wrap; }
.qassist { display: flex; align-items: center; gap: 0.8rem; flex-wrap: wrap; margin-top: 0.6rem; padding: 0.6rem 0.8rem; border: 1px dashed var(--border); border-radius: var(--radius); color: var(--muted); font-size: 0.82rem; }
.qresult { margin-top: 1rem; }
.qempty { color: var(--muted); font-size: 0.85rem; padding: 0.8rem; border: 1px dashed var(--border); border-radius: var(--radius); }
.twrap { overflow: auto; max-height: 26rem; border: 1px solid var(--border); border-radius: var(--radius); }
.ttable { border-collapse: collapse; width: 100%; font-size: 0.8rem; }
.ttable th, .ttable td { text-align: left; padding: 0.35rem 0.6rem; border-bottom: 1px solid var(--border); white-space: nowrap; }
.ttable th { background: var(--bezel); position: sticky; top: 0; font-weight: 600; }
.qtrunc { font-size: 0.74rem; color: var(--muted); padding: 0.4rem 0.6rem; }
.sbtn { border: 1px solid var(--border); background: var(--surface); color: var(--text); border-radius: var(--radius); padding: 0.4rem 0.85rem; font-size: 0.82rem; font-weight: 600; cursor: pointer; }
.sbtn--primary { background: var(--cta); color: var(--on-cta); border-color: var(--cta); }
.sbtn--danger { color: #dc2626; }
.sbtn:disabled { opacity: 0.5; cursor: default; }
</style>
