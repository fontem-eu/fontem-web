import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { mount, flushPromises } from '@vue/test-utils'
import AssistPanel from '../../src/components/AssistPanel.vue'

/**
 * A turn that outlives its connection (community-api src/assistant/turns.py).
 *
 * On a phone, switching to another app dropped the connection and the turn
 * died with it (2026-11-20). The server now runs a signed-in turn on its own
 * and numbers its events; the panel reads on from the last number it saw.
 * These pin that: a dropped connection continues the same answer, nothing is
 * shown twice, a turn found running when the panel opens is followed to its
 * end, Stop stops it, and a visitor's turn (which has no id) is left alone.
 */
const page = vi.fn()
const stop = vi.fn()
vi.mock('../../src/api/community.js', async (importOriginal) => ({
  ...(await importOriginal()),
  getAssistConversation: vi.fn().mockResolvedValue(null),
  getAssistConversationPage: (...a) => page(...a),
  stopAssistTurn: (...a) => stop(...a),
  getAssistUsage: vi.fn().mockResolvedValue({ tokens_1h: 0, tokens_24h: 0, tokens_7d: 0 }),
  listAssistantModels: vi.fn().mockResolvedValue({ models: [], selected: '', active: true }),
  listAssistConversations: vi.fn().mockResolvedValue({ conversations: [] }),
}))
const token = { value: 'a-token' }
vi.mock('../../src/api/session.js', async (importOriginal) => ({
  ...(await importOriginal()),
  getAccessToken: () => token.value,
  whenSessionReady: async () => {},
  refresh: async () => false,
}))
vi.mock('../../src/composables/useEditProposals.js', async (importOriginal) => ({
  ...(await importOriginal()),
  validateProposal: vi.fn(() => ({ valid: true })),
  executeProposal: vi.fn().mockResolvedValue({ ok: true }),
}))

const sse = (event, data, id) =>
  `event: ${event}\ndata: ${JSON.stringify(data)}\n${id ? `id: ${id}\n` : ''}\n`

/** A streaming Response: `chunks`, then the end, a network error, or nothing
 *  until the request is aborted. */
function streamOf(chunks, { then = 'end', signal } = {}) {
  const enc = new TextEncoder()
  let i = 0
  return {
    ok: true,
    status: 200,
    body: {
      getReader: () => ({
        read: () => {
          if (i < chunks.length) return Promise.resolve({ done: false, value: enc.encode(chunks[i++]) })
          if (then === 'fail') return Promise.reject(new TypeError('network connection was lost'))
          if (then === 'hang') {
            return new Promise((_, reject) => signal?.addEventListener('abort',
              () => reject(new DOMException('aborted', 'AbortError'))))
          }
          return Promise.resolve({ done: true, value: undefined })
        },
      }),
    },
  }
}

/** fetch, answering the chat stream and the turn-events stream from a plan. */
function plan({ post, follow = [] }) {
  const followed = []
  vi.stubGlobal('fetch', vi.fn(async (url, opts = {}) => {
    const u = String(url)
    if (u.includes('/assist/chat/stream')) return post(opts)
    if (u.includes('/assist/turns/')) {
      followed.push(u)
      const next = follow.shift()
      return next ? next(opts) : { ok: false, status: 503 }
    }
    return { ok: true, status: 200, json: async () => ({}) }
  }))
  return followed
}

let wrapper

async function open() {
  wrapper = mount(AssistPanel, {
    props: { reportContext: 'R', reportId: 'report-1', editorState: { doc: {} } },
    global: { stubs: { Teleport: { template: '<div><slot /></div>' } } },
  })
  await flushPromises()
  await wrapper.find('[data-testid="assist-toggle"]').trigger('click')
  await flushPromises()
}

async function ask(text = 'how many contracts?') {
  await wrapper.find('[data-testid="assist-input"]').setValue(text)
  await wrapper.find('form.assist-input').trigger('submit')
  await flushPromises()
}

async function until(check, ms = 3000) {
  const end = Date.now() + ms
  while (!check()) {
    if (Date.now() > end) throw new Error('timed out waiting')
    await new Promise((r) => setTimeout(r, 10))
    await flushPromises()
  }
}

const shown = () => wrapper.text()

