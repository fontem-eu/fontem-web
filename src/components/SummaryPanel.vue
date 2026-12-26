<script setup>
import { ref, computed, watch, nextTick, onMounted, onBeforeUnmount } from 'vue'
import * as d3 from 'd3'
import { fetchPriceHistory, fetchFundamentals, fetchListings } from '../api/gmr.js'
import { useI18n } from 'vue-i18n'
import { currencySign, fmtCompact, fmtPrice } from '../utils/format.js'
import { useLang } from '../composables/useLang.js'

const props = defineProps({
  symbol: { type: String, required: true },
})

const { t } = useI18n()
// Dates and figures in the reader's language; the chart redraws on a switch.
const { lang } = useLang()
const locale = () => lang.value || undefined

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const isUuid = computed(() => UUID_RE.test(props.symbol || ''))

// ── State ──────────────────────────────────────────────────────
const containerRef = ref(null)
const bars         = ref([])
const period       = ref('3y')
const loading      = ref(false)
const hasError     = ref(false)
const companyName  = ref(null)
const exchange     = ref(null)
// What to call this entity in inline copy ("Could not load price for X").
// Prefer the resolved company name; fall back to the bare symbol only
// when it's a human-readable ticker, never when it's a raw UUID. With
// neither, the message says "this entity" as a whole sentence of its own,
// since a phrase dropped into another sentence cannot decline.
const displayLabel = computed(
  () => companyName.value || (isUuid.value ? null : props.symbol),
)
// A company (asked by gmr_id) has a listing per trading venue Yahoo quotes,
// home first; the chart shows one of them, in its own currency.
const listings       = ref([])
const selectedSymbol = ref(null)
const selected    = computed(() => listings.value.find((l) => l.symbol === selectedSymbol.value) ?? null)
const homeListing = computed(() => listings.value.find((l) => l.home) ?? listings.value[0] ?? null)
// A price is in its listing's currency, as Yahoo quotes it (GBp: pence).
// Asked by a bare ticker, it is a US symbol in dollars; otherwise an
// unknown currency gets no sign — Mota-Engil's euros once showed as "$".
function currencyOf(listing) {
  if (listing?.currency) return listing.currency
  const bareTicker = !listing && !isUuid.value && !(props.symbol || '').includes('.')
  return bareTicker ? 'USD' : ''
}
const currency     = computed(() => currencyOf(selected.value))
const homeCurrency = computed(() => currencyOf(homeListing.value))
const currentPrice = ref(null)
const priceChange  = ref(null)
const pctChange    = ref(null)
// tooltip shape: date, open, high, low, close, volume, svgX, isUp
const tooltip      = ref(null)

// "1M", "3Y": the letters abbreviate English words, so they are messages.
const PERIODS = [
  { key: '1m',  label: 'summary_panel.period_months', n: 1  },
  { key: '6m',  label: 'summary_panel.period_months', n: 6  },
  { key: '1y',  label: 'summary_panel.period_years',  n: 1  },
  { key: '3y',  label: 'summary_panel.period_years',  n: 3  },
  { key: '5y',  label: 'summary_panel.period_years',  n: 5  },
  { key: '10y', label: 'summary_panel.period_years',  n: 10 },
  { key: 'all', label: 'summary_panel.all' },
]

// ── Snapshot stats (from fundamentals) ──────────────────────────
const snapStats = ref(null)

async function loadSnapshot() {
  if (!props.symbol) return
  try {
    const d = await fetchFundamentals(props.symbol)
    snapStats.value = {
      marketCap: d.market_snapshot?.market_cap,
      // the market cap is in the latest filing's currency
      filingCurrency: d.currency || null,
      beta:      d.market_snapshot?.beta,
      high52:    d.market_snapshot?.week_52_high,
      low52:     d.market_snapshot?.week_52_low,
      pe:        d.ratios_summary?.avg_pe,
      divYield:  d.ratios_summary?.avg_dividend_yield,
    }
  } catch { /* non-critical */ }
}

