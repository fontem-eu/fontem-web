<script setup>
/**
 * "Replay the tours": every guided tour becomes new again. Signed in, the
 * account tour starts on this very page (OnboardingHost sees it unseen);
 * signed out, the welcome tour lives on the home page, so that is where
 * this goes.
 */
import { useI18n } from 'vue-i18n'
import { useRouter } from 'vue-router'
import { isAuthed } from '../api/session.js'
import { forgetTours } from '../composables/useOnboarding.js'
import { useToast } from '../composables/useToast.js'

const { t } = useI18n()
const router = useRouter()
const toast = useToast()

async function replay() {
  await forgetTours()
  if (isAuthed.value) toast.info(t('tours.replayed'))
  else void router.push('/')
}
</script>

<template>
  <button type="button" class="replay-tours" data-testid="replay-tours" @click="replay">
    {{ t('tours.replay') }}
  </button>
</template>

<style scoped>
.replay-tours {
  border: 1px solid var(--border);
  background: var(--bg);
  color: var(--text);
  border-radius: var(--radius);
  padding: 0.4rem 0.8rem;
  font-size: 0.85rem;
  cursor: pointer;
}
.replay-tours:hover { border-color: var(--accent); color: var(--accent); }
.replay-tours:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; }
</style>
