<script setup>
/**
 * A country's sourced events as a list under its chart: the prominent ones
 * in the chart's period, which it marks, newest first and the newest dozen
 * until asked for all of them, each linked to where it comes from (the
 * UCDP conflict page, the EU Sanctions Map regime and every EUR-Lex act, the
 * Correlates of War data set), and the datasets named at the end. Unlisted,
 * it says only what a chart's marks mean and where they come from.
 */
import { computed, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { describeEvent, KIND_LABELS, KINDS, SYMBOLS } from './countryEvents.js'

const props = defineProps({
  events: { type: Array, default: () => [] },
  sources: { type: Object, default: () => ({}) },
  // false: only what the chart's marks mean and where they come from
  listed: { type: Boolean, default: true },
  // The chart's first period ('1988-01' or '1988'): until asked for all, the
  // list is what the chart can mark, not two centuries of border changes.
  since: { type: String, default: '' },
  // Until asked for all, the newest few: Russia has some 35 marked events.
  limit: { type: Number, default: 12 },
})
const { t } = useI18n()

const all = ref(false)
const prominent = computed(() => props.events.filter((e) => e.prominent && e.date >= props.since))
const shown = computed(() => (all.value
  ? [...props.events].reverse()
  : prominent.value.slice(-props.limit).reverse()))
const legend = computed(() => KINDS
  .filter((k) => props.events.some((e) => e.kind === k))
  .map((k) => `${SYMBOLS[k]} ${t(KIND_LABELS[k])}`)
  .join(' · '))

// A conflict is one event per episode and role; a sanctions event one per
// regime and day; a territorial change one per change.
function eventKey(e) {
  return [e.kind, e.date, e.conflict_id ?? e.regime_id ?? e.change_id, e.side, e.primary].join('|')
}

function link(e) {
  if (e.kind === 'armed_conflict') return e.url
  if (e.kind === 'sanctions') return e.regime_url
  return props.sources.cow?.url
}
</script>

<template>
  <section v-if="events.length" class="ce" data-testid="country-events">
    <div v-if="listed" class="ce-head">
      <h2>{{ $t('country.events_title') }}</h2>
      <button
        v-if="all || shown.length < events.length"
        type="button"
        class="ce-toggle"
        data-testid="country-events-toggle"
        @click="all = !all"
      >
        {{ all ? $t('country.events_fewer') : $t('country.events_all', { n: events.length }) }}
      </button>
    </div>
    <p class="ce-legend">{{ $t('country.events_marks') }} {{ legend }}</p>
    <ol v-if="listed" class="ce-list">
      <li v-for="e in shown" :key="eventKey(e)" class="ce-item" :data-testid="`country-event-${e.kind}`">
        <span class="ce-date">{{ e.date }}</span>
        <span class="ce-sym" aria-hidden="true">{{ SYMBOLS[e.kind] }}</span>
        <span class="ce-text">
          <a v-if="link(e)" :href="link(e)" target="_blank" rel="noopener">{{ describeEvent(e, t) }}</a>
          <template v-else>{{ describeEvent(e, t) }}</template>
          <details v-if="e.kind === 'sanctions'" class="ce-acts">
            <summary>{{ $t('country.events_acts') }}</summary>
            <ul>
              <li v-for="a in e.acts" :key="a.celex">
                <a :href="a.url" target="_blank" rel="noopener">{{ a.title || a.celex }}</a>
                <span class="ce-kind">{{ $t(`country.act_${a.kind}`) }}</span>
              </li>
            </ul>
          </details>
        </span>
      </li>
    </ol>
    <p class="ce-sources" data-testid="country-events-sources">
      {{ $t('country.events_sources') }}
      <template v-for="(s, k, i) in sources" :key="k">
        <template v-if="i">; </template>
        <a :href="s.url" target="_blank" rel="noopener">{{ s.name }}</a>
        ({{ [s.publisher, s.licence, s.citation].filter(Boolean).join(', ') }})
      </template>
    </p>
  </section>
</template>

<style scoped>
.ce { display: flex; flex-direction: column; gap: 0.5rem; }
.ce-head { display: flex; justify-content: space-between; align-items: center; gap: 1rem; flex-wrap: wrap; }
.ce-head h2 { font-size: 1rem; margin: 0; }
.ce-toggle { background: none; border: 1px solid var(--border, rgba(127, 127, 127, 0.3)); border-radius: var(--radius-sm);
  padding: 0.15rem 0.7rem; font-size: 0.8rem; color: var(--ink); cursor: pointer; }
.ce-legend, .ce-sources { margin: 0; font-size: 0.78rem; color: var(--muted); }
.ce-list { list-style: none; margin: 0; padding: 0; font-size: 0.86rem; }
.ce-item { display: grid; grid-template-columns: 6.5rem 1.2rem 1fr; gap: 0.4rem; padding: 0.3rem 0;
  border-bottom: 1px solid var(--border, rgba(127, 127, 127, 0.15)); }
.ce-date { color: var(--muted); font-variant-numeric: tabular-nums; }
.ce-acts { margin-top: 0.2rem; font-size: 0.8rem; }
.ce-acts ul { margin: 0.2rem 0 0; padding-left: 1rem; }
.ce-kind { color: var(--muted); margin-left: 0.4rem; }
@media (max-width: 30rem) {
  .ce-item { grid-template-columns: 5.5rem 1rem 1fr; }
}
</style>
