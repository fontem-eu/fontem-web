<script setup>
/**
 * The photos on a post. Approved ones for everyone; for their author and
 * moderators, the ones still waiting for a moderator or rejected, marked.
 */
import { useI18n } from 'vue-i18n'
import { removePhoto } from '../../api/discussions.js'

const props = defineProps({
  photos: { type: Array, default: () => [] },
  canRemove: { type: Boolean, default: false },
})
const emit = defineEmits(['changed'])
const { t } = useI18n()

async function remove(photo) {
  if (typeof globalThis.confirm === 'function' && !globalThis.confirm(t('discussions.photo_remove_confirm'))) return
  await removePhoto(photo.id).catch(() => {})
  emit('changed')
}

const statusLabel = (p) => (p.status === 'approved' ? '' : t(`discussions.photo_status.${p.status}`))
</script>

<template>
  <ul v-if="props.photos.length" class="photos" data-testid="post-photos">
    <li v-for="p in props.photos" :key="p.id" class="photo" :class="`is-${p.status}`" :data-testid="`photo-${p.id}`">
      <a :href="p.url" target="_blank" rel="noopener noreferrer">
        <img :src="p.url" :alt="p.caption || $t('discussions.upload_alt')" loading="lazy">
      </a>
      <span v-if="statusLabel(p)" class="photo__status" :data-testid="`photo-status-${p.id}`">{{ statusLabel(p) }}</span>
      <span v-if="p.caption" class="photo__caption">{{ p.caption }}</span>
      <span v-if="p.reason" class="photo__reason">“{{ p.reason }}”</span>
      <button v-if="canRemove" type="button" class="photo__remove" @click="remove(p)">{{ $t('discussions.remove') }}</button>
    </li>
  </ul>
</template>

<style scoped>
.photos { list-style: none; padding: 0; margin: 0.5rem 0 0; display: grid; grid-template-columns: repeat(auto-fill, minmax(140px, 1fr)); gap: 0.5rem; }
.photo { display: flex; flex-direction: column; gap: 0.2rem; font-size: 0.75rem; }
.photo img { width: 100%; aspect-ratio: 4 / 3; object-fit: cover; border-radius: var(--radius); border: 1px solid var(--border); display: block; }
.photo.is-pending img, .photo.is-rejected img { opacity: 0.6; }
.photo__status { color: var(--muted); }
.is-rejected .photo__status { color: var(--negative); }
.photo__caption { color: var(--text); }
.photo__reason { color: var(--muted); font-style: italic; }
.photo__remove { align-self: flex-start; background: none; border: none; padding: 0; color: var(--muted); cursor: pointer; font-size: 0.75rem; }
</style>
