<script setup>
/**
 * DiscussionQueue — what a moderator should look at: posts the check was
 * unsure about or could not read, appeals (first), posts readers reported,
 * and the authors blocked repeatedly this week.
 */
import { onMounted, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { decidePhoto, decidePost, entityPath, moderationQueue } from '../../api/discussions.js'

const { t, locale } = useI18n()
const items = ref([])
const repeat = ref([])
const photos = ref([])
const state = ref('loading') // loading | done | denied | error
const reasons = ref({})

async function load() {
  try {
    const r = await moderationQueue()
    items.value = r.items
    repeat.value = r.repeat_blockers
    photos.value = r.photos || []
    state.value = 'done'
  } catch (err) {
    state.value = err?.status === 403 ? 'denied' : 'error'
  }
}

/** What a screen reader says for a waiting upload: its caption, if any. */
const altText = (item) => item.photo.caption || t('discussions.upload_alt')

async function decideOnPhoto(item, decision) {
  await decidePhoto(item.photo.id, decision, reasons.value[item.photo.id] || '').catch(() => {})
  await load()
}

async function decide(item, decision) {
  await decidePost(item.post.id, decision, reasons.value[item.post.id] || '').catch(() => {})
  await load()
}

function when(iso) {
  return iso ? new Intl.DateTimeFormat(locale.value, { dateStyle: 'short', timeStyle: 'short' }).format(new Date(iso)) : ''
}

function why(post) {
  if (post.review?.appeal) return t('discussions.queue_why_appeal')
  if (post.status === 'published') return t('discussions.review_reports', { n: post.review?.open_reports || 0 })
  if (post.review?.check?.error) return t('discussions.queue_why_failed')
  return t('discussions.queue_why_review')
}

onMounted(load)
</script>

<template>
  <div class="dq" data-testid="discussion-queue">
    <p v-if="state === 'loading'" class="dq-note">{{ $t('discussions.loading') }}</p>
    <p v-else-if="state === 'denied'" class="dq-note">{{ $t('discussions.queue_denied') }}</p>
    <p v-else-if="state === 'error'" class="dq-note">{{ $t('discussions.load_failed') }}</p>
    <template v-else>
      <section v-if="repeat.length" class="dq-repeat" data-testid="discussion-queue-repeat">
        <h3>{{ $t('discussions.queue_repeat') }}</h3>
        <ul>
          <li v-for="r in repeat" :key="r.user_id">
            <router-link :to="`/users/${r.user_id}`">{{ r.name || r.user_id }}</router-link>
            — {{ $t('discussions.queue_blocks', { n: r.blocks }) }}
          </li>
        </ul>
      </section>

      <section v-if="photos.length" class="dq-photos" data-testid="discussion-queue-photos">
        <h3>{{ $t('discussions.queue_photos') }}</h3>
        <article v-for="item in photos" :key="item.photo.id" class="dq-photo" data-testid="discussion-queue-photo">
          <a :href="item.photo.url" target="_blank" rel="noopener noreferrer">
            <img :src="item.photo.url" :alt="altText(item)" loading="lazy">
          </a>
          <div class="dq-photo__about">
            <p class="dq-where">
              <router-link :to="`/discussions/${item.discussion.id}`">{{ item.discussion.title }}</router-link>
              · {{ item.post.author.name }}
            </p>
            <p v-if="item.photo.caption" class="dq-body">{{ item.photo.caption }}</p>
            <div class="dq-actions">
              <input
                v-model="reasons[item.photo.id]" type="text" maxlength="500"
                :placeholder="$t('discussions.decision_reason')" :aria-label="$t('discussions.decision_reason')"
              >
              <button type="button" data-testid="queue-photo-approve" @click="decideOnPhoto(item, 'approve')">{{ $t('discussions.photo_approve') }}</button>
              <button type="button" data-testid="queue-photo-reject" @click="decideOnPhoto(item, 'reject')">{{ $t('discussions.photo_reject') }}</button>
            </div>
          </div>
        </article>
      </section>

      <p v-if="!items.length" class="dq-note" data-testid="discussion-queue-empty">{{ $t('discussions.queue_empty') }}</p>
      <article v-for="item in items" :key="item.post.id" class="dq-item" data-testid="discussion-queue-item">
        <p class="dq-why">{{ why(item.post) }}</p>
        <p class="dq-where">
          <router-link :to="entityPath(item.discussion.entity_type, item.discussion.entity_id)">
            {{ $t(`discussions.kind.${item.discussion.entity_type}`) }} · {{ item.discussion.entity_label }}
          </router-link>
          ›
          <router-link :to="`/discussions/${item.discussion.id}`">{{ item.discussion.title }}</router-link>
        </p>
        <p class="dq-meta">{{ item.post.author.name }} · {{ when(item.post.created_at) }}</p>
        <p class="dq-body">{{ item.post.body }}</p>
        <p v-if="item.post.review?.check?.verdict" class="dq-check">
          {{ $t('discussions.review_check', { verdict: item.post.review.check.verdict }) }}
          <template v-if="item.post.review.check.categories?.length">({{ item.post.review.check.categories.join(', ') }})</template>
          <em v-if="item.post.review.check.reason"> “{{ item.post.review.check.reason }}”</em>
        </p>
        <p v-if="item.post.review?.appeal" class="dq-appeal">{{ $t('discussions.review_appeal') }}: “{{ item.post.review.appeal }}”</p>
        <div class="dq-actions">
          <input
v-model="reasons[item.post.id]" type="text" maxlength="500"
            :placeholder="$t('discussions.decision_reason')" :aria-label="$t('discussions.decision_reason')">
          <button type="button" data-testid="queue-publish" @click="decide(item, 'publish')">{{ $t('discussions.decide_publish') }}</button>
          <button type="button" data-testid="queue-block" @click="decide(item, 'block')">{{ $t('discussions.decide_block') }}</button>
          <button type="button" data-testid="queue-remove" @click="decide(item, 'remove')">{{ $t('discussions.remove') }}</button>
        </div>
      </article>
    </template>
  </div>
</template>

<style scoped>
.dq-note { color: var(--muted); }
.dq-photos { margin-bottom: 1rem; }
.dq-photos h3 { font-size: 0.85rem; margin: 0 0 0.4rem; }
.dq-photo { display: flex; gap: 0.75rem; padding: 0.6rem 0; border-bottom: 1px solid var(--border); }
.dq-photo img { width: 160px; aspect-ratio: 4 / 3; object-fit: cover; border-radius: var(--radius); border: 1px solid var(--border); display: block; }
.dq-photo__about { flex: 1; min-width: 0; }
.dq-repeat { margin-bottom: 1rem; padding: 0.6rem 0.8rem; border: 1px solid var(--negative); border-radius: var(--radius); }
.dq-repeat h3 { font-size: 0.85rem; margin: 0 0 0.3rem; }
.dq-repeat ul { margin: 0; padding-left: 1.1rem; font-size: 0.85rem; }
.dq-item { padding: 0.75rem 0; border-bottom: 1px solid var(--border); }
.dq-why { font-size: 0.7rem; text-transform: uppercase; letter-spacing: 0.05em; color: var(--muted); margin: 0 0 0.2rem; }
.dq-where { font-size: 0.8rem; margin: 0 0 0.2rem; }
.dq-where a { color: var(--accent); text-decoration: none; }
.dq-meta { font-size: 0.75rem; color: var(--muted); margin: 0 0 0.3rem; }
.dq-body { white-space: pre-wrap; overflow-wrap: anywhere; margin: 0 0 0.4rem; }
.dq-check, .dq-appeal { font-size: 0.8rem; margin: 0 0 0.3rem; color: var(--muted); }
.dq-actions { display: flex; flex-wrap: wrap; gap: 0.4rem; align-items: center; }
.dq-actions input {
  flex: 1; min-width: 12rem; font: inherit; font-size: 0.8rem; padding: 0.3rem 0.45rem;
  border: 1px solid var(--border); border-radius: var(--radius); background: var(--bg); color: var(--text);
}
.dq-actions button {
  font-size: 0.8rem; padding: 0.3rem 0.7rem; border: 1px solid var(--border); border-radius: var(--radius);
  background: var(--surface); color: var(--text); cursor: pointer;
}
</style>
