import { describe, it, expect, vi } from 'vitest'
import { mount, flushPromises } from '@vue/test-utils'
import { createI18n } from 'vue-i18n'
import { makeTestI18n } from './helpers/i18n.js'

vi.mock('../../src/api/session.js', () => ({ forgotPassword: vi.fn().mockResolvedValue(undefined) }))

import ForgotPasswordView from '../../src/views/ForgotPasswordView.vue'

const locales = import.meta.glob('../../src/locales/*.json', { eager: true, import: 'default' })

async function submitted(i18n = makeTestI18n()) {
  const w = mount(ForgotPasswordView, { global: { plugins: [i18n] } })
  await w.find('[data-testid="forgot-email"]').setValue('someone@example.com')
  await w.find('form').trigger('submit')
  await flushPromises()
  return w
}

describe('ForgotPasswordView — the reset-limit hint', () => {
  it('is not shown before anything was asked for', () => {
    const w = mount(ForgotPasswordView, { global: { plugins: [makeTestI18n()] } })
    expect(w.find('[data-testid="forgot-limit-hint"]').exists()).toBe(false)
  })

  it('follows the confirmation, with the support address as a mail link', async () => {
    const w = await submitted()
    expect(w.find('[data-testid="forgot-confirmation"]').exists()).toBe(true)
    const hint = w.find('[data-testid="forgot-limit-hint"]')
    expect(hint.text()).toContain('spam')
    expect(hint.text()).toContain('24 hours')
    const link = hint.find('a')
    expect(link.attributes('href')).toBe('mailto:team@dargle.eu')
    expect(link.text()).toBe('team@dargle.eu')
  })

  it('renders in every locale, with the address in place', async () => {
    for (const [path, messages] of Object.entries(locales)) {
      const locale = path.match(/([a-z]{2})\.json$/)[1]
      const hint = messages.forgot_password.nothing_arrived_hint
      // The address is a slot, never literal text: "@" is link syntax in vue-i18n.
      expect(hint, locale).not.toContain('@')
      expect(hint.match(/\{email\}/g), locale).toHaveLength(1)
      const i18n = createI18n({ legacy: false, locale, messages: { [locale]: messages } })
      const w = await submitted(i18n)
      const text = w.find('[data-testid="forgot-limit-hint"]').text()
      expect(text, locale).toContain('team@dargle.eu')
      expect(text, locale).not.toContain('{email}')
    }
  })
})
