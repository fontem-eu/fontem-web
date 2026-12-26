<script setup>
/**
 * How each political group voted in one roll call: a bar per group, its
 * members for, against and abstaining, with the numbers written beside it.
 * The groups are as the members sat that day, the largest vote first.
 */
import { useI18n } from 'vue-i18n'
import GroupBadge from './GroupBadge.vue'

defineProps({
  /** [{group, for, against, abstention}] */
  groups: { type: Array, required: true },
})
const { t, locale } = useI18n()
const SIDES = ['for', 'against', 'abstention']
const number = (n) => new Intl.NumberFormat(locale.value).format(n || 0)
const total = (row) => SIDES.reduce((sum, side) => sum + (row[side] || 0), 0)
const width = (row, side) => `${(100 * (row[side] || 0)) / (total(row) || 1)}%`
</script>

<template>
  <ul class="gvb" data-testid="group-votes">
    <li v-for="row in groups" :key="row.group || 'none'" class="gvb-row" data-testid="group-vote">
      <span class="gvb-name">
        <GroupBadge v-if="row.group" :code="row.group" />
        <span v-else class="gvb-none">{{ t('parliament.hub.no_group') }}</span>
      </span>
      <span class="gvb-bar" aria-hidden="true">
        <span v-for="side in SIDES" :key="side" :class="`gvb-${side}`" :style="{ width: width(row, side) }" />
      </span>
      <span class="gvb-numbers">
        <span v-for="side in SIDES" :key="side" :class="`gvb-n gvb-n-${side}`" :title="t(`parliament.position.${side}`)">
          <span class="gvb-sr">{{ t(`parliament.position.${side}`) }}: </span>{{ number(row[side]) }}
        </span>
      </span>
    </li>
  </ul>
</template>

<style scoped>
.gvb { list-style: none; margin: 0.5rem 0 0; padding: 0; display: flex; flex-direction: column; gap: 0.35rem; }
.gvb-row { display: grid; grid-template-columns: 7.5rem 1fr auto; align-items: center; gap: 0.6rem; font-size: 0.83rem; }
.gvb-none { color: var(--muted); }
.gvb-bar { display: flex; height: 0.6rem; border-radius: var(--radius-sm); overflow: hidden; background: var(--border); }
.gvb-for { background: #2d7a3e; }
.gvb-against { background: #b03030; }
.gvb-abstention { background: #9aa0a6; }
.gvb-numbers { display: flex; gap: 0.5rem; font-variant-numeric: tabular-nums; min-width: 7.5rem; justify-content: flex-end; }
.gvb-n-for { color: #2d7a3e; }
.gvb-n-against { color: #b03030; }
.gvb-n-abstention { color: var(--muted); }
:global(.dark .gvb-n-for) { color: #7cc98d; }
:global(.dark .gvb-n-against) { color: #f09a9a; }
.gvb-sr { position: absolute; width: 1px; height: 1px; overflow: hidden; clip: rect(0 0 0 0); white-space: nowrap; }
@media (max-width: 520px) { .gvb-row { grid-template-columns: 5.5rem 1fr; } .gvb-numbers { grid-column: 1 / -1; justify-content: flex-start; } }
</style>
