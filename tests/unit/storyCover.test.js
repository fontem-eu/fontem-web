/**
 * A story's cover (2026-12-06): an image of one of its own charts, chosen by
 * its author from the chart's ⋮ menu or taken from its first chart, shown on
 * the story's cards.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { mount, flushPromises } from '@vue/test-utils'
import { ref } from 'vue'
import { createRouter, createMemoryHistory } from 'vue-router'

vi.mock('../../src/api/community.js', () => ({
  listAllInvestigations: vi.fn(),
  createVisualization: vi.fn(),
}))

import PocketButton from '../../src/components/PocketButton.vue'
import StoryCard from '../../src/components/StoryCard.vue'
import { STORY_COVER, firstDrawnChart } from '../../src/composables/useStoryCover.js'
import { useToast } from '../../src/composables/useToast.js'
import { makeTestI18n } from './helpers/i18n.js'

function chartEl(inner = '<svg><path d="M0 0"/><rect/><rect/></svg>') {
  const el = document.createElement('div')
  el.innerHTML = inner
  return el
}

function mountMenu(target, cover) {
  return mount(PocketButton, {
    props: { widgetType: 'pipeline', config: {}, defaultName: 'Signatures', captureTarget: () => target },
    global: { plugins: [makeTestI18n()], provide: cover ? { [STORY_COVER]: cover } : {} },
  })
}

describe('the chart menu on a story', () => {
  beforeEach(() => useToast().clear())

  it('lets the story\'s author make a chart its cover', async () => {
    const target = chartEl()
    const cover = { canSet: ref(true), coverFrom: vi.fn(() => Promise.resolve()) }
    const w = mountMenu(target, cover)
    await w.find('[data-testid="pocket-menu-btn"]').trigger('click')
    const item = w.find('[data-testid="pocket-cover-btn"]')
    expect(item.text()).toBe('Use as story cover')
    await item.trigger('click')
    await flushPromises()
    expect(cover.coverFrom).toHaveBeenCalledWith(target)
    expect(useToast()._toasts.value.map((t) => t.text)).toEqual(['Cover set: the story\'s cards show this chart.'])
  })

  it('offers it to no one else, for no table, and nowhere but a story', async () => {
    for (const [target, cover] of [
      [chartEl(), { canSet: ref(false), coverFrom: vi.fn() }],
      [chartEl('<table><tr><td>1</td></tr></table>'), { canSet: ref(true), coverFrom: vi.fn() }],
      [chartEl(), null],
    ]) {
      const w = mountMenu(target, cover)
      await w.find('[data-testid="pocket-menu-btn"]').trigger('click')
      expect(w.find('[data-testid="pocket-cover-btn"]').exists()).toBe(false)
      w.unmount()
    }
  })
})

describe('firstDrawnChart', () => {
  afterEach(() => vi.useRealTimers())

  it('waits for a chart to be drawn, and gives up when none is', async () => {
    vi.useFakeTimers()
    const root = document.createElement('div')
    root.innerHTML = '<div class="shareable-chart"><div class="sc-body"><svg></svg></div></div>'
    const found = firstDrawnChart(() => root, 5000, 500)
    await vi.advanceTimersByTimeAsync(1000)
    // The data arrives: the svg gets its marks.
    root.querySelector('svg').innerHTML = '<path/><rect/><rect/>'
    await vi.advanceTimersByTimeAsync(500)
    expect(await found).toBe(root.querySelector('.sc-body'))

    const empty = document.createElement('div')
    const none = firstDrawnChart(() => empty, 1000, 500)
    await vi.advanceTimersByTimeAsync(1500)
    expect(await none).toBeNull()
  })
})

describe('a story card', () => {
  it('shows its cover above its head, and nothing when it has none', async () => {
    const router = createRouter({ history: createMemoryHistory(), routes: [{ path: '/:p(.*)*', component: { template: '<div />' } }] })
    const card = (story) => mount(StoryCard, { props: { story }, global: { plugins: [router, makeTestI18n()] } })
    const w = card({ id: 's1', title: 'A million signatures', cover_image: 'https://x/cover.png?sig=1' })
    expect(w.find('[data-testid="feed-story-cover"]').attributes('src')).toBe('https://x/cover.png?sig=1')
    expect(card({ id: 's2', title: 'No cover' }).find('[data-testid="feed-story-cover"]').exists()).toBe(false)
  })
})
