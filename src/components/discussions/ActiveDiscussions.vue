<script setup>
/**
 * The discussions most recently active anywhere on the site — a short list
 * on the home feed, so people find the conversations as well as the data.
 * Shows nothing at all when there are none, or when they cannot be read:
 * the feed must never wait on it.
 */
import { onMounted, ref } from 'vue'
import { recentDiscussions } from '../../api/discussions.js'
import DiscussionItem from './DiscussionItem.vue'

const props = defineProps({ limit: { type: Number, default: 4 } })
const items = ref([])

onMounted(async () => {
  try {
    items.value = (await recentDiscussions({ limit: props.limit })).items || []
  } catch {
    items.value = []
  }
})
</script>

<template>
  <section v-if="items.length" class="active-disc" data-testid="active-discussions">
    <header class="active-disc__head">
      <h2>{{ $t('discussions.active_title') }}</h2>
      <router-link to="/discussions" class="active-disc__all" data-testid="active-discussions-all">
        {{ $t('discussions.see_all') }}
      </router-link>
    </header>
    <ul class="active-disc__list">
      <li v-for="d in items" :key="d.id">
        <DiscussionItem :discussion="d" show-entity />
      </li>
    </ul>
  </section>
</template>

<style scoped>
.active-disc { margin: 0 0 1.25rem; padding: 0.75rem 1rem; border: 1px solid var(--border); border-radius: 10px; background: var(--surface); }
.active-disc__head { display: flex; align-items: baseline; justify-content: space-between; gap: 1rem; }
.active-disc__head h2 { font-size: 0.8rem; font-weight: 700; text-transform: uppercase; letter-spacing: 0.04em; color: var(--muted); margin: 0; }
.active-disc__all { font-size: 0.8rem; color: var(--accent); text-decoration: none; }
.active-disc__list { list-style: none; margin: 0; padding: 0; }
.active-disc__list li:last-child :deep(.disc-item) { border-bottom: none; }
</style>
