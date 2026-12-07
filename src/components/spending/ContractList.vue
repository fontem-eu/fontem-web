<script setup>
/**
 * The biggest contracts of a window, largest first: amount, country and
 * date, the contract's headline (translated, the published title on
 * hover), and who bought it from whom. Items are the Public investment
 * briefing's, already ranked and linked (useFrontPage.biggestOf).
 */
import { useI18n } from 'vue-i18n'
import { countryName, flagOf } from '../country/countryNames.js'
import { eurCompact } from '../../utils/readerNumbers.js'

defineProps({
  items: { type: Array, required: true },
  testid: { type: String, required: true },
})

const { t, locale } = useI18n()

/** NUTS writes Greece EL and the United Kingdom UK; ISO does not. */
const NUTS_TO_ISO = { EL: 'GR', UK: 'GB' }
function placeOf(item) {
  const p = typeof item.nuts?.[0] === 'string' ? item.nuts[0].slice(0, 2).toUpperCase() : ''
  const iso = NUTS_TO_ISO[p] || (/^[A-Z]{2}$/.test(p) ? p : null)
  return iso ? { flag: flagOf(iso), name: countryName(iso, iso, iso, locale.value) } : null
}
const amount = (item) => eurCompact(item.facets?.value_eur ?? item.rank_value, locale.value)
function dateOf(raw) {
  if (!raw) return ''
  try {
    return new Date(raw).toLocaleDateString(locale.value === 'en' ? 'en-GB' : locale.value, { day: 'numeric', month: 'short' })
  } catch {
    return ''
  }
}
const headline = (item) => item.facets?.headline || item.summary || ''
const headlineHint = (item) => (item.facets?.headline_original
  ? t('title_translation.hint', { original: item.facets.headline_original })
  : undefined)
function parties(item) {
  const from = item.facets?.from || ''
  const to = Array.isArray(item.facets?.to) ? item.facets.to : []
  const more = Number(item.facets?.to_more) || 0
  const winners = to.length ? (more ? `${to.join(', ')} +${more}` : to.join(', ')) : ''
  return { from, winners }
}
</script>

<template>
  <ol class="cl" :data-testid="testid">
    <li v-for="(c, i) in items" :key="c.item_id" class="cl-item" :data-testid="`${testid}-${i + 1}`">
      <span class="cl-n" aria-hidden="true">{{ i + 1 }}</span>
      <div class="cl-body">
        <p class="cl-figures">
          <strong class="cl-amount">{{ amount(c) }}</strong>
          <span v-if="placeOf(c)" class="cl-place">
            <span aria-hidden="true">{{ placeOf(c).flag }}</span> {{ placeOf(c).name }}
          </span>
          <time v-if="c.item_time" class="cl-date">{{ dateOf(c.item_time) }}</time>
        </p>
        <router-link
          v-if="c._link?.kind === 'internal'" :to="c._link.to" class="cl-title" :title="headlineHint(c)"
          :data-testid="`${testid}-link-${i + 1}`"
        >{{ headline(c) }}</router-link>
        <p v-else class="cl-title" :title="headlineHint(c)">{{ headline(c) }}</p>
        <p v-if="parties(c).from" class="cl-parties">
          {{ parties(c).from }}<template v-if="parties(c).winners">{{ ' ' }}<span aria-hidden="true">→</span>{{ ' ' + parties(c).winners }}</template>
        </p>
      </div>
    </li>
  </ol>
</template>

<style scoped>
.cl { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; }
.cl-item { display: flex; gap: 0.7rem; padding: 0.6rem 0; border-top: 1px solid var(--border); }
.cl-item:first-child { border-top: 0; }
.cl-n { flex: 0 0 1.4rem; font-weight: 700; color: var(--muted); font-size: 0.95rem; text-align: right; }
.cl-body { min-width: 0; display: flex; flex-direction: column; gap: 0.15rem; }
.cl-figures { margin: 0; display: flex; flex-wrap: wrap; gap: 0.2rem 0.6rem; align-items: baseline; font-size: 0.85rem; color: var(--muted); }
.cl-amount { color: var(--text); font-size: 1rem; }
.cl-title { margin: 0; color: var(--text); font-weight: 600; font-size: 0.92rem; text-decoration: none; overflow-wrap: anywhere; }
a.cl-title:hover { text-decoration: underline; }
.cl-parties { margin: 0; font-size: 0.8rem; color: var(--muted); overflow-wrap: anywhere; }
</style>
