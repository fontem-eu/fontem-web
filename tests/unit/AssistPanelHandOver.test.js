/**
 * A turn that asks the user to decide hands over, and resumes once they have.
 *
 * The owner, 2026-11-20: "The stream of agent output should yield when a card
 * that requests user input is added. Right now the approve buttons/cards are
 * lost in the output stream of the agent." The server now ends the turn at the
 * first such card (fontem-community-api turn_steps, HAND_OVER). Here: the
 * cards waiting on the user are marked and the first is brought into view;
 * once every one of them is decided, what was decided goes back to the agent
 * as the next message, and it carries on.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { mount, flushPromises } from '@vue/test-utils'
import AssistPanel from '../../src/components/AssistPanel.vue'

vi.mock('../../src/api/community.js', async (importOriginal) => ({
  ...(await importOriginal()),
  getAssistConversation: vi.fn().mockResolvedValue(null),
  getAssistUsage: vi.fn().mockResolvedValue({ tokens_1h: 0, tokens_24h: 0, tokens_7d: 0 }),
}))
vi.mock('../../src/composables/useEditProposals.js', async (importOriginal) => ({
  ...(await importOriginal()),
  validateProposal: vi.fn(() => ({ valid: true })),
  executeProposal: vi.fn(async (_id, p) => ({ ok: true, action: p.action, category: 'content', params: p.params })),
}))
const push = vi.fn()
vi.mock('vue-router', () => ({ useRouter: () => ({ push }), useRoute: () => ({ path: '/' }) }))

const sse = (event, data) => `event: ${event}\ndata: ${JSON.stringify(data)}\n\n`

function streamOf(chunks) {
  const enc = new TextEncoder()
  let i = 0
  return {
    ok: true,
    body: { getReader: () => ({ read: async () => (i >= chunks.length
      ? { done: true, value: undefined }
      : { done: false, value: enc.encode(chunks[i++]) }) }) },
  }
}

function card(action, extra = {}) {
  return sse('status', { phase: 'tool_use', tool: `mcp__gmr__${action}`, detail: action,
    elapsed: 0.1, proposal: { action, ...extra } })
}
const handOverText = sse('chunk', { text: 'Over to you: review the cards.' })

let sent
const scrolled = vi.fn()

/** The panel, one turn played. Later turns (the resume) answer with `then`. */
async function play(first, { then = [sse('done', {})], acceptAll = false } = {}) {
  sent = []
  vi.stubGlobal('fetch', vi.fn(async (url, init) => {
    if (!String(url).includes('/assist/chat/stream')) return { ok: true, json: async () => ({}) }
    sent.push(JSON.parse(init.body).message)
    return streamOf(sent.length === 1 ? first : then)
  }))
  const w = mount(AssistPanel, {
    props: { reportContext: 'R', reportId: 'report-1', editorState: { doc: {} } },
    global: { stubs: { Teleport: { template: '<div><slot /></div>' } } },
  })
  await flushPromises()
  await w.find('[data-testid="assist-toggle"]').trigger('click')
  await flushPromises()
  if (acceptAll) {
    await w.find('[data-testid="assist-bypass-toggle"]').setValue(true)
    await flushPromises()
  }
  await w.find('[data-testid="assist-input"]').setValue('write it')
  await w.find('form.assist-input').trigger('submit')
  await settle()
  return w
}

async function settle() {
  await flushPromises()
  await new Promise((r) => setTimeout(r, 30))
  await flushPromises()
}

beforeEach(() => {
  localStorage.clear()
  scrolled.mockClear()
  Element.prototype.scrollIntoView = scrolled
})
afterEach(() => { vi.unstubAllGlobals() })

describe('a turn that asks the user to decide', () => {
  it('leaves its card waiting, and brings it into view', async () => {
    const w = await play([card('set_title', { title: 'Children first' }), handOverText, sse('done', {})])
    expect(w.findAll('[data-awaiting="true"]')).toHaveLength(1)
    expect(scrolled).toHaveBeenCalled()
    expect(sent).toHaveLength(1)
  })

  it('resumes with what was decided once the card is', async () => {
    const w = await play([card('set_title', { title: 'Children first' }), handOverText, sse('done', {})])
    await w.find('[data-testid="proposal-apply"]').trigger('click')
    await settle()
    expect(sent).toHaveLength(2)
    expect(sent[1]).toContain('set title "Children first"')
    expect(sent[1]).toContain('applied')
    expect(w.find('[data-testid="assist-decisions"]').exists()).toBe(true)
    expect(w.findAll('[data-awaiting="true"]')).toHaveLength(0)
  })

  it('waits for every card of the turn, then sends all the decisions at once', async () => {
    const w = await play([card('replace_body', { content: '<p>x</p>' }),
      card('insert_studio_plot', { project_id: 'p', plot_id: 'a' }), handOverText, sse('done', {})])
    await w.findAll('[data-testid="proposal-apply"]')[0].trigger('click')
    await settle()
    expect(sent).toHaveLength(1)
    await w.find('[data-testid="proposal-dismiss"]').trigger('click')
    await settle()
    expect(sent).toHaveLength(2)
    expect(sent[1]).toMatch(/applied replace body.*rejected insert studio plot/)
  })

  it('does not resume for cards accept-all already applied', async () => {
    await play([card('set_title', { title: 'T' }), sse('done', {})], { acceptAll: true })
    expect(sent).toHaveLength(1)
  })

  it('counts a page to open as a decision too', async () => {
    const w = await play([sse('navigate', { path: '/map' }), handOverText, sse('done', {})])
    await w.find('[data-testid="assist-nav-stay"]').trigger('click')
    await settle()
    expect(sent).toHaveLength(2)
    expect(sent[1]).toContain('stayed instead of opening')
  })

  it('gives up the resume when the user types something else first', async () => {
    const w = await play([card('set_title', { title: 'T' }), handOverText, sse('done', {})])
    await w.find('[data-testid="assist-input"]').setValue('actually, do something else')
    await w.find('form.assist-input').trigger('submit')
    await settle()
    await w.find('[data-testid="proposal-apply"]').trigger('click')
    await settle()
    expect(sent).toEqual(['write it', 'actually, do something else'])
  })
})
