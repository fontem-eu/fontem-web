/**
 * This tab's id, sent as X-Client-Id with every API call.
 *
 * The server records it on each change it announces on the live stream
 * (/capi/live), so a tab can tell its own edits — which it has already
 * applied — from everyone else's. One per page load, never stored: a second
 * tab of the same user is somebody else as far as echoes go.
 */
let id = null

function make() {
  const c = globalThis.crypto
  if (c && typeof c.randomUUID === 'function') return c.randomUUID()
  // Older browsers: sixteen random bytes as hex tell two tabs apart just as well.
  const bytes = new Uint8Array(16)
  c?.getRandomValues?.(bytes)
  return `t-${Date.now().toString(36)}-${[...bytes].map((b) => b.toString(16).padStart(2, '0')).join('')}`
}

export function clientId() {
  if (!id) id = make()
  return id
}
