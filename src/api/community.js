/**
 * Community API client — calls /capi/ endpoints for collaborative data stories,
 * issues, moderation, and user management.
 *
 * Session model (2026-06-13, see ./session.js):
 *
 * The access JWT is held in memory by the session store; the refresh
 * token rides in an httpOnly cookie. A 401 on a token-bearing request
 * triggers a silent /auth/refresh; if that succeeds we replay the
 * original request with the fresh access token. If refresh fails the
 * user is signed out and the caller sees the original 401 propagate.
 */

import { withLang } from './_lang.js'
import { PAGE_SIZE, MAX_PAGE_SIZE, pageQuery, fetchAll } from '../utils/paging.js'
import { capiBase } from './_origin.js'
import { fetchRetrying } from './_retry.js'
import { getAccessToken, refresh, whenSessionReady } from './session.js'
import { clientId } from './clientId.js'
import { visitorKey } from '../utils/visitorKey.js'
import { ApiError, apiError, say } from './apiError.js'


function authHeaders() {
  const token = getAccessToken()
  return token ? { Authorization: `Bearer ${token}` } : {}
}

// Which tab sent this, so the live stream can tell this tab's own edits
// from everyone else's (see ./clientId.js). Browser only: a server-side
// render is nobody's tab.
function tabHeader() {
  return globalThis.window === undefined ? {} : { 'X-Client-Id': clientId() }
}

// A visitor's key (../utils/visitorKey.js), to the two API areas that read it:
// it is nobody else's business.
function visitorHeader(path) {
  if (!/^\/(ask|answers)(\/|$|\?)/.test(path || '')) return {}
  const key = visitorKey()
  return key ? { 'X-Visitor-Key': key } : {}
}

// Build fetch() init for a request. FormData (file uploads) must not be
// JSON-stringified, and the browser has to set its own multipart
// Content-Type (with the boundary), so we only set JSON otherwise.
function buildRequestInit(method, body, path) {
  const isForm = typeof FormData !== 'undefined' && body instanceof FormData
  const headers = { ...authHeaders(), ...tabHeader(), ...visitorHeader(path) }
  if (!isForm) headers['Content-Type'] = 'application/json'
  const opts = { method, headers, credentials: 'include' }
  if (body !== undefined) opts.body = isForm ? body : JSON.stringify(body)
  return { opts, sentAuth: 'Authorization' in headers }
}

export async function request(method, path, body, { retries = 0, refreshed = false } = {}) {
  // Wait for the cold-boot session restore to settle before sending —
  // otherwise the first call on a freshly-loaded page can race ahead
  // of the cookie→token refresh and go out anonymous, which 404s any
  // private resource. No-op once settled (and on SSR).
  await whenSessionReady()
  const { opts, sentAuth } = buildRequestInit(method, body, path)
  // GETs ride the 429-retry wrapper; it passes writes through untouched.
  const res = await fetchRetrying(`${capiBase()}${withLang(path)}`, opts)

  // 401 on a token-bearing request: try a silent refresh exactly once.
  // The session store dedupes concurrent refreshes so N parallel API
  // calls that all 401 produce a single /auth/refresh round trip.
  if (res.status === 401 && sentAuth && !refreshed) {
    const ok = await refresh()
    if (ok) {
      return request(method, path, body, { retries, refreshed: true })
    }
    // Refresh failed — the session store has already cleared local
    // state. Bounce to /login so the user can re-authenticate.
    if (typeof globalThis !== 'undefined' && globalThis.location) {
      globalThis.location.href = '/login'
    }
    throw new Error(say('errors.session_expired'))
  }

  // Retry on transient server errors (GET only).
  //
  // Deliberately NOT extended to gateway timeouts. A retry turns a
  // server error into a slow success and takes the evidence with it: the
  // three flaky e2e failures this was briefly used to paper over were all
  // worth diagnosing, and one of them (a 60s SPARQL scan ending in 504)
  // got materially worse when retried. 429 is different since 2026-08:
  // it is our OWN nginx limiter, keyed on client IP, and a legitimate
  // burst of parallel requests can trip it. fetchRetrying above absorbs
  // it with backoff for GETs — and unlike the papered-over retries, it
  // announces itself (the shell's footnote, the nginx marker header),
  // so the evidence survives.
  if (res.status >= 500 && method === 'GET' && retries < 2) {
    await new Promise((r) => setTimeout(r, 1000 * (retries + 1)))
    return request(method, path, body, { retries: retries + 1, refreshed })
  }

  if (!res.ok) {
    // An ApiError (./apiError.js): its message is in the reader's language;
    // `status` says what happened without parsing the message, and `body`
    // carries what a caller needs to recover: a 409 on a document save
    // returns the revision and content it protected, so the editor can
    // show the difference rather than just failing.
    throw new ApiError(res.status, await res.text().catch(() => ''), { method, path })
  }
  if (res.status === 204) return null
  return res.json()
}