const statsBar = computed(() => {
  const s = snapStats.value
  if (!s) return []
  return [
    { label: 'summary_panel.mkt_cap',  value: fmtCompact(s.marketCap, s.filingCurrency) },
    { label: 'summary_panel.avg_pe',  value: s.pe       == null ? '—' : fmtNumber(Number(s.pe), 1) },
    { label: 'summary_panel.beta',     value: s.beta     == null ? '—' : fmtNumber(Number(s.beta), 2) },
    { label: 'summary_panel.div_yld',  value: s.divYield == null ? '—' : fmtPercent(s.divYield, 1) },
    { label: 'summary_panel.week_52_high', value: fmtPrice(s.high52, homeCurrency.value) },
    { label: 'summary_panel.week_52_low',  value: fmtPrice(s.low52, homeCurrency.value) },
  ]
})

watch(() => props.symbol, loadSnapshot, { immediate: true })

// Module-level (not reactive) — set by drawChart, read by mouse handlers.
// Using plain variables avoids Vue overhead on every mousemove.
let _xScale      = null
let _chartData   = null
let _crosshairEl = null

// ── Data loading ────────────────────────────────────────────────

async function loadListings() {
  listings.value = []
  selectedSymbol.value = null
  if (!isUuid.value) return
  try {
    const data = await fetchListings(props.symbol)
    // A venue whose quote has no prices on file yet (or never will: a
    // symbol Yahoo does not know) offers nothing to show; the home stays.
    listings.value = (data.listings ?? []).filter((l) => l.home || l.last_close != null)
    selectedSymbol.value = homeListing.value?.symbol ?? null
  } catch { /* no listings: the company's one symbol, as before */ }
}

function selectListing(symbol) {
  if (symbol === selectedSymbol.value) return
  selectedSymbol.value = symbol
  void loadData()
}

async function loadData() {
  if (!props.symbol) return
  loading.value  = true
  hasError.value = false
  bars.value     = []
  tooltip.value  = null
  try {
    const data = isUuid.value && selectedSymbol.value
      ? await fetchPriceHistory(props.symbol, period.value, selectedSymbol.value)
      : await fetchPriceHistory(props.symbol, period.value)
    bars.value    = data.bars ?? []
    companyName.value = data.name     ?? null
    exchange.value    = data.exchange ?? null

    if (bars.value.length > 0) {
      const last  = bars.value[bars.value.length - 1]
      const first = bars.value[0]
      currentPrice.value = last.close
      priceChange.value  = last.close - first.open
      pctChange.value    = ((last.close - first.open) / first.open) * 100
    } else {
      currentPrice.value = null
      priceChange.value  = null
      pctChange.value    = null
    }
    loading.value = false   // must be false before nextTick so the chart div renders
    await nextTick()
    drawChart()
  } catch {
    hasError.value = true
    loading.value  = false
  }
}

// ── Chart rendering ─────────────────────────────────────────────

