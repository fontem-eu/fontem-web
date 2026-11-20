/**
 * Edits the server saves to a story itself, rather than proposing as cards.
 *
 * Since 2026-11-20 the assistant can write any story its user can open, and
 * with accept-all on, the one open in the editor too. The panel's part: tell
 * the server whether accept-all is on, save the author's typing before such a
 * turn, have the editor reload what the assistant saved, and say where an
 * edit to another story went.
 *
 * And for the cards that remain: accept-all applies them one after another,
 * waiting for each one's save. Five chart cards whose saves started together
 * all named the same revision, and four were refused (2026-11-19).
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { mount, flushPromises } from '@vue/test-utils'
import AssistPanel from '../../src/components/AssistPanel.vue'
import { registerEditorContext } from '../../src/composables/useAssistantContext.js'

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

const OPEN = 'story-open'

function sse(event, data) {
  return `event: ${event}\ndata: ${JSON.stringify(data)}\n\n`
}

function streamOf(chunks) {
  const enc = new TextEncoder()
  let i = 0
  return {
    ok: true,
    body: {
      getReader: () => ({
        read: async () => (i >= chunks.length
          ? { done: true, value: undefined }
          : { done: false, value: enc.encode(chunks[i++]) }),
      }),
    },
  }
}

/** A tool call, then the server's receipt for it. */
function savedCall(storyId, extra = {}) {
  return [
    sse('status', { phase: 'tool_use', tool: 'mcp__gmr__replace_body', detail: 'Writing the story', elapsed: 0.1 }),
    sse('tool_result', {
      tool: 'mcp__gmr__replace_body',
      args: { story_id: storyId, content: '<p>x</p>' },
      result: JSON.stringify({ saved: true, story_id: storyId, revision: 'rev-2', ...extra }),
      elapsed: 0.1, bytes: 0,
    }),
  ]
}

function card(action) {
  return sse('status', {
    phase: 'tool_use', tool: 'mcp__gmr__insert_studio_plot', detail: 'Adding a chart',
    elapsed: 0.1, proposal: { action, project_id: 'p', plot_id: action },
  })
}

let sent
let dispose
async function turn(chunks, handlers = {}) {
  sent = []
  vi.stubGlobal('fetch', vi.fn(async (url, init) => {
    if (!String(url).includes('/assist/chat/stream')) return { ok: true, json: async () => ({}) }
    sent.push({ at: Date.now(), body: JSON.parse(init.body) })
    handlers.onSend?.()
    return streamOf(chunks)
  }))
  dispose = registerEditorContext({ id: OPEN, context: 'Draft', state: { editor: {} }, ...handlers })
  const w = mount(AssistPanel, {
    global: { stubs: { Teleport: { template: '<div><slot /></div>' }, RouterLink: { props: ['to'], template: '<a :href="to"><slot /></a>' } } },
  })
  await flushPromises()
  await w.find('[data-testid="assist-toggle"]').trigger('click')
  await flushPromises()
  await w.find('[data-testid="assist-input"]').setValue('write it')
  await w.find('form.assist-input').trigger('submit')
  await flushPromises()
  await new Promise((r) => setTimeout(r, 30))
  await flushPromises()
  return w
}

beforeEach(() => { localStorage.clear() })
afterEach(() => { dispose?.(); vi.unstubAllGlobals() })

describe('accept-all and the server', () => {
  it('tells the server whether accept-all is on', async () => {
    await turn([sse('done', {})])
    expect(sent[0].body.auto_apply).toBe(false)
    localStorage.setItem('fontem-assist-bypass-permissions', '1')
    dispose()
    await turn([sse('done', {})])
    expect(sent[0].body.auto_apply).toBe(true)
  })

  it('saves the author’s typing before an accept-all turn is sent', async () => {
    localStorage.setItem('fontem-assist-bypass-permissions', '1')
    const order = []
    await turn([sse('done', {})], {
      onBeforeTurn: async () => { await new Promise((r) => setTimeout(r, 5)); order.push('saved') },
      onSend: () => order.push('sent'),
    })
    expect(order).toEqual(['saved', 'sent'])
  })

  it('does not save on the author’s behalf when accept-all is off', async () => {
    const onBeforeTurn = vi.fn()
    await turn([sse('done', {})], { onBeforeTurn })
    expect(onBeforeTurn).not.toHaveBeenCalled()
  })
})

describe('an edit the server saved', () => {
  it('has the editor reload when it was the open story', async () => {
    const onStoryWritten = vi.fn()
    const w = await turn([...savedCall(OPEN), sse('done', {})], { onStoryWritten })
    expect(onStoryWritten).toHaveBeenCalledWith({ storyId: OPEN, revision: 'rev-2' })
    expect(w.find('[data-testid="tool-saved"]').exists()).toBe(true)
    // Already on screen: nowhere to send the user.
    expect(w.find('[data-testid="tool-saved-open"]').exists()).toBe(false)
  })

  it('leaves the open story alone and links to the one it went to', async () => {
    const onStoryWritten = vi.fn()
    const w = await turn([...savedCall('story-other'), sse('done', {})], { onStoryWritten })
    expect(onStoryWritten).not.toHaveBeenCalled()
    expect(w.find('[data-testid="tool-saved-open"]').attributes('href'))
      .toBe('/stories/story-other/edit')
    // No card: there is nothing to apply.
    expect(w.find('[data-testid="proposal-apply"]').exists()).toBe(false)
  })
})

describe('accept-all with cards', () => {
  it('applies the next card only once the last one is saved', async () => {
    localStorage.setItem('fontem-assist-bypass-permissions', '1')
    const events = []
    await turn([card('one'), card('two'), card('three'), sse('done', {})], {
      onApplied: async ({ params }) => {
        events.push(`start ${params.plot_id}`)
        await new Promise((r) => setTimeout(r, 5))
        events.push(`saved ${params.plot_id}`)
      },
    })
    await new Promise((r) => setTimeout(r, 50))
    await flushPromises()
    expect(events).toEqual([
      'start one', 'saved one', 'start two', 'saved two', 'start three', 'saved three',
    ])
  })
})
