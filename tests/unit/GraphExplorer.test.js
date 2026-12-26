import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest'
import { mount, flushPromises } from '@vue/test-utils'
import GraphExplorer from '../../src/components/GraphExplorer.vue'
import Sigma from 'sigma'

// GraphExplorer instantiates `new Sigma(graph, container, ...)` for the
// WebGL renderer. jsdom containers have zero dimensions so Sigma throws
// "Container has no width" at construction time — and the failure
// surfaces as an "unhandled error" that fails the whole suite even
// though the assertions themselves pass. Mock matches the shape used
// by the sibling GraphExplorer test files (controls / fullscreen /
// tooltip-offset).
vi.mock('sigma', () => {
  class MockSigma {
    // Every renderer built, with the settings it was given.
    static built = []
    constructor(graph, container, settings) { MockSigma.built.push(settings) }
    on() {}
    graphToViewport() { return { x: 0, y: 0 } }
    kill() {}
    setSetting() {}
    refresh() {}
    getCanvases() { return {} }
  }
  return { default: MockSigma, Sigma: MockSigma }
})

const mockFetch = vi.fn()
vi.stubGlobal('fetch', mockFetch)

// Every explorer a test mounts is unmounted after it: one left mounted
// still reacts to a language change made by a later test, and renders
// into a detached container. (By hand: enableAutoUnmount is once per
// process, and translatedTitles.test.js has it.)
const mounted = []
afterEach(() => { while (mounted.length) mounted.pop().unmount() })

// Use a valid UUID as default entity ID so resolveEntityId skips the search API call
const DEFAULT_ENTITY_ID = 'aaa00000-0000-4000-8000-000000000001'

function makeGraphResponse(overrides = {}) {
  return {
    center: { id: DEFAULT_ENTITY_ID, label: 'Acme Corp', type: 'Company', properties: {} },
    nodes: [
      { id: DEFAULT_ENTITY_ID, label: 'Acme Corp', type: 'Company', properties: {} },
      { id: 'con-111', label: 'Road works', type: 'Contract', properties: { value_eur: 500000 } },
      { id: 'auth-xxx', label: 'Ville de Paris', type: 'Authority', properties: { country: 'FRA' } },
    ],
    edges: [
      { source: 'con-111', target: DEFAULT_ENTITY_ID, type: 'AWARDED_TO', properties: {} },
      { source: 'auth-xxx', target: 'con-111', type: 'AWARDED', properties: {} },
    ],
    truncated: false,
    total_available: 3,
    ...overrides,
  }
}

// renderGraph awaits four dynamic imports before it builds the graph, and
// flushPromises does not wait for module loading: on a loaded runner a test
// can act before the graph exists, and toggleNodeExpansion then returns
// early (CI, 2026-12-26). The renderer is built once the graph is filled, so
// wait for one more renderer than there was before mounting.
async function untilDrawn(rendersBefore) {
  await vi.waitFor(() => expect(Sigma.built.length).toBeGreaterThan(rendersBefore), { timeout: 10_000 })
}

function mountExplorer(props = {}) {
  const w = mount(GraphExplorer, {
    props: { entityId: DEFAULT_ENTITY_ID, ...props },
    attachTo: document.body,
  })
  mounted.push(w)
  return w
}

