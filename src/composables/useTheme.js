import { computed, ref } from 'vue'

/**
 * Theme singleton. Two modes, and dark is the default (2026-12-26, with
 * the "Gilt" palette): a reader sees dark until they choose light.
 *
 * Only a choice is stored. The old key, 'gmr-theme', was also written on
 * every first visit with the device's preference, so a stored 'light'
 * could mean "chose light" or "had a light OS once" and the two cannot
 * be told apart. It is not read: everyone starts on the new default once,
 * and the switch is one click away. The anti-FOUC script in index.html
 * applies the same rule before first paint.
 */
export const THEMES = ['light', 'dark']
export const DEFAULT_THEME = 'dark'
export const STORAGE_KEY = 'dargle-theme'
const LEGACY_KEY = 'gmr-theme'

const theme = ref(DEFAULT_THEME)
// Backward-compat: existing code reads isDark.
const isDark = computed(() => theme.value === 'dark')

function storage() {
  try {
    return globalThis.localStorage ?? null
  } catch {
    return null // storage blocked (privacy mode, sandboxed frame)
  }
}

function applyTheme(name) {
  theme.value = name
  const root = document.documentElement
  root.classList.remove('dark', 'autumn')
  if (name === 'dark') root.classList.add('dark')
}

/** A reader's choice: applied and remembered. */
function setTheme(name) {
  if (!THEMES.includes(name)) return
  applyTheme(name)
  storage()?.setItem(STORAGE_KEY, name)
}

function toggle() {
  setTheme(theme.value === 'dark' ? 'light' : 'dark')
}

/**
 * Apply the stored choice, or the default. Stores nothing: not choosing
 * keeps the reader on whatever the default is.
 */
function init() {
  const store = storage()
  store?.removeItem(LEGACY_KEY)
  const saved = store?.getItem(STORAGE_KEY)
  applyTheme(THEMES.includes(saved) ? saved : DEFAULT_THEME)
}

export function useTheme() {
  return { theme, isDark, setTheme, toggle, init }
}
