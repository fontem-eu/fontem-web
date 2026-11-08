<script setup>
/**
 * What an answer is doing while it is written: the steps already done, the one
 * now, how long it has taken, and after a while how long these usually take.
 * The step texts come from the stream's own events (utils/answerProgress.js).
 */
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'

const props = defineProps({
  current: { type: Object, default: null },
  done: { type: Array, default: () => [] },
  seconds: { type: Number, default: 0 },
})

const { t } = useI18n()

// The last few, so a long turn doesn't push the answer down the page.
const SHOWN = 4
// After this long, say how long these usually take.
const PATIENCE_AFTER = 15

const recent = computed(() => props.done.slice(-SHOWN))
const say = (step) => (step ? t(`ask.progress.${step.key}`, step.params || {}) : '')
</script>

<template>
  <div class="answer-progress" data-testid="ask-progress">
    <ol v-if="recent.length" class="answer-progress__done" data-testid="ask-steps">
      <li v-for="(step, i) in recent" :key="i">{{ say(step) }}</li>
    </ol>
    <p class="answer-progress__now">
      <span class="answer-progress__spinner" aria-hidden="true" />
      <span data-testid="ask-step" :data-step="current?.key">{{ say(current) }}</span>
      <span class="answer-progress__time" aria-hidden="true">{{ t('ask.progress.elapsed', { s: seconds }) }}</span>
    </p>
    <p v-if="seconds >= PATIENCE_AFTER" class="answer-progress__patience" data-testid="ask-patience">
      {{ t('ask.progress.patience') }}
    </p>
  </div>
</template>

<style scoped>
.answer-progress { margin: 0.25rem 0 0.75rem; font-size: 0.9rem; }
.answer-progress__done { list-style: none; margin: 0 0 0.25rem; padding: 0; opacity: 0.6; }
.answer-progress__done li { padding-left: 1.4rem; position: relative; overflow-wrap: anywhere; }
.answer-progress__done li::before { content: '✓'; position: absolute; left: 0.2rem; }
.answer-progress__now { display: flex; align-items: center; gap: 0.5rem; margin: 0; opacity: 0.9; overflow-wrap: anywhere; }
.answer-progress__time { margin-left: auto; opacity: 0.6; font-variant-numeric: tabular-nums; white-space: nowrap; }
.answer-progress__patience { margin: 0.35rem 0 0; opacity: 0.6; font-size: 0.85rem; }
.answer-progress__spinner {
  flex: none; width: 0.9rem; height: 0.9rem; border-radius: 50%;
  border: 2px solid var(--border, #d0d7de); border-top-color: var(--accent, #0969da);
  animation: answer-progress-spin 0.8s linear infinite;
}
@keyframes answer-progress-spin { to { transform: rotate(360deg); } }
@media (prefers-reduced-motion: reduce) { .answer-progress__spinner { animation: none; } }
</style>
