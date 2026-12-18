<script setup>
/**
 * The Parliament's seats as its chamber draws them: a dot a seat, in rows on
 * a half circle, each political group a wedge in its own colour, the largest
 * first. A dot picks its group; the legend beside it says the same in words,
 * so the picture is a shortcut and never the only way in.
 */
import { computed } from 'vue'
import { groupColour } from './groups.js'
import { seatsOf } from './hemicycle.js'

const props = defineProps({
  /** [{code, name, seats}], in the order the wedges go, left to right. */
  groups: { type: Array, required: true },
  /** The group picked, if any: the others are dimmed. */
  selected: { type: String, default: '' },
  /** What the picture shows, for screen readers. */
  label: { type: String, required: true },
})
const emit = defineEmits(['select'])

const seats = computed(() => seatsOf(props.groups))
const dimmed = (group) => Boolean(props.selected) && group !== props.selected
</script>

<template>
  <svg
    class="hc"
    viewBox="-1.06 -0.04 2.12 1.1"
    role="img"
    :aria-label="label"
    data-testid="hemicycle"
  >
    <circle
      v-for="(seat, i) in seats"
      :key="i"
      :cx="seat.x"
      :cy="seat.y"
      :r="seat.r"
      :fill="groupColour(seat.group)"
      :opacity="dimmed(seat.group) ? 0.18 : 1"
      class="hc-seat"
      data-testid="hemicycle-seat"
      @click="emit('select', seat.group === selected ? '' : seat.group)"
    />
  </svg>
</template>

<style scoped>
.hc { display: block; width: 100%; max-width: 560px; height: auto; margin: 0 auto; }
.hc-seat { cursor: pointer; transition: opacity 0.15s; }
</style>
