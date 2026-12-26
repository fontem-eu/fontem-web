<script setup>
/**
 * A structured answer's content (community-api src/ask): for a fact check,
 * each quoted claim with what Dargle's data shows about it; the text with its
 * charts where the text placed them; how many figures traced to the data; and
 * the data it found missing.
 *
 * Each claim carries the fact check's verdict (since 2026-12-15): a label in
 * the reader's language, coloured by what it says. Answers kept from
 * 2026-11-17 to 2026-12-15 have none, and show the claim and summary alone.
 *
 * One renderer for both places an answer is read: streaming in above the
 * search results (AskAnswer) and kept on its own page (AnswerView). The
 * text is markdown; a line `[[chart: name]]` places the chart of that name,
 * drawn by the same PipelineEmbed a data story uses. A marker whose chart
 * does not exist yet holds its place. A drawn chart carries the same ⋮ menu
 * as every other chart (save to pocket, download as image, add to an
 * investigation); what it saves is the chart's recipe, as Studio's does.
 */
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { marked } from 'marked'
import { sanitizeMarkdown } from '../utils/sanitize.js'
import { specToPipelineConfig } from '../composables/studioPlot.js'
import PipelineEmbed from '../widgets/PipelineEmbed.vue'
import ShareableChart from './charts/ShareableChart.vue'

/** The verdicts a claim can carry; anything else is shown without a label. */
const VERDICTS = ['supported', 'partly_supported', 'missing_context', 'not_supported', 'cant_check', 'not_a_claim']

const props = defineProps({
  markdown: { type: String, default: '' },
  // [{ name, spec }] as kept by the answer, or as ask_add_chart returned it.
  charts: { type: Array, default: () => [] },
  // [{ claim, summary }], under the stream's and the store's old name.
  verdicts: { type: Array, default: () => [] },
  grounding: { type: Object, default: null },
  gaps: { type: Array, default: () => [] },
  // The text is complete: charts it never placed are shown at the end.
  final: { type: Boolean, default: true },
})

const { t } = useI18n()


const MARKER = /\[\[chart ?\d*(?::([^\]]*))?\]\]/g

const chartKey = (name) => String(name || '').trim().toLowerCase()

const chartsByName = computed(() => {
  const out = {}
  for (const c of props.charts || []) {
    if (!c?.name || !c.spec?.chart) continue
    const chart = { id: c.id, name: c.name, config: specToPipelineConfig(c.spec) }
    out[chartKey(c.name)] = chart
    // While it streams, a text can place a chart by the id the model got back.
    if (c.id) out[chartKey(c.id)] = chart
  }
  return out
})

// The text, cut at its chart markers: markdown runs and the charts between.
const segments = computed(() => {
  const text = props.markdown || ''
  const out = []
  const used = new Set()
  let last = 0
  for (const match of text.matchAll(MARKER)) {
    out.push({ kind: 'md', text: text.slice(last, match.index) })
    const key = chartKey(match[1])
    used.add(key)
    out.push({ kind: 'chart', name: match[1] || '', chart: chartsByName.value[key] || null })
    last = match.index + match[0].length
  }
  out.push({ kind: 'md', text: text.slice(last) })
  if (props.final) {
    for (const chart of new Set(Object.values(chartsByName.value))) {
      const placed = used.has(chartKey(chart.name)) || (chart.id && used.has(chartKey(chart.id)))
      if (!placed) out.push({ kind: 'chart', name: chart.name, chart })
    }
  }
  return out
    .filter((s) => s.kind === 'chart' || s.text.trim())
    .map((s) => (s.kind === 'md' ? { ...s, html: sanitizeMarkdown(marked.parse(s.text)) } : s))
})
</script>

