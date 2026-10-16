<script setup>
/**
 * Request a password-reset link. The endpoint is enumeration-safe —
 * it always succeeds — so we always show the same "check your email"
 * confirmation regardless of whether the address matched an account.
 */
import { ref } from 'vue'
import { forgotPassword } from '../api/session.js'

// Where a reader goes when no link comes. Kept out of the translations: an
// "@" inside a vue-i18n message is link syntax, and one broke this page.
const SUPPORT_EMAIL = 'team@dargle.eu'

const email = ref('')
const submitted = ref(false)
const loading = ref(false)
const error = ref(null)

async function onSubmit() {
  error.value = null
  loading.value = true
  try {
    await forgotPassword(email.value)
    // Always land here — we never reveal whether the email existed.
    submitted.value = true
  } catch (err) {
    error.value = err.message
  } finally {
    loading.value = false
  }
}
</script>

<template>
  <div class="login-page">
    <div class="login-card" data-testid="forgot-card">
      <template v-if="!submitted">
        <h1 class="login-title">{{ $t('forgot_password.reset_your_password') }}</h1>
        <p class="login-desc">
          {{ $t('forgot_password.enter_your_email_send_link') }}
        </p>
        <div v-if="error" class="login-error">{{ error }}</div>
        <form class="login-form" @submit.prevent="onSubmit">
          <input
            v-model="email"
            type="email"
            required
            :placeholder="$t('forgot_password.you_example_com')"
            class="login-input"
            data-testid="forgot-email"
          />
          <button
            type="submit"
            class="login-btn"
            :disabled="loading"
            data-testid="forgot-submit"
          >
            {{ loading ? $t('forgot_password.sending') : $t('forgot_password.send_reset_link') }}
          </button>
        </form>
      </template>
      <template v-else>
        <h1 class="login-title">{{ $t('forgot_password.check_your_email') }}</h1>
        <p class="login-desc" data-testid="forgot-confirmation">
          {{ $t('forgot_password.if_account_exists_sent_link') }}
        </p>
        <!-- The server sends an account only a few links a day and answers
             the same either way, so this page cannot tell a reader they hit
             the limit. It says so quietly, for whoever is still waiting. -->
        <i18n-t
          keypath="forgot_password.nothing_arrived_hint"
          tag="p"
          class="forgot-hint"
          data-testid="forgot-limit-hint"
        >
          <template #email>
            <a :href="`mailto:${SUPPORT_EMAIL}`">{{ SUPPORT_EMAIL }}</a>
          </template>
        </i18n-t>
      </template>
    </div>
  </div>
</template>

<style scoped>
.forgot-hint {
  font-size: 0.75rem;
  color: var(--muted);
  line-height: 1.5;
  margin: -0.9rem 0 0;
}
.forgot-hint a {
  color: inherit;
  text-decoration: underline;
}
</style>

<style scoped src="../assets/auth-card.css"></style>