// ── Reports ─────────────────────────────────────────────────────
export function createReport(title, abstract) {
  return request('POST', '/data-stories', { title, abstract })
}

/**
 * Admin: every registered account, with sign-in and activity trivia.
 *
 * Admin-only on the server (`admin:users_list`). For anyone else this rejects
 * with `err.status === 403`, which the page shows as a refusal rather than a
 * failure.
 */
export function listAdminUsers({ sort, limit, offset } = {}) {
  const params = new URLSearchParams()
  if (sort) params.set('sort', sort)
  if (limit !== undefined) params.set('limit', String(limit))
  if (offset !== undefined) params.set('offset', String(offset))
  const qs = params.toString()
  return request('GET', qs ? `/admin/users?${qs}` : '/admin/users')
}

/** The administrators' record of the assistant: totals over the last `days`. */
export function getAiSummary({ days } = {}) {
  return request('GET', days ? `/admin/ai/summary?days=${encodeURIComponent(days)}` : '/admin/ai/summary')
}

/** A page of what the assistant was asked, newest first; `before` is the
 * previous page's `next`. */
export function listAiInteractions({ surface, asker, status, q, before, limit } = {}) {
  const params = new URLSearchParams()
  for (const [key, value] of Object.entries({ surface, asker, status, q, before })) {
    if (value) params.set(key, value)
  }
  if (limit !== undefined) params.set('limit', String(limit))
  const qs = params.toString()
  return request('GET', qs ? `/admin/ai/interactions?${qs}` : '/admin/ai/interactions')
}

export function getAiInteraction(id) {
  return request('GET', `/admin/ai/interactions/${encodeURIComponent(id)}`)
}

export function getReport(id) {
  return request('GET', `/data-stories/${encodeURIComponent(id)}`)
}

export function listReports({ scope, limit, offset, tag } = {}) {
  const params = new URLSearchParams()
  if (scope) params.set('scope', scope)
  if (limit !== undefined) params.set('limit', String(limit))
  if (offset !== undefined) params.set('offset', String(offset))
  if (tag) params.set('tag', tag)
  const qs = params.toString()
  return request('GET', qs ? `/data-stories?${qs}` : '/data-stories')
}

export function updateReport(id, fields) {
  return request('PUT', `/data-stories/${encodeURIComponent(id)}`, fields)
}

export function deleteReport(id) {
  return request('DELETE', `/data-stories/${encodeURIComponent(id)}`)
}

// ── User profiles ───────────────────────────────────────────────
// A public author profile: identity + summary/links + the user's public
// articles + recent activity. Readable anonymously.
export function getUserProfile(userId) {
  return request('GET', `/users/${encodeURIComponent(userId)}/profile`)
}

// Update the signed-in user's own profile extras (summary + links, and
// optionally the avatar focal point avatar_x/avatar_y as percentages).
export function updateMyProfile({
  summary, links, avatar_x, avatar_y,
  name, show_email, use_custom_email, custom_email, home_nuts,
}) {
  const body = { summary, links }
  if (avatar_x !== undefined) body.avatar_x = avatar_x
  if (avatar_y !== undefined) body.avatar_y = avatar_y
  if (name !== undefined) body.name = name
  if (show_email !== undefined) body.show_email = show_email
  if (use_custom_email !== undefined) body.use_custom_email = use_custom_email
  if (custom_email !== undefined) body.custom_email = custom_email
  if (home_nuts !== undefined) body.home_nuts = home_nuts
  return request('PUT', '/users/me/profile', body)
}

// Upload the signed-in user's avatar image (multipart). Returns { avatar_url }.
export function uploadAvatar(file) {
  const form = new FormData()
  form.append('file', file)
  return request('POST', '/users/me/avatar', form)
}

