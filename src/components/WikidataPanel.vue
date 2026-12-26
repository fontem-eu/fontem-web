<script setup>
/**
 * "From Wikidata": what the open knowledge base says about the entity on
 * this page — what it is, where, since when, who owns and runs it.
 *
 * Shown only when the consolidator has linked the entity to a Wikidata
 * item, and labelled as Wikidata's, not ours: none of it is checked
 * against Dargle's sources, and a reader verifying a claim needs to know
 * which kind of fact they are looking at. Renders nothing when the item
 * cannot be read, so a mirror outage costs the page a section, not an
 * error.
 */
import { ref, watch } from 'vue'
import { getWikidataItem } from '../api/wikidata.js'
import { useLang } from '../composables/useLang.js'

const props = defineProps({
  qid: { type: String, required: true },
})

const { lang: uiLang } = useLang()
const item = ref(null)

async function load(qid) {
  item.value = null
  try {
    item.value = await getWikidataItem(qid)
  } catch {
    item.value = null
  }
}

watch(() => [props.qid, uiLang.value], ([qid]) => { if (qid) void load(qid) }, { immediate: true })

const itemUrl = (qid) => `https://www.wikidata.org/wiki/${encodeURIComponent(qid)}`
</script>

<template>
  <section v-if="item" class="wd-panel" data-testid="wikidata-panel">
    <h3>{{ $t('wikidata.title') }}</h3>
    <p v-if="item.description" class="wd-description">{{ item.description }}</p>
    <dl v-if="item.facts?.length" class="wd-facts">
      <template v-for="fact in item.facts" :key="fact.property">
        <dt>{{ fact.label }}</dt>
        <dd :data-testid="`wikidata-fact-${fact.property}`">
          <span v-for="(v, i) in fact.values" :key="v.qid || v.url || v.value">
            <a v-if="v.url" :href="v.url" target="_blank" rel="noopener noreferrer">{{ v.url }}</a>
            <a v-else-if="v.qid" :href="itemUrl(v.qid)" target="_blank" rel="noopener noreferrer">{{ v.label }}</a>
            <template v-else>{{ v.value }}</template>
            <template v-if="v.party"> ({{ v.party }})</template>
            <template v-if="i < fact.values.length - 1">, </template>
          </span>
          <span v-if="fact.more" class="wd-more"> {{ $t('wikidata.more', { n: fact.more }) }}</span>
        </dd>
      </template>
    </dl>
    <p class="wd-note">
      {{ $t('wikidata.note') }}
      <a :href="item.url" target="_blank" rel="noopener noreferrer" data-testid="wikidata-link">{{ $t('wikidata.view') }}</a>
    </p>
  </section>
</template>

<style scoped>
.wd-panel { margin-bottom: 1.5rem; }
.wd-panel h3 {
  font-size: 0.8rem; font-weight: 700; text-transform: uppercase;
  letter-spacing: 0.04em; color: var(--muted);
  margin-bottom: 0.6rem; padding-bottom: 0.3rem;
  border-bottom: 1px solid var(--border);
}
.wd-description { font-size: 0.9rem; margin: 0 0 0.6rem; color: var(--text); }
.wd-facts {
  display: grid; grid-template-columns: minmax(8rem, max-content) 1fr;
  gap: 0.3rem 1rem; margin: 0 0 0.6rem; font-size: 0.85rem;
}
.wd-facts dt { color: var(--muted); }
.wd-facts dd { margin: 0; overflow-wrap: anywhere; }
.wd-facts a { color: var(--accent); text-decoration: none; }
.wd-facts a:hover { text-decoration: underline; }
.wd-more { color: var(--muted); }
.wd-note { font-size: 0.75rem; color: var(--muted); margin: 0; }
.wd-note a { color: var(--accent); }
@media (max-width: 560px) {
  .wd-facts { grid-template-columns: 1fr; gap: 0.1rem; }
  .wd-facts dd { margin-bottom: 0.4rem; }
}
</style>
