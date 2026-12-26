<script setup>
/**
 * Catalogue — every dataset and data source the platform uses, plans to use
 * or has assessed, and whether it has been taken in.
 *
 * Two parts. Worldwide and EU-wide sources stand alone, grouped by theme.
 * Sources that exist country by country (company registers, beneficial-
 * ownership registers, procurement portals...) are grouped by kind, with
 * each EU member state's instance: a country with none listed is one nobody
 * has looked at yet, which is not the same as a country known to have none.
 *
 * The content is the API's (/catalogue/sources), read from the graph where
 * the catalogue job puts it. Source names and descriptions are in the
 * language their publishers use; only the page's own words are translated.
 */
import { computed, onMounted, ref } from 'vue'
import { listCatalogue } from '../api/catalogue.js'

const STATUSES = ['loaded', 'planned', 'not_loaded', 'restricted']
const THEMES = ['procurement', 'corporate', 'securities', 'influence', 'trade',
  'geography', 'climate', 'statistics', 'reference']

const data = ref(null)
const state = ref('loading')
const country = ref('')

onMounted(async () => {
  try {
    data.value = await listCatalogue()
    state.value = 'ok'
  } catch {
    state.value = 'error'
  }
})

const themeGroups = computed(() => {
  const sources = data.value?.sources || []
  const order = (t) => (THEMES.includes(t) ? THEMES.indexOf(t) : THEMES.length)
  const themes = [...new Set(sources.map((s) => s.theme || 'reference'))]
    .sort((a, b) => order(a) - order(b))
  return themes.map((theme) => ({
    theme, sources: sources.filter((s) => (s.theme || 'reference') === theme),
  }))
})

/** Every member state, then any other country a category has an instance for. */
function rows(category) {
  const byCountry = new Map()
  for (const inst of category.instances) {
    if (!byCountry.has(inst.country)) byCountry.set(inst.country, [])
    byCountry.get(inst.country).push(inst)
  }
  const members = (data.value?.member_states || [])
    .map((m) => ({ code: m.code, name: m.name, instances: byCountry.get(m.code) || [] }))
  const memberCodes = new Set(members.map((m) => m.code))
  const others = [...byCountry.entries()]
    .filter(([code]) => !memberCodes.has(code))
    .map(([code, list]) => ({ code, name: list[0].country_name, instances: list, other: true }))
    .sort((a, b) => a.name.localeCompare(b.name))
  const all = [...members, ...others]
  return country.value ? all.filter((r) => r.code === country.value) : all
}

const categories = computed(() => (data.value?.categories || [])
  .map((c) => ({ ...c, rows: rows(c) })))

function date(iso) {
  return iso ? iso.slice(0, 10) : ''
}
</script>

<template>
  <div class="cat" data-testid="catalogue-view">
    <header class="cat-hdr">
      <h1>{{ $t('catalogue.title') }}</h1>
      <p class="cat-intro">{{ $t('catalogue.intro') }}</p>
      <p class="cat-intro cat-fine">
        {{ $t('catalogue.credits_note') }}
        <router-link to="/sources">{{ $t('catalogue.credits_link') }}</router-link>
      </p>
    </header>

    <p v-if="state === 'loading'" class="cat-msg">{{ $t('app.loading') }}</p>
    <p v-else-if="state === 'error'" class="cat-msg cat-err" data-testid="catalogue-error">
      {{ $t('catalogue.load_error') }}
    </p>

    <template v-else>
      <ul class="cat-legend" data-testid="catalogue-legend">
        <li v-for="s in STATUSES" :key="s">
          <span :class="['cat-badge', `cat-badge--${s}`]">{{ $t(`catalogue.status_${s}`) }}</span>
          <span class="cat-count">{{ data.counts?.[s] || 0 }}</span>
        </li>
      </ul>

      <section class="cat-part" data-testid="catalogue-global">
        <h2>{{ $t('catalogue.global_title') }}</h2>
        <div v-for="g in themeGroups" :key="g.theme" class="cat-theme">
          <h3>{{ $t(`sources.theme_${g.theme}`) }}</h3>
          <article
v-for="s in g.sources" :key="s.source_id" class="cat-item"
                   :data-testid="`catalogue-source-${s.source_id}`">
            <div class="cat-item-head">
              <span class="cat-name">{{ s.name }}</span>
              <span :class="['cat-badge', `cat-badge--${s.status}`]">{{ $t(`catalogue.status_${s.status}`) }}</span>
              <span class="cat-scope">{{ $t(`catalogue.scope_${s.scope}`) }}</span>
            </div>
            <p v-if="s.summary" class="cat-summary">{{ s.summary }}</p>
            <p class="cat-fine">
              <template v-if="s.publisher">{{ s.publisher }}</template>
              <template v-if="s.url"> · <a :href="s.url" target="_blank" rel="noopener">{{ $t('catalogue.website') }}</a></template>
              <template v-if="s.licence"> · {{ s.licence }}</template>
              <template v-if="s.last_loaded_at"> · {{ $t('catalogue.last_loaded', { date: date(s.last_loaded_at) }) }}</template>
            </p>
            <p v-if="s.status_note" class="cat-note">{{ s.status_note }}</p>
          </article>
        </div>
      </section>

      <section class="cat-part" data-testid="catalogue-national">
        <div class="cat-part-head">
          <h2>{{ $t('catalogue.national_title') }}</h2>
          <label class="cat-filter">
            <span>{{ $t('catalogue.country') }}</span>
            <select v-model="country" data-testid="catalogue-country">
              <option value="">{{ $t('catalogue.all_countries') }}</option>
              <option v-for="m in data.member_states" :key="m.code" :value="m.code">{{ m.name }}</option>
            </select>
          </label>
        </div>
        <p class="cat-intro">{{ $t('catalogue.national_intro') }}</p>

        <article