// ── Translations ────────────────────────────────────────────────
//
// A story has one original (title/abstract/document in `language`)
// and per-language translations. Saving a translation pins it to the
// original's current content_version; edits to the original flip
// `outdated` on every translation until re-saved or resolved.

export function listTranslations(id) {
  return request('GET', `/data-stories/${encodeURIComponent(id)}/translations`)
}

export function getTranslation(id, lang) {
  return request('GET', `/data-stories/${encodeURIComponent(id)}/translations/${encodeURIComponent(lang)}`)
}

export function saveTranslation(id, lang, { title, abstract, tiptap }) {
  return request('PUT', `/data-stories/${encodeURIComponent(id)}/translations/${encodeURIComponent(lang)}`, {
    title, abstract, tiptap, version: 2,
  })
}

export function resolveTranslation(id, lang) {
  return request('POST', `/data-stories/${encodeURIComponent(id)}/translations/${encodeURIComponent(lang)}/resolve`)
}

export function deleteTranslation(id, lang) {
  return request('DELETE', `/data-stories/${encodeURIComponent(id)}/translations/${encodeURIComponent(lang)}`)
}

// ── Tags ────────────────────────────────────────────────────────
//
// Story tags (PUT) is owner-only. The server normalises whatever
// free-text the client sends into slug form, dedupes, and rejects
// >3. The returned `tags` are the canonical slugs the server stored.

export function setStoryTags(id, tags) {
  return request('PUT', `/data-stories/${encodeURIComponent(id)}/tags`, { tags })
}

export function listAllTags() {
  return request('GET', '/tags')
}

export function listFollowedTags() {
  return request('GET', '/me/followed-tags')
}

export function followTag(tag) {
  return request('POST', '/me/followed-tags', { tag })
}

export function unfollowTag(tag) {
  return request('DELETE', `/me/followed-tags/${encodeURIComponent(tag)}`)
}

// ── Flowers (Medium-style clap) ─────────────────────────────────
// Two routes — GET returns the current {total, mine, max_per_user},
// POST adds one flower to the caller's count. Cap of 50 per user
// per story is enforced server-side; the UI also disables clicks
// past 50 so the cap reads as immediate.

export function getFlowers(id) {
  return request('GET', `/data-stories/${encodeURIComponent(id)}/flowers`)
}

export function giveFlower(id) {
  return request('POST', `/data-stories/${encodeURIComponent(id)}/flowers`)
}

// ── Sections ────────────────────────────────────────────────────
// Sections are gone: an article is title + abstract + body, written
// through saveDocument and structured by the headings inside it. The
// per-section CRUD, lock and version wrappers went with the endpoints
// they called — nothing in the app used them.

// ── Sharing ─────────────────────────────────────────────────────
export function getAccess(reportId) {
  return request('GET', `/data-stories/${encodeURIComponent(reportId)}/access`)
}

export function grantAccess(reportId, data) {
  return request('POST', `/data-stories/${encodeURIComponent(reportId)}/access`, data)
}

export function revokeAccess(reportId, accessId) {
  return request(
    'DELETE',
    `/data-stories/${encodeURIComponent(reportId)}/access/${encodeURIComponent(accessId)}`,
  )
}

// ── Issues ──────────────────────────────────────────────────────
export function createIssue(data) {
  return request('POST', '/issues', data)
}

export function listIssues(params) {
  const qs = params ? '?' + new URLSearchParams(params).toString() : ''
  return request('GET', `/issues${qs}`)
}

export function listActivity(params) {
  const qs = params ? '?' + new URLSearchParams(params).toString() : ''
  return request('GET', `/activity${qs}`)
}

export function getIssue(id) {
  return request('GET', `/issues/${encodeURIComponent(id)}`)
}

export function addComment(issueId, body) {
  return request('POST', `/issues/${encodeURIComponent(issueId)}/comments`, { body })
}

export function voteIssue(issueId, direction) {
  return request('POST', `/issues/${encodeURIComponent(issueId)}/vote`, { direction })
}

// ── Moderation ──────────────────────────────────────────────────
export function flagContent(data) {
  return request('POST', '/flags', data)
}

export function getModerationLog() {
  return request('GET', '/moderation/log')
}

// ── Users ───────────────────────────────────────────────────────
export function getCurrentUser() {
  return request('GET', '/users/me')
}

