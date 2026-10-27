<script setup>
/**
 * A word-sized line: the shape of a short series beside a figure in a table
 * row, where a full chart would drown the table. No axes on purpose — the
 * exact values are one click away; the shape (steady, rising, stopped dead)
 * is what a sparkline is for. Zeros are drawn as zeros: a month with no
 * trade is information, not a gap.
 */
import { computed } from 'vue'

const props = defineProps({
  values: { type: Array, default: () => [] },
  width: { type: Number, default: 72 },
  height: { type: Number, default: 18 },
  label: { type: String, default: '' },
})

const points = computed(() => {
  const vs = props.values.map((v) => (Number.isFinite(+v) ? +v : 0))
  if (vs.length < 2) return ''
  const max = Math.max(...vs)
  const step = (props.width - 2) / (vs.length - 1)
  const y = (v) => (max > 0 ? props.height - 1 - (v / max) * (props.height - 2) : props.height - 1)
  return vs.map((v, i) => `${(1 + i * step).toFixed(1)},${y(v).toFixed(1)}`).join(' ')
})
</script>

<template>
  <svg
    v-if="points"
    class="sparkline"
    :width="width"
    :height="height"
    :viewBox="`0 0 ${width} ${height}`"
    role="img"
    :aria-label="label"
  >
    <polyline :points="points" fill="none" stroke="currentColor" stroke-width="1.25" />
  </svg>
</template>

<style scoped>
.sparkline { color: var(--accent, #2563eb); vertical-align: middle; }
</style>
