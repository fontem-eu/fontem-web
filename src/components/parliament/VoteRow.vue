<script setup>
/**
 * One roll-call vote: what it was on, how it ended, and, on a politician's
 * page, how they voted. The laws that came of it link to their pages.
 */
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { dayLabel } from './groups.js'

const props = defineProps({ vote: { type: Object, required: true } })
const { t, te, locale } = useI18n()

const number = (n) => new Intl.NumberFormat(locale.value).format(n ?? 0)
const result = computed(() => t('parliament.result', {
  for: number(props.vote.votes_for), against: number(props.vote.votes_against),
  abstention: number(props.vote.votes_abstention),
}))
const outcome = computed(() => {
  const key = `parliament.outcome.${props.vote.outcome}`
  return te(key) ? t(key) : ''
})
// A procedure's title says more than the vote's own where the vote has only
// the document's number.
const title = computed(() => props.vote.procedures?.[0]?.title || props.vote.title)
</script>

<template>
  <div class="vr" data-testid="vote-row">
    <span
      v-if="vote.position"
      class="vr-position"
      :class="`vr-position--${vote.position}`"
      data-testid="vote-position"
    >{{ t(`parliament.position.${vote.position}`) }}</span>
    <div class="vr-body">
      <p class="vr-title" data-testid="vote-title">{{ title }}</p>
      <p v-if="!vote.final && vote.subject" class="vr-line" translate="no">{{ vote.subject }}</p>
      <p class="vr-line">
        <span>{{ dayLabel(vote.date, locale) }}</span>
        <span v-if="outcome" data-testid="vote-outcome">{{ outcome }}</span>
        <span>{{ result }}</span>
      </p>
      <p v-if="vote.meant" class="vr-line" data-testid="vote-meant">
        {{ t('parliament.meant', { position: t(`parliament.position.${vote.meant}`) }) }}
      </p>
      <p v-for="law in vote.laws || []" :key="law.celex" class="vr-line">
        <router-link :to="`/act/${encodeURIComponent(law.celex)}`" :title="law.title || undefined">{{ t('parliament.law', { celex: law.celex }) }}</router-link>
      </p>
    </div>
  </div>
</template>

<style scoped>
.vr { display: flex; gap: 0.9rem; padding: 0.8rem 0; border-top: 1px solid var(--border); }
li:first-child > .vr { border-top: 0; }
.vr-position {
  flex: none; align-self: flex-start; min-width: 5.2rem; text-align: center; padding: 0.15rem 0.5rem;
  border: 1px solid currentColor; border-radius: var(--radius); font-size: 0.8rem; font-weight: 700;
}
.vr-position--for { color: #2d7a3e; }
.vr-position--against { color: #b03030; }
.vr-position--abstention { color: var(--muted); }
:global(.dark .vr-position--for) { color: #7cc98d; }
:global(.dark .vr-position--against) { color: #f09a9a; }
.vr-body { min-width: 0; }
.vr-title { margin: 0; font-weight: 600; line-height: 1.35; overflow-wrap: anywhere; }
.vr-line { display: flex; flex-wrap: wrap; gap: 0.2rem 0.8rem; margin: 0.2rem 0 0; font-size: 0.83rem; color: var(--muted); }
.vr-line a { color: var(--accent); }
</style>