export function deleteCurrentUser() {
  return request('DELETE', '/users/me')
}

// ── AI Assist ──────────────────────────────────────────────────
// The assistant owns its own history and token accounting server-side.
// Frontend callers only send the current message + a context blob.

export function getAssistConversation(conversationKey) {
  return request('GET', `/assist/conversations/${encodeURIComponent(conversationKey)}`)
}

/**
 * One page of a conversation, newest first, oldest-first within the page.
 *
 * `before` is the `next_before` cursor from a previous response; omit it for
 * the newest page. The cursor is opaque — it encodes (created_at, id), which
 * is what keeps paging exact while a turn is appending tool rows underneath
 * the reader.
 *
 * The unpaged sibling above is still what provenance tooling uses; this is
 * what the panel opens with, so that opening a long conversation costs the
 * same as opening a short one.
 */
/**
 * One page of the signed-in user's conversations, newest activity first.
 *
 * Report chats and the global chat are included. Pass the `next_before` of
 * the previous page as `before` to get the one after it.
 */
export function listAssistConversations({ before = '', limit = 50 } = {}) {
  const qs = new URLSearchParams()
  if (before) qs.set('before', before)
  if (limit) qs.set('limit', String(limit))
  const suffix = qs.toString() ? `?${qs}` : ''
  return request('GET', `/assist/conversations${suffix}`)
}

/** Start a new conversation. The key is minted server-side. */
export function createAssistConversation(title = '') {
  return request('POST', '/assist/conversations', { title })
}

export function renameAssistConversation(conversationKey, title) {
  return request(
    'PATCH', `/assist/conversations/${encodeURIComponent(conversationKey)}`, { title },
  )
}

/**
 * Delete ONE conversation.
 *
 * Not to be confused with DELETE /assist/conversations, which deletes every
 * conversation the user has. That one is not what a delete button calls.
 */
export function deleteAssistConversation(conversationKey) {
  return request('DELETE', `/assist/conversations/${encodeURIComponent(conversationKey)}`)
}

export function getAssistConversationPage(conversationKey, { before = '', limit = 30 } = {}) {
  const qs = new URLSearchParams()
  if (before) qs.set('before', before)
  if (limit) qs.set('limit', String(limit))
  const suffix = qs.toString() ? `?${qs}` : ''
  return request(
    'GET',
    `/assist/conversations/${encodeURIComponent(conversationKey)}/messages${suffix}`,
  )
}

/**
 * What led the agent to take an action: the prompt, the tool calls it made,
 * and the answer it gave. Keyed by the tool call an activity entry names.
 *
 * 404 covers both "no such call" and "not yours" — the server does not
 * distinguish them, because saying which ids exist is what an enumeration
 * attack needs.
 */
export function getAgentContext(messageId) {
  return request('GET', `/assist/provenance/${encodeURIComponent(messageId)}`)
}

export function deleteAssistConversations() {
  return request('DELETE', '/assist/conversations')
}

export function getAssistUsage() {
  return request('GET', '/assist/usage')
}

// ── Provider credentials ──────────────────────────────────────
// Write-only by design: putProviderCredential sends a key and nothing
// ever reads one back. listProviderCredentials returns which providers
// are configured plus a fingerprint, never key material.

// Which built-in models are on offer, and which one this user picked.
// Ids are curated server-side; the browser never names a model file.
export function listAssistantModels() {
  return request('GET', '/assist/models')
}

export function chooseAssistantModel(modelId) {
  return request('PUT', '/assist/models', { model_id: modelId })
}

export function listProviderCredentials() {
  return request('GET', '/assist/credentials')
}

export function putProviderCredential({ provider, apiKey, model }) {
  return request('PUT', '/assist/credentials', {
    provider, api_key: apiKey, model: model || null,
  })
}

export function deleteProviderCredential(provider) {
  return request('DELETE', `/assist/credentials/${encodeURIComponent(provider)}`)
}

export function getAssistUsageHistory(days = 30) {
  return request('GET', `/assist/usage-history?days=${days}`)
}

// ── v2 Document API ────────────────────────────────────────

// ── Reviews ─────────────────────────────────────────────────────
//
// Two kinds. A change review proposes a draft as the published text and
// is read as a diff; an article review is one version read end to end,
// with comments and nothing to merge.

