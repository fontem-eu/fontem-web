<script setup>
/**
 * One section of an entity's page: a heading the section bar links to, and
 * its content. A `lazy` section mounts its content once it comes near the
 * screen (a map or the graph costs more than the rest of the page), and
 * keeps a placeholder of about its height until then, so a jump to a
 * section further down lands where it should.
 */
import { onBeforeUnmount, onMounted, ref } from 'vue'

const props = defineProps({
  sectionId: { type: String, required: true },
  title: { type: String, required: true },
  lazy: { type: Boolean, default: false },
  // The placeholder's height while a lazy section waits, in rem.
  placeholderRem: { type: Number, default: 16 },
})

const root = ref(null)
const shown = ref(!props.lazy)
let observer = null

function reveal() {
  shown.value = true
  observer?.disconnect()
  observer = null
}

onMounted(() => {
  if (shown.value) return
  if (typeof IntersectionObserver === 'undefined') {
    reveal()
    return
  }
  observer = new IntersectionObserver((entries) => {
    if (entries.some((e) => e.isIntersecting)) reveal()
  }, { rootMargin: '600px 0px' })
  observer.observe(root.value)
})

onBeforeUnmount(() => observer?.disconnect())

defineExpose({ reveal })
</script>

<template>
  <section
    :id="sectionId"
    ref="root"
    class="ps"
    :data-testid="`section-${sectionId}`"
    :aria-labelledby="`${sectionId}-heading`"
  >
    <h2 :id="`${sectionId}-heading`" class="ps-title">{{ title }}</h2>
    <slot v-if="shown" />
    <div v-else class="ps-wait" :style="{ minHeight: `${placeholderRem}rem` }" />
  </section>
</template>

<style scoped>
.ps {
  padding: 1.5rem 0 0.5rem;
  border-top: 1px solid var(--border);
  scroll-margin-top: 4rem;
}
.ps-title { font-size: 1.15rem; font-weight: 700; margin: 0 0 0.85rem; }
.ps-wait { border-radius: var(--radius); background: color-mix(in srgb, var(--muted) 6%, transparent); }
</style>
