/**
 * What the front page shows, loaded once per visit and again when the UI
 * language changes (titles and buyer names come translated).
 *
 * Everything here already existed behind the feed; the front page only
 * picks from it:
 *   - the newest public data stories (`/capi/data-stories`, by updated_at);
 *   - the briefing every visitor is seeded with, Public investment
 *     (`/capi/briefings/public-investment`): the top contracts by value,
 *     per calendar week, EU-wide or under a NUTS prefix;
 *   - the visitor's country, from their IP (`/api/geo/client-region`),
 *     resolved against a local database and not stored.
 *
 * Each part fails on its own: a front page without its stories still
 * shows the contracts, and the feed below it is untouched either way.
 */
import { ref } from 'vue'
import { listReports, getBriefing } from '../../api/community.js'
import { fetchClientRegion } from '../../api/geo.js'
import { DEFAULT_BRIEFING_SLUG } from '../../composables/useBriefingStream.js'
import { briefingLink } from '../../utils/briefingLink.js'

const DAY_MS = 24 * 60 * 60 * 1000

/** How many stories: one to lead, two under it. */
export const STORY_COUNT = 3
/** Europe's biggest: the last seven days, five of them. */
export const BIGGEST_DAYS = 7
export const BIGGEST_COUNT = 5
/** The visitor's country: the last two weeks, four of them. */
export const LOCAL_DAYS = 14
export const LOCAL_COUNT = 4

/**
 * Per calendar week, how many items to ask for. The briefing ranks inside
 * each week, so a rolling window that spans two weeks needs enough of
 * each to hold its top few; twenty a week leaves room.
 */
const EU_VOLUME = 20
const LOCAL_VOLUME = 10

/**
 * The biggest contracts of the last `days`, largest first. Only contract
 * findings with a value: the briefing can hold other kinds, and a ranking
 * by value says nothing about an item without one.
 */
export function biggestOf(items, { days, count, now = Date.now() }) {
  const since = now - days * DAY_MS
  return (items || [])
    .filter((i) => (i.facets?.kind ?? 'contract') === 'contract')
    .filter((i) => Number.isFinite(Number(i.facets?.value_eur ?? i.rank_value)))
    .filter((i) => {
      const at = Date.parse(i.item_time)
      return Number.isFinite(at) && at >= since && at <= now + DAY_MS
    })
    .sort((a, b) => Number(b.facets?.value_eur ?? b.rank_value) - Number(a.facets?.value_eur ?? a.rank_value))
    .slice(0, count)
    .map((i) => ({ ...i, _link: briefingLink(i) }))
}

/** Theme chips: how many of the divisions Europe buys most in. */
export const THEME_COUNT = 8

/**
 * The CPV divisions these contracts buy in, most contracts first (ties by
 * code), as many as `count`: the front page's theme chips. A division is
 * the first two digits of a contract's CPV code; items without one (scanned
 * before the briefing emitted it) count for none.
 */
export function themesOf(items, count = THEME_COUNT) {
  const tally = new Map()
  for (const i of items || []) {
    const code = String(i.facets?.cpv ?? '').slice(0, 2)
    if (/^\d{2}$/.test(code)) tally.set(code, (tally.get(code) || 0) + 1)
  }
  return [...tally]
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .slice(0, count)
    .map(([code]) => code)
}

/** The stories list endpoint answers `{ reports }`; tests use a bare array. */
function storiesOf(data) {
  return data?.stories || data?.reports || (Array.isArray(data) ? data : [])
}

export function useFrontPage() {
  const stories = ref([])
  const biggest = ref([])
  const themes = ref([])
  const local = ref([])
  const region = ref(null)
  const loaded = ref(false)

  async function loadStories() {
    try {
      stories.value = storiesOf(await listReports({ scope: 'public', limit: STORY_COUNT }))
    } catch {
      stories.value = []
    }
  }

  async function loadBiggest() {
    try {
      const detail = await getBriefing(DEFAULT_BRIEFING_SLUG, { volume: EU_VOLUME })
      biggest.value = biggestOf(detail?.items, { days: BIGGEST_DAYS, count: BIGGEST_COUNT })
      themes.value = themesOf(detail?.items)
    } catch {
      biggest.value = []
      themes.value = []
    }
  }

  async function loadLocal() {
    let found = null
    try {
      found = await fetchClientRegion()
    } catch {
      // No country is a normal answer: a VPN, a datacentre, a country the
      // database does not cover. The section is simply not shown.
    }
    if (!found?.nuts0 || !found?.country_alpha3) {
      region.value = null
      local.value = []
      return
    }
    region.value = { nuts0: found.nuts0, alpha3: found.country_alpha3 }
    try {
      const detail = await getBriefing(DEFAULT_BRIEFING_SLUG, { nuts: [found.nuts0], volume: LOCAL_VOLUME })
      local.value = biggestOf(detail?.items, { days: LOCAL_DAYS, count: LOCAL_COUNT })
    } catch {
      local.value = []
    }
  }

  async function load() {
    await Promise.all([loadStories(), loadBiggest(), loadLocal()])
    loaded.value = true
  }

  return { stories, biggest, themes, local, region, loaded, load }
}
