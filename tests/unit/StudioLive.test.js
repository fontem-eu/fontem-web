import { describe, it, expect, vi, beforeEach } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
vi.mock('../../src/api/studio.js', async () => (await import('./helpers/studioApiMock.js')).makeStudioApiMock())
vi.mock('vue-router', () => ({
  useRoute: () => ({ params: { projectId: 'p1', queryId: 'q1' }, query: {} }),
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
import { useStudioProposal } from '../../src/composables/useStudioProposal.js'
import { _deliverForTests } from '../../src/composables/useLive.js'
import StudioQueryView from '../../src/views/StudioQueryView.vue'
import StudioProjectView from '../../src/views/StudioProjectView.vue'

const T0 = '2026-10-24T10:00:00+00:00'
const T1 = '2026-10-24T10:05:00+00:00'

function seed() {
  api.__seed([{ id: 'p1', name: 'P', created_by: 'me', plots: [],
    queries: [{ id: 'q1', name: 'Companies', lang: 'cypher', query: 'RETURN 1', updated_at: T0 }] }])
}

/** Somebody else changes q1 on the server and the stream says so. */
async function remoteEdit(patch, { by = 'agent' } = {}) {
  Object.assign(api.__db()[0].queries[0], patch, { updated_at: T1 })
  _deliverForTests({ topic_type: 'data_project', topic_id: 'p1', entity_type: 'data_query',
    entity_id: 'q1', action: 'updated', actor_kind: by, actor_id: 'me', client_id: null })
  await new Promise((r) => { setTimeout(r, 200) })   // the store coalesces for 150 ms
  await flushPromises()
}

const stubs = {
  RouterLink: { props: ['to'], template: '<a><slot /></a>' },
  QueryEditor: {
    props: ['modelValue', 'lang', 'placeholder', 'proposal'],
    emits: ['update:modelValue', 'run'],
    template: '<textarea data-testid="query-editor" :value="modelValue" @input="$emit(\'update:modelValue\', $event.target.value)"></textarea>',
  },
  SchemaPanel: { template: '<div/>' },
}

describe('Data Studio, live', () => {
  beforeEach(() => { api.__reset(); useStudio().reset(); useStudioProposal()._reset(); vi.useRealTimers() })

  it('merges a remote change into the cached objects, keeping them the same objects', async () => {
    seed()
    const studio = useStudio()
    await studio.ensureLoaded()
    const project = studio.getProject('p1')
    const query = studio.getQuery('p1', 'q1')
    const heard = []
    const off = studio.onRemoteChange((e, fresh) => heard.push([e.entity_id, fresh?.query]))
    await remoteEdit({ query: 'RETURN 2' })
    off()
    expect(studio.getProject('p1')).toBe(project)
    expect(studio.getQuery('p1', 'q1')).toBe(query)
    expect(query.query).toBe('RETURN 2')
    expect(heard).toEqual([['q1', 'RETURN 2']])
  })

  it('a burst of changes is one re-read', async () => {
    seed()
    const studio = useStudio()
    await studio.ensureLoaded()
    api.getProject.mockClear()
    for (const id of ['a', 'b', 'c']) {
      api.__db()[0].queries.push({ id, name: id, lang: 'cypher', query: '' })
      _deliverForTests({ topic_type: 'data_project', topic_id: 'p1', entity_type: 'data_query',
        entity_id: id, action: 'created', actor_kind: 'agent', actor_id: 'me', client_id: null })
    }
    await new Promise((r) => { setTimeout(r, 200) })
    await flushPromises()
    expect(api.getProject).toHaveBeenCalledTimes(1)
    expect(studio.getProject('p1').queries.map((q) => q.id)).toEqual(['q1', 'a', 'b', 'c'])
  })

  it('a project the assistant made appears in the rail; a deleted one leaves it', async () => {
    seed()
    const studio = useStudio()
    await studio.ensureLoaded()
    api.__db().unshift({ id: 'p2', name: 'New', created_by: 'me', queries: [], plots: [] })
    _deliverForTests({ topic_type: 'data_project', topic_id: 'p2', entity_type: 'data_project',
      entity_id: 'p2', action: 'created', actor_kind: 'agent', actor_id: 'me', client_id: null })
    await new Promise((r) => { setTimeout(r, 200) })
    await flushPromises()
    expect(studio.projects.value.map((p) => p.id)).toEqual(['p2', 'p1'])

    _deliverForTests({ topic_type: 'data_project', topic_id: 'p1', entity_type: 'data_project',
      entity_id: 'p1', action: 'deleted', actor_kind: 'user', actor_id: 'you', client_id: null })
    expect(studio.projects.value.map((p) => p.id)).toEqual(['p2'])
  })

  it('an open editor with nothing unsaved takes the change and says who made it', async () => {
    seed()
    const w = mount(StudioQueryView, { global: { stubs } })
    await flushPromises()
    await remoteEdit({ query: 'RETURN 2' })
    expect(w.find('[data-testid="query-editor"]').element.value).toBe('RETURN 2')
    expect(w.find('[data-testid="query-updated"]').text()).toMatch(/assistant/i)
    expect(w.find('[data-testid="query-conflict"]').exists()).toBe(false)
  })

  it('an editor with unsaved edits asks instead, and can keep either side', async () => {
    seed()
    const w = mount(StudioQueryView, { global: { stubs } })
    await flushPromises()
    await w.find('[data-testid="query-editor"]').setValue('RETURN mine')   // debounce running
    await remoteEdit({ query: 'RETURN theirs' }, { by: 'user' })
    expect(w.find('[data-testid="query-conflict"]').exists()).toBe(true)
    expect(w.find('[data-testid="query-editor"]').element.value).toBe('RETURN mine')

    await w.find('[data-testid="query-conflict-primary"]').trigger('click')   // load the latest
    await flushPromises()
    expect(w.find('[data-testid="query-editor"]').element.value).toBe('RETURN theirs')
    expect(w.find('[data-testid="query-conflict"]').exists()).toBe(false)
  })

  it('every save names its base, and a refused one shows the bar; keeping mine overwrites', async () => {
    seed()
    const w = mount(StudioQueryView, { global: { stubs } })
    await flushPromises()
    api.updateQuery.mockClear()
    const conflict = Object.assign(new Error('HTTP 409'), {
      status: 409, body: { current: { id: 'q1', name: 'Companies', lang: 'cypher', query: 'RETURN x', updated_at: T1 } },
    })
    api.updateQuery.mockRejectedValueOnce(conflict)
    await w.find('[data-testid="query-editor"]').setValue('RETURN mine')
    await new Promise((r) => { setTimeout(r, 600) })
    await flushPromises()
    expect(api.updateQuery).toHaveBeenCalledWith('p1', 'q1', expect.objectContaining({ base_updated_at: T0 }))
    expect(w.find('[data-testid="query-conflict"]').exists()).toBe(true)

    await w.find('[data-testid="query-conflict-secondary"]').trigger('click')   // keep mine
    await flushPromises()
    const last = api.updateQuery.mock.calls.at(-1)[2]
    expect(last.query).toBe('RETURN mine')
    expect(last.base_updated_at).toBeUndefined()
    expect(w.find('[data-testid="query-conflict"]').exists()).toBe(false)
  })

  it('a query the assistant adds appears in the open project, dotted as its work', async () => {
    seed()
    const w = mount(StudioProjectView, { global: { stubs } })
    await flushPromises()
    expect(w.findAll('[data-testid="project-query"]')).toHaveLength(1)
    api.__db()[0].queries.push({ id: 'q-ai', name: 'MOCK-LIVE query', lang: 'cypher', query: 'RETURN 1' })
    _deliverForTests({ topic_type: 'data_project', topic_id: 'p1', entity_type: 'data_query',
      entity_id: 'q-ai', action: 'created', actor_kind: 'agent', actor_id: 'me', client_id: null })
    await new Promise((r) => { setTimeout(r, 200) })
    await flushPromises()
    const rows = w.findAll('[data-testid="project-query"]')
    expect(rows).toHaveLength(2)
    expect(rows[1].text()).toContain('MOCK-LIVE query')
  })
})
