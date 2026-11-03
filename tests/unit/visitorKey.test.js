/**
 * The visitor's key: made once, kept by this browser, sent only where it is read.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { ensureVisitorKey, forgetVisitorKey, hasVisitorKey, visitorKey } from '../../src/utils/visitorKey.js'

describe('visitorKey', () => {
  beforeEach(() => { localStorage.clear(); forgetVisitorKey() })
  afterEach(() => { vi.restoreAllMocks(); forgetVisitorKey() })

  it('does not exist until it is needed', () => {
    expect(visitorKey()).toBeNull()
    expect(hasVisitorKey()).toBe(false)
  })

  it('is made once, long enough and of the characters the server takes', () => {
    const key = ensureVisitorKey()
    expect(key).toMatch(/^[A-Za-z0-9_-]{32,128}$/)
    expect(ensureVisitorKey()).toBe(key)
    expect(visitorKey()).toBe(key)
  })

  it('two browsers get different keys', () => {
    const first = ensureVisitorKey()
    forgetVisitorKey()
    expect(ensureVisitorKey()).not.toBe(first)
  })

  it('without storage it lasts as long as the page', () => {
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new Error('private mode') })
    const key = ensureVisitorKey()
    expect(visitorKey()).toBe(key)
    forgetVisitorKey()
    expect(hasVisitorKey()).toBe(false)
  })

  it('reading storage that throws is no key', () => {
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => { throw new Error('blocked') })
    expect(visitorKey()).toBeNull()
  })
})

describe('the key on the wire', () => {
  beforeEach(() => { localStorage.clear(); forgetVisitorKey() })
  afterEach(() => { vi.unstubAllGlobals(); forgetVisitorKey() })

  async function headersFor(path) {
    const fetchMock = vi.fn().mockResolvedValue(new Response('{}', { status: 200, headers: { 'content-type': 'application/json' } }))
    vi.stubGlobal('fetch', fetchMock)
    const { request } = await import('../../src/api/community.js')
    await request('GET', path)
    return fetchMock.mock.calls[0][1].headers
  }

  it.each(['/answers/mine', '/answers/a1?revision=2', '/ask/allowance'])('goes to %s', async (path) => {
    const key = ensureVisitorKey()
    expect((await headersFor(path))['X-Visitor-Key']).toBe(key)
  })

  it.each(['/reports', '/assist/models', '/answersheet', '/users/me'])('never to %s', async (path) => {
    ensureVisitorKey()
    expect((await headersFor(path))['X-Visitor-Key']).toBeUndefined()
  })

  it('with no key, no header', async () => {
    expect((await headersFor('/answers/mine'))['X-Visitor-Key']).toBeUndefined()
  })
})
