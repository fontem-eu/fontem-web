/**
 * The bell: discussion notifications. See fontem-community-api
 * src/services/notification_service.py for who is told what.
 */
import { request } from './community.js'

export function listNotifications({ limit = 20, before = null } = {}) {
  const q = new URLSearchParams({ limit: String(limit) })
  if (before) q.set('before', before)
  return request('GET', `/notifications?${q}`)
}

export function unreadCount() {
  return request('GET', '/notifications/unread')
}

/** Mark read: { ids: [...] } | { discussion_id } | { all: true }. Returns { unread }. */
export function markRead(which) {
  return request('POST', '/notifications/read', which)
}
