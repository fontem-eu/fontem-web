<script setup>
/**
 * General multi-series line chart (SVG). Plots one shared x axis (numeric or
 * ordinal/categorical) against many y series, each in a fixed-order categorical
 * hue. Legend is always shown for ≥2 series; ≤4 series are also direct-labelled
 * at the line end so identity is never colour-alone. Crosshair + tooltip on
 * hover. Chrome (ink/grid/surface) reads the app's CSS theme tokens.
 *
 * Props:
 *   series: [{ name, color?, points: [{ x, y }] }]   // x number|string, y number
 *   xLabel, yLabel: axis captions
 *   xIsNumeric: boolean — linear x when true, evenly-spaced ordinal otherwise
 *   formatValue: (n) => string
 *   formatX, formatY: tick labels (default: compact numbers, except whole
 *     x values under 10 000 — years — which print as they are; a share
 *     axis wants formatY = percent)
 */
import { ref, computed } from 'vue'
import { categorical } from '../../utils/vizPalette.js'

import { layoutEventLabels, LANE_H } from './chartEvents.js'

const props = defineProps({
  series: { type: Array, default: () => [] },
  // discrete event annotations: [{ x, label, detail? }] — x in the same
  // domain as series x. Rendered as dotted verticals with laned labels.
  events: { type: Array, default: () => [] },
  xLabel: { type: String, default: '' },
  yLabel: { type: String, default: 'Value' },
  xIsNumeric: { type: Boolean, default: false },
  formatValue: { type: Function, default: (v) => (v == null ? '—' : Number(v).toLocaleString()) },
  formatX: { type: Function, default: null },
  formatY: { type: Function, default: null },
})

const W = 760
const H = 340
const M = { top: 12, right: 16, bottom: 40, left: 62 }
const IW = W - M.left - M.right

const clean = computed(() => (props.series || [])
  .filter((s) => s && Array.isArray(s.points) && s.points.length)
  .map((s, i) => ({ name: s.name || `series ${i + 1}`, color: s.color || categorical(i), points: s.points })))

// Shared x keys across all series (numeric-sorted or first-seen order).
const xKeys = computed(() => {
  const seen = new Map()
  for (const s of clean.value) for (const p of s.points) {
    const k = props.xIsNumeric ? Number(p.x) : String(p.x)
    if (!seen.has(String(k))) seen.set(String(k), k)
  }
  const arr = [...seen.values()]
  if (props.xIsNumeric) arr.sort((a, b) => a - b)
  return arr
})

const numDomain = computed(() => {
  const keys = xKeys.value
  let lo = keys[0]; let hi = keys.at(-1)
  // events may sit past the data (e.g. laws newer than the series) —
  // stretch the numeric domain so their markers stay on the canvas.
  if (props.xIsNumeric) {
    for (const e of props.events || []) {
      const x = Number(e.x)
      if (Number.isFinite(x)) { lo = Math.min(lo, x); hi = Math.max(hi, x) }
    }
  }
  return [lo, hi]
})

const xPos = (key) => {
  const keys = xKeys.value
  if (props.xIsNumeric) {
    const [lo, hi] = numDomain.value
    const span = hi - lo || 1
    return M.left + ((Number(key) - lo) / span) * IW
  }
  const idx = keys.findIndex((k) => String(k) === String(key))
  const n = keys.length
  const step = n > 1 ? IW / (n - 1) : 0
  return M.left + (n > 1 ? idx * step : IW / 2)
}

const eventLayout = computed(() => {
  const evs = (props.events || [])
    .map((e) => {
      if (props.xIsNumeric) {
        const x = Number(e.x)
        return Number.isFinite(x) ? { ...e, x: xPos(x) } : null
      }
      // ordinal: only exact key matches can be positioned
      const hit = xKeys.value.some((k) => String(k) === String(e.x))
      return hit ? { ...e, x: xPos(e.x) } : null
    })
    .filter(Boolean)
  return layoutEventLabels(evs, M.left, W - M.right)
})
const topPad = computed(() => M.top + eventLayout.value.laneCount * LANE_H)
const IH = computed(() => H - topPad.value - M.bottom)

