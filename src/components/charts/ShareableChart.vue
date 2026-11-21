<script setup>
/**
 * ShareableChart — any chart, with the shared ⋮ actions menu above it.
 *
 * Every chart on Dargle should be one click from a picture someone can
 * share. Wrap it:
 *
 *   <ShareableChart :name="title" widget-type="pipeline" :config="recipe">
 *     <PipelineEmbed :config="recipe" />
 *   </ShareableChart>
 *
 * The menu downloads what the slot drew (PNG, and SVG for charts drawn in
 * svg) as a figure titled `name`. With a `widgetType` and the `config` that
 * widget renders from, it also saves the chart to the pocket and to an
 * investigation. Without one — a chart drawn from a page's own data, which
 * no widget can draw again — it offers the downloads alone.
 *
 * The menu sits in its own row above the chart, so it never covers the
 * chart's own controls.
 */
import { ref } from 'vue'
import PocketButton from '../PocketButton.vue'

defineProps({
  // The chart's title: heads the downloaded figure and names the pocket item.
  name: { type: String, default: '' },
  // The widget that draws this chart again from `config` ('' = download only).
  widgetType: { type: String, default: '' },
  config: { type: Object, default: () => ({}) },
})

const bodyRef = ref(null)
const captureTarget = () => bodyRef.value
</script>

<template>
  <div class="shareable-chart" data-testid="shareable-chart">
    <div class="sc-toolbar">
      <PocketButton
        :widget-type="widgetType"
        :config="config"
        :default-name="name"
        :capture-target="captureTarget"
      />
    </div>
    <div ref="bodyRef" class="sc-body">
      <slot />
    </div>
  </div>
</template>

<style scoped>
.sc-toolbar {
  display: flex;
  justify-content: flex-end;
  align-items: center;
  min-height: 20px;
  margin-bottom: 2px;
}
</style>
