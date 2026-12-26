<script setup>
import { getAccessToken } from '../api/session.js'
import { ref, reactive, computed, nextTick, onMounted, onUnmounted, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { allowanceDate } from '../utils/answerRefusal.js'
import { marked } from 'marked'
import { validateProposal, executeProposal, PROPOSAL_TOOL_ACTIONS }
  from '../composables/useEditProposals.js'
import {
  getAssistConversationPage,
  listAssistConversations,
  createAssistConversation,
  renameAssistConversation,
  deleteAssistConversation,
  listAssistantModels,
  chooseAssistantModel,
  streamRequest,
  followAssistTurn,
  stopAssistTurn,
} from '../api/community.js'
import { apiError } from '../api/apiError.js'
import { useAssistantContext } from '../composables/useAssistantContext.js'
import { useAssistantOpen } from '../composables/useAssistantOpen.js'
import { useStudioProposal } from '../composables/useStudioProposal.js'
import { useSidebar } from '../composables/useSidebar.js'
import { useRoute, useRouter } from 'vue-router'
import routeManifest from '../generated/route-manifest.json'
import { navigableRoutes, isNavigable as isNavigablePath, describeRoute } from '../agent/routeManifest.js'
import { sanitizeMarkdown } from '../utils/sanitize.js'
import { useVisibleViewportHeight } from '../composables/useVisibleViewportHeight.js'

// Keeps `--visible-vh` on <html> in sync with the actual visible
// viewport height. The CSS for `.assist-panel` reads this var so the
// input row at the bottom of the flex column stays above the address
// bar on mobile browsers where `100vh` resolves to the *layout*
// viewport (the largest possible, chrome bars hidden). Belt + braces
// alongside the `dvh` fallback in the stylesheet.
useVisibleViewportHeight()

/*
 * Props are still accepted so existing callers and tests keep working,
 * but the panel is mounted once in the app shell now and has no parent to
 * hand it editor state. When a prop is absent it falls back to whatever
 * surface has registered itself in the shared assistant context — the
 * report editor does so while it is mounted, and withdraws on unmount.
 */
const props = defineProps({
  reportContext: { type: String, default: null },
  reportId: { type: String, default: null },
  editorState: { type: Object, default: null },
})

const ctx = useAssistantContext()

/*
 * The one query change the assistant has proposed and the user has not
 * decided on. Module state, not the panel's: the query view draws the
 * diff from the same object, and the lock it implies must survive the
 * user walking away from the query — the notice above the composer can
 * still settle it from anywhere. Pulled out as top-level refs so the
 * template sees them unwrapped.
 */
const studioProposal = useStudioProposal()
const studioLocked = studioProposal.locked
const studioBusy = studioProposal.busy
const studioPending = studioProposal.pending
/*
 * Router context is optional here, deliberately. This is a shell component
 * mounted once for the whole app, but it is also mounted directly in unit
 * tests that have no router — and a button that cannot render without one
 * is a button that breaks every test that touches it. Degrading to "no
 * navigation, rail assumed present" is the right failure: the panel still
 * works, it just cannot move the user.
 */
const route = useRoute()
const router = useRouter()

// The rail is absent on /login and present everywhere else, and its width
// changes when collapsed. The toggle sits beside it rather than on top of
// its account and collapse rows, so it has to know both.
const { collapsed: railCollapsed } = useSidebar()
const hasRail = computed(() => route?.path !== '/login')

/** Local guard before we move the user anywhere. */
function isNavigable(path) {
  return isNavigablePath(path, routeManifest)
}

// Script-scope translator. The template uses $t; the failure messages
// below are set from script, so they need the composable form.
const { t, te, locale } = useI18n()

const reportContext = computed(() => props.reportContext ?? ctx.reportContext.value)
const reportId = computed(() => props.reportId ?? ctx.reportId.value)
const editorState = computed(() => props.editorState ?? ctx.editorState.value)

/*
 * Which conversation the panel is showing.
 *
 * A report's chat is bound to its report and is not switchable — you are
 * discussing that report. Everywhere else the user picks, and `activeKey`
 * holds their choice; 'global' is the one everybody starts with and is what
 * a signed-out visitor gets, since they have no account to hang a list off.
 *
 * `contextKey` is what the surface on screen asks for: the article's chat
 * while editing one, the Studio project's while a Studio view is up, the
 * global thread otherwise — in that order, so a report open from inside a
 * project still talks about the report. A report handed in as a prop
 * (tests, legacy callers) counts the same as one registered in the shared
 * context, which is why the first branch is decided here and only the
 * rest is left to the context's own key.
 */
const contextKey = computed(() => (
  reportId.value ? `report:${reportId.value}` : ctx.conversationKey.value
))
const activeKey = ref(contextKey.value)
const conversations = ref([])
const switcherOpen = ref(false)
const renamingKey = ref('')
const renameDraft = ref('')

function conversationKey() {
  return activeKey.value
}

// The page's report chat is the DEFAULT on a report page, not a cage: the
// user can switch to any of their chats from the switcher. Before this the
// switcher was hidden on report pages entirely, so a prompt sent while
// editing landed in a chat that was invisible from everywhere else — the
// "my prompt disappeared into a hidden chat" report (2026-08-28).
watch(contextKey, (wanted) => {
  if (activeKey.value !== wanted) {
    activeKey.value = wanted
    messages.value = []
    olderCursor.value = ''
    hasOlder.value = false
    if (open.value) loadConversation()
  }
})

const activeTitle = computed(() => {
  const found = conversations.value.find(c => c.conversation_key === activeKey.value)
  if (found?.title) return found.title
  // A project's chat is named after the project until the user renames it.
  // The server mints these keys without a title, and "New chat" over a
  // thread that is plainly about one project reads as the panel having
  // lost track of where it is.
  const studio = ctx.studioContext.value
  if (studio && activeKey.value === `studio:${studio.projectId}`) {
    return t('assist.studio_chat', { name: studio.projectName })
  }
  return ''
})

async function toggleSwitcher() {
  switcherOpen.value = !switcherOpen.value
  if (switcherOpen.value) await loadConversationList()
}

// Chats started on this page that the server's list may not include yet.
const createdHere = new Set()
let listRequest = 0

// The switcher reads a page at a time. It used to fetch every conversation
// the user ever had — 690 rows for an account that simply used the assistant.
const LIST_PAGE_SIZE = 50
const listCursor = ref('')
const listHasMore = ref(false)
const loadingMoreChats = ref(false)

async function loadConversationList() {
  // Signed-out visitors have no account, so no list and no switcher. The
  // panel still works — it just has the one ephemeral thread. (This used
  // to also bail on report chats, which is what kept the switcher empty
  // — and prompts stranded — on report pages.)
  if (!signedIn.value) return
  const ask = ++listRequest
  let fresh
  let page = null
  try {
    page = await listAssistConversations({ limit: LIST_PAGE_SIZE })
    fresh = page?.conversations || []
  } catch {
    fresh = []
  }
  // A later request is on its way; its answer is the one to show.
  if (ask !== listRequest) return
  listCursor.value = page?.next_before || ''
  listHasMore.value = Boolean(page?.has_more)
  // "New chat" then opening the switcher races the create: the list can be
  // answered before the new chat commits. Replacing the rows with that answer
  // dropped the chat just made, and with it any rename open on its row.
  const listed = new Set(fresh.map(c => c.conversation_key))
  for (const key of listed) createdHere.delete(key)
  const pending = conversations.value.filter(c => createdHere.has(c.conversation_key))
  conversations.value = [...pending, ...fresh]
}

// Append the next page. A reload of the list started while this was in flight
// owns the rows now, so its answer wins and this page is dropped.
async function loadMoreConversations() {
  if (loadingMoreChats.value || !listHasMore.value || !listCursor.value) return
  const ask = listRequest
  loadingMoreChats.value = true
  try {
    const page = await listAssistConversations({
      before: listCursor.value, limit: LIST_PAGE_SIZE,
    })
    if (ask !== listRequest) return
    const shown = new Set(conversations.value.map(c => c.conversation_key))
    const next = (page?.conversations || []).filter(c => !shown.has(c.conversation_key))
    conversations.value = [...conversations.value, ...next]
    listCursor.value = page?.next_before || ''
    listHasMore.value = Boolean(page?.has_more)
  } catch {
    // Leave listHasMore as it is: a failed fetch is worth another click.
  } finally {
    loadingMoreChats.value = false
  }
}

async function switchConversation(key, { fromList = false } = {}) {
  // Closing the switcher belongs to picking FROM it. Starting a new chat
  // also switches, and closing there fights the user: they click New, open
  // the switcher to rename what they just made, and the still-running create
  // closes it under them a moment later.
  if (key === activeKey.value) {
    if (fromList) switcherOpen.value = false
    return
  }
  // The turn running here keeps running; switching back picks it up again.
  detachTurn()
  activeKey.value = key
  if (fromList) switcherOpen.value = false
  // Each chat is its own topic: nothing carries over, so drop what is on
  // screen before the new history lands rather than letting the two mix.
  messages.value = []
  olderCursor.value = ''
  hasOlder.value = false
  await loadConversation()
}

async function startNewConversation() {
  try {
    const created = await createAssistConversation('')
    createdHere.add(created.conversation_key)
    conversations.value = [created, ...conversations.value]
    await switchConversation(created.conversation_key)
  } catch {
    error.value = t('assist.conversation_create_failed')
  }
}

function beginRename(key, current) {
  renamingKey.value = key
  renameDraft.value = current || ''
  // The input replaces the row via v-if, so it does not exist yet —
  // focus it (and select the old name for overwrite) once it does. An
  // `autofocus` attribute is unreliable on dynamically inserted nodes.
  nextTick(() => {
    const el = document.querySelector(
      '[data-testid="assist-conversation-rename-input"]')
    if (el) { el.focus(); el.select() }
  })
}

async function commitRename() {
  const key = renamingKey.value
  const title = renameDraft.value.trim()
  renamingKey.value = ''
  if (!key || !title) return
  try {
    await renameAssistConversation(key, title)
    const row = conversations.value.find(c => c.conversation_key === key)
    if (row) row.title = title
  } catch {
    error.value = t('assist.conversation_rename_failed')
  }
}

// Delete is irreversible and, on a phone, one thumb-width from Rename.
// First tap arms the button (it turns red and says so); a second tap
// within 3s deletes; doing nothing disarms. No window.confirm — it is
// jarring, unstylable, and swallowed by some embedded webviews.
const confirmingDelete = ref('')
let confirmDisarm = null

async function removeConversation(key) {
  if (confirmingDelete.value !== key) {
    confirmingDelete.value = key
    clearTimeout(confirmDisarm)
    confirmDisarm = setTimeout(() => { confirmingDelete.value = '' }, 5000)
    return
  }
  clearTimeout(confirmDisarm)
  confirmingDelete.value = ''
  try {
    await deleteAssistConversation(key)
    createdHere.delete(key)
    conversations.value = conversations.value.filter(c => c.conversation_key !== key)
    // Deleting the one you are reading leaves nothing on screen, so fall
    // back to the conversation everybody has rather than an empty panel
    // with no way out.
    if (key === activeKey.value) await switchConversation('global')
  } catch {
    error.value = t('assist.conversation_delete_failed')
  }
}

// `applied` carries the executed proposal so the parent can decide
// what to do next (re-pull metadata vs. persist editor content).
// `refresh` is kept for legacy callers but is no longer emitted by
// applyProposal — the old behaviour blew away unsaved local edits
// because the parent re-fetched the entire report from the server.
const rawEmit = defineEmits(['insert', 'refresh', 'applied', 'storyWritten', 'beforeTurn'])

/*
 * Mounted globally there is no parent listening, so an emit alone would
 * drop the proposal on the floor. Forward to the registered handler too;
 * whichever surface can actually act on it gets it.
 */
function emit(event, payload) {
  rawEmit(event, payload)
  const handler = ctx.handlers.value?.[event]
  // Returned so a caller can wait for it: accept-all applies cards one after
  // another, and each one's save must land before the next is applied, or
  // they save on top of the same revision and bury each other (2026-11-19:
  // five chart cards, one chart left).
  return typeof handler === 'function' ? handler(payload) : undefined
}

// Shared with the phone's tab bar, which opens the panel from outside it
// (see useAssistantOpen). A panel starts closed: the shell mounts one, and
// whatever an earlier one left open is not this one's state. Set here,
// before the watchers below, so a request handed in before mount
// (assistRequest, immediate) still opens it.
const { open } = useAssistantOpen()
open.value = false

// The built-in model picker. Loaded when the panel is first opened rather
// than on mount: this component is mounted on every page, and a request
// per page-load for a control nobody has looked at yet is not worth it.
const models = ref([])
const selectedModel = ref('')
// False when the user has their own provider key: the turn spends that,
// so the built-in choice would change nothing and the picker stays hidden.
const modelChoiceApplies = ref(false)
const modelsLoaded = ref(false)
const modelBusy = ref(false)
// Teleport target only exists client-side; the panel is closed during SSR.
const mounted = ref(false)
const input = ref('')
const inputEl = ref(null)

// How long a signed-out visitor's message may be. Mirrors
// ANONYMOUS_MAX_PROMPT_CHARS in fontem-community-api
// (src/assistant/service.py); the server refuses anything longer with a 422
// naming the number, so the worst a drift can do is show the user that
// message instead of stopping them at the input.
const ANONYMOUS_MAX_PROMPT_CHARS = 1000

// Whether there is a session at all. Read on demand rather than held: the
// token can be cleared by a 401 anywhere in the app, and a stale `true`
// here would offer the full-size input to someone the server will refuse.
const signedIn = computed(() => {
  // `mounted` is in the dependency list on purpose — getAccessToken() reads
  // storage, which does not exist during SSR, and the panel renders closed
  // there. Touching it makes this recompute once the client takes over.
  void mounted.value
  return Boolean(getAccessToken())
})

const promptLimit = computed(() =>
  signedIn.value ? null : ANONYMOUS_MAX_PROMPT_CHARS)

// Only worth showing as the user approaches it; a counter sitting at
// 3/1000 is noise on every keystroke.
const showCounter = computed(() =>
  promptLimit.value !== null && input.value.length > promptLimit.value * 0.8)

// Auto-grow the textarea up to ``--assist-input-max-h`` (8 lines /
// ~12rem). Past that the box stops growing and scrolls vertically.
// We measure scrollHeight on every input event after collapsing
// height to 0 so the new measurement reflects the current content
// rather than the previous (taller) box.
function autoGrow() {
  const el = inputEl.value
  if (!el) return
  el.style.height = '0px'
  const max = parseFloat(
    getComputedStyle(el).getPropertyValue('max-height'),
  ) || el.scrollHeight
  el.style.height = Math.min(el.scrollHeight, max) + 'px'
}

// Watch for programmatic resets (e.g. after send) so the textarea
// shrinks back to one row instead of staying at the multi-line size.
watch(input, async (v) => {
  if (v === '') {
    await nextTick()
    autoGrow()
  }
})
const loading = ref(false)
const messages = ref([])

// One shape for a tool-call proposal, used both mid-stream (the moment a
// status event carries one) and at the final merge.
function mapToolProposal(p) {
  return {
    action: p.action,
    params: { content: p.content, ...p },
    description: p.description || `${p.action}: ${(p.content || '').slice(0, 80)}`,
  }
}
/**
 * A proposal card is drawn from the `tool_use` event — before the server
 * has run the call. When the result turns out to be a refusal, the card
 * must stop being applicable: the server validates a widget precisely so
 * that "a card that reaches the user is one that will render", and an
 * Apply button over a refused call defeats that. It happened for real —
 * a widget for an entity id the model invented was refused server-side,
 * kept its Apply button, and went into a published story as a dead
 * embed.
 */
/**
 * Fill a card in from what the SERVER computed, not from the model's args.
 *
 * A `replace_part` card is drawn from a call carrying start/end/new_text,
 * but the thing the editor applies is the revised document, which only the
 * server can produce — it holds the stored article the offsets were
 * measured against. Same for `at_block`, the editor-side position derived
 * from the model's `at_char`.
 *
 * Without this the card is drawn, Apply is offered, and nothing lands:
 * exactly the "model proposes an action the frontend doesn't handle"
 * failure the action-parity test exists to prevent, arriving through the
 * params instead of the action name.
 */
function enrichProposalFromResult(r) {
  const action = PROPOSAL_TOOL_ACTIONS[r?.tool]
  if (!action) return
  let parsed
  try { parsed = JSON.parse(r.result || '{}') } catch { return }
  if (!parsed || parsed.error) return
  const carried = {}
  if (parsed.content_json !== undefined) carried.content_json = parsed.content_json
  if (parsed.at_block !== undefined) carried.at_block = parsed.at_block
  // The chart's name, for the line that tells the agent what was decided.
  if (parsed.plot_name !== undefined) carried.plot_name = parsed.plot_name
  if (!Object.keys(carried).length) return
  const key = argsKey(r.args)
  for (const msg of messages.value) {
    for (const p of msg.proposals || []) {
      if (p.action !== action || p.applied || p.refused) continue
      if (r.args && Object.keys(r.args).length &&
          argsKey(proposalArgs(p)) !== key) continue
      p.params = { ...p.params, ...carried }
      return
    }
  }
}

/**
 * An edit the server saved itself (any story but the one under review in
 * the editor). There is no card for it; the bubble says where it went, and
 * when the story is the one open here, the editor is told to reload it.
 */
function noteSavedStory(r, bubble) {
  let parsed
  try { parsed = JSON.parse(r?.result || '{}') } catch { return }
  if (!parsed?.saved || !parsed.story_id) return
  const open = parsed.story_id === reportId.value
  if (bubble) bubble.saved = { storyId: parsed.story_id, open }
  if (open) emit('storyWritten', { storyId: parsed.story_id, revision: parsed.revision || null })
}

function markRefusedProposal(r) {
  const action = PROPOSAL_TOOL_ACTIONS[r?.tool]
  if (!action) return
  let reason
  try {
    const parsed = JSON.parse(r.result || '{}')
    if (!parsed || !parsed.error) return
    reason = String(parsed.error)
  } catch { return }
  const key = argsKey(r.args)
  for (const msg of messages.value) {
    for (const p of msg.proposals || []) {
      if (p.action !== action || p.applied || p.refused) continue
      // Match on the arguments when the server echoed them; a turn can
      // propose two widgets and only one of them be refused.
      if (r.args && Object.keys(r.args).length &&
          argsKey(proposalArgs(p)) !== key) continue
      p.refused = true
      p.refusedReason = reason
      return
    }
  }
}

/**
 * The server's verdict on a proposed query.
 *
 * The card was drawn from the tool_use event with `checking` set, and
 * nothing on it is clickable until this arrives. `proposed` means the text
 * ran against the engine: it becomes THE pending proposal — there is only
 * ever one, the model speaking again replaces what it said before, and the
 * earlier card says so — and the composer locks until the user decides.
 * An error was already written on the card by markRefusedProposal; here it
 * only stops checking.
 */
function settleProposedQuery(r) {
  if (PROPOSAL_TOOL_ACTIONS[r?.tool] !== 'propose_query') return
  let parsed
  try { parsed = JSON.parse(r.result || '{}') } catch { return }
  // Still checking, refused or not: markRefusedProposal ran first and may
  // already have written the verdict on the card this is looking for.
  const found = findProposalCard('propose_query', r.args, (p) => p.checking)
  if (!found) return
  found.checking = false
  if (!parsed || !parsed.proposed) return
  for (const msg of messages.value) {
    for (const p of msg.proposals || []) {
      if (p === found || p.action !== 'propose_query') continue
      if (p.applied || p.refused || p.checking) continue
      p.superseded = true
    }
  }
  // The args the server echoed are the ones it validated; the card's copy
  // came from the tool_use event and is the fallback.
  const args = r.args && Object.keys(r.args).length ? r.args : proposalArgs(found)
  studioProposal.propose({
    projectId: args.project_id,
    queryId: args.query_id,
    query: args.query,
    explanation: args.explanation,
    // The store the model chose, if it switched one; absent keeps the
    // open query's language.
    lang: args.lang,
  })
  studioCard = { proposal: found, seq: studioProposal.pending.value?.seq }
}

/**
 * A card still checking when the turn is over never got its verdict: the
 * stream broke, or the tool answered without a result event. It must not
 * stay clickable — nothing was validated and nothing is pending, so an
 * Apply on it would land on air.
 */
function settleUnconfirmedQueries(bubbles) {
  for (const b of bubbles) {
    for (const p of b.proposals || []) {
      if (p.action !== 'propose_query' || !p.checking) continue
      p.checking = false
      p.refused = true
      p.refusedReason = t('assist.proposal_unconfirmed')
    }
  }
}

/**
 * The first card for `action` that `live` admits and whose arguments are
 * the ones the server echoed — the rule markRefusedProposal applies, with
 * the liveness test pluggable. Cards have no id; action + args is what
 * ties a result back to the tool_use that drew the card.
 */
function findProposalCard(action, args, live = (p) => !p.applied && !p.refused) {
  const key = argsKey(args)
  for (const msg of messages.value) {
    for (const p of msg.proposals || []) {
      if (p.action !== action || !live(p)) continue
      if (args && Object.keys(args).length && argsKey(proposalArgs(p)) !== key) continue
      return p
    }
  }
  return null
}

/**
 * Arguments as a comparable string. Keys sorted: the card's copy comes from
 * the server's proposal dict and the result's from the model's call, and
 * the two are not guaranteed to spell the same object in the same order.
 */
function argsKey(args) {
  const sorted = {}
  for (const k of Object.keys(args || {}).sort()) sorted[k] = args[k]
  return JSON.stringify(sorted)
}

/** The args as the server saw them — the card carries them flattened. */
function proposalArgs(p) {
  const out = {}
  for (const [k, v] of Object.entries(p.params || {})) {
    if (k === 'action' || k === 'content' || v === undefined) continue
    out[k] = v
  }
  return out
}

const error = ref(null)
// Set from the server's `meta` stream event on reduced (signed-out)
// turns; shown as a persistent banner above the conversation.
const signedOutNotice = ref(null)
const messagesEl = ref(null)

// Matches the server's default page. Enough to fill a tall panel with
// room to scroll, which is what makes the first scroll-up feel like
// history rather than a loading state.
const PAGE_SIZE = 30

// "Bypass permissions" / accept-all mode. When on, every propose_edit
// proposal that comes back from a tool call is applied as soon as it
// lands — no Apply/Dismiss prompt. Stored in localStorage so power
// users don't toggle it every session. Off by default: applying
// destructive edits without explicit consent is a strong signal we
// only want behind an opt-in.
const BYPASS_KEY = 'fontem-assist-bypass-permissions'
const bypassPermissions = ref(
  typeof localStorage !== 'undefined'
    && localStorage.getItem(BYPASS_KEY) === '1',
)
watch(bypassPermissions, (on) => {
  if (typeof localStorage === 'undefined') return
  if (on) localStorage.setItem(BYPASS_KEY, '1')
  else localStorage.removeItem(BYPASS_KEY)
})

// Streaming status — now shows real tool activity
const streamPhase = ref(null)
const streamDetail = ref('')
const streamElapsed = ref(0)
let elapsedTimer = null
// "12s" / "12 s": the elapsed seconds as a unit in the UI language.
const streamElapsedText = computed(() => new Intl.NumberFormat(locale.value || undefined, {
  style: 'unit', unit: 'second', unitDisplay: 'narrow',
}).format(streamElapsed.value))

// Configure marked for safe rendering
marked.setOptions({ breaks: true, gfm: true })

/** Size of what the model got back, for the collapsed line. */
function formatBytes(n) {
  if (!n) return ''
  if (n < 1024) return `${n} B`
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`
  return `${(n / (1024 * 1024)).toFixed(1)} MB`
}

function renderMarkdown(text) {
  if (!text) return ''
  return sanitizeMarkdown(marked.parse(text))
}

// Cached per message: the template re-evaluates its bindings on EVERY
// reactive tick — each streamed chunk, each tool event, each second of the
// elapsed timer — and an uncached call here re-parsed and re-sanitized
// every assistant message in the transcript each time. On a long
// investigation turn that is O(chunks x history) markdown work on the
// main thread; the tab froze and died (2026-08-28). With the cache, a
// message pays for rendering only when ITS text actually changed.
function renderedHtml(msg) {
  if (!msg.text) return ''
  // While a message is still streaming, re-render every ~400 grown chars
  // rather than every chunk: rendering the whole growing text per chunk
  // is quadratic in the answer length. The final render (msg.final) is
  // exact; a stream that never finalises still converges within 400
  // chars of the truth.
  const grownEnough = msg.text.length - (msg._htmlLen || 0) >= 400
  const changed = msg._htmlFor !== msg.text
  if (changed && (msg.final || grownEnough || !msg._html)) {
    msg._html = renderMarkdown(msg.text)
    msg._htmlFor = msg.text
    msg._htmlLen = msg.text.length
  }
  return msg._html
}

function toggle() {
  open.value = !open.value
  if (open.value) loadModels()
}

async function loadModels() {
  if (modelsLoaded.value) return
  modelsLoaded.value = true          // set first: one attempt, not one per open
  try {
    const data = await listAssistantModels()
    models.value = data.models || []
    selectedModel.value = data.selected || ''
    modelChoiceApplies.value = data.active !== false
  } catch {
    // A picker that will not load is not worth an error message in a chat
    // window — the assistant still works on whatever the default is.
    models.value = []
  }
}

async function pickModel(id) {
  if (!id || id === selectedModel.value || modelBusy.value) return
  const previous = selectedModel.value
  selectedModel.value = id
  modelBusy.value = true
  try {
    const res = await chooseAssistantModel(id)
    selectedModel.value = res.selected || id
  } catch {
    // Put it back rather than lying. With :value bound the DOM follows
    // selectedModel, so reverting the ref reverts the visible control.
    selectedModel.value = previous
  } finally {
    modelBusy.value = false
  }
}

function close() {
  open.value = false
}

function startElapsedTimer() {
  const start = Date.now()
  streamElapsed.value = 0
  elapsedTimer = setInterval(() => {
    streamElapsed.value = Math.round((Date.now() - start) / 1000)
  }, 1000)
}

function stopElapsedTimer() {
  if (elapsedTimer) {
    clearInterval(elapsedTimer)
    elapsedTimer = null
  }
  streamPhase.value = null
  streamDetail.value = ''
  streamElapsed.value = 0
}

onUnmounted(stopElapsedTimer)

// ── Conversation loading ──────────────────────────────────────
// History is owned and persisted server-side by the assistant module.
// We just hydrate the UI with whatever it returns for this report.

// Cursor for the next older page, and whether there is one. Empty cursor
// with hasOlder true means "not asked yet".
const olderCursor = ref('')
const hasOlder = ref(false)
const loadingOlder = ref(false)

/*
 * Tool rows rehydrate into the same bubbles the live stream draws.
 * They used to exist only as SSE events, so reloading the page lost every
 * trace of what the agent had actually done — which is the evidence, not
 * the decoration. The result was never stored, so the bubble shows the call
 * and its arguments and says so.
 */
/*
 * The reasoning that led to a row is stored ON that row — the tool call it
 * motivated, or the answer — so a reloaded conversation shows each block
 * where it happened instead of all of them stacked above the reply. Folded,
 * because on reload the reasoning is history, not the thing being watched.
 */
/** Close every block still open, now that something follows them.
 *
 * Reasoning folds; an answer bubble is marked final so `renderedHtml` gives
 * it an exact render rather than the throttled one it had while streaming.
 *
 * Every open block, not just the last entry: on an error the error bubble is
 * pushed before the turn's `finally` runs, so "close the last one" would
 * leave what preceded it hanging. At most one of each is ever open. */
function sealOpenBlocks() {
  for (const m of messages.value) {
    if (m.role === 'reasoning' && !m.done) m.done = true
    if (m.role === 'assistant' && !m.final) m.final = true
  }
}

/** The answer bubble to append prose to — a NEW one if anything has happened
 * since the last piece of prose.
 *
 * A turn is not prose-then-tools. It is prose, a tool, more prose, another
 * tool, and the answer, and every one of those happened at a moment. One
 * bubble per turn put all of the prose at the position of its FIRST chunk,
 * so every tool call rendered after the whole answer no matter when it ran:
 * "Let me look that up. Found it." above a search the model did between
 * those two sentences. */
function currentAssistBubble() {
  const last = messages.value[messages.value.length - 1]
  if (last?.role === 'assistant') return last
  sealOpenBlocks()
  const bubble = reactive({ role: 'assistant', text: '' })
  messages.value.push(bubble)
  return bubble
}

function toBubbles(m) {
  const bubble = toBubble(m)
  const reasoning = m.extras?.reasoning
  return reasoning ? [{ role: 'reasoning', text: reasoning, done: true }, bubble] : [bubble]
}

function toBubble(m) {
  return m.role === 'tool'
    ? {
        role: 'tool',
        name: m.content,
        detail: toolStep(m.content),
        running: false,
        args: m.extras?.args || {},
        bytes: m.extras?.bytes || 0,
        truncated: Boolean(m.extras?.truncated),
        elapsed: m.extras?.elapsed,
        result: '',
        historical: true,
      }
    : { role: m.role, text: m.content }
}

async function loadConversation({ resume = true } = {}) {
  const key = conversationKey()
  if (!key) return
  try {
    // A page, not the transcript. Opening a conversation used to cost more
    // every time it was used; now it costs the same on day one and day two
    // hundred.
    const page = await getAssistConversationPage(key, { limit: PAGE_SIZE })
    if (page && Array.isArray(page.messages) && page.messages.length > 0) {
      messages.value = page.messages.flatMap(toBubbles)
      olderCursor.value = page.next_before || ''
      hasOlder.value = Boolean(page.has_more)
      await nextTick()
      scrollToBottom()
    } else {
      hasOlder.value = false
    }
    // Still working on the last message: opened, or reloaded, mid-turn.
    // Not awaited: the history is already on screen.
    if (resume && page?.active_turn && key === conversationKey()) resumeTurn(page.active_turn)
  } catch {
    // Silent fail — conversation just won't be restored
  }
}

/*
 * Pull the previous page and put it above what is already there, without
 * moving what the reader is looking at.
 *
 * Prepending changes scrollHeight, and the browser keeps scrollTop, so the
 * view jumps by exactly the height of the inserted block. Measuring
 * scrollHeight before and after and adding the difference back is what makes
 * the older messages appear above rather than under the cursor.
 */
async function loadOlder() {
  if (loadingOlder.value || !hasOlder.value) return
  const key = conversationKey()
  if (!key) return
  const el = messagesEl.value
  const before = el ? el.scrollHeight : 0
  loadingOlder.value = true
  try {
    const page = await getAssistConversationPage(key, {
      before: olderCursor.value, limit: PAGE_SIZE,
    })
    const older = (page?.messages || []).flatMap(toBubbles)
    if (older.length) {
      messages.value = [...older, ...messages.value]
      olderCursor.value = page.next_before || ''
      hasOlder.value = Boolean(page.has_more)
      await nextTick()
      // Re-read the ref rather than reusing `el`: if Vue re-created the
      // scroll container while the page was in flight, the captured node is
      // detached and the correction lands on an element nobody can see.
      const after = messagesEl.value
      if (after) after.scrollTop += after.scrollHeight - before
    } else {
      hasOlder.value = false
    }
  } catch {
    // Leave hasOlder alone: a failed fetch is worth retrying on the next
    // scroll, unlike an empty page, which means there is genuinely no more.
  } finally {
    loadingOlder.value = false
  }
}

onMounted(() => {
  // Gate the Teleport: <body> is not a mountable target during SSR, and
  // the panel is closed then anyway.
  mounted.value = true
  document.addEventListener('visibilitychange', onVisibility)
  loadConversation()
})

onUnmounted(() => {
  document.removeEventListener('visibilitychange', onVisibility)
  // The turn runs on without us; only the connection goes.
  if (following) {
    following.detached = true
    following.abort?.abort()
  }
})

// ── Send message ─────────────────────────────────────────────

// `decisions`: the line that hands a turn back to the agent once the user
// has decided everything it asked (see handOver). A form submit passes its
// event here, which is not a string.
async function send(decisions) {
  const resuming = typeof decisions === 'string'
  const text = (resuming ? decisions : input.value).trim()
  // Locked while a proposed query awaits the user's decision. The next
  // turn would show the model the editor's text, which is not the text it
  // just proposed and not yet the text the user has kept either.
  if (!text || loading.value || studioLocked.value) return

  messages.value.push({ role: 'user', text, decisions: resuming })
  if (!resuming) {
    input.value = ''
    // Typing something else is moving on: the cards stay, the resume goes.
    handOver = null
  }
  loading.value = true
  error.value = null
  streamPhase.value = 'connecting'
  streamDetail.value = t('assist.phase.connecting')
  startElapsedTimer()

  await nextTick()
  scrollToBottom()

  const turn = newTurn(conversationKey())
  following = turn

  try {
    // Accept-all: the server will save its edits to the open story on top
    // of the SAVED draft, so whatever the author typed since must be saved
    // first, or the reload that follows the assistant's edit replaces it.
    if (bypassPermissions.value) await emit('beforeTurn')
    // Through the session-aware client, not a bare fetch: an expired
    // access token must hit the silent-refresh path here exactly as it
    // does on every other API call. Before this, the panel's token went
    // stale independently and the server (which used to treat a bad
    // token as "no token") answered with the signed-out assistant —
    // navigate-only, no memory — while the panel looked like the full
    // one. That session "investigated" nothing and could not understand
    // "continue".
    turn.abort = new AbortController()
    const res = await streamRequest('/assist/chat/stream', {
        message: text,
        conversation_key: conversationKey(),
        // The article on screen. The server used to read this out of the
        // conversation key, which is a different thing the moment you
        // pick another thread from the switcher — in production that
        // pointed the assistant's document tools at a deleted story
        // while the author sat in a perfectly readable article.
        report_id: reportId.value || null,
        // Accept-all: the server saves its edits to the open story instead
        // of proposing them as cards, and the editor reloads them.
        auto_apply: Boolean(bypassPermissions.value),
        // Whether there is an editor to propose into. The server scopes
        // propose_edit out of the tool array unless this is true, so
        // omitting it did not merely lose a hint — it removed the tool.
        // The model, asked to use a tool it had never been given, narrated
        // instead: "the string has been added to the report as requested".
        // ASSIST-20 failed on exactly that, and it read for a long time as
        // the model declining to call a tool it was in fact never offered.
        //
        // executeProposal needs reportId AND editorState to apply an edit,
        // so that pair IS the condition for the tool to be useful — not a
        // separate flag that can drift away from it.
        has_editor: Boolean(reportId.value && editorState.value),
        context_block: reportContext.value,
        // The Studio project and the open query, while a Studio view is
        // on screen; the key is simply absent otherwise. The server offers
        // the propose tool only when this carries a query — leave it out
        // and the model narrates a change it was never able to make, the
        // has_editor story one floor down.
        studio: ctx.studioTurnPayload(),
          // Where the user is, and every page they can reach. Sent from
          // here rather than held server-side so there is one source of
          // truth: this is the same generated manifest the app routes
          // with, so the backend can never authorise a path this build
          // cannot serve.
          nav: {
            current: route?.fullPath,
            title: typeof document !== 'undefined' ? document.title : undefined,
            routes: navigableRoutes(routeManifest),
          },
    }, { signal: turn.abort.signal })

    if (!res.ok) throw new Error(await refusalText(res))
    await follow(res, turn)
    if (!turn.detached) await finishTurn(turn)
  } catch (err) {
    if (!turn.detached) {
      error.value = err.message
      if (!turn.assistMsg) {
        messages.value.push({ role: 'error', text: err.message })
      }
    }
  } finally {
    if (following === turn) following = null
    if (!turn.detached) {
      activeTurnId.value = null
      settleUnconfirmedQueries(turn.turnBubbles)
      loading.value = false
      stopElapsedTimer()
      sealOpenBlocks()
      // The throttled renderer skips intermediate states; the turn's last
      // state must always be exact.
      await nextTick()
      scrollToBottom()
    }
  }
}

// ── Turns that outlive the connection ────────────────────────
// A signed-in turn runs on the server whether or not this panel is connected
// (community-api src/assistant/turns.py). On a phone, switching to another app
// drops the connection; the turn used to die with it (2026-11-20). Now the
// stream names its turn and numbers its events, and the panel reads on from
// the last number it saw when the connection comes back. A signed-out
// visitor's turn still runs inside its request and has no id: when its
// stream ends, it has ended.

/** The turn this panel is following, if any. Plain, not reactive: the
 *  template only needs `activeTurnId`. */
let following = null
/** The running turn's id, for the Stop button. */
const activeTurnId = ref(null)
const stopping = ref(false)

/** No bytes for this long means the connection is dead even if the browser
 *  has not noticed: the server sends a keepalive every 15 seconds. */
const SILENCE_MS = 40_000
/** How long to wait before each reconnect, by how many have failed in a row. */
const RECONNECT_DELAYS_MS = [250, 1000, 2000, 5000, 10_000]
/** Failed reconnects in a row before giving up. The turn carries on anyway,
 *  and reopening the conversation shows how it ended. */
const MAX_RECONNECTS = 30
/** What a turn followed only to learn when it ends still acts on: the steps
 *  it already took are in the history, the rest arrives with the reload. */
const QUIET_EVENTS = new Set(['turn', 'status', 'error', 'stopped', 'done'])

function newTurn(key) {
  return {
    key,
    id: null,
    lastSeq: 0,
    assistMsg: null,
    turnText: '',
    // Every answer bubble this turn, in order. The turn's prose is no
    // longer one bubble, and the end-of-stream work -- parsing, accept-all
    // -- is about the TURN, not about whichever bubble happened to be last.
    turnBubbles: [],
    // Pages the agent asked to open this turn: decisions, like its cards.
    turnNavs: [],
    toolMsg: null,
    done: false,
    stopped: null,
    lost: false,
    reconnected: false,
    detached: false,
    quiet: false,
    abort: null,
  }
}

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))

function pageHidden() {
  return typeof document !== 'undefined' && document.visibilityState === 'hidden'
}

/** Resolves once the page is visible: a hidden page's requests are the ones
 *  a phone suspends, so reconnecting then only fails again. */
function untilVisible() {
  if (!pageHidden()) return Promise.resolve()
  return new Promise((resolve) => {
    const onChange = () => {
      if (pageHidden()) return
      document.removeEventListener('visibilitychange', onChange)
      resolve()
    }
    document.addEventListener('visibilitychange', onChange)
  })
}

/** Back on screen: drop the connection we have, which a phone may have killed
 *  without telling us, and read on from the last event at once. */
function onVisibility() {
  if (!pageHidden() && following?.id && !following.done) following.abort?.abort()
}

/** Read one connection's events into the turn, until it ends or goes silent. */
async function readStream(res, turn) {
  const reader = res.body.getReader()
  const decoder = new TextDecoder()
  let buffer = ''
  let watchdog = null
  // Only for a turn with an id: those streams send keepalives. A visitor's
  // stream does not, and a long tool call is silence there, not a dead line.
  const arm = () => {
    clearTimeout(watchdog)
    if (turn.id) watchdog = setTimeout(() => turn.abort?.abort(), SILENCE_MS)
  }
  arm()
  try {
    while (true) {
      const { done, value } = await reader.read()
      if (done) break
      arm()
      buffer += decoder.decode(value, { stream: true })

      while (buffer.includes('\n\n')) {
        const idx = buffer.indexOf('\n\n')
        const block = buffer.slice(0, idx)
        buffer = buffer.slice(idx + 2)

        let eventType = 'chunk'
        let eventData = ''
        let seq = null
        for (const line of block.split('\n')) {
          if (line.startsWith('event: ')) eventType = line.slice(7)
          else if (line.startsWith('data: ')) eventData = line.slice(6)
          else if (line.startsWith('id: ')) seq = Number(line.slice(4))
        }
        if (Number.isFinite(seq)) {
          // Already shown: a reconnect asks from the last one, but never twice.
          if (seq <= turn.lastSeq) continue
          turn.lastSeq = seq
        }
        await handleEvent(turn, eventType, eventData)
      }
    }
  } finally {
    clearTimeout(watchdog)
  }
}

/** The id of the turn running in this conversation, for a stream that dropped
 *  before it said which turn it was. */
async function runningTurnId(key) {
  try {
    const page = await getAssistConversationPage(key, { limit: 1 })
    return page?.active_turn?.turn_id || null
  } catch {
    return null
  }
}

/** Follow a turn to its end, reconnecting whenever the connection drops. */
async function follow(res, turn) {
  let response = res
  let failures = 0
  while (!turn.done && !turn.detached) {
    if (response) {
      const before = turn.lastSeq
      try {
        await readStream(response, turn)
      } catch { /* the connection dropped */ }
      response = null
      failures = turn.lastSeq > before ? 0 : failures + 1
    }
    if (turn.done || turn.detached) return
    if (!turn.id && signedIn.value) turn.id = await runningTurnId(turn.key)
    // A visitor's turn, or one that never started: nothing to reconnect to.
    if (!turn.id) return
    activeTurnId.value = turn.id
    if (failures >= MAX_RECONNECTS) {
      turn.lost = true
      return
    }
    await untilVisible()
    await sleep(RECONNECT_DELAYS_MS[Math.min(failures, RECONNECT_DELAYS_MS.length - 1)])
    if (turn.detached) return
    turn.reconnected = true
    streamDetail.value = t('assist.reconnecting')
    try {
      turn.abort = new AbortController()
      const next = await followAssistTurn(turn.id, turn.lastSeq, { signal: turn.abort.signal })
      if (next.status === 404) {
        turn.lost = true
        return
      }
      if (next.ok) response = next
      else failures += 1
    } catch {
      failures += 1
    }
  }
}

async function handleEvent(turn, eventType, eventData) {
  if (turn.quiet && !QUIET_EVENTS.has(eventType)) return
  if (eventType === 'turn') {
    try { turn.id = JSON.parse(eventData).turn_id || null } catch { /* no id: no reconnect */ }
    activeTurnId.value = turn.id
    return
  }
  if (eventType === 'done') {
    turn.done = true
    return
  }
  if (eventType === 'stopped') {
    try { turn.stopped = JSON.parse(eventData) || {} } catch { turn.stopped = {} }
    if (turn.stopped.reason === 'time') error.value = codeText(turn.stopped.code, turn.stopped.detail)
    return
  }
  if (eventType === 'status' && eventData) {
    try {
      const status = JSON.parse(eventData)
      streamPhase.value = status.phase
      streamDetail.value = phaseText(status)
      // Capture propose_edit proposals from tool_use events — and
      // surface them immediately. The card used to exist only after
      // the final merge at stream end, so nothing clickable appeared
      // until the model finished its prose tail: tens of seconds at
      // local-model speed, and the reason ASSIST-20 kept timing out
      // ten seconds after the first chunk. The proposal is complete
      // the moment this event arrives; there is nothing to wait for.
      // One bubble per tool call, pushed as it happens so the
      // chat reads as the model's working: what it reached for, in
      // what order, and what came back. The result arrives later on
      // a `tool_result` event and fills this in.
      if (!turn.quiet && status.phase === 'tool_use' && status.tool) {
        turn.toolMsg = reactive({
          role: 'tool',
          name: status.tool,
          detail: toolStep(status.tool, status.subject),
          elapsed: status.elapsed,
          running: true,
          expanded: false,
          args: null,
          result: '',
          bytes: 0,
          truncated: false,
        })
        sealOpenBlocks()
        messages.value.push(turn.toolMsg)
      }
      if (!turn.quiet && status.proposal && status.proposal.action) {
        turn.assistMsg = currentAssistBubble()
        if (!turn.turnBubbles.includes(turn.assistMsg)) turn.turnBubbles.push(turn.assistMsg)
        if (!turn.assistMsg._toolProposals) turn.assistMsg._toolProposals = []
        turn.assistMsg._toolProposals.push(status.proposal)
        // APPEND. Rebuilding the array from _toolProposals threw away
        // the state the user had already put on the earlier cards:
        // apply one widget, let the next tool call land, and its
        // "Applied" badge reverted to a live Apply button — which is
        // how one story ended up with every widget inserted twice.
        // (The same bug was fixed at stream end; this is the
        // mid-stream half of it.)
        const card = mapToolProposal(status.proposal)
        // A proposed query is not offered until the server has run
        // it against the engine. The card is drawn now so the user
        // sees the model at work; its buttons wait for the verdict.
        if (card.action === 'propose_query') {
          card.checking = true
          card.description = status.proposal.explanation || card.description
        }
        turn.assistMsg.proposals = [...(turn.assistMsg.proposals || []), card]
      }
      await nextTick()
      scrollToBottom()
    } catch { /* skip */ }
  } else if (eventType === 'thinking' && eventData) {
    // Working-out, not the answer — and its own block each time it
    // resumes. A turn reads reasoning, tool, reasoning, tool, answer,
    // so one block per stretch keeps each piece of thinking beside
    // the action it led to. It used to be a single field on the
    // answer, which nothing filled: the server sent reasoning as
    // answer text, so it was never separate at all.
    try {
      const text = JSON.parse(eventData).text || ''
      if (text) {
        const last = messages.value[messages.value.length - 1]
        if (last?.role === 'reasoning' && !last.done) {
          last.text += text
        } else {
          messages.value.push(reactive({ role: 'reasoning', text, done: false }))
        }
        await nextTick()
        scrollToBottom()
      }
    } catch { /* skip malformed */ }
  } else if (eventType === 'chunk' && eventData) {
    try {
      const chunkText = JSON.parse(eventData).text || ''
      turn.assistMsg = currentAssistBubble()
      if (!turn.turnBubbles.includes(turn.assistMsg)) turn.turnBubbles.push(turn.assistMsg)
      turn.assistMsg.text += chunkText
      // The turn's prose, whole, for the end-of-stream proposal parse.
      // That parse reads inline `{"proposed": ...}` JSON out of the
      // answer, and the answer is no longer one string: a proposal
      // written before a tool call lives in an earlier bubble.
      turn.turnText += chunkText
      streamPhase.value = 'streaming'
      streamDetail.value = t('assist.phase.streaming')
      await nextTick()
      scrollToBottom()
    } catch { /* skip malformed */ }
  } else if (eventType === 'meta' && eventData) {
    // The server announcing a reduced turn — today that means the
    // signed-out assistant. Rendered as a persistent notice so a
    // degraded tier can never impersonate the full one again.
    try {
      const meta = JSON.parse(eventData)
      if (meta.anonymous) {
        signedOutNotice.value = t('assist.signed_out_notice')
      }
    } catch { /* skip malformed */ }
  } else if (eventType === 'navigate' && eventData) {
    // The one tool that cannot run on the server. The backend already
    // validated the path against the manifest we sent, but validate
    // again here: this is the process that actually moves the user,
    // and it should not take a path on trust from anywhere.
    //
    // Validated, it is still only a REQUEST. Navigation is the one
    // action that takes the page out from under the user — mid-read,
    // mid-edit, mid-scroll — so it asks, every time.
    //
    // Deliberately NOT gated on `bypassPermissions`: accept-all is a
    // statement about proposed edits to an article, which the user is
    // looking at and can undo. It is not consent to be moved somewhere
    // else, and reading it as such would make the one irreversible-
    // feeling action the one nobody agreed to.
    try {
      const target = JSON.parse(eventData).path
      if (isNavigable(target)) {
        const nav = reactive({
          role: 'nav',
          path: target,
          label: describeRoute(target, routeManifest) || target,
          state: 'pending',
        })
        messages.value.push(nav)
        turn.turnNavs.push(nav)
        await nextTick()
        scrollToBottom()
      }
    } catch { /* malformed event: stay put */ }
  } else if (eventType === 'tool_result' && eventData) {
    // Matched by name to the newest still-running bubble rather than
    // by position: a turn can run several tools, and the executors do
    // not all resolve them in the order they were announced.
    try {
      const r = JSON.parse(eventData)
      const target = [...messages.value].reverse().find(
        (m) => m.role === 'tool' && m.running && m.name === r.tool)
      if (target) {
        target.running = false
        target.result = r.result || ''
        target.bytes = r.bytes || 0
        target.truncated = Boolean(r.truncated)
        if (r.args && Object.keys(r.args).length) target.args = r.args
        if (typeof r.elapsed === 'number') target.elapsed = r.elapsed
      }
      markRefusedProposal(r)
      enrichProposalFromResult(r)
      settleProposedQuery(r)
      noteSavedStory(r, target)
      await nextTick()
      scrollToBottom()
    } catch { /* skip */ }
  } else if (eventType === 'error') {
    try {
      const failure = JSON.parse(eventData)
      error.value = codeText(failure.code, failure.error)
    } catch { /* skip */ }
  }
}

/** The end-of-turn work, once a turn has ended in front of the user. */
async function finishTurn(turn) {
  if (turn.lost) {
    messages.value.push({ role: 'error', text: 'assist.connection_lost' })
    return
  }
  if (turn.stopped) {
    if (turn.stopped.reason !== 'time') messages.value.push({ role: 'error', text: 'assist.stopped' })
  } else if (!turn.assistMsg) {
    messages.value.push({ role: 'error', text: 'assist_panel.no_response' })
  }
  if (!turn.assistMsg) return
  // Add the proposals parsed out of the prose. The tool_use ones are
  // already in `proposals` — rendered the moment their event arrived —
  // and must NOT be rebuilt from `_toolProposals` here.
  //
  // Rebuilding produced fresh objects and threw away the state the user
  // had already put on them. A proposal applied while the model was
  // still writing lost its `applied` flag when the turn ended: the
  // "Applied" badge disappeared and the Apply button came back, so a
  // second click re-inserted the same paragraph. A dismissed proposal
  // reappeared the same way. Both are invisible until the turn settles,
  // which is why they survived the end-to-end test — it asserts after
  // `done`, when the damage looks like the normal initial state.
  const textProposals = parseProposals(turn.turnText)
  turn.assistMsg.proposals = [...(turn.assistMsg.proposals || []), ...textProposals]
  for (const b of turn.turnBubbles) delete b._toolProposals
  // Accept-all mode: fire each proposal serially through the same
  // applyProposal path users would click, so the "Applied" badge
  // and the parent's `applied` emit fire the same way. Awaiting
  // here keeps the order deterministic if the same prompt
  // produces multiple edits (e.g. set_title + insert_content).
  // Every card the turn produced, in the order it produced them —
  // across bubbles. Cards live on the bubble that follows the tool call
  // that made them, so a turn with two tool calls has two bubbles with
  // one card each; iterating only the last one applied half of them.
  // Not after a reconnect: cards that arrived while this panel was away were
  // made with nobody looking, and stay cards for the user to review.
  if (bypassPermissions.value && !turn.reconnected) {
    for (const bubble of turn.turnBubbles) {
      const msgIndex = messages.value.indexOf(bubble)
      for (const proposal of [...(bubble.proposals || [])]) {
        // Never a proposed query. The review IS the feature: a diff
        // nobody looked at is a change nobody approved, and accept-all
        // was agreed to for edits to an article, not for rewriting the
        // query under the user's cursor.
        if (proposal.action === 'propose_query') continue
        await applyProposal(proposal, msgIndex, true)
      }
    }
  }
  await handOverTo(awaitingIn(turn.turnBubbles, turn.turnNavs))
}

/** A turn found running when a conversation opens: the page was reloaded or
 *  reopened while it worked. Its steps so far are in the history; follow it
 *  only to learn when it ends, then load the history again for the rest. */
async function resumeTurn(active) {
  if (following || !active?.turn_id) return
  const turn = newTurn(conversationKey())
  turn.id = active.turn_id
  turn.lastSeq = Number(active.last_seq) || 0
  turn.quiet = true
  following = turn
  activeTurnId.value = turn.id
  loading.value = true
  streamPhase.value = 'connecting'
  streamDetail.value = t('assist.still_working')
  startElapsedTimer()
  try {
    await follow(null, turn)
  } finally {
    if (following === turn) following = null
    if (!turn.detached) {
      activeTurnId.value = null
      loading.value = false
      stopElapsedTimer()
      if (turn.lost) messages.value.push({ role: 'error', text: 'assist.connection_lost' })
      else await loadConversation({ resume: false })
    }
  }
}

/** Stop following without stopping the turn: another conversation was opened,
 *  or the panel went away. Coming back to it picks the turn up again. */
function detachTurn() {
  const turn = following
  if (!turn) return
  turn.detached = true
  turn.abort?.abort()
  following = null
  activeTurnId.value = null
  loading.value = false
  stopElapsedTimer()
}

async function stopTurn() {
  const id = activeTurnId.value
  if (!id || stopping.value) return
  stopping.value = true
  try {
    await stopAssistTurn(id)
  } catch {
    // Nothing to undo: the turn ends on its own, and the Stop button stays.
  } finally {
    stopping.value = false
  }
}

/** What to say when a turn is refused. A 429 explains itself: a spending cap
 *  says when it lifts; the daily cap shared by all signed-out visitors says
 *  that too, and that signing in is the other way on. Anything else is said
 *  by its code, in the reader's language (src/api/apiError.js). */
async function refusalText(res) {
  // Another tab or device is waiting on a turn in this conversation.
  if (res.status === 409) return t('assist.turn_running')
  const refusal = await apiError(res)
  const reason = res.status === 429 ? refusal.detail?.reason : null
  if (reason === 'spend_cap') {
    return t('ask.spend_cap', { date: allowanceDate(refusal.detail.reset_at, locale.value) })
  }
  if (reason === 'visitor_cap') {
    return t('assist.visitor_cap', { date: allowanceDate(refusal.detail.reset_at, locale.value) })
  }
  return refusal.message
}

/** A tool call named in the reader's language: what the step does, and,
 *  when the server says (`subject`), what it is about. The server's own
 *  `detail` is the same in English. */
function toolStep(name, subject) {
  const key = `assist.tool_label.${String(name || '').split('__').pop()}`
  const label = te(key, 'en') ? t(key) : t('assist.tool_label.other')
  return subject ? t('assist.tool_step', { label, subject }) : label
}

/** The status line for a status event. */
function phaseText(status) {
  if (status.phase === 'tool_use') return toolStep(status.tool, status.subject)
  const key = `assist.phase.${status.phase}`
  return te(key, 'en') ? t(key) : ''
}

/** An error the stream named: its code's message, or, in English, the
 *  server's own words; failing both, that the assistant ran into an error. */
function codeText(code, english) {
  if (code && te(`errors.code.${code}`, 'en')) return t(`errors.code.${code}`)
  return locale.value === 'en' && english ? english : t('errors.code.assistant_failed')
}

function scrollToBottom() {
  if (messagesEl.value) {
    messagesEl.value.scrollTop = messagesEl.value.scrollHeight
  }
}

// How close to the end still counts as "at the latest". A few pixels of
// slack because smooth scrolling and sub-pixel layout rarely land exactly
// on scrollHeight, and a jump-to-latest button that shows itself when the
// user is already at the bottom looks broken.
const AT_LATEST_SLACK_PX = 48

const atLatest = ref(true)

function jumpToLatest() {
  scrollToBottom()
  atLatest.value = true
}

//: How close to the top counts as "asking for older messages". Not zero:
//: momentum scrolling rarely stops exactly at 0, and a reader who has to
//: land on the pixel to load history will conclude there is none.
const NEAR_TOP_PX = 64

function onMessagesScroll() {
  const el = messagesEl.value
  if (!el) return
  atLatest.value =
    el.scrollHeight - el.scrollTop - el.clientHeight <= AT_LATEST_SLACK_PX
  if (el.scrollTop <= NEAR_TOP_PX) loadOlder()
}

/*
 * Scroll to the newest message once the panel is actually on screen.
 *
 * loadConversation() already called scrollToBottom() — but it runs from
 * onMounted() while the panel is still closed. A closed panel has no laid
 * out message list: scrollHeight is 0, so `scrollTop = scrollHeight` is a
 * no-op and the conversation opens at the top, which is the oldest thing
 * the user said.
 *
 * nextTick alone is not enough either. The panel animates in, so its final
 * height is not known until the frame after Vue has patched the DOM; the
 * rAF is what waits for that.
 */
watch(open, async (isOpen) => {
  if (!isOpen) return
  // Opened from anywhere (the toggle, the phone's tab bar): the picker
  // loads on first open, not on mount. loadModels runs once.
  loadModels()
  await nextTick()
  requestAnimationFrame(() => {
    scrollToBottom()
    atLatest.value = true
  })
})

function insertText(text) {
  emit('insert', text)
}

function parseProposals(text) {
  const proposals = []
  // Extract top-level JSON objects containing "proposed": true.
  // We can't use a simple regex because proposals have nested braces
  // (e.g. params: {widget_type: "...", entityId: "..."}). Instead,
  // find each '{' that precedes '"proposed"' and track brace depth.
  let i = 0
  while (i < text.length) {
    const propIdx = text.indexOf('"proposed"', i)
    if (propIdx === -1) break
    // Walk backwards to find the opening brace
    let start = text.lastIndexOf('{', propIdx)
    if (start === -1) { i = propIdx + 1; continue }
    // Walk forward tracking brace depth to find the matching close
    let depth = 0
    let end = -1
    for (let j = start; j < text.length; j++) {
      if (text[j] === '{') depth++
      else if (text[j] === '}') { depth--; if (depth === 0) { end = j + 1; break } }
    }
    if (end === -1) { i = propIdx + 1; continue }
    try {
      const parsed = JSON.parse(text.slice(start, end))
      if (parsed.proposed && parsed.action) {
        const validation = validateProposal({ action: parsed.action, params: parsed.params })
        if (validation.valid) {
          proposals.push({ action: parsed.action, params: parsed.params, description: parsed.description })
        }
      }
    } catch { /* skip malformed JSON */ }
    i = end
  }
  return proposals
}

// ── Handing over ────────────────────────────────────────────
// The server ends a turn once it has put a decision to the user: a card to
// apply, a query diff, a page to open (fontem-community-api turn_steps,
// HAND_OVER, 2026-11-20). Before, the agent kept writing and the cards the
// user had to act on scrolled away under its output. Now they wait at the
// end of the turn, the first one in view; once the last is decided, the
// agent is told what was decided and carries on.
let handOver = null   // { waiting: Set of cards and page asks, decided: [] }

/** The turn's cards and page asks that still need the user. */
function awaitingIn(bubbles, navs) {
  const waiting = []
  for (const bubble of bubbles) {
    for (const p of bubble.proposals || []) {
      if (!p.applied && !p.refused && !p.superseded) waiting.push(p)
    }
  }
  for (const nav of navs) if (nav.state === 'pending') waiting.push(nav)
  return waiting
}

async function handOverTo(waiting) {
  handOver = waiting.length ? { waiting: new Set(waiting), decided: [] } : null
  if (!handOver) return
  for (const item of waiting) item.awaiting = true
  await nextTick()
  // The first decision, not the end of the stream: with several cards the
  // earliest is the one that would otherwise be scrolled past.
  messagesEl.value?.querySelector('[data-awaiting="true"]')
    ?.scrollIntoView?.({ block: 'center' })
}

/** What one decision was about, in the user's words for the agent. */
function describeDecision(item) {
  if (item.role === 'nav') return item.label || item.path
  const what = item.params?.title || item.params?.plot_name || item.plot_name || ''
  return what ? `${item.action.replace(/_/g, ' ')} "${what}"` : item.action.replace(/_/g, ' ')
}

/** Record a decision; with the turn's last one made, hand the turn back. */
function decided(item, verb) {
  item.awaiting = false
  if (!handOver?.waiting.has(item)) return
  handOver.waiting.delete(item)
  handOver.decided.push(t(`assist.decision_${verb}`, { what: describeDecision(item) }))
  if (handOver.waiting.size) return
  const line = t('assist.decisions_made', { list: handOver.decided.join('; ') })
  handOver = null
  send(line)
}

async function applyProposal(proposal, msgIndex, auto = false) {
  // Belt and braces: the button is hidden for both states, but accept-all
  // walks the array directly.
  if (proposal.applied || proposal.refused) return
  if (proposal.action === 'propose_query') return acceptProposedQuery(proposal)
  const result = await executeProposal(reportId.value, proposal, editorState.value)
  if (result.ok) {
    const msg = messages.value[msgIndex]
    if (msg?.proposals) {
      const idx = msg.proposals.indexOf(proposal)
      if (idx >= 0) msg.proposals[idx] = { ...proposal, applied: true, autoApplied: auto, awaiting: false }
    }
    // Hand the parent enough context to persist the change correctly:
    // 'content' edits live only in the local editor until the parent
    // saves; 'metadata' edits already round-tripped through the API.
    await emit('applied', {
      action: result.action,
      category: result.category,
      params: result.params,
    })
    decided(proposal, 'applied')
  } else {
    error.value = t('assist.edit_failed', { error: result.error })
  }
}

function dismissProposal(proposal, msgIndex) {
  if (proposal.action === 'propose_query') return rejectProposedQuery(proposal)
  const msg = messages.value[msgIndex]
  if (msg?.proposals) {
    msg.proposals = msg.proposals.filter(p => p !== proposal)
  }
  decided(proposal, 'rejected')
  return undefined
}

/*
 * The proposed-query card the lock notice acts on.
 *
 * The proposal is created here, from the tool_result that confirmed it,
 * and decided either on its card or on the notice above the composer —
 * which has no card of its own and needs to know which one to mark. The
 * card is found by identity rather than by index: history loads older
 * pages above it, and an index captured now points elsewhere later.
 */
let studioCard = null

function isCurrentStudioCard(proposal) {
  const pending = studioPending.value
  return Boolean(studioCard && studioCard.proposal === proposal
    && pending && pending.seq === studioCard.seq)
}

/** Replace the card in whichever bubble holds it, as applyProposal does. */
function replaceCard(proposal, patch) {
  for (const msg of messages.value) {
    const idx = (msg.proposals || []).indexOf(proposal)
    if (idx >= 0) {
      msg.proposals[idx] = { ...proposal, ...patch }
      return
    }
  }
}

function removeCard(proposal) {
  for (const msg of messages.value) {
    if ((msg.proposals || []).includes(proposal)) {
      msg.proposals = msg.proposals.filter(p => p !== proposal)
      return
    }
  }
}

/**
 * Accept a proposed query, whole. It goes through useStudioProposal, which
 * hands it to the query view when one has that query open and writes the
 * store directly otherwise — never through executeProposal, which edits
 * the article. A failure keeps the card and the lock: nothing landed, so
 * the decision is still the user's to make.
 */
async function acceptProposedQuery(proposal) {
  if (proposal.checking || proposal.superseded) return
  if (!isCurrentStudioCard(proposal)) {
    // Decided already — from the query view's own bar, or a newer proposal
    // replaced it while this card was off screen. Nothing left to apply.
    proposal.superseded = true
    return
  }
  const ok = await studioProposal.accept()
  if (!ok) {
    error.value = t('studio_query.proposal_error', { error: studioProposal.error.value || '' })
    return
  }
  replaceCard(proposal, { applied: true, awaiting: false })
  studioCard = null
  decided(proposal, 'applied')
}

/** Reject it: the lock lifts, the editor drops the diff, the card goes. */
function rejectProposedQuery(proposal) {
  if (isCurrentStudioCard(proposal)) {
    studioProposal.reject()
    studioCard = null
  }
  removeCard(proposal)
  decided(proposal, 'rejected')
}

/* The notice above the composer: same decisions, aimed at the card that
 * created the pending proposal. After a "Clear chat" there is no card, and
 * the proposal is still settled — the notice is what the user has left. */
function acceptStudioProposal() {
  if (studioCard) return acceptProposedQuery(studioCard.proposal)
  return studioProposal.accept()
}

function rejectStudioProposal() {
  if (studioCard) return rejectProposedQuery(studioCard.proposal)
  studioProposal.reject()
}

/** Where the pending proposal's diff is drawn. */
const studioProposalPath = computed(() => {
  const p = studioPending.value
  return p ? `/studio/p/${p.projectId}/q/${p.queryId}` : ''
})

// Offered only from elsewhere: on the query page the diff is already in view.
const showProposalLink = computed(() => (
  Boolean(studioProposalPath.value) && route?.path !== studioProposalPath.value
))

/*
 * A surface asked for the panel with a prompt ready: the empty query
 * editor's "ask the assistant", the run error's "fix it". Opened the way the
 * toggle opens it, the prompt put in the composer UNSENT — the user sees
 * exactly what will be asked and can change it first, and so can an e2e.
 * `immediate` covers a request made before the panel mounted.
 */
watch(ctx.assistRequest, async (req) => {
  if (!req) return
  if (!open.value) toggle()
  if (req.conversationKey) await switchConversation(req.conversationKey)
  input.value = req.prompt
  await nextTick()
  autoGrow()
  inputEl.value?.focus()
  ctx.clearAssistRequest()
}, { immediate: true })

/**
 * The user said yes to a navigation the assistant asked for.
 *
 * Re-validates rather than trusting the stored path: the bubble may have
 * been sitting in the transcript for a while, and this is still the process
 * that actually moves someone.
 */
function acceptNavigation(msg) {
  if (!msg || msg.state !== 'pending') return
  msg.state = 'accepted'
  if (isNavigable(msg.path)) router?.push(msg.path)
  decided(msg, 'opened')
}

/** The user said no. The bubble stays, as a record of what was offered. */
function declineNavigation(msg) {
  if (!msg || msg.state !== 'pending') return
  msg.state = 'declined'
  decided(msg, 'stayed')
}

function insertSuggestion(suggestion) {
  const config = {
    widget_type: suggestion.widget_type,
    schema_version: 1,
    entityId: suggestion.entity_id,
  }
  const marker = '\n```widget\n' + JSON.stringify(config) + '\n```\n'
  emit('insert', marker)
}

function clearChat() {
  // Clears the local UI view only. Server-side history is preserved
  // (the assistant module is the source of truth for conversation state).
  messages.value = []
  error.value = null
  stopElapsedTimer()
}

// Test-only surface: integration tests need to drive the apply flow
// without standing up the full SSE stream + jsdom timing. Only the
// pieces that integration-test scenarios need are exposed.
defineExpose({ applyProposal, messages })
</script>

<template>
  <div class="assist-wrapper">
    <!-- Toggle button -->
    <button
      class="assist-toggle"
      :class="{
        'assist-toggle--open': open,
        'assist-toggle--rail': hasRail,
        'assist-toggle--rail-collapsed': hasRail && railCollapsed,
      }"
      data-testid="assist-toggle"
      @click="toggle"
    >
      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
        <path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z" />
      </svg>
      <span>{{ $t('assist.ai_assist') }}</span>
    </button>

    <!-- Panel overlay (click outside to close on mobile) -->
    <!-- Both the backdrop and the panel are position:fixed overlays, so
         they must not be laid out inside this component's mount point.
         ReportEditorView renders <AssistPanel> inside .secondary-controls,
         which is `display: none` below 640px unless the kebab opens it —
         and display:none on an ancestor stops a fixed child rendering at
         all. Opening the panel on desktop and narrowing to 375px left the
         panel present in the DOM with a 619px computed height and a 0x0
         bounding rect. Teleporting to <body> puts the overlay outside any
         collapsible container; the toggle button above stays in place. -->
    <Teleport v-if="mounted" to="body">
    <div v-if="open" class="assist-backdrop" @click="close"></div>

    <!-- Panel -->
    <div v-if="open" class="assist-panel" data-testid="assist-panel">
      <div class="assist-header">
        <span class="assist-title">{{ $t('assist.ai_assistant') }}</span>
        <div class="assist-header-actions">
          <!-- Only when the built-in is what runs. With a provider key
               stored the choice has no effect, and a control that does
               nothing is worse than no control. -->
          <!-- :value, not v-model. v-model writes selectedModel before
               @change fires, so pickModel's "already on that one" guard
               would see them equal and return without saving — the
               control moved and nothing persisted. selectedModel is
               owned by pickModel alone. -->
          <select
            v-if="modelChoiceApplies && models.length > 1"
            :value="selectedModel"
            class="assist-model"
            :disabled="modelBusy"
            :aria-label="$t('assist.model_label')"
            :title="$t('assist.model_label')"
            data-testid="assist-model-select"
            @change="pickModel($event.target.value)"
          >
            <!-- The model's own name, served by the API. Product names
                 are proper nouns; running them through i18n would only
                 create 24 chances to misspell one. -->
            <option v-for="m in models" :key="m.id" :value="m.id">
              {{ m.label }}
            </option>
          </select>
          <label
            class="assist-bypass"
            :class="{ 'assist-bypass--on': bypassPermissions }"
            :title="$t(bypassPermissions ? 'assist.accept_all_on' : 'assist.accept_all_off')"
          >
            <input
              v-model="bypassPermissions"
              type="checkbox"
              data-testid="assist-bypass-toggle"
            />
            <span>{{ $t('assist.accept_all') }}</span>
          </label>
          <button class="assist-clear" :title="$t('assist.clear_chat')" @click="clearChat">{{ $t('app.clear') }}</button>
          <button class="assist-close" data-testid="assist-close" :title="$t('app.close')" @click="close">&times;</button>
        </div>
      </div>

      <!-- Conversation switcher. Present whenever there is an account to
           hang a list off — including on report pages, where the report's
           own chat is simply the active entry. It used to be absent there,
           which made prompts sent while editing land in a chat invisible
           from everywhere else. -->
      <div
        v-if="signedIn"
        class="assist-conversations"
        data-testid="assist-conversation-bar"
      >
        <button
          class="assist-conv-current"
          type="button"
          data-testid="assist-conversation-switcher"
          :aria-expanded="switcherOpen ? 'true' : 'false'"
          @click="toggleSwitcher"
        >
          <span class="assist-conv-current-title">{{ activeTitle || $t('assist.untitled_chat') }}</span>
          <svg class="assist-conv-caret" :class="{ 'assist-conv-caret--open': switcherOpen }" aria-hidden="true" viewBox="0 0 16 16" width="12" height="12"><path fill="currentColor" d="M4.2 5.8 8 9.6l3.8-3.8 1.2 1.2-5 5-5-5z"/></svg>
        </button>
        <button
          class="assist-conv-new"
          type="button"
          data-testid="assist-new-conversation"
          @click="startNewConversation"
        >
          {{ $t('assist.new_chat') }}
        </button>

        <div
          v-if="switcherOpen"
          class="assist-conv-backdrop"
          @click="switcherOpen = false"
        ></div>
        <ul v-if="switcherOpen" class="assist-conv-list" data-testid="assist-conversation-list">
          <li
            v-for="c in conversations"
            :key="c.conversation_key"
            class="assist-conv-row"
            :class="{ 'assist-conv-row--active': c.conversation_key === activeKey }"
            data-testid="assist-conversation-row"
          >
            <input
              v-if="renamingKey === c.conversation_key"
              v-model="renameDraft"
              class="assist-conv-rename"
              data-testid="assist-conversation-rename-input"
              @keyup.enter="commitRename"
              @blur="commitRename"
            >
            <template v-else>
              <button
                class="assist-conv-pick"
                type="button"
                data-testid="assist-conversation-pick"
                @click="switchConversation(c.conversation_key, { fromList: true })"
              >
                <span class="assist-conv-title">{{ c.title || $t('assist.untitled_chat') }}</span>
                <span class="assist-conv-snippet">{{ c.last_snippet }}</span>
              </button>
              <button
                class="assist-conv-action"
                type="button"
                data-testid="assist-conversation-rename"
                :aria-label="$t('assist.rename_chat')"
                :title="$t('assist.rename_chat')"
                @click="beginRename(c.conversation_key, c.title)"
              >
                <svg aria-hidden="true" viewBox="0 0 16 16" width="15" height="15"><path fill="currentColor" d="M11.1 1.6a1.9 1.9 0 0 1 2.7 0l.6.6a1.9 1.9 0 0 1 0 2.7l-8 8a1 1 0 0 1-.45.26l-3.1.86a.5.5 0 0 1-.62-.62l.86-3.1a1 1 0 0 1 .26-.45zm1.3 1.4a.4.4 0 0 0-.57 0l-.72.72 1.17 1.17.72-.72a.4.4 0 0 0 0-.57zM10 4.8 3.9 10.9l-.5 1.7 1.7-.5L11.17 6z"/></svg>
              </button>
              <button
                class="assist-conv-action assist-conv-action--danger"
                :class="{ 'assist-conv-action--confirming': confirmingDelete === c.conversation_key }"
                type="button"
                data-testid="assist-conversation-delete"
                :aria-label="confirmingDelete === c.conversation_key
                  ? $t('assist.delete_confirm_tap') : $t('assist.delete_chat')"
                :title="confirmingDelete === c.conversation_key
                  ? $t('assist.delete_confirm_tap') : $t('assist.delete_chat')"
                @click="removeConversation(c.conversation_key)"
              >
                <!-- The armed state must SAY so: :title never shows on a
                     touch screen, and a silently red icon reads as broken. -->
                <span
                  v-if="confirmingDelete === c.conversation_key"
                  class="assist-conv-confirm-label"
                >{{ $t('assist.delete_confirm_tap') }}</span>
                <svg v-else aria-hidden="true" viewBox="0 0 16 16" width="15" height="15"><path fill="currentColor" d="M6.5 1.5h3a1 1 0 0 1 1 1V3h3v1.3h-1.1l-.55 9.2a1.5 1.5 0 0 1-1.5 1.4H5.65a1.5 1.5 0 0 1-1.5-1.4L3.6 4.3H2.5V3h3v-.5a1 1 0 0 1 1-1zm-1.6 2.8.53 9.1a.2.2 0 0 0 .2.19h4.74a.2.2 0 0 0 .2-.19l.53-9.1zM6.4 6h1.2v5.5H6.4zm2 0h1.2v5.5H8.4z"/></svg>
              </button>
            </template>
          </li>
          <li v-if="listHasMore" class="assist-conv-more-row">
            <button
              class="assist-conv-more"
              type="button"
              data-testid="assist-conversation-more"
              :disabled="loadingMoreChats"
              @click="loadMoreConversations"
            >
              {{ $t('assist.more_chats') }}
            </button>
          </li>
        </ul>
      </div>

      <!-- Reduced-tier notice: the server's `meta` event says this turn
           ran as the signed-out assistant (read-only tools, no memory).
           Persistent, not dismissable into silence — the silent version
           of this state cost a morning of "the bot does nothing"
           (2026-08-28). -->
      <div
        v-if="signedOutNotice"
        class="assist-signedout-banner"
        data-testid="assist-signedout"
      >
        {{ signedOutNotice }}
        <a href="/login">{{ $t('login.sign_in') }}</a>
      </div>

      <!-- Inline error banner (apply failures, stream errors). Without
           this the panel used to set `error.value` and render nothing,
           so users saw "Apply did nothing" with zero feedback. -->
      <div v-if="error" class="assist-error-banner" data-testid="assist-error">
        {{ error }}
        <button class="assist-error-dismiss" :aria-label="$t('app.dismiss')" @click="error = null">&times;</button>
      </div>

      <!-- Messages -->
      <!-- Keyed, and so is the jump control below it. Without keys Vue
           patches these siblings by index, so the conditional button
           appearing shifts the list into a different vnode slot and the
           scroll container is recreated — which throws away the scroll
           position at the exact moment the user asked to keep it. -->
      <div
        key="assist-messages"
        ref="messagesEl"
        class="assist-messages"
        data-testid="assist-messages"
        @scroll.passive="onMessagesScroll"
      >
        <div v-if="loadingOlder" class="assist-older-loading" data-testid="assist-loading-older">
          {{ $t('assist.loading_older') }}
        </div>
        <div v-if="!messages.length && !loading" class="assist-empty">
          {{ $t('assistant.empty_hint') }}
        </div>
        <div
          v-for="(msg, i) in messages"
          :key="i"
          class="assist-msg"
          :class="'assist-msg--' + msg.role"
        >
          <div
            v-if="msg.role === 'user'"
            class="msg-user"
            :class="{ 'msg-user--decisions': msg.decisions }"
            :data-testid="msg.decisions ? 'assist-decisions' : null"
          >{{ msg.text }}</div>
          <!-- The model's working-out, one block per stretch of it, beside the
               action it led to. Open while it is the thing being written, so a
               long turn is never a blank wait; folded once anything follows, so
               the reasoning never competes with the answer. Plain text, never
               v-html: this is the model thinking aloud, not content for the
               reader, and nothing in it should render as markup. -->
          <details
            v-else-if="msg.role === 'reasoning'"
            class="msg-reasoning"
            :open="!msg.done"
            data-testid="assist-reasoning"
          >
            <summary>{{ $t('assist.thinking') }}</summary>
            <div class="msg-reasoning-body">{{ msg.text }}</div>
          </details>
          <div v-else-if="msg.role === 'assistant'" class="msg-assistant">
            <!-- eslint-disable-next-line vue/no-v-html -->
            <div class="msg-text msg-markdown" v-html="renderedHtml(msg)"></div>
            <div class="msg-actions">
              <button class="msg-action" @click="insertText(msg.text)">{{ $t('assist.insert_into_story') }}</button>
            </div>
            <!-- Edit proposals -->
            <div v-if="msg.proposals?.length" class="msg-proposals" data-testid="assist-proposals">
              <div
                v-for="(p, pi) in msg.proposals"
                :key="pi"
                class="msg-proposal"
                :class="{ 'proposal-applied': p.applied, 'proposal-refused-card': p.refused }"
                :data-testid="`assist-proposal-${pi}`"
                :data-awaiting="p.awaiting ? 'true' : null"
              >
                <div class="proposal-header">
                  <span class="proposal-action" data-testid="proposal-action">{{ p.action.replace(/_/g, ' ') }}</span>
                  <span
                    v-if="p.applied"
                    class="proposal-status"
                    :class="{ 'proposal-status--auto': p.autoApplied }"
                    data-testid="proposal-applied"
                  >
                    {{ p.autoApplied ? $t('app.applied_auto') : $t('app.applied') }}
                  </span>
                </div>
                <div class="proposal-desc" data-testid="proposal-desc">{{ p.description }}</div>
                <!-- The server refused this call: say why, and offer no
                     Apply — the card would insert something that cannot
                     render. -->
                <div
                  v-if="p.refused"
                  class="proposal-refused"
                  data-testid="proposal-refused"
                >{{ p.refusedReason }}</div>
                <!-- A proposed query is checked against the engine before
                     it is offered, so the buttons wait for the verdict; and
                     once a newer proposal has replaced it there is nothing
                     left to decide on this one. -->
                <div
                  v-else-if="p.checking"
                  class="proposal-checking"
                  data-testid="proposal-checking"
                >{{ $t('assist.proposal_checking') }}</div>
                <div
                  v-else-if="p.superseded"
                  class="proposal-superseded"
                  data-testid="proposal-superseded"
                >{{ $t('assist.proposal_superseded') }}</div>
                <div v-else-if="!p.applied" class="proposal-buttons">
                  <button class="proposal-apply" data-testid="proposal-apply" @click="applyProposal(p, i)">{{ $t('assist.apply') }}</button>
                  <button class="proposal-dismiss" data-testid="proposal-dismiss" @click="dismissProposal(p, i)">{{ $t('app.dismiss') }}</button>
                </div>
              </div>
            </div>
            <!-- Visualization suggestions -->
            <div v-if="msg.suggestions?.length" class="msg-suggestions">
              <div
                v-for="(s, j) in msg.suggestions"
                :key="j"
                class="msg-suggestion"
              >
                <span class="suggestion-type">{{ s.widget_type.replace(/_/g, ' ') }}</span>
                <span class="suggestion-caption">{{ s.caption }}</span>
                <button class="msg-action" @click="insertSuggestion(s)">{{ $t('assist.embed') }}</button>
              </div>
            </div>
          </div>
          <!-- One tool call, as the model's working. Collapsed to a line;
               expanded it shows the arguments and exactly what came back,
               so an odd answer can be traced to a bad result or a bad
               reading of a good one. -->
          <!-- A navigation the assistant asked for. It asks every time,
               including when accept-all is on: that toggle is about edits
               to an article the user is looking at, not about being moved
               to another page. -->
          <div
            v-else-if="msg.role === 'nav'"
            class="msg-nav"
            data-testid="assist-nav"
            :data-awaiting="msg.awaiting ? 'true' : null"
          >
            <div class="nav-ask">{{ $t('assist.navigate_ask', { page: msg.label }) }}</div>
            <div class="nav-path">{{ msg.path }}</div>
            <div v-if="msg.state === 'pending'" class="nav-buttons">
              <button class="nav-go" data-testid="assist-nav-go" @click="acceptNavigation(msg)">
                {{ $t('assist.navigate_go') }}
              </button>
              <button class="nav-stay" data-testid="assist-nav-stay" @click="declineNavigation(msg)">
                {{ $t('assist.navigate_stay') }}
              </button>
            </div>
            <div v-else class="nav-state" data-testid="assist-nav-state">
              {{ msg.state === 'accepted' ? $t('assist.navigate_went') : $t('assist.navigate_stayed') }}
            </div>
          </div>
          <div v-else-if="msg.role === 'tool'" class="msg-tool">
            <button
              class="tool-head"
              :class="{ 'tool-head--running': msg.running }"
              :aria-expanded="msg.expanded ? 'true' : 'false'"
              :data-testid="`tool-call-${msg.name}`"
              @click="msg.expanded = !msg.expanded"
            >
              <span class="tool-chevron" aria-hidden="true">{{ msg.expanded ? '▾' : '▸' }}</span>
              <span class="tool-name">{{ msg.detail }}</span>
              <span v-if="msg.running" class="tool-meta">{{ $t('assist.tool_running') }}</span>
              <span v-else class="tool-meta">{{ formatBytes(msg.bytes) }}</span>
            </button>
            <div v-if="msg.saved" class="tool-saved" data-testid="tool-saved">
              {{ $t('assist.saved_to_draft') }}
              <router-link
                v-if="!msg.saved.open"
                :to="`/stories/${msg.saved.storyId}/edit`"
                data-testid="tool-saved-open"
              >{{ $t('assist.open_story') }}</router-link>
            </div>
            <div v-if="msg.expanded" class="tool-body" data-testid="tool-call-body">
              <template v-if="msg.args">
                <div class="tool-label">{{ $t('assist.tool_arguments') }}</div>
                <pre class="tool-pre">{{ JSON.stringify(msg.args, null, 2) }}</pre>
              </template>
              <div class="tool-label">
                {{ $t('assist.tool_result') }}
                <span v-if="msg.truncated" class="tool-warn">{{ $t('assist.tool_truncated') }}</span>
              </div>
              <!-- A reloaded call has no result to show: tool output is
                   deliberately not stored, so what is kept is the call and
                   its arguments. Saying so beats an empty box that reads
                   like the tool returned nothing. -->
              <pre v-if="!msg.historical" class="tool-pre">{{ msg.result || $t('assist.tool_no_result') }}</pre>
              <pre v-else class="tool-pre tool-pre--historical">{{ $t('assist.tool_result_not_kept') }}</pre>
            </div>
          </div>
          <div v-else-if="msg.role === 'error'" class="msg-error">{{ $t(msg.text) }}</div>
        </div>

        <!-- Streaming status indicator -->
        <div v-if="loading && streamPhase" class="assist-status" data-testid="assist-status">
          <div class="status-indicator">
            <span class="status-dot"></span>
            <span class="status-dot"></span>
            <span class="status-dot"></span>
          </div>
          <div class="status-text">
            <span class="status-detail">{{ streamDetail || $t('app.working') }}</span>
            <span v-if="streamElapsed > 0" class="status-elapsed">{{ streamElapsedText }}</span>
          </div>
          <!-- Closing the tab no longer stops a turn, so this does. -->
          <button
            v-if="activeTurnId"
            type="button"
            class="status-stop"
            :disabled="stopping"
            data-testid="assist-stop"
            @click="stopTurn"
          >{{ $t('assist.stop') }}</button>
        </div>
      </div>

      <!-- What a signed-out visitor is actually getting: it can read the data,
           but it saves nothing and each message stands alone. Without this
           the panel looks identical either way, and a follow-up it cannot
           see reads as the assistant having forgotten. -->
      <p v-if="!signedIn" class="assist-signed-out" data-testid="assist-signed-out-notice">
        {{ $t('assist.signed_out_notice') }}
        <router-link to="/login">{{ $t('login.sign_in') }}</router-link>
      </p>

      <p class="assist-disclosure">{{ $t('assist.processing_notice') }} <router-link to="/privacy">{{ $t('assist.see_our_privacy_policy') }}</router-link>
      </p>

      <!-- Input -->
      <button
        v-if="!atLatest"
        key="assist-jump-latest"
        class="assist-jump-latest"
        type="button"
        data-testid="assist-jump-latest"
        @click="jumpToLatest"
      >
        {{ $t('assist.jump_to_latest') }}
      </button>

      <!-- The composer is locked while a proposed query waits for a
           decision: the model must not be told about text the user has
           neither kept nor replaced yet. The notice says so and offers the
           decision here, so leaving the query page cannot strand the
           user with a dead input — and links back to the diff when the
           user is not looking at it. -->
      <div v-if="studioLocked" class="assist-locked" data-testid="assist-locked">
        <p class="assist-locked-text">{{ $t('assist.locked_notice') }}</p>
        <div class="assist-locked-actions">
          <button
            type="button"
            class="proposal-apply"
            data-testid="assist-locked-accept"
            :disabled="studioBusy"
            @click="acceptStudioProposal"
          >{{ $t('studio_query.proposal_accept') }}</button>
          <button
            type="button"
            class="proposal-dismiss"
            data-testid="assist-locked-reject"
            :disabled="studioBusy"
            @click="rejectStudioProposal"
          >{{ $t('studio_query.proposal_reject') }}</button>
          <router-link
            v-if="showProposalLink"
            :to="studioProposalPath"
            class="assist-locked-open"
            data-testid="assist-locked-open"
          >{{ $t('assist.locked_open') }}</router-link>
        </div>
      </div>

      <form class="assist-input" @submit.prevent="send">
        <textarea
          ref="inputEl"
          v-model="input"
          :placeholder="$t('assist.ask_about_the_data')"
          :disabled="loading || studioLocked"
          :maxlength="promptLimit"
          data-testid="assist-input"
          rows="1"
          @input="autoGrow"
          @keydown.enter.exact.prevent="send"
        />
        <span
          v-if="showCounter"
          class="assist-charcount"
          data-testid="assist-charcount"
          :aria-label="$t('assist.characters_used')"
        >{{ input.length }}/{{ promptLimit }}</span>
        <button type="submit" :disabled="loading || studioLocked || !input.trim()" data-testid="assist-send">{{ $t('assist.send') }}</button>
      </form>
    </div>
    </Teleport>
  </div>
</template>

<style scoped>
.assist-wrapper {
  position: relative;
}

/* Anchored bottom-left, always in the same place.
 *
 * It used to be an inline button inside the report editor, which was fine
 * when that was the only page it existed on. Mounted globally it needs a
 * fixed home, and bottom-left is where it belongs: the same side as the
 * nav, so the two read as one control surface rather than competing.
 *
 * z-index 50 is deliberately BELOW the mobile drawer (60) and its scrim
 * (55). When the drawer is open the scrim covers this, which is right —
 * a button floating over an open nav drawer is a misclick waiting to
 * happen. Above the page content (10-ish) so it is never buried.
 *
 * Bottom offset consumes --cookie-banner-h for the same reason the rail
 * does: the banner is fixed along the bottom edge at z-index 1000, and
 * without this it sits on top of the button and makes it unclickable.
 */
.assist-toggle {
  position: fixed;
  left: 0.75rem;
  /* Fallback for browsers without svh/lvh (older Android Chromium): sits
     at the layout-viewport bottom, i.e. behind the address bar until you
     scroll. Not ideal, but never worse than before. */
  bottom: calc(0.4rem + var(--cookie-banner-h, 0px) + var(--safe-bottom, 0px));
  /* The real rule. `100lvh - 100svh` is the address bar's height — a
     CONSTANT, not a live measurement — so this pins the button to the
     small viewport's bottom edge: the position it settles into once you
     have scrolled. It is therefore visible before any scrolling AND never
     moves afterwards.
     The previous version added a JS-measured gap that tracked the bar in
     real time, which is precisely why everything wiggled on every scroll.
     Nothing here recalculates. */
  bottom: calc(0.4rem + var(--cookie-banner-h, 0px) + var(--safe-bottom, 0px)
               + (100lvh - 100svh));
  z-index: 50;
  display: inline-flex;
  align-items: center;
  gap: 0.4rem;
  padding: 0.5rem 0.85rem;
  border: 1px solid var(--bezel-border);
  border-radius: var(--radius-sm);
  background: var(--bezel);
  color: var(--text);
  font-size: 0.8rem;
  font-weight: 500;
  cursor: pointer;
  box-shadow: 0 2px 10px rgba(0, 0, 0, 0.18);
  transition: border-color 0.15s, color 0.15s, left 0.16s ease, background 0.15s;
}

/* Desktop: the rail occupies the left edge, so sit just beside it rather
 * than on top of its account and collapse rows. `left` transitions at the
 * same 0.16s as the rail's own width, so the two move together instead of
 * the button jumping after the rail has finished. */
@media (min-width: 900px) {
  .assist-toggle--rail { left: calc(15rem + 0.75rem); }
  .assist-toggle--rail-collapsed { left: calc(3.5rem + 0.75rem); }
}

/* Phone: the tab bar's Ask opens the panel (MobileTabBar). The floating
 * button sat over the text of every page there, so it is not drawn where
 * the tab bar is — which is wherever the rail would be. */
@media (max-width: 899px) {
  .assist-toggle--rail { display: none; }
}

.assist-toggle:hover,
.assist-toggle--open {
  border-color: var(--accent);
  color: var(--accent);
}

/* Backdrop for mobile: click outside to close */
.assist-backdrop {
  display: none;
}

@media (max-width: 768px) {
  .assist-backdrop {
    display: block;
    position: fixed;
    inset: 0;
    background: rgba(0, 0, 0, 0.4);
    z-index: 99;
  }
}

.assist-panel {
  position: fixed;
  top: 0;
  right: 0;
  width: 380px;
  /* Three-layer cascade for the panel's visible height — older
     browsers fall through to the simpler rule above.
       1. `100vh`               legacy fallback (large-viewport sized
                                — fine on desktop, broken on mobile
                                Chrome where it includes the address
                                bar area)
       2. `100dvh`              modern viewport-relative unit that
                                tracks the *visible* viewport as the
                                mobile chrome bar slides in/out
                                (Chrome 108+, Safari 15.4+, FF 101+)
       3. `var(--visible-vh)`   px value published by the visual-
                                Viewport API listener in
                                useVisibleViewportHeight().  Wins on
                                any browser that ships visualViewport
                                (essentially every mobile browser)
                                including older Chromium builds where
                                `dvh` isn't recognised.
     The input row sits at the bottom of the flex column; if the panel
     is sized to the *largest possible* viewport instead of the visible
     one, the row scrolls off the bottom edge on Android Chrome /
     Ecosia / etc.  Symptom reported by the user: "the input field is
     not even rendered." */
  height: 100vh;
  height: 100dvh;
  height: var(--visible-vh, 100dvh);
  background: var(--bg);
  border-left: 1px solid var(--border);
  display: flex;
  flex-direction: column;
  z-index: 100;
  box-shadow: -4px 0 12px rgba(0, 0, 0, 0.1);
}

/* On mobile: full width but not quite full height — leave room to see the page */
@media (max-width: 768px) {
  .assist-panel {
    width: 100%;
    top: 3rem;
    height: calc(100vh - 3rem);
    height: calc(100dvh - 3rem);
    height: calc(var(--visible-vh, 100dvh) - 3rem);
    border-left: none;
    border-top: 1px solid var(--border);
    border-radius: var(--radius) var(--radius) 0 0;
  }
}

.assist-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 0.75rem 1rem;
  border-bottom: 1px solid var(--border);
  flex-shrink: 0;
}

.assist-title {
  font-size: 0.85rem;
  font-weight: 600;
  color: var(--text);
}

.assist-model { font-size: 0.72rem; padding: 0.15rem 0.3rem; max-width: 9rem;
                border: 1px solid var(--bezel-border); border-radius: var(--radius);
                background: var(--bezel); color: inherit; }
.assist-model:disabled { opacity: 0.6; }
.assist-header-actions {
  display: flex;
  align-items: center;
  gap: 0.5rem;
}

.assist-clear {
  font-size: 0.7rem;
  color: var(--muted);
  background: none;
  border: none;
  cursor: pointer;
}

.assist-clear:hover { color: var(--text); }

.assist-bypass {
  display: inline-flex;
  align-items: center;
  gap: 0.3rem;
  font-size: 0.7rem;
  color: var(--muted);
  cursor: pointer;
  user-select: none;
}
.assist-bypass input {
  margin: 0;
  cursor: pointer;
}
.assist-bypass--on {
  color: var(--accent);
  font-weight: 600;
}

.assist-close {
  font-size: 1.2rem;
  line-height: 1;
  width: 28px;
  height: 28px;
  display: flex;
  align-items: center;
  justify-content: center;
  color: var(--muted);
  background: none;
  border: 1px solid var(--border);
  border-radius: 4px;
  cursor: pointer;
}

.assist-close:hover {
  color: var(--text);
  border-color: var(--text);
}

/* ── Conversation switcher ─────────────────────────────────────
   These shipped with no styles at all: with the app's CSS reset the
   whole bar rendered as fused raw text ("New chatRenameDelete") —
   unusable everywhere, catastrophic on a phone. The bar is a slim row
   under the header; the list is a dropdown sheet OVER the messages
   (pushing them down made the panel jump), scrollable past ~8 rows,
   with finger-sized rows and icon actions. */
.assist-conversations {
  position: relative;
  display: flex;
  align-items: center;
  gap: 0.5rem;
  padding: 0.45rem 0.75rem;
  border-bottom: 1px solid var(--border);
  flex-shrink: 0;
}

.assist-conv-current {
  touch-action: manipulation;
  flex: 1 1 auto;
  min-width: 0;
  display: flex;
  align-items: center;
  gap: 0.4rem;
  min-height: 2.25rem;
  padding: 0.3rem 0.6rem;
  border: 1px solid var(--bezel-border, var(--border));
  border-radius: var(--radius);
  background: var(--bezel, transparent);
  color: var(--text);
  font-size: 0.82rem;
  font-weight: 500;
  text-align: left;
  cursor: pointer;
}
.assist-conv-current:hover { border-color: var(--accent); }

.assist-conv-current-title {
  flex: 1 1 auto;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.assist-conv-caret {
  flex-shrink: 0;
  color: var(--muted);
  transition: transform 0.15s ease;
}
.assist-conv-caret--open { transform: rotate(180deg); }

.assist-conv-new {
  touch-action: manipulation;
  flex-shrink: 0;
  min-height: 2.25rem;
  padding: 0.3rem 0.7rem;
  border: 1px solid var(--border);
  border-radius: var(--radius);
  background: none;
  color: var(--accent);
  font-size: 0.8rem;
  font-weight: 600;
  cursor: pointer;
  white-space: nowrap;
}
.assist-conv-new:hover { border-color: var(--accent); }

.assist-conv-list {
  position: absolute;
  top: calc(100% - 1px);
  left: 0.5rem;
  right: 0.5rem;
  z-index: 5;
  margin: 0;
  padding: 0.25rem;
  list-style: none;
  max-height: min(50vh, 22rem);
  overflow-y: auto;
  background: var(--bg);
  border: 1px solid var(--border);
  border-radius: 0 0 var(--radius) var(--radius);
  box-shadow: 0 10px 24px rgb(0 0 0 / 18%);
}

.assist-conv-more-row { list-style: none; padding: 0.25rem 0.5rem; }
.assist-conv-more {
  width: 100%;
  padding: 0.4rem 0.5rem;
  border: 1px dashed var(--border, currentColor);
  border-radius: var(--radius);
  background: transparent;
  color: inherit;
  font: inherit;
  cursor: pointer;
}
.assist-conv-more:disabled { opacity: 0.6; cursor: progress; }
.assist-conv-row {
  display: flex;
  align-items: center;
  gap: 0.25rem;
  border-radius: var(--radius);
}
.assist-conv-row + .assist-conv-row { margin-top: 1px; }
.assist-conv-row--active { background: var(--bezel, rgb(0 0 0 / 5%)); }
.assist-conv-row--active .assist-conv-title { color: var(--accent); }

.assist-conv-pick {
  touch-action: manipulation;
  flex: 1 1 auto;
  min-width: 0;
  display: flex;
  flex-direction: column;
  align-items: stretch;
  gap: 0.1rem;
  min-height: 2.75rem;
  padding: 0.4rem 0.6rem;
  border: none;
  border-radius: var(--radius);
  background: none;
  color: inherit;
  text-align: left;
  cursor: pointer;
}
.assist-conv-pick:hover { background: var(--bezel, rgb(0 0 0 / 4%)); }

.assist-conv-title {
  font-size: 0.82rem;
  font-weight: 500;
  color: var(--text);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.assist-conv-snippet {
  font-size: 0.72rem;
  color: var(--muted);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.assist-conv-snippet:empty { display: none; }

.assist-conv-action {
  flex-shrink: 0;
  display: flex;
  align-items: center;
  justify-content: center;
  min-width: 2.25rem;
  height: 2.25rem;
  padding: 0 0.3rem;
  border: none;
  border-radius: var(--radius);
  background: none;
  color: var(--muted);
  cursor: pointer;
  /* Without this, a quick second tap on a phone is held back (or eaten)
   * by the browser's double-tap-to-zoom gesture — which made the two-tap
   * delete read as "doesn't work" on real devices while every synthetic
   * test passed. */
  touch-action: manipulation;
}
.assist-conv-confirm-label {
  font-size: 0.72rem;
  font-weight: 600;
  white-space: nowrap;
}
.assist-conv-action:hover { color: var(--text); background: var(--bezel, rgb(0 0 0 / 5%)); }
.assist-conv-action--danger:hover { color: #b91c1c; }
.assist-conv-action--confirming,
.assist-conv-action--confirming:hover {
  color: #fff;
  background: #b91c1c;
}

/* Invisible click-catcher under the sheet: tapping anywhere else closes
 * it, which is what every phone user tries first. */
.assist-conv-backdrop {
  position: fixed;
  inset: 0;
  z-index: 4;
  background: transparent;
}

.assist-conv-rename {
  flex: 1 1 auto;
  min-width: 0;
  min-height: 2.5rem;
  margin: 0.15rem 0.3rem;
  padding: 0.3rem 0.55rem;
  font-size: 0.82rem;
  border: 1px solid var(--accent);
  border-radius: var(--radius);
  background: var(--bg);
  color: var(--text);
}

@media (max-width: 768px) {
  /* One row of header on a phone: the title yields, the controls keep
     their tap size, nothing wraps into a second line. */
  .assist-header { gap: 0.5rem; padding: 0.6rem 0.75rem; }
  .assist-title { white-space: nowrap; }
  .assist-header-actions { min-width: 0; flex: 1 1 auto; justify-content: flex-end; }
  .assist-model { max-width: 7rem; min-height: 2rem; }
  .assist-bypass span { white-space: nowrap; }
  .assist-clear { min-height: 2rem; padding: 0 0.3rem; }
  .assist-close { width: 2rem; height: 2rem; }
  /* Finger-sized list rows, full-bleed sheet */
  .assist-conv-list { left: 0; right: 0; border-radius: 0 0 var(--radius) var(--radius); max-height: 55vh; }
  .assist-conv-pick { min-height: 3rem; }
  .assist-conv-action { width: 2.75rem; height: 2.75rem; }
}

.proposal-refused {
  margin-top: 0.35rem;
  font-size: 0.75rem;
  color: #b91c1c;
}
.proposal-refused-card { opacity: 0.75; }

/* Waiting for the engine's verdict, or overtaken by a newer proposal:
   either way a card with nothing to click. */
.proposal-checking,
.proposal-superseded {
  margin-top: 0.35rem;
  font-size: 0.72rem;
  color: var(--muted);
}
.proposal-checking { font-style: italic; }

/* The lock notice sits between the transcript and the disabled composer,
   in the composer's own register: this is where the user would type, and
   this is why they cannot. */
.assist-locked {
  flex-shrink: 0;
  padding: 0.5rem 0.75rem;
  border-top: 1px solid var(--border);
  background: var(--bezel, var(--surface));
  color: var(--text);
  font-size: 0.78rem;
}
.assist-locked-text { margin: 0 0 0.4rem; }
.assist-locked-actions {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 0.4rem;
}
.assist-locked-open {
  font-size: 0.7rem;
  color: var(--accent);
}

.assist-jump-latest {
  position: absolute;
  left: 50%;
  transform: translateX(-50%);
  bottom: 5.5rem;
  z-index: 2;
  padding: 0.3rem 0.75rem;
  border: 1px solid var(--border, #d0d7de);
  border-radius: var(--radius-sm);
  background: var(--surface, #fff);
  color: var(--text, #24292f);
  font-size: 0.78rem;
  cursor: pointer;
  box-shadow: 0 2px 8px rgb(0 0 0 / 12%);
}
.assist-jump-latest:hover { border-color: var(--accent, #0969da); }

.assist-messages {
  flex: 1;
  /* min-height: 0 is load-bearing. A flex item defaults to
     min-height: auto, which means it refuses to shrink below its
     content — so this scroller grew to fit the conversation and pushed
     the input form past the bottom of the panel, which is clipped. There
     is enough slack on a tall desktop viewport to hide it; at 375x667
     the input left the panel entirely and stopped being visible at all
     (Playwright's boundingBox returned null). */
  min-height: 0;
  overflow-y: auto;
  padding: 0.75rem;
}

.assist-empty {
  font-size: 0.8rem;
  color: var(--muted);
  line-height: 1.5;
  padding: 1rem 0;
}

.msg-reasoning {
  font-size: 0.82rem;
  color: var(--muted);
  border-left: 2px solid var(--border, rgba(127, 127, 127, 0.3));
  padding: 0.1rem 0 0.1rem 0.6rem;
  margin: 0.2rem 0;
}
.msg-reasoning summary { cursor: pointer; user-select: none; font-style: italic; }
.msg-reasoning-body { white-space: pre-wrap; margin-top: 0.3rem; opacity: 0.9; }
.assist-msg {
  margin-bottom: 0.75rem;
}

.msg-user {
  background: var(--accent);
  color: var(--on-accent);
  padding: 0.5rem 0.75rem;
  border-radius: var(--radius) var(--radius) 4px var(--radius);
  font-size: 0.8rem;
  max-width: 90%;
  margin-left: auto;
}

/* What the user decided on the agent's cards, sent back for it to carry on:
   the user's message, but not one they typed. */
.msg-user--decisions {
  background: transparent;
  color: var(--text-muted, inherit);
  border: 1px dashed var(--border, currentColor);
  font-size: 0.72rem;
}

.msg-assistant {
  background: var(--surface);
  border: 1px solid var(--border);
  padding: 0.5rem 0.75rem;
  border-radius: var(--radius) var(--radius) var(--radius) 4px;
  font-size: 0.8rem;
  max-width: 95%;
}

/* Markdown rendering in assistant messages */
.msg-markdown { line-height: 1.5; color: var(--text); }
.msg-markdown :deep(p) { margin: 0.3rem 0; }
.msg-markdown :deep(h1),
.msg-markdown :deep(h2),
.msg-markdown :deep(h3) { margin: 0.5rem 0 0.2rem; font-size: 0.9rem; font-weight: 700; }
.msg-markdown :deep(ul),
.msg-markdown :deep(ol) { padding-left: 1.2rem; margin: 0.3rem 0; }
.msg-markdown :deep(li) { margin: 0.15rem 0; }
.msg-markdown :deep(table) { width: 100%; border-collapse: collapse; font-size: 0.75rem; margin: 0.4rem 0; }
.msg-markdown :deep(th),
.msg-markdown :deep(td) { border: 1px solid var(--border); padding: 0.25rem 0.4rem; text-align: left; }
.msg-markdown :deep(th) { background: var(--bg); font-weight: 600; }
.msg-markdown :deep(code) { background: var(--bg); padding: 0.1rem 0.25rem; border-radius: 3px; font-size: 0.8em; }
.msg-markdown :deep(pre) { background: var(--bg); padding: 0.5rem; border-radius: 4px; overflow-x: auto; }
.msg-markdown :deep(strong) { font-weight: 600; }
.msg-markdown :deep(a) { color: var(--accent); }

.msg-actions {
  margin-top: 0.4rem;
}

.msg-action {
  font-size: 0.65rem;
  color: var(--accent);
  background: none;
  border: 1px solid var(--accent);
  border-radius: 3px;
  padding: 0.15rem 0.4rem;
  cursor: pointer;
  margin-right: 0.3rem;
}

.msg-action:hover {
  background: var(--accent);
  color: var(--on-accent);
}

.msg-suggestions {
  margin-top: 0.5rem;
  display: flex;
  flex-direction: column;
  gap: 0.3rem;
}

.msg-suggestion {
  display: flex;
  align-items: center;
  gap: 0.4rem;
  padding: 0.3rem 0.5rem;
  border: 1px dashed var(--border);
  border-radius: 4px;
  font-size: 0.7rem;
}

.suggestion-type {
  font-weight: 600;
  color: var(--accent);
  text-transform: capitalize;
}

.suggestion-caption {
  flex: 1;
  color: var(--muted);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.msg-tool {
  margin: 0.25rem 0;
}
.tool-head {
  display: flex;
  align-items: center;
  gap: 0.5rem;
  width: 100%;
  padding: 0.3rem 0.5rem;
  border: 1px solid var(--border-color, #d8dee4);
  border-radius: 4px;
  background: var(--bg-subtle, #f6f8fa);
  color: var(--text-secondary, #57606a);
  font: 500 0.78rem/1.4 var(--font-mono);
  cursor: pointer;
  text-align: left;
}
.tool-head:hover { border-color: var(--accent-color, #0969da); }
.tool-head--running { opacity: 0.75; }
.tool-chevron { flex: 0 0 auto; }
.tool-name { flex: 1 1 auto; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.tool-meta { flex: 0 0 auto; font-size: 0.72rem; opacity: 0.75; font-variant-numeric: tabular-nums; }
.tool-saved { font-size: 0.72rem; opacity: 0.85; padding: 0.15rem 0.5rem 0.25rem 1.4rem; }
.tool-saved a { margin-left: 0.35rem; }
.tool-body {
  margin-top: 0.3rem;
  padding: 0.5rem;
  border: 1px solid var(--border-color, #d8dee4);
  border-radius: 4px;
  background: var(--bg-subtle, #f6f8fa);
}
.tool-label {
  font: 600 0.68rem/1.4 var(--font-mono);
  letter-spacing: 0.06em;
  text-transform: uppercase;
  color: var(--text-secondary, #57606a);
  margin-bottom: 0.25rem;
}
.tool-warn { color: var(--warning-color, #9a6700); text-transform: none; letter-spacing: 0; }
.tool-pre {
  margin: 0 0 0.5rem;
  padding: 0.4rem;
  max-height: 18rem;
  overflow: auto;
  background: var(--bg-default, #fff);
  border-radius: 3px;
  font: 400 0.72rem/1.45 var(--font-mono);
  white-space: pre-wrap;
  word-break: break-word;
  color: var(--text-primary, #1f2328);
}
.msg-proposals {
  margin-top: 0.5rem;
  display: flex;
  flex-direction: column;
  gap: 0.3rem;
}

.msg-proposal {
  border: 1px solid var(--accent);
  border-radius: var(--radius);
  padding: 0.5rem;
  background: color-mix(in srgb, var(--accent) 5%, var(--surface));
}

.proposal-applied {
  opacity: 0.6;
  border-style: dashed;
}

.proposal-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-bottom: 0.25rem;
}

.proposal-action {
  font-size: 0.7rem;
  font-weight: 600;
  text-transform: capitalize;
  color: var(--accent);
}

.proposal-status {
  font-size: 0.6rem;
  color: #15803d;
  font-weight: 600;
}

.proposal-status--auto {
  color: var(--accent);
}

.proposal-desc {
  font-size: 0.7rem;
  color: var(--muted);
  margin-bottom: 0.35rem;
}

.proposal-buttons {
  display: flex;
  gap: 0.3rem;
}

.proposal-apply {
  font-size: 0.65rem;
  padding: 0.2rem 0.5rem;
  background: var(--cta);
  color: var(--on-cta);
  border: none;
  border-radius: 3px;
  cursor: pointer;
}

.proposal-dismiss {
  font-size: 0.65rem;
  padding: 0.2rem 0.5rem;
  background: none;
  color: var(--muted);
  border: 1px solid var(--border);
  border-radius: 3px;
  cursor: pointer;
}

/* Navigation request. Same visual weight as a proposal — it is the same
   kind of thing: something the assistant wants to do, pending consent. */
.msg-nav {
  border: 1px solid var(--border);
  border-radius: 4px;
  padding: 0.4rem 0.5rem;
  margin: 0.25rem 0;
  background: var(--surface-2, transparent);
}

.nav-ask {
  font-size: 0.75rem;
}

.nav-path {
  font-family: var(--font-mono);
  font-size: 0.65rem;
  color: var(--muted);
  margin: 0.15rem 0 0.35rem;
  overflow-wrap: anywhere;
}

.nav-buttons {
  display: flex;
  gap: 0.3rem;
}

.nav-go {
  font-size: 0.65rem;
  padding: 0.2rem 0.5rem;
  background: var(--accent);
  color: var(--on-accent);
  border: none;
  border-radius: 3px;
  cursor: pointer;
}

.nav-stay {
  font-size: 0.65rem;
  padding: 0.2rem 0.5rem;
  background: none;
  color: var(--muted);
  border: 1px solid var(--border);
  border-radius: 3px;
  cursor: pointer;
}

.nav-state {
  font-size: 0.65rem;
  color: var(--muted);
}

.msg-error {
  color: #dc2626;
  font-size: 0.75rem;
  padding: 0.3rem 0;
}

.assist-signedout-banner {
  margin: 0.5rem 0.75rem;
  padding: 0.5rem 0.75rem;
  border-radius: var(--radius);
  background: var(--color-surface-warning, #fff6e5);
  border: 1px solid var(--color-border-warning, #e0b95e);
  color: var(--color-text, #3a2f16);
  font-size: 0.85rem;
}
.assist-signedout-banner a {
  margin-left: 0.4rem;
  font-weight: 600;
}

.assist-error-banner {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.5rem;
  padding: 0.5rem 0.75rem;
  background: rgba(220, 38, 38, 0.08);
  border-bottom: 1px solid rgba(220, 38, 38, 0.2);
  color: #b91c1c;
  font-size: 0.8rem;
}
.assist-error-dismiss {
  background: transparent;
  border: none;
  color: #b91c1c;
  font-size: 1.1rem;
  cursor: pointer;
  padding: 0 0.25rem;
}

/* Stops the running turn; sits at the end of the status line. */
.status-stop {
  margin-left: auto;
  flex-shrink: 0;
  padding: 0.15rem 0.6rem;
  font-size: 0.8rem;
  color: var(--text);
  background: transparent;
  border: 1px solid var(--border);
  border-radius: var(--radius-sm);
  cursor: pointer;
}

.status-stop:disabled {
  opacity: 0.5;
  cursor: default;
}

/* Animated streaming status with detail text */
.assist-status {
  display: flex;
  align-items: center;
  gap: 0.5rem;
  padding: 0.6rem 0.75rem;
  margin-top: 0.25rem;
  background: var(--surface);
  border: 1px solid var(--border);
  border-radius: var(--radius) var(--radius) var(--radius) 4px;
  max-width: 90%;
}

.status-indicator {
  display: flex;
  gap: 3px;
  align-items: center;
  flex-shrink: 0;
}

.status-dot {
  width: 5px;
  height: 5px;
  border-radius: 50%;
  background: var(--accent);
  animation: pulse 1.4s infinite ease-in-out;
}

.status-dot:nth-child(2) { animation-delay: 0.2s; }
.status-dot:nth-child(3) { animation-delay: 0.4s; }

@keyframes pulse {
  0%, 80%, 100% { opacity: 0.25; transform: scale(0.8); }
  40% { opacity: 1; transform: scale(1.1); }
}

.status-text {
  display: flex;
  flex-direction: column;
  gap: 0.1rem;
  min-width: 0;
}

.status-detail {
  font-size: 0.75rem;
  color: var(--text);
  font-weight: 500;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.status-elapsed {
  font-size: 0.65rem;
  color: var(--muted);
  font-variant-numeric: tabular-nums;
}

.assist-disclosure {
  padding: 0.25rem 0.75rem;
  margin: 0;
  font-size: 0.65rem;
  color: var(--muted);
  line-height: 1.4;
  flex-shrink: 0;
}
/* A statement of what this assistant can do, not a warning — it sits a
   step above the privacy line in weight and stops short of an alert
   colour. Nothing has gone wrong; the visitor is simply not signed in. */
.assist-signed-out {
  padding: 0.4rem 0.75rem;
  margin: 0;
  font-size: 0.7rem;
  line-height: 1.45;
  color: var(--text-secondary, var(--muted));
  border-top: 1px solid var(--border);
  background: var(--surface-2, transparent);
  flex-shrink: 0;
}
.assist-signed-out a {
  color: inherit;
  text-decoration: underline;
  white-space: nowrap;
}
/* Only rendered near the cap, so it can afford to be quiet: the maxlength
   already stops the typing, and this says why the keys stopped working. */
.assist-charcount {
  align-self: center;
  padding: 0 0.35rem;
  font-size: 0.65rem;
  font-variant-numeric: tabular-nums;
  color: var(--muted);
  flex-shrink: 0;
}
.assist-disclosure a {
  color: var(--muted);
  text-decoration: underline;
}
.assist-disclosure a:hover {
  color: var(--accent);
}

.assist-input {
  display: flex;
  align-items: flex-end;
  gap: 0.4rem;
  padding: 0.75rem;
  /* Lift the input above the fixed cookie consent banner when it's
     visible — the banner sits at viewport-bottom with z-index 1000
     and the assist panel ends at viewport-bottom too, so without this
     pad the textarea gets occluded (desktop) or fully hidden under
     the banner (mobile, where the panel is full-width). The variable
     defaults to 0px and is set by CookieConsentBanner.vue while the
     banner is rendered. */
  padding-bottom: calc(0.75rem + var(--cookie-banner-h, 0px));
  border-top: 1px solid var(--border);
  flex-shrink: 0;
}

.assist-input textarea {
  flex: 1;
  min-width: 0;             /* let flex shrink below content width */
  padding: 0.5rem 0.6rem;
  border: 1px solid var(--border);
  border-radius: 4px;
  font: inherit;
  font-size: 0.8rem;
  background: var(--surface);
  color: var(--text);
  outline: none;
  /* Wrap long words/URLs so the textarea never widens past the
     panel — this was the mobile bug where pasting a URL pushed the
     entire input row off-screen. */
  resize: none;
  overflow-y: auto;
  white-space: pre-wrap;
  overflow-wrap: anywhere;
  /* Auto-grow ceiling. Past ~8 short lines the box stops growing
     and scrolls; without the cap a long paste would push the
     messages list out of view entirely on mobile. */
  max-height: 12rem;
  line-height: 1.35;
}

.assist-input textarea:focus {
  border-color: var(--accent);
}

.assist-input button {
  padding: 0.5rem 0.75rem;
  background: var(--cta);
  color: var(--on-cta);
  border: none;
  border-radius: 4px;
  font-size: 0.75rem;
  font-weight: 600;
  cursor: pointer;
  flex-shrink: 0;
}

.assist-input button:disabled {
  opacity: 0.5;
  cursor: not-allowed;
}
</style>
