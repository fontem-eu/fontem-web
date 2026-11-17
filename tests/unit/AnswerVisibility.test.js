/**
 * AnswerVisibility — who can see an answer, and the one place to change it.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { mount, flushPromises } from '@vue/test-utils'
import { makeTestI18n } from './helpers/i18n.js'

const { api, mine } = vi.hoisted(() => ({
  api: { publishAnswer: vi.fn(), unpublishAnswer: vi.fn() },
  mine: { upsert: vi.fn() },
}))
vi.mock('../../src/api/answers.js', () => ({
  publishAnswer: (...a) => api.publishAnswer(...a),
  unpublishAnswer: (...a) => api.unpublishAnswer(...a),
}))
vi.mock('../../src/composables/useMyAnswers.js', () => ({ useMyAnswers: () => mine }))

import AnswerVisibility from '../../src/components/AnswerVisibility.vue'

const render = (props = {}) => mount(AnswerVisibility, {
  props: { answerId: 'a1', visibility: 'private', ...props },
  global: { plugins: [makeTestI18n()] },
})
const id = (name) => `[data-testid="${name}"]`

describe('AnswerVisibility', () => {
  beforeEach(() => {
    api.publishAnswer.mockReset()
    api.unpublishAnswer.mockReset()
    mine.upsert.mockReset()
  })

  it('private: says who can see it and offers to make it public', () => {
    const w = render()
    expect(w.find(id('answer-visibility')).text()).toBe('Private')
    expect(w.find(id('answer-note')).text()).toBe("Only you and Dargle's administrators can see this answer.")
    expect(w.find(id('answer-publish')).text()).toBe('Make public')
    expect(w.find(id('answer-unpublish')).exists()).toBe(false)
  })

  it("is honest with a visitor that administrators can read it, and why to sign in", () => {
    const note = render({ anonymous: true }).find(id('answer-note')).text()
    expect(note).toContain("Dargle's administrators")
    expect(note).toContain('Sign in')
  })

  it('asks once, saying what going public means, and nothing happens until confirmed', async () => {
    const w = render()
    expect(w.find(id('answer-publish-dialog')).exists()).toBe(false)
    await w.find(id('answer-publish')).trigger('click')
    const dialog = w.find(id('answer-publish-dialog')).text()
    expect(dialog).toContain('search engines')
    expect(dialog).toContain('make it private again')
    expect(api.publishAnswer).not.toHaveBeenCalled()
    await w.find(id('answer-publish-cancel')).trigger('click')
    expect(w.find(id('answer-publish-dialog')).exists()).toBe(false)
    expect(api.publishAnswer).not.toHaveBeenCalled()
  })

  it('confirmed, it publishes, joins the list, and tells the page', async () => {
    const view = { id: 'a1', visibility: 'public' }
    api.publishAnswer.mockResolvedValue(view)
    const w = render()
    await w.find(id('answer-publish')).trigger('click')
    await w.find(id('answer-publish-confirm')).trigger('click')
    await flushPromises()
    expect(api.publishAnswer).toHaveBeenCalledWith('a1')
    expect(mine.upsert).toHaveBeenCalledWith(view)
    expect(w.emitted('changed')[0]).toEqual([view])
    expect(w.find(id('answer-publish-dialog')).exists()).toBe(false)
  })

  it('a refusal says why, and leaves the question open', async () => {
    api.publishAnswer.mockRejectedValue(Object.assign(new Error('422'), {
      status: 422, body: { detail: { reason: 'check', message: 'It names a private person.' } } }))
    const w = render()
    await w.find(id('answer-publish')).trigger('click')
    await w.find(id('answer-publish-confirm')).trigger('click')
    await flushPromises()
    expect(w.find(id('answer-visibility-error')).text()).toContain('It names a private person.')
    expect(w.find(id('answer-publish-dialog')).exists()).toBe(true)
    expect(w.emitted('changed')).toBeUndefined()
  })

  it('public: says so, offers the link, and can be taken back without asking', async () => {
    const view = { id: 'a1', visibility: 'private' }
    api.unpublishAnswer.mockResolvedValue(view)
    const w = render({ visibility: 'public' })
    expect(w.find(id('answer-visibility')).text()).toBe('Public')
    expect(w.find(id('answer-note')).text()).toContain('Public answers')
    expect(w.find(id('answer-publish')).exists()).toBe(false)
    expect(w.find(id('answer-copy-link')).exists()).toBe(true)
    await w.find(id('answer-unpublish')).trigger('click')
    await flushPromises()
    expect(api.unpublishAnswer).toHaveBeenCalledWith('a1')
    expect(w.emitted('changed')[0]).toEqual([view])
  })

  it('held for review: says a person is checking it, and it can be withdrawn', () => {
    const w = render({ visibility: 'pending' })
    expect(w.find(id('answer-visibility')).text()).toBe('Held for review')
    expect(w.find(id('answer-note')).text()).toContain('A person is checking')
    expect(w.find(id('answer-unpublish')).exists()).toBe(true)
    expect(w.find(id('answer-copy-link')).exists()).toBe(false)
  })

  it('removed: nothing to do but read why', () => {
    const w = render({ visibility: 'removed' })
    expect(w.find(id('answer-note')).text()).toContain('removed')
    expect(w.find(id('answer-publish')).exists()).toBe(false)
    expect(w.find(id('answer-unpublish')).exists()).toBe(false)
  })
})
