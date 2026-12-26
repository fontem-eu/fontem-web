<script setup>
/**
 * VoiceButton — give a discussion your voice (a microphone), or take it
 * back. One per reader; not on your own discussion.
 *
 * Optimistic: the count moves on click and the server's answer replaces
 * it; a failure puts it back.
 */
import { computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { isAuthed } from '../../api/session.js'
import { toggleVoice } from '../../api/discussions.js'

const props = defineProps({
  discussionId: { type: String, required: true },
  voices: { type: Number, default: 0 },
  voiced: { type: Boolean, default: false },
  // The author's own discussion, or an account that may not give one.
  canVoice: { type: Boolean, default: true },
  compact: { type: Boolean, default: false },
})
const emit = defineEmits(['change'])
const { t } = useI18n()

const count = ref(props.voices)
const mine = ref(props.voiced)
const busy = ref(false)
watch(() => [props.voices, props.voiced], ([v, m]) => { count.value = v; mine.value = m })

const signedIn = computed(() => typeof localStorage !== 'undefined' && isAuthed.value)
const disabled = computed(() => busy.value || !signedIn.value || !props.canVoice)
const tooltip = computed(() => {
  if (!signedIn.value) return t('discussions.voice_sign_in')
  if (!props.canVoice) return t('discussions.voice_own')
  return mine.value ? t('discussions.voice_take_back') : t('discussions.voice_give')
})

async function toggle() {
  if (disabled.value) return
  busy.value = true
  const before = { count: count.value, mine: mine.value }
  mine.value = !before.mine
  count.value = before.count + (mine.value ? 1 : -1)
  try {
    const r = await toggleVoice(props.discussionId)
    count.value = r.voices
    mine.value = r.voiced
    emit('change', r)
  } catch {
    count.value = before.count
    mine.value = before.mine
  } finally {
    busy.value = false
  }
}
</script>

<template>
  <button
    type="button"
    class="voice-btn"
    :class="{ 'voice-btn--on': mine, 'voice-btn--compact': compact }"
    :disabled="disabled"
    :title="tooltip"
    :aria-pressed="mine"
    :aria-label="`${t('discussions.voices', { n: count }, count)} — ${tooltip}`"
    data-testid="voice-button"
    @click.stop.prevent="toggle"
  >
    <svg
width="14" height="14" viewBox="0 0 24 24" aria-hidden="true" fill="none"
      stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
      <rect x="9" y="2" width="6" height="12" rx="3" :fill="mine ? 'currentColor' : 'none'" />
      <path d="M5 11a7 7 0 0 0 14 0" />
      <line x1="12" y1="18" x2="12" y2="22" />
      <line x1="8" y1="22" x2="16" y2="22" />
    </svg>
    <span class="voice-count" data-testid="voice-count">{{ count }}</span>
  </button>
</template>

<style scoped>
.voice-btn {
  display: inline-flex; align-items: center; gap: 0.3rem;
  padding: 0.25rem 0.55rem; border: 1px solid var(--border); border-radius: var(--radius-sm);
  background: var(--surface); color: var(--muted); font-size: 0.8rem; cursor: pointer;
  line-height: 1;
}
.voice-btn:hover:not(:disabled) { color: var(--accent); border-color: var(--accent); }
.voice-btn--on { color: var(--accent); border-color: var(--accent); }
.voice-btn:disabled { cursor: default; opacity: 0.75; }
.voice-btn--compact { padding: 0.15rem 0.45rem; font-size: 0.75rem; }
.voice-count { font-variant-numeric: tabular-nums; }
</style>