/** Start a review. `kind` is 'change' or 'article'. */
export function openReview(reportId, kind = 'change', title = '', body = '') {
  return request('POST', `/data-stories/${encodeURIComponent(reportId)}/reviews`,
                 { kind, title, body })
}

export function listReviews(reportId, state = 'open') {
  return request(
    'GET',
    `/data-stories/${encodeURIComponent(reportId)}/reviews?state=${encodeURIComponent(state)}`,
  )
}

/** One review: its diff or its blocks, plus the conversation. */
export function getReview(reportId, reviewId) {
  return request('GET', `${_reviewPath(reportId, reviewId)}`)
}

/** Ask somebody to read it. They can then open it and comment. */
export function inviteReviewer(reportId, reviewId, userId) {
  return request('POST', `${_reviewPath(reportId, reviewId)}/reviewers`,
                 { user_id: userId })
}

/** An inline comment, anchored to a block of the document. */
export function commentOnReview(reportId, reviewId, body, anchor = null) {
  return request('POST', `${_reviewPath(reportId, reviewId)}/comments`,
                 { body, anchor })
}

export function resolveReviewComment(reportId, reviewId, commentId) {
  return request(
    'POST',
    `${_reviewPath(reportId, reviewId)}/comments/${encodeURIComponent(commentId)}/resolve`,
  )
}

/** Publish a change review — fast-forward only. */
export function publishReview(reportId, reviewId) {
  return request('POST', `${_reviewPath(reportId, reviewId)}/publish`)
}

/** Withdraw a proposal, or mark a read as done. */
export function closeReview(reportId, reviewId, state = 'closed') {
  return request(
    'POST',
    `${_reviewPath(reportId, reviewId)}/close?state=${encodeURIComponent(state)}`,
  )
}

/**
 * Everything I started or was asked to read, most recently active first, a
 * page at a time. Pass the last row's `cursorOf` as `before` for the next.
 */
export function myReviews({ limit = PAGE_SIZE.reviews, before = '' } = {}) {
  return request('GET', `/data-stories/my-reviews${pageQuery({ limit, before })}`)
}

function _reviewPath(reportId, reviewId) {
  return `/data-stories/${encodeURIComponent(reportId)}/reviews/${encodeURIComponent(reviewId)}`
}

/** The article's revisions, newest first, each with what it changed. */
export function listRevisions(reportId, limit = 50) {
  return request(
    'GET',
    `/data-stories/${encodeURIComponent(reportId)}/revisions?limit=${limit}`,
  )
}

/**
 * Block-level changes between two revisions. With no arguments: what the
 * most recent save changed.
 */
export function diffRevisions(reportId, from = null, to = null) {
  const q = new URLSearchParams()
  if (from) q.set('from', from)
  if (to) q.set('to', to)
  const query = q.toString()
  const suffix = query ? `?${query}` : ''
  return request(
    'GET',
    `/data-stories/${encodeURIComponent(reportId)}/diff${suffix}`,
  )
}

/** Bring an older revision back as a new one on top of the history. */
export function restoreRevision(reportId, revisionId) {
  return request(
    'POST',
    `/data-stories/${encodeURIComponent(reportId)}/revisions/${encodeURIComponent(revisionId)}/restore`,
  )
}

/**
 * Save the document, naming the revision it was written against.
 *
 * `baseRevision` is what lets the server tell a fresh save from one
 * built on a stale buffer. A save that does not name its baseline is
 * refused with 409 rather than allowed to overwrite — which is what a
 * published story lost its widgets to. `version` is the document
 * FORMAT, a different thing that has been mistaken for this before.
 */
export function saveDocument(reportId, tiptapJson, baseRevision = null,
                             authorKind = 'human') {
  return request('PUT', `/data-stories/${encodeURIComponent(reportId)}/content`, {
    tiptap: tiptapJson,
    version: 2,
    base_revision: baseRevision,
    // Who wrote what is being saved. An assistant edit recorded as one
    // shows up in the history under its own name, which is what makes it
    // findable and droppable — the invisible version is how a published
    // story lost its widgets.
    author_kind: authorKind,
  })
}

/**
 * Make `png` (an image of one of the story's charts) the story's cover; its
 * cards show it. The server keeps it as the story's own image.
 * @returns {Promise<{cover_image: string}>}
 */
