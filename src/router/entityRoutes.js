/**
 * The tabbed entity shell gave every tab a URL of its own
 * (/company/<id>/ownership, /authority/<id>/contracts). An entity has one
 * page now (EntityProfileView), so each of those URLs redirects to the
 * section of the page that took the tab's place. Links others made, and
 * the ones search engines know, keep working.
 */
export const SECTION_OF_VIEW = {
  profile: 'overview',
  ownership: 'ownership',
  graph: 'connections',
  discussions: 'discussions',
  summary: 'financials',
  fundamentals: 'financials',
  income: 'financials',
  cashflow: 'financials',
  balance: 'financials',
  valuation: 'financials',
  contracts: 'contracts',
  'entity-nuts-map': 'map',
}

/** The page an old tab URL now means: `{ path, hash, query }`. */
export function sectionOf(base, id, view, query = {}) {
  const section = SECTION_OF_VIEW[view]
  return {
    path: `${base}/${encodeURIComponent(id)}`,
    hash: section && section !== 'overview' ? `#${section}` : '',
    query,
  }
}

/** A route's redirect from `<base>/:id/:view` to the section. */
export function sectionRedirect(base, param) {
  return (to) => sectionOf(base, to.params[param], to.params.view, to.query)
}
