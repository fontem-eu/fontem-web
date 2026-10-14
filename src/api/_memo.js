/**
 * Share GET answers that change rarely across the components that ask.
 *
 * One map view used to fetch the same series two or three times and the same
 * boundaries three or four, all at once: each watcher asked on its own and
 * nothing remembered the answer. Keyed by the final URL (language included),
 * so a request already on its way is joined rather than repeated, and an
 * answer is reused for `ttlMs`. A failure is forgotten at once, so the next
 * caller retries.
 */
const _all = new Set()

/** Forget every remembered answer, in every memo (tests start clean). */
export function clearAllMemos() {
  for (const entries of _all) entries.clear()
}

export function memoized(load, { ttlMs = 10 * 60 * 1000, max = 32 } = {}) {
  const entries = new Map()   // url -> { at, promise }
  _all.add(entries)
  const get = (url) => {
    const now = Date.now()
    const held = entries.get(url)
    if (held && now - held.at < ttlMs) {
      // Most recently used last, so the oldest is first to go.
      entries.delete(url)
      entries.set(url, held)
      return held.promise
    }
    const promise = load(url)
    entries.set(url, { at: now, promise })
    promise.catch(() => {
      if (entries.get(url)?.promise === promise) entries.delete(url)
    })
    while (entries.size > max) entries.delete(entries.keys().next().value)
    return promise
  }
  get.clear = () => entries.clear()
  return get
}
