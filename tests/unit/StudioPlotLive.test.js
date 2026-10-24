/**
 * The plot builder, live: an untouched builder reloads a plot changed
 * elsewhere; one with edits asks; a refused save (409) asks; keeping mine
 * saves without a base.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
vi.mock('../../src/api/studio.js', async () => (await import('./helpers/studioApiMock.js')).makeStudioApiMock())
vi.mock('../../src/composables/useDuckDB.js', () => ({ useDuckDB: () => ({ runTransform: vi.fn(), warmup: vi.fn() }) }))
vi.mock('vue-router', () => ({
  useRoute: () => ({ params: { projectId: 'p1', plotId: 'pl1' } }),
  useRouter: () => ({ push: vi.fn(), replace: vi.fn() }),
}))
vi.mock('../../src/api/session.js', async () => {
  const { computed } = await import('vue')
  return {
    isAuthed: computed(() => false), currentUser: computed(() => ({ id: 'me' })),
    getAccessToken: () => null, refresh: async () => false, whenSessionReady: async () => {},
  }
})
import * as api from '../../src/api/studio.js'
import { useStudio } from '../../src/composables/useStudio.js'
import { _deliverForTests } from '../../src/composables/useLive.js'
import StudioPlotView from '../../src/views/StudioPlotView.vue'

const T0 = '2026-10-24T10:00:00+00:00'
const T1 = '2026-10-24T10:05:00+00:00'
const SPEC = { sources: [{ name: 'q1', lang: 'cypher', query: 'MATCH (c) RETURN c.country AS country' }],
  transform: 'SELECT * FROM q1', chart: 'bar_h', x: 'country', y: 'value' }
const stubs = {
  RouterLink: { props: ['to'], template: '<a><slot /></a>' },
  QueryEditor: { props: ['modelValue'], template: '<textarea :value="modelValue" />' },
  StudioMap: true,
  ChartSpec: true,
}

function seed() {
  api.__seed([{ id: 'p1', name: 'P', created_by: 'me', queries: [],
    plots: [{ id: 'pl1', name: 'Overview', spec: SPEC, updated_at: T0 }] }])
}

async function remoteRename(name, by = 'agent') {
  Object.assign(api.__db()[0].plots[0], { name, updated_at: T1 })
  _deliverForTests({ topic_type: 'data_project', topic_id: 'p1', entity_type: 'data_plot',
    entity_id: 'pl1', action: 'updated', actor_kind: by, actor_id: 'me', client_id: null })
  await new Promise((r) => { setTimeout(r, 200) })
  await flushPromises()
}

async function mountPlot() {
  const w = mount(StudioPlotView, { global: { stubs } })
  await flushPromises()
  return w
}

describe('StudioPlotView, live', () => {
  beforeEach(() => {
    api.__reset(); useStudio().reset()
    global.fetch = vi.fn(async () => ({ ok: true, json: async () => ({ columns: ['country'], rows: [] }) }))
  })

  it('an untouched builder reloads a plot changed elsewhere, and says who', async () => {
    seed()
    const w = await mountPlot()
    await remoteRename('Renamed by the assistant')
    expect(w.find('[data-testid="plot-name"]').element.value).toBe('Renamed by the assistant')
    expect(w.find('[data-testid="plot-updated"]').text()).toMatch(/assistant/i)
    expect(w.find('[data-testid="plot-conflict"]').exists()).toBe(false)
  })

  it('a builder with edits asks, and loading the latest takes theirs', async () => {
    seed()
    const w = await mountPlot()
    await w.find('[data-testid="plot-name"]').setValue('My own name')
    await remoteRename('Their name', 'user')
    expect(w.find('[data-testid="plot-conflict"]').exists()).toBe(true)
    expect(w.find('[data-testid="plot-name"]').element.value).toBe('My own name')
    await w.find('[data-testid="plot-conflict-primary"]').trigger('click')
    await flushPromises()
    expect(w.find('[data-testid="plot-name"]').element.value).toBe('Their name')
  })

  it('saves name their base, a refused save asks, and keeping mine saves without one', async () => {
    seed()
    const w = await mountPlot()
    api.updatePlot.mockClear()
    api.updatePlot.mockRejectedValueOnce(Object.assign(new Error('HTTP 409'), { status: 409, body: { current: {} } }))
    await w.find('[data-testid="plot-name"]').setValue('Mine')
    await w.find('[data-testid="plot-save"]').trigger('click')
    await flushPromises()
    expect(api.updatePlot.mock.calls[0][2].base_updated_at).toBe(T0)
    expect(w.find('[data-testid="plot-conflict"]').exists()).toBe(true)

    await w.find('[data-testid="plot-conflict-secondary"]').trigger('click')
    await flushPromises()
    const forced = api.updatePlot.mock.calls.at(-1)[2]
    expect(forced.name).toBe('Mine')
    expect(forced.base_updated_at).toBeUndefined()
    expect(w.find('[data-testid="plot-conflict"]').exists()).toBe(false)
  })

  it('a plot deleted elsewhere says so and saves nothing more', async () => {
    seed()
    const w = await mountPlot()
    api.__db()[0].plots = []
    _deliverForTests({ topic_type: 'data_project', topic_id: 'p1', entity_type: 'data_plot',
      entity_id: 'pl1', action: 'deleted', actor_kind: 'user', actor_id: 'you', client_id: null })
    await new Promise((r) => { setTimeout(r, 200) })
    await flushPromises()
    expect(w.find('[data-testid="plot-removed"]').exists()).toBe(true)
    api.updatePlot.mockClear()
    await w.find('[data-testid="plot-save"]').trigger('click')
    expect(api.updatePlot).not.toHaveBeenCalled()
  })
})
