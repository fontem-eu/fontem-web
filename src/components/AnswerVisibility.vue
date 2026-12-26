<script setup>
/**
 * Who can see an answer, and the one place its owner changes that: on the
 * answer's page and under an answer just written (community-api
 * src/ask/answers.py). Going public asks once, saying what it means, because
 * it is the one thing here that reaches other people.
 */
import { computed, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { publishAnswer, unpublishAnswer } from '../api/answers.js'
import { useMyAnswers } from '../composables/useMyAnswers.js'
import { answerRefusal } from '../utils/answerRefusal.js'
import RailIcon from './RailIcon.vue'

const props = defineProps({
  answerId: { type: String, required: true },
  visibility: { type: String, required: true },
  // Asked without an account: it is theirs by this browser's key.
  anonymous: { type: Boolean, default: false },
})
const emit = defineEmits(['changed'])

const { t, locale } = useI18n()
const myAnswers = useMyAnswers()

const confirming = ref(false)
const busy = ref(false)
const failure = ref('')
const copied = ref(false)

const ICONS = { private: 'lock', pending: 'clock', public: 'globe', removed: 'lock' }

const note = computed(() => {
  if (props.visibility === 'private') {
    return props.anonymous ? t('answers.private_note_visitor') : t('answers.private_note')
  }
  return t(`answers.${props.visibility}_note`)
})
const canMakePrivate = computed(() => props.visibility === 'public' || props.visibility === 'pending')

async function change(call) {
  if (busy.value) return
  busy.value = true
  failure.value = ''
  try {
    const view = await call(props.answerId)
    confirming.value = false
    myAnswers.upsert(view)
    emit('changed', view)
  } catch (e) {
    failure.value = answerRefusal(e, t, locale.value)
  } finally {
    busy.value = false
  }
}

async function copyLink() {
  try {
    await navigator.clipboard.writeText(`${globalThis.location.origin}/answers/${props.answerId}`)
    copied.value = true
    setTimeout(() => { copied.value = false }, 1500)
  } catch { copied.value = false }
}
</script>

<template>
  <section class="vis" :class="`vis--${visibility}`" data-testid="answer-visibility-card" :data-visibility="visibility">
    <div class="vis-row">
      <span class="vis-state" data-testid="answer-visibility">
        <RailIcon :name="ICONS[visibility]" class="vis-icon" />
        {{ t(`answers.visibility.${visibility}`) }}
      </span>
      <span class="vis-note" data-testid="answer-note">{{ note }}</span>
      <span class="vis-actions">
        <button
          v-if="visibility === 'private' && !confirming"
          type="button"
          class="vis-btn vis-btn--primary"
          data-testid="answer-publish"
          @click="confirming = true"
        >
          <RailIcon name="globe" class="vis-icon" />
          {{ t('answers.make_public') }}
        </button>
        <button v-if="visibility === 'public'" type="button" class="vis-btn" data-testid="answer-copy-link" @click="copyLink">
          {{ copied ? t('answers.copied') : t('answers.copy_link') }}
        </button>
        <button
          v-if="canMakePrivate"
          type="button"
          class="vis-btn"
          :disabled="busy"
          data-testid="answer-unpublish"
          @click="change(unpublishAnswer)"
        >{{ t('answers.unpublish') }}</button>
      </span>
    </div>

    <div v-if="confirming" class="vis-confirm" data-testid="answer-publish-dialog">
      <strong>{{ t('answers.make_public_title') }}</strong>
      <p>{{ t('answers.make_public_explain') }}</p>
      <div class="vis-confirm-actions">
        <button
          type="button"
          class="vis-btn vis-btn--primary"
          :disabled="busy"
          data-testid="answer-publish-confirm"
          @click="change(publishAnswer)"
        >{{ t('answers.make_public_confirm') }}</button>
        <button type="button" class="vis-btn" :disabled="busy" data-testid="answer-publish-cancel" @click="confirming = false">
          {{ t('answers.not_now') }}
        </button>
      </div>
    </div>

    <p v-if="failure" class="vis-error" data-testid="answer-visibility-error">{{ failure }}</p>
  </section>
</template>

<style scoped>
.vis {
  border: 1px solid var(--border); border-radius: var(--radius); padding: 0.65rem 0.85rem; margin: 0.75rem 0;
  background: color-mix(in srgb, var(--accent) 5%, transparent);
}
.vis--public { border-color: #2e7d32; background: color-mix(in srgb, #2e7d32 7%, transparent); }
.vis--pending { border-color: #b26a00; background: color-mix(in srgb, #b26a00 7%, transparent); }
.vis--removed { border-color: #c0392b; background: color-mix(in srgb, #c0392b 7%, transparent); }
.vis-row { display: flex; flex-wrap: wrap; align-items: center; gap: 0.4rem 0.75rem; }
.vis-state { display: inline-flex; align-items: center; gap: 0.35rem; font-weight: 700; font-size: 0.9rem; }
.vis--public .vis-state { color: #2e7d32; }
.vis--pending .vis-state { color: #b26a00; }
.vis--removed .vis-state { color: #c0392b; }
.vis-icon { width: 16px; height: 16px; }
.vis-note { flex: 1 1 14rem; font-size: 0.86rem; opacity: 0.85; }
.vis-actions { display: inline-flex; flex-wrap: wrap; gap: 0.4rem; margin-left: auto; }
.vis-btn {
  display: inline-flex; align-items: center; gap: 0.35rem; background: none; border: 1px solid var(--border);
  border-radius: var(--radius); padding: 0.4rem 0.75rem; cursor: pointer; color: var(--text); font: inherit; font-size: 0.88rem;
}
.vis-btn--primary { background: var(--cta); border-color: var(--cta); color: var(--on-cta); font-weight: 600; }
.vis-btn:disabled { opacity: 0.6; cursor: progress; }
.vis-confirm { margin-top: 0.65rem; padding-top: 0.65rem; border-top: 1px solid var(--border); font-size: 0.9rem; }
.vis-confirm p { margin: 0.3rem 0 0.6rem; line-height: 1.45; }
.vis-confirm-actions { display: flex; flex-wrap: wrap; gap: 0.5rem; }
.vis-error { color: #c0392b; font-size: 0.88rem; margin: 0.5rem 0 0; }
</style>
