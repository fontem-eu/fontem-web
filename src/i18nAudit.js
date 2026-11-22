/**
 * The page check for untranslated platform text (2026-11-22).
 *
 * Lint (vue/no-bare-strings-in-template) catches English written straight
 * into a template. It cannot see text a script builds, text the server
 * sends, or what a page ends up showing. This answers that last question for
 * the page that is open.
 *
 * With the check on, every string vue-i18n produces is noted as it is
 * produced, and so is every string in a successful JSON response: that is
 * data (names, titles, what people wrote). `scan()` then lists the text on
 * screen that is neither, with where it is. An error response is not data:
 * an English `detail` from the server shown as it came is exactly what this
 * is for.
 *
 * Not reported, because it is not platform text to translate:
 *   - anything inside translate="no" (HTML's own attribute, which also keeps
 *     browser translators off it): names, identifiers, a language's own name;
 *   - anything inside data-i18n-content: text people or the assistant wrote,
 *     shown in the language it was written in;
 *   - code (<code>, <pre>, <kbd>, <samp>) and what people type;
 *   - words the locale's own Intl formatting produces (month and weekday
 *     names, "Mio.", "vor 3 Tagen", "und"), language names, short all-caps
 *     tokens (EU, CPV, NUTS) and single letters.
 *
 * Known blind spot: English the server sends inside a successful JSON
 * response (a label, a message built server-side) counts as data.
 *
 * Off unless localStorage 'dargle-i18n-audit' is '1'. It changes nothing on
 * screen unless asked to outline what it found. In a browser console:
 *   localStorage.setItem('dargle-i18n-audit', '1'); location.reload()
 *   __dargleI18nAudit.scan({ highlight: true })
 */
import { Text } from 'vue'

import { EU_LANGUAGES } from './composables/eu-languages.js'

export const AUDIT_FLAG = 'dargle-i18n-audit'

