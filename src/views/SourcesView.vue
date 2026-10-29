<script setup>
/**
 * Data sources — every source the platform uses, credited.
 *
 * Reachable from the footer. The content is the API's (/sources), built from
 * each pipeline's own declaration: what the source is, what we use it for
 * and how we get it, and its references as the publisher asks to be credited
 * (publisher, maintainer, licence, citation). Nothing about a source is
 * written here; the page only lays out what the API returns. The source texts
 * are in English, as their publishers write them.
 */
import { computed, onMounted, ref } from 'vue'
import { listSources } from '../api/sources.js'

const data = ref(null)
const state = ref('loading')

onMounted(async () => {
  try {
    data.value = await listSources()
    state.value = 'ok'
  } catch {
    state.value = 'error'
  }
})

const groups = computed(() => (data.value?.themes || [])
  .map((theme) => ({ theme, sources: data.value.sources.filter((s) => s.theme === theme) }))
  .filter((g) => g.sources.length))
</script>

<template>
  <div class="src" data-testid="sources-view">
    <header class="src-hdr">
      <h1>{{ $t('sources.title') }}</h1>
      <p class="src-intro">{{ $t('sources.intro') }}</p>
    </header>

    <p v-if="state === 'loading'" class="src-msg">{{ $t('app.loading') }}</p>
    <p v-else-if="state === 'error'" class="src-msg src-err" data-testid="sources-error">
      {{ $t('sources.load_error') }}
    </p>

    <section v-for="g in groups" :key="g.theme" class="src-group" :data-testid="`sources-${g.theme}`">
      <h2>{{ $t(`sources.theme_${g.theme}`) }}</h2>
      <article v-for="s in g.sources" :key="s.producer" class="src-item" :data-testid="`source-${s.producer}`">
        <h3>{{ s.label }}</h3>
        <p class="src-summary">{{ s.summary }}</p>
        <p class="src-use"><strong>{{ $t('sources.used_for') }}</strong> {{ s.use }}</p>
        <p v-if="s.update_freq" class="src-fine">{{ $t('sources.updated') }}: {{ s.update_freq }}</p>
        <ul class="src-refs">
          <li v-for="r in s.references" :key="r.name" class="src-ref">
            <a :href="r.url" target="_blank" rel="noopener">{{ r.name }}</a>
            <dl>
              <template v-if="r.publisher">
                <dt>{{ $t('sources.publisher') }}</dt><dd>{{ r.publisher }}</dd>
              </template>
              <template v-if="r.maintainer">
                <dt>{{ $t('sources.maintainer') }}</dt><dd>{{ r.maintainer }}</dd>
              </template>
              <template v-if="r.licence">
                <dt>{{ $t('sources.licence') }}</dt>
                <dd>
                  <a v-if="r.licence_url" :href="r.licence_url" target="_blank" rel="noopener">{{ r.licence }}</a>
                  <template v-else>{{ r.licence }}</template>
                </dd>
              </template>
              <template v-if="r.citation">
                <dt>{{ $t('sources.cite_as') }}</dt><dd class="src-cite">{{ r.citation }}</dd>
              </template>
            </dl>
          </li>
        </ul>
      </article>
    </section>
  </div>
</template>

<style scoped>
.src { max-width: 56rem; margin: 0 auto; padding: 1.5rem 1rem 3rem; }
.src-hdr h1 { font-size: 1.7rem; margin: 0 0 0.5rem; }
.src-intro { color: var(--muted); margin: 0 0 1.5rem; }
.src-msg { color: var(--muted); }
.src-err { color: #dc2626; }
.src-group { margin: 0 0 2rem; }
.src-group h2 { font-size: 1.1rem; margin: 0 0 0.75rem; padding-bottom: 0.3rem;
  border-bottom: 1px solid var(--border, rgba(127, 127, 127, 0.3)); }
.src-item { padding: 0.75rem 0 1rem; border-bottom: 1px solid var(--border, rgba(127, 127, 127, 0.15)); }
.src-item h3 { font-size: 1rem; margin: 0 0 0.3rem; }
.src-summary { margin: 0 0 0.4rem; }
.src-use { margin: 0 0 0.3rem; font-size: 0.92rem; }
.src-fine { margin: 0 0 0.5rem; font-size: 0.8rem; color: var(--muted); }
.src-refs { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: 0.6rem; }
.src-ref { padding: 0.5rem 0.7rem; border-left: 3px solid var(--accent);
  background: var(--surface-2, rgba(127, 127, 127, 0.06)); font-size: 0.88rem; }
.src-ref dl { display: grid; grid-template-columns: max-content 1fr; gap: 0.15rem 0.75rem; margin: 0.35rem 0 0; }
.src-ref dt { color: var(--muted); }
.src-ref dd { margin: 0; overflow-wrap: anywhere; }
.src-cite { font-style: italic; }
@media (max-width: 30rem) {
  .src-ref dl { grid-template-columns: 1fr; }
  .src-ref dt { margin-top: 0.3rem; }
}
</style>
