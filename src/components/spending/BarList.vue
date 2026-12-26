<script setup>
/**
 * A ranked list drawn as bars: one row per item, its name and amount in
 * text, a bar beneath at its share of the largest. One hue, since the bars
 * compare one measure; the amounts are printed, so the list reads without
 * the bars (and is its own table for a screen reader).
 *
 * A row is a link (`to`), a button (`selectable`: emits `select` with its
 * key, and the selected row is marked) or plain text.
 */
import { computed } from 'vue'

const props = defineProps({
  // [{ key, label, value, note?, to? }]
  rows: { type: Array, required: true },
  format: { type: Function, required: true },
  testid: { type: String, required: true },
  selectable: { type: Boolean, default: false },
  selected: { type: String, default: null },
  // Accessible name of a selectable row: (row) => string.
  selectLabel: { type: Function, default: null },
})
const emit = defineEmits(['select'])

const top = computed(() => Math.max(0, ...props.rows.map((r) => Number(r.value) || 0)))

/** The bar's length; a value too small to see keeps a sliver. */
function width(value) {
  const v = Number(value) || 0
  if (!top.value || v <= 0) return '0%'
  return `${Math.max(0.6, (v / top.value) * 100)}%`
}
</script>

<template>
  <ol class="bl" :data-testid="testid">
    <li v-for="r in rows" :key="r.key" class="bl-row" :class="{ on: selectable && r.key === selected }">
      <router-link v-if="r.to" :to="r.to" class="bl-hit" :data-testid="`${testid}-${r.key}`">
        <span class="bl-line"><span class="bl-label">{{ r.label }}</span><span class="bl-value">{{ format(r.value) }}</span></span>
        <span class="bl-track" aria-hidden="true"><span class="bl-bar" :style="{ width: width(r.value) }" /></span>
        <span v-if="r.note" class="bl-note">{{ r.note }}</span>
      </router-link>
      <button
        v-else-if="selectable" type="button" class="bl-hit" :aria-pressed="r.key === selected"
        :aria-label="selectLabel ? selectLabel(r) : undefined" :data-testid="`${testid}-${r.key}`"
        @click="emit('select', r.key)"
      >
        <span class="bl-line"><span class="bl-label">{{ r.label }}</span><span class="bl-value">{{ format(r.value) }}</span></span>
        <span class="bl-track" aria-hidden="true"><span class="bl-bar" :style="{ width: width(r.value) }" /></span>
        <span v-if="r.note" class="bl-note">{{ r.note }}</span>
      </button>
      <div v-else class="bl-hit" :data-testid="`${testid}-${r.key}`">
        <span class="bl-line"><span class="bl-label">{{ r.label }}</span><span class="bl-value">{{ format(r.value) }}</span></span>
        <span class="bl-track" aria-hidden="true"><span class="bl-bar" :style="{ width: width(r.value) }" /></span>
        <span v-if="r.note" class="bl-note">{{ r.note }}</span>
      </div>
    </li>
  </ol>
</template>

<style scoped>
.bl { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: 0.15rem; }
.bl-hit {
  display: flex; flex-direction: column; gap: 0.25rem; width: 100%;
  padding: 0.4rem 0.45rem; border: 0; border-radius: var(--radius); background: none;
  color: var(--text); font: inherit; text-align: left; text-decoration: none;
}
a.bl-hit, button.bl-hit { cursor: pointer; }
a.bl-hit:hover, a.bl-hit:focus-visible, button.bl-hit:hover, button.bl-hit:focus-visible {
  background: var(--accent-bg, rgba(10, 102, 194, 0.06));
}
.bl-row.on .bl-hit { background: var(--accent-bg, rgba(10, 102, 194, 0.08)); }
.bl-row.on .bl-label { font-weight: 700; }
.bl-line { display: flex; justify-content: space-between; align-items: baseline; gap: 0.75rem; }
.bl-label { font-size: 0.9rem; min-width: 0; overflow-wrap: anywhere; }
.bl-value { font-size: 0.85rem; font-variant-numeric: tabular-nums; white-space: nowrap; color: var(--text); }
.bl-track { display: block; height: 8px; border-radius: 0 4px 4px 0; background: color-mix(in srgb, var(--border) 55%, transparent); overflow: hidden; }
.bl-bar { display: block; height: 100%; border-radius: 0 4px 4px 0; background: var(--accent, #0a66c2); }
.bl-note { font-size: 0.74rem; color: var(--muted); }
</style>
