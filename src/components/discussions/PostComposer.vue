<script setup>
/**
 * PostComposer — write a new discussion, a comment or a reply.
 *
 * A post is checked by the platform's own model before anyone else can
 * read it, so sending is two steps the writer can see: "checking", then
 * the outcome — published, waiting for a moderator, or not published with
 * the reason. A blocked post keeps its text in the box so the writer can
 * change it, and can be appealed once.
 */
import { computed, onMounted, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRoute } from 'vue-router'
import { isAuthed } from '../../api/session.js'
import {
  MAX_PHOTOS, MAX_PHOTO_BYTES, PHOTO_TYPES,
  addPost, appealPost, postingStatus, startDiscussion, uploadPhoto, waitForCheck,
} from '../../api/discussions.js'

const props = defineProps({
  // 'start' a discussion (title + text) or 'comment' in one.
  mode: { type: String, default: 'comment' },
  entityType: { type: String, default: '' },
  entityId: { type: String, default: '' },
  discussionId: { type: String, default: '' },
  replyTo: { type: String, default: null },
  autofocus: { type: Boolean, default: false },
  // Polling knobs, for tests.
  pollMs: { type: Number, default: 1500 },
  pollTimeoutMs: { type: Number, default: 45000 },
  // Photos go on posts that show works, sites, documents; off for replies.
  photosAllowed: { type: Boolean, default: true },
})
const emit = defineEmits(['posted', 'cancel'])
const { t, locale } = useI18n()
const route = useRoute()

const MAX_TITLE = 200
const MAX_BODY = 5000

const title = ref('')
const body = ref('')
// idle → sending → checking → published | held | blocked | slow ; or refused
const phase = ref('idle')
const outcome = ref(null)
const error = ref('')
const status = ref(null)
const appeal = ref({ open: false, note: '', sent: false, error: '' })
// Chosen photos: { file, url } with a local preview URL. Uploaded once the
// post exists; each then waits for a moderator.
const photos = ref([])
const photoError = ref('')
const photosSent = ref({ sent: 0, failed: 0 })

function pickPhotos(event) {
  photoError.value = ''
  for (const file of Array.from(event.target.files || [])) {
    if (photos.value.length >= MAX_PHOTOS) {
      photoError.value = t('discussions.photos_too_many', { n: MAX_PHOTOS })
      break
    }
    if (!PHOTO_TYPES.includes(file.type)) {
      photoError.value = t('discussions.photos_wrong_type')
      continue
    }
    if (file.size > MAX_PHOTO_BYTES) {
      photoError.value = t('discussions.photos_too_big')
      continue
    }
    photos.value.push({ file, url: URL.createObjectURL(file) })
  }
  event.target.value = ''
}

function dropPhoto(i) {
  URL.revokeObjectURL(photos.value[i].url)
  photos.value.splice(i, 1)
}

function clearPhotos() {
  for (const p of photos.value) URL.revokeObjectURL(p.url)
  photos.value = []
}

async function sendPhotos(postId) {
  const tally = { sent: 0, failed: 0 }
  // One upload after the other, in the order they were picked: chained, and
  // the chain awaited once.
  let uploads = Promise.resolve()
  for (const p of photos.value) {
    uploads = uploads
      .then(() => uploadPhoto(postId, p.file))
      .then(() => { tally.sent += 1 }, () => { tally.failed += 1 })
  }
  await uploads
  photosSent.value = tally
}

const signedIn = computed(() => typeof localStorage !== 'undefined' && isAuthed.value)
const loginHref = computed(() => `/login?next=${encodeURIComponent(route?.fullPath || '/')}`)
const starting = computed(() => props.mode === 'start')
const busy = computed(() => phase.value === 'sending' || phase.value === 'checking')
const canSend = computed(() => !busy.value
  && body.value.trim().length > 0
  && (!starting.value || title.value.trim().length >= 3)
  && status.value?.can_post !== false)

function timeOf(iso) {
  if (!iso) return ''
  try {
    return new Intl.DateTimeFormat(locale.value, { hour: '2-digit', minute: '2-digit' })
      .format(new Date(iso))
  } catch {
    return iso
  }
}

