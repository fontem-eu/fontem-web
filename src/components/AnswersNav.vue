<script setup>
/**
 * Your questions in the left rail, newest first, each a link to its answer
 * (/answers/<id>), marked when it is public. Like the Studio tree, it shows only
 * the most recent few on every page, then a link to all of them.
 */
import { computed, onMounted } from 'vue'
import { useRoute } from 'vue-router'
import { useMyAnswers } from '../composables/useMyAnswers.js'
import RailIcon from './RailIcon.vue'

const props = defineProps({
  limit: { type: Number, default: 8 },
})
const emit = defineEmits(['navigate'])
const route = useRoute()
const { items, ensureLoaded } = useMyAnswers()

onMounted(() => ensureLoaded())

const shown = computed(() => items.value.slice(0, props.limit))
const active = (id) => route.path === `/answers/${id}`
</script>

<template>
  <div class="anav" data-testid="answers-nav">
    <RouterLink
      v-for="a in shown"
      :key="a.id"
      :to="a.path"
      class="anav-item"
      :class="{ active: active(a.id), 'anav-item--public': a.visibility === 'public' }"
      :title="a.question"
      data-testid="answers-nav-item"
      @click="emit('navigate')"
    >
      <span class="anav-question">{{ a.question }}</span>
      <RailIcon v-if="a.visibility === 'public'" name="globe" class="anav-public" data-testid="answers-nav-public" :aria-label="$t('answers.visibility.public')" />
    </RouterLink>
    <p v-if="!items.length" class="anav-empty" data-testid="answers-nav-empty">{{ $t('answers.none_yet') }}</p>
    <RouterLink
      v-else
      to="/answers?tab=mine"
      class="anav-all"
      data-testid="answers-nav-all"
      @click="emit('navigate')"
    >{{ $t('answers.all_yours') }} →</RouterLink>
  </div>
</template>

<style scoped>
.anav { display: flex; flex-direction: column; gap: 0.05rem; padding-left: 0.9rem; }
.anav-item {
  display: flex; align-items: center; gap: 0.3rem; color: var(--muted); font-size: 0.82rem;
  padding: 0.3rem 0.4rem; border-radius: var(--radius); text-decoration: none;
}
.anav-question { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.anav-public { width: 13px; height: 13px; color: #2e7d32; }
.anav-item:hover { color: var(--text); background: color-mix(in srgb, var(--accent) 8%, transparent); }
.anav-item.active { color: var(--text); background: color-mix(in srgb, var(--accent) 16%, transparent); }
.anav-empty { font-size: 0.78rem; color: var(--muted); margin: 0.2rem 0.4rem; line-height: 1.35; }
.anav-all { font-size: 0.8rem; color: var(--muted); padding: 0.3rem 0.4rem; text-decoration: none; }
.anav-all:hover { color: var(--text); }
</style>