function drawChart() {
  const el = containerRef.value
  if (!el || !bars.value.length) return

  tooltip.value  = null
  _xScale        = null
  _chartData     = null
  _crosshairEl   = null

  // Clear previous chart
  d3.select(el).selectAll('*').remove()

  // Read theme colours from CSS custom properties
  const style    = getComputedStyle(document.documentElement)
  const mutedCol = style.getPropertyValue('--muted').trim()   || '#888'
  const gridCol  = style.getPropertyValue('--border').trim()  || '#2a2a2a'
  const UP_COL   = '#22c55e'
  const DOWN_COL = style.getPropertyValue('--negative').trim() || '#ef4444'

  const totalW = el.clientWidth || 800
  const M      = { top: 12, right: 16, bottom: 30, left: 58 }
  const MAIN_H = 280
  const VOL_H  = 70
  const GAP    = 12
  const totalH = M.top + MAIN_H + GAP + VOL_H + M.bottom

  const svg = d3.select(el)
    .append('svg')
    .attr('width', totalW)
    .attr('height', totalH)
    .attr('data-testid', 'price-chart-svg')

  const innerW = totalW - M.left - M.right

  // Parse bar dates — stored for mouse handlers
  const data = bars.value.map((b) => ({
    ...b,
    ts: new Date(b.date + 'T12:00:00'),
  }))
  _chartData = data

  // ── X scale (time) ──────────────────────────────────────────
  const xDomain = d3.extent(data, (d) => d.ts)
  const x = d3.scaleTime().domain(xDomain).range([M.left, M.left + innerW])
  _xScale = x   // expose to mouse handlers

  const slotW   = innerW / data.length
  const candleW = Math.max(1, slotW * 0.7)

  // ── Price Y scale ───────────────────────────────────────────
  const priceMin = d3.min(data, (d) => d.low)
  const priceMax = d3.max(data, (d) => d.high)
  const pricePad = (priceMax - priceMin) * 0.05
  const yPrice = d3.scaleLinear()
    .domain([priceMin - pricePad, priceMax + pricePad])
    .range([M.top + MAIN_H, M.top])
    .nice()

  // ── Volume Y scale ──────────────────────────────────────────
  const volTop = M.top + MAIN_H + GAP
  const yVol = d3.scaleLinear()
    .domain([0, d3.max(data, (d) => d.volume)])
    .range([volTop + VOL_H, volTop])

  // ── Grid lines ──────────────────────────────────────────────
  const gridG = svg.append('g').attr('class', 'grid')
  yPrice.ticks(5).forEach((tick) => {
    gridG.append('line')
      .attr('x1', M.left).attr('x2', M.left + innerW)
      .attr('y1', yPrice(tick)).attr('y2', yPrice(tick))
      .attr('stroke', gridCol).attr('stroke-width', 1).attr('opacity', 0.4)
  })

  // ── Y axis (price) ──────────────────────────────────────────
  svg.append('g')
    .attr('transform', `translate(${M.left},0)`)
    .call(
      d3.axisLeft(yPrice)
        .ticks(5)
        .tickFormat((d) => `${currencySign(currency.value)}${fmtNumber(d, 0)}`)
        .tickSize(0)
    )
    .call((g) => g.select('.domain').remove())
    .call((g) => g.selectAll('text')
      .attr('fill', mutedCol).attr('font-size', 11).attr('dx', -4)
    )

  // ── X axis ──────────────────────────────────────────────────
  // Month names in the reader's language, not d3's English ones.
  let tickOpts
  if (data.length <= 35) {
    tickOpts = { month: 'short', day: '2-digit' }
  } else if (data.length <= 200) {
    tickOpts = { month: 'short', year: '2-digit' }
  } else {
    tickOpts = { year: 'numeric' }
  }
  const tickDtf = new Intl.DateTimeFormat(locale(), tickOpts)
  const xTickFmt = (d) => tickDtf.format(d)
  svg.append('g')
    .attr('transform', `translate(0,${M.top + MAIN_H + 4})`)
    .call(
      d3.axisBottom(x)
        .ticks(Math.min(6, data.length))
        .tickFormat(xTickFmt)
        .tickSize(0)
    )
    .call((g) => g.select('.domain').remove())
    .call((g) => g.selectAll('text')
      .attr('fill', mutedCol).attr('font-size', 11).attr('dy', 14)
    )

  // ── Crosshair (vertical dashed line, shown on hover) ────────
  const crosshairSel = svg.append('line')
    .attr('class', 'crosshair')
    .attr('y1', M.top)
    .attr('y2', M.top + MAIN_H + GAP + VOL_H)
    .attr('stroke', mutedCol)
    .attr('stroke-width', 1)
    .attr('stroke-dasharray', '4,3')
    .style('opacity', 0)
    .style('pointer-events', 'none')
  _crosshairEl = crosshairSel.node?.() ?? null

  // ── Candlesticks ────────────────────────────────────────────
  const candleG = svg.append('g').attr('class', 'candles')
  data.forEach((d) => {
    const cx    = x(d.ts)
    const isUp  = d.close >= d.open
    const col   = isUp ? UP_COL : DOWN_COL
    const bodyY = yPrice(Math.max(d.open, d.close))
    const bodyH = Math.max(1, Math.abs(yPrice(d.open) - yPrice(d.close)))

    candleG.append('line')
      .attr('x1', cx).attr('x2', cx)
      .attr('y1', yPrice(d.high)).attr('y2', yPrice(d.low))
      .attr('stroke', col)
      .attr('stroke-width', Math.max(1, candleW * 0.15))

    candleG.append('rect')
      .attr('x', cx - candleW / 2).attr('y', bodyY)
      .attr('width', candleW).attr('height', bodyH)
      .attr('fill', col).attr('stroke', col).attr('stroke-width', 0.5)
  })

  // ── Volume ───────────────────────────────────────────────────
  svg.append('text')
    .attr('x', M.left - 4).attr('y', volTop - 3)
    .attr('text-anchor', 'end')
    .attr('fill', mutedCol).attr('font-size', 10)
    .text(t('summary.vol'))

  svg.append('g').attr('class', 'volume')
    .selectAll('rect').data(data).join('rect')
    .attr('x', (d) => x(d.ts) - candleW / 2)
    .attr('y', (d) => yVol(d.volume))
    .attr('width', candleW)
    .attr('height', (d) => Math.max(1, yVol(0) - yVol(d.volume)))
    .attr('fill', (d) => (d.close >= d.open ? UP_COL : DOWN_COL))
    .attr('opacity', 0.55)
}

