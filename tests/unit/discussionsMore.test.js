/**
 * Discussions, second round: links in posts, photos, following, the home
 * strip and the index page.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { mount, flushPromises } from '@vue/test-utils'
import { createRouter, createMemoryHistory } from 'vue-router'
import { _internal } from '../../src/api/session.js'

vi.mock('../../src/api/discussions.js', async (importOriginal) => {
  const real = await importOriginal()
  return {
    ...real,
    getDiscussion: vi.fn(),
    getPost: vi.fn(),
    postingStatus: vi.fn(),
    addPost: vi.fn(),
    uploadPhoto: vi.fn(),
    removePhoto: vi.fn(),
    decidePhoto: vi.fn(),
    toggleFollow: vi.fn(),
    followingDiscussions: vi.fn(),
    recentDiscussions: vi.fn(),
    moderationQueue: vi.fn(),
    waitForCheck: vi.fn(),
  }
})

import * as api from '../../src/api/discussions.js'
import { postSegments } from '../../src/utils/postLinks.js'
import PostBody from '../../src/components/discussions/PostBody.vue'
import PostPhotos from '../../src/components/discussions/PostPhotos.vue'
import PostComposer from '../../src/components/discussions/PostComposer.vue'
import ActiveDiscussions from '../../src/components/discussions/ActiveDiscussions.vue'
import DiscussionQueue from '../../src/components/discussions/DiscussionQueue.vue'
import DiscussionView from '../../src/views/DiscussionView.vue'
import DiscussionsIndexView from '../../src/views/DiscussionsIndexView.vue'

const ID = '11111111-1111-4111-8111-111111111111'

async function mountAt(component, props = {}, path = '/') {
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [
      { path: '/discussions', component: DiscussionsIndexView },
      { path: '/discussions/:id', component: DiscussionView },
      { path: '/:rest(.*)*', component: { template: '<div/>' } },
    ],
  })
  await router.push(path)
  await router.isReady()
  const w = mount(component, { props, global: { plugins: [router] } })
  await flushPromises()
  return { w, router }
}

const item = (over = {}) => ({
  id: ID, entity_type: 'grant', entity_id: 'Q1', entity_label: 'Air quality', title: 'Who built it?',
  author: { id: 'u1', name: 'Ana' }, status: 'published', voices: 1, voiced: false, comments: 2,
  excerpt: 'The stations', last_activity_at: '2026-10-12T10:00:00Z', created_at: '2026-10-12T10:00:00Z',
  mine: false, ...over,
})

beforeEach(() => {
  _internal.clearForTests(); localStorage.clear()
  vi.clearAllMocks()
  api.postingStatus.mockResolvedValue({ can_post: true })
  api.waitForCheck.mockImplementation(async (id) => api.getPost(id))
  globalThis.URL.createObjectURL = vi.fn(() => 'blob:preview')
  globalThis.URL.revokeObjectURL = vi.fn()
})
afterEach(() => { _internal.clearForTests(); localStorage.clear() })

// ── links in posts ───────────────────────────────────────────

describe('postSegments', () => {
  const hosts = new Set(['fontem.eu'])

  it('keeps text as text and finds links to the site and elsewhere', () => {
    const s = postSegments('See /contract/013031-2020, and https://fontem.eu/grant/Q7?x=1 or https://example.org/a.', hosts)
    expect(s).toEqual([
      { text: 'See ' },
      { href: '/contract/013031-2020', internal: true, label: '/contract/013031-2020' },
      { text: ', and ' },
      { href: '/grant/Q7?x=1', internal: true, label: 'https://fontem.eu/grant/Q7?x=1' },
      { text: ' or ' },
      { href: 'https://example.org/a', internal: false, label: 'https://example.org/a' },
      { text: '.' },
    ])
  })

  it('takes brackets and quotes around a link as text', () => {
    expect(postSegments('(see /grant/Q7)', hosts)).toEqual([
      { text: '(see ' },
      { href: '/grant/Q7', internal: true, label: '/grant/Q7' },
      { text: ')' },
    ])
  })

  it('stays linear on long input with no spaces', () => {
    const long = `https://${'a'.repeat(50_000)}`
    const started = Date.now()
    postSegments(`${long}!`, hosts)
    expect(Date.now() - started).toBeLessThan(500)
  })

  it('never makes a link of a path that is not one of ours, or of markup', () => {
    expect(postSegments('a/contract/1 and /etc/passwd', hosts)).toEqual([{ text: 'a/contract/1 and /etc/passwd' }])
    const s = postSegments('<a href="javascript:alert(1)">x</a>', hosts)
    expect(s.every((seg) => !seg.href)).toBe(true)
  })
})

describe('PostBody', () => {
  it('renders site links in the app and others as untrusted, new-tab links', async () => {
    const { w } = await mountAt(PostBody, { text: 'Look: /grant/Q7 and https://example.org/x' })
    expect(w.find('[data-testid="post-link-internal"]').attributes('href')).toBe('/grant/Q7')
    const ext = w.find('[data-testid="post-link-external"]')
    expect(ext.attributes('rel')).toContain('ugc')
    expect(ext.attributes('rel')).toContain('nofollow')
    expect(ext.attributes('target')).toBe('_blank')
  })

  it('shows markup as text', async () => {
    const { w } = await mountAt(PostBody, { text: '<b>bold</b>' })
    expect(w.find('b').exists()).toBe(false)
    expect(w.text()).toBe('<b>bold</b>')
  })
})

// ── photos ───────────────────────────────────────────────────

describe('PostPhotos', () => {
  it('marks a photo waiting for a moderator and one rejected with its reason', async () => {
    const { w } = await mountAt(PostPhotos, {
      photos: [
        { id: 'f1', url: 'https://x/1.jpg', caption: 'Gate', status: 'approved' },
        { id: 'f2', url: 'https://x/2.jpg', caption: '', status: 'pending' },
        { id: 'f3', url: 'https://x/3.jpg', caption: '', status: 'rejected', reason: 'A face.' },
      ],
    })
    expect(w.find('[data-testid="photo-status-f1"]').exists()).toBe(false)
    expect(w.find('[data-testid="photo-status-f2"]').text()).toBe('Waiting for a moderator')
    expect(w.find('[data-testid="photo-f3"]').text()).toContain('A face.')
    expect(w.find('[data-testid="photo-f1"] img').attributes('alt')).toBe('Gate')
  })
})

describe('PostComposer — photos', () => {
  function pick(w, files) {
    const input = w.find('[data-testid="composer-photos"]')
    Object.defineProperty(input.element, 'files', { value: files, configurable: true })
    return input.trigger('change')
  }

  it('uploads the chosen photos once the post exists, and says they wait', async () => {
    _internal.setAccessToken('jwt')
    api.addPost.mockResolvedValue({ id: 'p1', status: 'pending' })
    api.getPost.mockResolvedValue({ id: 'p1', status: 'published' })
    api.uploadPhoto.mockResolvedValue({ id: 'f1', status: 'pending' })
    const { w } = await mountAt(PostComposer, { discussionId: ID })
    const jpeg = new File(['x'], 'a.jpg', { type: 'image/jpeg' })
    await pick(w, [jpeg, new File(['y'], 'b.png', { type: 'image/png' })])
    expect(w.findAll('[data-testid="composer-thumbs"] li')).toHaveLength(2)
    expect(w.text()).toContain('licence plates')

    await w.find('[data-testid="composer-body"]').setValue('The gate today.')
    await w.find('[data-testid="composer-send"]').trigger('click')
    await flushPromises()
    expect(api.uploadPhoto).toHaveBeenCalledTimes(2)
    expect(api.uploadPhoto.mock.calls[0][0]).toBe('p1')
    expect(w.find('[data-testid="composer-photos-waiting"]').text()).toContain('2 photos')
  })

  it('refuses what the server would refuse, before uploading', async () => {
    _internal.setAccessToken('jwt')
    const { w } = await mountAt(PostComposer, { discussionId: ID })
    await pick(w, [new File(['<svg/>'], 'x.svg', { type: 'image/svg+xml' })])
    expect(w.find('[data-testid="composer-photo-error"]').text()).toContain('JPEG, PNG or WebP')
    const many = Array.from({ length: 6 }, (_, i) => new File(['x'], `${i}.jpg`, { type: 'image/jpeg' }))
    await pick(w, many)
    expect(w.findAll('[data-testid="composer-thumbs"] li')).toHaveLength(5)
    expect(w.find('[data-testid="composer-photo-error"]').text()).toContain('At most 5')
  })

  it('offers no photos on a reply', async () => {
    _internal.setAccessToken('jwt')
    const { w } = await mountAt(PostComposer, { discussionId: ID, replyTo: 'p2', photosAllowed: false })
    expect(w.find('[data-testid="composer-photos"]').exists()).toBe(false)
  })
})

describe('DiscussionQueue — photos', () => {
  it('approves a waiting photo', async () => {
    api.moderationQueue.mockResolvedValue({
      items: [], repeat_blockers: [],
      photos: [{ photo: { id: 'f9', url: 'https://x/9.jpg', caption: 'Site' },
        post: { id: 'p1', author: { name: 'Ana' } }, discussion: { id: ID, title: 'Works' } }],
    })
    api.decidePhoto.mockResolvedValue({})
    const { w } = await mountAt(DiscussionQueue)
    await w.find('[data-testid="queue-photo-approve"]').trigger('click')
    await flushPromises()
    expect(api.decidePhoto).toHaveBeenCalledWith('f9', 'approve', '')
  })
})

// ── following ────────────────────────────────────────────────

describe('DiscussionView — follow', () => {
  it('shows whether you follow, and toggles it', async () => {
    _internal.setAccessToken('jwt')
    api.getDiscussion.mockResolvedValue({
      ...item(), following: false, posts: [{ id: 'p1', is_opening: true, author: { name: 'Ana' },
        body: 'See /grant/Q1', status: 'published', photos: [] }],
      can: { post: true, voice: true, report: true, moderate: false },
    })
    api.toggleFollow.mockResolvedValue({ following: true })
    const { w } = await mountAt(DiscussionView, {}, `/discussions/${ID}`)
    const btn = w.find('[data-testid="discussion-follow"]')
    expect(btn.text()).toBe('Follow')
    await btn.trigger('click')
    await flushPromises()
    expect(api.toggleFollow).toHaveBeenCalledWith(ID)
    expect(w.find('[data-testid="discussion-follow"]').text()).toBe('Following')
    expect(w.find('[data-testid="post-link-internal"]').attributes('href')).toBe('/grant/Q1')
  })
})

describe('DiscussionsIndexView', () => {
  it('lists recent discussions with what each is about', async () => {
    api.recentDiscussions.mockResolvedValue({ items: [item()], has_more: false })
    const { w } = await mountAt(DiscussionsIndexView, {}, '/discussions')
    expect(api.recentDiscussions).toHaveBeenCalledWith({ limit: 20, offset: 0 })
    expect(w.text()).toContain('Grant · Air quality')
    expect(w.find('[data-testid="discussions-tab-following"]').exists()).toBe(false)
  })

  it("shows a signed-in reader's followed discussions with what is new", async () => {
    _internal.setAccessToken('jwt')
    api.recentDiscussions.mockResolvedValue({ items: [], has_more: false })
    api.followingDiscussions.mockResolvedValue({ items: [item({ new_posts: 3 })], has_more: false })
    const { w } = await mountAt(DiscussionsIndexView, {}, '/discussions?tab=following')
    expect(api.followingDiscussions).toHaveBeenCalled()
    expect(w.find('[data-testid="discussion-new-posts"]').text()).toBe('3 new')
  })
})

describe('ActiveDiscussions', () => {
  it('shows the most recently active discussions, or nothing at all', async () => {
    api.recentDiscussions.mockResolvedValue({ items: [item()], has_more: false })
    const { w } = await mountAt(ActiveDiscussions)
    expect(w.find('[data-testid="active-discussions"]').exists()).toBe(true)
    expect(w.find('[data-testid="active-discussions-all"]').attributes('href')).toBe('/discussions')

    api.recentDiscussions.mockRejectedValue(new Error('HTTP 503'))
    const quiet = await mountAt(ActiveDiscussions)
    expect(quiet.w.find('[data-testid="active-discussions"]').exists()).toBe(false)
  })
})