const pauseMessage = computed(() => {
  const s = status.value
  if (s?.can_post !== false) return ''
  if (s.reason === 'cooldown') return t('discussions.paused_cooldown', { time: timeOf(s.cooldown_until) })
  if (s.reason === 'pending') return t('discussions.paused_pending')
  return t('discussions.paused_hourly')
})

async function loadStatus() {
  if (!signedIn.value) return
  try {
    status.value = await postingStatus()
  } catch {
    status.value = null
  }
}

function explain(err) {
  if (err?.status === 429 && err.body) {
    status.value = err.body
    return pauseMessage.value || t('discussions.error_generic')
  }
  const detail = String(err?.body?.detail || '')
  if (err?.status === 403 && detail.includes('email')) return t('discussions.error_verify_email')
  if (err?.status === 403) return t('discussions.error_not_allowed')
  if (err?.status === 404) return t('discussions.error_not_found')
  if (err?.status === 503) return t('discussions.error_unavailable')
  if (err?.status === 400 || err?.status === 422) return t('discussions.error_invalid')
  return t('discussions.error_generic')
}

async function send() {
  if (!canSend.value) return
  error.value = ''
  phase.value = 'sending'
  let post
  let discussionId = props.discussionId
  try {
    if (starting.value) {
      const thread = await startDiscussion({
        entityType: props.entityType, entityId: props.entityId,
        title: title.value.trim(), body: body.value.trim(),
      })
      discussionId = thread.id
      post = thread.posts?.[0]
    } else {
      post = await addPost(props.discussionId, body.value.trim(), props.replyTo)
    }
  } catch (err) {
    error.value = explain(err)
    phase.value = 'idle'
    return
  }
  phase.value = 'checking'
  if (photos.value.length) await sendPhotos(post.id)
  let checked
  try {
    checked = await waitForCheck(post.id, { intervalMs: props.pollMs, timeoutMs: props.pollTimeoutMs })
  } catch {
    checked = { ...post, status: 'pending' }
  }
  outcome.value = { ...checked, discussion_id: discussionId }
  const s = checked?.status
  phase.value = s === 'published' || s === 'held' || s === 'blocked' ? s : 'slow'
  if (phase.value !== 'blocked') {
    title.value = ''
    body.value = ''
    clearPhotos()
  }
  if (phase.value === 'blocked') void loadStatus()
  emit('posted', outcome.value)
}

async function sendAppeal() {
  appeal.value.error = ''
  try {
    await appealPost(outcome.value.id, appeal.value.note.trim())
    appeal.value.sent = true
    appeal.value.open = false
  } catch (err) {
    appeal.value.error = explain(err)
  }
}

function again() {
  phase.value = 'idle'
  outcome.value = null
  photosSent.value = { sent: 0, failed: 0 }
  appeal.value = { open: false, note: '', sent: false, error: '' }
}

onMounted(loadStatus)

// Opened on purpose (Reply, Start a discussion): the text box takes the
// focus once it is there. Done here rather than with an `autofocus`
// attribute, which a browser ignores on an element added after the page
// loaded once anything else has had the focus.
const bodyEl = ref(null)
onMounted(() => { if (props.autofocus) bodyEl.value?.focus() })
</script>

