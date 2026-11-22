import en from '../../src/locales/en.json'
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { mount, flushPromises } from '@vue/test-utils'
import AssistPanel from '../../src/components/AssistPanel.vue'
import { getAccessToken } from '../../src/api/session.js'

// The panel is mounted on every page except /login, and it was always sent
// without an Authorization header when there was no session — the server
// simply answered 401. Now the server answers, so these pin the client half
// of that: a signed-out visitor gets a working panel, and the panel does not
// invent a session to get it.
vi.mock('../../src/api/session.js', () => ({
  getAccessToken: vi.fn(() => null),
  // The real streamRequest (spread in below) consumes these too. No
  // session means: nothing to wait for, nothing to refresh.
  whenSessionReady: vi.fn(() => Promise.resolve()),
  refresh: vi.fn(async () => false),
}))
// Spread the real module first: the panel now streams through the
// session-aware streamRequest (real code, over the stubbed global
// fetch), so auth-header behaviour in these tests is the shipped
// behaviour rather than a re-implementation.
vi.mock('../../src/api/community.js', async (importOriginal) => ({
  ...(await importOriginal()),
  getAssistConversation: vi.fn().mockResolvedValue(null),
  getAssistUsage: vi.fn().mockRejectedValue(new Error('401')),
  listAssistantModels: vi.fn().mockRejectedValue(new Error('401')),
}))
vi.mock('../../src/composables/useEditProposals.js', () => ({
  validateProposal: vi.fn(() => ({ valid: false })),
  executeProposal: vi.fn(),
}))

function sseReply() {
  const enc = new TextEncoder().encode(
    'event: chunk\ndata: {"text": "Try the companies page."}\n\n'
    + 'event: done\ndata: {}\n\n')
  let sent = false
  return {
    ok: true,
    body: { getReader: () => ({ read: async () => (sent
      ? { done: true, value: undefined }
      : ((sent = true), { done: false, value: enc })) }) },
  }
}

describe('AssistPanel without a session', () => {
  let fetchMock
  beforeEach(() => {
    fetchMock = vi.fn(async () => sseReply())
    vi.stubGlobal('fetch', fetchMock)
  })

  async function send() {
    const wrapper = mount(AssistPanel, {
      global: { stubs: { Teleport: { template: '<div><slot /></div>' } } },
    })
    await flushPromises()
    await wrapper.find('[data-testid="assist-toggle"]').trigger('click')
    await flushPromises()
    await wrapper.find('[data-testid="assist-input"]').setValue('where are companies?')
    await wrapper.find('form.assist-input').trigger('submit')
    await flushPromises()
    await new Promise((r) => setTimeout(r, 30))
    await flushPromises()
    const call = fetchMock.mock.calls.find(
      (c) => String(c[0]).includes('/assist/chat/stream'))
    return { wrapper, call }
  }

  it('sends the turn even with no token', async () => {
    const { call } = await send()
    expect(call).toBeTruthy()
  })

  it('does not send an Authorization header it does not have', async () => {
    // The old code spread `...(token ? {Authorization} : {})`; a regression
    // to `Bearer null` would be accepted by nothing and is worth pinning.
    const { call } = await send()
    expect(call[1].headers.Authorization).toBeUndefined()
  })

  it('still sends the site map, which is the only tool it will get', async () => {
    const { call } = await send()
    const body = JSON.parse(call[1].body)
    expect(Array.isArray(body.nav?.routes)).toBe(true)
    expect(body.nav.routes.length).toBeGreaterThan(0)
  })

  it('renders the reply', async () => {
    const { wrapper } = await send()
    expect(wrapper.text()).toContain('Try the companies page.')
  })

  it('renders the reduced-tier notice when the server announces one', async () => {
    // The silent version of this state cost a morning: an expired session
    // was answered by the signed-out assistant (navigate only, no memory)
    // while the panel looked like the full one.
    fetchMock.mockImplementation(async () => {
      const enc = new TextEncoder().encode(
        'event: meta\ndata: {"anonymous": true, "detail": "Signed-out assistant: limited."}\n\n'
        + 'event: chunk\ndata: {"text": "hello"}\n\n'
        + 'event: done\ndata: {}\n\n')
      let sent = false
      return {
        ok: true,
        body: { getReader: () => ({ read: async () => (sent
          ? { done: true, value: undefined }
          : ((sent = true), { done: false, value: enc })) }) },
      }
    })
    const { wrapper } = await send()
    const notice = wrapper.find('[data-testid="assist-signedout"]')
    expect(notice.exists()).toBe(true)
    // Said in the reader's language, not in the server's English.
    expect(notice.text()).toContain("You're not signed in")
  })

  it("at the visitors' daily cap, says when it lifts and that signing in is the way on", async () => {
    // The cap shared by every signed-out visitor: the server answers 429
    // with a reason, not a string, so the panel has to put it in words.
    fetchMock.mockImplementation(async () => ({
      ok: false, status: 429,
      json: async () => ({ detail: {
        reason: 'visitor_cap', message: 'Visitor limit reached.', reset_at: 1893499200 } }),
    }))
    const { wrapper } = await send()
    const said = wrapper.find('[data-testid="assist-error"]').text()
    expect(said).toContain("today's limit for signed-out visitors")
    expect(said).toContain('Sign in')
    expect(said).toContain('January')
    expect(said).not.toContain('HTTP 429')
  })

  it('the per-address limit still says what the server said', async () => {
    fetchMock.mockImplementation(async () => ({
      ok: false, status: 429,
      json: async () => ({ detail: 'Too many requests from this address.' }),
    }))
    const { wrapper } = await send()
    expect(wrapper.find('[data-testid="assist-error"]').text())
      .toContain('Too many requests from this address.')
  })

  it('does not offer a model picker', async () => {
    // /assist/models is refused without an account; the picker must simply
    // not appear rather than render empty or error into the chat.
    const { wrapper } = await send()
    expect(wrapper.find('[data-testid="assist-model-select"]').exists()).toBe(false)
  })
})

