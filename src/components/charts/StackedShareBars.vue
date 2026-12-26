<script setup>
/**
 * One 100% bar per row, split into parts: what a whole is made of, row by
 * row (each wealth group's assets by kind, say). Parts keep a fixed order
 * and the categorical hue of their position, so a kind has one colour in
 * every row; a part too thin to see stays in the tooltip and the table.
 *
 * A negative part (a group whose debts exceed its assets) counts in the
 * whole it belongs to, so every other part's share is its true share, but
 * it has no width to draw: the bar spans the positive parts, and the table
 * shows the negative one.
 *
 * Props:
 *   rows:  [{ key, label, parts: { [partKey]: number }, note?, format? }]
 *   parts: [{ key, label, color? }] // order = stacking order = colour order
 *   formatValue: (n) => string      // a part's amount, in the tooltip and table;
 *                                   // a row's own `format` wins
 *   tableLabel: caption of the table view
 */
import { computed, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { categorical } from '../../utils/vizPalette.js'

const props = defineProps({
  rows: { type: Array, default: () => [] },
  parts: { type: Array, default: () => [] },
  formatValue: { type: Function, default: (v) => Number(v).toLocaleString() },
  tableLabel: { type: String, default: '' },
})

const { locale } = useI18n()

/** A part narrower than this is left out of the bar: it would be a gap. */
const MIN_VISIBLE = 0.004

const colored = computed(() => props.parts.map((p, i) => ({ ...p, color: p.color || categorical(i) })))

const bars = computed(() => props.rows.map((row) => {
  const total = colored.value.reduce((s, p) => s + (row.parts[p.key] || 0), 0)
  const segments = colored.value.map((p) => {
    const value = row.parts[p.key] || 0
    return { ...p, value, share: total > 0 ? value / total : 0 }
  })
  // Where a drawn part's middle falls along the bar, which spans the
  // positive shares only.
  const drawn = segments.reduce((s, seg) => s + Math.max(0, seg.share), 0) || 1
  let start = 0
  for (const seg of segments) {
    const width = Math.max(0, seg.share) / drawn
    seg.mid = start + width / 2
    start += width
  }
  return { ...row, total, segments, fmt: row.format || props.formatValue,
           visible: segments.filter((s) => s.share >= MIN_VISIBLE) }
}))

const pct = (x) => new Intl.NumberFormat(locale.value, {
  style: 'percent', maximumFractionDigits: Math.abs(x) < 0.1 ? 1 : 0,
}).format(x)

const hover = ref(null)
const show = (row, seg) => { hover.value = { row: row.key, seg } }
</script>

<template>
  <div class="ssb" data-testid="stacked-share-bars">
    <ul class="ssb-legend">
      <li v-for="p in colored" :key="p.key"><i :style="{ background: p.color }" />{{ p.label }}</li>
    </ul>
    <div v-for="row in bars" :key="row.key" class="ssb-row" :data-testid="`ssb-row-${row.key}`">
      <span class="ssb-label">{{ row.label }}</span>
      <div class="ssb-track" @mouseleave="hover = null">
        <button
          v-for="seg in row.visible" :key="seg.key" type="button" class="ssb-seg"
          :style="{ flexGrow: seg.share, background: seg.color }"
          :aria-label="`${row.label}, ${seg.label}: ${pct(seg.share)}, ${row.fmt(seg.value)}`"
          @pointerenter="show(row, seg)" @focus="show(row, seg)" @blur="hover = null"
        />
        <output
          v-if="hover && hover.row === row.key" class="ssb-tip"
          :style="{ left: `${Math.min(88, Math.max(12, hover.seg.mid * 100))}%` }"
        >
          <i :style="{ background: hover.seg.color }" />
          <span>{{ hover.seg.label }}</span>
          <strong>{{ pct(hover.seg.share) }}</strong>
          <span class="ssb-tip-v">{{ row.fmt(hover.seg.value) }}</span>
        </output>
      </div>
      <span v-if="row.note" class="ssb-note">{{ row.note }}</span>
    </div>
    <details class="ssb-table">
      <summary>{{ tableLabel }}</summary>
      <div class="ssb-scroll">
        <table>
          <thead>
            <tr><td />
              <th v-for="row in bars" :key="row.key" scope="col">{{ row.label }}</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="(p, i) in colored" :key="p.key">
              <th scope="row">{{ p.label }}</th>
              <td v-for="row in bars" :key="row.key">
                {{ row.fmt(row.segments[i].value) }}
                <span class="ssb-share">{{ pct(row.segments[i].share) }}</span>
              </td>
            </tr>
          </tbody>
        </table>
      </div>
    </details>
  </div>
</template>

<style scoped>
.ssb { display: flex; flex-direction: column; gap: 0.45rem; }
.ssb-legend { list-style: none; margin: 0 0 0.25rem; padding: 0; display: flex; flex-wrap: wrap;
  gap: 0.3rem 0.9rem; font-size: 0.78rem; }
.ssb-legend li { display: inline-flex; align-items: center; gap: 0.3rem; }
.ssb-legend i, .ssb-tip i { width: 0.7rem; height: 0.7rem; border-radius: 2px; display: inline-block; }
.ssb-row { display: grid; grid-template-columns: 7.5rem 1fr 6.5rem; align-items: center; gap: 0.6rem; }
.ssb-label { font-size: 0.82rem; }
.ssb-note { font-size: 0.78rem; color: var(--muted); text-align: right; font-variant-numeric: tabular-nums; }
.ssb-track { position: relative; display: flex; gap: 2px; height: 1.35rem; }
.ssb-seg { flex-basis: 0; min-width: 0; cursor: default; border: 0; padding: 0; margin: 0; font: inherit; }
.ssb-seg:first-child { border-radius: 4px 0 0 4px; }
.ssb-seg:last-child { border-radius: 0 4px 4px 0; }
.ssb-seg:focus-visible { outline: 2px solid var(--text); outline-offset: 1px; }
.ssb-tip { position: absolute; bottom: calc(100% + 4px); transform: translateX(-50%); z-index: 5;
  display: flex; align-items: center; gap: 0.35rem; white-space: nowrap; pointer-events: none;
  background: var(--bg); border: 1px solid var(--border); border-radius: var(--radius);
  padding: 0.25rem 0.5rem; font-size: 0.75rem; box-shadow: 0 4px 14px rgba(0, 0, 0, 0.12); }
.ssb-tip strong, .ssb-tip-v { font-variant-numeric: tabular-nums; }
.ssb-tip-v { color: var(--muted); }
.ssb-table { margin-top: 0.4rem; font-size: 0.8rem; }
.ssb-table summary { cursor: pointer; color: var(--muted); }
.ssb-scroll { overflow-x: auto; }
.ssb-table table { border-collapse: collapse; margin-top: 0.4rem; min-width: 100%; }
.ssb-table th, .ssb-table td { padding: 0.25rem 0.5rem; text-align: right; white-space: nowrap;
  border-bottom: 1px solid var(--border); font-variant-numeric: tabular-nums; }
.ssb-table th[scope="row"] { text-align: left; }
.ssb-share { color: var(--muted); margin-left: 0.3rem; }
@media (max-width: 34rem) {
  .ssb-row { grid-template-columns: 1fr; gap: 0.2rem; }
  .ssb-note { text-align: left; }
}
</style>
