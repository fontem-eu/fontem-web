/**
 * What the spending page shows, for the country the reader is in (from
 * their IP, /api/geo/client-region, not stored) or picks.
 *
 *   overview   the last twelve months (/api/spending/overview): Europe's
 *              totals, countries, sectors and regions, and the chosen
 *              country's own;
 *   near       the chosen country's biggest contracts of the last four
 *              weeks, in the reader's NUTS-2 region when it has enough of
 *              them, else the whole country (the Public investment
 *              briefing, as the front page reads it);
 *   europe     Europe's biggest of the same four weeks;
 *   people     each country's population, for spending per person
 *              (/api/countries/indicators);
 *   winners    the country's top companies and buyers by value, all years
 *              (/api/euro-tracker/recommendations).
 *
 * Each part fails on its own: a page without the briefing still has the
 * figures, and one without the figures still lists the contracts.
 */
import { ref } from 'vue'
import { getSpendingOverview } from '../api/spending.js'
import { getBriefing } from '../api/community.js'
import { fetchClientRegion } from '../api/geo.js'
import { fetchNutsRegions } from '../api/nuts.js'
import { listCountryIndicators } from '../api/countries.js'
import { fetchRecommendations } from '../api/euroTracker.js'
import { DEFAULT_BRIEFING_SLUG } from './useBriefingStream.js'
import { biggestOf } from '../components/front/useFrontPage.js'
import { alpha2Of } from '../utils/countryCodes.js'

/** The briefing's window: four calendar weeks, so "the last four weeks". */
export const BIGGEST_DAYS = 28
export const NEAR_COUNT = 5
export const EUROPE_COUNT = 6
/** A region needs this many contracts to stand for "near you"; else the country. */
export const REGION_MIN = 3
const NEAR_VOLUME = 10
const EUROPE_VOLUME = 20
export const WINNERS_COUNT = 5

/** NUTS writes Greece EL and the United Kingdom UK; ISO does not. */
const ISO_TO_NUTS = { GR: 'EL', GB: 'UK' }

/** A country's NUTS-0 code from its alpha-3: PRT → PT, GRC → EL. */
export function nutsOf(alpha3) {
  const iso = alpha2Of(alpha3)
  return iso ? (ISO_TO_NUTS[iso] || iso) : null
}

/** A NUTS region's name in the reader's language; null when unknown. */
async function regionName(code) {
  try {
    const { regions } = await fetchNutsRegions({ codes: [code] })
    return regions?.find((r) => r.code === code)?.name || null
  } catch {
    return null
  }
}

export function useSpending() {
  const overview = ref(null)
  const state = ref('loading')
  const country = ref(null)
  const detected = ref(null)
  const near = ref([])
  const nearPlace = ref(null)
  const europe = ref([])
  const people = ref({})
  const winners = ref({ companies: [], authorities: [] })
  let lang = null

  async function loadOverview() {
    try {
      overview.value = await getSpendingOverview({ country: country.value, lang })
      state.value = 'ready'
    } catch {
      overview.value = null
      state.value = 'error'
    }
  }

  async function loadNear() {
    near.value = []
    nearPlace.value = null
    const nuts0 = country.value ? nutsOf(country.value) : null
    if (!nuts0) return
    const region = detected.value?.alpha3 === country.value ? detected.value.nuts2 : null
    try {
      if (region) {
        const detail = await getBriefing(DEFAULT_BRIEFING_SLUG, { nuts: [region], volume: NEAR_VOLUME })
        const found = biggestOf(detail?.items, { days: BIGGEST_DAYS, count: NEAR_COUNT })
        if (found.length >= REGION_MIN) {
          near.value = found
          nearPlace.value = { kind: 'region', code: region, name: await regionName(region) }
          return
        }
      }
      const detail = await getBriefing(DEFAULT_BRIEFING_SLUG, { nuts: [nuts0], volume: NEAR_VOLUME })
      near.value = biggestOf(detail?.items, { days: BIGGEST_DAYS, count: NEAR_COUNT })
      nearPlace.value = { kind: 'country', code: country.value }
    } catch {
      near.value = []
    }
  }

  async function loadEurope() {
    try {
      const detail = await getBriefing(DEFAULT_BRIEFING_SLUG, { volume: EUROPE_VOLUME })
      europe.value = biggestOf(detail?.items, { days: BIGGEST_DAYS, count: EUROPE_COUNT })
    } catch {
      europe.value = []
    }
  }

  async function loadPeople() {
    try {
      const data = await listCountryIndicators()
      people.value = Object.fromEntries((data?.countries || [])
        .filter((c) => c.population?.value)
        .map((c) => [c.code, c.population.value]))
    } catch {
      people.value = {}
    }
  }

  async function loadWinners() {
    winners.value = { companies: [], authorities: [] }
    if (!country.value) return
    try {
      const data = await fetchRecommendations(country.value, { limit: WINNERS_COUNT })
      winners.value = { companies: data?.companies || [], authorities: data?.authorities || [] }
    } catch {
      winners.value = { companies: [], authorities: [] }
    }
  }

  /** The country's parts again, for another country. */
  async function choose(code) {
    country.value = code || null
    await Promise.all([loadOverview(), loadNear(), loadWinners()])
  }

  async function load(language) {
    lang = language || null
    let found = null
    try {
      found = await fetchClientRegion()
    } catch {
      // No country is a normal answer: a VPN, a datacentre, a country the
      // database does not cover. Europe's parts are shown alone.
    }
    if (found?.country_alpha3) {
      detected.value = {
        alpha3: found.country_alpha3,
        nuts2: typeof found.nuts3 === 'string' && found.nuts3.length >= 4 ? found.nuts3.slice(0, 4) : null,
      }
      country.value = found.country_alpha3
    }
    await Promise.all([loadOverview(), loadNear(), loadEurope(), loadPeople(), loadWinners()])
  }

  /** The reader's language changed: names come back in it. */
  async function relabel(language) {
    lang = language || null
    await Promise.all([loadOverview(), loadNear(), loadEurope(), loadWinners()])
  }

  return { overview, state, country, detected, near, nearPlace, europe, people, winners, load, choose, relabel }
}
