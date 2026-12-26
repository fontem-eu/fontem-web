import { fetchRetrying } from './_retry.js'
import { apiError } from './apiError.js'

const BASE = '/api/companies'

/**
 * A company's ownership, control and group (fontem-api
 * GET /companies/:id/ownership, docs/ownership-model.md there): its owners
 * and holdings (companies, funds and people), the people and companies on
 * its board and the boards it sits on, GLEIF's group, and the threshold
 * notices declared about it — in one vocabulary whatever the source.
 *
 * @param {string} gmrId
 * @returns {Promise<object>}
 */
export async function getCompanyOwnership(gmrId) {
  const res = await fetchRetrying(`${BASE}/${encodeURIComponent(gmrId)}/ownership`)
  if (!res.ok) {
    throw await apiError(res)
  }
  return res.json()
}

/**
 * A listed company's capital from its regulated filings (fontem-api
 * GET /companies/:id/capital): shares and voting rights by date, the owners'
 * tables of its annual reports, its buybacks. Each row links to its PDF page.
 */
export async function getCompanyCapital(gmrId) {
  const res = await fetchRetrying(`${BASE}/${encodeURIComponent(gmrId)}/capital`)
  if (!res.ok) {
    throw await apiError(res)
  }
  return res.json()
}
