/**
 * Where each seat of a hemicycle goes: rows of seats on concentric half
 * circles, the inner rows shorter, as in the Parliament's chamber. Seats are
 * numbered by their angle, left to right, so that giving the first n seats to
 * one group, the next to another, draws each group as a wedge.
 *
 * Coordinates are in a box 2 wide and 1 high: x from -1 to 1, y from 0 (the
 * floor) to 1 (the back row's top), for an SVG drawn with y going down.
 */

/** The number of rows for n seats: enough that the dots stay round. */
export function rowsFor(n) {
  return Math.max(3, Math.round(Math.sqrt(n / 4.5)))
}

/** Seats per row, proportional to each row's length, summing to n. */
function seatsPerRow(n, radii) {
  const total = radii.reduce((sum, r) => sum + r, 0)
  const counts = radii.map((r) => Math.floor((n * r) / total))
  // The seats rounding left over go to the outer rows, which have room: one
  // each from the back row inwards, as many as are left.
  const left = n - counts.reduce((sum, c) => sum + c, 0)
  for (let k = 0; k < left; k += 1) counts[radii.length - 1 - (k % radii.length)] += 1
  return counts
}

/** @returns {{x: number, y: number, r: number}[]} n seats, left to right; r is the dot's radius */
export function seatPositions(n) {
  if (!n || n < 1) return []
  const rows = rowsFor(n)
  const inner = 0.38
  const radii = Array.from({ length: rows }, (_, i) => inner + ((1 - inner) * i) / Math.max(1, rows - 1))
  const counts = seatsPerRow(n, radii)
  const dot = Math.min(0.45 * ((1 - inner) / Math.max(1, rows - 1)), 0.05)
  const seats = []
  radii.forEach((radius, row) => {
    const k = counts[row]
    for (let j = 0; j < k; j += 1) {
      const angle = k === 1 ? Math.PI / 2 : Math.PI * (1 - j / (k - 1))
      seats.push({ angle, row, x: radius * Math.cos(angle), y: 1 - radius * Math.sin(angle) })
    }
  })
  // Left to right; at one angle, the front row first.
  seats.sort((a, b) => b.angle - a.angle || a.row - b.row)
  return seats.map(({ x, y }) => ({ x, y, r: dot }))
}

/**
 * The seats given to groups in turn: [{x, y, r, group}], the groups in the
 * order given, each taking as many seats as it holds.
 */
export function seatsOf(groups) {
  const total = groups.reduce((sum, g) => sum + (g.seats || 0), 0)
  const positions = seatPositions(total)
  const owners = groups.flatMap((g) => Array.from({ length: g.seats || 0 }, () => g.code))
  return positions.map((seat, i) => ({ ...seat, group: owners[i] }))
}
