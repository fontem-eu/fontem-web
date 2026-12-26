import { describe, it, expect, vi, afterEach } from 'vitest'
import { mount as vueMount, flushPromises } from '@vue/test-utils'
import { createRouter, createMemoryHistory } from 'vue-router'
import { makeTestI18n } from './helpers/i18n.js'
import ContractsPanel from '../../src/components/ContractsPanel.vue'

// Mock fetch globally
const mockFetch = vi.fn()
vi.stubGlobal('fetch', mockFetch)

// The counterparty cell now renders a <RouterLink> when the row carries
// the linkable id (`authority_id` for company-view contracts,
// `contractor_gmr_id` for authority-view contracts). Install a memory
// router on every mount so those links resolve without a real DOM
// router.
function makeRouter() {
  return createRouter({
    history: createMemoryHistory(),
    routes: [
      { path: '/', component: { template: '<div />' } },
      { path: '/company/:id', component: { template: '<div data-testid="profile-stub" />' } },
      { path: '/authority/:id', component: { template: '<div data-testid="profile-stub" />' } },
      { path: '/contract/:noticeId', component: { template: '<div data-testid="contract-detail-stub" />' } },
    ],
  })
}

function mount(Component, opts = {}) {
  const router = makeRouter()
  return vueMount(Component, {
    ...opts,
    global: {
      ...(opts.global || {}),
      plugins: [...((opts.global && opts.global.plugins) || [makeTestI18n()]), router],
    },
  })
}

function makeContract(overrides = {}) {
  return {
    ted_notice_id: '123-2024',
    title: 'IT Services Contract',
    value_eur: 500000,
    award_date: '2024-06-15',
    cpv: '72000000 - IT services',
    procedure_type: 'open',
    ted_url: 'https://ted.europa.eu/en/notice/123-2024',
    authority: 'Ministry of Defence',
    authority_id: 'auth-min-def',
    authority_country: 'DE',
    ...overrides,
  }
}

function makeContractsResponse(overrides = {}) {
  return {
    gmr_id: 'abc-123',
    company_name: 'Test Corp',
    country: 'DE',
    total_contract_value_eur: 1000000,
    contract_count: 2,
    contracts: [
      makeContract(),
      makeContract({ ted_notice_id: '456-2024', title: 'Consulting', value_eur: 500000 }),
    ],
    ...overrides,
  }
}

function makeAuthorityResponse() {
  // Authority endpoint: `authority_name` at top-level; per-row contractor
  // fields instead of authority fields. ContractsPanel normalises the
  // top-level keys but leaves the row shape untouched.
  return {
    authority_id: 'auth-X',
    authority_name: 'Ministry of X',
    country: 'DE',
    contract_count: 1,
    total_spend_eur: 100000,
    contracts: [
      {
        ted_notice_id: '789-2024',
        title: 'Bus purchase',
        value_eur: 100000,
        award_date: '2024-04-21',
        cpv: '34000000',
        procedure_type: null,
        ted_url: null,
        contractor: 'BusCo Ltd.',
        contractor_country: 'DE',
        contractor_gmr_id: 'company-busco',
      },
    ],
  }
}

