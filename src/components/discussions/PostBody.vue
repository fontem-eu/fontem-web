<script setup>
/**
 * A post's text with its links live: same-site links open in the app,
 * others in a new tab marked as user content. Never rendered as HTML.
 */
import { computed } from 'vue'
import { postSegments } from '../../utils/postLinks.js'

const props = defineProps({ text: { type: String, default: '' } })
const segments = computed(() => postSegments(props.text))
</script>

<template>
  <p class="post-body">
    <template v-for="(s, i) in segments" :key="i">
      <router-link v-if="s.internal" :to="s.href" class="post-body__link" data-testid="post-link-internal">{{ s.label }}</router-link>
      <a
        v-else-if="s.href"
        :href="s.href"
        target="_blank"
        rel="ugc nofollow noopener noreferrer"
        class="post-body__link"
        data-testid="post-link-external"
      >{{ s.label }}</a>
      <template v-else>{{ s.text }}</template>
    </template>
  </p>
</template>

<style scoped>
.post-body { margin: 0; white-space: pre-wrap; overflow-wrap: anywhere; font-size: 0.92rem; }
.post-body__link { color: var(--accent); }
</style>
