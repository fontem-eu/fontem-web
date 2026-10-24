/**
 * Data stories, live: the reader re-reads a story changed elsewhere in
 * place and says so; the editor tells its author when a newer version was
 * published, and asks before a co-author's new title would be overwritten.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import { createRouter, createMemoryHistory } from 'vue-router'
import { makeTestI18n } from './helpers/i18n.js'
import { _internal } from '../../src/api/session.js'
import * as communityApi from '../../src/api/community.js'
import { _deliverForTests } from '../../src/composables/useLive.js'
import ReportView from '../../src/views/ReportView.vue'
import ReportEditorView from '../../src/views/ReportEditorView.vue'

vi.mock('../../src/api/nuts.js', () => ({ fetchNutsRegions: async () => ({ regions: [] }) }))

const story = (title) => ({
  id: 'r1', title, abstract: 'An abstract', language: 'en', visibility: 'private',
  content_doc: { version: 2, tiptap: { type: 'doc', content: [] } },
  head_revision: 'rev-1', created_by: 'author-1', sections: [],
})
const changed = (o) => ({ topic_type: 'story', topic_id: 'r1', entity_type: 'story', entity_id: 'r1',
  action: 'updated', actor_kind: 'user', actor_id: 'co-author', client_id: null, ...o })

async function mountAt(component, path) {
  const router = createRouter({ history: createMemoryHistory(), routes: [
    { path: '/stories/:id', component: ReportView },
    { path: '/stories/:id/edit', component: ReportEditorView },
    { path: '/:p(.*)', component: { template: '<div/>' } },
  ] })
  await router.push(path); await router.isReady()
  const w = mount(component, {
    global: {
      plugins: [router, makeTestI18n()],
      stubs: { ChapterRail: true, FlowerButton: true, EntitySidePanel: true, AuthorCard: true,
        WidgetRenderer: true, DiscussionsPanel: true, TranslationBar: true },
    },
  })
  await flushPromises()
  return w
}

describe('a story, live', () => {
  beforeEach(() => {
    _internal.setAccessToken('test-token')
    _internal.setUserForTests({ id: 'author-1', name: 'Author' })
    vi.spyOn(communityApi, 'getUserProfile').mockResolvedValue(null)
    vi.spyOn(communityApi, 'request').mockResolvedValue(null)
  })
  afterEach(() => { vi.restoreAllMocks(); _internal.clearForTests(); localStorage.clear() })

  it('the reader takes a new title in place and says it changed', async () => {
    const get = vi.spyOn(communityApi, 'getReport').mockResolvedValue(story('First title'))
    const w = await mountAt(ReportView, '/stories/r1')
    expect(w.find('[data-testid="story-title"]').text()).toBe('First title')
    get.mockResolvedValue(story('A better title'))
    _deliverForTests(changed({ part: 'meta' }))
    await flushPromises()
    expect(w.find('[data-testid="story-title"]').text()).toBe('A better title')
    expect(w.find('[data-testid="story-live-note"]').text()).toMatch(/just now/i)
  })

  it('the reader ignores other stories, and says so when this one is deleted', async () => {
    const get = vi.spyOn(communityApi, 'getReport').mockResolvedValue(story('Mine'))
    const w = await mountAt(ReportView, '/stories/r1')
    get.mockClear()
    _deliverForTests(changed({ topic_id: 'r2', entity_id: 'r2', part: 'meta' }))
    await flushPromises()
    expect(get).not.toHaveBeenCalled()
    _deliverForTests(changed({ action: 'deleted' }))
    await flushPromises()
    expect(w.find('[data-testid="story-live-note"]').text()).toMatch(/deleted/i)
  })

  async function mountEditor() {
    const get = vi.spyOn(communityApi, 'getReport').mockResolvedValue(story('Test Report'))
    vi.spyOn(communityApi, 'listAllTags').mockResolvedValue({ tags: [] })
    const w = await mountAt(ReportEditorView, '/stories/r1/edit')
    return { w, get }
  }

  it('the editor asks before a co-author’s new title is overwritten, and can take it', async () => {
    const { w, get } = await mountEditor()
    get.mockResolvedValue(story('Their title'))
    _deliverForTests(changed({ part: 'meta' }))
    await flushPromises()
    const bar = w.find('[data-testid="editor-live-change"]')
    expect(bar.exists()).toBe(true)
    expect(bar.text()).toMatch(/title or summary/i)
    await w.find('[data-testid="editor-live-change-primary"]').trigger('click')
    expect(w.find('[data-testid="story-title-input"]').element.value).toBe('Their title')
    expect(w.find('[data-testid="editor-live-change"]').exists()).toBe(false)
  })

  it('a re-save with the same title is not news to the editor', async () => {
    const { w } = await mountEditor()
    _deliverForTests(changed({ part: 'meta' }))
    await flushPromises()
    expect(w.find('[data-testid="editor-live-change"]').exists()).toBe(false)
  })

  it('a publish elsewhere is only news: the draft is untouched, the bar can be dismissed', async () => {
    const { w } = await mountEditor()
    _deliverForTests(changed({ part: 'content' }))
    await flushPromises()
    const bar = w.find('[data-testid="editor-live-change"]')
    expect(bar.text()).toMatch(/newer version/i)
    expect(w.find('[data-testid="editor-live-change-primary"]').exists()).toBe(false)
    await w.find('[data-testid="editor-live-change-secondary"]').trigger('click')
    expect(w.find('[data-testid="editor-live-change"]').exists()).toBe(false)
  })
})
