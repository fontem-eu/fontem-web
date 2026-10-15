import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

import { describe, expect, it } from 'vitest'
import { createI18n } from 'vue-i18n'

/*
 * Every message in every locale goes through vue-i18n's message compiler,
 * as the app does when it first shows it. A message that does not compile
 * does not fall back to English: it throws, and the view that shows it
 * does not render at all. On 2026-10-15 the forgot-password page was blank
 * in production for exactly this: its placeholder "you@example.com" — "@"
 * starts a linked message in vue-i18n, so a literal one is written {'@'}.
 * The password-recovery e2e test caught it; this catches the next one
 * before it ships, in any language and on any page.
 */
const LOCALES = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..', 'src', 'locales')
const files = fs.readdirSync(LOCALES).filter((f) => f.endsWith('.json')).sort()

function flatten(obj, prefix = '') {
  const out = {}
  for (const [k, v] of Object.entries(obj)) {
    const key = prefix ? `${prefix}.${k}` : k
    if (v && typeof v === 'object' && !Array.isArray(v)) Object.assign(out, flatten(v, key))
    else out[key] = v
  }
  return out
}

describe('every locale message compiles', () => {
  it.each(files)('%s', (file) => {
    const locale = file.replace(/\.json$/, '')
    const messages = JSON.parse(fs.readFileSync(path.join(LOCALES, file), 'utf8'))
    const i18n = createI18n({
      legacy: false, locale, fallbackLocale: false, messages: { [locale]: messages },
      missingWarn: false, fallbackWarn: false, warnHtmlMessage: false,
    })
    const broken = []
    for (const [key, value] of Object.entries(flatten(messages))) {
      if (typeof value !== 'string') continue
      try {
        i18n.global.t(key)
      } catch (err) {
        broken.push(`${key} = ${JSON.stringify(value)} (${err.message})`)
      }
    }
    expect(broken).toEqual([])
  })
})

describe('an escaped "@" still reads as one', () => {
  it('shows the forgot-password placeholder as an address', () => {
    const messages = JSON.parse(fs.readFileSync(path.join(LOCALES, 'en.json'), 'utf8'))
    const i18n = createI18n({ legacy: false, locale: 'en', messages: { en: messages } })
    expect(i18n.global.t('forgot_password.you_example_com')).toBe('you@example.com')
    expect(i18n.global.t('user_profile.email_address')).toBe('you@example.com')
  })
})