<template>
  <div class="composer" :data-testid="starting ? 'discussion-composer' : 'post-composer'">
    <p v-if="!signedIn" class="composer__signin">
      <a :href="loginHref">{{ $t('discussions.sign_in_to_take_part') }}</a>
    </p>

    <template v-else-if="phase === 'idle' || phase === 'sending'">
      <p v-if="pauseMessage" class="composer__pause" data-testid="composer-paused">{{ pauseMessage }}</p>
      <input
        v-if="starting"
        v-model="title"
        class="composer__title"
        type="text"
        :maxlength="MAX_TITLE"
        :placeholder="$t('discussions.title_placeholder')"
        :aria-label="$t('discussions.title_label')"
        data-testid="composer-title"
      >
      <textarea
        ref="bodyEl"
        v-model="body"
        class="composer__body"
        :maxlength="MAX_BODY"
        :rows="starting ? 5 : 3"
        :placeholder="starting ? $t('discussions.body_placeholder') : $t('discussions.comment_placeholder')"
        :aria-label="$t('discussions.body_label')"
        data-testid="composer-body"
      />
      <div v-if="photosAllowed" class="composer__photos">
        <ul v-if="photos.length" class="composer__thumbs" data-testid="composer-thumbs">
          <li v-for="(p, i) in photos" :key="p.url">
            <img :src="p.url" alt="">
            <button type="button" :aria-label="$t('discussions.remove')" @click="dropPhoto(i)">×</button>
          </li>
        </ul>
        <label v-if="photos.length < MAX_PHOTOS" class="composer__add-photo">
          <input type="file" :accept="PHOTO_TYPES.join(',')" multiple data-testid="composer-photos" @change="pickPhotos">
          {{ $t('discussions.photos_add') }}
        </label>
        <p v-if="photoError" class="composer__error" data-testid="composer-photo-error">{{ photoError }}</p>
        <p v-if="photos.length" class="composer__rules">{{ $t('discussions.photo_rules') }}</p>
      </div>
      <p class="composer__rules">{{ $t('discussions.rules') }}</p>
      <p v-if="error" class="composer__error" role="alert" data-testid="composer-error">{{ error }}</p>
      <div class="composer__actions">
        <span class="composer__count">{{ body.length }} / {{ MAX_BODY }}</span>
        <button v-if="mode !== 'start' || replyTo" type="button" class="composer__cancel" @click="emit('cancel')">
          {{ $t('discussions.cancel') }}
        </button>
        <button type="button" class="composer__send" :disabled="!canSend" data-testid="composer-send" @click="send">
          {{ starting ? $t('discussions.start') : $t('discussions.send') }}
        </button>
      </div>
    </template>

    <output v-else-if="phase === 'checking'" class="composer__checking" data-testid="composer-checking">
      <span class="composer__spinner" aria-hidden="true" />
      {{ $t('discussions.checking') }}
    </output>

    <div
v-else class="composer__outcome" :class="`composer__outcome--${phase}`" aria-live="polite"
      :data-testid="`composer-${phase}`">
      <p v-if="phase === 'published'">{{ $t('discussions.outcome_published') }}</p>
      <p v-else-if="phase === 'held'">{{ $t('discussions.outcome_held') }}</p>
      <p v-else-if="phase === 'slow'">{{ $t('discussions.outcome_slow') }}</p>
      <p v-if="photosSent.sent" data-testid="composer-photos-waiting">
        {{ $t('discussions.photos_waiting', { n: photosSent.sent }, photosSent.sent) }}
      </p>
      <p v-if="photosSent.failed" class="composer__error">
        {{ $t('discussions.photos_failed', { n: photosSent.failed }, photosSent.failed) }}
      </p>
      <template v-else-if="phase === 'blocked'">
        <p>{{ $t('discussions.outcome_blocked') }}</p>
        <p v-if="outcome?.moderation?.reason" class="composer__reason" data-testid="composer-reason">
          “{{ outcome.moderation.reason }}”
        </p>
        <p v-if="outcome?.moderation?.categories?.length" class="composer__categories">
          <span v-for="c in outcome.moderation.categories" :key="c" class="composer__chip">
            {{ $t(`discussions.category.${c}`) }}
          </span>
        </p>
        <p v-if="pauseMessage" class="composer__pause">{{ pauseMessage }}</p>
        <p v-if="appeal.sent" data-testid="composer-appealed">{{ $t('discussions.appeal_sent') }}</p>
        <template v-else-if="outcome?.can_appeal">
          <button
v-if="!appeal.open" type="button" class="composer__link" data-testid="composer-appeal"
            @click="appeal.open = true">
            {{ $t('discussions.appeal') }}
          </button>
          <div v-else class="composer__appeal">
            <textarea
v-model="appeal.note" rows="2" maxlength="1000"
              :placeholder="$t('discussions.appeal_placeholder')" :aria-label="$t('discussions.appeal_placeholder')"
              data-testid="composer-appeal-note" />
            <p v-if="appeal.error" class="composer__error">{{ appeal.error }}</p>
            <button
