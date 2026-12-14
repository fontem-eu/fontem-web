/**
 * The briefing items a given reader should see, signed in or not.
 *
 * One place, because there are now two callers with the same question
 * and only the source of the watches differs:
 *   - signed in  → the watches you actually configured
 *   - signed out → a public default, so the feed is not empty for
 *                  someone who has never subscribed to anything
 *
 * The signed-out default is two things. Every briefing the platform marks as
 * one everyone starts with (`default_volume`), EU-wide at that volume: the
 * European Parliament's debates. A new account is given the same one as a
 * watch (`origin: 'default'`), to change or remove. And, for a reader who has
 * chosen nothing yet, public investment, which is
 * deliberately small and local-first: ten a
 * week of public investment from the country we can see you connecting
 * from, and three a week from the EU as a whole. A local award and a
 * European one are different kinds of news, which is why they are two
 * watches at different volumes rather than one bigger number.
 *
 * Region detection is country-level (NUTS-0) and that is the floor, not
 * a shortcut: /api/geo/client-region resolves the country from the IP
 * against a local database and does not log or store it. Anything finer
 * would be a different privacy posture, not just a different query.
 * With no detectable country we fall back to the EU-wide watch alone
 * rather than guessing at a region.
 */
import { getBriefing, listBriefings, listMyWatches } from '../api/community.js'
import { fetchClientRegion } from '../api/geo.js'
import { spreadLate } from '../utils/feedOrder.js'

/** The briefing a signed-out reader is seeded with. */
export const DEFAULT_BRIEFING_SLUG = 'public-investment'
/** The European Parliament's debates. */
export const DEBATES_SLUG = 'eu-parliament'
/** Per week, from the reader's own country. */
export const DEFAULT_LOCAL_VOLUME = 10
/** Per week, from the EU as a whole. */
export const DEFAULT_EU_VOLUME = 3
/** Per week, EU-wide, in one CPV division: the feed's theme view. */
export const THEME_VOLUME = 20

/**
 * Merge item lists newest-first, one entry per (briefing, item).
 *
 * Watches overlap on purpose — Coimbra and Portugal both cover Coimbra —
 * so the same record arrives from several of them. Each watch answers
 * its own question, but a single stream must show a thing once. Keyed by
 * briefing AND item, so the same record surfacing in two DIFFERENT
 * briefings still reads as two findings, which it is.
 */
export function mergeBriefingItems(lists) {
  const seen = new Map()
  for (const item of lists.flat()) {
    const key = `${item._from}::${item.item_id}`
    if (!seen.has(key)) seen.set(key, item)
  }
  return [...seen.values()].sort(
    (a, b) => new Date(b.item_time) - new Date(a.item_time),
  )
}

/** The watches to read for a signed-out visitor, given a country code. */
export function anonymousWatches(nuts0) {
  const watches = []
  if (nuts0) {
    watches.push({ nuts: [nuts0], volume_per_week: DEFAULT_LOCAL_VOLUME })
  }
  watches.push({ nuts: [], volume_per_week: DEFAULT_EU_VOLUME })
  return watches
}

async function fetchFor(slug, name, watches) {
  const lists = await Promise.all(watches.map(async (w) => {
    const detail = await getBriefing(slug, {
      nuts: w.nuts, volume: w.volume_per_week,
    })
    // `_from` is what the card prints; `_group` is what it colours by.
    // A name can be translated, a slug cannot, and a colour keyed on
    // text would change with the UI language.
    return (detail.items || []).map((i) => ({ ...i, _from: name, _group: slug }))
  }))
  return lists
}

/**
 * @param {boolean} authed
 * @returns {Promise<object[]>} newest-first, each tagged with `_from`.
 *   Never throws: a feed that loses its briefings still has its articles,
 *   and an empty briefing stream is a worse outcome than a broken page
 *   only if it is silent — callers surface the error separately.
 */
export async function loadBriefingStream(authed) {
  const briefings = await listBriefings()
  if (!briefings.length) return []

  if (authed) {
    const watches = await listMyWatches()
    const watched = await watchedItems(briefings, watches)
    // Watches they asked for: those, and nothing else.
    if (watches.some((w) => w.origin !== 'default')) return inOrder([watched])
    // Only what sign-up gave them, so nothing chosen yet: that, and the
    // public seed a stranger gets.
    if (watches.length) return inOrder([watched, await publicInvestment(briefings)])
    // Signed in and watching nothing yet: fall through to the public
    // seed below. Reading it as "wants no briefings" gave a signed-in
    // reader a THINNER landing page than a stranger gets, which is
    // backwards — subscribing to nothing is the state everyone starts
    // in, not a preference. Without the default briefings, though: a new
    // account holds those as watches, so holding none is having removed them.
    return inOrder([await publicInvestment(briefings)])
  }

  return inOrder(await Promise.all([
    publicInvestment(briefings),
    ...briefings.filter((b) => b.default_volume).map(async (b) => (
      (await fetchFor(b.slug, b.name, [{ nuts: [], volume_per_week: b.default_volume }])).flat())),
  ]))
}

/** Items of the watches a reader holds, each tagged with its briefing. */
async function watchedItems(briefings, watches) {
  const lists = await Promise.all(watches.map(async (w) => {
    const b = briefings.find((x) => x.id === w.group_id)
    return b ? (await fetchFor(b.slug, b.name, [w])).flat() : []
  }))
  return lists.flat()
}

/** Merged newest first, with the debates spread through the rest. */
const inOrder = (lists) => spreadLate(mergeBriefingItems(lists), (i) => i._group === DEBATES_SLUG)

/** The public-investment seed: the reader's country, and the EU. */
async function publicInvestment(briefings) {
  const seed = briefings.find((b) => b.slug === DEFAULT_BRIEFING_SLUG)
  if (!seed) return []
  let nuts0 = null
  try {
    ({ nuts0 = null } = await fetchClientRegion() || {})
  } catch {
    // No region is a normal answer, not an error: a datacentre IP, a VPN,
    // or a country the database does not cover. The EU-wide watch below
    // still gives the reader something.
  }
  return (await fetchFor(seed.slug, seed.name, anonymousWatches(nuts0))).flat()
}

/**
 * One theme's contracts: the public-investment briefing's findings in one
 * CPV division (`division`, two digits), EU-wide, the biggest each week.
 * The theme chips open the feed on this.
 *
 * @param {string} division
 * @returns {Promise<object[]>} as the briefing answers them, each tagged
 *   with `_from` and `_group` like the stream's.
 */
export async function loadThemeStream(division) {
  const detail = await getBriefing(DEFAULT_BRIEFING_SLUG, { cpv: [division], volume: THEME_VOLUME })
  const name = detail?.name || DEFAULT_BRIEFING_SLUG
  return (detail?.items || []).map((i) => ({ ...i, _from: name, _group: DEFAULT_BRIEFING_SLUG }))
}