export async function setStoryCover(reportId, png) {
  const form = new FormData()
  form.append('file', png, 'cover.png')
  const res = await fetch(`/capi/data-stories/${encodeURIComponent(reportId)}/cover`, {
    method: 'POST',
    headers: authHeaders(),
    body: form,
  })
  if (!res.ok) throw await apiError(res, { fallback: 'errors.upload_failed' })
  return res.json()
}

export async function uploadImage(reportId, file) {
  const form = new FormData()
  form.append('file', file)
  const res = await fetch(`/capi/data-stories/${encodeURIComponent(reportId)}/upload`, {
    method: 'POST',
    headers: authHeaders(),
    body: form,
  })
  if (!res.ok) throw await apiError(res, { fallback: 'errors.upload_failed' })
  return res.json()
}

// ── Investigations ──────────────────────────────────────────────
// Aggregating workspaces (M2). Membership = capability flags; the list
// endpoint returns each investigation with the caller's `membership` so
// the UI can show their role.
// A page at a time, newest activity first — see src/utils/paging.js.
export function listInvestigations({ limit = PAGE_SIZE.investigations, before = '' } = {}) {
  return request('GET', `/investigations${pageQuery({ limit, before })}`)
}
// Every investigation the caller belongs to. For the pickers (attach a story,
// pocket a chart, attach a studio project), which choose from all of them.
export function listAllInvestigations() {
  return fetchAll(listInvestigations, MAX_PAGE_SIZE.investigations)
}
export function createInvestigation(name, description = '') {
  return request('POST', '/investigations', { name, description })
}
export function getInvestigation(id) {
  return request('GET', `/investigations/${encodeURIComponent(id)}`)
}
export function updateInvestigation(id, fields) {
  return request('PUT', `/investigations/${encodeURIComponent(id)}`, fields)
}
export function deleteInvestigation(id, content = 'orphan') {
  return request('DELETE', `/investigations/${encodeURIComponent(id)}?content=${content}`)
}
export function listInvestigationMembers(id) {
  return request('GET', `/investigations/${encodeURIComponent(id)}/members`)
}
export function addInvestigationMember(id, member) {
  // member: { email | user_id, role }
  return request('POST', `/investigations/${encodeURIComponent(id)}/members`, member)
}
export function updateInvestigationMember(id, uid, caps) {
  return request('PUT', `/investigations/${encodeURIComponent(id)}/members/${encodeURIComponent(uid)}`, caps)
}
export function removeInvestigationMember(id, uid) {
  return request('DELETE', `/investigations/${encodeURIComponent(id)}/members/${encodeURIComponent(uid)}`)
}

// ── Investigation ↔ story association (M4) ──────────────────────
export function listInvestigationStories(id) {
  return request('GET', `/investigations/${encodeURIComponent(id)}/stories`)
}
export function addInvestigationStory(id, reportId) {
  return request('POST', `/investigations/${encodeURIComponent(id)}/stories`, { report_id: reportId })
}
export function removeInvestigationStory(id, reportId) {
  return request('DELETE', `/investigations/${encodeURIComponent(id)}/stories/${encodeURIComponent(reportId)}`)
}

// ── Dossiers ────────────────────────────────────────────────────
// Thin tree-of-articles (M3). getDossier returns the dossier + its flat
// `articles` list ({id, title, parent_id}); the client assembles the tree.
export function listDossiers() {
  return request('GET', '/dossiers')
}
export function createDossier(name, investigationId = null) {
  return request('POST', '/dossiers', { name, investigation_id: investigationId })
}
export function getDossier(id) {
  return request('GET', `/dossiers/${encodeURIComponent(id)}`)
}
export function updateDossier(id, name) {
  return request('PUT', `/dossiers/${encodeURIComponent(id)}`, { name })
}
export function deleteDossier(id, content = 'orphan') {
  return request('DELETE', `/dossiers/${encodeURIComponent(id)}?content=${content}`)
}
export function addDossierArticle(id, reportId, parentId = null) {
  return request('POST', `/dossiers/${encodeURIComponent(id)}/articles`, { report_id: reportId, parent_id: parentId })
}
export function removeDossierArticle(id, reportId) {
  return request('DELETE', `/dossiers/${encodeURIComponent(id)}/articles/${encodeURIComponent(reportId)}`)
}