// ── Mouse hover ─────────────────────────────────────────────────

function onChartMouseMove(event) {
  if (!_xScale || !_chartData || !_chartData.length) return
  const svg = containerRef.value?.querySelector('svg')

  const [mx] = d3.pointer(event, svg)
  const x0 = _xScale.invert(mx)

  const bisect  = d3.bisector((d) => d.ts).left
  const i       = bisect(_chartData, x0, 1)
  const d0      = _chartData[i - 1]
  const d1      = _chartData[i]
  let hovered
  if (d0 && d1) {
    hovered = Math.abs(x0 - d0.ts) <= Math.abs(x0 - d1.ts) ? d0 : d1
  } else {
    hovered = d0 ?? d1
  }
  if (!hovered) return

  const svgX = _xScale(hovered.ts)
  tooltip.value = {
    date:   hovered.date,
    open:   hovered.open,
    high:   hovered.high,
    low:    hovered.low,
    close:  hovered.close,
    volume: hovered.volume,
    svgX,
    isUp:   hovered.close >= hovered.open,
  }

  if (_crosshairEl) {
    _crosshairEl.setAttribute('x1', svgX)
    _crosshairEl.setAttribute('x2', svgX)
    _crosshairEl.style.opacity = '0.35'
  }
}

function onChartMouseLeave() {
  tooltip.value = null
  if (_crosshairEl) _crosshairEl.style.opacity = '0'
}

// Tooltip position: follow the candle, flip side near the right edge.
const tooltipStyle = computed(() => {
  if (!tooltip.value) return { display: 'none' }
  const w    = containerRef.value?.clientWidth || 800
  const svgX = Number(tooltip.value.svgX) || 0
  const TIP  = 128
  return {
    left: (svgX + TIP + 20 > w) ? `${svgX - TIP - 6}px` : `${svgX + 10}px`,
    top:  '8px',
  }
})

// ── Watchers ────────────────────────────────────────────────────

watch(() => props.symbol, async () => {
  await loadListings()
  await loadData()
}, { immediate: true })
watch(period, loadData)
// The axes are drawn by d3, outside Vue: redraw them in the new language.
watch(lang, () => { if (bars.value.length) drawChart() })

// ── Responsive resize ───────────────────────────────────────────

let resizeObs = null
onMounted(() => {
  if (typeof ResizeObserver !== 'undefined' && containerRef.value) {
    resizeObs = new ResizeObserver(() => { if (bars.value.length) drawChart() })
    resizeObs.observe(containerRef.value)
  }
})
onBeforeUnmount(() => {
  if (resizeObs) resizeObs.disconnect()
  _xScale = _chartData = _crosshairEl = null
})