describe('ContractsPanel', () => {
  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('shows loading state initially', () => {
    mockFetch.mockReturnValue(new Promise(() => {})) // never resolves
    const wrapper = mount(ContractsPanel, { props: { symbol: 'TEST.DE' } })
    expect(wrapper.text()).toContain('Loading')
  })

  // Portugal's BASE contracts have no TED notice id: linked by contract_key,
  // and tagged so a reader can tell the register from TED.
  it('links a BASE contract by its contract_key and tags it', async () => {
    mockFetch.mockResolvedValueOnce({
      ok: true,
      json: async () => makeContractsResponse({
        contracts: [makeContract({ ted_notice_id: null, contract_key: 'base-pt:11486932',
          source: 'base-pt', title: 'Lavandaria' })],
      }),
    })
    const wrapper = mount(ContractsPanel, {
      props: { symbol: 'abc12345-1234-1234-1234-123456789abc' },
    })
    await flushPromises()
    const link = wrapper.findAll('a').find((a) => a.text() === 'Lavandaria')
    expect(link.attributes('href')).toBe('/contract/base-pt%3A11486932')
    expect(wrapper.find('[data-testid="contract-source-tag-base-pt:11486932"]').text()).toBe('BASE')
  })

  it('tags a French DECP contract with its own register', async () => {
    mockFetch.mockResolvedValueOnce({
      ok: true,
      json: async () => makeContractsResponse({
        contracts: [makeContract({ ted_notice_id: null, contract_key: 'decp-fr:1',
          source: 'decp-fr', title: 'Voirie' })],
      }),
    })
    const wrapper = mount(ContractsPanel, {
      props: { symbol: 'abc12345-1234-1234-1234-123456789abc' },
    })
    await flushPromises()
    const tag = wrapper.find('[data-testid="contract-source-tag-decp-fr:1"]')
    expect(tag.text()).toBe('DECP')
    expect(tag.attributes('title')).toContain('France')
  })

  it('shows contracts when API returns data (UUID symbol)', async () => {
    // UUID symbol — used directly as gmr_id, no ticker resolution needed
    mockFetch.mockResolvedValueOnce({
      ok: true,
      json: async () => makeContractsResponse(),
    })
    const wrapper = mount(ContractsPanel, {
      props: { symbol: 'abc12345-1234-1234-1234-123456789abc' },
    })
    await flushPromises()

    expect(wrapper.find('[data-testid="contracts-summary"]').exists()).toBe(true)
    expect(wrapper.find('[data-testid="contracts-table"]').exists()).toBe(true)
    expect(wrapper.text()).toContain('IT Services Contract')
    expect(wrapper.text()).toContain('2')  // contract count in summary
    expect(wrapper.text()).toContain('DE')  // country in summary
  })

  it('shows empty state when company has no contracts', async () => {
    // First call: resolve ticker → gmr_id
    mockFetch.mockResolvedValueOnce({
      ok: true,
      json: async () => ({ results: [{ gmr_id: 'gid-1' }] }),
    })
    // Second call: company contracts returns empty
    mockFetch.mockResolvedValueOnce({
      ok: true,
      json: async () => makeContractsResponse({ contract_count: 0, contracts: [] }),
    })
    // Third call: authority fallback also empty
    mockFetch.mockResolvedValueOnce({
      ok: true,
      json: async () => ({ authority_name: null, country: null, contract_count: 0, contracts: [] }),
    })
    const wrapper = mount(ContractsPanel, { props: { symbol: 'AAPL' } })
    await flushPromises()

    expect(wrapper.find('[data-testid="contracts-empty"]').exists()).toBe(true)
    expect(wrapper.text()).toContain('No EU public procurement data')
  })

  it('shows error state on API failure', async () => {
    mockFetch.mockRejectedValueOnce(new Error('Network error'))
    const wrapper = mount(ContractsPanel, {
      props: { symbol: 'abc12345-1234-1234-1234-123456789abc' },
    })
    await flushPromises()

    expect(wrapper.find('[data-testid="contracts-error"]').exists()).toBe(true)
  })

  it('shows empty state when ticker cannot be resolved', async () => {
    // Ticker search returns no results
    mockFetch.mockResolvedValueOnce({
      ok: true,
      json: async () => ({ results: [] }),
    })
    const wrapper = mount(ContractsPanel, { props: { symbol: 'UNKNOWN' } })
    await flushPromises()

    expect(wrapper.find('[data-testid="contracts-empty"]').exists()).toBe(true)
  })

  it('links each contract title to our detail page (not TED)', async () => {
    mockFetch.mockResolvedValueOnce({
      ok: true,
      json: async () => makeContractsResponse({
        contracts: [makeContract({ ted_notice_id: '123-2024' })],
      }),
    })
    const wrapper = mount(ContractsPanel, {
      props: { symbol: 'abc12345-1234-1234-1234-123456789abc' },
    })
    await flushPromises()
    const link = wrapper.find('[data-testid="contract-title-link-123-2024"]')
    expect(link.exists()).toBe(true)
    expect(link.attributes('href')).toBe('/contract/123-2024')
  })

  it('links the details column to our detail page', async () => {
    mockFetch.mockResolvedValueOnce({
      ok: true,
      json: async () => makeContractsResponse({
        contracts: [makeContract({ ted_notice_id: '123-2024' })],
      }),
    })
    const wrapper = mount(ContractsPanel, {
      props: { symbol: 'abc12345-1234-1234-1234-123456789abc' },
    })
    await flushPromises()
    const link = wrapper.find('[data-testid="contract-details-link-123-2024"]')
    expect(link.exists()).toBe(true)
    expect(link.attributes('href')).toBe('/contract/123-2024')
  })

  it('no longer links contracts straight out to TED', async () => {
    mockFetch.mockResolvedValueOnce({
      ok: true,
      json: async () => makeContractsResponse(),
    })
    const wrapper = mount(ContractsPanel, {
      props: { symbol: 'abc12345-1234-1234-1234-123456789abc' },
    })
    await flushPromises()
    // Contracts now route through our detail page; the outward TED link
    // lives there, not in the table.
    expect(wrapper.find('a[href*="ted.europa.eu"]').exists()).toBe(false)
    expect(wrapper.find('a[href*="/ted-link"]').exists()).toBe(false)
    expect(wrapper.find('[data-testid^="contract-ted-link-"]').exists()).toBe(false)
  })


  // Ordering by date or value is the API's job: it ranks the whole
  // contract list, and `limit` then returns the top of it. Sorting the
  // rows here could only reorder the page the API already picked — and
  // the old comparator, which substituted '' for a missing value,
  // produced a visibly shuffled list on any entity where most contracts
  // carry no value (81 of 100 on a real authority).
  const UUID = 'abc12345-1234-1234-1234-123456789abc'

  function urls() {
    return mockFetch.mock.calls.map(([u]) => u)
  }

  it('asks for the most recent contracts first', async () => {
    mockFetch.mockResolvedValueOnce({ ok: true, json: async () => makeContractsResponse() })
    mount(ContractsPanel, { props: { symbol: UUID } })
    await flushPromises()

    expect(urls()[0]).toContain('sort=recent')
  })

  it('renders the rows in the order the API returned them', async () => {
    mockFetch.mockResolvedValueOnce({
      ok: true,
      json: async () => makeContractsResponse({
        contracts: [
          makeContract({ ted_notice_id: 'newest', award_date: '2024-06-15', value_eur: 100 }),
          makeContract({ ted_notice_id: 'older', award_date: '2023-01-02', value_eur: 900 }),
        ],
      }),
    })
    const wrapper = mount(ContractsPanel, { props: { symbol: UUID } })
    await flushPromises()

    const rows = wrapper.findAll('tbody tr')
    expect(rows[0].text()).toContain('2024-06-15')
    expect(rows[1].text()).toContain('2023-01-02')
  })

  it('re-asks the API when the value column is clicked, largest first', async () => {
    mockFetch.mockResolvedValue({ ok: true, json: async () => makeContractsResponse() })
    const wrapper = mount(ContractsPanel, { props: { symbol: UUID } })
    await flushPromises()

    const valueHeader = wrapper.findAll('th.sortable button')[2]
    await valueHeader.trigger('click')
    await flushPromises()
    expect(urls().at(-1)).toContain('sort=value_desc')

    await valueHeader.trigger('click')
    await flushPromises()
    expect(urls().at(-1)).toContain('sort=value_asc')
  })

  it('re-asks the API when the date column is clicked, newest then oldest', async () => {
    mockFetch.mockResolvedValue({ ok: true, json: async () => makeContractsResponse() })
    const wrapper = mount(ContractsPanel, { props: { symbol: UUID } })
    await flushPromises()

    const dateHeader = wrapper.findAll('th.sortable button')[0]
    await dateHeader.trigger('click')       // already newest-first: flips to oldest
    await flushPromises()
    expect(urls().at(-1)).toContain('sort=oldest')

    await dateHeader.trigger('click')
    await flushPromises()
    expect(urls().at(-1)).toContain('sort=recent')
  })

  it('keeps sorting an authority list through the authority endpoint', async () => {
    mockFetch.mockResolvedValueOnce({
      ok: true,
      json: async () => makeContractsResponse({ contract_count: 0, contracts: [] }),
    })
    mockFetch.mockResolvedValue({ ok: true, json: async () => makeAuthorityResponse() })
    const wrapper = mount(ContractsPanel, { props: { symbol: UUID } })
    await flushPromises()

    await wrapper.findAll('th.sortable button')[2].trigger('click')
    await flushPromises()
    const last = urls().at(-1)
    expect(last).toContain('/api/authorities/')
    expect(last).toContain('sort=value_desc')
    // and it did not fall back to re-resolving the entity
    expect(last).not.toContain('/api/companies/')
  })

  it('sorts the columns the API cannot order, leaving blanks at the bottom', async () => {
    mockFetch.mockResolvedValueOnce({
      ok: true,
      json: async () => makeContractsResponse({
        contracts: [
          makeContract({ ted_notice_id: 'b', title: 'Beta' }),
          makeContract({ ted_notice_id: 'none', title: null }),
          makeContract({ ted_notice_id: 'a', title: 'Alpha' }),
        ],
      }),
    })
    const wrapper = mount(ContractsPanel, { props: { symbol: UUID } })
    await flushPromises()
    const before = mockFetch.mock.calls.length

    await wrapper.findAll('th.sortable button')[1].trigger('click')   // Title
    await flushPromises()

    const rows = wrapper.findAll('tbody tr')
    expect(rows[0].text()).toContain('Alpha')
    expect(rows[1].text()).toContain('Beta')
    // the title-less row sits at the bottom, not among the named ones
    expect(rows[2].attributes('data-testid')).toBe('contract-row-none')
    // no request: the API has no ordering for this column
    expect(mockFetch.mock.calls.length).toBe(before)
  })

  // Regression: authority contracts should load via authority endpoint
  it('loads contracts for an authority when company endpoint returns empty', async () => {
    // UUID symbol — company endpoint returns 0 contracts
    mockFetch.mockResolvedValueOnce({
      ok: true,
      json: async () => makeContractsResponse({ contract_count: 0, contracts: [] }),
    })
    // Authority endpoint returns contracts
    mockFetch.mockResolvedValueOnce({
      ok: true,
      json: async () => ({
        authority_id: 'auth-123',
        authority_name: 'Metro Mondego, S. A.',
        country: 'PRT',
        contract_count: 3,
        total_spend_eur: 1500000,
        contracts: [
          makeContract({ title: 'Bus purchase', value_eur: 1000000 }),
          makeContract({ ted_notice_id: '456', title: 'Consulting', value_eur: 300000 }),
          makeContract({ ted_notice_id: '789', title: 'Maintenance', value_eur: 200000 }),
        ],
      }),
    })
    const wrapper = mount(ContractsPanel, {
      props: { symbol: 'abc12345-1234-1234-1234-123456789abc' },
    })
    await flushPromises()

    expect(wrapper.find('[data-testid="contracts-empty"]').exists()).toBe(false)
    expect(wrapper.text()).toContain('Bus purchase')
    expect(wrapper.text()).toContain('3') // contract count
  })

  // ── Counterparty cell: profile links ──────────────────────────
  // Inside a company profile, each contract row's awarding authority
  // should link to that authority's profile page. Inside an authority
  // profile, each row's contractor should link to that company's
  // profile page. Without these the user has no way to dig into the
  // other side of any contract.

  it('links each authority cell to /authority/<authority_id> in company view', async () => {
    mockFetch.mockResolvedValueOnce({
      ok: true,
      json: async () => makeContractsResponse({
        contracts: [
          makeContract({ ted_notice_id: 'r1', authority: 'Ministry of X', authority_id: 'auth-x' }),
          makeContract({ ted_notice_id: 'r2', authority: 'City of Y',     authority_id: 'auth-y' }),
        ],
      }),
    })
    const wrapper = mount(ContractsPanel, {
      props: { symbol: 'abc12345-1234-1234-1234-123456789abc' },
    })
    await flushPromises()

    const linkX = wrapper.find('[data-testid="contract-counterparty-link-r1"]')
    const linkY = wrapper.find('[data-testid="contract-counterparty-link-r2"]')
    expect(linkX.exists()).toBe(true)
    expect(linkX.attributes('href')).toBe('/authority/auth-x')
    expect(linkX.text()).toContain('Ministry of X')
    expect(linkY.attributes('href')).toBe('/authority/auth-y')
  })

  it('links each contractor cell to /company/<contractor_gmr_id> in authority view', async () => {
    // Company endpoint returns 0 → falls back to authority endpoint.
    mockFetch.mockResolvedValueOnce({
      ok: true,
      json: async () => makeContractsResponse({ contract_count: 0, contracts: [] }),
    })
    mockFetch.mockResolvedValueOnce({
      ok: true,
      json: async () => makeAuthorityResponse(),
    })
    const wrapper = mount(ContractsPanel, {
      props: { symbol: 'abc12345-1234-1234-1234-123456789abc' },
    })
    await flushPromises()

    const link = wrapper.find('[data-testid="contract-counterparty-link-789-2024"]')
    expect(link.exists()).toBe(true)
    expect(link.attributes('href')).toBe('/company/company-busco')
    expect(link.text()).toContain('BusCo Ltd.')
  })

  it('relabels the counterparty column from "Authority" to "Contractor" when rendering an authority profile', async () => {
    mockFetch.mockResolvedValueOnce({
      ok: true,
      json: async () => makeContractsResponse({ contract_count: 0, contracts: [] }),
    })
    mockFetch.mockResolvedValueOnce({
      ok: true,
      json: async () => makeAuthorityResponse(),
    })
    const wrapper = mount(ContractsPanel, {
      props: { symbol: 'abc12345-1234-1234-1234-123456789abc' },
    })
    await flushPromises()

    const headers = wrapper.findAll('thead th').map((th) => th.text())
    expect(headers.some((h) => h.startsWith('Contractor'))).toBe(true)
    expect(headers.some((h) => h.startsWith('Authority'))).toBe(false)
  })

  // ── entityKind prop (batch-5 item 4) ──────────────────────────
  // When the parent already knows the entity is an authority, the
  // counterparty header should say "Contractor" even before contracts
  // load (or in races where row-shape detection hasn't kicked in yet).
  // Symmetrically, an explicit 'company' prop pins the header to
  // "Authority" even if some row happens to carry contractor_gmr_id.

  it('renders Contractor header immediately when entityKind="authority" is passed', async () => {
    mockFetch.mockResolvedValueOnce({
      ok: true,
      json: async () => makeAuthorityResponse(),
    })
    const wrapper = mount(ContractsPanel, {
      props: { symbol: 'abc12345-1234-1234-1234-123456789abc', entityKind: 'authority' },
    })
    await flushPromises()
    const headers = wrapper.findAll('thead th').map((th) => th.text())
    expect(headers.some((h) => h.startsWith('Contractor'))).toBe(true)
    expect(headers.some((h) => h.startsWith('Authority'))).toBe(false)
  })

  it('renders Authority header when entityKind="company" pins it, even if a row has contractor_gmr_id', async () => {
    // Synthetic row that mixes shapes — should never happen in
    // production but proves the prop wins over the row-shape sniff.
    mockFetch.mockResolvedValueOnce({
      ok: true,
      json: async () => makeContractsResponse({
        contracts: [
          { ...makeContract({ ted_notice_id: 'r1' }), contractor_gmr_id: 'co-x' },
        ],
      }),
    })
    const wrapper = mount(ContractsPanel, {
      props: { symbol: 'abc12345-1234-1234-1234-123456789abc', entityKind: 'company' },
    })
    await flushPromises()
    const headers = wrapper.findAll('thead th').map((th) => th.text())
    expect(headers.some((h) => h.startsWith('Authority'))).toBe(true)
    expect(headers.some((h) => h.startsWith('Contractor'))).toBe(false)
  })

  // The kind, when known, decides the one endpoint asked. An authority
  // page used to ask the company endpoint first and get nothing back.
  it('asks only the authority endpoint when entityKind="authority"', async () => {
    mockFetch.mockResolvedValueOnce({ ok: true, json: async () => makeAuthorityResponse() })
    mount(ContractsPanel, {
      props: { symbol: 'abc12345-1234-1234-1234-123456789abc', entityKind: 'authority' },
    })
    await flushPromises()
    const urls = mockFetch.mock.calls.map(([u]) => String(u))
    expect(urls).toHaveLength(1)
    expect(urls[0]).toContain('/api/authorities/abc12345-1234-1234-1234-123456789abc/contracts')
  })

  it('asks only the company endpoint when entityKind="company", even with no contracts', async () => {
    mockFetch.mockResolvedValueOnce({
      ok: true,
      json: async () => makeContractsResponse({ contract_count: 0, contracts: [] }),
    })
    const wrapper = mount(ContractsPanel, {
      props: { symbol: 'abc12345-1234-1234-1234-123456789abc', entityKind: 'company' },
    })
    await flushPromises()
    const urls = mockFetch.mock.calls.map(([u]) => String(u))
    expect(urls).toHaveLength(1)
    expect(urls[0]).toContain('/api/companies/abc12345-1234-1234-1234-123456789abc/contracts')
    expect(wrapper.text()).not.toContain('Contractor')
  })

  it('without an entityKind prop, falls back to row-shape detection (unchanged)', async () => {
    mockFetch.mockResolvedValueOnce({
      ok: true,
      json: async () => makeContractsResponse({ contract_count: 0, contracts: [] }),
    })
    mockFetch.mockResolvedValueOnce({
      ok: true,
      json: async () => makeAuthorityResponse(),
    })
    const wrapper = mount(ContractsPanel, {
      props: { symbol: 'abc12345-1234-1234-1234-123456789abc' },  // no entityKind
    })
    await flushPromises()
    const headers = wrapper.findAll('thead th').map((th) => th.text())
    expect(headers.some((h) => h.startsWith('Contractor'))).toBe(true)
  })

  it('falls back to plain text when the row carries no linkable id', async () => {
    // Pre-rename rows (no authority_id, no contractor_gmr_id) must
    // still render — without a link, but without breaking the column.
    mockFetch.mockResolvedValueOnce({
      ok: true,
      json: async () => makeContractsResponse({
        contracts: [
          { ...makeContract({ ted_notice_id: 'r1' }), authority_id: null },
        ],
      }),
    })
    const wrapper = mount(ContractsPanel, {
      props: { symbol: 'abc12345-1234-1234-1234-123456789abc' },
    })
    await flushPromises()

    expect(wrapper.find('[data-testid="contract-counterparty-link-r1"]').exists()).toBe(false)
    expect(wrapper.text()).toContain('Ministry of Defence')
  })
})

