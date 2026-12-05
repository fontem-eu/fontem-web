import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { mount, flushPromises } from '@vue/test-utils'
import { makeTestI18n } from './helpers/i18n.js'
import { _internal } from '../../src/api/session.js'
import { EU_LANGUAGES } from '../../src/composables/eu-languages.js'
import LanguageMenu from '../../src/components/LanguageMenu.vue'

/**
 * The globe a signed-out visitor changes the language with (2026-12-05):
 * a reader who opened the site in the wrong language did not find the
 * way to change it. Every case runs with no session.
 */
const wrappers = []

async function mountMenu() {
  const w = mount(LanguageMenu, { global: { plugins: [makeTestI18n()] }, attachTo: document.body })
  wrappers.push(w)
  await flushPromises()
  return w
}

// Teleported to <body>: outside the wrapper, so read it from the document.
const menuEl = () => document.body.querySelector('[data-testid="header-lang-menu"]')
const item = (code) => document.body.querySelector(`[data-testid="header-lang-${code}"]`)

async function open(w) {
  await w.find('[data-testid="header-lang"]').trigger('click')
  await flushPromises()
  return menuEl()
}

function key(name) {
  menuEl().dispatchEvent(new KeyboardEvent('keydown', { key: name, bubbles: true }))
}

describe('LanguageMenu', () => {
  beforeEach(async () => {
    _internal.clearForTests(); localStorage.clear()
    const { useLang } = await import('../../src/composables/useLang.js')
    useLang().setLang('fr')
    localStorage.clear() // the page is in French, and nothing was picked
  })
  afterEach(() => {
    while (wrappers.length) wrappers.pop().unmount()
    document.body.innerHTML = ''
    _internal.clearForTests(); localStorage.clear(); vi.restoreAllMocks()
  })

  it('is a globe button named for what it does, closed until pressed', async () => {
    const w = await mountMenu()
    const trigger = w.find('[data-testid="header-lang"]')
    expect(trigger.attributes('aria-label')).toBe('Language')
    expect(trigger.attributes('aria-haspopup')).toBe('menu')
    expect(trigger.attributes('aria-expanded')).toBe('false')
    expect(trigger.find('svg').exists()).toBe(true)
    expect(menuEl()).toBeNull()
  })

  it('lists the 24 languages, each in its own name and marked with its own lang', async () => {
    const w = await mountMenu()
    const menu = await open(w)
    const rows = [...menu.querySelectorAll('[role="menuitemradio"]')]
    expect(rows.map((r) => [r.getAttribute('lang'), r.textContent.trim()]))
      .toEqual(EU_LANGUAGES.map((l) => [l.code, l.label]))
    expect(w.find('[data-testid="header-lang"]').attributes('aria-expanded')).toBe('true')
  })

  it('keeps the code and the names out of translation: they are the same in every language', async () => {
    const w = await mountMenu()
    expect(w.find('.lang-code').attributes('translate')).toBe('no')
    const menu = await open(w)
    for (const row of menu.querySelectorAll('[role="menuitemradio"]')) {
      expect(row.querySelector('[translate="no"]')?.textContent).toBe(row.textContent.trim())
    }
  })

  it('marks the language in use, and focuses it on opening', async () => {
    const w = await mountMenu()
    await open(w)
    expect(item('fr').getAttribute('aria-checked')).toBe('true')
    expect(item('pt').getAttribute('aria-checked')).toBe('false')
    expect(document.activeElement).toBe(item('fr'))
  })

  it('a pick switches the page, is kept as the reader\'s choice, and closes the menu', async () => {
    const w = await mountMenu()
    await open(w)
    item('pt').click()
    await flushPromises()
    expect(document.documentElement.lang).toBe('pt')
    expect(localStorage.getItem('gmr-lang')).toBe('pt')
    expect(menuEl()).toBeNull()
    expect(document.activeElement).toBe(w.find('[data-testid="header-lang"]').element)
  })

  it('moves through the list with the arrow keys, wrapping at the ends', async () => {
    const w = await mountMenu()
    await open(w)
    key('ArrowDown')
    expect(document.activeElement).toBe(item('ga'))
    key('Home')
    expect(document.activeElement).toBe(item('bg'))
    key('ArrowUp')
    expect(document.activeElement).toBe(item('sv'))
  })

  it('closes on Escape and hands focus back to the globe', async () => {
    const w = await mountMenu()
    await open(w)
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }))
    await flushPromises()
    expect(menuEl()).toBeNull()
    expect(document.activeElement).toBe(w.find('[data-testid="header-lang"]').element)
    expect(localStorage.getItem('gmr-lang')).toBeNull()
  })

  it('closes on a click elsewhere, without changing the language', async () => {
    const w = await mountMenu()
    await open(w)
    document.body.click()
    await flushPromises()
    expect(menuEl()).toBeNull()
    expect(document.documentElement.lang).toBe('fr')
  })
})