// ── Formatting helpers ──────────────────────────────────────────

function fmtNumber(n, decimals) {
  return new Intl.NumberFormat(locale(), {
    minimumFractionDigits: decimals, maximumFractionDigits: decimals,
  }).format(n)
}

/** A percentage given as 3.5 (not 0.035), in the reader's language. */
function fmtPercent(n, decimals, signed = false) {
  return new Intl.NumberFormat(locale(), {
    style: 'percent',
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
    signDisplay: signed ? 'exceptZero' : 'auto',
  }).format(Number(n) / 100)
}

function fmtChange(n) {
  if (n == null) return ''
  return `${n >= 0 ? '+' : '-'}${fmtPrice(Math.abs(n), currency.value)}`
}

function fmtPct(n) {
  if (n == null) return ''
  return fmtPercent(n, 2, true)
}

function fmtVol(n) {
  if (n == null) return '—'
  return new Intl.NumberFormat(locale(), {
    notation: 'compact', maximumFractionDigits: 1,
  }).format(n)
}

function fmtDate(s) {
  if (!s) return ''
  const [y, m, d] = s.split('-').map((part) => Number.parseInt(part, 10))
  return new Intl.DateTimeFormat(locale(), {
    year: 'numeric', month: 'short', day: 'numeric', timeZone: 'UTC',
  }).format(new Date(Date.UTC(y, m - 1, d)))
}
</script>

