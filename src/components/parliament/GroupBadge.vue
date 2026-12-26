<script setup>
/** A political group: its colour and its short name, the full one on hover. */
import { computed } from 'vue'
import { groupColour } from './groups.js'

const props = defineProps({
  code: { type: String, default: '' },
  name: { type: String, default: '' },
})
const colour = computed(() => groupColour(props.code))
</script>

<template>
  <span v-if="code" class="gb" :title="name || undefined" data-testid="group-badge">
    <span class="gb-dot" :style="{ background: colour }" aria-hidden="true" />
    <span translate="no">{{ code }}</span>
  </span>
</template>

<style scoped>
.gb {
  display: inline-flex; align-items: center; gap: 0.35rem; white-space: nowrap;
  padding: 0.1rem 0.5rem; border: 1px solid var(--border); border-radius: var(--radius-sm);
  font-size: 0.8rem; font-weight: 600; color: var(--text); background: var(--surface);
}
.gb-dot { width: 0.6rem; height: 0.6rem; border-radius: 50%; flex: none; }
</style>