/**
 * Data-backlog Part 5, C2: on an authority profile a contract whose only
 * supplier the cleaning stage withheld now reaches the list (the totals
 * always counted it) with `contractor: null` and a `supplier_withheld_count`.
 * The counterparty cell says the supplier was not disclosed in the notice
 * rather than showing a dash that reads as "no supplier field at all".
 */
describe('ContractsPanel — supplier not disclosed in the notice', () => {
  function authorityRow(overrides = {}) {
    return {
      ted_notice_id: '184512-2013', title: 'Servizi', value_eur: 12000,
      award_date: '2013-06-05', cpv: '85100000', procedure_type: 'open', ted_url: null,
      contractor: null, contractor_country: null, contractor_gmr_id: null,
      supplier_withheld_count: 1,
      ...overrides,
    }
  }

  async function mountAuthority(rows) {
    // entityKind 'authority': only the authority endpoint is asked.
    mockFetch.mockResolvedValueOnce({
      ok: true,
      json: async () => ({
        authority_id: 'auth-1', authority_name: 'ASS 3 Alto Friuli', country: 'ITA',
        contract_count: rows.length, total_spend_eur: 12000, contracts: rows,
      }),
    })
    const wrapper = mount(ContractsPanel, {
      props: { symbol: 'abc12345-1234-1234-1234-123456789abc', entityKind: 'authority' },
    })
    await flushPromises()
    return wrapper
  }

  it('labels the counterparty cell, with no link, in the table and the card', async () => {
    const wrapper = await mountAuthority([authorityRow()])
    const cell = wrapper.find('[data-testid="contract-counterparty-withheld-184512-2013"]')
    expect(cell.exists()).toBe(true)
    expect(cell.text()).toBe('Supplier not disclosed in the notice')
    expect(cell.attributes('title')).toContain('instead of a company name')
    expect(wrapper.find('[data-testid="contract-counterparty-link-184512-2013"]').exists()).toBe(false)
    const card = wrapper.find('[data-testid="contract-card-counterparty-withheld-184512-2013"]')
    expect(card.exists()).toBe(true)
    expect(card.text()).toBe('Supplier not disclosed in the notice')
  })

  it('still links the rows whose supplier was named', async () => {
    const wrapper = await mountAuthority([
      authorityRow(),
      authorityRow({ ted_notice_id: '2-2026', contractor: 'Acme S.p.A.', contractor_gmr_id: 'g1',
        contractor_country: 'ITA', supplier_withheld_count: 0 }),
    ])
    expect(wrapper.find('[data-testid="contract-counterparty-link-2-2026"]').text()).toBe('Acme S.p.A.')
    expect(wrapper.find('[data-testid="contract-counterparty-withheld-2-2026"]').exists()).toBe(false)
  })

  it('shows a dash when nothing was withheld either', async () => {
    // A supplier-less row from before the cleaning stage: no count, no
    // claim about disclosure.
    const wrapper = await mountAuthority([authorityRow({ supplier_withheld_count: 0 })])
    expect(wrapper.find('[data-testid="contract-counterparty-withheld-184512-2013"]').exists()).toBe(false)
    expect(wrapper.find('[data-testid="contracts-table"]').text()).toContain('—')
    expect(wrapper.text()).not.toContain('Supplier not disclosed')
  })

  it('never relabels the authority cell of a company profile', async () => {
    mockFetch.mockResolvedValueOnce({
      ok: true,
      json: async () => makeContractsResponse({
        contracts: [{ ...makeContract({ ted_notice_id: 'r1' }), supplier_withheld_count: 1 }],
      }),
    })
    const wrapper = mount(ContractsPanel, {
      props: { symbol: 'abc12345-1234-1234-1234-123456789abc', entityKind: 'company' },
    })
    await flushPromises()
    expect(wrapper.find('[data-testid="contract-counterparty-link-r1"]').text()).toBe('Ministry of Defence')
    expect(wrapper.text()).not.toContain('Supplier not disclosed')
  })
})

