<script setup>
/**
 * A small dot on anything that changed since the reader last opened it —
 * by someone else, or by the assistant on their behalf. See useUnseen.js.
 *
 *   <UnseenDot entity-type="data_query" :entity-id="q.id" />
 *   <UnseenDot topic-type="data_project" :topic-id="p.id" />   (anything inside)
 *
 * Renders nothing when there is nothing new, so it can sit in any row.
 */
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { useTopicUnseen, useUnseen } from '../composables/useUnseen.js'

const props = defineProps({
  entityType: { type: String, default: '' },
  entityId: { type: String, default: '' },
  topicType: { type: String, default: '' },
  topicId: { type: String, default: '' },
})

const { t } = useI18n()
const state = props.topicType
  ? useTopicUnseen(() => props.topicType, () => props.topicId)
  : useUnseen(() => props.entityType, () => props.entityId)
const label = computed(() => (state.by.value === 'agent'
  ? t('live.unseen_by_assistant')
  : t('live.unseen_by_someone')))
</script>

<template>
  <span
    v-if="state.unseen.value"
    class="unseen-dot"
    :class="`unseen-dot--${state.by.value}`"
    role="img"
    :aria-label="label"
    :title="label"
    data-testid="unseen-dot"
  />
</template>

<style scoped>
.unseen-dot {
  display: inline-block;
  flex: none;
  width: 0.5rem;
  height: 0.5rem;
  margin-inline-start: 0.35rem;
  border-radius: 50%;
  background: var(--accent);
  vertical-align: middle;
}
/* The assistant's changes ring the same dot, hollow: "yours, but not by your hand". */
.unseen-dot--agent {
  background: transparent;
  box-shadow: inset 0 0 0 2px var(--accent);
}
</style>
