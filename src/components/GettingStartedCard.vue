<script setup>
/**
 * The Getting started checklist: the eight things worth doing first, ticked
 * off as they are done (src/onboarding/catalogue.js), each a link to where
 * it is done.
 *
 * On the feed it is an offer, so it can be hidden and goes once everything
 * is ticked. On your own profile it is a record, so it stays.
 */
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { isAuthed } from '../api/session.js'
import { hideChecklist, markTour, useOnboarding } from '../composables/useOnboarding.js'
import { requestAssist } from '../composables/useAssistantContext.js'
import { runTour } from '../composables/useTour.js'

const props = defineProps({
  /** 'feed' — dismissible, gone when complete; 'profile' — always there. */
  place: { type: String, default: 'feed' },
})

const { t } = useI18n()
const { state, checklist, progress } = useOnboarding()

const complete = computed(() => progress.value.done === progress.value.total)
const shown = computed(() => {
  if (typeof localStorage === 'undefined' || !isAuthed.value || !state.loaded) return false
  if (props.place === 'profile') return true
  return !state.local.hidden && !complete.value
})
const percent = computed(() => Math.round((100 * progress.value.done) / progress.value.total))

function act(item) {
  if (item.action === 'assistant') requestAssist({ prompt: '' })
}

function showMeAround() {
  void runTour('account', { t, onEnd: (outcome) => markTour('account', outcome) })
}
</script>

<template>
  <section v-if="shown" class="gs" :class="`gs--${place}`" data-testid="getting-started">
    <header class="gs-head">
      <h2 class="gs-title">{{ t('achievements.getting_started') }}</h2>
      <span class="gs-count" data-testid="getting-started-progress">
        {{ t('achievements.progress', { done: progress.done, total: progress.total }) }}
      </span>
    </header>
    <progress
      class="gs-bar"
      :value="progress.done"
      :max="progress.total"
      :aria-label="t('achievements.getting_started')"
    >
      {{ percent }}%
    </progress>
    <p v-if="complete" class="gs-done-note">{{ t('achievements.all_done') }}</p>
    <ol class="gs-list">
      <li
        v-for="item in checklist"
        :key="item.code"
        class="gs-item"
        :class="{ 'gs-item--done': item.done }"
        :data-testid="`getting-started-${item.code}`"
        :data-done="item.done"
      >
        <span class="gs-check" aria-hidden="true">{{ item.done ? '✓' : '' }}</span>
        <span v-if="item.done" class="gs-task">{{ t(`achievements.codes.${item.code}.task`) }}</span>
        <router-link v-else-if="item.to" :to="item.to" class="gs-task gs-link">
          {{ t(`achievements.codes.${item.code}.task`) }}
        </router-link>
        <button v-else type="button" class="gs-task gs-link gs-btn" @click="act(item)">
          {{ t(`achievements.codes.${item.code}.task`) }}
        </button>
      </li>
    </ol>
    <footer class="gs-foot">
      <button type="button" class="gs-action" data-testid="getting-started-tour" @click="showMeAround">
        {{ t('achievements.show_me_around') }}
      </button>
      <button
        v-if="place === 'feed'"
        type="button"
        class="gs-action gs-hide"
        data-testid="getting-started-hide"
        @click="hideChecklist"
      >
        {{ t('achievements.hide') }}
      </button>
    </footer>
  </section>
</template>

<style scoped>
.gs {
  background: var(--surface);
  border: 1px solid var(--border);
  border-radius: var(--radius);
  padding: 0.9rem 1rem 0.75rem;
  margin: 0 0 1rem;
}
.gs-head { display: flex; align-items: baseline; justify-content: space-between; gap: 0.75rem; flex-wrap: wrap; }
.gs-title { margin: 0; font-size: 1rem; font-weight: 700; }
.gs-count { color: var(--muted); font-size: 0.82rem; }
.gs-bar {
  display: block;
  width: 100%;
  height: 6px;
  margin: 0.55rem 0 0.7rem;
  border: 0;
  border-radius: var(--radius-sm);
  overflow: hidden;
  appearance: none;
  background: color-mix(in srgb, var(--accent) 14%, transparent);
  color: var(--accent);
}
.gs-bar::-webkit-progress-bar { background: transparent; }
.gs-bar::-webkit-progress-value { background: var(--accent); border-radius: var(--radius-sm); transition: width 0.4s ease; }
.gs-bar::-moz-progress-bar { background: var(--accent); border-radius: var(--radius-sm); }
@media (prefers-reduced-motion: reduce) { .gs-bar::-webkit-progress-value { transition: none; } }
.gs-done-note { margin: 0 0 0.6rem; font-size: 0.88rem; }
.gs-list {
  list-style: none;
  margin: 0;
  padding: 0;
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(15rem, 1fr));
  gap: 0.15rem 1rem;
}
.gs-item { display: flex; align-items: center; gap: 0.5rem; min-height: 1.9rem; font-size: 0.88rem; }
.gs-check {
  flex: none;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 1.1rem;
  height: 1.1rem;
  border: 1.5px solid var(--border);
  border-radius: 50%;
  font-size: 0.7rem;
  font-weight: 700;
  color: #fff;
}
.gs-item--done .gs-check { background: var(--accent); border-color: var(--accent); }
.gs-item--done .gs-task { color: var(--muted); text-decoration: line-through; text-decoration-color: color-mix(in srgb, var(--muted) 60%, transparent); }
.gs-link { color: var(--text); text-decoration: none; }
.gs-link:hover { color: var(--accent); text-decoration: underline; }
.gs-btn { border: 0; background: transparent; padding: 0; font: inherit; cursor: pointer; text-align: left; }
.gs-foot { display: flex; gap: 0.5rem; justify-content: flex-end; margin-top: 0.55rem; }
.gs-action {
  border: 1px solid var(--border);
  background: var(--bg);
  color: var(--text);
  border-radius: var(--radius);
  padding: 0.3rem 0.7rem;
  font-size: 0.8rem;
  cursor: pointer;
}
.gs-action:hover { border-color: var(--accent); color: var(--accent); }
.gs-hide { color: var(--muted); }
.gs-action:focus-visible, .gs-link:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; }
</style>