/**
 * Regression: the title cell rendered `<RouterLink to="/contract/${c.ted_notice_id}">`
 * unconditionally. Most contracts still have no ted_notice_id (data-backlog
 * item 25, ~94% NULL) — for Siemens AG in testing it was 19 of 19 — so every
 * one of those rows was a link to `/contract/null`, and clicking it landed the
 * user on a dead page. The row :key was the same field, so all unlinked rows
 * also collided on the key `null`.
 */
describe('ContractsPanel — contracts with no TED notice id', () => {
  afterEach(() => { vi.clearAllMocks() })

  // UUID symbol so the panel uses it directly as the gmr_id; a
  // non-UUID triggers a ticker-resolution fetch first and the mock
  // would answer that call with the contracts payload.
  const UUID = 'abc12345-1234-1234-1234-123456789abc'

  async function mountWith(contracts) {
    mockFetch.mockResolvedValueOnce({
      ok: true,
      json: async () => makeContractsResponse({ contracts, contract_count: contracts.length }),
    })
    const w = mount(ContractsPanel, { props: { symbol: UUID, entityKind: 'company' } })
    await flushPromises()
    return w
  }

  it('renders the title as plain text, not a dead link', async () => {
    const w = await mountWith([makeContract({ ted_notice_id: null, title: 'Unlinkable job' })])
    expect(w.find('[data-testid="contract-title-unlinked"]').text()).toBe('Unlinkable job')
    expect(w.find('[data-testid="contract-title-link-null"]').exists()).toBe(false)
  })

  it('never emits an href pointing at a null contract', async () => {
    const w = await mountWith([
      makeContract({ ted_notice_id: null, title: 'A' }),
      makeContract({ ted_notice_id: null, title: 'B' }),
      makeContract({ ted_notice_id: '789-2024', title: 'C' }),
    ])
    // Assert on hrefs, not raw html(): Vue keeps template comments in
    // dev builds, so a substring check also matches the explanatory
    // comment in the component that names the bug.
    // Both the table and the mobile card list render (CSS hides one), so
    // each linkable row contributes several hrefs. Assert the property,
    // not the count: every contract href points at a real notice.
    const hrefs = w.findAll('a').map((a) => a.attributes('href')).filter(Boolean)
    const contractHrefs = hrefs.filter((h) => h.includes('/contract/'))
    expect(contractHrefs.length).toBeGreaterThan(0)
    expect(contractHrefs.every((h) => h === '/contract/789-2024')).toBe(true)
  })

  it('still links the rows that do have an id', async () => {
    const w = await mountWith([
      makeContract({ ted_notice_id: null, title: 'A' }),
      makeContract({ ted_notice_id: '789-2024', title: 'C' }),
    ])
    const link = w.find('[data-testid="contract-title-link-789-2024"]')
    expect(link.exists()).toBe(true)
    expect(link.attributes('href')).toBe('/contract/789-2024')
  })

  it('gives unlinked rows distinct keys instead of all sharing null', async () => {
    const w = await mountWith([
      makeContract({ ted_notice_id: null, title: 'A' }),
      makeContract({ ted_notice_id: null, title: 'B' }),
      makeContract({ ted_notice_id: null, title: 'C' }),
    ])
    // All three must survive rendering; a shared :key silently drops rows.
    expect(w.findAll('[data-testid="contract-title-unlinked"]')).toHaveLength(3)
    const ids = w.findAll('tbody tr').map((r) => r.attributes('data-testid'))
    expect(new Set(ids).size).toBe(ids.length)
  })
})


