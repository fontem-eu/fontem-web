import { describe, it, expect, vi, beforeEach } from 'vitest'
import { mount, flushPromises } from '@vue/test-utils'
import { _internal } from '../../src/api/session.js'

vi.mock('../../src/api/community.js', () => ({
  listAllInvestigations: vi.fn(),
  createVisualization: vi.fn(),
}))

import PocketButton from '../../src/components/PocketButton.vue'
import { listAllInvestigations, createVisualization } from '../../src/api/community.js'

const PROPS = {
  widgetType: 'chart_snapshot',
  config: { entityId: 'AAPL' },
  defaultName: 'AAPL snapshot',
  // a captureTarget switches PocketButton into the ⋮ menu mode
  captureTarget: () => document.createElement('div'),
}

beforeEach(() => {
  _internal.clearForTests?.()
  localStorage.clear()
  listAllInvestigations.mockReset()
  createVisualization.mockReset()
})

describe('PocketButton — Add to investigation', () => {
  it('lists writable investigations and saves the viz server-side', async () => {
    listAllInvestigations.mockResolvedValue([
      { id: 'inv-w', name: 'Writable', membership: { role: 'owner' } },
      { id: 'inv-v', name: 'ViewerOnly', membership: { role: 'viewer' } },
    ])
    createVisualization.mockResolvedValue({ id: 'v1' })
    const w = mount(PocketButton, { props: PROPS })

    await w.find('[data-testid="pocket-menu-btn"]').trigger('click')
    await w.find('[data-testid="pocket-add-investigation-btn"]').trigger('click')
    await flushPromises()

    expect(w.find('[data-testid="pocket-inv-picker"]').exists()).toBe(true)
    // only investigations with add-viz capability are offered
    expect(w.find('[data-testid="pocket-inv-pick-inv-w"]').exists()).toBe(true)
    expect(w.find('[data-testid="pocket-inv-pick-inv-v"]').exists()).toBe(false)

    await w.find('[data-testid="pocket-inv-pick-inv-w"]').trigger('click')
    await flushPromises()
    expect(createVisualization).toHaveBeenCalledWith(expect.objectContaining({
      widget_type: 'chart_snapshot',
      investigation_id: 'inv-w',
      config: expect.objectContaining({ entityId: 'AAPL' }),
    }))
    expect(w.find('[data-testid="pocket-inv-picker"]').exists()).toBe(false)
  })
})

describe('PocketButton — the investigation picker closes', () => {
  async function openPicker() {
    listAllInvestigations.mockResolvedValue([{ id: 'inv-w', name: 'Writable', membership: { role: 'owner' } }])
    const w = mount(PocketButton, { props: PROPS, attachTo: document.body })
    await w.find('[data-testid="pocket-menu-btn"]').trigger('click')
    await w.find('[data-testid="pocket-add-investigation-btn"]').trigger('click')
    await flushPromises()
    return w
  }
  const picker = (w) => w.find('[data-testid="pocket-inv-picker"]')

  it('not on a click in its card, which goes no further, but on one beside it', async () => {
    const w = await openPicker()
    const onDocClick = vi.fn()
    document.addEventListener('click', onDocClick)
    await w.find('.pocket-prompt-card').trigger('click')
    expect(picker(w).exists()).toBe(true)
    expect(onDocClick).not.toHaveBeenCalled()
    await picker(w).trigger('click')
    expect(picker(w).exists()).toBe(false)
    document.removeEventListener('click', onDocClick)
    w.unmount()
  })

  it('on Escape pressed in it', async () => {
    const w = await openPicker()
    await w.find('[data-testid="pocket-inv-pick-inv-w"]').trigger('keydown', { key: 'Escape' })
    expect(picker(w).exists()).toBe(false)
    expect(createVisualization).not.toHaveBeenCalled()
    w.unmount()
  })
})
