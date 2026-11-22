import { describe, it, expect, afterEach } from 'vitest'
import { createI18n } from 'vue-i18n'
import { setErrorTranslator } from '../../src/api/apiError.js'
import { levelLabel, sourceLabel, visibilityLabel } from '../../src/utils/accessLabels.js'
import { roleLabel } from '../../src/utils/investigationRole.js'
import en from '../../src/locales/en.json'
import de from '../../src/locales/de.json'

/**
 * The share dialogs' levels, visibilities and access sources, and an
 * investigation member's role, in the reader's language (src/utils/
 * accessLabels.js). They showed the API's raw values and English built in
 * script, in every language.
 */
describe('access labels', () => {
  afterEach(() => setErrorTranslator(null))

  it('says a level, a visibility and a source in English where nothing translates', () => {
    expect(levelLabel('viewer')).toBe('Viewer')
    expect(visibilityLabel('public_open')).toBe('Public')
    expect(sourceLabel('direct')).toBe('Shared directly')
    expect(sourceLabel('inherited:Lisbon metro')).toBe('Investigation Lisbon metro')
    expect(roleLabel({ role: 'contributor' })).toBe('Contributor')
  })

  it('says them in the reader\'s language', () => {
    const i18n = createI18n({ legacy: false, locale: 'de', fallbackLocale: 'en', messages: { en, de } })
    setErrorTranslator(i18n)
    expect(levelLabel('editor')).toBe(de.access.level_editor)
    expect(sourceLabel('owner')).toBe(de.access.source_owner)
    expect(roleLabel(null)).toBe(de.investigations.role_viewer)
  })

  it('shows a value it has no message for as the API named it', () => {
    expect(levelLabel('auditor')).toBe('auditor')
    expect(visibilityLabel(undefined)).toBeUndefined()
    expect(sourceLabel('elsewhere')).toBe('elsewhere')
  })
})
