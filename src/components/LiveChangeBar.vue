<script setup>
/**
 * A bar above an editor saying the thing changed under it — by the
 * assistant or somebody else — with what to do about it. Used where an
 * edit in progress must not be overwritten silently: the query editor,
 * the plot builder, the story editor.
 *
 * Without action labels it is just a notice ("Updated by the assistant").
 */
defineProps({
  message: { type: String, required: true },
  primaryLabel: { type: String, default: '' },
  secondaryLabel: { type: String, default: '' },
  tone: { type: String, default: 'warn' }, // warn | info
  testId: { type: String, default: 'live-change-bar' },
})
const emit = defineEmits(['primary', 'secondary'])
</script>

<template>
  <div class="live-bar" :class="`live-bar--${tone}`" aria-live="polite" :data-testid="testId">
    <span class="live-bar__msg">{{ message }}</span>
    <span v-if="primaryLabel || secondaryLabel" class="live-bar__actions">
      <button
        v-if="primaryLabel" type="button" class="live-bar__btn live-bar__btn--primary"
        :data-testid="`${testId}-primary`" @click="emit('primary')"
      >{{ primaryLabel }}</button>
      <button
        v-if="secondaryLabel" type="button" class="live-bar__btn"
        :data-testid="`${testId}-secondary`" @click="emit('secondary')"
      >{{ secondaryLabel }}</button>
    </span>
  </div>
</template>

<style scoped>
.live-bar {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 0.5rem;
  margin: 0 0 0.6rem;
  padding: 0.5rem 0.75rem;
  border: 1px solid color-mix(in srgb, var(--accent) 45%, var(--border));
  border-radius: var(--radius);
  background: color-mix(in srgb, var(--accent) 8%, var(--surface));
  color: var(--text);
  font-size: 0.88rem;
}
.live-bar--info { border-color: var(--border); background: var(--surface); color: var(--muted); }
.live-bar__actions { display: inline-flex; gap: 0.4rem; }
.live-bar__btn {
  padding: 0.25rem 0.65rem;
  border: 1px solid var(--border);
  border-radius: var(--radius);
  background: var(--surface);
  color: var(--text);
  font: inherit;
  font-size: 0.85rem;
  cursor: pointer;
}
.live-bar__btn:hover { border-color: var(--accent); color: var(--accent); }
.live-bar__btn--primary { border-color: var(--cta); background: var(--cta); color: var(--bg); }
.live-bar__btn--primary:hover { color: var(--bg); filter: brightness(1.05); }
.live-bar__btn:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; }
</style>
