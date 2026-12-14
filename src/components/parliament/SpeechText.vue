<script setup>
/**
 * What someone said, in full a click away.
 *
 * Opens in the reader's language where that is the one it was said in, else
 * in the Parliament's English, with the original one click away. A machine
 * made most of that English: the note says so, because someone may quote it.
 */
import { computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'

const props = defineProps({ speech: { type: Object, required: true } })

/** Longer than this opens cut, with a button for the rest. */
const LONG = 420

const { t, locale } = useI18n()
const reader = computed(() => String(locale.value).slice(0, 2))
const hasEnglish = computed(() => Boolean(props.speech.text_en))

const inEnglish = ref(false)
const open = ref(false)
watch([() => props.speech.speech_id, reader], () => {
  inEnglish.value = hasEnglish.value && reader.value !== props.speech.language
  open.value = false
}, { immediate: true })

const text = computed(() => (inEnglish.value ? props.speech.text_en : props.speech.text) || '')
const paragraphs = computed(() => text.value.split('\n').filter(Boolean))
const long = computed(() => text.value.length > LONG)

const languageName = computed(() => {
  try {
    return new Intl.DisplayNames([locale.value], { type: 'language' }).of(props.speech.language)
  } catch {
    return props.speech.language
  }
})
const note = computed(() => t(props.speech.translation_origin === 'machine'
  ? 'parliament.translated_by_machine' : 'parliament.translated'))
</script>

<template>
  <div class="sx" data-testid="speech-text">
    <div
      class="sx-words"
      :class="{ 'sx-words--cut': long && !open }"
      :lang="inEnglish ? 'en' : speech.language"
      translate="no"
    >
      <p v-for="(p, i) in paragraphs" :key="i">{{ p }}</p>
    </div>
    <p class="sx-foot">
      <button v-if="long" type="button" class="sx-btn" data-testid="speech-more" :aria-expanded="open" @click="open = !open">
        {{ open ? t('parliament.show_less') : t('parliament.show_all') }}
      </button>
      <template v-if="hasEnglish">
        <span v-if="inEnglish" data-testid="speech-translated">{{ note }}</span>
        <button type="button" class="sx-btn" data-testid="speech-language" @click="inEnglish = !inEnglish">
          {{ inEnglish ? t('parliament.show_original', { language: languageName }) : t('parliament.show_translation') }}
        </button>
      </template>
      <a v-if="speech.report_url" :href="speech.report_url" target="_blank" rel="noopener noreferrer">{{ t('parliament.official_report') }}</a>
    </p>
  </div>
</template>

<style scoped>
.sx-words p { margin: 0 0 0.6rem; line-height: 1.55; }
.sx-words--cut { display: -webkit-box; -webkit-line-clamp: 5; -webkit-box-orient: vertical; overflow: hidden; }
.sx-foot { display: flex; flex-wrap: wrap; gap: 0.2rem 1rem; align-items: baseline; margin: 0.35rem 0 0; font-size: 0.8rem; color: var(--muted); }
.sx-btn { background: none; border: 0; padding: 0; font: inherit; color: var(--accent); cursor: pointer; text-decoration: underline; text-underline-offset: 2px; }
.sx-foot a { color: var(--accent); }
</style>