// ── Visualizations (server-side; the pocket's successor) (M5) ────
export function listVisualizations(investigationId = null) {
  const qs = investigationId ? `?investigation_id=${encodeURIComponent(investigationId)}` : ''
  return request('GET', `/visualizations${qs}`)
}
export function createVisualization(payload) {
  // payload: { name, widget_type, config, investigation_id? }
  return request('POST', '/visualizations', payload)
}
export function deleteVisualization(id) {
  return request('DELETE', `/visualizations/${encodeURIComponent(id)}`)
}
export function attachVisualization(id, investigationId) {
  return request('POST', `/visualizations/${encodeURIComponent(id)}/attach`, { investigation_id: investigationId })
}
export function detachVisualization(id) {
  return request('POST', `/visualizations/${encodeURIComponent(id)}/detach`)
}

// ── Dossier sharing + effective access (Phase C/D) ──────────────
export function dossierEffectiveAccess(id) {
  return request('GET', `/dossiers/${encodeURIComponent(id)}/effective-access`)
}
export function listDossierAccess(id) {
  return request('GET', `/dossiers/${encodeURIComponent(id)}/access`)
}
export function shareDossier(id, payload) {
  // payload: { email | user_id, level }
  return request('POST', `/dossiers/${encodeURIComponent(id)}/access`, payload)
}
export function revokeDossierAccess(id, uid) {
  return request('DELETE', `/dossiers/${encodeURIComponent(id)}/access/${encodeURIComponent(uid)}`)
}

// ── Article 'who has access & why' (Phase D parity) ─────────────
export function reportEffectiveAccess(id) {
  return request('GET', `/data-stories/${encodeURIComponent(id)}/effective-access`)
}

// ── MCP access tokens ─────────────────────────────────────────
// What a user pastes into their own LLM client. The plaintext comes back
// exactly once, from createMcpToken; nothing reads one afterwards.

export function listMcpTokens() {
  return request('GET', '/assist/mcp-tokens')
}

export function createMcpToken(label) {
  return request('POST', '/assist/mcp-tokens', { label: label || '' })
}

export function revokeMcpToken(id) {
  return request('DELETE', `/assist/mcp-tokens/${encodeURIComponent(id)}`)
}

// ── Feed-query catalogue (admin) ──────────────────────────────
// Named queries are editorially-curated queries against the platform's
// stores; query groups are ordered sets of them, and a query can belong to
// several. Everything here except listPublicQueryGroups is admin-only —
// the server gates it, these helpers just call the endpoints.

export function listNamedQueries(status) {
  const qs = status ? `?status=${encodeURIComponent(status)}` : ''
  return request('GET', `/admin/named-queries${qs}`)
}

export function getNamedQuery(id) {
  return request('GET', `/admin/named-queries/${encodeURIComponent(id)}`)
}

export function createNamedQuery(fields) {
  return request('POST', '/admin/named-queries', fields)
}

export function updateNamedQuery(id, fields) {
  return request('PATCH', `/admin/named-queries/${encodeURIComponent(id)}`, fields)
}

export function deleteNamedQuery(id) {
  return request('DELETE', `/admin/named-queries/${encodeURIComponent(id)}`)
}

// Runs the saved query and STORES the verdict. Use previewNamedQuery for
// unsaved work — this one changes the catalogue.
export function validateNamedQuery(id) {
  return request('POST', `/admin/named-queries/${encodeURIComponent(id)}/validate`)
}

// Runs an unsaved draft: rows plus the same contract verdict, stored nowhere.
export function previewNamedQuery({ lang, query, params, waivers }) {
  return request('POST', '/admin/named-queries/preview', {
    lang, query, params: params || {}, waivers: waivers || {},
  })
}

export function listQueryGroups() {
  return request('GET', '/admin/query-groups')
}

export function createQueryGroup(fields) {
  return request('POST', '/admin/query-groups', fields)
}

export function updateQueryGroup(id, fields) {
  return request('PATCH', `/admin/query-groups/${encodeURIComponent(id)}`, fields)
}

export function deleteQueryGroup(id) {
  return request('DELETE', `/admin/query-groups/${encodeURIComponent(id)}`)
}

// Replaces the whole membership, in the order given — the UI edits an
// ordered list, and expressing a positional edit as a diff is where
// ordering bugs live.
export function setQueryGroupQueries(id, queryIds) {
  return request('PUT', `/admin/query-groups/${encodeURIComponent(id)}/queries`,
    { query_ids: queryIds })
}

