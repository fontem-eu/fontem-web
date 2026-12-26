/**
 * Discussions — threads people start on a story, company, authority,
 * lobbyist, contract or grant, and the posts inside them.
 *
 * Every new post comes back `pending`: the platform's own model reads it
 * before anyone else can, usually within seconds. `waitForCheck` polls the
 * post until that check has answered.
 */
import { request } from './community.js'
import { contractPath } from '../utils/contractPath.js'

/** The entity kinds a discussion can be about. */
export const ENTITY_TYPES = ['story', 'company', 'authority', 'lobbyist', 'contract', 'grant']

function qs(params) {
  const p = new URLSearchParams()
  for (const [k, v] of Object.entries(params)) {
    if (v !== undefined && v !== null && v !== '') p.set(k, v)
  }
  return p.toString()
}

export function listDiscussions(entityType, entityId, { sort = 'voices', limit = 20, offset = 0 } = {}) {
  return request('GET', `/discussions?${qs({ entity_type: entityType, entity_id: entityId, sort, limit, offset })}`)
}

export function recentDiscussions({ limit = 10, offset = 0 } = {}) {
  return request('GET', `/discussions/recent?${qs({ limit, offset })}`)
}

export function discussionCounts(entityType, ids) {
  return request('GET', `/discussions/counts?${qs({ entity_type: entityType, ids: ids.join(',') })}`)
}

export function getDiscussion(id) {
  return request('GET', `/discussions/${encodeURIComponent(id)}`)
}

export function getPost(id) {
  return request('GET', `/discussions/posts/${encodeURIComponent(id)}`)
}

export function postingStatus() {
  return request('GET', '/discussions/posting-status')
}

export function startDiscussion({ entityType, entityId, title, body }) {
  return request('POST', '/discussions', {
    entity_type: entityType, entity_id: entityId, title, body,
  })
}

export function addPost(discussionId, body, replyTo = null) {
  const payload = { body }
  if (replyTo) payload.reply_to = replyTo
  return request('POST', `/discussions/${encodeURIComponent(discussionId)}/posts`, payload)
}

export function toggleVoice(discussionId) {
  return request('POST', `/discussions/${encodeURIComponent(discussionId)}/voice`)
}

export function removePost(postId) {
  return request('DELETE', `/discussions/posts/${encodeURIComponent(postId)}`)
}

export function reportPost(postId, reason, details = '') {
  return request('POST', `/discussions/posts/${encodeURIComponent(postId)}/report`, { reason, details })
}

export function appealPost(postId, note) {
  return request('POST', `/discussions/posts/${encodeURIComponent(postId)}/appeal`, { note })
}

export function moderationQueue(limit = 50) {
  return request('GET', `/discussions/moderation/queue?${qs({ limit })}`)
}

export function decidePost(postId, decision, reason = '') {
  return request('POST', `/discussions/moderation/posts/${encodeURIComponent(postId)}`, { decision, reason })
}

export function toggleFollow(discussionId) {
  return request('POST', `/discussions/${encodeURIComponent(discussionId)}/follow`)
}

export function followingDiscussions({ limit = 20, offset = 0 } = {}) {
  return request('GET', `/discussions/following?${qs({ limit, offset })}`)
}

/** Add a photo to one of your posts. It waits for a moderator. */
export function uploadPhoto(postId, file, caption = '') {
  const form = new FormData()
  form.append('file', file)
  if (caption) form.append('caption', caption)
  return request('POST', `/discussions/posts/${encodeURIComponent(postId)}/photos`, form)
}

export function removePhoto(photoId) {
  return request('DELETE', `/discussions/photos/${encodeURIComponent(photoId)}`)
}

export function decidePhoto(photoId, decision, reason = '') {
  return request('POST', `/discussions/moderation/photos/${encodeURIComponent(photoId)}`, { decision, reason })
}

/** What a post may carry (server MAX_PHOTOS_PER_POST, MAX_RASTER_BYTES). */
export const MAX_PHOTOS = 5
export const MAX_PHOTO_BYTES = 20 * 1024 * 1024
export const PHOTO_TYPES = ['image/jpeg', 'image/png', 'image/webp']

/** Reasons a reader can give when reporting a post (server REPORT_REASONS). */
export const REPORT_REASONS = [
  'insult', 'harassment', 'hate', 'spam', 'personal_data', 'misinformation', 'off_topic', 'other',
]

/**
 * Poll a pending post until its check has answered. Resolves with the post
 * as it now stands — published, held, blocked — or, if the check is still
 * running after `timeoutMs`, with the post still pending: the caller says
 * "it will appear once checked" rather than waiting forever.
 */
export async function waitForCheck(postId, { intervalMs = 1500, timeoutMs = 45000, sleep } = {}) {
  const pause = sleep || ((ms) => new Promise((r) => setTimeout(r, ms)))
  const deadline = Date.now() + timeoutMs
  // Each look waits for the one before it, so this recurses rather than
  // awaiting in a loop.
  const settled = async (post) => {
    if (post?.status !== 'pending' || Date.now() >= deadline) return post
    await pause(intervalMs)
    return settled(await getPost(postId))
  }
  return settled(await getPost(postId))
}

/** Where a discussion's subject lives in the app. */
export function entityPath(entityType, entityId) {
  const id = encodeURIComponent(entityId)
  switch (entityType) {
    case 'story': return `/stories/${id}`
    case 'company': return `/company/${id}#discussions`
    case 'authority': return `/authority/${id}#discussions`
    case 'lobbyist': return `/lobbyist/${id}`
    case 'contract': return contractPath(entityId)
    case 'grant': return `/grant/${id}`
    default: return '/'
  }
}
