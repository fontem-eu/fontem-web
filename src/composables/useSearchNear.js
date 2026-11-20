/**
 * The reader's region, for ranking search results near them (`near=`).
 *
 * By default an estimate: /api/geo/client-region looks the connection's IP
 * address up in a database on Dargle's own servers and answers with a NUTS 3
 * region, keeping neither. The reader can pick another region or turn the
 * ranking off; that choice is kept in this browser only (localStorage), never
 * sent anywhere but as the `near` of their own searches.
 *
 * The region is sent by the page rather than read by the search endpoint
 * from the request, so a cached search response is never someone else's.
 */
import { ref } from 'vue'
import { fetchClientRegion } from '../api/geo.js'

export const NEAR_KEY = 'dargle.search.near'

// The first search waits this long for the estimate, then runs without it.
const ESTIMATE_WAIT_MS = 1500

function readChoice() {
  try {
    const v = JSON.parse(globalThis.localStorage?.getItem(NEAR_KEY) || 'null')
    if (v?.off === true) return { off: true }
    if (typeof v?.code === 'string' && /^[A-Z]{2}[A-Z0-9]{0,3}$/.test(v.code)) {
      return { code: v.code, name: typeof v.name === 'string' ? v.name : v.code }
    }
  } catch { /* unreadable or blocked storage: no choice */ }
  return null
}

function writeChoice(v) {
  try {
    if (v === null) globalThis.localStorage?.removeItem(NEAR_KEY)
    else globalThis.localStorage?.setItem(NEAR_KEY, JSON.stringify(v))
  } catch { /* blocked storage: the choice lasts for this page only */ }
}

// One estimate per page load, however many searches ask.
let estimate = null
function estimateOnce() {
  if (!estimate) {
    estimate = fetchClientRegion()
      .then((r) => (r?.nuts3 ? { code: r.nuts3, name: r.nuts3_name || r.nuts3 } : null))
      .catch(() => null)
  }
  return estimate
}
/** Forget the estimate (tests). */
export function resetNearEstimate() { estimate = null }

export function useSearchNear() {
  // { code, name, estimated } or null; `off` when the reader turned it off.
  const near = ref(null)
  const off = ref(false)
  // Moves on every choice the reader makes. An estimate that arrives after
  // one is too late: the reader's choice stands (a region picked, or the
  // ranking turned off, while the estimate was still on its way).
  let decided = 0

  /** Settle the region before a search: the reader's choice, else the estimate. */
  async function resolve() {
    const asked = decided
    const choice = readChoice()
    if (choice?.off) {
      off.value = true
      near.value = null
      return
    }
    off.value = false
    if (choice) {
      near.value = { ...choice, estimated: false }
      return
    }
    let timer
    const late = new Promise((res) => { timer = setTimeout(() => res(undefined), ESTIMATE_WAIT_MS) })
    const found = await Promise.race([estimateOnce(), late])
    clearTimeout(timer)
    if (asked !== decided) return
    if (found !== undefined) {
      near.value = found ? { ...found, estimated: true } : null
      return
    }
    // Too slow for this search; the next one uses it if it arrives.
    estimateOnce().then((r) => {
      if (r && asked === decided && !near.value && !readChoice()) near.value = { ...r, estimated: true }
    })
  }

  function choose(code, name) {
    decided += 1
    writeChoice({ code, name })
    off.value = false
    near.value = { code, name, estimated: false }
  }

  function turnOff() {
    decided += 1
    writeChoice({ off: true })
    off.value = true
    near.value = null
  }

  /** Forget the reader's choice and go back to the estimate. */
  function useEstimate() {
    decided += 1
    writeChoice(null)
    return resolve()
  }

  return { near, off, resolve, choose, turnOff, useEstimate }
}
