<script setup>
/**
 * One discussion: its opening post, the comments and replies under it,
 * voices, and — for the reader's own posts — where each stands in its
 * check. Moderators see every post and can decide on it here too.
 */
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRoute } from 'vue-router'
import {
  REPORT_REASONS, appealPost, decidePost, entityPath, getDiscussion, removePost, reportPost,
  toggleFollow,
} from '../api/discussions.js'
import PostBody from '../components/discussions/PostBody.vue'
import PostComposer from '../components/discussions/PostComposer.vue'
import PostPhotos from '../components/discussions/PostPhotos.vue'
import VoiceButton from '../components/discussions/VoiceButton.vue'
import { useNotifications } from '../composables/useNotifications.js'
import { onLiveChange } from '../composables/useLive.js'

const route = useRoute()
const { t, locale } = useI18n()

const thread = ref(null)
const state = ref('loading') // loading | done | missing | error
const replying = ref(null)
const reporting = ref({ id: null, reason: 'insult', details: '', sent: new Set() })
const appealing = ref({ id: null, note: '', error: '' })

const notifications = useNotifications()

// A link from the bell names a post (#post-<id>). The router scrolls before
// the thread is here, so this does it once the post exists.
async function scrollToPost() {
  if (typeof document === 'undefined' || !route.hash?.startsWith('#post-')) return
  await nextTick()
  document.getElementById(route.hash.slice(1))?.scrollIntoView({ block: 'center' })
}

async function load() {
  try {
    thread.value = await getDiscussion(route.params.id)
    state.value = 'done'
    if (typeof document !== 'undefined' && thread.value?.title) {
      document.title = `${thread.value.title} | Dargle`
    }
    // Opening the discussion reads everything the bell had about it.
    notifications.readDiscussion(thread.value?.id)
    scrollToPost()
  } catch (err) {
    state.value = err?.status === 404 ? 'missing' : 'error'
  }
}

// Someone posted while this is open, and this reader follows it: the bell
// was told, and so is the page.
const disposeLive = onLiveChange((event) => {
  if (event.entity_type === 'notification' && event.topic_type === 'discussion'
      && event.topic_id === route.params.id) load()
})
onBeforeUnmount(disposeLive)

const opening = computed(() => thread.value?.posts?.find((p) => p.is_opening) || null)
const shownIds = computed(() => new Set((thread.value?.posts || []).map((p) => p.id)))
// A reply whose parent is not shown (removed, or not yet checked) stands
// on its own rather than disappearing with it.
const topLevel = computed(() => (thread.value?.posts || []).filter(
  (p) => !p.is_opening && (!p.reply_to || !shownIds.value.has(p.reply_to))))
const repliesTo = (id) => (thread.value?.posts || []).filter((p) => p.reply_to === id)
const can = computed(() => thread.value?.can || {})
const following = ref(false)
watch(thread, (next) => { following.value = Boolean(next?.following) })

async function follow() {
  try {
    following.value = (await toggleFollow(thread.value.id)).following
  } catch {
    // Leave the button as it was; the next load shows the truth.
  }
}
const open = computed(() => thread.value?.status === 'published')
const backTo = computed(() => thread.value && entityPath(thread.value.entity_type, thread.value.entity_id))

