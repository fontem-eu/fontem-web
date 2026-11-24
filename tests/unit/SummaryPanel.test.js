/**
 * SummaryPanel — unit tests
 * =========================
 * Tests for the price-chart summary panel, including tooltip/hover behaviour.
 * D3 and ResizeObserver are mocked so tests run in jsdom without real layout.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { mount, flushPromises } from '@vue/test-utils'
import * as d3 from 'd3'
import SummaryPanel from '../../src/components/SummaryPanel.vue'

// ---------------------------------------------------------------------------
// Mock: d3
// ---------------------------------------------------------------------------

vi.mock('d3', () => {
  // A chainable stub — every method returns itself so chains don't throw.
  const chainable = {}
  ;[
    'select', 'selectAll', 'append', 'attr', 'call', 'remove',
    'data', 'join', 'text', 'style',
  ].forEach((m) => { chainable[m] = vi.fn(() => chainable) })
  // node() returns null in tests; the component guards with `if (_crosshairEl)`.
  chainable.node = vi.fn(() => null)

  const scaleFn = () => {
    const fn = (v) => (v instanceof Date ? v.getTime() : (v ?? 0))
    fn.domain  = () => fn
    fn.range   = () => fn
    fn.nice    = () => fn
    fn.ticks   = () => []
    fn.invert  = (px) => new Date(typeof px === 'number' ? px : 0)
    return fn
  }

  const axisFn = () => {
    const fn = () => {}
    fn.ticks      = () => fn
    fn.tickFormat = () => fn
    fn.tickSize   = () => fn
    return fn
  }

  return {
    select:      vi.fn(() => chainable),
    scaleTime:   vi.fn(scaleFn),
    scaleLinear: vi.fn(scaleFn),
    bisector:    vi.fn(() => ({ left: vi.fn(() => 2) })),
    pointer:     vi.fn(() => [400, 100]),
    extent:      vi.fn(() => [new Date('2024-01-01'), new Date('2024-01-10')]),
    min:         vi.fn(() => 160),
    max:         vi.fn(() => 180),
    axisLeft:    vi.fn(axisFn),
    axisBottom:  vi.fn(axisFn),
    timeFormat:  vi.fn(() => () => ''),
    format:      vi.fn(() => (v) => String(v)),
  }
})

// ---------------------------------------------------------------------------
// Mock: ResizeObserver
// ---------------------------------------------------------------------------

const mockResizeObserver = { observe: vi.fn(), disconnect: vi.fn() }
vi.stubGlobal('ResizeObserver', vi.fn(() => mockResizeObserver))

// ---------------------------------------------------------------------------
// Mock: fetchPriceHistory
// ---------------------------------------------------------------------------

const _FAKE_BARS = [
  { date: '2024-01-02', open: 170.0, high: 172.0, low: 169.0, close: 171.5, volume: 5e7 },
  { date: '2024-01-03', open: 171.5, high: 173.0, low: 170.5, close: 172.0, volume: 4.5e7 },
  { date: '2024-01-04', open: 172.0, high: 173.5, low: 169.0, close: 170.0, volume: 5.2e7 },
  { date: '2024-01-05', open: 170.0, high: 174.0, low: 171.0, close: 173.5, volume: 4.8e7 },
  { date: '2024-01-08', open: 173.5, high: 175.0, low: 172.5, close: 174.0, volume: 5.1e7 },
]

const _FAKE_RESPONSE = {
  ticker: 'AAPL', name: 'Apple Inc.', exchange: 'NASDAQ', period: '1m', bars: _FAKE_BARS,
}

const _FAKE_FUNDAMENTALS = {
  currency: 'USD',
  market_snapshot: {
    market_cap: 2973816013936,
    beta: 0.90,
    week_52_high: 468.35,
    week_52_low: 344.79,
  },
  ratios_summary: {
    avg_pe: 32.1,
    avg_dividend_yield: 0.8,
  },
}

vi.mock('../../src/api/gmr.js', () => ({
  fetchPriceHistory: vi.fn(() => Promise.resolve({ ..._FAKE_RESPONSE })),
  fetchFundamentals: vi.fn(() => Promise.resolve({ ..._FAKE_FUNDAMENTALS })),
  fetchListings: vi.fn(() => Promise.reject(new Error('HTTP 404: no listing'))),
}))

import { fetchPriceHistory, fetchFundamentals, fetchListings } from '../../src/api/gmr.js'

// d3.select must be called by drawChart — if loading.value is still true when
// drawChart runs, containerRef.value is null and select is never called.
// These assertions guard against the loading/render race condition.

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function mountPanel(symbol = 'AAPL') {
  return mount(SummaryPanel, { props: { symbol }, attachTo: document.body })
}

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

describe('SummaryPanel', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    fetchPriceHistory.mockResolvedValue({ ..._FAKE_RESPONSE })
    fetchFundamentals.mockResolvedValue({ ..._FAKE_FUNDAMENTALS })
    fetchListings.mockRejectedValue(new Error('HTTP 404: no listing'))
  })

  afterEach(() => vi.restoreAllMocks())

  // ── Structure ──────────────────────────────────────────────

  it('renders the root element with correct testid', () => {
    expect(mountPanel().find('[data-testid="summary-panel"]').exists()).toBe(true)
  })

  it('renders the ticker symbol', async () => {
    const w = mountPanel()
    await flushPromises()
    expect(w.find('[data-testid="summary-ticker"]').text()).toBe('AAPL')
  })

  it('renders company name and exchange after data loads', async () => {
    const w = mountPanel()
    await flushPromises()
    const company = w.find('[data-testid="summary-company"]')
    expect(company.exists()).toBe(true)
    expect(company.text()).toContain('Apple Inc.')
    expect(company.text()).toContain('NASDAQ')
  })

  it('renders current price after data loads', async () => {
    const w = mountPanel()
    await flushPromises()
    expect(w.find('[data-testid="summary-price"]').text()).toContain('174.00')
  })

  it('renders price change after data loads', async () => {
    const w = mountPanel()
    await flushPromises()
    expect(w.find('[data-testid="summary-change"]').exists()).toBe(true)
  })

  // ── Period selector ────────────────────────────────────────

  it('renders all seven period buttons', async () => {
    const w = mountPanel()
    await flushPromises()
    for (const key of ['1m', '6m', '1y', '3y', '5y', '10y', 'all']) {
      expect(w.find(`[data-testid="period-${key}"]`).exists()).toBe(true)
    }
  })

  it('marks 3y as active by default', async () => {
    const w = mountPanel()
    await flushPromises()
    expect(w.find('[data-testid="period-3y"]').classes()).toContain('active')
    expect(w.find('[data-testid="period-1m"]').classes()).not.toContain('active')
  })

  it('changes active period on button click', async () => {
    const w = mountPanel()
    await flushPromises()
    await w.find('[data-testid="period-1y"]').trigger('click')
    await flushPromises()
    expect(w.find('[data-testid="period-1y"]').classes()).toContain('active')
    expect(w.find('[data-testid="period-1m"]').classes()).not.toContain('active')
  })

  it('calls fetchPriceHistory with new period when period changes', async () => {
    const w = mountPanel()
    await flushPromises()
    await w.find('[data-testid="period-1y"]').trigger('click')
    await flushPromises()
    expect(fetchPriceHistory).toHaveBeenCalledWith('AAPL', '1y')
  })

  it('calls fetchPriceHistory with 10y period when 10y button clicked', async () => {
    const w = mountPanel()
    await flushPromises()
    await w.find('[data-testid="period-10y"]').trigger('click')
    await flushPromises()
    expect(fetchPriceHistory).toHaveBeenCalledWith('AAPL', '10y')
    expect(w.find('[data-testid="period-10y"]').classes()).toContain('active')
  })

  // ── API calls ──────────────────────────────────────────────

  it('calls fetchPriceHistory on mount with default 3y period', async () => {
    mountPanel()
    await flushPromises()
    expect(fetchPriceHistory).toHaveBeenCalledWith('AAPL', '3y')
  })

  it('calls fetchPriceHistory again when symbol changes', async () => {
    const w = mountPanel('AAPL')
    await flushPromises()
    await w.setProps({ symbol: 'MSFT' })
    await flushPromises()
    expect(fetchPriceHistory).toHaveBeenCalledWith('MSFT', '3y')
  })

  // ── Chart rendering (D3 must actually run) ─────────────────
  // Critical regression guard for the loading/render race: if loading.value is
  // still true when drawChart() runs, containerRef is null and d3.select is
  // never called with a DOM element.

  it('calls d3.select to draw the chart after data loads', async () => {
    mountPanel()
    await flushPromises()
    expect(d3.select).toHaveBeenCalled()
  })

  it('passes a DOM element (not null) to d3.select', async () => {
    mountPanel()
    await flushPromises()
    const hasElement = d3.select.mock.calls.some(
      ([arg]) => arg !== null && arg !== undefined && typeof arg === 'object'
    )
    expect(hasElement).toBe(true)
  })

  // ── Chart container ────────────────────────────────────────

  it('renders chart container when data loads successfully', async () => {
    const w = mountPanel()
    await flushPromises()
    expect(w.find('[data-testid="chart-container"]').exists()).toBe(true)
  })

  it('does not show loading spinner after data loads', async () => {
    const w = mountPanel()
    await flushPromises()
    expect(w.find('[data-testid="summary-loading"]').exists()).toBe(false)
  })

  // ── Error state ────────────────────────────────────────────

  it('renders error message when fetch fails', async () => {
    fetchPriceHistory.mockRejectedValueOnce(new Error('Network error'))
    const w = mountPanel()
    await flushPromises()
    expect(w.find('[data-testid="summary-error"]').exists()).toBe(true)
  })

  it('does not render chart container on error', async () => {
    fetchPriceHistory.mockRejectedValueOnce(new Error('Network error'))
    const w = mountPanel()
    await flushPromises()
    expect(w.find('[data-testid="chart-container"]').exists()).toBe(false)
  })

  // ── Tooltip: no tooltip by default ─────────────────────────

  it('does not show tooltip before hover', async () => {
    const w = mountPanel()
    await flushPromises()
    expect(w.find('[data-testid="price-tooltip"]').exists()).toBe(false)
  })

  // ── Tooltip: appears on mousemove ──────────────────────────
  // The mock bisector returns index 2 → hovered = _chartData[1] (2024-01-03).
  // d3.pointer is mocked to return [400, 100] regardless of cursor position.

  it('shows tooltip on mousemove over the chart container', async () => {
    const w = mountPanel()
    await flushPromises()
    await w.find('[data-testid="chart-container"]').trigger('mousemove')
    expect(w.find('[data-testid="price-tooltip"]').exists()).toBe(true)
  })

  it('tooltip shows a formatted date', async () => {
    const w = mountPanel()
    await flushPromises()
    await w.find('[data-testid="chart-container"]').trigger('mousemove')
    const date = w.find('[data-testid="tt-date"]').text()
    expect(date).toMatch(/\w+ \d+, \d{4}/)  // e.g. "Jan 3, 2024"
  })

  it('tooltip shows open price', async () => {
    const w = mountPanel()
    await flushPromises()
    await w.find('[data-testid="chart-container"]').trigger('mousemove')
    expect(w.find('[data-testid="tt-open"]').text()).toMatch(/\$\d+\.\d{2}/)
  })

  it('tooltip shows high price', async () => {
    const w = mountPanel()
    await flushPromises()
    await w.find('[data-testid="chart-container"]').trigger('mousemove')
    expect(w.find('[data-testid="tt-high"]').text()).toMatch(/\$\d+\.\d{2}/)
  })

  it('tooltip shows low price', async () => {
    const w = mountPanel()
    await flushPromises()
    await w.find('[data-testid="chart-container"]').trigger('mousemove')
    expect(w.find('[data-testid="tt-low"]').text()).toMatch(/\$\d+\.\d{2}/)
  })

  it('tooltip shows close price', async () => {
    const w = mountPanel()
    await flushPromises()
    await w.find('[data-testid="chart-container"]').trigger('mousemove')
    expect(w.find('[data-testid="tt-close"]').text()).toMatch(/\$\d+\.\d{2}/)
  })

  it('tooltip shows volume', async () => {
    const w = mountPanel()
    await flushPromises()
    await w.find('[data-testid="chart-container"]').trigger('mousemove')
    // Volume should be formatted (e.g. "45.0M")
    expect(w.find('[data-testid="tt-volume"]').text()).toMatch(/\d/)
  })

  it('high price is never less than low price in tooltip', async () => {
    const w = mountPanel()
    await flushPromises()
    await w.find('[data-testid="chart-container"]').trigger('mousemove')
    const high = parseFloat(w.find('[data-testid="tt-high"]').text().replace('$', ''))
    const low  = parseFloat(w.find('[data-testid="tt-low"]').text().replace('$', ''))
    expect(high).toBeGreaterThanOrEqual(low)
  })

  // ── Tooltip: disappears on mouseleave ──────────────────────

  it('hides tooltip on mouseleave', async () => {
    const w = mountPanel()
    await flushPromises()
    await w.find('[data-testid="chart-container"]').trigger('mousemove')
    expect(w.find('[data-testid="price-tooltip"]').exists()).toBe(true)
    await w.find('[data-testid="chart-container"]').trigger('mouseleave')
    expect(w.find('[data-testid="price-tooltip"]').exists()).toBe(false)
  })

  it('tooltip reappears after mousemove following a mouseleave', async () => {
    const w = mountPanel()
    await flushPromises()
    await w.find('[data-testid="chart-container"]').trigger('mousemove')
    await w.find('[data-testid="chart-container"]').trigger('mouseleave')
    await w.find('[data-testid="chart-container"]').trigger('mousemove')
    expect(w.find('[data-testid="price-tooltip"]').exists()).toBe(true)
  })

  // ── Edge cases ─────────────────────────────────────────────

  it('shows no-data state when bars array is empty', async () => {
    fetchPriceHistory.mockResolvedValueOnce({ ..._FAKE_RESPONSE, bars: [] })
    const w = mountPanel()
    await flushPromises()
    expect(w.find('[data-testid="summary-no-data"]').exists()).toBe(true)
    expect(w.find('[data-testid="summary-error"]').exists()).toBe(false)
    expect(w.find('[data-testid="chart-container"]').exists()).toBe(false)
  })

  it('does not show tooltip when no data', async () => {
    fetchPriceHistory.mockResolvedValueOnce({ ..._FAKE_RESPONSE, bars: [] })
    const w = mountPanel()
    await flushPromises()
    // chart-container is not rendered; no tooltip can appear
    expect(w.find('[data-testid="price-tooltip"]').exists()).toBe(false)
  })

  // ── Stats bar ──────────────────────────────────────────────

  it('calls fetchFundamentals on mount to populate the stats bar', async () => {
    mountPanel()
    await flushPromises()
    expect(fetchFundamentals).toHaveBeenCalledWith('AAPL')
  })

  it('renders the stats bar after fundamentals data loads', async () => {
    const w = mountPanel()
    await flushPromises()
    expect(w.find('[data-testid="summary-stats"]').exists()).toBe(true)
  })

  it('stats bar contains all six expected labels', async () => {
    const w = mountPanel()
    await flushPromises()
    const text = w.find('[data-testid="summary-stats"]').text()
    expect(text).toContain('Mkt Cap')
    expect(text).toContain('Avg P/E')
    expect(text).toContain('Beta')
    expect(text).toContain('Div Yld')
    expect(text).toContain('52w High')
    expect(text).toContain('52w Low')
  })

  it('stats bar formats market cap ($3.0T)', async () => {
    const w = mountPanel()
    await flushPromises()
    expect(w.find('[data-testid="summary-stats"]').text()).toContain('$3.0T')
  })

  it('stats bar formats beta (0.90)', async () => {
    const w = mountPanel()
    await flushPromises()
    expect(w.find('[data-testid="summary-stats"]').text()).toContain('0.90')
  })

  it('stats bar formats 52w High as price ($468.35)', async () => {
    const w = mountPanel()
    await flushPromises()
    expect(w.find('[data-testid="summary-stats"]').text()).toContain('468.35')
  })

  it('stats bar does not render when fetchFundamentals fails', async () => {
    fetchFundamentals.mockRejectedValueOnce(new Error('network'))
    const w = mountPanel()
    await flushPromises()
    expect(w.find('[data-testid="summary-stats"]').exists()).toBe(false)
  })

  it('re-fetches fundamentals when symbol changes', async () => {
    const w = mountPanel('AAPL')
    await flushPromises()
    await w.setProps({ symbol: 'MSFT' })
    await flushPromises()
    expect(fetchFundamentals).toHaveBeenCalledWith('MSFT')
  })

  // ── UUID-as-symbol: don't render the bare UUID at the user ──
  // Regression: the financials Summary view was rendering the route's
  // raw gmr_id when navigating from a search result without a ticker.
  // UUIDs are noise — the resolved company name (or a generic
  // placeholder while it loads) is what the user actually wants.

  const UUID = 'd97605fa-1234-5678-9abc-def012345678'

  it('does not render the summary-ticker pill when the symbol is a bare UUID', async () => {
    const w = mountPanel(UUID)
    await flushPromises()
    expect(w.find('[data-testid="summary-ticker"]').exists()).toBe(false)
  })

  it('still renders the summary-ticker pill when the symbol is a normal ticker', async () => {
    const w = mountPanel('AAPL')
    await flushPromises()
    expect(w.find('[data-testid="summary-ticker"]').text()).toBe('AAPL')
  })

  it('uses the generic placeholder in error copy when symbol is a UUID', async () => {
    // The error path means we never resolved a company name (the same
    // fetch was supposed to deliver it), so the displayLabel falls
    // back to 'this entity' — never the raw UUID.
    fetchPriceHistory.mockRejectedValueOnce(new Error('boom'))
    const w = mountPanel(UUID)
    await flushPromises()
    const err = w.find('[data-testid="summary-error"]')
    expect(err.exists()).toBe(true)
    expect(err.text()).toContain('this entity')
    expect(err.text()).not.toContain(UUID)
  })

  it('falls back to "this entity" in no-data copy when the UUID is unresolved', async () => {
    // Empty bars + no company name → no resolved label, so we should
    // show the generic placeholder rather than the UUID.
    fetchPriceHistory.mockResolvedValueOnce({ bars: [], name: null, exchange: null })
    const w = mountPanel(UUID)
    await flushPromises()
    const empty = w.find('[data-testid="summary-no-data"]')
    expect(empty.exists()).toBe(true)
    expect(empty.text()).toContain('this entity')
    expect(empty.text()).not.toContain(UUID)
  })
})


// ---------------------------------------------------------------------------
// A company asked by gmr_id: its listings, one per trading venue
// ---------------------------------------------------------------------------

const MOTA_ID = '9d2d9b38-844e-57dc-b350-30241dab71d0'
const MOTA_LISTINGS = {
  gmr_id: MOTA_ID,
  name: 'MOTA-ENGIL SGPS S.A.',
  listings: [
    { symbol: 'EGL.LS', mic: 'XLIS', venue: 'EURONEXT - EURONEXT LISBON',
      country: 'PRT', currency: 'EUR', home: true },
    { symbol: 'M09.F', mic: 'XFRA', venue: 'DEUTSCHE BOERSE AG',
      country: 'DEU', currency: 'EUR', home: false, last_close: 4.1 },
  ],
}

describe('SummaryPanel — a company listed on several venues', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    fetchPriceHistory.mockResolvedValue({ ..._FAKE_RESPONSE, ticker: 'EGL.LS', name: 'MOTA-ENGIL SGPS S.A.', exchange: null })
    fetchFundamentals.mockResolvedValue({ ..._FAKE_FUNDAMENTALS })
    fetchListings.mockResolvedValue(MOTA_LISTINGS)
  })

  it('opens on the home listing, named with its venue and priced in its currency', async () => {
    const w = mountPanel(MOTA_ID)
    await flushPromises()
    expect(fetchPriceHistory).toHaveBeenCalledWith(MOTA_ID, '3y', 'EGL.LS')
    expect(w.find('[data-testid="summary-ticker"]').text()).toBe('EGL.LS')
    expect(w.find('[data-testid="summary-company"]').text()).toContain('EURONEXT - EURONEXT LISBON')
    expect(w.find('[data-testid="summary-price"]').text()).toContain('€')
    expect(w.find('[data-testid="venue-EGL.LS"]').classes()).toContain('active')
  })

  it('shows another venue when its button is pressed', async () => {
    const w = mountPanel(MOTA_ID)
    await flushPromises()
    await w.find('[data-testid="venue-M09.F"]').trigger('click')
    await flushPromises()
    expect(fetchPriceHistory).toHaveBeenLastCalledWith(MOTA_ID, '3y', 'M09.F')
    expect(w.find('[data-testid="venue-M09.F"]').classes()).toContain('active')
    expect(w.find('[data-testid="summary-company"]').text()).toContain('DEUTSCHE BOERSE AG')
  })

  it('keeps the chosen venue when the period changes', async () => {
    const w = mountPanel(MOTA_ID)
    await flushPromises()
    await w.find('[data-testid="venue-M09.F"]').trigger('click')
    await w.find('[data-testid="period-1y"]').trigger('click')
    await flushPromises()
    expect(fetchPriceHistory).toHaveBeenLastCalledWith(MOTA_ID, '1y', 'M09.F')
  })

  it('offers no choice for a company with one listing', async () => {
    fetchListings.mockResolvedValue({ ...MOTA_LISTINGS, listings: [MOTA_LISTINGS.listings[0]] })
    const w = mountPanel(MOTA_ID)
    await flushPromises()
    expect(w.find('[data-testid="venue-selector"]').exists()).toBe(false)
    expect(w.find('[data-testid="summary-ticker"]').text()).toBe('EGL.LS')
  })

  it('falls back to the company\'s one symbol when it has no listings', async () => {
    fetchListings.mockRejectedValue(new Error('HTTP 404: no listing'))
    const w = mountPanel(MOTA_ID)
    await flushPromises()
    expect(fetchPriceHistory).toHaveBeenCalledWith(MOTA_ID, '3y')
    expect(w.find('[data-testid="venue-selector"]').exists()).toBe(false)
  })

  it('offers only the venues that have prices, and always the home one', async () => {
    fetchListings.mockResolvedValue({ ...MOTA_LISTINGS, listings: [
      { ...MOTA_LISTINGS.listings[0], last_close: null },
      { ...MOTA_LISTINGS.listings[1], last_close: 4.1 },
      { symbol: 'EGL1GBX.L', mic: 'XLON', venue: 'LONDON STOCK EXCHANGE', home: false },
    ] })
    const w = mountPanel(MOTA_ID)
    await flushPromises()
    expect(w.find('[data-testid="venue-EGL.LS"]').exists()).toBe(true)
    expect(w.find('[data-testid="venue-M09.F"]').exists()).toBe(true)
    expect(w.find('[data-testid="venue-EGL1GBX.L"]').exists()).toBe(false)
  })

  it('prices a London listing in pence, as Yahoo quotes it', async () => {
    fetchListings.mockResolvedValue({ ...MOTA_LISTINGS, listings: [
      { ...MOTA_LISTINGS.listings[0], symbol: 'EGL.L', currency: 'GBp' }] })
    const w = mountPanel(MOTA_ID)
    await flushPromises()
    const price = w.find('[data-testid="summary-price"]').text()
    expect(price).toContain('GBp')
    expect(price).not.toMatch(/[$£]/)
  })

  it('shows no dollar sign for a listing whose currency nobody has said', async () => {
    fetchListings.mockResolvedValue({ ...MOTA_LISTINGS, listings: [
      { ...MOTA_LISTINGS.listings[0], currency: null }] })
    const w = mountPanel(MOTA_ID)
    await flushPromises()
    expect(w.find('[data-testid="summary-price"]').text()).not.toContain('$')
  })

  it('never asks for listings of a ticker', async () => {
    mountPanel('AAPL')
    await flushPromises()
    expect(fetchListings).not.toHaveBeenCalled()
  })
})