type="button" class="composer__send" :disabled="!appeal.note.trim()"
              data-testid="composer-appeal-send" @click="sendAppeal">
              {{ $t('discussions.appeal_send') }}
            </button>
          </div>
        </template>
      </template>
      <button type="button" class="composer__link" data-testid="composer-again" @click="again">
        {{ phase === 'blocked' ? $t('discussions.edit_again') : $t('discussions.write_another') }}
      </button>
    </div>
  </div>
</template>

<style scoped>
.composer { display: flex; flex-direction: column; gap: 0.45rem; }
.composer__title, .composer__body, .composer__appeal textarea {
  width: 100%; box-sizing: border-box; padding: 0.5rem 0.6rem; font: inherit; font-size: 0.9rem;
  color: var(--text); background: var(--bg); border: 1px solid var(--border); border-radius: var(--radius);
}
.composer__title { font-weight: 600; }
.composer__body { resize: vertical; min-height: 4rem; }
.composer__rules { font-size: 0.75rem; color: var(--muted); margin: 0; }
.composer__photos { display: flex; flex-direction: column; gap: 0.35rem; }
.composer__thumbs { list-style: none; margin: 0; padding: 0; display: flex; flex-wrap: wrap; gap: 0.4rem; }
.composer__thumbs li { position: relative; }
.composer__thumbs img { width: 72px; height: 54px; object-fit: cover; border-radius: 4px; border: 1px solid var(--border); display: block; }
.composer__thumbs button {
  position: absolute; top: -6px; right: -6px; width: 18px; height: 18px; border-radius: 50%;
  border: 1px solid var(--border); background: var(--surface); color: var(--text); cursor: pointer;
  font-size: 0.7rem; line-height: 1; padding: 0;
}
.composer__add-photo { font-size: 0.8rem; color: var(--accent); cursor: pointer; align-self: flex-start; }
.composer__add-photo input { position: absolute; width: 1px; height: 1px; opacity: 0; }
.composer__actions { display: flex; align-items: center; gap: 0.5rem; justify-content: flex-end; }
.composer__count { font-size: 0.7rem; color: var(--muted); margin-right: auto; }
.composer__send {
  padding: 0.35rem 0.9rem; border: 1px solid var(--cta); background: var(--cta);
  color: var(--bg); border-radius: var(--radius); font-size: 0.85rem; cursor: pointer;
}
.composer__send:disabled { opacity: 0.5; cursor: default; }
.composer__cancel, .composer__link {
  background: none; border: none; color: var(--accent); font-size: 0.85rem; cursor: pointer; padding: 0;
  align-self: flex-start;
}
.composer__error { color: var(--negative); font-size: 0.8rem; margin: 0; }
.composer__pause { font-size: 0.8rem; color: var(--muted); margin: 0; }
.composer__signin { font-size: 0.85rem; margin: 0; }
.composer__signin a { color: var(--accent); }
.composer__checking { display: flex; align-items: center; gap: 0.5rem; font-size: 0.85rem; color: var(--muted); margin: 0; }
.composer__spinner {
  width: 0.9rem; height: 0.9rem; border: 2px solid var(--border); border-top-color: var(--accent);
  border-radius: 50%; animation: composer-spin 0.9s linear infinite;
}
@keyframes composer-spin { to { transform: rotate(360deg); } }
.composer__outcome { font-size: 0.85rem; padding: 0.6rem 0.75rem; border-radius: var(--radius); border: 1px solid var(--border); }
.composer__outcome p { margin: 0 0 0.35rem; }
.composer__outcome--blocked { border-color: var(--negative); }
.composer__reason { font-style: italic; }
.composer__chip {
  display: inline-block; font-size: 0.7rem; padding: 0.1rem 0.45rem; margin-right: 0.3rem;
  border: 1px solid var(--border); border-radius: var(--radius-sm); color: var(--muted);
}
.composer__appeal { display: flex; flex-direction: column; gap: 0.35rem; margin-bottom: 0.35rem; }
@media (prefers-reduced-motion: reduce) { .composer__spinner { animation: none; } }
</style>