function when(iso) {
  if (!iso) return ''
  return new Intl.DateTimeFormat(locale.value, { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(iso))
}

async function remove(post) {
  if (typeof window !== 'undefined' && !window.confirm(t('discussions.remove_confirm'))) return
  await removePost(post.id).catch(() => {})
  await load()
}

async function decide(post, decision) {
  const reason = decision === 'publish' ? '' : (window.prompt(t('discussions.decision_reason')) || '')
  await decidePost(post.id, decision, reason).catch(() => {})
  await load()
}

async function sendReport(post) {
  try {
    await reportPost(post.id, reporting.value.reason, reporting.value.details)
    reporting.value.sent.add(post.id)
  } finally {
    reporting.value.id = null
  }
}

async function sendAppeal(post) {
  appealing.value.error = ''
  try {
    await appealPost(post.id, appealing.value.note.trim())
    appealing.value = { id: null, note: '', error: '' }
    await load()
  } catch {
    appealing.value.error = t('discussions.error_generic')
  }
}

function onPosted() {
  replying.value = null
  load()
}

watch(() => route.params.id, load)
onMounted(load)
</script>

<template>
  <main class="disc-view" data-testid="discussion-view">
    <p v-if="state === 'loading'" class="disc-view__note">{{ $t('discussions.loading') }}</p>
    <p v-else-if="state === 'missing'" class="disc-view__note" data-testid="discussion-missing">
      {{ $t('discussions.missing') }}
    </p>
    <p v-else-if="state === 'error'" class="disc-view__note">{{ $t('discussions.load_failed') }}</p>

    <template v-else-if="thread">
      <router-link :to="backTo" class="disc-view__back" data-testid="discussion-entity">
        ← {{ $t(`discussions.kind.${thread.entity_type}`) }} · {{ thread.entity_label }}
      </router-link>

      <header class="disc-view__head">
        <VoiceButton
:discussion-id="thread.id" :voices="thread.voices" :voiced="thread.voiced"
          :can-voice="can.voice && open" />
        <h1 data-testid="discussion-title">{{ thread.title }}</h1>
        <button
          v-if="can.post && open"
          type="button"
          class="disc-view__follow"
          :aria-pressed="following"
          data-testid="discussion-follow"
          @click="follow"
        >
          {{ following ? $t('discussions.following') : $t('discussions.follow') }}
        </button>
      </header>

      <template v-for="post in [opening, ...topLevel].filter(Boolean)" :key="post.id">
        <article
:id="`post-${post.id}`" class="post" :class="{ 'post--opening': post.is_opening, [`is-${post.status}`]: true }"
          :data-testid="`post-${post.id}`">
          <p class="post__meta">
            <strong>{{ post.author.name }}</strong> · {{ when(post.created_at) }}
            <span v-if="post.status !== 'published'" class="post__status" :data-testid="`post-status-${post.id}`">
              {{ $t(`discussions.status.${post.status}`) }}
            </span>
          </p>
          <PostBody :text="post.body" />
          <PostPhotos :photos="post.photos || []" :can-remove="post.mine || can.moderate" @changed="load" />

          <div v-if="post.moderation" class="post__moderation" data-testid="post-moderation">
            <p>
              {{ post.moderation.by_moderator ? $t('discussions.blocked_by_moderator') : $t('discussions.blocked_by_check') }}
              <em v-if="post.moderation.reason">“{{ post.moderation.reason }}”</em>
            </p>
            <p v-if="post.appealed">{{ $t('discussions.appeal_sent') }}</p>
            <template v-else-if="post.can_appeal">
              <button
v-if="appealing.id !== post.id" type="button" class="post__action"
                data-testid="post-appeal" @click="appealing = { id: post.id, note: '', error: '' }">
                {{ $t('discussions.appeal') }}
              </button>
              <div v-else class="post__form">
                <textarea
v-model="appealing.note" rows="2" maxlength="1000"
                  :placeholder="$t('discussions.appeal_placeholder')" />
                <p v-if="appealing.error" class="post__error">{{ appealing.error }}</p>
                <button type="button" :disabled="!appealing.note.trim()" @click="sendAppeal(post)">
                  {{ $t('discussions.appeal_send') }}
                </button>
              </div>
            </template>
          </div>

          <p v-if="can.moderate && post.review" class="post__review" data-testid="post-review">
            {{ $t('discussions.review_check', { verdict: post.review.check?.verdict || '—' }) }}
            <template v-if="post.review.open_reports">· {{ $t('discussions.review_reports', { n: post.review.open_reports }) }}</template>
            <template v-if="post.review.appeal">· {{ $t('discussions.review_appeal') }}: “{{ post.review.appeal }}”</template>
          </p>

          <div class="post__actions">
            <button
v-if="open && can.post && post.status === 'published'" type="button" class="post__action"
              data-testid="post-reply" @click="replying = replying === post.id ? null : post.id">
              {{ $t('discussions.reply') }}
            </button>
            <template v-if="can.report && !post.mine && post.status === 'published'">
              <span v-if="reporting.sent.has(post.id)" class="post__done">{{ $t('discussions.reported') }}</span>
              <button
v-else type="button" class="post__action" data-testid="post-report"
                @click="reporting.id = reporting.id === post.id ? null : post.id">
                {{ $t('discussions.report') }}
              </button>
            </template>
            <button
v-if="post.mine || can.moderate" type="button" class="post__action"
              data-testid="post-remove" @click="remove(post)">
              {{ $t('discussions.remove') }}
            </button>
            <template v-if="can.moderate && post.status !== 'published'">
              <button type="button" class="post__action" data-testid="post-publish" @click="decide(post, 'publish')">
                {{ $t('discussions.decide_publish') }}
              </button>
            </template>
            <button
v-if="can.moderate && post.status !== 'blocked'" type="button" class="post__action"
              data-testid="post-block" @click="decide(post, 'block')">
              {{ $t('discussions.decide_block') }}
            </button>
          </div>

          <div v-if="reporting.id === post.id" class="post__form" data-testid="post-report-form">
            <select v-model="reporting.reason" :aria-label="$t('discussions.report_reason')">
              <option v-for="r in REPORT_REASONS" :key="r" :value="r">{{ $t(`discussions.report_reasons.${r}`) }}</option>
            </select>
            <input
v-model="reporting.details" type="text" maxlength="1000"
              :placeholder="$t('discussions.report_details')">
            <button type="button" data-testid="post-report-send" @click="sendReport(post)">
              {{ $t('discussions.report_send') }}
            </button>
          </div>

          <div v-if="replying === post.id" class="post__reply">
            <PostComposer
:discussion-id="thread.id" :reply-to="post.id" autofocus :photos-allowed="false"
              @posted="onPosted" @cancel="replying = null" />
          </div>

          <div v-if="!post.is_opening" class="post__replies">
            <article
v-for="reply in repliesTo(post.id)" :id="`post-${reply.id}`" :key="reply.id" class="post post--reply"
              :class="`is-${reply.status}`" :data-testid="`post-${reply.id}`">
              <p class="post__meta">
                <strong>{{ reply.author.name }}</strong> · {{ when(reply.created_at) }}
                <span v-if="reply.status !== 'published'" class="post__status">
                  {{ $t(`discussions.status.${reply.status}`) }}
                </span>
              </p>
              <PostBody :text="reply.body" />
              <PostPhotos :photos="reply.photos || []" :can-remove="reply.mine || can.moderate" @changed="load" />
              <p v-if="reply.moderation?.reason" class="post__moderation"><em>“{{ reply.moderation.reason }}”</em></p>
              <div class="post__actions">
                <button v-if="reply.mine || can.moderate" type="button" class="post__action" @click="remove(reply)">
                  {{ $t('discussions.remove') }}
                </button>
                <button
v-if="can.moderate && reply.status !== 'published'" type="button" class="post__action"
                  @click="decide(reply, 'publish')">{{ $t('discussions.decide_publish') }}</button>
              </div>
            </article>
          </div>
        </article>
        <h2 v-if="post.is_opening" class="disc-view__comments">
          {{ $t('discussions.comments', { n: thread.comments }, thread.comments) }}
        </h2>
      </template>

      <section v-if="open" class="disc-view__composer">
        <PostComposer :discussion-id="thread.id" @posted="onPosted" />
      </section>
      <p v-else class="disc-view__note">{{ $t('discussions.not_open_yet') }}</p>
    </template>
  </main>
</template>

<style scoped>
.disc-view { max-width: 760px; margin: 0 auto; padding: 1.25rem 1rem 3rem; }
.disc-view__note { color: var(--muted); }
.disc-view__back { font-size: 0.8rem; color: var(--accent); text-decoration: none; }
.disc-view__head { display: flex; align-items: center; gap: 0.75rem; margin: 0.6rem 0 1rem; }
.disc-view__head h1 { font-size: 1.4rem; margin: 0; overflow-wrap: anywhere; }
.disc-view__comments {
  font-size: 0.8rem; font-weight: 700; text-transform: uppercase; letter-spacing: 0.04em;
  color: var(--muted); border-bottom: 1px solid var(--border); padding-bottom: 0.3rem; margin: 1.5rem 0 0.5rem;
}
.post { padding: 0.6rem 0; border-bottom: 1px solid var(--border); }
.post--opening { border-bottom: none; }
.post--reply { margin-left: 1.25rem; padding-left: 0.75rem; border-left: 2px solid var(--border); border-bottom: none; }
.post.is-pending, .post.is-held, .post.is-blocked, .post.is-removed { opacity: 0.85; }
.post__meta { font-size: 0.75rem; color: var(--muted); margin: 0 0 0.25rem; }
.post__status {
  margin-left: 0.4rem; padding: 0.05rem 0.4rem; border: 1px solid var(--border); border-radius: var(--radius-sm);
}
.is-blocked > .post__meta .post__status { border-color: var(--negative); color: var(--negative); }
.disc-view__follow {
  margin-left: auto; padding: 0.25rem 0.7rem; border: 1px solid var(--border); border-radius: var(--radius-sm);
  background: none; color: var(--muted); font-size: 0.8rem; cursor: pointer; white-space: nowrap;
}
.disc-view__follow[aria-pressed="true"] { color: var(--accent); border-color: var(--accent); }
.post__moderation { font-size: 0.8rem; margin: 0.4rem 0; padding: 0.4rem 0.6rem; border-left: 3px solid var(--negative); }
.post__moderation p { margin: 0 0 0.25rem; }
.post__review { font-size: 0.75rem; color: var(--muted); margin: 0.3rem 0; }
.post__actions { display: flex; gap: 0.75rem; margin-top: 0.3rem; }
.post__action {
  background: none; border: none; padding: 0; font-size: 0.75rem; color: var(--muted); cursor: pointer;
}
.post__action:hover { color: var(--accent); }
.post__done { font-size: 0.75rem; color: var(--muted); }
.post__form { display: flex; flex-wrap: wrap; gap: 0.4rem; margin-top: 0.4rem; font-size: 0.8rem; }
.post__form textarea, .post__form input, .post__form select {
  font: inherit; font-size: 0.8rem; padding: 0.3rem 0.45rem; color: var(--text);
  background: var(--bg); border: 1px solid var(--border); border-radius: var(--radius);
}
.post__form textarea { width: 100%; }
.post__error { color: var(--negative); margin: 0; }
.post__reply { margin: 0.5rem 0 0 1.25rem; }
.disc-view__composer { margin-top: 1.25rem; }
</style>