// What the visitor is told, and what the input lets them type. Without the
// notice the panel looks identical signed in or out, so a reduced answer
// reads as the assistant being unwilling rather than unauthenticated.
describe('AssistPanel limits shown to a signed-out visitor', () => {
  const SERVER_LIMIT = 1000   // ANONYMOUS_MAX_PROMPT_CHARS, fontem-community-api

  beforeEach(() => {
    vi.stubGlobal('fetch', vi.fn(async () => sseReply()))
    getAccessToken.mockReturnValue(null)
  })

  async function open() {
    const wrapper = mount(AssistPanel, {
      global: { stubs: { Teleport: { template: '<div><slot /></div>' } } },
    })
    await flushPromises()
    await wrapper.find('[data-testid="assist-toggle"]').trigger('click')
    await flushPromises()
    return wrapper
  }

  it('shows the notice when signed out', async () => {
    const wrapper = await open()
    expect(wrapper.find('[data-testid="assist-signed-out-notice"]').exists()).toBe(true)
  })

  it('says what a visitor gets: the data, read-only, with no memory', () => {
    const { signed_out_notice: notice } = en.assist
    expect(notice).toContain("look up Dargle's public data")
    expect(notice).toContain("doesn't remember earlier messages")
    expect(notice).not.toContain('only answer questions about Dargle')
  })

  it('hides the notice once there is a session', async () => {
    getAccessToken.mockReturnValue('a-token')
    const wrapper = await open()
    expect(wrapper.find('[data-testid="assist-signed-out-notice"]').exists()).toBe(false)
  })

  it('caps the input at the server limit', async () => {
    const wrapper = await open()
    expect(wrapper.find('[data-testid="assist-input"]').attributes('maxlength'))
      .toBe(String(SERVER_LIMIT))
  })

  it('leaves a signed-in user uncapped', async () => {
    // The cap belongs to the anonymous turn. A signed-in user pasting an
    // article into the box must not be truncated by a stale attribute.
    getAccessToken.mockReturnValue('a-token')
    const wrapper = await open()
    expect(wrapper.find('[data-testid="assist-input"]').attributes('maxlength'))
      .toBeUndefined()
  })

  it('stays quiet until the message approaches the cap', async () => {
    const wrapper = await open()
    await wrapper.find('[data-testid="assist-input"]').setValue('short question')
    expect(wrapper.find('[data-testid="assist-charcount"]').exists()).toBe(false)
  })

  it('counts down once the message is close to the cap', async () => {
    const wrapper = await open()
    await wrapper.find('[data-testid="assist-input"]').setValue('x'.repeat(SERVER_LIMIT - 10))
    const counter = wrapper.find('[data-testid="assist-charcount"]')
    expect(counter.exists()).toBe(true)
    expect(counter.text()).toBe(`${SERVER_LIMIT - 10}/${SERVER_LIMIT}`)
  })

  it('never shows a counter to a signed-in user', async () => {
    getAccessToken.mockReturnValue('a-token')
    const wrapper = await open()
    await wrapper.find('[data-testid="assist-input"]').setValue('x'.repeat(SERVER_LIMIT * 2))
    expect(wrapper.find('[data-testid="assist-charcount"]').exists()).toBe(false)
  })

})
