<script setup>
/**
 * Draws a story's widget. A chart gets the shared ⋮ menu (ShareableChart):
 * saved to the pocket it is the same widget, from the same config, so it
 * goes into another story as it is here; downloaded it is a figure headed by
 * its title. Widgets not listed in CHARTS carry their own menu (the graph,
 * the business map, the contracts table, the profile) or draw no chart.
 */
import { computed } from 'vue'
import { resolveWidget } from './registry.js'
import ShareableChart from '../components/charts/ShareableChart.vue'

const CHARTS = new Set(['pipeline', 'dq_chart', 'company_bidder_breakdown', 'atlas_map'])

const props = defineProps({
  config: {
    type: Object,
    required: true,
  },
})

const widgetComponent = computed(() => resolveWidget(props.config.widget_type))
const isChart = computed(() => CHARTS.has(props.config.widget_type))
// What the pocket keeps: the config minus what it adds back itself.
const recipe = computed(() => {
  const rest = { ...props.config }
  delete rest.widget_type
  delete rest.schema_version
  return rest
})
</script>

<template>
  <div class="widget-renderer" data-testid="widget-renderer">
    <ShareableChart
      v-if="widgetComponent && isChart"
      :name="config.title || ''"
      :widget-type="config.widget_type"
      :config="recipe"
    >
      <component :is="widgetComponent" :config="config" />
    </ShareableChart>
    <component
      :is="widgetComponent"
      v-else-if="widgetComponent"
      :config="config"
    />
    <div v-else class="widget-unknown" data-testid="widget-unknown">
      <p>{{ $t('widget_renderer.unknown_widget_type') }}<code>{{ config.widget_type }}</code></p>
    </div>
  </div>
</template>

<style scoped>
.widget-renderer {
  margin: 1rem 0;
}
.widget-unknown {
  padding: 1rem;
  border: 1px dashed var(--border);
  border-radius: 4px;
  color: var(--muted);
  font-size: 0.8rem;
  text-align: center;
}
</style>