// Anonymous: published queries in public groups. What the feed picker reads.
export function listPublicQueryGroups() {
  return request('GET', '/query-groups')
}

// ── Briefings ─────────────────────────────────────────────────
// A briefing is a curated set of queries you can watch. Browsing is
// anonymous — deciding whether one is worth watching means seeing inside it.
// Watching needs a session and hands back an Atom URL.

export function listBriefings() {
  return request('GET', '/briefings')
}

// `nuts` is a list of region prefixes; ['EU'] means everywhere. `volume` is
// how many items a week the caller wants — a volume, not a threshold, because
// the same threshold cannot serve a NUTS-3 region and the whole EU.
export function getBriefing(slug, { nuts, volume, cpv } = {}) {
  const params = new URLSearchParams()
  for (const region of nuts || []) params.append('nuts', region)
  if (volume) params.set('volume', String(volume))
  // Two-digit CPV divisions: only the contracts buying in them.
  for (const division of cpv || []) params.append('cpv', division)
  const qs = params.toString()
  const search = qs ? `?${qs}` : ''
  return request('GET', `/briefings/${encodeURIComponent(slug)}${search}`)
}

// POST, not PUT: a reader can hold several watches on one briefing at
// different scopes — 50 a week from Coimbra, 10 from Portugal, 10 from the
// EU — and each is an independent subscription with its own feed URL. An
// exact duplicate comes back as the existing watch rather than a second feed.
export function addWatch(slug, { nuts, volume_per_week } = {}) {
  return request('POST', `/briefings/${encodeURIComponent(slug)}/watches`, {
    nuts: nuts || ['EU'],
    volume_per_week: volume_per_week || 10,
  })
}

// By id, because "the watch on Public investment" no longer identifies one.
// Omitted fields are left alone, and the feed URL never changes.
export function adjustWatch(watchId, fields) {
  return request('PATCH', `/me/watches/${encodeURIComponent(watchId)}`, fields)
}

export function listMyWatches() {
  return request('GET', '/me/watches')
}

export function unwatch(watchId) {
  return request('DELETE', `/me/watches/${encodeURIComponent(watchId)}`)
}


/**
 * POST that returns the raw streaming Response instead of parsed JSON —
 * for SSE endpoints (the assistant). Carries the SAME session semantics
 * as request(): wait for cold-boot restore, attach the access token, and
 * on a 401 with a token attached, silently refresh once and replay. The
 * assistant panel used a bare fetch() before this, so an expired access
 * token never hit the refresh path — and until the server started
 * 401-ing bad tokens it was silently answered by the signed-out
 * assistant (navigate-only, no memory) with nothing in the UI saying so.
 */
export function streamRequest(path, body, { signal } = {}) {
  return openStream('POST', path, body, { signal })
}

async function openStream(method, path, body, { refreshed = false, signal } = {}) {
  await whenSessionReady()
  const { opts, sentAuth } = buildRequestInit(method, body, path)
  if (signal) opts.signal = signal
  const res = await fetch(`/capi${withLang(path)}`, opts)
  if (res.status === 401 && sentAuth && !refreshed) {
    const ok = await refresh()
    if (ok) return openStream(method, path, body, { refreshed: true, signal })
    if (typeof globalThis !== 'undefined' && globalThis.location) {
      globalThis.location.href = '/login'
    }
    throw new Error(say('errors.session_expired'))
  }
  return res
}

/**
 * Read a signed-in assistant turn from the event after `after`, as a raw
 * streaming Response. The turn runs on the server whether or not anyone is
 * connected (community-api src/assistant/turns.py), so this is how the panel
 * picks a turn up again after its connection dropped — a phone switching
 * apps — or after a reload. Closing it does nothing to the turn.
 */
export function followAssistTurn(turnId, after = 0, { signal } = {}) {
  const path = `/assist/turns/${encodeURIComponent(turnId)}/events?after=${Number(after) || 0}`
  return openStream('GET', path, undefined, { signal })
}

/** Ask a running turn to stop; it ends with a `stopped` event, keeping what it did. */
export function stopAssistTurn(turnId) {
  return request('POST', `/assist/turns/${encodeURIComponent(turnId)}/stop`)
}
