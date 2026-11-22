/**
 * Errors from our APIs, said in the reader's language (2026-11-22).
 *
 * The APIs answer an error with an English `detail`, and the pages showed it
 * as it came ("HTTP 403: {"detail":"trust_level<admin"}") in all 24
 * languages. An error's message is now, in this order:
 *
 *   1. `errors.code.<code>` (with `params`), when the server names the error;
 *   2. in English, the server's own `detail`, which is English already;
 *   3. the caller's `fallback` message, for an endpoint that knows better
 *      than the status what went wrong ("the link is invalid or expired");
 *   4. a message for the HTTP status (`errors.status.<status>`).
 *
 * `status`, `body`, `code`, `params` and `detail` stay on the error for code
 * that decides what to do from them: test `err.status === 404`, never the
 * message.
 *
 * Where no app has registered its i18n (unit tests, server-side rendering)
 * the message is what it always was: "HTTP <status>: <body>", or, for a
 * call that gives a `fallback`, the server's detail or the fallback's
 * English.
 */
import en from '../locales/en.json'

let translator = null

/** Say errors in this app's language from now on (main.js). */
export function setErrorTranslator(i18n) {
  translator = i18n?.global ?? null
}

function english(key) {
  const value = key?.split('.').reduce((node, part) => node?.[part], en)
  return typeof value === 'string' ? value : null
}

/** Whether there is a message for `key` (every locale has every key). */
export function knows(key) {
  return translator ? translator.te(key, 'en') : english(key) !== null
}

/** A message by key: translated, or its English where nothing translates. */
export function say(key, params = {}) {
  if (translator) return translator.t(key, params)
  return (english(key) || key).replace(/\{(\w+)\}/g, (_, name) => String(params[name] ?? `{${name}}`))
}

function parse(text) {
  try {
    return JSON.parse(text)
  } catch {
    return null
  }
}

function detailText(detail) {
  if (typeof detail === 'string') return detail.trim()
  return typeof detail?.message === 'string' ? detail.message.trim() : ''
}

/** The message for an error answer. See the module comment for the order. */
export function errorMessage(status, body, text = '', { fallback } = {}) {
  const detail = detailText(body?.detail)
  if (!translator) {
    if (fallback === undefined) return `HTTP ${status}: ${text}`
    return detail || english(fallback) || `HTTP ${status}`
  }
  const { t, te, locale } = translator
  // In English means everywhere: every locale has every key
  // (localeParity.test.js), and one still loading falls back to English.
  const has = (key) => Boolean(key) && te(key, 'en')
  const code = typeof body?.code === 'string' ? body.code : null
  if (code && has(`errors.code.${code}`)) return t(`errors.code.${code}`, body.params || {})
  if (detail && locale.value === 'en') return detail
  if (has(fallback)) return t(fallback)
  if (has(`errors.status.${status}`)) return t(`errors.status.${status}`)
  return t(status >= 500 ? 'errors.status.server' : 'errors.status.other', { status })
}

export class ApiError extends Error {
  /**
   * @param {number} status
   * @param {string} text  the response body as text
   * @param {{ method?: string, path?: string, fallback?: string|null }} [where]
   */
  constructor(status, text = '', { method, path, fallback } = {}) {
    const body = parse(text)
    super(errorMessage(status, body, text, { fallback }))
    this.name = 'ApiError'
    this.status = status
    this.body = body
    this.code = typeof body?.code === 'string' ? body.code : null
    this.params = body?.params ?? null
    this.detail = body?.detail ?? null
    if (method) this.method = method
    if (path) this.path = path
  }
}

async function bodyText(res) {
  if (typeof res.text === 'function') return res.text().catch(() => '')
  // A response-like object with only json(), as some callers' doubles are.
  if (typeof res.json === 'function') return res.json().then((b) => JSON.stringify(b), () => '')
  return ''
}

/** The ApiError for a response that is not ok; reads its body. */
export async function apiError(res, where = {}) {
  return new ApiError(res.status, await bodyText(res), where)
}
