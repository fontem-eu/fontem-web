/**
 * Discussions in the browser: the voice button, the composer's check
 * states, the per-entity panel, the thread page, and the moderators' queue.
 * The API module is mocked; the components are real.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { mount, flushPromises } from '@vue/test-utils'
import { createRouter, createMemoryHistory } from 'vue-router'
import { _internal } from '../../src/api/session.js'

vi.mock('../../src/api/discussions.js', async (importOriginal) => {
  const real = await importOriginal()
  return {
    ...real,
    listDiscussions: vi.fn(),
    getDiscussion: vi.fn(),
    getPost: vi.fn(),
    postingStatus: vi.fn(),
    startDiscussion: vi.fn(),
    addPost: vi.fn(),
    toggleVoice: vi.fn(),
    removePost: vi.fn(),
    reportPost: vi.fn(),
    appealPost: vi.fn(),
    moderationQueue: vi.fn(),
    decidePost: vi.fn(),
    // The real one polls through the module's own getPost, which a mock of
    // the export cannot reach; this one polls the mocked getPost the same
    // way. The real loop is tested in discussionsApi.test.js.
    waitForCheck: vi.fn(),
  }
})

import * as api from '../../src/api/discussions.js'
import VoiceButton from '../../src/components/discussions/VoiceButton.vue'
import PostComposer from '../../src/components/discussions/PostComposer.vue'
import DiscussionsPanel from '../../src/components/discussions/DiscussionsPanel.vue'
import DiscussionQueue from '../../src/components/discussions/DiscussionQueue.vue'
import DiscussionView from '../../src/views/DiscussionView.vue'

const ID = '11111111-1111-4111-8111-111111111111'

function router(path = '/') {
  const r = createRouter({
    history: createMemoryHistory(),
    routes: [
      { path: '/', component: { template: '<div/>' } },
      { path: '/discussions/:id', component: DiscussionView },
      { path: '/:rest(.*)*', component: { template: '<div/>' } },
    ],
  })
  r.push(path)
  return r
}

async function mountWith(component, props = {}, path = '/') {
  const r = router(path)
  await r.isReady()
  const w = mount(component, { props, global: { plugins: [r] } })
  await flushPromises()
  return w
}

function signIn() {
  _internal.setAccessToken('jwt')
}

const post = (over = {}) => ({
  id: 'p1', discussion_id: ID, author: { id: 'u1', name: 'Ana' }, body: 'Every bid went to one firm.',
  is_opening: true, reply_to: null, status: 'published', created_at: '2026-10-12T10:00:00Z', mine: false,
  ...over,
})

const thread = (over = {}) => ({
  id: ID, entity_type: 'company', entity_id: 'gmr-1', entity_label: 'ACME, S.A.', title: 'Same winner?',
  author: { id: 'u1', name: 'Ana' }, status: 'published', voices: 2, voiced: false, comments: 1,
  excerpt: 'Every bid', last_activity_at: '2026-10-12T10:00:00Z', created_at: '2026-10-12T10:00:00Z', mine: false,
  can: { post: true, voice: true, report: true, moderate: false },
  posts: [post(), post({ id: 'p2', is_opening: false, body: 'Agreed.', author: { id: 'u2', name: 'Bea' } }),
    post({ id: 'p3', is_opening: false, reply_to: 'p2', body: 'Me too.', author: { id: 'u3', name: 'Caio' } })],
  ...over,
})

beforeEach(() => {
  _internal.clearForTests(); localStorage.clear()
  vi.clearAllMocks()
  api.waitForCheck.mockImplementation(async (id, { timeoutMs = 50 } = {}) => {
    let p = await api.getPost(id)
    for (let i = 0; p?.status === 'pending' && i < Math.max(1, timeoutMs / 10); i += 1) p = await api.getPost(id)
    return p
  })
  api.postingStatus.mockResolvedValue({ can_post: true, reason: null, pending: 0, max_pending: 3, strikes: 0 })
})
afterEach(() => { _internal.clearForTests(); localStorage.clear() })

// ── VoiceButton ──────────────────────────────────────────────

describe('VoiceButton', () => {
  it('gives and takes back a voice, keeping the server count', async () => {
    signIn()
    api.toggleVoice.mockResolvedValueOnce({ voices: 3, voiced: true })
    const w = await mountWith(VoiceButton, { discussionId: ID, voices: 2, voiced: false })
    await w.find('[data-testid="voice-button"]').trigger('click')
    await flushPromises()
    expect(api.toggleVoice).toHaveBeenCalledWith(ID)
    expect(w.find('[data-testid="voice-count"]').text()).toBe('3')
    expect(w.find('[data-testid="voice-button"]').attributes('aria-pressed')).toBe('true')
  })

  it('puts the count back when the server refuses', async () => {
    signIn()
    api.toggleVoice.mockRejectedValueOnce(new Error('HTTP 400'))
    const w = await mountWith(VoiceButton, { discussionId: ID, voices: 2, voiced: false })
    await w.find('[data-testid="voice-button"]').trigger('click')
    await flushPromises()
    expect(w.find('[data-testid="voice-count"]').text()).toBe('2')
  })

  it('is disabled when signed out or on your own discussion', async () => {
    const out = await mountWith(VoiceButton, { discussionId: ID })
    expect(out.find('button').attributes('disabled')).toBeDefined()
    signIn()
    const own = await mountWith(VoiceButton, { discussionId: ID, canVoice: false })
    expect(own.find('button').attributes('disabled')).toBeDefined()
    expect(own.find('button').attributes('title')).toContain('your own')
  })
})

// ── PostComposer ─────────────────────────────────────────────

describe('PostComposer', () => {
  const start = { mode: 'start', entityType: 'company', entityId: 'gmr-1', pollMs: 1, pollTimeoutMs: 50 }

  async function write(w, { title = 'Same winner?', body = 'Every bid went to one firm.' } = {}) {
    if (w.find('[data-testid="composer-title"]').exists()) {
      await w.find('[data-testid="composer-title"]').setValue(title)
    }
    await w.find('[data-testid="composer-body"]').setValue(body)
    await w.find('[data-testid="composer-send"]').trigger('click')
    await flushPromises()
  }

  it('asks a signed-out reader to sign in', async () => {
    const w = await mountWith(PostComposer, start)
    expect(w.text()).toContain('Sign in to take part')
    expect(w.find('[data-testid="composer-body"]').exists()).toBe(false)
  })

  it('starts a discussion, waits for its check, and says it is published', async () => {
    signIn()
    api.startDiscussion.mockResolvedValue({ id: ID, posts: [post({ status: 'pending' })] })
    api.getPost.mockResolvedValueOnce(post({ status: 'pending' })).mockResolvedValue(post())
    const w = await mountWith(PostComposer, start)
    await write(w)
    expect(api.startDiscussion).toHaveBeenCalledWith({
      entityType: 'company', entityId: 'gmr-1', title: 'Same winner?', body: 'Every bid went to one firm.',
    })
    expect(api.getPost).toHaveBeenCalledTimes(2)
    expect(w.find('[data-testid="composer-published"]').exists()).toBe(true)
    expect(w.emitted('posted')[0][0]).toMatchObject({ status: 'published', discussion_id: ID })
  })

  it('shows why a post was blocked, keeps the text, and sends one appeal', async () => {
    signIn()
    api.addPost.mockResolvedValue(post({ id: 'p9', is_opening: false, status: 'pending' }))
    api.getPost.mockResolvedValue(post({
      id: 'p9', status: 'blocked', can_appeal: true,
      moderation: { categories: ['insult'], reason: 'Insulta uma pessoa.', by_moderator: false },
    }))
    api.postingStatus.mockResolvedValueOnce({ can_post: true })
      .mockResolvedValue({ can_post: false, reason: 'cooldown', cooldown_until: '2026-10-12T12:15:00Z' })
    api.appealPost.mockResolvedValue({})
    const w = await mountWith(PostComposer, { discussionId: ID, pollMs: 1, pollTimeoutMs: 50 })
    await write(w, { body: 'o presidente é um porco' })
    expect(w.find('[data-testid="composer-blocked"]').exists()).toBe(true)
    expect(w.find('[data-testid="composer-reason"]').text()).toContain('Insulta uma pessoa.')
    expect(w.text()).toContain('Insult')
    expect(w.text()).toContain('You can post again at')

    await w.find('[data-testid="composer-appeal"]').trigger('click')
    await w.find('[data-testid="composer-appeal-note"]').setValue('It was about the policy.')
    await w.find('[data-testid="composer-appeal-send"]').trigger('click')
    await flushPromises()
    expect(api.appealPost).toHaveBeenCalledWith('p9', 'It was about the policy.')
    expect(w.find('[data-testid="composer-appealed"]').exists()).toBe(true)

    await w.find('[data-testid="composer-again"]').trigger('click')
    expect(w.find('[data-testid="composer-body"]').element.value).toBe('o presidente é um porco')
  })

  it('says a held post waits for a moderator, and a slow check that it will appear', async () => {
    signIn()
    api.addPost.mockResolvedValue(post({ status: 'pending' }))
    api.getPost.mockResolvedValue(post({ status: 'held' }))
    const held = await mountWith(PostComposer, { discussionId: ID, pollMs: 1, pollTimeoutMs: 50 })
    await write(held)
    expect(held.find('[data-testid="composer-held"]').exists()).toBe(true)

    api.getPost.mockResolvedValue(post({ status: 'pending' }))
    const slow = await mountWith(PostComposer, { discussionId: ID, pollMs: 1, pollTimeoutMs: 5 })
    await write(slow)
    expect(slow.find('[data-testid="composer-slow"]').exists()).toBe(true)
  })

  it('explains a refusal instead of failing silently', async () => {
    signIn()
    const err = Object.assign(new Error('HTTP 429'), {
      status: 429, body: { reason: 'pending', can_post: false },
    })
    api.addPost.mockRejectedValue(err)
    const w = await mountWith(PostComposer, { discussionId: ID })
    await write(w)
    expect(w.find('[data-testid="composer-error"]').text()).toContain('other posts have been checked')

    api.addPost.mockRejectedValue(Object.assign(new Error('HTTP 403'), {
      status: 403, body: { detail: 'email not verified' } }))
    const unverified = await mountWith(PostComposer, { discussionId: ID })
    await write(unverified)
    expect(unverified.find('[data-testid="composer-error"]').text()).toContain('Confirm your email')
  })

  it('shows a cooldown before anything is written', async () => {
    signIn()
    api.postingStatus.mockResolvedValue({ can_post: false, reason: 'cooldown', cooldown_until: '2026-10-12T12:15:00Z' })
    const w = await mountWith(PostComposer, { discussionId: ID })
    expect(w.find('[data-testid="composer-paused"]').exists()).toBe(true)
    await w.find('[data-testid="composer-body"]').setValue('x')
    expect(w.find('[data-testid="composer-send"]').attributes('disabled')).toBeDefined()
  })

  it('puts the focus in the text box when opened to write (autofocus), not otherwise', async () => {
    signIn()
    const r = router()
    await r.isReady()
    const opened = mount(PostComposer, { props: { discussionId: ID, autofocus: true }, global: { plugins: [r] }, attachTo: document.body })
    const body = opened.find('[data-testid="composer-body"]')
    expect(document.activeElement).toBe(body.element)
    expect(body.attributes('autofocus')).toBeUndefined()
    opened.unmount()
    const plain = mount(PostComposer, { props: { discussionId: ID }, global: { plugins: [r] }, attachTo: document.body })
    expect(document.activeElement).not.toBe(plain.find('[data-testid="composer-body"]').element)
    plain.unmount()
  })
})

// ── DiscussionsPanel ─────────────────────────────────────────

describe('DiscussionsPanel', () => {
  it('lists the discussions on an entity and re-sorts on request', async () => {
    api.listDiscussions.mockResolvedValue({ items: [thread()], has_more: false })
    const w = await mountWith(DiscussionsPanel, { entityType: 'company', entityId: 'gmr-1' })
    expect(api.listDiscussions).toHaveBeenCalledWith('company', 'gmr-1', { sort: 'voices', limit: 20, offset: 0 })
    expect(w.find('[data-testid="discussion-link"]').text()).toBe('Same winner?')
    expect(w.find('[data-testid="discussion-link"]').attributes('href')).toBe(`/discussions/${ID}`)
    expect(w.text()).toContain('1 comment')

    await w.find('[data-testid="discussions-sort-recent"]').trigger('click')
    await flushPromises()
    expect(api.listDiscussions).toHaveBeenLastCalledWith('company', 'gmr-1', { sort: 'recent', limit: 20, offset: 0 })
  })

  it('says when there are none, and opens the composer to start one', async () => {
    api.listDiscussions.mockResolvedValue({ items: [], has_more: false })
    const w = await mountWith(DiscussionsPanel, { entityType: 'grant', entityId: 'Q1' })
    expect(w.find('[data-testid="discussions-empty"]').exists()).toBe(true)
    await w.find('[data-testid="discussions-start"]').trigger('click')
    expect(w.findComponent(PostComposer).props()).toMatchObject({ mode: 'start', entityType: 'grant', entityId: 'Q1' })
  })

  it("marks the reader's own discussion while it is checked", async () => {
    api.listDiscussions.mockResolvedValue({ items: [thread({ status: 'pending', mine: true })], has_more: false })
    const w = await mountWith(DiscussionsPanel, { entityType: 'company', entityId: 'gmr-1' })
    expect(w.text()).toContain('Being checked')
  })
})

// ── DiscussionView ───────────────────────────────────────────

describe('DiscussionView', () => {
  it('shows the opening post, comments and replies under their parent', async () => {
    api.getDiscussion.mockResolvedValue(thread())
    const w = await mountWith(DiscussionView, {}, `/discussions/${ID}`)
    expect(api.getDiscussion).toHaveBeenCalledWith(ID)
    expect(w.find('[data-testid="discussion-title"]').text()).toBe('Same winner?')
    expect(w.find('[data-testid="discussion-entity"]').attributes('href')).toBe('/company/gmr-1#discussions')
    const reply = w.find('[data-testid="post-p2"] [data-testid="post-p3"]')
    expect(reply.exists()).toBe(true)
    expect(w.find('[data-testid="post-publish"]').exists()).toBe(false)
  })

  it('reports a post with a reason', async () => {
    signIn()
    api.getDiscussion.mockResolvedValue(thread())
    api.reportPost.mockResolvedValue({ reported: true })
    const w = await mountWith(DiscussionView, {}, `/discussions/${ID}`)
    await w.find('[data-testid="post-p2"] [data-testid="post-report"]').trigger('click')
    await w.find('[data-testid="post-report-form"] select').setValue('spam')
    await w.find('[data-testid="post-report-send"]').trigger('click')
    await flushPromises()
    expect(api.reportPost).toHaveBeenCalledWith('p2', 'spam', '')
    expect(w.find('[data-testid="post-p2"]').text()).toContain('Reported')
  })

  it("shows the author why their post was blocked", async () => {
    api.getDiscussion.mockResolvedValue(thread({
      posts: [post(), post({ id: 'p4', is_opening: false, mine: true, status: 'blocked', can_appeal: true,
        moderation: { categories: ['insult'], reason: 'Insults a person.', by_moderator: false } })],
    }))
    const w = await mountWith(DiscussionView, {}, `/discussions/${ID}`)
    expect(w.find('[data-testid="post-status-p4"]').text()).toBe('Not published')
    expect(w.find('[data-testid="post-moderation"]').text()).toContain('Insults a person.')
    expect(w.find('[data-testid="post-appeal"]').exists()).toBe(true)
  })

  it('gives moderators their decisions', async () => {
    api.getDiscussion.mockResolvedValue(thread({
      can: { post: true, voice: true, report: true, moderate: true },
      posts: [post(), post({ id: 'p5', is_opening: false, status: 'held',
        review: { check: { verdict: 'review' }, open_reports: 0, appeal: null } })],
    }))
    api.decidePost.mockResolvedValue({})
    const w = await mountWith(DiscussionView, {}, `/discussions/${ID}`)
    expect(w.find('[data-testid="post-review"]').text()).toContain('review')
    await w.find('[data-testid="post-p5"] [data-testid="post-publish"]').trigger('click')
    await flushPromises()
    expect(api.decidePost).toHaveBeenCalledWith('p5', 'publish', '')
  })

  it('says so when the discussion is not there', async () => {
    api.getDiscussion.mockRejectedValue(Object.assign(new Error('HTTP 404'), { status: 404 }))
    const w = await mountWith(DiscussionView, {}, `/discussions/${ID}`)
    expect(w.find('[data-testid="discussion-missing"]').exists()).toBe(true)
  })
})

// ── DiscussionQueue ──────────────────────────────────────────

describe('DiscussionQueue', () => {
  it('lists what waits, appeals and repeat blockers, and decides', async () => {
    api.moderationQueue.mockResolvedValue({
      items: [{ post: post({ id: 'p6', status: 'held', review: { check: { verdict: 'block', categories: ['insult'] }, appeal: 'Please', open_reports: 0 } }),
        discussion: thread() }],
      repeat_blockers: [{ user_id: 'u9', name: 'Troll', blocks: 3 }],
    })
    api.decidePost.mockResolvedValue({})
    const w = await mountWith(DiscussionQueue)
    expect(w.find('[data-testid="discussion-queue-repeat"]').text()).toContain('Troll')
    const item = w.find('[data-testid="discussion-queue-item"]')
    expect(item.text()).toContain('Appeal')
    await item.find('input').setValue('Still an insult.')
    await item.find('[data-testid="queue-block"]').trigger('click')
    await flushPromises()
    expect(api.decidePost).toHaveBeenCalledWith('p6', 'block', 'Still an insult.')
  })

  it('tells a non-moderator the queue is not theirs', async () => {
    api.moderationQueue.mockRejectedValue(Object.assign(new Error('HTTP 403'), { status: 403 }))
    const w = await mountWith(DiscussionQueue)
    expect(w.text()).toContain('Only moderators')
  })
})
