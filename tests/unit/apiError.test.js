import { describe, it, expect, afterEach } from 'vitest'
import { createI18n } from 'vue-i18n'
import { ApiError, apiError, errorMessage, say, setErrorTranslator } from '../../src/api/apiError.js'

/**
 * Errors from the APIs in the reader's language (src/api/apiError.js): a
 * named error by its code, English as the server said it, otherwise the
 * caller's own message or one for the status, and never the raw body.
 */
const messages = {
  en: {
    errors: {
      code: { moderator_required: 'Only moderators can do that.', too_soon: 'You can post again at {at}.' },
      status: { 403: 'You do not have permission to do that.', server: 'Something went wrong on our side.', other: 'The request failed (error {status}).' },
      verify_link_invalid: 'Verification link is invalid or expired.',
    },
  },
  de: {
    errors: {
      code: { moderator_required: 'Nur Moderatoren dürfen das.', too_soon: 'Du kannst um {at} wieder posten.' },
      status: { 403: 'Dafür fehlt dir die Berechtigung.', server: 'Bei uns ist etwas schiefgelaufen.', other: 'Die Anfrage ist fehlgeschlagen (Fehler {status}).' },
      verify_link_invalid: 'Der Bestätigungslink ist ungültig oder abgelaufen.',
    },
  },
}

function inLanguage(locale) {
  const i18n = createI18n({ legacy: false, locale, fallbackLocale: 'en', messages })
  setErrorTranslator(i18n)
  return i18n
}

const body = (o) => JSON.stringify(o)

describe('an error from the API', () => {
  afterEach(() => setErrorTranslator(null))

  it('is said by its code in the reader\'s language, with its params', () => {
    inLanguage('de')
    expect(new ApiError(403, body({ detail: 'Moderator role required', code: 'moderator_required' })).message)
      .toBe('Nur Moderatoren dürfen das.')
    expect(new ApiError(429, body({ detail: 'x', code: 'too_soon', params: { at: '14:20' } })).message)
      .toBe('Du kannst um 14:20 wieder posten.')
  })

  it('in English, is the server\'s own words when it has no code', () => {
    inLanguage('en')
    expect(new ApiError(403, body({ detail: 'trust_level<admin' })).message).toBe('trust_level<admin')
  })

  it('in another language, is never the server\'s English', () => {
    inLanguage('de')
    expect(new ApiError(403, body({ detail: 'trust_level<admin' })).message).toBe('Dafür fehlt dir die Berechtigung.')
    expect(new ApiError(502, 'bad gateway').message).toBe('Bei uns ist etwas schiefgelaufen.')
    expect(new ApiError(418, '').message).toBe('Die Anfrage ist fehlgeschlagen (Fehler 418).')
  })

  it('an unknown code is said by its status', () => {
    inLanguage('de')
    expect(new ApiError(403, body({ detail: 'x', code: 'not_a_known_code' })).message).toBe('Dafür fehlt dir die Berechtigung.')
  })

  it('a caller\'s own message comes before the status\'s', () => {
    inLanguage('de')
    expect(errorMessage(400, { detail: 'Invalid or expired token' }, '', { fallback: 'errors.verify_link_invalid' }))
      .toBe('Der Bestätigungslink ist ungültig oder abgelaufen.')
  })

  it('keeps what code decides by: status, body, code, detail', async () => {
    inLanguage('de')
    const err = await apiError(new Response(body({ detail: { reason: 'turn_running' } }), { status: 409 }), { method: 'POST', path: '/x' })
    expect(err).toBeInstanceOf(ApiError)
    expect(err).toMatchObject({ status: 409, body: { detail: { reason: 'turn_running' } }, detail: { reason: 'turn_running' }, code: null, method: 'POST', path: '/x' })
  })

  it('where no app translates, reads as it always did', () => {
    expect(new ApiError(404, 'Not Found').message).toBe('HTTP 404: Not Found')
    expect(new ApiError(400, body({ detail: 'Custom' }), { fallback: 'errors.verify_link_invalid' }).message).toBe('Custom')
    expect(new ApiError(400, '', { fallback: 'errors.verify_link_invalid' }).message).toBe('Verification link is invalid or expired.')
    expect(new ApiError(500, '', { fallback: null }).message).toBe('HTTP 500')
    expect(new ApiError(409, body({ detail: { message: 'Busy' } }), { fallback: null }).message).toBe('Busy')
  })

  it('say() is the message, or its English where nothing translates', () => {
    expect(say('errors.status.other', { status: 418 })).toBe('The request failed (error 418).')
    inLanguage('de')
    expect(say('errors.status.other', { status: 418 })).toBe('Die Anfrage ist fehlgeschlagen (Fehler 418).')
  })
})
