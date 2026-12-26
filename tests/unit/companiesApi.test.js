/**
 * The company reads' client (src/api/companies.js): the Lobbying section asks
 * in the reader's language, and a failed read is an ApiError with its status.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest'

vi.mock('../../src/api/_retry.js', () => ({ fetchRetrying: vi.fn() }))
vi.mock('../../src/composables/useLang.js', () => ({ currentLang: () => 'fr' }))

import { fetchRetrying } from '../../src/api/_retry.js'
import { getCompanyLobbying } from '../../src/api/companies.js'

const answer = (status, body) => ({
  ok: status < 400, status, json: async () => body, text: async () => JSON.stringify(body),
})

beforeEach(() => vi.clearAllMocks())

describe('getCompanyLobbying', () => {
  it('asks for the company\'s entries in the reader\'s language', async () => {
    fetchRetrying.mockResolvedValue(answer(200, { registrations: [] }))
    expect(await getCompanyLobbying('a/b')).toEqual({ registrations: [] })
    expect(fetchRetrying).toHaveBeenCalledWith('/api/companies/a%2Fb/lobbying?lang=fr')
  })

  it('fails with the status of a failed read', async () => {
    fetchRetrying.mockResolvedValue(answer(404, { detail: 'no such company' }))
    await expect(getCompanyLobbying('x')).rejects.toMatchObject({ status: 404 })
  })
})