// The y axis runs over round numbers: steps of 1, 2, 2.5 or 5 times a power
// of ten, the one giving closest to five intervals, from zero (or below it)
// to just past the highest value. Dividing the raw range by five gave ticks
// like "513".
function niceScale(min, max) {
  const top = max > 0 ? max * 1.02 : max
  const bottom = min < 0 ? min * 1.02 : min
  const span = top - bottom || 1
  const mag = 10 ** Math.floor(Math.log10(span / 5))
  let best = null
  for (const m of [mag / 10, mag, mag * 10]) {
    for (const f of [1, 2, 2.5, 5]) {
      const step = m * f
      const lo = Math.floor(bottom / step) * step
      const hi = Math.max(Math.ceil(top / step) * step, lo + step)
      const n = Math.round((hi - lo) / step)
      const off = Math.abs(n - 5)
      if (n >= 3 && n <= 8 && (!best || off < best.off)) best = { lo, hi, step, off }
    }
  }
  return best || { lo: bottom, hi: top, step: span / 5 }
}
const yScale = computed(() => {
  let lo = 0; let hi = 0
  for (const s of clean.value) {
    for (const p of s.points) {
      const v = +p.y
      if (Number.isFinite(v)) { lo = Math.min(lo, v); hi = Math.max(hi, v) }
    }
  }
  return niceScale(lo, hi === lo ? lo + 1 : hi)
})
const yMax = computed(() => yScale.value.hi)
const yMin = computed(() => yScale.value.lo)
const yPos = (v) => {
  const lo = yMin.value; const hi = yMax.value; const span = hi - lo || 1
  return topPad.value + IH.value - ((v - lo) / span) * IH.value
}

const paths = computed(() => clean.value.map((s) => {
  const byKey = new Map(s.points.map((p) => [props.xIsNumeric ? String(Number(p.x)) : String(p.x), +p.y]))
  const d = xKeys.value
    .filter((k) => byKey.has(String(k)) && Number.isFinite(byKey.get(String(k))))
    .map((k, i) => `${i === 0 ? 'M' : 'L'} ${xPos(k).toFixed(1)} ${yPos(byKey.get(String(k))).toFixed(1)}`)
    .join(' ')
  const last = [...byKey.keys()].findLast((k) => Number.isFinite(byKey.get(k)))
  const endX = last == null ? 0 : xPos(last)
  const endY = last == null ? 0 : yPos(byKey.get(last))
  // A label that would run off the right edge ends at the line instead,
  // just above it. ~6px per character at the label's 10px size.
  const fits = endX + 6 + s.name.length * 6 <= W - 2
  return { ...s, d, endX, endY,
    label: fits ? { x: endX + 6, y: endY, anchor: 'start' } : { x: endX - 2, y: endY - 8, anchor: 'end' } }
}))
// A numeric x is most often a year, and compact(2015) is "2.0K": whole
// numbers under 10 000 print as they are, only larger ones are compacted.
function xTick(k) {
  if (props.formatX) return props.formatX(k)
  if (!props.xIsNumeric) return String(k).slice(0, 10)
  const n = Number(k)
  return Number.isInteger(n) && Math.abs(n) < 1e4 ? String(n) : compact(n)
}
function hoverX(k) {
  if (props.formatX) return props.formatX(k)
  return props.xIsNumeric ? Number(k) : k
}
const yTick = (v) => (props.formatY ? props.formatY(v) : compact(v))

const yTicks = computed(() => {
  const { lo, hi, step } = yScale.value
  const n = Math.round((hi - lo) / step)
  // lo + i * step, rounded to the step's decimals so 0.1 * 3 is not 0.30000000000000004
  const digits = Math.max(0, -Math.floor(Math.log10(step)) + 1)
  return Array.from({ length: n + 1 }, (_, i) => Number((lo + i * step).toFixed(digits)))
})
const xTicks = computed(() => {
  const keys = xKeys.value
  if (keys.length <= 8) return keys
  const step = Math.ceil(keys.length / 8)
  return keys.filter((_, i) => i % step === 0)
})

const showEndLabels = computed(() => clean.value.length <= 4)

