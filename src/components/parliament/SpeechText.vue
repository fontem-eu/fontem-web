<script setup>
/**
 * What someone said, in full a click away.
 *
 * Opens in the reader's language where that is the one it was said in, else
 * in the Parliament's English, with the original one click away. A machine
 * made most of that English: the note says so, because someone may quote it.
 *
 * `checks` are the claims Dargle fact-checked in it (api/parliamentChecks.js):
 * their words are marked green where the data supports them, red where it
 * does not, and grey where Dargle cannot decide. Each mark ends with its
 * number, a button that opens the list of the speech's checks at that claim:
 * its verdict, what the data shows, and how it was checked.
 */
import { computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { markParagraphs } from './checkMarks.js'

const props = defineProps({
  speech: { type: Object, required: true },
  checks: { type: Array, default: () => [] },
})

/** Longer than this opens cut, with a button for the rest. */
const LONG = 420

const { t, locale } = useI18n()
const reader = computed(() => String(locale.value).slice(0, 2))
const hasEnglish = computed(() => Boolean(props.speech.text_en))

const inEnglish = ref(false)
const open = ref(false)
/** The checks list, open, and the claim a mark opened it at (its place in `checks`). */
const checksOpen = ref(false)
const chosen = ref(-1)
watch([() => props.speech.speech_id, reader], () => {
  inEnglish.value = hasEnglish.value && reader.value !== props.speech.language
  open.value = false
  checksOpen.value = false
  chosen.value = -1
}, { immediate: true })

const text = computed(() => (inEnglish.value ? props.speech.text_en : props.speech.text) || '')
// The words as said, or as they stand in the English shown.
const quoteOf = (check) => (inEnglish.value ? check.quote_en || check.quote : check.quote || check.quote_en)
const paragraphs = computed(() => markParagraphs(text.value, props.checks, quoteOf))
const TONES = ['true', 'false', 'undecided']
const tally = computed(() => TONES
  .map((tone) => ({ tone, n: props.checks.filter((c) => c.tone === tone).length }))
  .filter((x) => x.n))

const numberOf = (check) => props.checks.indexOf(check) + 1

function choose(check) {
  chosen.value = props.checks.indexOf(check)
  checksOpen.value = true
}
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
      <p v-for="(p, i) in paragraphs" :key="i">
        <template v-for="(part, j) in p" :key="j">
          <template v-if="part.check">
            <mark
              class="sx-mark"
              :class="`sx-mark--${part.check.tone}`"
              :title="t(`parliament.checks.verdict.${part.check.verdict}`)"
              :data-tone="part.check.tone"
              data-testid="speech-mark"
            >{{ part.text }}</mark>
            <sup v-if="part.end"><button
              type="button"
              class="sx-ref"
              :class="`sx-mark--${part.check.tone}`"
              :aria-label="t('parliament.checks.open', { n: numberOf(part.check), verdict: t(`parliament.checks.verdict.${part.check.verdict}`) })"
              data-testid="speech-mark-open"
              @click="choose(part.check)"
            >{{ numberOf(part.check) }}</button></sup>
          </template>
          <template v-else>{{ part.text }}</template>
        </template>
      </p>
    </div>
    <details v-if="checks.length" class="sx-checks" :open="checksOpen" data-testid="speech-checks" @toggle="checksOpen = $event.target.open">
      <summary>
        {{ t('parliament.checks.in_speech', { n: checks.length }) }}
        <span v-for="x in tally" :key="x.tone" class="sx-tally">
          <span class="sx-dot" :class="`sx-mark--${x.tone}`" aria-hidden="true" />{{ t(`parliament.checks.tone.${x.tone}`) }}: {{ x.n }}
        </span>
      </summary>
      <ul class="sx-list">
        <li v-for="(c, i) in checks" :key="i" class="sx-check" :class="{ 'sx-check--chosen': i === chosen }" data-testid="speech-check">
          <span class="sx-verdict" :class="`sx-mark--${c.tone}`">{{ i + 1 }} · {{ t(`parliament.checks.verdict.${c.verdict}`) }}</span>
          <span class="sx-claim" lang="en">{{ c.claim }}</span>
          <span v-if="c.summary" class="sx-summary" lang="en">{{ c.summary }}</span>
          <router-link v-if="c.answer_id" class="sx-how" :to="`/answers/${encodeURIComponent(c.answer_id)}`" data-testid="speech-check-how">{{ t('parliament.checks.how') }}</router-link>
        </li>
      </ul>
      <p class="sx-checks-note">{{ t('parliament.checks.note') }}</p>
    </details>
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
/* Green, red, grey: the verdict's colour, with a line under it for those who
   cannot tell the tints apart, and its name on hover and to screen readers. */
.sx-mark { color: inherit; border-radius: 3px; padding: 0 1px; text-decoration: underline; text-decoration-thickness: 2px; text-underline-offset: 3px; }
.sx-ref { margin-inline-start: 1px; padding: 0 0.3rem; border: 0; border-radius: var(--radius-sm); font: inherit; font-size: 0.72rem; font-weight: 600; line-height: 1.4; color: inherit; cursor: pointer; }
.sx-ref:focus-visible { outline: 2px solid var(--accent); outline-offset: 1px; }
.sx-mark--true { background: rgba(63, 154, 85, 0.2); text-decoration-color: #3f9a55; }
.sx-mark--false { background: rgba(195, 72, 72, 0.2); text-decoration-color: #c34848; }
.sx-mark--undecided { background: rgba(140, 143, 148, 0.22); text-decoration-color: #8c8f94; text-decoration-style: dashed; }
.sx-checks { margin: 0.5rem 0 0; font-size: 0.85rem; }
.sx-checks summary { cursor: pointer; color: var(--muted); }
.sx-tally { margin-inline-start: 0.8rem; white-space: nowrap; }
.sx-dot { display: inline-block; width: 0.6rem; height: 0.6rem; border-radius: 50%; margin-inline-end: 0.25rem; vertical-align: baseline; }
.sx-list { list-style: none; margin: 0.5rem 0 0; padding: 0; display: grid; gap: 0.5rem; }
.sx-check { display: flex; flex-direction: column; gap: 0.15rem; padding: 0.45rem 0.6rem; border-radius: var(--radius); border: 1px solid var(--border); }
.sx-check--chosen { border-color: var(--accent); }
.sx-verdict { align-self: flex-start; padding: 0 0.4rem; border-radius: 4px; font-size: 0.78rem; font-weight: 600; }
.sx-claim { font-weight: 600; }
.sx-summary { color: var(--muted); }
.sx-how { align-self: flex-start; color: var(--accent); }
.sx-checks-note { margin: 0.5rem 0 0; font-size: 0.78rem; color: var(--muted); }
</style>
