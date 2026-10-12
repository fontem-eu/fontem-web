<script setup>
/**
 * DiscussionsPanel — the discussions on one entity: a story, company,
 * authority, lobbyist, contract or grant.
 *
 * Lists the published ones (and the reader's own while they wait for
 * their check), sorted by voices or by recent activity, and lets a
 * signed-in reader start one.
 */
import { computed, onMounted, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { listDiscussions } from '../../api/discussions.js'
import PostComposer from './PostComposer.vue'
import VoiceButton from './VoiceButton.vue'

const props = defineProps({
  entityType: { type: String, required: true },
  entityId: { type: String, required: true },
  // Story pages show a shorter list under the article.
  pageSize: { type: Number, default: 20 },
})
const { t, locale } = useI18n()

const items = ref([])
const hasMore = ref(false)
const sort = ref('voices')
const state = ref('loading') // loading | done | error
const composing = ref(false)

async function load({ append = false } = {}) {
  if (!props.entityId) return
  if (!append) state.value = 'loading'
  try {
    const r = await listDiscussions(props.entityType, props.entityId, {
      sort: sort.value, limit: props.pageSize, offset: append ? items.value.length : 0,
    })
    const got = Array.isArray(r?.items) ? r.items : []
    items.value = append ? [...items.value, ...got] : got
    hasMore.value = Boolean(r?.has_more)
    state.value = 'done'
  } catch {
    state.value = 'error'
  }
}

function onPosted() {
  load()
}

function since(iso) {
  if (!iso) return ''
  const minutes = Math.round((Date.now() - new Date(iso).getTime()) / 60000)
  const rtf = new Intl.RelativeTimeFormat(locale.value, { numeric: 'auto' })
  if (Math.abs(minutes) < 60) return rtf.format(-minutes, 'minute')
  const hours = Math.round(minutes / 60)
  if (hours < 24) return rtf.format(-hours, 'hour')
  const days = Math.round(hours / 24)
  if (days < 30) return rtf.format(-days, 'day')
  return new Intl.DateTimeFormat(locale.value, { dateStyle: 'medium' }).format(new Date(iso))
}

const statusLabel = (s) => (s === 'published' ? '' : t(`discussions.status.${s}`))
const empty = computed(() => state.value === 'done' && items.value.length === 0)

watch(() => [props.entityType, props.entityId], () => load())
watch(sort, () => load())
onMounted(load)
</script>

<template>
  <section class="disc-panel" data-testid="discussions-panel">
    <header class="disc-panel__head">
      <h3>{{ $t('discussions.title') }}</h3>
      <fieldset class="disc-panel__sort">
        <legend class="disc-panel__legend">{{ $t('discussions.sort_label') }}</legend>
        <button
type="button" :class="{ on: sort === 'voices' }" data-testid="discussions-sort-voices"
          @click="sort = 'voices'">{{ $t('discussions.sort_voices') }}</button>
        <button
type="button" :class="{ on: sort === 'recent' }" data-testid="discussions-sort-recent"
          @click="sort = 'recent'">{{ $t('discussions.sort_recent') }}</button>
      </fieldset>
      <button
v-if="!composing" type="button" class="disc-panel__start" data-testid="discussions-start"
        @click="composing = true">
        {{ $t('discussions.start_discussion') }}
      </button>
    </header>

    <div v-if="composing" class="disc-panel__composer">
      <PostComposer
mode="start" :entity-type="entityType" :entity-id="entityId" autofocus
        @posted="onPosted" @cancel="composing = false" />
      <button type="button" class="disc-panel__close" @click="composing = false">{{ $t('discussions.close') }}</button>
    </div>

    <p v-if="state === 'loading'" class="disc-panel__note">{{ $t('discussions.loading') }}</p>
    <p v-else-if="state === 'error'" class="disc-panel__note">{{ $t('discussions.load_failed') }}</p>
    <p v-else-if="empty" class="disc-panel__note" data-testid="discussions-empty">{{ $t('discussions.empty') }}</p>

    <ul v-if="items.length" class="disc-list">
      <li v-for="d in items" :key="d.id" class="disc-item" :data-testid="`discussion-${d.id}`">
        <VoiceButton
:discussion-id="d.id" :voices="d.voices" :voiced="d.voiced"
          :can-voice="!d.mine && d.status === 'published'" compact />
        <div class="disc-item__main">
          <router-link :to="`/discussions/${d.id}`" class="disc-item__title" data-testid="discussion-link">
            {{ d.title }}
          </router-link>
          <span v-if="statusLabel(d.status)" class="disc-item__status" :class="`is-${d.status}`">
            {{ statusLabel(d.status) }}
          </span>
          <p class="disc-item__excerpt">{{ d.excerpt }}</p>
          <p class="disc-item__meta">
            {{ d.author.name }} · {{ $t('discussions.comments', { n: d.comments }, d.comments) }} ·
            {{ since(d.last_activity_at) }}
          </p>
        </div>
      </li>
    </ul>
    <button v-if="hasMore" type="button" class="disc-panel__more" @click="load({ append: true })">
      {{ $t('discussions.show_more') }}
    </button>
  </section>
</template>

<style scoped>
.disc-panel { margin: 1.5rem 0; }
.disc-panel__head {
  display: flex; align-items: center; gap: 0.75rem; flex-wrap: wrap;
  border-bottom: 1px solid var(--border); padding-bottom: 0.4rem; margin-bottom: 0.75rem;
}
.disc-panel__head h3 {
  font-size: 0.8rem; font-weight: 700; text-transform: uppercase; letter-spacing: 0.04em;
  color: var(--muted); margin: 0;
}
.disc-panel__sort { display: inline-flex; gap: 0.25rem; border: 0; margin: 0; padding: 0; min-width: 0; }
.disc-panel__legend { position: absolute; width: 1px; height: 1px; overflow: hidden; clip: rect(0 0 0 0); white-space: nowrap; }
.disc-panel__sort button {
  background: none; border: 1px solid transparent; border-radius: 999px; padding: 0.1rem 0.5rem;
  font-size: 0.75rem; color: var(--muted); cursor: pointer;
}
.disc-panel__sort button.on { border-color: var(--border); color: var(--text); }
.disc-panel__start {
  margin-left: auto; padding: 0.3rem 0.8rem; border: 1px solid var(--accent); border-radius: 6px;
  background: none; color: var(--accent); font-size: 0.8rem; cursor: pointer;
}
.disc-panel__composer {
  padding: 0.75rem; margin-bottom: 0.75rem; border: 1px solid var(--border); border-radius: 8px;
  background: var(--surface);
}
.disc-panel__close, .disc-panel__more {
  background: none; border: none; color: var(--accent); font-size: 0.8rem; cursor: pointer;
  padding: 0; margin-top: 0.4rem;
}
.disc-panel__note { font-size: 0.85rem; color: var(--muted); }
.disc-list { list-style: none; margin: 0; padding: 0; }
.disc-item {
  display: flex; gap: 0.75rem; align-items: flex-start; padding: 0.6rem 0;
  border-bottom: 1px solid var(--border);
}
.disc-item__main { min-width: 0; flex: 1; }
.disc-item__title { font-weight: 600; color: var(--text); text-decoration: none; }
.disc-item__title:hover { color: var(--accent); }
.disc-item__status {
  margin-left: 0.4rem; font-size: 0.7rem; padding: 0.05rem 0.4rem; border-radius: 999px;
  border: 1px solid var(--border); color: var(--muted);
}
.disc-item__status.is-blocked { border-color: var(--negative); color: var(--negative); }
.disc-item__excerpt {
  margin: 0.2rem 0; font-size: 0.85rem; color: var(--text); overflow-wrap: anywhere;
  display: -webkit-box; -webkit-line-clamp: 2; line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden;
}
.disc-item__meta { margin: 0; font-size: 0.75rem; color: var(--muted); }
</style>
