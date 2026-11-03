/**
 * A visitor's key: what makes the answers they asked for theirs, with no account
 * (community-api src/ask/answers.py). A random string this browser makes when it
 * first asks and keeps to itself; the server stores only its hash. Without
 * storage it lasts as long as the page, and so do their answers. Signing in claims
 * the answers for the account, and the key is forgotten (useMyAnswers.js).
 */
const STORE = 'dargle-visitor-key'

let memory = null

function randomKey() {
  if (globalThis.crypto?.randomUUID) return globalThis.crypto.randomUUID()
  const bytes = globalThis.crypto.getRandomValues(new Uint8Array(24))
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('')
}

export function visitorKey() {
  if (memory) return memory
  try {
    return globalThis.localStorage?.getItem(STORE) || null
  } catch {
    return null
  }
}

export const hasVisitorKey = () => Boolean(visitorKey())

/** This browser's key, made the first time it is needed. */
export function ensureVisitorKey() {
  const existing = visitorKey()
  if (existing) return existing
  const key = randomKey()
  try {
    globalThis.localStorage.setItem(STORE, key)
  } catch {
    memory = key
  }
  return key
}

export function forgetVisitorKey() {
  memory = null
  try {
    globalThis.localStorage?.removeItem(STORE)
  } catch { /* nothing was kept, then */ }
}