<template>
  <div class="summary-panel" data-testid="summary-panel">

    <!-- ── Header ────────────────────────────────────────────── -->
    <div class="summary-header">
      <div class="summary-identity">
        <!-- The ticker pill is meant for human-readable tickers like
             AAPL. When the route lands here with the bare gmr_id UUID
             (e.g. from a search-result click on a company that has no
             exchange listing), rendering the UUID is noise — the
             company name a few pixels to the right tells the user
             everything they need. -->
        <span
          v-if="!isUuid || selectedSymbol"
          class="summary-ticker"
          data-testid="summary-ticker"
        >{{ isUuid ? selectedSymbol : symbol }}</span>
        <span
          v-if="companyName || exchange || selected?.venue"
          class="summary-company"
          data-testid="summary-company"
        >
          {{ [companyName, selected?.venue || exchange].filter(Boolean).join(' · ') }}
        </span>
      </div>

      <div v-if="currentPrice != null" class="summary-price-block">
        <span class="summary-price" data-testid="summary-price">{{ fmtPrice(currentPrice, currency) }}</span>
        <span
          class="summary-change"
          :class="priceChange >= 0 ? 'up' : 'down'"
          data-testid="summary-change"
        >
          {{ fmtChange(priceChange) }} ({{ fmtPct(pctChange) }})
        </span>
      </div>
    </div>

    <!-- ── Period selector ───────────────────────────────────── -->
    <div class="summary-periods" data-testid="period-selector">
      <button
        v-for="p in PERIODS"
        :key="p.key"
        class="period-btn"
        :class="{ active: period === p.key }"
        :data-testid="`period-${p.key}`"
        @click="period = p.key"
      >
        {{ $t(p.label, { n: p.n }) }}
      </button>
    </div>

    <!-- ── Trading venues: one button per listing, home first ──── -->
    <fieldset
      v-if="listings.length > 1"
      class="summary-venues"
      data-testid="venue-selector"
    >
      <legend class="summary-venues__legend">{{ $t('summary_panel.trading_venue') }}</legend>
      <button
        v-for="l in listings"
        :key="l.symbol"
        class="period-btn"
        :class="{ active: l.symbol === selectedSymbol }"
        :title="[l.venue, l.currency].filter(Boolean).join(' · ')"
        :aria-pressed="l.symbol === selectedSymbol"
        :data-testid="`venue-${l.symbol}`"
        @click="selectListing(l.symbol)"
      >
        {{ l.symbol }}<template v-if="l.home"> · {{ $t('summary_panel.home_market') }}</template>
      </button>
    </fieldset>

    <!-- ── Key stats bar ─────────────────────────────────────── -->
    <div v-if="statsBar.length" class="summary-stats" data-testid="summary-stats">
      <div v-for="item in statsBar" :key="item.label" class="summary-stat">
        <span class="summary-stat__label">{{ $t(item.label) }}</span>
        <span class="summary-stat__value">{{ item.value }}</span>
      </div>
    </div>

    <!-- ── Loading ───────────────────────────────────────────── -->
    <div v-if="loading" class="summary-state" data-testid="summary-loading">
      <span class="animate-pulse" style="color: var(--muted)">{{ $t('app.loading') }}</span>
    </div>

    <!-- ── Error ─────────────────────────────────────────────── -->
    <div v-else-if="hasError" class="summary-state" data-testid="summary-error">
      <span style="color: var(--negative)">{{ displayLabel ? $t('summary_panel.could_not_load_price_data', { name: displayLabel }) : $t('summary_panel.could_not_load_price_data_unnamed') }}</span>
    </div>

    <!-- ── No data ───────────────────────────────────────────── -->
    <div v-else-if="!loading && bars.length === 0" class="summary-state" data-testid="summary-no-data">
      <span style="color: var(--muted)">{{ displayLabel ? $t('summary_panel.no_price_data_in_period', { name: displayLabel }) : $t('summary_panel.no_price_data_in_period_unnamed') }}</span>
    </div>

    <!-- ── Chart ─────────────────────────────────────────────── -->
    <div
      v-else
      ref="containerRef"
      class="summary-chart-wrap"
      data-testid="chart-container"
      @mousemove="onChartMouseMove"
      @mouseleave="onChartMouseLeave"
    >
      <!-- Floating OHLCV tooltip -->
      <div
        v-if="tooltip"
        class="price-tooltip"
        :style="tooltipStyle"
        data-testid="price-tooltip"
      >
        <div class="tt-date" data-testid="tt-date">{{ fmtDate(tooltip.date) }}</div>
        <div class="tt-row">
          <span class="tt-label" :title="$t('summary_panel.open')">{{ $t('summary_panel.open_short') }}</span>
          <span class="tt-val" data-testid="tt-open">{{ fmtPrice(tooltip.open, currency) }}</span>
        </div>
        <div class="tt-row">
          <span class="tt-label" :title="$t('summary_panel.high')">{{ $t('summary_panel.high_short') }}</span>
          <span class="tt-val tt-up" data-testid="tt-high">{{ fmtPrice(tooltip.high, currency) }}</span>
        </div>
        <div class="tt-row">
          <span class="tt-label" :title="$t('summary_panel.low')">{{ $t('summary_panel.low_short') }}</span>
          <span class="tt-val tt-down" data-testid="tt-low">{{ fmtPrice(tooltip.low, currency) }}</span>
        </div>
        <div class="tt-row">
          <span class="tt-label" :title="$t('summary_panel.close')">{{ $t('summary_panel.close_short') }}</span>
          <span
            class="tt-val"
            :class="tooltip.isUp ? 'tt-up' : 'tt-down'"
            data-testid="tt-close"
          >{{ fmtPrice(tooltip.close, currency) }}</span>
        </div>
        <div class="tt-row">
          <span class="tt-label">{{ $t('summary.vol') }}</span>
          <span class="tt-val" data-testid="tt-volume">{{ fmtVol(tooltip.volume) }}</span>
        </div>
      </div>
    </div>
  </div>
</template>

<style scoped>
.summary-panel {
  background: var(--surface);
  border: 1px solid var(--border);
  padding: 1rem;
  display: flex;
  flex-direction: column;
  gap: 0.75rem;
}

/* ── Header ───────────────────────── */
.summary-header {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: 0.5rem;
}

.summary-identity {
  display: flex;
  flex-direction: column;
  gap: 0.15rem;
}

.summary-ticker {
  font-size: 1.35rem;
  font-weight: 700;
  letter-spacing: -0.02em;
  color: var(--text);
}

.summary-company {
  font-size: 0.72rem;
  color: var(--muted);
  letter-spacing: 0.02em;
}