describe('AssistPanel: a turn outlives its connection', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    localStorage.clear()
    token.value = 'a-token'
    page.mockResolvedValue({ messages: [], has_more: false, active_turn: null })
    stop.mockResolvedValue({ status: 'stopping' })
  })
  afterEach(() => {
    wrapper?.unmount()
    vi.unstubAllGlobals()
  })

  it('reads on from the last event after the connection drops', async () => {
    const followed = plan({
      post: () => streamOf([
        sse('turn', { turn_id: 'T1' }),
        sse('chunk', { text: 'Siemens has ' }, 1),
      ], { then: 'fail' }),
      follow: [() => streamOf([
        sse('chunk', { text: '42 contracts.' }, 2),
        sse('done', {}, 3),
      ])],
    })
    await open()
    await ask()
    await until(() => shown().includes('42 contracts.'))
    expect(followed).toHaveLength(1)
    expect(followed[0]).toContain('/assist/turns/T1/events?after=1')
    // The same answer, continued: not a second bubble.
    expect(shown()).toContain('Siemens has 42 contracts.')
    expect(shown()).not.toContain('No response')
  })

  it('never shows an event twice', async () => {
    plan({
      post: () => streamOf([
        sse('turn', { turn_id: 'T1' }),
        sse('chunk', { text: 'one ' }, 1),
      ], { then: 'fail' }),
      // A server answering from too far back: event 1 again.
      follow: [() => streamOf([
        sse('chunk', { text: 'one ' }, 1),
        sse('chunk', { text: 'two' }, 2),
        sse('done', {}, 3),
      ])],
    })
    await open()
    await ask()
    await until(() => shown().includes('two'))
    expect(shown()).toContain('one two')
    expect(shown()).not.toContain('one one')
  })

  it('reconnects at once when the page comes back on screen', async () => {
    const followed = plan({
      post: ({ signal }) => streamOf([
        sse('turn', { turn_id: 'T1' }),
        sse('chunk', { text: 'Working' }, 1),
      ], { then: 'hang', signal }),
      follow: [() => streamOf([sse('chunk', { text: ' done.' }, 2), sse('done', {}, 3)])],
    })
    await open()
    await ask()
    await until(() => shown().includes('Working'))
    // A phone gives the connection back dead and says nothing; the panel
    // does not wait to find out.
    document.dispatchEvent(new Event('visibilitychange'))
    await until(() => shown().includes('Working done.'))
    expect(followed[0]).toContain('after=1')
  })

  it('a visitor\'s turn has no id and is not reconnected', async () => {
    token.value = null
    const followed = plan({
      post: () => streamOf([sse('chunk', { text: 'Partial' })], { then: 'fail' }),
    })
    await open()
    await ask('hi')
    await until(() => !wrapper.find('[data-testid="assist-status"]').exists())
    await new Promise((r) => setTimeout(r, 400))
    expect(followed).toHaveLength(0)
    expect(page).not.toHaveBeenCalledWith(expect.anything(), { limit: 1 })
  })

  it('Stop asks the server to stop the turn, and says it stopped', async () => {
    let release
    plan({
      post: ({ signal }) => {
        const s = streamOf([
          sse('turn', { turn_id: 'T1' }),
          sse('chunk', { text: 'Half an answer' }, 1),
        ], { then: 'hang', signal })
        release = s
        return s
      },
      follow: [() => streamOf([sse('stopped', { reason: 'asked' }, 2), sse('done', {}, 3)])],
    })
    await open()
    await ask()
    await until(() => wrapper.find('[data-testid="assist-stop"]').exists())
    await wrapper.find('[data-testid="assist-stop"]').trigger('click')
    await flushPromises()
    expect(stop).toHaveBeenCalledWith('T1')
    expect(release).toBeTruthy()
    // The server ends the turn; this panel hears it on its next read.
    document.dispatchEvent(new Event('visibilitychange'))
    await until(() => shown().includes('Stopped.'))
    expect(wrapper.find('[data-testid="assist-stop"]').exists()).toBe(false)
  })

  it('a turn found running when the panel opens is followed to its end', async () => {
    page
      .mockResolvedValueOnce({
        messages: [{ id: 'm1', role: 'user', content: 'how many contracts?', created_at: '2026-11-20T10:00:00Z', extras: {} }],
        has_more: false,
        active_turn: { turn_id: 'T9', last_seq: 4 },
      })
      .mockResolvedValue({
        messages: [
          { id: 'm1', role: 'user', content: 'how many contracts?', created_at: '2026-11-20T10:00:00Z', extras: {} },
          { id: 'm2', role: 'assistant', content: 'Siemens has 42 contracts.', created_at: '2026-11-20T10:00:09Z', extras: {} },
        ],
        has_more: false,
        active_turn: null,
      })
    const followed = plan({
      post: () => { throw new Error('nothing is sent') },
      follow: [() => streamOf([
        sse('status', { phase: 'tool_use', tool: 'mcp__gmr__search_entities', detail: 'Searching' }, 5),
        sse('chunk', { text: 'Siemens has 42' }, 6),
        sse('done', {}, 7),
      ])],
    })
    await open()
    await until(() => followed.length === 1)
    expect(followed[0]).toContain('/assist/turns/T9/events?after=4')
    await until(() => shown().includes('Siemens has 42 contracts.'))
    // Followed only to learn when it ends: its steps come from the history.
    expect(wrapper.findAll('[data-testid^="tool-call-"]')).toHaveLength(0)
    expect(wrapper.find('[data-testid="assist-status"]').exists()).toBe(false)
  })

  it('a second message while one is answered elsewhere is explained', async () => {
    plan({ post: () => ({ ok: false, status: 409, json: async () => ({ detail: { reason: 'turn_running' } }) }) })
    await open()
    await ask()
    await until(() => !wrapper.find('[data-testid="assist-status"]').exists())
    expect(shown()).toContain('The assistant is still answering an earlier message')
  })
})
