<script setup>
/**
 * One discussion in a list: its voice button, title, opening words, who
 * started it, comments, and when it was last active. With `showEntity`,
 * also what it is about — for lists that mix entities (the home page, the
 * discussions index, "following").
 */
import { useI18n } from 'vue-i18n'
import { entityPath } from '../../api/discussions.js'
import VoiceButton from './VoiceButton.vue'

const props = defineProps({
  discussion: { type: Object, required: true },
  showEntity: { type: Boolean, default: false },
})
const { t, locale } = useI18n()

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
</script>

<template>
  <li class="disc-item" :data-testid="`discussion-${props.discussion.id}`">
    <VoiceButton
      :discussion-id="props.discussion.id"
      :voices="props.discussion.voices"
      :voiced="props.discussion.voiced"
      :can-voice="!props.discussion.mine && props.discussion.status === 'published'"
      compact
    />
    <div class="disc-item__main">
      <router-link
        v-if="showEntity"
        :to="entityPath(props.discussion.entity_type, props.discussion.entity_id)"
        class="disc-item__entity"
      >
        {{ $t(`discussions.kind.${props.discussion.entity_type}`) }} · {{ props.discussion.entity_label }}
      </router-link>
      <router-link :to="`/discussions/${props.discussion.id}`" class="disc-item__title" data-testid="discussion-link">
        {{ props.discussion.title }}
      </router-link>
      <span v-if="statusLabel(props.discussion.status)" class="disc-item__status" :class="`is-${props.discussion.status}`">
        {{ statusLabel(props.discussion.status) }}
      </span>
      <span v-if="props.discussion.new_posts" class="disc-item__new" data-testid="discussion-new-posts">
        {{ $t('discussions.new_posts', { n: props.discussion.new_posts }, props.discussion.new_posts) }}
      </span>
      <p class="disc-item__excerpt">{{ props.discussion.excerpt }}</p>
      <p class="disc-item__meta">
        {{ props.discussion.author.name }} ·
        {{ $t('discussions.comments', { n: props.discussion.comments }, props.discussion.comments) }} ·
        {{ since(props.discussion.last_activity_at) }}
      </p>
    </div>
  </li>
</template>

<style scoped>
.disc-item {
  display: flex; gap: 0.75rem; align-items: flex-start; padding: 0.6rem 0;
  border-bottom: 1px solid var(--border); list-style: none;
}
.disc-item__main { min-width: 0; flex: 1; }
.disc-item__entity { display: block; font-size: 0.72rem; color: var(--muted); text-decoration: none; margin-bottom: 0.1rem; }
.disc-item__entity:hover { color: var(--accent); }
.disc-item__title { font-weight: 600; color: var(--text); text-decoration: none; }
.disc-item__title:hover { color: var(--accent); }
.disc-item__status, .disc-item__new {
  margin-left: 0.4rem; font-size: 0.7rem; padding: 0.05rem 0.4rem; border-radius: 999px;
  border: 1px solid var(--border); color: var(--muted);
}
.disc-item__new { border-color: var(--accent); color: var(--accent); }
.disc-item__status.is-blocked { border-color: var(--negative); color: var(--negative); }
.disc-item__excerpt {
  margin: 0.2rem 0; font-size: 0.85rem; color: var(--text); overflow-wrap: anywhere;
  display: -webkit-box; -webkit-line-clamp: 2; line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden;
}
.disc-item__meta { margin: 0; font-size: 0.75rem; color: var(--muted); }
</style>
