/**
 * AskView — selected text arriving from the extension or the share sheet.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { mount, flushPromises } from '@vue/test-utils'
import { createRouter, createMemoryHistory } from 'vue-router'
import { makeTestI18n } from './helpers/i18n.js'

vi.mock('../../src/api/session.js', async () => {
  const { ref } = await import('vue')
  return { isAuthed: ref(false) }
})
vi.mock('../../src/components/AskAnswer.vue', () => ({
  default: {
    name: 'AskAnswer',
    props: { query: String, quote: String, sourceUrl: String, autoStart: Boolean },
    template: '<div data-testid="answer">{{ query }}|{{ quote }}|{{ sourceUrl }}|{{ autoStart }}</div>',
  },
}))

import AskView from '../../src/views/AskView.vue'
import { isAuthed as authed } from '../../src/api/session.js'

async function open(url) {
  globalThis.history.replaceState(null, '', url)
  const router = createRouter({ history: createMemoryHistory(), routes: [
    { path: '/ask', component: AskView },
    { path: '/login', component: { template: '<div/>' } },
  ] })
  router.push(url)
  await router.isReady()
  const w = mount({ template: '<router-view />' }, { global: { plugins: [router, makeTestI18n()] } })
  await flushPromises()
  return { w, router }
}

const checking = `/ask#${new URLSearchParams({ quote: 'Spain got the most.', source: 'https://news.example/a', auto: '1' })}`

describe('AskView', () => {
  beforeEach(() => { sessionStorage.clear(); authed.value = false })
  afterEach(() => { globalThis.history.replaceState(null, '', '/') })

  it('signed in, the extension asks straight away, and the text leaves the address bar', async () => {
    authed.value = true
    const { w } = await open(checking)
    expect(w.find('[data-testid="answer"]').text()).toBe('Is this correct?|Spain got the most.|https://news.example/a|true')
    expect(globalThis.location.pathname + globalThis.location.search + globalThis.location.hash).toBe('/ask')
  })

  it('a visitor from the extension is asked for straight away too: the answer is private', async () => {
    const { w } = await open(checking)
    expect(w.find('[data-testid="answer"]').text()).toContain('Spain got the most.')
  })

  it('a visitor who has yet to ask is told what it means, and can sign in first', async () => {
    const { w } = await open(`/ask?${new URLSearchParams({ text: 'A claim.' })}`)
    expect(w.find('[data-testid="answer"]').exists()).toBe(false)
    const notice = w.find('[data-testid="ask-visitor-notice"]').text()
    expect(notice).toContain('private')
    expect(notice).toContain("Dargle's administrators")
    expect(w.find('[data-testid="ask-sign-in-first"]').exists()).toBe(true)
    await w.find('[data-testid="ask-form"]').trigger('submit')
    expect(w.find('[data-testid="answer"]').text()).toContain('A claim.')
  })

  it('signed in, nothing to explain', async () => {
    authed.value = true
    const { w } = await open(`/ask?${new URLSearchParams({ text: 'A claim.' })}`)
    expect(w.find('[data-testid="ask-visitor-notice"]').exists()).toBe(false)
    expect(w.find('[data-testid="ask-sign-in-first"]').exists()).toBe(false)
  })

  it('the source can be taken off before asking', async () => {
    authed.value = true
    const { w } = await open(`/ask?${new URLSearchParams({ text: 'A claim.', url: 'https://intranet.example/doc' })}`)
    await w.find('[data-testid="ask-source-remove"]').trigger('click')
    await w.find('[data-testid="ask-form"]').trigger('submit')
    expect(w.find('[data-testid="answer"]').text()).toBe('Is this correct?|A claim.||true')
  })

  it('signing in first keeps the text for the way back', async () => {
    const { w, router } = await open(`/ask#${new URLSearchParams({ quote: 'Spain got the most.', source: 'https://news.example/a' })}`)
    await w.find('[data-testid="ask-sign-in-first"]').trigger('click')
    await flushPromises()
    expect(router.currentRoute.value.path).toBe('/login')
    expect(sessionStorage.getItem('dargle-after-login')).toBe('/ask')

    authed.value = true
    const back = await open('/ask')
    expect(back.w.find('[data-testid="ask-quote"]').element.value).toBe('Spain got the most.')
    expect(back.w.find('[data-testid="ask-source"]').text()).toContain('https://news.example/a')
    expect(sessionStorage.getItem('dargle-ask-draft')).toBeNull()
  })

  it('nothing to ask, nothing to send', async () => {
    authed.value = true
    const { w } = await open('/ask')
    expect(w.find('[data-testid="ask-submit"]').attributes('disabled')).toBeDefined()
    await w.find('[data-testid="ask-question"]').setValue('How many contracts?')
    await w.find('[data-testid="ask-form"]').trigger('submit')
    expect(w.find('[data-testid="answer"]').text()).toBe('How many contracts?|||true')
  })
})