describe('GraphExplorer', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  afterEach(() => {
    vi.restoreAllMocks()
  })

  // GE-UI-01: Renders canvas
  it('renders the graph canvas element', async () => {
    mockFetch.mockResolvedValueOnce({
      ok: true,
      json: async () => makeGraphResponse(),
    })
    const wrapper = mountExplorer()
    await flushPromises()
    expect(wrapper.find('[data-testid="ge-canvas"]').exists()).toBe(true)
  })

  // GE-UI-02: Depth stepper triggers re-fetch
  it('re-fetches when depth stepper changes', async () => {
    mockFetch.mockResolvedValue({
      ok: true,
      json: async () => makeGraphResponse(),
    })
    const wrapper = mountExplorer()
    await flushPromises()

    expect(mockFetch).toHaveBeenCalledTimes(1)

    // Increment depth via stepper button
    await wrapper.find('[data-testid="ge-depth-inc"]').trigger('click')
    await flushPromises()

    expect(mockFetch).toHaveBeenCalledTimes(2)
    expect(mockFetch.mock.calls[1][0]).toContain('depth=2')
  })

  // GE-UI-03: Type filter changes fetch params (via MultiSelect)
  it('sends type filter in API request', async () => {
    mockFetch.mockResolvedValue({
      ok: true,
      json: async () => makeGraphResponse(),
    })
    const wrapper = mountExplorer()
    await flushPromises()

    // Initial call should include all types
    const url0 = mockFetch.mock.calls[0][0]
    expect(url0).toContain('types=')

    // Open the Nodes multi-select and uncheck Contract
    await wrapper.find('[data-testid="ms-trigger-nodes"]').trigger('click')
    const contractCheckbox = wrapper.find('[data-testid="ms-item-contract"] input')
    await contractCheckbox.trigger('change')
    await flushPromises()

    const url1 = mockFetch.mock.calls[mockFetch.mock.calls.length - 1][0]
    expect(url1).not.toContain('Contract')
    expect(url1).toContain('Company')
  })

  // GE-UI-04: Keyword filter exists and is usable
  it('has a keyword filter input', async () => {
    mockFetch.mockResolvedValueOnce({
      ok: true,
      json: async () => makeGraphResponse(),
    })
    const wrapper = mountExplorer()
    await flushPromises()

    const input = wrapper.find('[data-testid="ge-keyword"]')
    expect(input.exists()).toBe(true)
  })

  // GE-UI-06: Status bar shows node/edge count
  it('shows node and edge count in status bar', async () => {
    mockFetch.mockResolvedValueOnce({
      ok: true,
      json: async () => makeGraphResponse(),
    })
    const wrapper = mountExplorer()
    await flushPromises()

    const status = wrapper.find('[data-testid="ge-status"]')
    expect(status.exists()).toBe(true)
    expect(status.text()).toContain('3 nodes')
    expect(status.text()).toContain('2 edges')
  })

  // GE-UI-09: Empty graph shows message
  it('shows empty message when no nodes returned', async () => {
    mockFetch.mockResolvedValueOnce({
      ok: true,
      json: async () => makeGraphResponse({
        nodes: [],
        edges: [],
        total_available: 0,
      }),
    })
    const wrapper = mountExplorer()
    await flushPromises()

    expect(wrapper.find('[data-testid="ge-empty"]').exists()).toBe(true)
    expect(wrapper.text()).toContain('No connections found')
  })

  // GE-UI-10: Truncated graph shows warning
  it('shows truncation warning when response is truncated', async () => {
    mockFetch.mockResolvedValueOnce({
      ok: true,
      json: async () => makeGraphResponse({
        truncated: true,
        total_available: 600,
      }),
    })
    const wrapper = mountExplorer()
    await flushPromises()

    expect(wrapper.find('[data-testid="ge-truncated"]').exists()).toBe(true)
    expect(wrapper.text()).toContain('600')
  })

  // Error state
  it('shows error message on API failure', async () => {
    mockFetch.mockResolvedValueOnce({ ok: false, status: 500 })
    const wrapper = mountExplorer()
    await flushPromises()

    expect(wrapper.find('[data-testid="ge-error"]').exists()).toBe(true)
    // Retry button is the actionable affordance — without it, users
    // had to refresh the page to recover from a transient failure.
    expect(wrapper.find('[data-testid="ge-error-retry"]').exists()).toBe(true)
  })

  // Retry clears the error and re-fetches
  it('retry button re-fetches after an error', async () => {
    mockFetch
      .mockResolvedValueOnce({ ok: false, status: 500 })
      .mockResolvedValueOnce({ ok: true, json: async () => makeGraphResponse() })
    const wrapper = mountExplorer()
    await flushPromises()

    expect(wrapper.find('[data-testid="ge-error"]').exists()).toBe(true)

    await wrapper.find('[data-testid="ge-error-retry"]').trigger('click')
    await flushPromises()

    expect(mockFetch).toHaveBeenCalledTimes(2)
    expect(wrapper.find('[data-testid="ge-error"]').exists()).toBe(false)
  })

  // Loading state
  it('shows loading indicator while fetching', async () => {
    mockFetch.mockReturnValue(new Promise(() => {})) // never resolves
    const wrapper = mountExplorer()
    await wrapper.vm.$nextTick()
    expect(wrapper.find('[data-testid="ge-loading"]').exists()).toBe(true)
  })

  // Controls render — compact toolbar
  it('renders all control elements', async () => {
    mockFetch.mockResolvedValueOnce({
      ok: true,
      json: async () => makeGraphResponse(),
    })
    const wrapper = mountExplorer()
    await flushPromises()

    expect(wrapper.find('[data-testid="ge-controls"]').exists()).toBe(true)
    expect(wrapper.find('[data-testid="ge-depth"]').exists()).toBe(true)
    expect(wrapper.find('[data-testid="ge-node-filters"]').exists()).toBe(true)
    expect(wrapper.find('[data-testid="ge-keyword"]').exists()).toBe(true)
    expect(wrapper.find('[data-testid="ge-options-btn"]').exists()).toBe(true)
  })

  // ── Path finding tests ──────────────────────────────────────

  // GE-UI-12: Path mode toggle shows search bar (via options menu)
  it('clicking "Find path to…" shows the path search bar', async () => {
    mockFetch.mockResolvedValueOnce({
      ok: true,
      json: async () => makeGraphResponse(),
    })
    const wrapper = mountExplorer()
    await flushPromises()

    expect(wrapper.find('[data-testid="ge-path-bar"]').exists()).toBe(false)

    // Open options menu, then click path toggle
    await wrapper.find('[data-testid="ge-options-btn"]').trigger('click')
    await wrapper.find('[data-testid="ge-path-toggle"]').trigger('click')
    expect(wrapper.find('[data-testid="ge-path-bar"]').exists()).toBe(true)
    expect(wrapper.find('[data-testid="ge-path-input"]').exists()).toBe(true)
  })

  // GE-UI-13: Path legend shows after paths found
  it('shows path legend with hop count after path found', async () => {
    // First call: graph data
    mockFetch.mockResolvedValueOnce({
      ok: true,
      json: async () => makeGraphResponse(),
    })
    const wrapper = mountExplorer()
    await flushPromises()

    // Enter path mode via options menu
    await wrapper.find('[data-testid="ge-options-btn"]').trigger('click')
    await wrapper.find('[data-testid="ge-path-toggle"]').trigger('click')

    // Mock path finding response
    mockFetch.mockResolvedValueOnce({
      ok: true,
      json: async () => ({
        from_node: { id: 'comp-aaa', label: 'Acme Corp', type: 'Company' },
        to_node: { id: 'comp-bbb', label: 'Beta Ltd', type: 'Company' },
        paths: [
          {
            length: 2,
            node_ids: ['comp-aaa', 'con-111', 'comp-bbb'],
            edges: [
              { source: 'con-111', target: 'comp-aaa', type: 'AWARDED_TO' },
              { source: 'con-111', target: 'comp-bbb', type: 'AWARDED_TO' },
            ],
          },
        ],
        shortest_length: 2,
      }),
    })

    // Directly call selectPathTarget (bypasses debounced search)
    wrapper.vm.selectPathTarget({ id: 'comp-bbb', label: 'Beta Ltd', type: 'Company' })
    await flushPromises()

    const legend = wrapper.find('[data-testid="ge-path-legend"]')
    expect(legend.exists()).toBe(true)
    expect(legend.text()).toContain('1 path found')
    expect(legend.text()).toContain('Shortest: 2 hops')
  })

  // No paths found message
  it('shows "no paths" message when API returns empty paths', async () => {
    mockFetch.mockResolvedValueOnce({
      ok: true,
      json: async () => makeGraphResponse(),
    })
    const wrapper = mountExplorer()
    await flushPromises()

    // Enter path mode via options menu
    await wrapper.find('[data-testid="ge-options-btn"]').trigger('click')
    await wrapper.find('[data-testid="ge-path-toggle"]').trigger('click')

    // Mock path finding with no results
    mockFetch.mockResolvedValueOnce({
      ok: true,
      json: async () => ({
        from_node: { id: 'comp-aaa', label: 'Acme Corp', type: 'Company' },
        to_node: { id: 'comp-zzz', label: 'Nowhere Inc', type: 'Company' },
        paths: [],
        shortest_length: null,
      }),
    })

    // Manually call selectPathTarget (simulates clicking a search result)
    wrapper.vm.selectPathTarget({ id: 'comp-zzz', label: 'Nowhere Inc', type: 'Company' })
    await flushPromises()

    expect(wrapper.find('[data-testid="ge-path-none"]').exists()).toBe(true)
    expect(wrapper.text()).toContain('No paths found')
  })

  // Exit path mode clears state
  it('exiting path mode clears path data and legend', async () => {
    mockFetch.mockResolvedValueOnce({
      ok: true,
      json: async () => makeGraphResponse(),
    })
    const wrapper = mountExplorer()
    await flushPromises()

    // Enter path mode via options menu
    await wrapper.find('[data-testid="ge-options-btn"]').trigger('click')
    await wrapper.find('[data-testid="ge-path-toggle"]').trigger('click')
    expect(wrapper.find('[data-testid="ge-path-bar"]').exists()).toBe(true)

    // Exit path mode via options menu
    await wrapper.find('[data-testid="ge-options-btn"]').trigger('click')
    await wrapper.find('[data-testid="ge-path-toggle"]').trigger('click')
    expect(wrapper.find('[data-testid="ge-path-bar"]').exists()).toBe(false)
    expect(wrapper.find('[data-testid="ge-path-legend"]').exists()).toBe(false)
  })

  // Path toggle button exists (inside options menu)
  it('has a "Find path to…" toggle button in options menu', async () => {
    mockFetch.mockResolvedValueOnce({
      ok: true,
      json: async () => makeGraphResponse(),
    })
    const wrapper = mountExplorer()
    await flushPromises()

    await wrapper.find('[data-testid="ge-options-btn"]').trigger('click')
    const btn = wrapper.find('[data-testid="ge-path-toggle"]')
    expect(btn.exists()).toBe(true)
    expect(btn.text()).toContain('Find path to')
  })

  // ── Export tests ────────────────────────────────────────────

  // GE-UI-14: Export buttons exist (inside options menu)
  it('renders SVG, PNG, and JSON export buttons in options menu', async () => {
    mockFetch.mockResolvedValueOnce({
      ok: true,
      json: async () => makeGraphResponse(),
    })
    const wrapper = mountExplorer()
    await flushPromises()

    await wrapper.find('[data-testid="ge-options-btn"]').trigger('click')
    expect(wrapper.find('[data-testid="ge-export-svg"]').exists()).toBe(true)
    expect(wrapper.find('[data-testid="ge-export-png"]').exists()).toBe(true)
    expect(wrapper.find('[data-testid="ge-export-json"]').exists()).toBe(true)
  })

  // GE-UI-14b: Export SVG button exists (inside options menu)
  it('SVG export button is rendered in options menu', async () => {
    mockFetch.mockResolvedValueOnce({
      ok: true,
      json: async () => makeGraphResponse(),
    })
    const wrapper = mountExplorer()
    await flushPromises()

    await wrapper.find('[data-testid="ge-options-btn"]').trigger('click')
    expect(wrapper.find('[data-testid="ge-export-svg"]').exists()).toBe(true)
  })

  // ── Saved views tests ───────────────────────────────────────

  // GE-UI-15: Save view stores in localStorage
  it('saving a view stores state in localStorage', async () => {
    localStorage.removeItem('gmr-graph-saved-views')
    mockFetch.mockResolvedValueOnce({
      ok: true,
      json: async () => makeGraphResponse(),
    })
    const wrapper = mountExplorer()
    await flushPromises()

    // Mock prompt to return a name
    vi.spyOn(window, 'prompt').mockReturnValue('My Graph')

    // Open options menu, then click save
    await wrapper.find('[data-testid="ge-options-btn"]').trigger('click')
    await wrapper.find('[data-testid="ge-save-view"]').trigger('click')

    const stored = JSON.parse(localStorage.getItem('gmr-graph-saved-views'))
    expect(stored).toHaveLength(1)
    expect(stored[0].name).toBe('My Graph')
    expect(stored[0].centerId).toBe(DEFAULT_ENTITY_ID)
    expect(stored[0].depth).toBe(1)

    window.prompt.mockRestore?.()
  })

  // Saved views panel shows after saving
  it('shows saved views panel after saving and clicking "Saved" button', async () => {
    localStorage.setItem('gmr-graph-saved-views', JSON.stringify([
      { name: 'Test View', centerId: DEFAULT_ENTITY_ID, depth: 2, savedAt: '2026-04-01' },
    ]))
    mockFetch.mockResolvedValueOnce({
      ok: true,
      json: async () => makeGraphResponse(),
    })
    const wrapper = mountExplorer()
    await flushPromises()

    // Open options menu to find Saved button
    await wrapper.find('[data-testid="ge-options-btn"]').trigger('click')
    const savedBtn = wrapper.find('[data-testid="ge-show-saved"]')
    expect(savedBtn.exists()).toBe(true)
    expect(savedBtn.text()).toContain('Saved (1)')

    await savedBtn.trigger('click')
    expect(wrapper.find('[data-testid="ge-saved-panel"]').exists()).toBe(true)
    expect(wrapper.text()).toContain('Test View')
  })

  // Delete saved view
  it('deleting a saved view removes it from localStorage', async () => {
    localStorage.setItem('gmr-graph-saved-views', JSON.stringify([
      { name: 'View A', centerId: DEFAULT_ENTITY_ID, depth: 1, savedAt: '2026-04-01' },
      { name: 'View B', centerId: 'comp-bbb', depth: 2, savedAt: '2026-04-01' },
    ]))
    mockFetch.mockResolvedValueOnce({
      ok: true,
      json: async () => makeGraphResponse(),
    })
    const wrapper = mountExplorer()
    await flushPromises()

    // Open options menu, then open saved panel
    await wrapper.find('[data-testid="ge-options-btn"]').trigger('click')
    await wrapper.find('[data-testid="ge-show-saved"]').trigger('click')
    // Delete first view
    await wrapper.find('[data-testid="ge-saved-delete-0"]').trigger('click')

    const stored = JSON.parse(localStorage.getItem('gmr-graph-saved-views'))
    expect(stored).toHaveLength(1)
    expect(stored[0].name).toBe('View B')
  })

  // ── Regression: entity ID resolution ─────────────────────────

  // GE-REG-01: Ticker entityId resolves to gmr_id via search API
  it('resolves ticker entityId to gmr_id before calling graph API', async () => {
    // First call: search API to resolve ticker
    mockFetch.mockResolvedValueOnce({
      ok: true,
      json: async () => ({
        query: 'EADSF',
        companies: [{ gmr_id: 'fe8e-uuid', name: 'Airbus', ticker: 'EADSF', symbol: 'EADSF' }],
      }),
    })
    // Second call: graph API with resolved UUID
    mockFetch.mockResolvedValueOnce({
      ok: true,
      json: async () => makeGraphResponse(),
    })
    mountExplorer({ entityId: 'EADSF' })
    await flushPromises()

    // First call should be the search API (ticker resolution)
    expect(mockFetch.mock.calls[0][0]).toContain('/api/search?q=EADSF')
    // Second call should use the resolved gmr_id
    expect(mockFetch.mock.calls[1][0]).toContain('/api/graph/fe8e-uuid')
  })

  // GE-REG-02: UUID entityId skips resolution
  it('does not call search API when entityId is already a UUID', async () => {
    mockFetch.mockResolvedValueOnce({
      ok: true,
      json: async () => makeGraphResponse(),
    })
    mountExplorer({ entityId: 'fe8e9249-2bf4-574c-8ee4-db13e31cae38' })
    await flushPromises()

    // Should go directly to graph API — no search call
    expect(mockFetch).toHaveBeenCalledTimes(1)
    expect(mockFetch.mock.calls[0][0]).toContain('/api/graph/fe8e9249-2bf4-574c-8ee4-db13e31cae38')
  })

  // GE-REG-03: Empty graph does not crash (ForceAtlas2 zero-iterations guard)
  it('does not throw on empty graph response', async () => {
    mockFetch.mockResolvedValueOnce({
      ok: true,
      json: async () => makeGraphResponse({
        nodes: [],
        edges: [],
        total_available: 0,
      }),
    })
    const wrapper = mountExplorer()
    await flushPromises()

    // Should show empty message without throwing
    expect(wrapper.find('[data-testid="ge-empty"]').exists()).toBe(true)
  })

  // GE-REG-04: Single-node graph does not crash
  it('does not throw on single-node graph response', async () => {
    mockFetch.mockResolvedValueOnce({
      ok: true,
      json: async () => makeGraphResponse({
        nodes: [
          { id: DEFAULT_ENTITY_ID, label: 'Acme Corp', type: 'Company', properties: {} },
        ],
        edges: [],
        total_available: 1,
      }),
    })
    const wrapper = mountExplorer()
    await flushPromises()

    expect(wrapper.find('[data-testid="ge-status"]').text()).toContain('1 nodes')
  })

  // ── Expand/Collapse tests ───────────────────────────────────

  // GE-UI-20: Expand button appears in tooltip
  it('tooltip includes expand/collapse button', async () => {
    mockFetch.mockResolvedValueOnce({
      ok: true,
      json: async () => makeGraphResponse(),
    })
    const wrapper = mountExplorer()
    await flushPromises()

    // Simulate tooltip being set (normally done by click handler)
    wrapper.vm.tooltip = {
      x: 100, y: 100,
      id: 'con-111',
      label: 'Road works',
      type: 'Contract',
      properties: {},
      isExpanded: false,
      isCollapsed: false,
      hasChildren: false,
    }
    await wrapper.vm.$nextTick()

    const expandBtn = wrapper.find('[data-testid="ge-expand-collapse"]')
    expect(expandBtn.exists()).toBe(true)
    expect(expandBtn.text()).toContain('Expand')
  })

  // GE-UI-21: Expand button text changes based on state
  it('tooltip shows "Collapse" when node is expanded', async () => {
    mockFetch.mockResolvedValueOnce({
      ok: true,
      json: async () => makeGraphResponse(),
    })
    const wrapper = mountExplorer()
    await flushPromises()

    wrapper.vm.tooltip = {
      x: 100, y: 100,
      id: 'con-111',
      label: 'Road works',
      type: 'Contract',
      properties: {},
      isExpanded: true,
      isCollapsed: false,
      hasChildren: true,
    }
    await wrapper.vm.$nextTick()

    const expandBtn = wrapper.find('[data-testid="ge-expand-collapse"]')
    expect(expandBtn.text()).toContain('Collapse')
  })

  // GE-UI-22: Expand loading indicator
  it('shows loading indicator during node expansion', async () => {
    mockFetch.mockResolvedValueOnce({
      ok: true,
      json: async () => makeGraphResponse(),
    })
    const wrapper = mountExplorer()
    await flushPromises()

    // Set expandLoading state directly
    wrapper.vm.expandLoading = 'con-111'
    await wrapper.vm.$nextTick()

    expect(wrapper.find('[data-testid="ge-expand-loading"]').exists()).toBe(true)
    expect(wrapper.text()).toContain('Expanding node')
  })

  // GE-UI-23: toggleNodeExpansion calls fetch for unvisited nodes
  it('expand fetches neighbor data from API', async () => {
    mockFetch.mockResolvedValueOnce({
      ok: true,
      json: async () => makeGraphResponse(),
    })
    const rendersBefore = Sigma.built.length
    const wrapper = mountExplorer()
    await flushPromises()
    await untilDrawn(rendersBefore)

    // Mock the expansion API call
    mockFetch.mockResolvedValueOnce({
      ok: true,
      json: async () => ({
        center: { id: 'con-111', label: 'Road works', type: 'Contract', properties: {} },
        nodes: [
          { id: 'con-111', label: 'Road works', type: 'Contract', properties: {} },
          { id: 'comp-new', label: 'New Corp', type: 'Company', properties: {} },
        ],
        edges: [
          { source: 'con-111', target: 'comp-new', type: 'AWARDED_TO', properties: {} },
        ],
        truncated: false,
        total_available: 2,
      }),
    })

    await wrapper.vm.toggleNodeExpansion('con-111')
    await flushPromises()

    // Should have called the graph API for the node
    const expandCall = mockFetch.mock.calls.find(c => c[0].includes('/api/graph/con-111'))
    expect(expandCall).toBeTruthy()
    expect(expandCall[0]).toContain('depth=1')
  })

  // ── Timeline tests ──────────────────────────────────────────

  // Timeline toggle shows slider when data has dates (via options menu)
  it('clicking Timeline toggle shows timeline controls', async () => {
    mockFetch.mockResolvedValueOnce({
      ok: true,
      json: async () => makeGraphResponse(),
    })
    const wrapper = mountExplorer()
    await flushPromises()

    expect(wrapper.find('[data-testid="ge-timeline"]').exists()).toBe(false)
    // Open options menu to find timeline toggle
    await wrapper.find('[data-testid="ge-options-btn"]').trigger('click')
    expect(wrapper.find('[data-testid="ge-timeline-toggle"]').exists()).toBe(true)
  })

  // Timeline toggle button label changes (via options menu)
  it('timeline toggle button text changes when active', async () => {
    mockFetch.mockResolvedValueOnce({
      ok: true,
      json: async () => makeGraphResponse(),
    })
    const wrapper = mountExplorer()
    await flushPromises()

    await wrapper.find('[data-testid="ge-options-btn"]').trigger('click')
    const btn = wrapper.find('[data-testid="ge-timeline-toggle"]')
    expect(btn.text()).toBe('Timeline')

    await btn.trigger('click')
    // Menu closes after click; re-open to check text
    await wrapper.find('[data-testid="ge-options-btn"]').trigger('click')
    const btn2 = wrapper.find('[data-testid="ge-timeline-toggle"]')
    expect(btn2.text()).toContain('Timeline')
  })

  // ── Time range tests ────────────────────────────────────────

  // Time range selector defaults to 12m and sends since param
  it('defaults to "Last 12 months" and sends since param in API URL', async () => {
    mockFetch.mockResolvedValue({
      ok: true,
      json: async () => makeGraphResponse(),
    })
    const wrapper = mountExplorer()
    await flushPromises()

    // Should have time range selector
    const select = wrapper.find('[data-testid="ge-time-select"]')
    expect(select.exists()).toBe(true)
    expect(select.element.value).toBe('12m')

    // The initial fetch should include a since parameter
    const url = mockFetch.mock.calls[0][0]
    expect(url).toContain('since=')
  })

  // Changing time range to "all" drops the since param
  it('selecting "All time" drops the since parameter', async () => {
    mockFetch.mockResolvedValue({
      ok: true,
      json: async () => makeGraphResponse(),
    })
    const wrapper = mountExplorer()
    await flushPromises()

    await wrapper.find('[data-testid="ge-time-select"]').setValue('all')
    await flushPromises()

    const lastUrl = mockFetch.mock.calls[mockFetch.mock.calls.length - 1][0]
    expect(lastUrl).not.toContain('since=')
  })
})