v-for="c in categories" :key="c.category_id" class="cat-category"
                 :data-testid="`catalogue-category-${c.category_id}`">
          <h3>{{ c.name }}</h3>
          <p v-if="c.description" class="cat-summary">{{ c.description }}</p>
          <table class="cat-table">
            <tbody>
              <tr
v-for="r in c.rows" :key="r.code" :data-testid="`catalogue-${c.category_id}-${r.code}`"
                  :class="{ 'cat-row--empty': !r.instances.length, 'cat-row--other': r.other }">
                <th scope="row">{{ r.name }}</th>
                <td>
                  <span v-if="!r.instances.length" class="cat-none">{{ $t('catalogue.no_source') }}</span>
                  <div v-for="i in r.instances" :key="i.source_id" class="cat-inst">
                    <span :class="['cat-badge', `cat-badge--${i.status}`]">{{ $t(`catalogue.status_${i.status}`) }}</span>
                    <a v-if="i.url" :href="i.url" target="_blank" rel="noopener" class="cat-name">{{ i.name }}</a>
                    <span v-else class="cat-name">{{ i.name }}</span>
                    <span v-if="i.publisher" class="cat-fine"> — {{ i.publisher }}</span>
                    <span v-if="i.last_loaded_at" class="cat-fine"> · {{ $t('catalogue.last_loaded', { date: date(i.last_loaded_at) }) }}</span>
                    <div v-if="i.access || i.status_note" class="cat-fine">
                      <template v-if="i.access">{{ $t('catalogue.access') }}: {{ i.access }}</template>
                      <template v-if="i.access && i.status_note"> · </template>
                      <template v-if="i.status_note">{{ i.status_note }}</template>
                    </div>
                  </div>
                </td>
              </tr>
            </tbody>
          </table>
        </article>
      </section>
    </template>
  </div>
</template>

<style scoped>
.cat { max-width: 60rem; margin: 0 auto; padding: 1.5rem 1rem 3rem; }
.cat-hdr h1 { font-size: 1.7rem; margin: 0 0 0.5rem; }
.cat-intro { color: var(--muted); margin: 0 0 1rem; }
.cat-msg { color: var(--muted); }
.cat-err { color: #dc2626; }
.cat-fine { font-size: 0.82rem; color: var(--muted); }
.cat-legend { list-style: none; display: flex; flex-wrap: wrap; gap: 0.5rem 1.25rem; padding: 0; margin: 0 0 1.5rem; }
.cat-legend li { display: flex; align-items: center; gap: 0.4rem; }
.cat-count { font-variant-numeric: tabular-nums; color: var(--muted); }
.cat-part { margin: 0 0 2.5rem; }
.cat-part h2 { font-size: 1.25rem; margin: 0 0 0.75rem; padding-bottom: 0.3rem;
  border-bottom: 1px solid var(--border, rgba(127, 127, 127, 0.3)); }
.cat-part-head { display: flex; flex-wrap: wrap; align-items: baseline; justify-content: space-between; gap: 0.5rem; }
.cat-filter { display: flex; align-items: center; gap: 0.4rem; font-size: 0.9rem; }
.cat-theme h3, .cat-category h3 { font-size: 1.02rem; margin: 1.25rem 0 0.4rem; }
.cat-item { padding: 0.55rem 0 0.7rem; border-bottom: 1px solid var(--border, rgba(127, 127, 127, 0.15)); }
.cat-item-head { display: flex; flex-wrap: wrap; align-items: center; gap: 0.5rem; }
.cat-name { font-weight: 600; }
.cat-scope { font-size: 0.75rem; color: var(--muted); text-transform: uppercase; letter-spacing: 0.04em; }
.cat-summary { margin: 0.3rem 0; }
.cat-note { margin: 0.2rem 0 0; font-size: 0.85rem; font-style: italic; color: var(--muted); }
.cat-badge { display: inline-block; padding: 0.05rem 0.45rem; border-radius: var(--radius-sm); font-size: 0.72rem;
  font-weight: 600; white-space: nowrap; border: 1px solid transparent; }
.cat-badge--loaded { background: rgba(22, 163, 74, 0.14); color: #15803d; border-color: rgba(22, 163, 74, 0.35); }
.cat-badge--planned { background: rgba(37, 99, 235, 0.12); color: #1d4ed8; border-color: rgba(37, 99, 235, 0.3); }
.cat-badge--not_loaded { background: rgba(127, 127, 127, 0.12); color: var(--muted); border-color: rgba(127, 127, 127, 0.3); }
.cat-badge--restricted { background: rgba(217, 119, 6, 0.12); color: #b45309; border-color: rgba(217, 119, 6, 0.3); }
.cat-table { width: 100%; border-collapse: collapse; font-size: 0.9rem; }
.cat-table th { text-align: left; font-weight: 500; vertical-align: top; padding: 0.4rem 0.75rem 0.4rem 0;
  width: 11rem; white-space: nowrap; }
.cat-table td { padding: 0.4rem 0; vertical-align: top; }
.cat-table tr + tr th, .cat-table tr + tr td { border-top: 1px solid var(--border, rgba(127, 127, 127, 0.12)); }
.cat-row--empty th { color: var(--muted); font-weight: 400; }
.cat-row--other th { font-style: italic; }
.cat-none { color: var(--muted); font-size: 0.85rem; }
.cat-inst + .cat-inst { margin-top: 0.35rem; }
.cat-inst .cat-badge { margin-right: 0.4rem; }
@media (max-width: 34rem) {
  .cat-table th { width: auto; white-space: normal; }
  .cat-table, .cat-table tbody, .cat-table tr, .cat-table th, .cat-table td { display: block; }
  .cat-table td { padding-top: 0; }
}
</style>
