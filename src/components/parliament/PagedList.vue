<script setup>
/** The frame of a list from usePagedList: its rows, and what stands in for
 *  them while loading, when there are none, and when they could not load.
 *  The slot is what one row shows; the list item around it is here. */
import { useI18n } from 'vue-i18n'

defineProps({
  list: { type: Object, required: true },
  name: { type: String, required: true },
})
const { t } = useI18n()
</script>

<template>
  <div :data-testid="`list-${name}`">
    <ul v-if="list.items.value.length" class="pl">
      <li v-for="(item, i) in list.items.value" :key="item.speech_id || item.vote_id || item.debate_id || i">
        <slot :item="item" />
      </li>
    </ul>
    <p v-else-if="!list.loading.value && !list.failed.value" class="pl-note" :data-testid="`empty-${name}`">{{ t('parliament.nothing') }}</p>
    <p v-if="list.loading.value" class="pl-note">{{ t('app.loading') }}</p>
    <p v-if="list.failed.value" class="pl-note" role="alert" :data-testid="`failed-${name}`">{{ t('parliament.load_error') }}</p>
    <button
      v-if="(list.hasMore.value || list.failed.value) && !list.loading.value"
      type="button"
      class="pl-more"
      :data-testid="`more-${name}`"
      @click="list.items.value.length ? list.more() : list.reset()"
    >{{ t('petitions.show_more') }}</button>
  </div>
</template>

<style scoped>
.pl { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: 0.6rem; }
.pl-note { color: var(--muted); }
.pl-more {
  margin-top: 1rem; width: 100%; padding: 0.5rem 0.75rem; background: none; color: var(--text);
  border: 1px solid var(--border); border-radius: var(--radius); font-size: 0.88rem; cursor: pointer;
}
</style>