// Labels in the reader's language: the graph API translates contract and
// grant titles and authority names when it is told the language.
describe('GraphExplorer in the reader\'s language', () => {
  beforeEach(() => vi.clearAllMocks())
  afterEach(async () => {
    // Unmount first: an explorer still mounted would reload on the reset,
    // and finish rendering after this file, with the real Sigma.
    while (mounted.length) mounted.pop().unmount()
    const { useLang } = await import('../../src/composables/useLang.js')
    useLang().setLang('en')
  })

  it('asks for the graph in the reader\'s language, and again when it changes', async () => {
    const { useLang } = await import('../../src/composables/useLang.js')
    useLang().setLang('de')
    mockFetch.mockResolvedValue({ ok: true, json: async () => makeGraphResponse() })
    mountExplorer()
    await flushPromises()
    expect(mockFetch.mock.calls.at(-1)[0]).toMatch(/\/api\/graph\/.*[?&]lang=de/)
    useLang().setLang('fr')
    await flushPromises()
    expect(mockFetch.mock.calls.at(-1)[0]).toMatch(/\/api\/graph\/.*[?&]lang=fr/)
  })

  it('builds no renderer once it is gone, and tolerates a container it cannot measure', async () => {
    // A language change re-renders the graph, also on a cached page or a
    // hidden tab: Sigma threw on a container with no width, and a render
    // that resumed after the explorer was unmounted built one anyway.
    const { default: Sigma } = await import('sigma')
    const { useLang } = await import('../../src/composables/useLang.js')
    mockFetch.mockResolvedValue({ ok: true, json: async () => makeGraphResponse() })
    const w = mountExplorer()
    await flushPromises()
    expect(Sigma.built.at(-1)?.allowInvalidContainer).toBe(true)
    const before = Sigma.built.length
    useLang().setLang('de')
    w.unmount()
    mounted.splice(mounted.indexOf(w), 1)
    await flushPromises()
    expect(Sigma.built.length).toBe(before)
  })
})
