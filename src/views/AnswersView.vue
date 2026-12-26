<script setup>
/**
 * Answers: the questions the Dargle assistant answered and kept
 * (community-api src/ask/answers.py). Yours, the public ones, and, for
 * administrators, the ones the question check held for review and what visitors
 * have asked. A signed-in user's private answers are on no administrator's list.
 */
import { ref, computed, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { useI18n } from 'vue-i18n'
import { isAuthed, currentUser } from '../api/session.js'
import { listAnonymousAnswers, listHeldAnswers, listMyAnswers, listPublicAnswers } from '../api/answers.js'
import { isAdmin } from '../utils/privilege.js'
import { hasVisitorKey } from '../utils/visitorKey.js'

const PAGE = 30

const route = useRoute()
const router = useRouter()
const { t, locale } = useI18n()

const admin = computed(() => isAdmin(currentUser.value))
const tabs = computed(() => [
  ...(isAuthed.value || hasVisitorKey() ? ['mine'] : []),
  'public',
  ...(admin.value ? ['held', 'anonymous'] : []),
])
const tab = computed(() => {
  const wanted = String(route.query.tab || '')
  return tabs.value.includes(wanted) ? wanted : tabs.value[0]
})

const items = ref([])
const loading = ref(false)
const more = ref(false)
const failed = ref(false)

const LOADERS = {
  mine: (before) => listMyAnswers({ limit: PAGE, before }),
  public: (before) => listPublicAnswers({ limit: PAGE, before }),
  held: () => listHeldAnswers({ limit: PAGE }),
  anonymous: (before) => listAnonymousAnswers({ limit: PAGE, before }),
}
const CURSOR = { public: 'published_at', anonymous: 'created_at' }
const cursorOf = (a) => a[CURSOR[tab.value] || 'updated_at']
const showsVisibility = computed(() => tab.value === 'mine' || tab.value === 'anonymous')

async function load(append = false) {
  loading.value = true
  failed.value = false
  const which = tab.value
  try {
    const before = append && items.value.length ? cursorOf(items.value.at(-1)) : undefined
    const res = await LOADERS[which](before)
    if (which !== tab.value) return
    const page = Array.isArray(res?.items) ? res.items : []
    items.value = append ? [...items.value, ...page] : page
    more.value = which !== 'held' && page.length === PAGE
  } catch {
    failed.value = true
  } finally {
    loading.value = false
  }
}

function formatDate(iso) {
  if (!iso) return ''
  try {
    return new Date(iso).toLocaleDateString(locale.value, { year: 'numeric', month: 'short', day: 'numeric' })
  } catch { return iso.slice(0, 10) }
}

const TAB_LABEL = {
  mine: 'answers.yours', public: 'answers.public', held: 'answers.held', anonymous: 'answers.anonymous_tab',
}
const EMPTY = {
  mine: 'answers.none_yet', public: 'answers.none_public', held: 'answers.none_held', anonymous: 'answers.none_anonymous',
}

watch(tab, () => { items.value = []; load() }, { immediate: true })
watch(isAuthed, () => load())
if (typeof document !== 'undefined') document.title = `${t('answers.index_title')} | Dargle`
</script>

<template>
  <div class="answers-index" data-testid="answers-index">
    <h1>{{ t('answers.index_title') }}</h1>
    <p class="ai-lede">{{ t('answers.index_lede') }}</p>
    <p v-if="route.query.deleted" class="ai-notice" data-testid="answers-deleted">{{ t('answers.deleted') }}</p>

    <nav v-if="tabs.length > 1" class="ai-tabs" role="tablist">
      <button
        v-for="name in tabs"
        :key="name"
        type="button"
        role="tab"
        class="ai-tab"
        :class="{ active: name === tab }"
        :aria-selected="name === tab"
        :data-testid="`answers-tab-${name}`"
        @click="router.replace({ query: { tab: name } })"
      >{{ t(TAB_LABEL[name]) }}</button>
    </nav>

    <ul v-if="items.length" class="ai-list" data-testid="answers-list">
      <li v-for="a in items" :key="a.id" class="ai-item" data-testid="answers-item">
        <RouterLink :to="a.path" class="ai-question">{{ a.question }}</RouterLink>
        <p v-if="a.summary" class="ai-summary">{{ a.summary }}</p>
        <p class="ai-meta">
          <span v-if="showsVisibility" class="ai-badge" :class="`ai-badge--${a.visibility}`">
            {{ t(`answers.visibility.${a.visibility}`) }}
          </span>
          <span v-if="a.route === 'fact_check'">{{ t('ask.kind_fact_check') }} · </span>
          {{ formatDate(cursorOf(a)) }}
          <span v-if="a.revision > 1"> · {{ t('answers.revision_of', { n: a.revision, total: a.revision }) }}</span>
        </p>
      </li>
    </ul>
    <p v-else-if="loading" class="ai-muted">{{ t('answers.loading') }}</p>
    <p v-else-if="failed" class="ai-muted">{{ t('answers.action_failed') }}</p>
    <p v-else class="ai-muted" data-testid="answers-empty">{{ t(EMPTY[tab]) }}</p>

    <button v-if="more && !loading" type="button" class="ai-more" data-testid="answers-more" @click="load(true)">
      {{ t('answers.load_more') }}
    </button>
  </div>
</template>

<style scoped>
.answers-index { max-width: 820px; margin: 0 auto; padding: 1.25rem 1rem 3rem; color: var(--text); }
.answers-index h1 { font-size: 1.5rem; margin: 0 0 0.4rem; }
.ai-lede { opacity: 0.8; margin: 0 0 1rem; }
.ai-notice { font-size: 0.9rem; }
.ai-tabs { display: flex; gap: 0.4rem; flex-wrap: wrap; border-bottom: 1px solid var(--border); margin-bottom: 0.75rem; }
.ai-tab { background: none; border: none; border-bottom: 2px solid transparent; padding: 0.45rem 0.6rem; cursor: pointer; color: var(--text); opacity: 0.75; font-size: 0.92rem; }
.ai-tab.active { opacity: 1; border-bottom-color: var(--accent); font-weight: 600; }
.ai-list { list-style: none; padding: 0; margin: 0; }
.ai-item { padding: 0.75rem 0; border-bottom: 1px solid var(--border); }
.ai-question { color: var(--text); font-weight: 600; text-decoration: none; overflow-wrap: anywhere; }
.ai-question:hover { color: var(--accent); }
.ai-summary { margin: 0.25rem 0; font-size: 0.9rem; opacity: 0.85; }
.ai-meta, .ai-muted { font-size: 0.8rem; opacity: 0.7; margin: 0.2rem 0 0; }
.ai-badge { display: inline-block; font-size: 0.72rem; font-weight: 700; padding: 0.05rem 0.45rem; border-radius: var(--radius-sm); border: 1px solid var(--border); margin-right: 0.4rem; }
.ai-badge--public { border-color: #2e7d32; color: #2e7d32; }
.ai-badge--pending { border-color: #b26a00; color: #b26a00; }
.ai-badge--removed { border-color: #c0392b; color: #c0392b; }
.ai-more { margin-top: 1rem; background: none; border: 1px solid var(--border); border-radius: var(--radius); padding: 0.45rem 0.8rem; cursor: pointer; color: var(--text); }
</style>
