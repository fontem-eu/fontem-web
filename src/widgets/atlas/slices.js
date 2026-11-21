/**
 * Atlas slices — which slice of a dataset the map shows, one dimension
 * at a time.
 *
 * A Eurostat dataset is a cube: at-risk-of-poverty is age × sex × unit ×
 * poverty threshold, a few hundred combinations ("slices"). The map draws
 * one. Until November 2026 the picker was a single list of every
 * combination, richest first, and the map opened on the richest: for
 * children's poverty that was everyone over 16 in thousands, not children
 * in %. Here each dimension is its own choice, and the default is the
 * slice a reader means:
 *
 *   1. the dataset's `headline` from the catalog, where it names one
 *      (e.g. {age: 'Y_LT18', unit: 'PC'}), dimension by dimension;
 *   2. otherwise totals (TOTAL, T) over a breakdown;
 *   3. in the unit, a share, rate or per-head figure over a count, so the
 *      map compares places rather than their sizes;
 *   4. otherwise the richest slice (the sidecar's order).
 *
 * A slice is `{ key, dims, count }`: `key` is the JSON the series API and
 * the URL carry (always one of the sidecar's own keys, never rebuilt, so
 * its key order is the server's), `dims` the parsed object.
 */

const TOTAL_CODES = new Set(['TOTAL', 'T', 'TOT', 'ALL'])
// Shares, rates, per-inhabitant figures and indices compare places; counts
// and money totals mostly compare their size.
const RELATIVE_UNIT = /^(PC|RT|P_|PER_|PPS_HAB|EUR_HAB|NAC_HAB|I\d\d|PCH|PTIR)/

// Readable names for common dimensions, until the catalog carries
// Eurostat's own (dim_labels._dims, filled at each dataset's next sync).
const DIMENSION_NAMES = {
  age: 'Age class',
  sex: 'Sex',
  unit: 'Unit of measure',
  citizen: 'Country of citizenship',
  c_birth: 'Country of birth',
  isced11: 'Education level',
  nace_r2: 'Economic activity',
  indic_de: 'Demographic indicator',
  indic_em: 'Employment indicator',
  rskpovth: 'Poverty threshold',
  statinfo: 'Statistical information',
  hhcomp: 'Household type',
  iccs: 'Offence (ICCS)',
}

/** Is this code a total rather than one part of a breakdown? */
export function isTotal(code) {
  return TOTAL_CODES.has(code) || String(code).startsWith('TOTAL')
}

function _codeScore(dim, code, headline) {
  if (headline && headline[dim] != null) return headline[dim] === code ? 100 : 0
  let score = 0
  if (isTotal(code)) score += 4
  if (dim === 'unit' && RELATIVE_UNIT.test(code)) score += 2
  return score
}

function _score(slice, headline) {
  let score = 0
  for (const [dim, code] of Object.entries(slice.dims)) {
    score += _codeScore(dim, code, headline)
  }
  return score
}

/** Slices from the slice-stats sidecar rows (richest first, as served). */
export function slicesFrom(sliceStats) {
  return (sliceStats || []).map((st) => {
    const dims = st.dimensions || {}
    return { key: JSON.stringify(dims), dims, count: st.observation_count || 0 }
  })
}

/** The slice the map opens on: see the module comment for the order. */
export function defaultSlice(slices, headline = null) {
  let best = null
  let bestScore = -1
  for (const s of slices) {               // richest first: ties keep the earlier
    const score = _score(s, headline)
    if (score > bestScore) { best = s; bestScore = score }
  }
  return best ? best.key : ''
}

/**
 * The slice closest to `wanted` ({dim: code}): the most dimensions in
 * common, then the better default, then the richer. With `fixed`, only
 * slices whose `fixed` dimension equals `wanted[fixed]` qualify — the one
 * the reader just changed must stick.
 */
export function closestSlice(slices, wanted, { fixed = null, headline = null } = {}) {
  let best = null
  let bestRank = null
  for (const s of slices) {
    if (fixed && s.dims[fixed] !== wanted[fixed]) continue
    let same = 0
    for (const [dim, code] of Object.entries(wanted || {})) {
      if (s.dims[dim] === code) same += 1
    }
    const rank = [same, _score(s, headline)]
    if (!bestRank || rank[0] > bestRank[0] || (rank[0] === bestRank[0] && rank[1] > bestRank[1])) {
      best = s
      bestRank = rank
    }
  }
  return best ? best.key : ''
}

/** A dimension's readable name. */
export function dimensionName(dim, dimLabels) {
  return dimLabels?._dims?.[dim] || DIMENSION_NAMES[dim] || dim
}

/**
 * The dimensions as controls: `varying` (more than one code among the
 * slices: a select each, totals first, then by label) and `fixed` (one
 * code: shown as text, so the reader still sees what the map holds).
 */
export function dimensionControls(slices, dimLabels = {}) {
  const codes = new Map()                 // dim → Set(code), in first-seen order
  for (const s of slices) {
    for (const [dim, code] of Object.entries(s.dims)) {
      if (!codes.has(dim)) codes.set(dim, new Set())
      codes.get(dim).add(code)
    }
  }
  const label = (dim, code) => dimLabels?.[dim]?.[code] || code
  const varying = []
  const fixed = []
  for (const [dim, set] of codes) {
    const options = [...set]
      .map((code) => ({ code, label: label(dim, code) }))
      .sort((a, b) => (Number(isTotal(b.code)) - Number(isTotal(a.code)))
        || a.label.localeCompare(b.label, undefined, { numeric: true }))
    const control = { id: dim, name: dimensionName(dim, dimLabels), options }
    if (options.length > 1) varying.push(control)
    else fixed.push({ ...control, value: options[0].label })
  }
  return { varying, fixed }
}