// Direct labels of lines that end close together (France's effective tax
// on capital, 50%, and on labour, 48%) would print over each other. Each
// group of labels on the same side keeps its order but is spread to at
// least one label height apart, and held inside the plot.
const LABEL_GAP = 12
const endLabels = computed(() => {
  const placed = new Map()
  for (const anchor of ['start', 'end']) {
    const side = paths.value.filter((s) => s.label.anchor === anchor)
      .map((s) => ({ name: s.name, y: s.label.y }))
      .sort((a, b) => a.y - b.y)
    for (let i = 1; i < side.length; i++) {
      side[i].y = Math.max(side[i].y, side[i - 1].y + LABEL_GAP)
    }
    const bottom = topPad.value + IH.value
    for (let i = side.length - 1; i >= 0; i--) {
      const limit = i === side.length - 1 ? bottom : side[i + 1].y - LABEL_GAP
      side[i].y = Math.min(side[i].y, limit)
    }
    for (const l of side) placed.set(l.name, l.y)
  }
  return paths.value.map((s) => ({ ...s, label: { ...s.label, y: placed.get(s.name) ?? s.label.y } }))
})
const compact = (v) => {
  const a = Math.abs(v)
  if (a >= 1e9) return `${(v / 1e9).toFixed(1)}B`
  if (a >= 1e6) return `${(v / 1e6).toFixed(1)}M`
  if (a >= 1e3) return `${(v / 1e3).toFixed(1)}K`
  return `${Math.round(v * 100) / 100}`
}

// ── hover crosshair + tooltip ───────────────────────────────────
const hover = ref(null)
const svgRef = ref(null)
function onMove(e) {
  const svg = svgRef.value
  if (!svg || !xKeys.value.length) return
  const rect = svg.getBoundingClientRect()
  const px = ((e.clientX - rect.left) / rect.width) * W
  let best = null; let bestD = Infinity
  for (const k of xKeys.value) {
    const d = Math.abs(xPos(k) - px)
    if (d < bestD) { bestD = d; best = k }
  }
  if (best != null) hover.value = { key: best, px: xPos(best) }
}
const hoverRows = computed(() => {
  if (!hover.value) return []
  const k = String(hover.value.key)
  return clean.value.map((s) => {
    const p = s.points.find((pt) => (props.xIsNumeric ? String(Number(pt.x)) : String(pt.x)) === k)
    return p && Number.isFinite(+p.y) ? { name: s.name, color: s.color, value: +p.y } : null
  }).filter(Boolean)
})
const tooltipLeftPct = computed(() => (hover.value ? (hover.value.px / W) * 100 : 0))
</script>

<template>
  <div class="mlc" data-testid="multi-line-chart">
    <div v-if="clean.length >= 2" class="mlc-legend" data-testid="mlc-legend">
      <span v-for="s in clean" :key="s.name" class="mlc-leg" :data-legend-label="s.name" :data-legend-color="s.color">
        <i class="mlc-dot" :style="{ background: s.color }" /> {{ s.name }}
      </span>
    </div>
    <div v-if="!clean.length" class="mlc-empty">{{ $t('multi_line_chart.no_series_to_plot') }}</div>
    <div v-else class="mlc-wrap">
      <svg
ref="svgRef" :viewBox="`0 0 ${W} ${H}`" class="mlc-svg" preserveAspectRatio="xMidYMid meet"
           :aria-label="yLabel"
           @pointermove="onMove" @pointerdown="onMove" @mouseleave="hover = null">
        <g class="mlc-grid">
          <template v-for="t in yTicks" :key="'y' + t">
            <line :x1="M.left" :x2="W - M.right" :y1="yPos(t)" :y2="yPos(t)" />
            <text :x="M.left - 8" :y="yPos(t)" text-anchor="end" dominant-baseline="middle" class="mlc-tick">{{ yTick(t) }}</text>
          </template>
        </g>
        <g class="mlc-xaxis">
          <text v-for="k in xTicks" :key="'x' + k" :x="xPos(k)" :y="H - M.bottom + 18" text-anchor="middle" class="mlc-tick">
            {{ xTick(k) }}
          </text>
        </g>
        <!-- event annotations: dotted verticals + laned labels (context, not data) -->
        <g v-for="(ev, i) in eventLayout.placed" :key="'ev' + i" class="mlc-event" data-testid="mlc-event">
          <title>{{ ev.detail || ev.label }}</title>
          <rect :x="ev.x - 5" :y="M.top" width="10" :height="H - M.top - M.bottom" fill="transparent" />
          <line :x1="ev.x" :x2="ev.x" :y1="M.top + ev.lane * 13 + 4" :y2="H - M.bottom" class="mlc-eventline" />
          <text
