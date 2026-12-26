<script setup>
/**
 * A profile's badges. Everyone sees the public ones (a published story, a
 * post, a reader's flower); the owner sees all of theirs, and the ones still
 * to earn, greyed. The server decides which are public.
 */
import { computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { userAchievements } from '../api/onboarding.js'
import { useOnboarding } from '../composables/useOnboarding.js'
import { CODES } from '../onboarding/catalogue.js'

const props = defineProps({
  userId: { type: String, required: true },
  isSelf: { type: Boolean, default: false },
})

const { t, locale } = useI18n()
const { state } = useOnboarding()
const fetched = ref([])

// Stroke icons on a 24px grid, one per badge.
const ICONS = {
  searched: 'M11 4a7 7 0 1 0 0 14a7 7 0 1 0 0-14z M21 21l-4.35-4.35',
  explored_map: 'M12 21s-7-6.2-7-11a7 7 0 0 1 14 0c0 4.8-7 11-7 11z M12 8a2 2 0 1 0 0 4a2 2 0 1 0 0-4z',
  asked_assistant: 'M21 12a8 8 0 0 1-11.6 7.1L4 20l1.1-4.6A8 8 0 1 1 21 12z',
  followed_tag: 'M20.6 13.4l-7.2 7.2a2 2 0 0 1-2.8 0L3 13V3h10l7.6 7.6a2 2 0 0 1 0 2.8z M7.5 7.5h.01',
  first_story: 'M12 20h9 M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z',
  studio_query: 'M12 3c4.4 0 8 1.3 8 3s-3.6 3-8 3-8-1.3-8-3 3.6-3 8-3z M4 6v12c0 1.7 3.6 3 8 3s8-1.3 8-3V6 M4 12c0 1.7 3.6 3 8 3s8-1.3 8-3',
  first_post: 'M3 4h11a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2H8l-4 3v-3H3a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2z M18 9h2a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-1v3l-4-3h-3a2 2 0 0 1-2-2v-1',
  published_story: 'M22 2L11 13 M22 2l-7 20-4-9-9-4z',
  studio_chart: 'M4 20V10 M10 20V4 M16 20v-7 M22 20H2',
  briefing_watch: 'M1 12s4-7 11-7 11 7 11 7-4 7-11 7S1 12 1 12z M12 9a3 3 0 1 0 0 6a3 3 0 1 0 0-6z',
  profile_complete: 'M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2 M12 3a4 4 0 1 0 0 8a4 4 0 1 0 0-8z',
  flower_received: 'M12 3a3 3 0 1 0 0 6a3 3 0 1 0 0-6z M12 15a3 3 0 1 0 0 6a3 3 0 1 0 0-6z M6 9a3 3 0 1 0 0 6a3 3 0 1 0 0-6z M18 9a3 3 0 1 0 0 6a3 3 0 1 0 0-6z M12 10.5a1.5 1.5 0 1 0 0 3a1.5 1.5 0 1 0 0-3z',
}

function formatDate(v, lang) {
  try {
    return new Date(v).toLocaleDateString(lang, { year: 'numeric', month: 'short', day: 'numeric' })
  } catch { return '' }
}

async function load() {
  if (globalThis.window === undefined) return
  try {
    fetched.value = (await userAchievements(props.userId))?.items || []
  } catch {
    fetched.value = []
  }
}
watch(() => props.userId, load, { immediate: true })

/** The owner's own record is live: a badge earned in this tab shows at once. */
const earned = computed(() => {
  const at = Object.fromEntries(fetched.value.map((a) => [a.code, a.awarded_at]))
  if (props.isSelf) Object.assign(at, state.earned)
  return at
})

const badges = computed(() => CODES
  .filter((code) => earned.value[code] || props.isSelf)
  .map((code) => ({ code, at: earned.value[code] || null }))
  .sort((a, b) => Number(!a.at) - Number(!b.at)))
</script>

<template>
  <section v-if="badges.length" id="badges" class="ach" data-testid="profile-badges">
    <h2 class="ach-h2">{{ t('achievements.badges') }}</h2>
    <ul class="ach-list">
      <li
        v-for="b in badges"
        :key="b.code"
        class="ach-item"
        :class="{ 'ach--locked': !b.at }"
        :data-testid="`badge-${b.code}`"
        :data-earned="!!b.at"
      >
        <span class="ach-icon" aria-hidden="true">
          <svg
            width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor"
            stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"
          >
            <path :d="ICONS[b.code]" />
          </svg>
        </span>
        <span class="ach-text">
          <span class="ach-title">{{ t(`achievements.codes.${b.code}.title`) }}</span>
          <span class="ach-desc">
            {{ b.at ? t(`achievements.codes.${b.code}.desc`) : t('achievements.locked') }}
          </span>
          <span v-if="b.at" class="ach-when">{{ formatDate(b.at, locale) }}</span>
        </span>
      </li>
    </ul>
  </section>
</template>

<style scoped>
.ach { margin-bottom: 1.75rem; }
.ach-h2 {
  font-size: 1.05rem;
  font-weight: 700;
  margin: 0 0 0.75rem;
  padding-bottom: 0.35rem;
  border-bottom: 1px solid var(--border);
}
.ach-list {
  list-style: none;
  margin: 0;
  padding: 0;
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(13rem, 1fr));
  gap: 0.6rem;
}
.ach-item {
  display: flex;
  align-items: flex-start;
  gap: 0.6rem;
  padding: 0.6rem 0.7rem;
  border: 1px solid var(--border);
  border-radius: var(--radius);
  background: var(--surface);
}
.ach-icon {
  flex: none;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 2.2rem;
  height: 2.2rem;
  border-radius: 50%;
  color: var(--accent);
  background: color-mix(in srgb, var(--accent) 13%, transparent);
}
.ach-text { display: flex; flex-direction: column; min-width: 0; }
.ach-title { font-weight: 600; font-size: 0.88rem; }
.ach-desc { font-size: 0.8rem; color: var(--muted); line-height: 1.35; }
.ach-when { font-size: 0.72rem; color: var(--muted); margin-top: 0.15rem; }
.ach-item.ach--locked { opacity: 0.55; background: transparent; border-style: dashed; }
.ach--locked .ach-icon { color: var(--muted); background: color-mix(in srgb, var(--muted) 12%, transparent); }
</style>
