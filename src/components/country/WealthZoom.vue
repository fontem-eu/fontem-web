<script setup>
/**
 * Who holds a country's wealth, zooming into the top (utils/wealthLadder.js).
 *
 * The first level is every adult: one bar of people, one of wealth, split
 * into the bottom 50%, the middle 40% and the top 10%. Each level below
 * opens the top group of the one above into a full-width bar of its own,
 * split into the richest tenth of it and the rest: the top 10% into the next
 * 9% and the top 1%, the top 1% into the next 0.9% and the top 0.1%, and so
 * on. A level's parts add up to the group it opens, so no share is counted
 * twice; a band joins each bar to the part it opens.
 *
 * Every figure is a share of ALL the country's net wealth, whatever the
 * level; a bar's width is its part of the group the level opens.
 *
 * Props:
 *   base, zooms, bands: ladder(groups)
 *   adults:   all adults
 *   average:  the average adult's wealth (the table's total row)
 *   label:    (group) => 'Top 1%'
 *   pct, money, people: formatters
 */
import { computed, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { inkFor, SEQUENTIAL_BLUE } from '../../utils/vizPalette.js'

const props = defineProps({
  base: { type: Array, required: true },
  zooms: { type: Array, default: () => [] },
  bands: { type: Array, default: () => [] },
  adults: { type: Number, default: null },
  average: { type: Number, default: null },
  label: { type: Function, required: true },
  pct: { type: Function, required: true },
  money: { type: Function, required: true },
  people: { type: Function, required: true },
})

const { t } = useI18n()

// Ordered groups, one hue light → dark. The base's three steps, and in each
// zoom the rest and its richest tenth.
const BASE = [SEQUENTIAL_BLUE[2], SEQUENTIAL_BLUE[3], SEQUENTIAL_BLUE[5]]
const ZOOM = [SEQUENTIAL_BLUE[3], SEQUENTIAL_BLUE[5]]
/** Wider than this, a part carries its share inside the bar. */
const LABEL_INSIDE = 0.13
/** Narrower than this (a bottom half in debt has none), a part is left out
 *  of the bar; its legend entry and the table keep its figures. */
const MIN_VISIBLE = 0.004

/** Parts of a bar, each as wide as `weigh` says; a negative weight (a
 *  group that owes more than it owns) has no width but keeps its figures. */
function bar(groups, colors, weigh) {
  const drawn = groups.reduce((s, g) => s + Math.max(0, weigh(g) || 0), 0) || 1
  return groups.map((g, i) => {
    const width = Math.max(0, weigh(g) || 0) / drawn
    return { ...g, key: g.group, name: props.label(g.group), color: colors[i], ink: inkFor(colors[i]), width }
  })
}

const levels = computed(() => {
  const out = []
  if (props.base.length) {
    out.push({
      key: 'all', heading: t('wealth.level_all'), note: null,
      rows: [
        { key: 'adults', label: t('wealth.adults'),
          parts: bar(props.base, BASE, (g) => g.fraction).map((p) => ({ ...p, inside: props.pct(p.fraction, 0) })) },
        { key: 'wealth', label: t('wealth.wealth'),
          parts: bar(props.base, BASE, (g) => g.share).map((p) => ({ ...p, inside: props.pct(p.share) })) },
      ],
    })
  }
  for (const z of props.zooms) {
    const parts = bar([z.rest, z.child], ZOOM, (g) => g.share)
      .map((p) => ({ ...p, inside: props.pct(p.share) }))
    const ofParent = z.parent.share > 0 && z.child.share != null ? z.child.share / z.parent.share : null
    out.push({
      key: z.parent.group,
      heading: t('wealth.level_zoom', { group: props.label(z.parent.group) }),
      note: ofParent == null ? null : t('wealth.level_note', { share: props.pct(ofParent, 0) }),
      rows: [{ key: 'wealth', label: t('wealth.wealth'), parts }],
    })
  }
  return out
})

/** Where the zoom band leaves the bar above: the start of its last part. */
const bandFrom = (level) => {
  const parts = level.rows.at(-1).parts
  return Math.max(0, Math.min(100, (1 - (parts.at(-1)?.width ?? 0)) * 100))
}

const hover = ref(null)
const show = (level, row, part) => {
  const before = row.parts.slice(0, row.parts.indexOf(part)).reduce((s, p) => s + p.width, 0)
  hover.value = { level: level.key, row: row.key, part, mid: (before + part.width / 2) * 100 }
}
const isHovered = (level, row) => hover.value?.level === level.key && hover.value?.row === row.key
</script>

<template>
  <div class="wz" data-testid="wealth-zoom">
    <div v-for="(level, li) in levels" :key="level.key" class="wz-level" :data-testid="`wealth-zoom-${level.key}`">
      <div class="wz-head">
        <strong class="wz-heading">{{ level.heading }}</strong>
        <span v-if="level.note" class="wz-note">{{ level.note }}</span>
      </div>
      <div v-for="row in level.rows" :key="row.key" class="wz-row">
        <span class="wz-rowlabel">{{ row.label }}</span>
        <div class="wz-track" @mouseleave="hover = null">
          <button
            v-for="p in row.parts.filter((x) => x.width >= MIN_VISIBLE)" :key="p.key" type="button" class="wz-seg"
            :style="{ flexGrow: p.width, background: p.color, color: p.ink }"
            :aria-label="`${level.heading}, ${p.name}: ${pct(p.share)} ${$t('wealth.of_wealth')}`"
            @pointerenter="show(level, row, p)" @focus="show(level, row, p)" @blur="hover = null"
          >
            <span v-if="p.width >= LABEL_INSIDE" class="wz-in">{{ p.inside }}</span>
          </button>
          <output
            v-if="isHovered(level, row)" class="wz-tip"
            :style="{ left: `${Math.min(80, Math.max(20, hover.mid))}%` }"
          >
            <span class="wz-tip-head"><i :style="{ background: hover.part.color }" />{{ hover.part.name }}</span>
            <span><strong>{{ pct(hover.part.share) }}</strong> {{ $t('wealth.of_wealth') }}</span>
            <span>{{ $t('wealth.col_adults') }}: {{ people(hover.part.adults) }}</span>
            <span v-if="hover.part.threshold_eur != null">{{ $t('wealth.col_threshold') }}: {{ money(hover.part.threshold_eur) }}</span>
            <span v-if="hover.part.average_eur != null">{{ $t('wealth.col_average') }}: {{ money(hover.part.average_eur) }}</span>
          </output>
        </div>
      </div>
      <ul class="wz-legend">
        <li v-for="p in level.rows.at(-1).parts" :key="p.key">
          <i :style="{ background: p.color }" />
          <span>{{ p.name }}</span>
          <strong>{{ pct(p.share) }}</strong>
        </li>
      </ul>
      <svg
        v-if="li < levels.length - 1" class="wz-band" viewBox="0 0 100 10" preserveAspectRatio="none"
        aria-hidden="true"
      >
        <polygon :points="`${bandFrom(level)},0 100,0 100,10 0,10`" />
      </svg>
    </div>

    <details class="wz-table">
      <summary>{{ $t('wealth.show_table') }}</summary>
      <div class="wz-scroll">
        <table data-testid="wealth-groups">
          <caption>{{ $t('wealth.top_heading') }}</caption>
          <thead>
            <tr>
              <th scope="col">{{ $t('wealth.col_group') }}</th>
              <th scope="col">{{ $t('wealth.col_adults') }}</th>
              <th scope="col">{{ $t('wealth.col_threshold') }}</th>
              <th scope="col">{{ $t('wealth.col_average') }}</th>
              <th scope="col">{{ $t('wealth.col_share') }}</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="g in bands" :key="g.group">
              <th scope="row">{{ label(g.group) }}</th>
              <td>{{ people(g.adults) }}</td>
              <td>{{ g.threshold_eur == null ? '—' : money(g.threshold_eur) }}</td>
              <td>{{ g.average_eur == null ? '—' : money(g.average_eur) }}</td>
              <td>{{ pct(g.share) }}</td>
            </tr>
          </tbody>
          <tfoot>
            <tr>
              <th scope="row">{{ $t('wealth.level_all') }}</th>
              <td>{{ people(adults) }}</td>
              <td>—</td>
              <td>{{ average == null ? '—' : money(average) }}</td>
              <td>{{ pct(1) }}</td>
            </tr>
          </tfoot>
        </table>
      </div>
    </details>
  </div>
</template>

<style scoped>
.wz { display: flex; flex-direction: column; }
.wz-level { display: flex; flex-direction: column; gap: 0.3rem; }
.wz-head { display: flex; flex-wrap: wrap; align-items: baseline; gap: 0.25rem 0.75rem; }
.wz-heading { font-size: 0.85rem; }
.wz-note { font-size: 0.78rem; color: var(--muted); }
.wz-row { display: grid; grid-template-columns: 4.5rem 1fr; align-items: center; gap: 0.6rem; }
.wz-rowlabel { font-size: 0.78rem; color: var(--muted); }
.wz-track { position: relative; display: flex; gap: 2px; height: 1.6rem; }
.wz-seg { flex-basis: 0; min-width: 0; border: 0; padding: 0; margin: 0; font: inherit; cursor: default;
  display: flex; align-items: center; justify-content: center; overflow: hidden; }
.wz-seg:first-child { border-radius: 4px 0 0 4px; }
.wz-seg:last-child { border-radius: 0 4px 4px 0; }
.wz-seg:focus-visible { outline: 2px solid var(--text); outline-offset: 1px; }
.wz-in { font-size: 0.74rem; font-weight: 600; font-variant-numeric: tabular-nums; white-space: nowrap; }
.wz-legend { list-style: none; margin: 0 0 0 5.1rem; padding: 0; display: flex; flex-wrap: wrap;
  gap: 0.2rem 1rem; font-size: 0.78rem; }
.wz-legend li { display: inline-flex; align-items: center; gap: 0.3rem; }
.wz-legend strong { font-variant-numeric: tabular-nums; }
.wz-legend i, .wz-tip i { width: 0.7rem; height: 0.7rem; border-radius: 2px; display: inline-block; }
/* The band from the part a level opens to the bar below it. */
.wz-band { display: block; width: calc(100% - 5.1rem); margin-left: 5.1rem; height: 1.4rem; }
.wz-band { color: var(--muted); }
.wz-band polygon { fill: currentColor; opacity: 0.16; }
.wz-tip { position: absolute; bottom: calc(100% + 4px); transform: translateX(-50%); z-index: 5;
  display: flex; flex-direction: column; gap: 0.1rem; white-space: nowrap; pointer-events: none;
  background: var(--bg); border: 1px solid var(--border); border-radius: 6px; color: var(--text);
  padding: 0.35rem 0.55rem; font-size: 0.75rem; box-shadow: 0 4px 14px rgba(0, 0, 0, 0.12);
  font-variant-numeric: tabular-nums; }
.wz-tip-head { display: inline-flex; align-items: center; gap: 0.35rem; font-weight: 600; }
.wz-table { margin-top: 0.7rem; font-size: 0.8rem; }
.wz-table summary { cursor: pointer; color: var(--muted); }
.wz-scroll { overflow-x: auto; }
.wz-table table { border-collapse: collapse; margin-top: 0.4rem; width: 100%; font-size: 0.84rem; }
.wz-table caption { text-align: left; font-weight: 600; padding-bottom: 0.3rem; }
.wz-table th, .wz-table td { padding: 0.3rem 0.6rem; text-align: right; white-space: nowrap;
  border-bottom: 1px solid var(--border, rgba(127, 127, 127, 0.25)); font-variant-numeric: tabular-nums; }
.wz-table th[scope="row"] { text-align: left; }
.wz-table thead th { font-size: 0.75rem; color: var(--muted); font-weight: 600; }
.wz-table tfoot th, .wz-table tfoot td { font-weight: 600; border-bottom: 0; }
@media (max-width: 34rem) {
  .wz-row { grid-template-columns: 1fr; gap: 0.15rem; }
  .wz-legend { margin-left: 0; }
  .wz-band { width: 100%; margin-left: 0; }
}
</style>