:x="ev.anchor === 'start' ? ev.x + 3 : ev.x - 3" :y="M.top + ev.lane * 13 + 8"
            :text-anchor="ev.anchor" class="mlc-eventlabel">{{ ev.label }}</text>
        </g>
        <line v-if="hover" :x1="hover.px" :x2="hover.px" :y1="topPad" :y2="H - M.bottom" class="mlc-crosshair" />
        <path v-for="s in paths" :key="s.name" :d="s.d" :stroke="s.color" class="mlc-line" />
        <template v-if="hover">
          <circle v-for="r in hoverRows" :key="'h' + r.name" :cx="hover.px" :cy="yPos(r.value)" r="3.5" :fill="r.color" class="mlc-pt" />
        </template>
        <template v-if="showEndLabels">
          <text v-for="s in endLabels" :key="'lbl' + s.name" :x="s.label.x" :y="s.label.y" :text-anchor="s.label.anchor" dominant-baseline="middle" :fill="s.color" class="mlc-endlbl">{{ s.name }}</text>
        </template>
        <text :x="M.left + IW / 2" :y="H - 4" text-anchor="middle" class="mlc-axislabel">{{ xLabel }}</text>
        <text :x="14" :y="topPad + IH / 2" text-anchor="middle" class="mlc-axislabel" :transform="`rotate(-90 14 ${topPad + IH / 2})`">{{ yLabel }}</text>
      </svg>
      <div v-if="hover && hoverRows.length" class="mlc-tooltip" :style="{ left: tooltipLeftPct + '%' }" data-testid="mlc-tooltip">
        <div class="mlc-tt-x">{{ xLabel || 'x' }}: {{ hoverX(hover.key) }}</div>
        <div v-for="r in hoverRows" :key="'tt' + r.name" class="mlc-tt-row">
          <i class="mlc-dot" :style="{ background: r.color }" /><span class="mlc-tt-name">{{ r.name }}</span>
          <span class="mlc-tt-val">{{ formatValue(r.value) }}</span>
        </div>
      </div>
    </div>
  </div>
</template>

<style scoped>
.mlc { position: relative; width: 100%; }
.mlc-legend { display: flex; flex-wrap: wrap; gap: 0.4rem 0.9rem; margin-bottom: 0.4rem; font-size: 0.78rem; color: var(--text); }
.mlc-leg { display: inline-flex; align-items: center; gap: 0.3rem; }
.mlc-dot { width: 0.7rem; height: 0.7rem; border-radius: 50%; display: inline-block; flex-shrink: 0; }
.mlc-empty { color: var(--muted); font-size: 0.85rem; padding: 1rem; }
.mlc-wrap { position: relative; }
.mlc-svg { width: 100%; height: auto; display: block; touch-action: pan-y; }
.mlc-grid line { stroke: var(--border); stroke-width: 0.5; }
.mlc-tick { fill: var(--muted); font-size: 10px; }
.mlc-axislabel { fill: var(--muted); font-size: 11px; font-weight: 600; }
.mlc-line { fill: none; stroke-width: 2; stroke-linejoin: round; stroke-linecap: round; }
.mlc-eventline { stroke: var(--muted); stroke-width: 1; stroke-dasharray: 2 3; opacity: 0.75; }
.mlc-eventlabel { font-size: 9.5px; fill: var(--muted); }
.mlc-event:hover .mlc-eventline { opacity: 1; stroke: var(--fg, currentColor); }
.mlc-event:hover .mlc-eventlabel { fill: var(--fg, currentColor); }
.mlc-crosshair { stroke: var(--muted); stroke-width: 1; stroke-dasharray: 3 3; opacity: 0.7; }
.mlc-pt { stroke: var(--surface); stroke-width: 1.5; }
.mlc-endlbl { font-size: 10px; font-weight: 600; }
.mlc-tooltip { position: absolute; top: 0; transform: translateX(-50%); background: var(--bg); border: 1px solid var(--border); border-radius: var(--radius); padding: 0.4rem 0.55rem; font-size: 0.75rem; pointer-events: none; box-shadow: 0 4px 14px rgba(0,0,0,0.12); min-width: 8rem; z-index: 5; }
.mlc-tt-x { color: var(--muted); font-weight: 600; margin-bottom: 0.2rem; }
.mlc-tt-row { display: flex; align-items: center; gap: 0.35rem; }
.mlc-tt-name { flex: 1; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.mlc-tt-val { font-weight: 600; font-variant-numeric: tabular-nums; }
</style>
