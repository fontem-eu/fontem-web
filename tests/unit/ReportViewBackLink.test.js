/**
 * Where "back" goes from a story.
 *
 * An author reading a story they had been editing was sent to the public
 * list, which is not where they came from. And the link called itself
 * "Stories" while pointing at `/`, which stopped being true when `/`
 * became the mixed landing feed and Stories moved to /stories-feed.
 * Stories is a filter of the feed now (2026-09-23), so the link is `/`
 * again — this time correctly labelled as the feed.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import { makeTestI18n } from './helpers/i18n.js'

const REPORT = {
  id: 'r1', title: 'A story', abstract: 'x', language: 'en',
  content_doc: { version: 2, tiptap: { type: 'doc', content: [] } },
  created_by: 'author-1',
}

const getReport = vi.fn()
vi.mock('../../src/api/community.js', () => ({
  getReport: (...a) => getReport(...a),
  getTranslation: vi.fn(),
  getUserProfile: vi.fn().mockResolvedValue(null),
  // The live stream and unseen marks (api/live.js) go through request().
  request: vi.fn().mockResolvedValue(null),
}))
vi.mock('../../src/api/nuts.js', () => ({ fetchNutsRegions: vi.fn().mockResolvedValue([]) }))
vi.mock('vue-router', () => ({ useRoute: () => ({ params: { id: 'r1' } }) }))
vi.mock('../../src/composables/useLang.js', () => ({
  useLang: () => ({ lang: { value: 'en' } }),
}))

const { _internal } = await import('../../src/api/session.js')
const ReportView = (await import('../../src/views/ReportView.vue')).default

const stubs = {
  RouterLink: { props: ['to'], template: '<a :href="to"><slot /></a>' },
  EditorContent: { props: ['editor'], template: '<div />' },
  ChapterRail: true, FlowerButton: true, EntitySidePanel: true, AuthorCard: true,
  WidgetRenderer: true,
}

async function mountAs(user) {
  _internal.clearForTests()
  if (user) _internal.setUserForTests(user)
  const wrapper = mount(ReportView, { global: { plugins: [makeTestI18n()], stubs } })
  await flushPromises()
  return wrapper
}

beforeEach(() => {
  vi.clearAllMocks()
  getReport.mockResolvedValue(REPORT)
})

describe('ReportView — the back link', () => {
  it('sends the author back to their own stories', async () => {
    const w = await mountAs({ id: 'author-1' })
    const back = w.find('[data-testid="back-to-feed"]')
    expect(back.attributes('href')).toBe('/my-stories')
    expect(back.text()).toMatch(/My Stories/i)
  })

  it('sends anyone else to the feed', async () => {
    const w = await mountAs({ id: 'someone-else' })
    const back = w.find('[data-testid="back-to-feed"]')
    expect(back.attributes('href')).toBe('/')
    expect(back.text()).toMatch(/Feed/)
  })

  it('sends a signed-out reader to the feed', async () => {
    const w = await mountAs(null)
    expect(w.find('[data-testid="back-to-feed"]').attributes('href')).toBe('/')
  })

  it('carries no view in the link, leaving the feed to restore the one the reader left', async () => {
    // Stories-only used to be its own page at /stories-feed. It is a
    // filter of the feed now, and the feed remembers which filter the
    // reader was on — a view baked into this link would override that.
    for (const user of [{ id: 'other' }, null]) {
      const w = await mountAs(user)
      expect(w.find('[data-testid="back-to-feed"]').attributes('href')).not.toContain('?')
    }
  })
})
