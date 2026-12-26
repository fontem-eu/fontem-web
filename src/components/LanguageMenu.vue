<script setup>
/**
 * The globe: a signed-out visitor's language picker, in the header on
 * every width.
 *
 * Why (2026-12-05): a Portuguese reader in France had the site open in
 * French and did not find how to change it. The picker lived in the gear
 * (desktop only) and on /account, which a phone reaches through a rail
 * row reading "Log in · Settings". A globe is where people look.
 *
 * Each language is listed in its own name, and marked with its own
 * `lang`, so a reader finds theirs whatever the page is in and a screen
 * reader pronounces it. A pick here is explicit: it is stored, and beats
 * the system's language and the IP country from then on (useLang).
 */
import { computed, nextTick } from 'vue'
import { useLang } from '../composables/useLang.js'
import { useAnchoredMenu } from '../composables/useAnchoredMenu.js'
import { EU_LANGUAGES } from '../composables/eu-languages.js'

const { lang, setLang } = useLang()
const {
  root: rootRef, trigger: triggerRef, menu: menuRef, open, style: menuStyle,
  mounted, show, close,
} = useAnchoredMenu({ fallbackWidth: 200, fitHeight: true })

const currentLabel = computed(() => EU_LANGUAGES.find((l) => l.code === lang.value)?.label || '')

function items() {
  return [...(menuRef.value?.querySelectorAll('[role="menuitemradio"]') || [])]
}

async function onTriggerClick() {
  if (open.value) { close(); return }
  await show()
  await nextTick()
  // Focus the language in use, so the arrows move from where the reader is.
  const list = items()
  ;(list.find((el) => el.getAttribute('aria-checked') === 'true') || list[0])?.focus()
}

function pick(code) {
  setLang(code)
  close()
  triggerRef.value?.focus()
}

function onMenuKeydown(event) {
  const list = items()
  const at = list.indexOf(document.activeElement)
  const moves = { ArrowDown: at + 1, ArrowUp: at - 1, Home: 0, End: list.length - 1 }
  if (!(event.key in moves) || !list.length) return
  event.preventDefault()
  list[(moves[event.key] + list.length) % list.length].focus()
}
</script>

<template>
  <div ref="rootRef" class="lang-menu">
    <button
      ref="triggerRef"
      type="button"
      class="header-icon-button lang-trigger"
      :aria-expanded="open"
      aria-haspopup="menu"
      :aria-label="$t('app.language')"
      :title="`${$t('app.language')}: ${currentLabel}`"
      data-testid="header-lang"
      @click.stop="onTriggerClick"
    >
      <svg
        width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor"
        stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"
      >
        <circle cx="12" cy="12" r="10" />
        <line x1="2" y1="12" x2="22" y2="12" />
        <path d="M12 2a15.3 15.3 0 0 1 4 10 15.3 15.3 0 0 1-4 10 15.3 15.3 0 0 1-4-10 15.3 15.3 0 0 1 4-10z" />
      </svg>
      <!-- The language in use, beside the globe, where there is room. It is
           a code, not words, so it is marked as not to be translated: the
           i18n audit (smoke I18N-PAGES) skips it, and so does a browser's
           page translation. -->
      <span class="lang-code" aria-hidden="true" translate="no">{{ lang }}</span>
    </button>

    <Teleport v-if="mounted" to="body">
      <div
        v-if="open"
        ref="menuRef"
        class="lang-list"
        :style="menuStyle"
        role="menu"
        :aria-label="$t('app.language')"
        data-testid="header-lang-menu"
        @keydown="onMenuKeydown"
      >
        <button
          v-for="l in EU_LANGUAGES"
          :key="l.code"
          type="button"
          class="lang-item"
          role="menuitemradio"
          :aria-checked="l.code === lang ? 'true' : 'false'"
          :lang="l.code"
          :data-testid="`header-lang-${l.code}`"
          @click="pick(l.code)"
        >
          <!-- Each language's own name: the same in every UI language. -->
          <span translate="no">{{ l.label }}</span>
          <svg
            v-if="l.code === lang" class="lang-check" width="14" height="14" viewBox="0 0 24 24"
            fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round"
            stroke-linejoin="round" aria-hidden="true"
          >
            <polyline points="20 6 9 17 4 12" />
          </svg>
        </button>
      </div>
    </Teleport>
  </div>
</template>

<style scoped>
.lang-menu { position: relative; display: inline-flex; align-items: center; }

/* Only the globe on a phone: the header has room for three icons and a
   search box there, not for a label as well. */
.lang-code {
  display: none;
  font-size: 0.72rem; font-weight: 600; letter-spacing: 0.04em; text-transform: uppercase;
}
@media (min-width: 900px) {
  .lang-trigger { width: auto; padding: 0 0.45rem; gap: 0.3rem; }
  .lang-code { display: inline; }
}

.lang-list {
  min-width: 12rem;
  overflow-y: auto;
  overscroll-behavior: contain;
  padding: 0.3rem;
  background: var(--surface);
  border: 1px solid var(--border);
  border-radius: var(--radius);
  box-shadow: 0 6px 20px rgba(0, 0, 0, 0.16);
  /* Over the cookie banner (1000), under the toasts (1100). A first visit
     is when both are on screen, and the banner hid the last five
     languages, Română to Svenska, at 412x915. */
  z-index: 1050;
}
.lang-item {
  display: flex; align-items: center; justify-content: space-between; gap: 0.75rem;
  width: 100%; padding: 0.45rem 0.6rem;
  border: 0; border-radius: var(--radius); background: transparent;
  color: var(--text); font-size: 0.86rem; text-align: left; cursor: pointer;
}
.lang-item:hover, .lang-item:focus-visible {
  background: color-mix(in srgb, var(--accent) 12%, transparent); outline: none;
}
.lang-item[aria-checked='true'] { font-weight: 600; }
.lang-check { color: var(--accent); flex-shrink: 0; }
</style>
