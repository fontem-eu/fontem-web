<script setup>
/**
 * /ask: where text selected elsewhere arrives (src/utils/askIncoming.js), from
 * the browser extension and the phone's share sheet.
 *
 * The text leaves the address bar at once, so it is not in the history or a
 * copied link, and nothing is sent until the reader asks. Signed in, the
 * extension's "Is this correct?" asks straight away: it was one click on one
 * thing, and the answer is private. A visitor always sees first that the answer
 * will be public, with the source it would show, and chooses.
 */
import { ref, computed, onMounted } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { useI18n } from 'vue-i18n'
import { isAuthed } from '../api/session.js'
import { MAX_QUESTION, MAX_QUOTE, readIncoming } from '../utils/askIncoming.js'
import { returnAfterLogin } from '../utils/afterLogin.js'
import AskAnswer from '../components/AskAnswer.vue'

const DRAFT = 'dargle-ask-draft'

const route = useRoute()
const router = useRouter()
const { t } = useI18n()

const question = ref('')
const quote = ref('')
const source = ref('')
const trimmed = ref(false)
// What was asked: set once, and the answer panel takes it from there.
const asked = ref(null)

const canAsk = computed(() => Boolean(question.value.trim() || quote.value.trim()))

function submit() {
  if (!canAsk.value) return
  asked.value = {
    // The API needs a question; selected text alone asks the obvious one.
    query: question.value.trim() || t('ask_page.default_question'),
    quote: quote.value.trim(),
    sourceUrl: source.value,
  }
}

function signInFirst() {
  try {
    sessionStorage.setItem(DRAFT, JSON.stringify({
      question: question.value, quote: quote.value, source: source.value }))
  } catch { /* private mode: they will have to select it again */ }
  returnAfterLogin('/ask')
  router.push('/login')
}

/** The draft saved before signing in, once. */
function takeDraft() {
  try {
    const saved = sessionStorage.getItem(DRAFT)
    sessionStorage.removeItem(DRAFT)
    return saved ? JSON.parse(saved) : null
  } catch {
    return null
  }
}

onMounted(() => {
  const incoming = readIncoming(globalThis.location?.search, globalThis.location?.hash)
  const draft = takeDraft()
  question.value = incoming.question || draft?.question || ''
  quote.value = incoming.quote || draft?.quote || ''
  source.value = incoming.source || draft?.source || ''
  trimmed.value = incoming.trimmed
  // Off the address bar and the history. replaceState rather than the router:
  // the router would keep the query in its own record of this navigation.
  if (route.fullPath !== '/ask' || globalThis.location?.hash) {
    globalThis.history?.replaceState(globalThis.history.state, '', '/ask')
  }
  if (globalThis.document) document.title = `${t('ask_page.title')} | Dargle`
  if (incoming.auto && isAuthed.value) submit()
})
</script>

<template>
  <div class="ask-page" data-testid="ask-page">
    <h1>{{ t('ask_page.title') }}</h1>

    <form v-if="!asked" class="ask-form" data-testid="ask-form" @submit.prevent="submit">
      <p class="ask-lede">{{ t('ask_page.lede') }}</p>

      <label v-if="quote" class="ask-field">
        <span>{{ t('ask_page.quote_label') }}</span>
        <textarea v-model="quote" rows="6" :maxlength="MAX_QUOTE" data-testid="ask-quote" />
      </label>
      <p v-if="trimmed" class="ask-note" data-testid="ask-trimmed">{{ t('ask_page.trimmed', { n: MAX_QUOTE }) }}</p>

      <p v-if="source" class="ask-source" data-testid="ask-source">
        <span>{{ t('ask_page.source_label') }}</span>
        <span class="ask-source-url">{{ source }}</span>
        <button type="button" class="ask-link" data-testid="ask-source-remove" @click="source = ''">
          {{ t('ask_page.remove_source') }}
        </button>
      </p>

      <label class="ask-field">
        <span>{{ t('ask_page.question_label') }}</span>
        <input
          v-model="question"
          type="text"
          :maxlength="MAX_QUESTION"
          :placeholder="quote ? t('ask_page.default_question') : t('ask_page.placeholder')"
          data-testid="ask-question"
        >
      </label>

      <template v-if="isAuthed">
        <button type="submit" class="ask-btn ask-btn--primary" :disabled="!canAsk" data-testid="ask-submit">
          {{ t('ask_page.submit') }}
        </button>
      </template>
      <template v-else>
        <p class="ask-note" data-testid="ask-public-notice">{{ t('ask_page.public_notice') }}</p>
        <div class="ask-choices">
          <button type="button" class="ask-btn ask-btn--primary" data-testid="ask-sign-in-first" @click="signInFirst">
            {{ t('ask_page.sign_in_first') }}
          </button>
          <button type="submit" class="ask-btn" :disabled="!canAsk" data-testid="ask-publicly">
            {{ t('ask_page.ask_publicly') }}
          </button>
        </div>
      </template>
    </form>

    <template v-else>
      <blockquote v-if="asked.quote" class="ask-asked-quote" data-testid="ask-asked-quote">{{ asked.quote }}</blockquote>
      <AskAnswer :query="asked.query" :quote="asked.quote" :source-url="asked.sourceUrl" auto-start />
    </template>
  </div>
</template>

<style scoped>
.ask-page { max-width: 820px; margin: 0 auto; padding: 1.25rem 1rem 3rem; color: var(--text); }
.ask-page h1 { font-size: 1.5rem; margin: 0 0 0.5rem; }
.ask-lede { opacity: 0.8; margin: 0 0 1rem; }
.ask-form { display: flex; flex-direction: column; gap: 0.75rem; }
.ask-field { display: flex; flex-direction: column; gap: 0.25rem; font-size: 0.9rem; font-weight: 600; }
.ask-field textarea, .ask-field input {
  font: inherit; font-weight: 400; padding: 0.5rem 0.6rem; border: 1px solid var(--border);
  border-radius: 8px; background: var(--bg); color: var(--text); box-sizing: border-box; width: 100%;
}
.ask-field textarea { resize: vertical; }
.ask-note { font-size: 0.88rem; opacity: 0.85; margin: 0; }
.ask-source { display: flex; flex-wrap: wrap; gap: 0.4rem; align-items: baseline; font-size: 0.85rem; margin: 0; }
.ask-source-url { overflow-wrap: anywhere; opacity: 0.8; }
.ask-link { background: none; border: none; color: var(--accent); cursor: pointer; font-size: 0.85rem; text-decoration: underline; padding: 0; }
.ask-choices { display: flex; flex-wrap: wrap; gap: 0.5rem; }
.ask-btn { align-self: flex-start; background: none; border: 1px solid var(--border); border-radius: 8px; padding: 0.5rem 0.9rem; cursor: pointer; color: var(--text); font-size: 0.92rem; }
.ask-btn--primary { background: var(--accent); border-color: var(--accent); color: #fff; font-weight: 600; }
.ask-btn:disabled { opacity: 0.6; cursor: not-allowed; }
.ask-asked-quote { margin: 0 0 1rem; padding: 0.4rem 0.8rem; border-left: 3px solid var(--border); white-space: pre-wrap; overflow-wrap: anywhere; opacity: 0.9; }
</style>
