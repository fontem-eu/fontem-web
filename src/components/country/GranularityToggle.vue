<script setup>
/**
 * Per month or per year, for a trade timeline. The parent owns the value
 * (it lives in the URL); this only shows it and asks for a change.
 */
defineProps({
  value: { type: String, required: true },   // 'month' | 'year'
})
defineEmits(['change'])
</script>

<template>
  <fieldset class="gt-seg">
    <legend class="sr-only">{{ $t('country.granularity') }}</legend>
    <button
      v-for="g in ['month', 'year']"
      :key="g"
      type="button"
      :class="{ on: value === g }"
      :aria-pressed="value === g"
      :data-testid="`granularity-${g}`"
      @click="$emit('change', g)"
    >
      {{ $t(`country.by_${g}`) }}
    </button>
  </fieldset>
</template>

<style scoped>
.gt-seg { display: inline-flex; border: 1px solid var(--border, rgba(127, 127, 127, 0.3)); border-radius: var(--radius);
  overflow: hidden; margin: 0; padding: 0; min-width: 0; }
.gt-seg button { border: 0; background: none; padding: 0.25rem 0.7rem; font: inherit; font-size: 0.85rem; cursor: pointer; color: var(--ink); }
.gt-seg button.on { background: var(--accent); color: var(--on-accent); }
</style>