/**
 * `is_framework` on a list row marks a notice that belongs to a framework
 * procedure — 152,758 of them in production. The tag says "part of" and
 * is not a link: the framework's own notice is usually a call for
 * competition this platform does not ingest, so there is nothing to click.
 */
describe('ContractsPanel — rows that are part of a framework agreement', () => {
  afterEach(() => { vi.clearAllMocks() })

  async function mountRows(rows) {
    mockFetch.mockResolvedValueOnce({
      ok: true,
      json: async () => makeContractsResponse({ contract_count: rows.length, contracts: rows }),
    })
    const wrapper = mount(ContractsPanel, {
      props: { symbol: 'abc12345-1234-1234-1234-123456789abc', entityKind: 'company' },
    })
    await flushPromises()
    return wrapper
  }

  it('tags the row in the table and in the card, unlinked', async () => {
    const wrapper = await mountRows([makeContract({ ted_notice_id: '761784-2024', is_framework: true })])
    const tag = wrapper.find('[data-testid="contract-framework-tag-761784-2024"]')
    expect(tag.exists()).toBe(true)
    expect(tag.text()).toBe('Part of a framework agreement')
    expect(tag.element.tagName).toBe('SPAN')
    expect(tag.attributes('title')).toContain('framework procedure')
    expect(wrapper.find('[data-testid="contract-card-framework-tag-761784-2024"]').text())
      .toBe('Part of a framework agreement')
  })

  it('leaves a row the flag says nothing about untagged', async () => {
    const wrapper = await mountRows([
      makeContract({ ted_notice_id: '761784-2024', is_framework: true }),
      makeContract({ ted_notice_id: '156-2025' }),
    ])
    expect(wrapper.find('[data-testid="contract-framework-tag-761784-2024"]').exists()).toBe(true)
    expect(wrapper.find('[data-testid="contract-framework-tag-156-2025"]').exists()).toBe(false)
  })

  it('falls back to the row index for a row with no notice id, like the other tags', async () => {
    const wrapper = await mountRows([makeContract({ ted_notice_id: null, is_framework: true })])
    expect(wrapper.find('[data-testid="contract-framework-tag-0"]').exists()).toBe(true)
  })

  it('offers a translated buyer\'s published name on hover, as titles do', async () => {
    mockFetch.mockResolvedValueOnce({
      ok: true,
      json: async () => makeContractsResponse({ contracts: [makeContract({
        authority: 'Straßen- und Autobahndirektion',
        authority_original: 'Ředitelství silnic a dálnic',
      }), makeContract({ ted_notice_id: '456-2024' })] }),
    })
    const wrapper = mount(ContractsPanel, { props: { symbol: 'abc12345-1234-1234-1234-123456789abc' } })
    await flushPromises()
    const translated = wrapper.find('[data-testid="contract-counterparty-link-123-2024"]')
    expect(translated.text()).toBe('Straßen- und Autobahndirektion')
    expect(translated.attributes('title')).toContain('Ředitelství silnic a dálnic')
    expect(wrapper.find('[data-testid="contract-counterparty-link-456-2024"]').attributes('title'))
      .toBeUndefined()
  })
})

