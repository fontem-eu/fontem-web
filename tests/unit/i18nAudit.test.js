import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { mount } from '@vue/test-utils'
import { Translation, createI18n } from 'vue-i18n'
import { AUDIT_FLAG, createAudit, installI18nAudit, remaining, strike } from '../../src/i18nAudit.js'

/**
 * The page check for untranslated platform text (src/i18nAudit.js): text on
 * screen that came from neither vue-i18n nor the API's data is reported,
 * with where it is; everything else is left alone.
 */

let audit

function page(html) {
  document.body.innerHTML = html
}

const words = () => audit.scan().map((f) => f.words.join(' '))

describe('the page check', () => {
  beforeEach(() => {
    document.documentElement.lang = 'de'
    document.title = ''
    audit = createAudit()
  })
  afterEach(() => {
    document.body.innerHTML = ''
  })

  it('reports text that did not come through vue-i18n, and where it is', () => {
    audit.noteTranslated('Aufträge')
    page('<main><h2 data-testid="contracts-heading">Aufträge</h2><p class="note">Showing the latest</p></main>')
    expect(audit.scan()).toEqual([
      { text: 'Showing the latest', words: ['Showing', 'the', 'latest'], where: 'main > p.note' },
    ])
  })

  it('names the nearest test id', () => {
    page('<section data-testid="panel"><span>Comments (</span></section>')
    expect(audit.scan()[0].testid).toBe('panel')
  })

  it('accepts a translation with data put into it', () => {
    audit.noteTranslated('5 Aufträge von Siemens AG')
    page('<p>5 Aufträge von Siemens AG</p>')
    expect(audit.scan()).toEqual([])
  })

  it('accepts what a successful JSON response said, and only that', () => {
    audit.noteTranslated('von')
    audit.noteData({ items: [{ name: 'Building works in Lisbon', author: 'Ana' }] })
    page('<li>Building works in Lisbon</li><li>von Ana</li><li>by Ana</li>')
    expect(words()).toEqual(['by'])
  })

  it('reports English the server sent in an error, which is not data', async () => {
    const win = {
      fetch: vi.fn(async () => new Response(JSON.stringify({ detail: 'Not allowed here' }), {
        status: 403, headers: { 'content-type': 'application/json' },
      })),
    }
    audit.watchFetch(win)
    const res = await win.fetch('/capi/x')
    page(`<p role="alert">${(await res.json()).detail}</p>`)
    expect(words()).toEqual(['Not allowed here'])
  })

  it('notes a successful response once its body is read', async () => {
    const win = {
      fetch: vi.fn(async () => new Response(JSON.stringify({ title: 'Road repairs' }), {
        status: 200, headers: { 'content-type': 'application/json' },
      })),
    }
    audit.watchFetch(win)
    await win.fetch('/api/contracts')
    await vi.waitFor(() => expect(audit.quietFor()).toBeGreaterThanOrEqual(0))
    await vi.waitFor(() => expect(audit.data.has('road repairs')).toBe(true))
    page('<td>Road repairs</td>')
    expect(audit.scan()).toEqual([])
  })

  it('is not quiet while a request is open', async () => {
    let answer
    const win = { fetch: () => new Promise((resolve) => { answer = resolve }) }
    audit.watchFetch(win)
    const pending = win.fetch('/capi/slow')
    expect(audit.quietFor()).toBe(0)
    answer(new Response(null, { status: 204 }))
    await pending
    expect(audit.quietFor()).toBeGreaterThanOrEqual(0)
    await new Promise((r) => setTimeout(r, 20))
    expect(audit.quietFor()).toBeGreaterThan(0)
  })

  it('leaves alone what is marked as not for translation, code, and typed text', () => {
    page(`
      <span translate="no">Siemens Mobility GmbH</span>
      <div data-i18n-content><p>The assistant wrote this</p></div>
      <p>See <code>events.etl_run</code></p>
      <textarea>my own words</textarea>
      <div contenteditable="true">A story being written</div>`)
    expect(words()).toEqual(['See'])
  })

  it('a translate="yes" inside a translate="no" is checked again', () => {
    page('<div translate="no"><span translate="yes">Loading</span></div>')
    expect(words()).toEqual(['Loading'])
  })

  it('skips what is not shown', () => {
    page('<div style="display:none"><p>Hidden English</p></div><p hidden>Also hidden</p>')
    expect(audit.scan()).toEqual([])
  })

  it('checks the attributes people read or hear', () => {
    page(`
      <button title="Close panel">×</button>
      <input placeholder="Search contracts" />
      <img alt="Chart of spending" src="x.png" />
      <nav aria-label="Main"></nav>
      <input type="submit" value="Send" />`)
    expect(audit.scan().map((f) => f.attr)).toEqual(['title', 'placeholder', 'alt', 'aria-label', 'value'])
  })

  it('checks the page title', () => {
    document.title = 'Contracts — Dargle'
    page('<p></p>')
    expect(audit.scan()).toEqual([
      { text: 'Contracts — Dargle', words: ['Contracts', 'Dargle'], where: 'document.title', attr: 'title' },
    ])
  })

  it('does not report the locale\'s own date, number and list words', () => {
    const date = new Intl.DateTimeFormat('de', { dateStyle: 'full', timeZone: 'UTC' }).format(Date.UTC(2026, 10, 22))
    const ago = new Intl.RelativeTimeFormat('de', { numeric: 'auto' }).format(-1, 'day')
    const big = new Intl.NumberFormat('de', { notation: 'compact', compactDisplay: 'long' }).format(3e6)
    const list = new Intl.ListFormat('de', { type: 'conjunction' }).format(['A', 'B', 'C'])
    const short = new Intl.DateTimeFormat('de', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' }).format(Date.UTC(2026, 8, 4))
    const ms = new Intl.NumberFormat('de', { style: 'unit', unit: 'millisecond' }).format(502)
    page(`<p>${date}</p><p>${ago}</p><p>${big}</p><p>${list}</p><p>Deutsch · Français</p><p>Österreich</p><p>${short}</p><p>${ms}</p>`)
    expect(audit.scan()).toEqual([])
  })

  it('does not report short all-caps tokens or single letters', () => {
    page('<p>EU · CPV 45000000 · NUTS · 30 s</p>')
    expect(audit.scan()).toEqual([])
  })

  it('does not read an address as words', () => {
    page('<p>privacy@dargle.eu</p><p>https://www.dargle.eu/api/sparql</p><p>db-ip.com</p>')
    expect(audit.scan()).toEqual([])
  })

  it('accepts data that contains a translated word', () => {
    audit.noteTranslated('Erfolg')
    audit.noteTranslated('countries')
    audit.noteData({ summary: '12 countries checked, 3 failed' })
    page('<p>Erfolg · 12 countries checked, 3 failed · 20.11.2026, 10:00</p>')
    expect(audit.scan()).toEqual([])
  })

  it('accepts a label cut short that starts a known string, and only that', () => {
    audit.noteTranslated('Verträge und Kohäsionsprojekte')
    page('<p>Verträge und Kohä...</p><p>Something else entir…</p>')
    expect(words()).toEqual(['Something else entir'])
  })

  it('matches a translation whatever its case', () => {
    audit.noteTranslated('Neueste zuerst')
    page('<p>NEUESTE ZUERST</p>')
    expect(audit.scan()).toEqual([])
  })

  it('can outline what it found, and take the outline away', () => {
    page('<p id="x">Untranslated words</p>')
    audit.scan({ highlight: true })
    expect(document.getElementById('x').style.outline).toContain('dashed')
    audit.clearHighlight()
    expect(document.getElementById('x').style.outline).toBe('')
  })
})

describe('striking a part out of a text', () => {
  const left = (text, part) => {
    const gone = new Array(text.length).fill(false)
    strike(text, part, gone)
    return remaining(text, gone)
  }

  it('strikes whole words only', () => {
    expect(left('no data', 'no')).toEqual([' data'])
    expect(left('nothing', 'no')).toEqual(['nothing'])
    expect(left('a no b no', 'no')).toEqual(['a ', ' b '])
    expect(left('no', 'no')).toEqual([])
  })
})

describe('installing the check', () => {
  const i18n = () => createI18n({
    legacy: false, locale: 'en', messages: { en: { a: 'Hello {name}', b: 'Plain' } },
  })

  it('is off unless asked for: nothing on the window, fetch untouched', () => {
    const fetch = vi.fn()
    const win = { localStorage: { getItem: () => null }, fetch }
    expect(installI18nAudit(i18n(), win)).toBeNull()
    expect(win.__dargleI18nAudit).toBeUndefined()
    expect(win.fetch).toBe(fetch)
  })

  it('notes every string vue-i18n produces, unchanged', () => {
    const win = { localStorage: { getItem: (k) => (k === AUDIT_FLAG ? '1' : null) }, fetch: vi.fn() }
    const instance = i18n()
    const installed = installI18nAudit(instance, win)
    expect(win.__dargleI18nAudit).toBe(installed)
    expect(instance.global.t('a', { name: 'Ana' })).toBe('Hello Ana')
    expect(instance.global.t('b')).toBe('Plain')
    expect([...installed.translated]).toEqual(['hello ana', 'plain'])
  })

  it('does not count a key with no message as translated', () => {
    const win = { localStorage: { getItem: () => '1' }, fetch: vi.fn() }
    const instance = createI18n({ legacy: false, locale: 'en', missingWarn: false, messages: { en: { b: 'Plain' } } })
    const installed = installI18nAudit(instance, win)
    expect(instance.global.t('app.public_open')).toBe('app.public_open')
    document.body.innerHTML = '<span>app.public_open</span>'
    expect(installed.scan().map((f) => f.text)).toEqual(['app.public_open'])
    document.body.innerHTML = ''
  })

  it('notes the words of an <i18n-t> message around its slots', async () => {
    const win = { localStorage: { getItem: () => '1' }, fetch: vi.fn() }
    const instance = createI18n({ legacy: false, locale: 'en', messages: { en: { hint: 'Write to {email} if nothing arrived.' } } })
    const installed = installI18nAudit(instance, win)
    const w = mount({
      components: { I18nT: Translation },
      template: '<I18nT keypath="hint" tag="p"><template #email><a>help</a></template></I18nT>',
    }, { global: { plugins: [instance] }, attachTo: document.body })
    expect(document.body.textContent).toContain('Write to help if nothing arrived.')
    expect(installed.scan().filter((f) => f.text.includes('Write'))).toEqual([])
    w.unmount()
  })

  it('a storage that throws means off', () => {
    const win = { localStorage: { getItem: () => { throw new Error('blocked') } } }
    expect(installI18nAudit(i18n(), win)).toBeNull()
  })
})
