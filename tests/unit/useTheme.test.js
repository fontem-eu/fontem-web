import { _internal } from '../../src/api/session.js'
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'

// useTheme uses a module-level singleton ref.
// We use vi.resetModules() + dynamic import so each test gets fresh state.

function mockMatchMedia(prefersDark = false) {
  vi.stubGlobal(
    'matchMedia',
    vi.fn().mockReturnValue({
      matches: prefersDark,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
    })
  )
}

describe('useTheme composable', () => {
  let useTheme

  beforeEach(async () => {
    vi.resetModules()
    _internal.clearForTests(); localStorage.clear()
    document.documentElement.classList.remove('dark', 'autumn')
    mockMatchMedia(false)
    const mod = await import('../../src/composables/useTheme.js')
    useTheme = mod.useTheme
  })

  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('defaults to dark when nothing is stored, whatever the OS prefers', () => {
    mockMatchMedia(false)
    const { isDark, theme, init } = useTheme()
    init()
    expect(theme.value).toBe('dark')
    expect(isDark.value).toBe(true)
    expect(document.documentElement.classList.contains('dark')).toBe(true)
  })

  it('stores nothing until the reader chooses', () => {
    const { init } = useTheme()
    init()
    expect(localStorage.getItem('dargle-theme')).toBeNull()
  })

  it('respects a stored choice of light', () => {
    localStorage.setItem('dargle-theme', 'light')
    const { isDark, init } = useTheme()
    init()
    expect(isDark.value).toBe(false)
    expect(document.documentElement.classList.contains('dark')).toBe(false)
  })

  it('respects a stored choice of dark', () => {
    localStorage.setItem('dargle-theme', 'dark')
    const { isDark, init } = useTheme()
    init()
    expect(isDark.value).toBe(true)
  })

  it('ignores and clears the old key, which mixed choices with OS defaults', () => {
    localStorage.setItem('gmr-theme', 'light')
    const { isDark, init } = useTheme()
    init()
    expect(isDark.value).toBe(true)
    expect(localStorage.getItem('gmr-theme')).toBeNull()
  })

  it('falls back to the default for an unknown stored value', () => {
    localStorage.setItem('dargle-theme', 'autumn')
    const { theme, init } = useTheme()
    init()
    expect(theme.value).toBe('dark')
    expect(document.documentElement.classList.contains('autumn')).toBe(false)
  })

  it('toggles to light and remembers the choice', () => {
    const { isDark, init, toggle } = useTheme()
    init()
    toggle()
    expect(isDark.value).toBe(false)
    expect(document.documentElement.classList.contains('dark')).toBe(false)
    expect(localStorage.getItem('dargle-theme')).toBe('light')
    toggle()
    expect(isDark.value).toBe(true)
    expect(localStorage.getItem('dargle-theme')).toBe('dark')
  })

  it('works when matchMedia is undefined', () => {
    vi.stubGlobal('matchMedia', undefined)
    const { isDark, init } = useTheme()
    init()
    expect(isDark.value).toBe(true)
  })

  it('setTheme ignores unknown names', () => {
    const { theme, setTheme, init } = useTheme()
    init()
    setTheme('autumn')
    setTheme('hot-pink')
    expect(theme.value).toBe('dark')
    expect(localStorage.getItem('dargle-theme')).toBeNull()
  })
})
