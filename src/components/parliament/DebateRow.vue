<script setup>
/** One debate in a list: what it was about, when, and how many spoke. */
import { useI18n } from 'vue-i18n'
import { dayLabel } from './groups.js'

defineProps({ debate: { type: Object, required: true } })
const { t, locale } = useI18n()
const number = (n) => new Intl.NumberFormat(locale.value).format(n)
</script>

<template>
  <div class="dr" data-testid="debate-row">
    <router-link class="dr-title" :to="`/debates/${encodeURIComponent(debate.debate_id)}`">{{ debate.title }}</router-link>
    <p class="dr-line">
      <span>{{ dayLabel(debate.date, locale) }}</span>
      <span v-if="debate.contributions" data-testid="debate-contributions">{{ t('parliament.times_spoken', { n: number(debate.contributions) }) }}</span>
      <span v-if="debate.speakers">{{ t('parliament.n_speakers', { n: number(debate.speakers) }) }}</span>
      <span v-if="debate.speeches">{{ t('parliament.n_speeches', { n: number(debate.speeches) }) }}</span>
      <span v-if="debate.laws?.length" data-testid="debate-law">{{ t('parliament.became_law') }}</span>
    </p>
  </div>
</template>

<style scoped>
.dr { border: 1px solid var(--border); border-radius: var(--radius); padding: 0.85rem; background: var(--surface, transparent); }
.dr-title { font-weight: 600; color: var(--text); text-decoration: none; overflow-wrap: anywhere; }
.dr-title:hover { color: var(--accent); text-decoration: underline; }
.dr-line { display: flex; flex-wrap: wrap; gap: 0.2rem 0.9rem; margin: 0.35rem 0 0; font-size: 0.85rem; color: var(--muted); }
</style>
