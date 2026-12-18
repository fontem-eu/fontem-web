/** The client of the graph API's parliament endpoints. */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import {
  getDebate, getDebateSpeeches, getParliament, getPolitician, getPoliticianVotes, listDebates,
  listFinalVotes, listMembers,
} from '../../src/api/parliament.js'

const originalFetch = globalThis.fetch
beforeEach(() => { globalThis.fetch = vi.fn().mockResolvedValue({ ok: true, json: async () => ({ ok: 1 }) }) })
afterEach(() => { globalThis.fetch = originalFetch })
const asked = () => new URL(globalThis.fetch.mock.calls[0][0], 'http://x')

describe('parliament API', () => {
  it('asks for a page of debates, newest first by default', async () => {
    await expect(listDebates({ offset: 40 })).resolves.toEqual({ ok: 1 })
    expect(asked().pathname).toBe('/api/debates')
    expect(asked().searchParams.get('limit')).toBe('20')
    expect(asked().searchParams.get('offset')).toBe('40')
  })

  it('asks only for votes on whole texts unless told otherwise', async () => {
    await getPoliticianVotes('197490')
    expect(asked().pathname).toBe('/api/politicians/197490/votes')
    expect(asked().searchParams.get('final')).toBe('true')
    globalThis.fetch.mockClear()
    await getPoliticianVotes('197490', { final: false })
    expect(asked().searchParams.get('final')).toBe('false')
  })

  it('escapes the id it is given', async () => {
    await getDebate('a/b')
    expect(globalThis.fetch.mock.calls[0][0]).toContain('/api/debates/a%2Fb')
    globalThis.fetch.mockClear()
    await getDebateSpeeches('MTG-PL-1')
    expect(asked().pathname).toBe('/api/debates/MTG-PL-1/speeches')
  })

  it('asks for the Parliament today, its members by the filters set, and its votes', async () => {
    await getParliament()
    expect(asked().pathname).toBe('/api/parliament/overview')
    globalThis.fetch.mockClear()
    await listMembers({ group: 'S&D', country: '', q: undefined, offset: 48 })
    expect(asked().pathname).toBe('/api/parliament/members')
    expect(Object.fromEntries(asked().searchParams)).toEqual({ status: 'current', group: 'S&D', limit: '48', offset: '48' })
    globalThis.fetch.mockClear()
    await listFinalVotes()
    expect(asked().pathname).toBe('/api/parliament/votes')
    expect(asked().searchParams.get('limit')).toBe('20')
  })

  it('throws the status, so a page can tell "no such" from "broken"', async () => {
    globalThis.fetch.mockResolvedValue({ ok: false, status: 404, json: async () => ({ detail: 'no such politician' }) })
    await expect(getPolitician('1')).rejects.toMatchObject({ status: 404 })
  })
})
