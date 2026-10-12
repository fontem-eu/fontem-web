<script setup>
/**
 * All discussions: the most recently active anywhere, and — for a signed-in
 * reader — the ones they follow, with what is new since they last looked.
 */
import { computed, onMounted, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { isAuthed } from '../api/session.js'
import { followingDiscussions, recentDiscussions } from '../api/discussions.js'
import DiscussionItem from '../components/discussions/DiscussionItem.vue'

const route = useRoute()
const router = useRouter()
const PAGE = 20

const signedIn = computed(() => typeof localStorage !== 'undefined' && isAuthed.value)
const tab = computed(() => (route.query.tab === 'following' && signedIn.value ? 'following' : 'recent'))
const items = ref([])
const hasMore = ref(false)
const state = ref('loading')

async function load({ append = false } = {}) {
  if (!append) state.value = 'loading'
  const fetch = tab.value === 'following' ? followingDiscussions : recentDiscussions
  try {
    const r = await fetch({ limit: PAGE, offset: append ? items.value.length : 0 })
    const got = Array.isArray(r?.items) ? r.items : []
    items.value = append ? [...items.value, ...got] : got
    hasMore.value = Boolean(r?.has_more)
    state.value = 'done'
  } catch {
    state.value = 'error'
  }
}

function show(next) {
  router.replace({ query: next === 'following' ? { tab: 'following' } : {} })
}

watch(tab, () => load())
onMounted(() => {
  if (typeof document !== 'undefined') document.title = 'Discussions | Dargle'
  load()
})
</script>

<template>
  <main class="disc-index" data-testid="discussions-index">
    <h1>{{ $t('discussions.index_title') }}</h1>
    <nav class="disc-index__tabs">
      <button type="button" :class="{ on: tab === 'recent' }" data-testid="discussions-tab-recent" @click="show('recent')">
        {{ $t('discussions.tab_recent') }}
      </button>
      <button
        v-if="signedIn"
        type="button"
        :class="{ on: tab === 'following' }"
        data-testid="discussions-tab-following"
        @click="show('following')"
      >
        {{ $t('discussions.tab_following') }}
      </button>
    </nav>
    <p v-if="state === 'loading'" class="disc-index__note">{{ $t('discussions.loading') }}</p>
    <p v-else-if="state === 'error'" class="disc-index__note">{{ $t('discussions.load_failed') }}</p>
    <p v-else-if="!items.length" class="disc-index__note" data-testid="discussions-index-empty">
      {{ tab === 'following' ? $t('discussions.following_empty') : $t('discussions.recent_empty') }}
    </p>
    <ul v-if="items.length" class="disc-index__list">
      <li v-for="d in items" :key="d.id">
        <DiscussionItem :discussion="d" show-entity />
      </li>
    </ul>
    <button v-if="hasMore" type="button" class="disc-index__more" @click="load({ append: true })">
      {{ $t('discussions.show_more') }}
    </button>
  </main>
</template>

<style scoped>
.disc-index { max-width: 760px; margin: 0 auto; padding: 1.25rem 1rem 3rem; }
.disc-index h1 { font-size: 1.4rem; margin: 0 0 0.75rem; }
.disc-index__tabs { display: flex; gap: 0.4rem; border-bottom: 1px solid var(--border); margin-bottom: 0.5rem; }
.disc-index__tabs button {
  background: none; border: none; border-bottom: 2px solid transparent; padding: 0.4rem 0.6rem;
  color: var(--muted); cursor: pointer; font-size: 0.9rem;
}
.disc-index__tabs button.on { color: var(--text); border-bottom-color: var(--accent); }
.disc-index__note { color: var(--muted); }
.disc-index__list { list-style: none; margin: 0; padding: 0; }
.disc-index__more { background: none; border: none; color: var(--accent); cursor: pointer; padding: 0; margin-top: 0.5rem; }
</style>