<template>
  <div class="answer-body">
    <div v-if="verdicts.length" class="ab-claims">
      <span class="ab-claims-title">{{ t('ask.what_the_data_shows') }}</span>
      <ul class="ab-claim-list" data-testid="ask-verdicts">
        <li v-for="(c, i) in verdicts" :key="i" class="ab-claim" data-testid="ask-claim">
          <span
            v-if="VERDICTS.includes(c.verdict)"
            class="verdict-chip"
            :class="`verdict-chip--${c.verdict}`"
            :data-testid="`ask-verdict-${c.verdict}`"
          >{{ t(`ask.verdict.${c.verdict}`) }}</span>
          <strong class="ab-claim-text">{{ c.claim }}</strong>
          <span v-if="c.summary" class="ab-claim-summary">{{ c.summary }}</span>
        </li>
      </ul>
    </div>

    <div v-if="segments.length" class="ab-text" data-testid="ask-body">
      <template v-for="(seg, i) in segments" :key="i">
        <!-- Sanitised: marked's output goes through DOMPurify, as in the assistant panel. -->
        <!-- eslint-disable-next-line vue/no-v-html -->
        <div v-if="seg.kind === 'md'" class="ab-md" v-html="seg.html" />
        <figure v-else class="ab-chart" data-testid="ask-chart">
          <ShareableChart v-if="seg.chart" :name="seg.chart.name" widget-type="pipeline" :config="seg.chart.config">
            <PipelineEmbed :config="seg.chart.config" />
          </ShareableChart>
          <p v-else class="ab-chart-pending">{{ t('ask.chart_pending') }}</p>
          <figcaption>{{ seg.chart?.name || seg.name }}</figcaption>
        </figure>
      </template>
    </div>

    <p v-if="grounding && grounding.checked" class="ab-grounding" data-testid="ask-grounding">
      {{ t('ask.figures_traced', { traced: grounding.traced, checked: grounding.checked }) }}
      <span v-if="grounding.untraced?.length" class="ab-untraced">
        {{ t('ask.figures_untraced', { list: grounding.untraced.join(', ') }) }}
      </span>
    </p>

    <div v-if="gaps.length" class="ab-gaps" data-testid="ask-gaps">
      <span class="ab-gaps-title">{{ t('ask.missing_data') }}</span>
      <ul>
        <li v-for="(g, i) in gaps" :key="i">{{ g.missing }}<span v-if="g.dataset"> ({{ g.dataset }})</span></li>
      </ul>
    </div>
  </div>
</template>

<style scoped>
.ab-claims { margin: 0 0 0.75rem; }
.ab-claims-title { display: block; font-size: 0.85rem; font-weight: 600; margin-bottom: 0.3rem; }
.ab-claim-list { list-style: none; padding: 0; margin: 0; display: flex; flex-direction: column; gap: 0.5rem; }
.ab-claim { display: flex; flex-direction: column; gap: 0.15rem; padding-left: 0.6rem; border-left: 2px solid var(--border); }
.ab-claim-text { font-weight: 600; }
.verdict-chip { align-self: flex-start; font-size: 0.75rem; font-weight: 700; padding: 0.1rem 0.5rem; border-radius: var(--radius-sm); border: 1px solid var(--border); white-space: nowrap; }
.verdict-chip--supported { border-color: #2e7d32; color: #2e7d32; }
.verdict-chip--partly_supported, .verdict-chip--missing_context { border-color: #b26a00; color: #b26a00; }
.verdict-chip--not_supported { border-color: #c0392b; color: #c0392b; }
.ab-claim-summary { opacity: 0.85; line-height: 1.5; }
.ab-text :deep(p) { margin: 0.4rem 0; line-height: 1.55; }
.ab-text :deep(h2), .ab-text :deep(h3) { font-size: 1rem; margin: 1rem 0 0.3rem; }
.ab-text :deep(table) { border-collapse: collapse; margin: 0.5rem 0; font-size: 0.88rem; display: block; overflow-x: auto; }
.ab-text :deep(th), .ab-text :deep(td) { border: 1px solid var(--border); padding: 0.25rem 0.5rem; text-align: left; }
.ab-text :deep(a) { color: var(--accent); }
.ab-chart { margin: 0.75rem 0; }
.ab-chart figcaption { font-size: 0.82rem; opacity: 0.7; margin-top: 0.25rem; }
.ab-chart-pending { opacity: 0.6; font-size: 0.85rem; }
.ab-grounding { font-size: 0.82rem; opacity: 0.75; margin: 0.6rem 0 0; }
.ab-untraced { display: block; }
.ab-gaps { font-size: 0.85rem; margin-top: 0.6rem; }
.ab-gaps-title { font-weight: 600; }
.ab-gaps ul { margin: 0.2rem 0 0; padding-left: 1.2rem; }
</style>
