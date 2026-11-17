/**
 * AnswerView — one structured answer at /answers/<id>.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { mount, flushPromises } from '@vue/test-utils'
import { createRouter, createMemoryHistory } from 'vue-router'
import { makeTestI18n } from './helpers/i18n.js'
import { _internal as session } from '../../src/api/session.js'

const { api, mine } = vi.hoisted(() => ({
  api: {
    getAnswer: vi.fn(),
    publishAnswer: vi.fn(),
    unpublishAnswer: vi.fn(),
    removeAnswer: vi.fn(),
    restoreAnswer: vi.fn(),
    deleteAnswer: vi.fn(),
    streamRevision: vi.fn(),
  },
  mine: { upsert: vi.fn(), forget: vi.fn() },
}))
vi.mock('../../src/api/answers.js', () => Object.fromEntries(
  Object.keys(api).map((k) => [k, (...a) => api[k](...a)])))
vi.mock('../../src/composables/useMyAnswers.js', () => ({ useMyAnswers: () => mine }))
vi.mock('../../src/widgets/PipelineEmbed.vue', () => ({
  default: { name: 'PipelineEmbed', props: ['config'], template: '<div data-testid="pipeline" />' },
}))

import AnswerView from '../../src/views/AnswerView.vue'

const CHART = { id: 'chart-1', name: 'By year', spec: { sources: [], chart: 'bar_h', x: 'y', y: 'v' } }
const NONE = { revise: false, publish: false, unpublish: false, remove: false, restore: false, delete: false }

function view(over = {}) {
  return {
    id: 'a1', path: '/answers/a1', question: 'How many contracts?', quote: '', source_url: '',
    route: 'research', visibility: 'private', status: 'ready', revision: 2, shown_revision: 2,
    anonymous: false, mine: true, listed: false, summary: 'There were 1,235.',
    current: { n: 2, body_md: 'There were **1,235**.\n\n[[chart: By year]]\n', charts: [CHART],
      verdicts: [], gaps: [], grounding: { checked: 1, traced: 1, untraced: [] },
      instruction: 'Recount.', created_at: '2026-11-01T10:00:00Z' },
    revisions: [
      { n: 1, instruction: '', requested_as: 'asker', created_at: '2026-11-01T09:00:00Z' },
      { n: 2, instruction: 'Recount.', requested_as: 'owner', created_at: '2026-11-01T10:00:00Z' },
    ],
    can: { ...NONE, revise: true, publish: true, delete: true },
    ...over,
  }
}

async function mountAt(path) {
  const router = createRouter({ history: createMemoryHistory(), routes: [
    { path: '/answers', component: { template: '<div/>' } },
    { path: '/answers/:id', component: AnswerView },
  ] })
  router.push(path)
  await router.isReady()
  const w = mount({ template: '<router-view />' }, { global: { plugins: [router, makeTestI18n()] } })
  await flushPromises()
  return { w, router }
}

describe('AnswerView', () => {
  beforeEach(() => {
    for (const fn of Object.values(api)) fn.mockReset()
    mine.upsert.mockReset()
    mine.forget.mockReset()
  })

  it('shows the question, the current version with its chart, and how to cite it', async () => {
    api.getAnswer.mockResolvedValue(view())
    const { w } = await mountAt('/answers/a1')
    expect(api.getAnswer).toHaveBeenCalledWith('a1', null)
    expect(w.find('[data-testid="answer-question"]').text()).toBe('How many contracts?')
    expect(w.find('[data-testid="answer-visibility"]').text()).toContain('Private')
    expect(w.find('[data-testid="ask-body"]').html()).toContain('<strong>1,235</strong>')
    expect(w.find('[data-testid="ask-chart"]').exists()).toBe(true)
    expect(w.find('[data-testid="answer-permalink"]').text()).toMatch(/\/answers\/a1\?revision=2$/)
    expect(w.find('[data-testid="answer-history"]').text()).toContain('Recount.')
    expect(w.find('[data-testid="answer-old"]').exists()).toBe(false)
  })

  it('reads an earlier version at its number, and says so', async () => {
    api.getAnswer.mockResolvedValue(view({ shown_revision: 1,
      current: { n: 1, body_md: 'There were 1,234.', charts: [], verdicts: [], gaps: [], grounding: {} } }))
    const { w } = await mountAt('/answers/a1?revision=1')
    expect(api.getAnswer).toHaveBeenCalledWith('a1', 1)
    expect(w.find('[data-testid="answer-old"]').exists()).toBe(true)
    expect(w.find('[data-testid="answer-permalink"]').text()).toMatch(/\?revision=1$/)
  })

  it("someone else's public answer offers nothing to change", async () => {
    api.getAnswer.mockResolvedValue(view({ visibility: 'public', anonymous: true, mine: false, can: NONE }))
    const { w } = await mountAt('/answers/a1')
    expect(w.find('[data-testid="answer-visibility"]').text()).toBe('Public')
    expect(w.find('[data-testid="answer-visibility-card"]').exists()).toBe(false)
    expect(w.find('[data-testid="answer-revise-panel"]').exists()).toBe(false)
    expect(w.find('[data-testid="answer-publish"]').exists()).toBe(false)
    expect(w.find('[data-testid="answer-delete"]').exists()).toBe(false)
  })

  it("an administrator is told a visitor's private answer was asked without an account", async () => {
    api.getAnswer.mockResolvedValue(view({ anonymous: true, mine: false,
      can: { ...NONE, revise: true, delete: true } }))
    const { w } = await mountAt('/answers/a1')
    expect(w.find('[data-testid="answer-note"]').text()).toBe('Asked without an account.')
    expect(w.find('[data-testid="answer-publish"]').exists()).toBe(false)
    expect(w.find('[data-testid="answer-remove"]').exists()).toBe(false)
    expect(w.find('[data-testid="answer-delete"]').exists()).toBe(true)
  })

  it('an answer you may not see is not found', async () => {
    api.getAnswer.mockRejectedValue(Object.assign(new Error('nope'), { status: 404 }))
    const { w } = await mountAt('/answers/a1')
    expect(w.find('[data-testid="answer-not-found"]').exists()).toBe(true)
  })

  it('signed out, not found says how to see it if it is yours', async () => {
    session.clearForTests()
    api.getAnswer.mockRejectedValue(Object.assign(new Error('nope'), { status: 404 }))
    const { w } = await mountAt('/answers/a1')
    expect(w.find('[data-testid="answer-sign-in"]').exists()).toBe(true)
  })

  it('signed in, not found is just not found', async () => {
    session.setAccessToken('access.jwt')
    try {
      api.getAnswer.mockRejectedValue(Object.assign(new Error('nope'), { status: 404 }))
      const { w } = await mountAt('/answers/a1')
      expect(w.find('[data-testid="answer-sign-in"]').exists()).toBe(false)
    } finally {
      session.clearForTests()
    }
  })

  it('a new version refused because the session ended says so', async () => {
    // What happened to the owner on 2026-11-08: signed out in the background,
    // the request went out signed out, and their private answer was "not found".
    session.clearForTests()
    api.getAnswer.mockResolvedValue(view())
    api.streamRevision.mockRejectedValue(Object.assign(new Error('gone'), {
      status: 404, detail: 'This answer does not exist.' }))
    const { w } = await mountAt('/answers/a1')
    await w.find('[data-testid="answer-feedback"]').setValue('Shorter, please.')
    await w.find('[data-testid="answer-revise"]').trigger('click')
    await flushPromises()
    expect(w.find('[data-testid="answer-error"]').text()).toContain("You've been signed out")
  })

  it('the owner sees who can read it right under the question, and can change it', async () => {
    api.getAnswer.mockResolvedValue(view())
    api.publishAnswer.mockResolvedValueOnce(view({ visibility: 'public', listed: true,
      can: { ...NONE, revise: true, unpublish: true, delete: true } }))
    const { w } = await mountAt('/answers/a1')
    const header = w.find('.ap-head')
    expect(header.find('[data-testid="answer-visibility-card"]').exists()).toBe(true)
    expect(header.find('[data-testid="answer-note"]').text()).toBe("Only you and Dargle's administrators can see this answer.")
    await w.find('[data-testid="answer-publish"]').trigger('click')
    await w.find('[data-testid="answer-publish-confirm"]').trigger('click')
    await flushPromises()
    expect(w.find('[data-testid="answer-visibility"]').text()).toContain('Public')
    expect(w.find('article').attributes('data-visibility')).toBe('public')
    expect(w.find('[data-testid="answer-unpublish"]').exists()).toBe(true)
  })

  it('asks for a new version and shows it as it is written', async () => {
    api.getAnswer.mockResolvedValue(view())
    let release
    api.streamRevision.mockImplementation(async (id, feedback, onEvent) => {
      onEvent('chunk', { text: 'Now 1,240.' })
      await new Promise((r) => { release = r })
      onEvent('ask_done', { answered: true, revision: 3 })
    })
    const { w } = await mountAt('/answers/a1')
    await w.find('[data-testid="answer-feedback"]').setValue('Add 2023.')
    await w.find('[data-testid="answer-revise"]').trigger('click')
    await flushPromises()
    expect(api.streamRevision.mock.calls[0].slice(0, 2)).toEqual(['a1', 'Add 2023.'])
    expect(w.find('[data-testid="answer-live"]').text()).toContain('Now 1,240.')
    // A chart appears only once the new text places it: none placed yet.
    expect(w.find('[data-testid="answer-live"] [data-testid="ask-chart"]').exists()).toBe(false)
    api.getAnswer.mockResolvedValue(view({ revision: 3, shown_revision: 3 }))
    release()
    await flushPromises()
    expect(w.find('[data-testid="answer-live"]').exists()).toBe(false)
    expect(api.getAnswer).toHaveBeenCalledTimes(2)
    expect(w.find('[data-testid="answer-feedback"]').element.value).toBe('')
  })

  it('an administrator removes, restores, and deletes after confirming', async () => {
    const adminCan = { ...NONE, revise: true, remove: true, delete: true }
    api.getAnswer.mockResolvedValue(view({ visibility: 'public', anonymous: true, mine: false, can: adminCan }))
    api.removeAnswer.mockResolvedValue(view({ visibility: 'removed', anonymous: true, mine: false,
      can: { ...NONE, revise: true, restore: true, delete: true } }))
    api.deleteAnswer.mockResolvedValue(null)
    const { w, router } = await mountAt('/answers/a1')
    await w.find('[data-testid="answer-remove-reason"]').setValue('Spam.')
    await w.find('[data-testid="answer-remove"]').trigger('click')
    await flushPromises()
    expect(api.removeAnswer).toHaveBeenCalledWith('a1', 'Spam.')
    expect(w.find('[data-testid="answer-restore"]').exists()).toBe(true)

    await w.find('[data-testid="answer-delete"]').trigger('click')
    expect(api.deleteAnswer).not.toHaveBeenCalled()
    await w.find('[data-testid="answer-delete-confirm"]').trigger('click')
    await flushPromises()
    expect(api.deleteAnswer).toHaveBeenCalledWith('a1')
    expect(mine.forget).toHaveBeenCalledWith('a1')
    expect(router.currentRoute.value.fullPath).toBe('/answers?deleted=1')
  })
})