/* ── Price block ──────────────────── */
.summary-price-block {
  text-align: right;
  display: flex;
  flex-direction: column;
  align-items: flex-end;
  gap: 0.1rem;
}

.summary-price {
  font-size: 1.35rem;
  font-weight: 700;
  color: var(--text);
  font-variant-numeric: tabular-nums;
}

.summary-change {
  font-size: 0.8rem;
  font-weight: 600;
  font-variant-numeric: tabular-nums;
}

.summary-change.up   { color: #22c55e; }
.summary-change.down { color: var(--negative); }

/* ── Period selector ──────────────── */
.summary-periods {
  display: flex;
  gap: 0.25rem;
}

.summary-venues {
  display: flex;
  flex-wrap: wrap;
  gap: 0.25rem;
  margin: 0.4rem 0 0;
  padding: 0;
  border: 0;
  min-width: 0;
}

/* Named for screen readers; the buttons say what they are to the eye. */
.summary-venues__legend {
  position: absolute;
  width: 1px;
  height: 1px;
  padding: 0;
  margin: -1px;
  overflow: hidden;
  clip: rect(0, 0, 0, 0);
  white-space: nowrap;
  border: 0;
}

.period-btn {
  font-size: 0.72rem;
  font-weight: 600;
  letter-spacing: 0.04em;
  padding: 0.2rem 0.55rem;
  min-height: 36px;
  border: 1px solid var(--border);
  background: transparent;
  color: var(--muted);
  cursor: pointer;
  transition: border-color 0.12s, color 0.12s, background 0.12s;
}

.period-btn:hover { border-color: var(--accent); color: var(--text); }
.period-btn.active { border-color: var(--accent); background: var(--accent); color: var(--on-accent); }

@media (min-width: 640px) {
  .period-btn {
    min-height: unset;
    padding: 0.2rem 0.55rem;
  }
}

/* ── States ───────────────────────── */
.summary-state {
  display: flex;
  align-items: center;
  justify-content: center;
  min-height: 200px;
  font-size: 0.85rem;
}

/* ── Chart wrapper ────────────────── */
.summary-chart-wrap {
  position: relative;
  width: 100%;
  overflow: hidden;
}

.summary-chart-wrap svg {
  display: block;
  width: 100%;
}

/* ── OHLCV Tooltip ────────────────── */
.price-tooltip {
  position: absolute;
  pointer-events: none;
  background: var(--surface);
  border: 1px solid var(--border);
  padding: 0.45rem 0.6rem;
  font-size: 0.72rem;
  line-height: 1.6;
  min-width: 118px;
  z-index: 10;
  box-shadow: 0 2px 8px rgba(0,0,0,0.18);
}

.tt-date {
  font-weight: 600;
  color: var(--text);
  margin-bottom: 0.2rem;
  font-size: 0.7rem;
  letter-spacing: 0.02em;
}

.tt-row {
  display: flex;
  justify-content: space-between;
  gap: 0.75rem;
}

.tt-label {
  color: var(--muted);
  font-weight: 600;
  letter-spacing: 0.04em;
}

.tt-val {
  color: var(--text);
  font-variant-numeric: tabular-nums;
  text-align: right;
}

.tt-up   { color: #22c55e; }
.tt-down { color: var(--negative); }

/* ── Key stats bar ────────────────── */
.summary-stats {
  display: flex;
  flex-wrap: wrap;
  border: 1px solid var(--border);
}

.summary-stat {
  display: flex;
  flex-direction: column;
  align-items: center;
  flex: 1 1 auto;
  padding: 0.35rem 0.6rem;
  border-right: 1px solid var(--border);
  min-width: 72px;
}

.summary-stat:last-child {
  border-right: none;
}

.summary-stat__label {
  font-size: 0.62rem;
  font-weight: 600;
  letter-spacing: 0.05em;
  text-transform: uppercase;
  color: var(--muted);
}

.summary-stat__value {
  font-size: 0.78rem;
  font-weight: 700;
  color: var(--text);
  font-variant-numeric: tabular-nums;
}
</style>
