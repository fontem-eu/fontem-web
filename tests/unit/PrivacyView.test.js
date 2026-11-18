/**
 * PrivacyView — what it promises about the assistant has to match what the
 * platform keeps: deleting an account does not delete the record of what the
 * assistant was asked, and the page may not say that it does.
 */
import { describe, it, expect } from 'vitest'
import { mount } from '@vue/test-utils'
import { makeTestI18n } from './helpers/i18n.js'
import PrivacyView from '../../src/views/PrivacyView.vue'

const page = () => mount(PrivacyView, {
  global: { plugins: [makeTestI18n()], stubs: { RouterLink: { template: '<a><slot /></a>' } } },
}).text()

describe('PrivacyView — the record of the assistant', () => {
  it('says that administrators read what is asked, and for how long it is kept', () => {
    const text = page()
    expect(text).toContain('administrators can read everything put to the assistant')
    expect(text).toContain('kept for 12 months')
  })

  it('makes the exception where it says an account can be deleted with all its data', () => {
    const text = page()
    const deletion = text.indexOf('You can delete your account and all associated data')
    expect(deletion).toBeGreaterThan(-1)
    expect(text.indexOf('The only exception is the record of exchanges', deletion)).toBeGreaterThan(deletion)
  })
})
