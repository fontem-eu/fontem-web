<script setup>
/**
 * The page's sections as a row of links, which is what replaced the tabbed
 * entity shell's left-hand menu. Each is an anchor (#ownership), so a
 * section can be linked to; the section being read is marked.
 */
defineProps({
  // [{ id, label, count? }]
  sections: { type: Array, required: true },
  active: { type: String, default: null },
})

const emit = defineEmits(['go'])
</script>

<template>
  <nav class="sn" :aria-label="$t('entity_page.sections')" data-testid="section-nav">
    <a
      v-for="s in sections"
      :key="s.id"
      :href="`#${s.id}`"
      class="sn-link"
      :class="{ 'sn-link--active': s.id === active }"
      :aria-current="s.id === active ? 'location' : undefined"
      :data-testid="`section-link-${s.id}`"
      @click.prevent="emit('go', s.id)"
    >
      {{ s.label }}
      <span v-if="s.count" class="sn-count">{{ s.count }}</span>
    </a>
  </nav>
</template>

<style scoped>
/* Sticky at the top of a wide screen, where the app header scrolls away
   with the page. Under 900px the header stays (its second row), so the row
   stays in the page's flow there rather than slide under it. */
.sn {
  position: sticky;
  top: 0;
  z-index: 5;
  display: flex;
  gap: 0.35rem;
  overflow-x: auto;
  scrollbar-width: thin;
  padding: 0.55rem 0;
  margin: 0 0 0.5rem;
  background: var(--bg);
  border-bottom: 1px solid var(--border);
}
.sn-link {
  flex: 0 0 auto;
  font-size: 0.82rem;
  padding: 0.3rem 0.7rem;
  border-radius: 999px;
  border: 1px solid var(--border);
  color: var(--text);
  text-decoration: none;
  white-space: nowrap;
}
.sn-link:hover { border-color: var(--accent); }
.sn-link--active { background: var(--accent); border-color: var(--accent); color: var(--accent-contrast, #fff); }
.sn-count { margin-left: 0.3rem; font-size: 0.72rem; opacity: 0.75; }
@media (max-width: 899px) {
  .sn { position: static; }
}
</style>