describe('ContractsPanel — a short list, longer on request', () => {
  afterEach(() => { mockFetch.mockReset() })

  const rows = (n) => Array.from({ length: n }, (_, i) => makeContract({ ted_notice_id: `${i + 1}-2024` }))

  async function mountRows(list) {
    mockFetch.mockResolvedValueOnce({
      ok: true,
      json: async () => makeContractsResponse({ contract_count: list.length, contracts: list }),
    })
    const wrapper = mount(ContractsPanel, {
      props: { symbol: 'abc12345-1234-1234-1234-123456789abc', entityKind: 'company' },
    })
    await flushPromises()
    return wrapper
  }

  it('opens on the first ten rows, in the table and in the cards', async () => {
    const wrapper = await mountRows(rows(45))
    expect(wrapper.findAll('[data-testid^="contract-row-"]')).toHaveLength(10)
    expect(wrapper.findAll('[data-testid^="contract-card-"][class="contract-card"]')).toHaveLength(10)
    expect(wrapper.find('[data-testid="contract-row-10-2024"]').exists()).toBe(true)
    expect(wrapper.find('[data-testid="contract-row-11-2024"]').exists()).toBe(false)
    expect(wrapper.get('[data-testid="contracts-show-more"]').text()).toBe('Show more (10 of 45)')
  })

  it('shows twenty more per press and goes once every row is out', async () => {
    const wrapper = await mountRows(rows(45))
    await wrapper.get('[data-testid="contracts-show-more"]').trigger('click')
    expect(wrapper.findAll('[data-testid^="contract-row-"]')).toHaveLength(30)
    expect(wrapper.get('[data-testid="contracts-show-more"]').text()).toBe('Show more (30 of 45)')
    await wrapper.get('[data-testid="contracts-show-more"]').trigger('click')
    expect(wrapper.findAll('[data-testid^="contract-row-"]')).toHaveLength(45)
    expect(wrapper.find('[data-testid="contracts-show-more"]').exists()).toBe(false)
  })

  it('offers nothing more when ten rows or fewer came back', async () => {
    const wrapper = await mountRows(rows(10))
    expect(wrapper.findAll('[data-testid^="contract-row-"]')).toHaveLength(10)
    expect(wrapper.find('[data-testid="contracts-show-more"]').exists()).toBe(false)
  })
})
