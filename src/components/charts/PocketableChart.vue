<script setup>
/**
 * PocketableChart — a chart primitive (via ChartSpec) with the shared ⋮
 * actions menu above it (ShareableChart), so it never overlaps the chart's
 * own controls (e.g. the time-series granularity selector).
 *
 * The pocket only ever stores a recipe (params): the data is refetched from
 * Dargle on render, so nothing inline can be injected. A chart with a
 * chart-key saves a {dq_chart, {chart_key}} recipe; a chart without one can
 * still be downloaded, but not saved.
 */
import { computed } from 'vue'
import ChartSpec from './ChartSpec.vue'
import ShareableChart from './ShareableChart.vue'

const props = defineProps({
  chart: { type: String, required: true },
  chartProps: { type: Object, default: () => ({}) },
  name: { type: String, default: '' },
  // new abstraction: when set, pocket a {dq_chart, {chart_key}} recipe (no inline data)
  chartKey: { type: String, default: '' },
  // extra recipe params for parameterized DQ charts (e.g. { entity_type } / { graph_iri })
  dataParams: { type: Object, default: () => ({}) },
  // false = no menu at all.
  savable: { type: Boolean, default: true },
})

const pocketConfig = computed(() => ({
  data_params: { chart_key: props.chartKey, ...props.dataParams },
  ui_params: {},
}))
</script>

<template>
  <div class="pocketable-chart" data-testid="pocketable-chart">
    <ShareableChart
      v-if="savable"
      :name="name"
      :widget-type="chartKey ? 'dq_chart' : ''"
      :config="pocketConfig"
    >
      <ChartSpec :chart="chart" :chart-props="chartProps" />
    </ShareableChart>
    <ChartSpec v-else :chart="chart" :chart-props="chartProps" />
  </div>
</template>

<style scoped>
.pocketable-chart { position: relative; }
</style>
