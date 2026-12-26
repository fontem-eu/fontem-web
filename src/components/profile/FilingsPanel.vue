<script setup>
/**
 * The regulated information a company filed with France's market authority
 * (AMF), from DILA's info-financière: annual and half-year reports, inside
 * information, voting rights, buybacks. Newest first, narrowed by kind, each
 * filing linking to the document as DILA publishes it.
 */
import { computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { getFilings } from '../../api/entities.js'
import { useLang } from '../../composables/useLang.js'

const props = defineProps({
  gmrId: { type: String, required: true },
})

const emit = defineEmits(['count'])

const PAGE = 20
const KINDS_SHOWN = 6

const { locale } = useI18n()
const { lang: uiLang } = useLang()

const state = ref('loading')
const items = ref([])
const kinds = ref([])
const total = ref(0)
const matching = ref(0)
const kind = ref(null)
const source = ref(null)
const moreKinds = ref(false)
let ask = 0

async function load({ append = false } = {}) {
  const mine = ++ask
  if (!append) state.value = 'loading'
  try {
    const page = await getFilings(props.gmrId, {
      kind: kind.value, limit: PAGE, offset: append ? items.value.length : 0,
    })
    if (mine !== ask) return
    items.value = append ? [...items.value, ...page.items] : page.items
    kinds.value = page.kinds || []
    total.value = page.total || 0
    matching.value = page.matching || 0
    source.value = page.source || null
    state.value = 'done'
    if (!append) emit('count', total.value)
  } catch {
    if (mine !== ask) return
    state.value = 'error'
    emit('count', 0)
  }
}

function pick(k) {
  kind.value = kind.value === k ? null : k
  void load()
}

const shownKinds = computed(() => (moreKinds.value ? kinds.value : kinds.value.slice(0, KINDS_SHOWN)))

function date(value) {
  if (!value) return ''
  try {
    return new Intl.DateTimeFormat(locale.value, { dateStyle: 'medium' }).format(new Date(value))
  } catch {
    return value
  }
}

watch(() => props.gmrId, () => { kind.value = null; void load() }, { immediate: true })
watch(uiLang, () => load())
</script>

<template>
  <div class="fp" data-testid="filings-panel">
    <p v-if="state === 'loading'" class="fp-muted">{{ $t('app.loading') }}</p>
    <p v-else-if="state === 'error'" class="fp-muted">{{ $t('filings.load_failed') }}</p>
    <template v-else>
      <p class="fp-lede">{{ $t('filings.lede', { n: total.toLocaleString(locale) }) }}</p>

      <fieldset v-if="kinds.length > 1" class="fp-kinds">
        <legend class="fp-legend">{{ $t('filings.by_kind') }}</legend>
        <button
          type="button"
          class="fp-kind"
          :class="{ 'fp-kind--on': kind === null }"
          :aria-pressed="kind === null"
          @click="pick(null)"
        >{{ $t('filings.all') }} <span class="fp-n">{{ total.toLocaleString(locale) }}</span></button>
        <button
          v-for="k in shownKinds"
          :key="k.kind"
          type="button"
          class="fp-kind"
          :class="{ 'fp-kind--on': kind === k.kind }"
          :aria-pressed="kind === k.kind"
          data-testid="filings-kind"
          @click="pick(k.kind)"
        >{{ k.label || k.kind }} <span class="fp-n">{{ k.count.toLocaleString(locale) }}</span></button>
        <button
          v-if="kinds.length > KINDS_SHOWN"
          type="button"
          class="fp-more-kinds"
          @click="moreKinds = !moreKinds"
        >{{ moreKinds ? $t('filings.fewer_kinds') : $t('filings.more_kinds', { n: kinds.length - KINDS_SHOWN }) }}</button>
      </fieldset>

      <ol class="fp-list" data-testid="filings-list">
        <li v-for="f in items" :key="f.id" class="fp-item">
          <time class="fp-date" :datetime="f.date">{{ date(f.date) }}</time>
          <div class="fp-body">
            <a
              v-if="f.url"
              :href="f.url"
              target="_blank"
              rel="noopener noreferrer"
              class="fp-title"
              :lang="f.title_lang || undefined"
              data-i18n-content
            >{{ f.title }}</a>
            <span v-else class="fp-title" :lang="f.title_lang || undefined" data-i18n-content>{{ f.title }}</span>
            <span class="fp-kind-label">{{ f.kind_label || f.kind }}</span>
            <span v-if="f.format" class="fp-format" translate="no">{{ f.format.toUpperCase() }}</span>
          </div>
        </li>
      </ol>

      <button
        v-if="items.length < matching"
        type="button"
        class="fp-more"
        data-testid="filings-more"
        @click="load({ append: true })"
      >{{ $t('filings.show_more', { shown: items.length, total: matching }) }}</button>

      <p v-if="source" class="fp-source">
        {{ $t('filings.source') }}
        <a :href="source.url" target="_blank" rel="noopener noreferrer" translate="no">{{ 'info-financiere.gouv.fr' }}</a>
      </p>
    </template>
  </div>
</template>

<style scoped>
.fp-muted { color: var(--muted); }
.fp-lede { margin: 0 0 0.75rem; color: var(--muted); font-size: 0.9rem; }
.fp-kinds { display: flex; flex-wrap: wrap; gap: 0.35rem; margin: 0 0 1rem; padding: 0; border: 0; min-width: 0; }
.fp-legend {
  position: absolute; width: 1px; height: 1px; padding: 0; margin: -1px;
  overflow: hidden; clip: rect(0, 0, 0, 0); white-space: nowrap; border: 0;
}
.fp-kind {
  font: inherit; font-size: 0.78rem; padding: 0.25rem 0.6rem; border-radius: var(--radius-sm);
  border: 1px solid var(--border); background: none; color: var(--text); cursor: pointer;
}
.fp-kind--on { border-color: var(--accent); background: color-mix(in srgb, var(--accent) 14%, transparent); }
.fp-n { opacity: 0.65; margin-left: 0.2rem; }
.fp-more-kinds { font: inherit; font-size: 0.78rem; border: 0; background: none; color: var(--accent); cursor: pointer; }
.fp-list { list-style: none; margin: 0; padding: 0; }
.fp-item {
  display: grid; grid-template-columns: 7.5rem 1fr; gap: 0.75rem;
  padding: 0.55rem 0; border-bottom: 1px solid var(--border);
}
.fp-date { color: var(--muted); font-size: 0.82rem; white-space: nowrap; }
.fp-body { display: flex; flex-wrap: wrap; align-items: baseline; gap: 0.25rem 0.6rem; min-width: 0; }
.fp-title { color: var(--accent); text-decoration: none; overflow-wrap: anywhere; flex: 1 1 100%; }
.fp-kind-label { font-size: 0.78rem; color: var(--muted); }
.fp-format { font-size: 0.65rem; padding: 0 0.3rem; border: 1px solid var(--border); border-radius: 0.25rem; color: var(--muted); }
.fp-more {
  margin: 0.85rem 0 0; font: inherit; font-size: 0.85rem; padding: 0.4rem 0.9rem;
  border: 1px solid var(--border); border-radius: var(--radius); background: none; color: var(--text); cursor: pointer;
}
.fp-source { margin: 0.85rem 0 0; font-size: 0.78rem; color: var(--muted); }
.fp-source a { color: var(--accent); }
@media (max-width: 560px) { .fp-item { grid-template-columns: 1fr; gap: 0.15rem; } }
</style>