const LETTER = /\p{L}/u
// A host name ends in one of these: "db-ip.com", "dargle.eu/api".
const HOST = /\.(?:eu|com|org|net|io)(?:[/:?#)]|$)/i
const WORD = /[\p{L}\p{M}]+/gu
const GAP = '\u0000'  // between data strings in the corpus
// Not platform text: code, and what people type into a field.
const CODE = 'script,style,noscript,template,code,pre,kbd,samp'
const TYPED = 'textarea'
const ATTRS = [
  'title', 'aria-label', 'aria-description', 'aria-placeholder',
  'aria-roledescription', 'aria-valuetext', 'placeholder', 'alt',
]
const BUTTONS = 'input[type=submit][value],input[type=button][value],input[type=reset][value]'
const WITH_TEXT = [...ATTRS.map((a) => `[${a}]`), BUTTONS].join(',')
const HIGHLIGHT = 'data-i18n-audit'

const norm = (s) => String(s).replace(/\s+/g, ' ').trim().toLowerCase()
const isLetter = (ch) => ch !== undefined && LETTER.test(ch)

/** Whether the check was asked for on this browser. */
export function auditRequested(storage = globalThis.localStorage) {
  try {
    return storage?.getItem(AUDIT_FLAG) === '1'
  } catch {
    return false
  }
}

/**
 * Mark in `gone` each whole-word occurrence of `part` in `text`: "no" is
 * found in "no data" but not in "nothing".
 */
export function strike(text, part, gone) {
  for (let at = text.indexOf(part); at !== -1; at = text.indexOf(part, at + 1)) {
    const end = at + part.length
    if (!isLetter(text[at - 1]) && !isLetter(text[end])) gone.fill(true, at, end)
  }
}

/** The stretches of `text` that are not marked in `gone`. */
export function remaining(text, gone) {
  const out = []
  let start = -1
  for (let i = 0; i <= text.length; i++) {
    if (i < text.length && !gone[i]) {
      if (start < 0) start = i
    } else if (start >= 0) {
      out.push(text.slice(start, i))
      start = -1
    }
  }
  return out
}

/** An address is not words: an email, a URL, a host name. */
function isAddress(token) {
  return token.includes('@') || token.includes('://') || token.startsWith('www.') || HOST.test(token)
}

/** The words of `text` that could be platform text: not addresses. */
function wordsOf(text) {
  return text.split(/\s+/).filter((token) => !isAddress(token)).flatMap((token) => token.match(WORD) || [])
}

/** Strike every whole-word occurrence of each of `parts` in `low`. */
function strikeAll(low, parts, gone) {
  for (const part of parts) if (part.length <= low.length && low.includes(part)) strike(low, part, gone)
}

/** A label cut short ("Contracts + Cohe…") that starts a known string. */
function truncatedKnown(lowPiece, ctx) {
  const cutAt = lowPiece.search(/(\.\.\.|…)$/)
  if (cutAt < 3) return false
  const start = lowPiece.slice(0, cutAt).trim()
  return ctx.translated.some((t) => t.startsWith(start)) || ctx.data.some((d) => d.startsWith(start))
}

/**
 * The words left in `text` once `first` is struck from the whole of it,
 * pieces found in the data are set aside, and `second` is struck from the
 * pieces that remain.
 */
function leftOver(text, low, first, second, ctx) {
  const gone = new Array(low.length).fill(false)
  strikeAll(low, first, gone)
  const left = []
  for (const piece of remaining(text, gone)) {
    const pieceLow = piece.toLowerCase()
    const trimmed = pieceLow.trim()
    if (!LETTER.test(trimmed) || ctx.corpus.includes(trimmed) || truncatedKnown(trimmed, ctx)) continue
    const struck = new Array(piece.length).fill(false)
    strikeAll(pieceLow, second, struck)
    for (const rest of remaining(piece, struck)) {
      for (const w of wordsOf(rest)) if (!neutral(w, ctx.words)) left.push(w)
    }
  }
  return left
}

/**
 * The words in `text` that came from neither vue-i18n nor the data.
 * Matching ignores case; the words are reported as they are shown.
 */
function untranslated(text, ctx) {
  let display = String(text).replace(/\s+/g, ' ').trim()
  if (!LETTER.test(display)) return []
  const low = display.toLowerCase()
  // A rare letter that changes length when lower-cased: match on the
  // lower-cased text and report it that way.
  if (low.length !== display.length) display = low
  const left = leftOver(display, low, ctx.translated, ctx.data, ctx)
  if (!left.length) return left
  // Translations first splits data that contains a translated word
  // ("12 countries checked" from the API, after a translated "Success");
  // data first splits a translation that contains a name. Text that one
  // order leaves unexplained is read the other way too.
  const other = leftOver(display, low, ctx.data, ctx.translated, ctx)
  return other.length < left.length ? other : left
}

/** Collects findings, one per element, attribute and text. */
function reporter(ctx, highlight) {
  const findings = []
  const seen = new Set()
  const report = (el, text, attr) => {
    const words = untranslated(text, ctx)
    if (!words.length) return
    const where = el ? describe(el) : 'document.title'
    const key = `${where}|${attr || ''}|${text}`
    if (seen.has(key)) return
    seen.add(key)
    const finding = { text: String(text).replace(/\s+/g, ' ').trim().slice(0, 200), words, where }
    if (attr) finding.attr = attr
    const testid = el?.closest?.('[data-testid]')?.dataset.testid
    if (testid) finding.testid = testid
    findings.push(finding)
    if (highlight && el?.style) {
      el.setAttribute(HIGHLIGHT, '')
      el.style.outline = '2px dashed #d00'
    }
  }
  return { findings, report }
}

/** Report every visible text node under `root` that could be platform text. */
function scanText(root, report) {
  const walker = (root.ownerDocument || root).createTreeWalker(root, 4 /* NodeFilter.SHOW_TEXT */)
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    const el = node.parentElement
    if (el && LETTER.test(node.nodeValue) && !el.closest(TYPED) && !skipped(el) && shown(el)) {
      report(el, node.nodeValue)
    }
  }
}

/** Report the attributes people read or hear, and the labels of buttons. */
function scanAttributes(root, report) {
  for (const el of root.querySelectorAll(WITH_TEXT)) {
    if (skipped(el) || !shown(el)) continue
    for (const attr of ATTRS) if (el.hasAttribute(attr)) report(el, el.getAttribute(attr), attr)
    if (el.matches(BUTTONS)) report(el, el.value, 'value')
  }
}

/** Take away the outlines scan({ highlight: true }) drew. */
function clearHighlight(root = globalThis.document) {
  for (const el of root.querySelectorAll(`[${HIGHLIGHT}]`)) {
    el.removeAttribute(HIGHLIGHT)
    el.style.outline = ''
  }
}

/** Words that the locale's own formatting produces, lower-cased. */
function localeWords(lang) {
  const words = new Set()
  const add = (s) => { for (const w of String(s).match(WORD) || []) words.add(w.toLowerCase()) }
  const tryAdd = (fn) => { try { fn() } catch { /* an engine without this Intl part */ } }
  for (const { code, label } of EU_LANGUAGES) {
    add(label)
    tryAdd(() => add(new Intl.DisplayNames([lang], { type: 'language' }).of(code)))
  }
  tryAdd(() => {
    // A month on its own and a month in a date can differ: German "Sep" and
    // "4. Sept. 2026".
    for (const month of ['long', 'short', 'narrow']) {
      for (const parts of [{ month }, { day: 'numeric', month }, { month, year: 'numeric' }, { weekday: month }]) {
        const f = new Intl.DateTimeFormat(lang, { ...parts, timeZone: 'UTC' })
        for (let m = 0; m < 12; m++) add(f.format(Date.UTC(2026, m, 15)))
      }
    }
    for (const style of [{ dateStyle: 'full' }, { dateStyle: 'long' }, { dateStyle: 'medium' }]) {
      const f = new Intl.DateTimeFormat(lang, { ...style, timeZone: 'UTC' })
      for (let d = 0; d < 7; d++) for (let m = 0; m < 12; m += 1) add(f.format(Date.UTC(2026, m, 1 + d)))
    }
    const t = new Intl.DateTimeFormat(lang, { hour: 'numeric', minute: '2-digit', hour12: true })
    add(t.format(Date.UTC(2026, 0, 1, 3)))
    add(t.format(Date.UTC(2026, 0, 1, 15)))
  })
  tryAdd(() => {
    for (const style of ['long', 'short', 'narrow']) {
      for (const numeric of ['always', 'auto']) {
        const f = new Intl.RelativeTimeFormat(lang, { style, numeric })
        for (const unit of ['second', 'minute', 'hour', 'day', 'week', 'month', 'quarter', 'year']) {
          for (const n of [-5, -2, -1, 0, 1, 2, 5]) add(f.format(n, unit))
        }
      }
    }
  })
  tryAdd(() => {
    for (const compactDisplay of ['short', 'long']) {
      const f = new Intl.NumberFormat(lang, { notation: 'compact', compactDisplay })
      for (const n of [1e3, 2e3, 5e3, 1e6, 2e6, 5e6, 1e9, 2e9, 5e9, 1e12, 2e12, 5e12]) add(f.format(n))
    }
  })
  tryAdd(() => {
    const units = ['millisecond', 'second', 'minute', 'hour', 'day', 'week', 'month', 'year',
      'byte', 'kilobyte', 'megabyte', 'gigabyte', 'percent', 'kilometer', 'meter']
    for (const unitDisplay of ['short', 'narrow', 'long']) {
      for (const unit of units) {
        const f = new Intl.NumberFormat(lang, { style: 'unit', unit, unitDisplay })
        for (const n of [1, 2, 5]) add(f.format(n))
      }
    }
  })
  tryAdd(() => {
    for (const type of ['conjunction', 'disjunction', 'unit']) {
      add(new Intl.ListFormat(lang, { type }).format(['1', '2', '3']))
    }
  })
  tryAdd(() => {
    const names = new Intl.DisplayNames([lang], { type: 'region' })
    for (const a of 'ABCDEFGHIJKLMNOPQRSTUVWXYZ') {
      for (const b of 'ABCDEFGHIJKLMNOPQRSTUVWXYZ') {
        const name = names.of(a + b)
        if (name && name !== a + b) add(name)
      }
    }
  })
  return words
}

/** A word that is not platform text whatever the language. */
function neutral(word, words) {
  if ([...word].length === 1) return true
  if (word.length <= 5 && word === word.toUpperCase()) return true
  return words.has(word.toLowerCase())
}

function skipped(el) {
  if (el.closest(CODE)) return true
  if (el.closest('[data-i18n-content]')) return true
  if (el.closest('[translate]')?.getAttribute('translate') === 'no') return true
  const editable = el.closest('[contenteditable]')
  if (!editable) return false
  return editable.getAttribute('contenteditable') !== 'false'
}

function shown(el) {
  // An <option> or an SVG <title> is shown with the control that holds it.
  const box = el.closest('select') || (el.closest('svg title') ? el.closest('svg') : el)
  if (typeof box.checkVisibility === 'function') {
    return box.checkVisibility({ checkVisibilityCSS: true })
  }
  for (let e = box; e; e = e.parentElement) {
    if (e.hidden) return false
    const style = globalThis.getComputedStyle?.(e)
    if (style && (style.display === 'none' || style.visibility === 'hidden')) return false
  }
  return true
}

function describe(el) {
  const parts = []
  for (let e = el; e?.nodeType === 1 && parts.length < 4 && e.tagName !== 'BODY'; e = e.parentElement) {
    let part = e.tagName.toLowerCase()
    if (e.id) part += `#${e.id}`
    else if (e.classList?.length) part += `.${[...e.classList][0]}`
    parts.unshift(part)
  }
  return parts.join(' > ')
}

/**
 * The bookkeeping and the scan, without touching any globals; the tests
 * drive it directly.
 */
export function createAudit({ lang = () => globalThis.document?.documentElement?.lang || 'en' } = {}) {
  const translated = new Set()
  const data = new Set()
  const wordsByLang = new Map()
  let pending = 0
  let lastActivity = Date.now()

  function noteTranslated(value) {
    if (typeof value === 'string') {
      const s = norm(value)
      if (LETTER.test(s)) translated.add(s)
    } else if (Array.isArray(value)) {
      // <i18n-t> renders a list: the message's own words are text vnodes
      // (or strings) in it, between the slots' content.
      for (const item of value) noteTranslated(item?.type === Text ? item.children : item)
    }
  }

  function noteData(value) {
    if (typeof value === 'string') {
      const s = norm(value)
      if (s.length > 1 && LETTER.test(s)) data.add(s)
    } else if (Array.isArray(value)) {
      for (const item of value) noteData(item)
    } else if (value && typeof value === 'object') {
      for (const item of Object.values(value)) noteData(item)
    }
  }

  function begin() {
    pending += 1
    lastActivity = Date.now()
    let ended = false
    return () => {
      if (ended) return
      ended = true
      pending -= 1
      lastActivity = Date.now()
    }
  }

  /** Milliseconds since the last request started or ended; 0 while one is open. */
  function quietFor() {
    return pending > 0 ? 0 : Date.now() - lastActivity
  }

  /** Route every successful JSON response's strings into `data`. */
  function watchFetch(win) {
    const original = win.fetch?.bind(win)
    if (!original) return
    win.fetch = async (...args) => {
      const end = begin()
      try {
        const res = await original(...args)
        const type = res.headers?.get?.('content-type') || ''
        if (res.ok && type.includes('json') && typeof res.clone === 'function') {
          res.clone().json().then(noteData, () => {}).finally(end)
        } else {
          end()
        }
        return res
      } catch (err) {
        end()
        throw err
      }
    }
  }

  function wordsFor(code) {
    if (!wordsByLang.has(code)) wordsByLang.set(code, localeWords(code))
    return wordsByLang.get(code)
  }

  /**
   * The platform text on screen that did not come through vue-i18n.
   * Each finding: { text, words, where, testid, attr? }.
   */
  function scan({ root = globalThis.document?.body, highlight = false } = {}) {
    const byLength = (a, b) => b.length - a.length
    const ctx = {
      translated: [...translated].sort(byLength),
      data: [...data].sort(byLength),
      corpus: [...data].join(GAP),
      words: wordsFor(lang()),
    }
    const { findings, report } = reporter(ctx, highlight)
    if (!root) return findings
    scanText(root, report)
    scanAttributes(root, report)
    const doc = root.ownerDocument || root
    if (doc.title && root === doc.body) report(null, doc.title, 'title')
    return findings
  }

  return { noteTranslated, noteData, watchFetch, quietFor, scan, clearHighlight, translated, data }
}

/**
 * Turn the check on for this page if it was asked for: note what vue-i18n
 * produces and what the API answers, and put `__dargleI18nAudit` on the
 * window. Returns the audit, or null when it is off.
 */
export function installI18nAudit(i18n, win = globalThis.window) {
  if (!win || !auditRequested(win.localStorage)) return null
  const audit = createAudit()
  i18n.global.setPostTranslationHandler((value, key) => {
    // A key with no message anywhere comes back as the key itself: that is
    // shown untranslated, not translated.
    if (!(value === key && !i18n.global.te(key, 'en'))) audit.noteTranslated(value)
    return value
  })
  audit.watchFetch(win)
  win.__dargleI18nAudit = audit
  return audit
}
