<script setup>
/**
 * Display-settings popover — the gear.
 *
 * Everything here is a client-side display preference persisted to
 * localStorage (theme, UI language, atlas palette). None of it needs an
 * account, so this surface is identical signed-in and signed-out and
 * carries NO account rows: identity lives in ProfileMenu (header) and
 * the account item at the bottom of the rail.
 *
 * Desktop and signed-in only. It was mounted in the rail too
 * ("Preferences"), for the phone, where the header has no room for it;
 * that button was removed (2026-09-24) and on a phone the same
 * preferences live on /account. A signed-out visitor gets the language
 * (LanguageMenu) and the theme (ThemeToggle) as buttons of their own in
 * the header on every width instead (2026-12-05): a reader who opened the
 * site in the wrong language did not find the way to change it.
 *
 * Why it exists: 5dd542d ("lean profile menu") replaced the old
 * PreferencesMenu with ProfileMenu and moved display preferences to
 * /account. /account itself stayed public, but the only affordance
 * pointing at it reads "Log in" when signed out — so a visitor who
 * wanted a different language had no discoverable way to pick one.
 */
import { computed } from 'vue'
import { useTheme } from '../composables/useTheme.js'
import { useLang } from '../composables/useLang.js'
import { useAtlasPalette } from '../composables/useAtlasPalette.js'
import { useAnchoredMenu } from '../composables/useAnchoredMenu.js'
import { EU_LANGUAGES } from '../composables/eu-languages.js'

const { isDark, toggle: toggleTheme } = useTheme()
const { lang, setLang } = useLang()
const { palette, setPalette, catalog: paletteCatalog } = useAtlasPalette()

// Teleported to <body>, placed under the gear and closed on an outside
// click or Escape: see useAnchoredMenu. The menu is min-width 260.
const {
  root: rootRef, trigger: triggerRef, menu: menuRef, open, style: menuStyle,
  mounted, toggle: toggleOpen,
} = useAnchoredMenu({ fallbackWidth: 260 })

// Sequential first (the common case), diverging next, auto pinned top.
const paletteOptions = computed(() => {
  const all = Object.entries(paletteCatalog)
  return {
    auto: all.filter(([, p]) => p.family === 'auto'),
    seq: all.filter(([, p]) => p.family === 'sequential'),
    div: all.filter(([, p]) => p.family === 'diverging'),
  }
})

function onThemeClick() {
  // Stay open: a theme flip is the one setting you want to see land and
  // possibly undo in the same gesture.
  toggleTheme()
}
function onLangChange(e) { setLang(e.target.value) }
function onPaletteChange(e) { setPalette(e.target.value) }
</script>

<template>
  <div ref="rootRef" class="settings">
    <button
      ref="triggerRef"
      type="button"
      class="settings-trigger"
      :aria-expanded="open"
      aria-haspopup="menu"
      :aria-label="$t('preferences_menu.preferences')"
      data-testid="settings-trigger"
      @click.stop="toggleOpen"
    >
      <svg
        width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor"
        stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"
      >
        <circle cx="12" cy="12" r="3" />
        <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1 0 2.83 2 2 0 0 1-2.83 0l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-4 0v-.09a1.65 1.65 0 0 0-1-1.51 1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 0 1-2.83 0 2 2 0 0 1 0-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1 0-4h.09a1.65 1.65 0 0 0 1.51-1 1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 0 1 0-2.83 2 2 0 0 1 2.83 0l.06.06a1.65 1.65 0 0 0 1.82.33h0a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 4 0v.09a1.65 1.65 0 0 0 1 1.51h0a1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 0 1 2.83 0 2 2 0 0 1 0 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82v0a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z" />
      </svg>
    </button>

    <Teleport v-if="mounted" to="body">
      <div
        v-if="open"
        ref="menuRef"
        class="settings-menu"
        :style="menuStyle"
        role="menu"
        data-testid="settings-menu"
      >
      <div class="settings-section">
        <div class="settings-section-title">{{ $t('preferences_menu.display') }}</div>

        <button
          type="button"
          class="settings-row settings-row-button"
          role="menuitem"
          data-testid="settings-theme"
          @click="onThemeClick"
        >
          <span>{{ $t('app.theme') }}</span>
          <span class="settings-row-value">{{ isDark ? $t('theme.dark') : $t('theme.light') }}</span>
        </button>

        <label class="settings-row">
          <span>{{ $t('app.language') }}</span>
          <select
            class="settings-select"
            :value="lang"
            data-testid="settings-lang"
            @change="onLangChange"
          >
            <option v-for="l in EU_LANGUAGES" :key="l.code" :value="l.code">{{ l.label }}</option>
          </select>
        </label>

        <label class="settings-row">
          <span>{{ $t('preferences_menu.atlas_palette') }}</span>
          <select
            class="settings-select"
            :value="palette"
            data-testid="settings-palette"
            @change="onPaletteChange"
          >
            <optgroup
              v-for="(group, key) in paletteOptions"
              :key="key"
              :label="key === 'auto' ? '' : (key === 'seq' ? $t('preferences_menu.sequential') : $t('preferences_menu.diverging'))"
            >
              <option v-for="[id, p] in group" :key="id" :value="id">
                {{ p.label }}{{ p.cvd ? ' ✓ CVD' : '' }}
              </option>
            </optgroup>
          </select>
          </label>
        </div>
      </div>
    </Teleport>
  </div>
</template>

<style scoped>
.settings { position: relative; display: inline-flex; align-items: center; }

.settings-trigger {
  background: transparent;
  border: 1px solid var(--border);
  color: var(--text);
  border-radius: var(--radius);
  padding: 0.3rem;
  cursor: pointer;
  display: inline-flex;
  align-items: center;
  justify-content: center;
}
.settings-trigger:hover { border-color: var(--accent); color: var(--accent); }
.settings-trigger:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; }

.settings-menu {
  min-width: 260px;
  max-width: 320px;
  background: var(--surface);
  border: 1px solid var(--border);
  border-radius: var(--radius);
  box-shadow: 0 6px 20px rgba(0, 0, 0, 0.16);
  z-index: 90;
  overflow: hidden;
}
/* Positioned inline, in viewport coordinates, by useAnchoredMenu —
   the menu is teleported to <body> so there is no positioned ancestor
   to lay it out against. */

.settings-section { padding: 0.55rem 0.5rem; }
.settings-section-title {
  font-size: 0.65rem;
  text-transform: uppercase;
  letter-spacing: 0.08em;
  color: var(--muted);
  font-weight: 600;
  padding: 0.1rem 0.5rem 0.35rem;
}

.settings-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.5rem;
  padding: 0.45rem 0.6rem;
  font-size: 0.82rem;
  color: var(--text);
  border-radius: 4px;
  width: 100%;
}
.settings-row-button { background: transparent; border: none; text-align: left; cursor: pointer; }
.settings-row-button:hover { background: color-mix(in srgb, var(--accent) 8%, transparent); }
.settings-row-value { color: var(--muted); font-size: 0.78rem; }

.settings-select {
  appearance: none;
  background: transparent;
  border: 1px solid var(--border);
  color: var(--text);
  border-radius: 4px;
  padding: 0.15rem 1.4rem 0.15rem 0.4rem;
  font-size: 0.78rem;
  cursor: pointer;
  background-image: url("data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' width='10' height='6' viewBox='0 0 10 6' fill='none' stroke='%23999' stroke-width='1.5' stroke-linecap='round' stroke-linejoin='round'><polyline points='1,1 5,5 9,1'/></svg>");
  background-repeat: no-repeat;
  background-position: right 6px center;
  max-width: 12rem;
}
</style>
