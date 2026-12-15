/**
 * WID.world's wealth groups as a ladder into the top, for the Wealth tab.
 *
 * WID publishes groups that nest: the top 10% holds the top 1%, which holds
 * the top 0.1%, and so on. Listed side by side their shares add up past
 * 100%, which reads wrong. Here each top group is split into the part of it
 * that is not the next group up ("the next 9%") and that next group: every
 * level adds up to the group it zooms into, and the bands that do not
 * overlap add up to all adults and all wealth.
 *
 * A group is { group: 'p99p100', share, adults, average_eur, threshold_eur }.
 */

/** 'p99.9p100' → [99.9, 100]. */
export function bounds(group) {
  const [lo, hi] = group.slice(1).split('p').map(Number)
  return [lo, hi]
}

/** The key of the band between two percentiles: 'p90p99'. */
export const bandKey = (lo, hi) => `p${lo}p${hi}`

/** The band of `parent` that `child` (nested in it, at its top) leaves:
 *  its people, wealth share, average and the wealth it takes to enter. */
export function rest(parent, child) {
  const [lo] = bounds(parent.group)
  const [childLo] = bounds(child.group)
  const adults = parent.adults != null && child.adults != null ? parent.adults - child.adults : null
  const share = parent.share != null && child.share != null ? parent.share - child.share : null
  const held = (g) => (g.average_eur != null && g.adults != null ? g.average_eur * g.adults : null)
  const [whole, top] = [held(parent), held(child)]
  return {
    group: bandKey(lo, childLo), share, adults,
    average_eur: adults > 0 && whole != null && top != null ? (whole - top) / adults : null,
    threshold_eur: parent.threshold_eur ?? null,
    fraction: (childLo - lo) / 100,
  }
}

/**
 * { base, zooms, bands } from WID's groups.
 * - base: the bottom 50%, the middle 40% and the top 10% (those present).
 * - zooms: [{ parent, rest, child }], from the top 10% inwards, one per
 *   nested top group WID publishes (a missing one is skipped over).
 * - bands: the groups that do not overlap, bottom to top: they add up to
 *   all adults and all wealth.
 */
export function ladder(groups) {
  const byKey = Object.fromEntries((groups || []).map((g) => [g.group, g]))
  const base = ['p0p50', 'p50p90', 'p90p100'].map((k) => byKey[k]).filter(Boolean)
  const tops = (groups || [])
    .filter((g) => bounds(g.group)[1] === 100 && bounds(g.group)[0] >= 90)
    .sort((a, b) => bounds(a.group)[0] - bounds(b.group)[0])
  const zooms = []
  for (let i = 0; i + 1 < tops.length; i += 1) {
    zooms.push({ parent: tops[i], rest: rest(tops[i], tops[i + 1]), child: tops[i + 1] })
  }
  const bands = [
    ...base.filter((g) => g.group !== 'p90p100'),
    ...zooms.map((z) => z.rest),
    ...(tops.length ? [tops.at(-1)] : []),
  ]
  return { base, zooms, bands }
}

/** How many times the median the mean is: 2.6. Null without both. */
export function meanToMedian(mean, median) {
  return mean != null && median > 0 ? mean / median : null
}
