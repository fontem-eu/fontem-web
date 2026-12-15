/**
 * What the site tells people about where their questions go.
 *
 * The assistant runs on Verda (Verda Cloud Oy, Finland) since 2026-12-15, the
 * owner's choice over Nebius. Verda serves the model from Germany, states that
 * it neither trains on nor stores what it is sent, and keeps it in memory for at
 * most two hours (docs.verda.com/inference, trust.verda.com/faq). The policy
 * says what actually happens, in every language, in both places a reader meets
 * it, and nothing Verda does not state.
 */
import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'

const dir = join(process.cwd(), 'src/locales')
const locales = readdirSync(dir).filter((f) => f.endsWith('.json')).map((f) => ({
  lang: f.replace('.json', ''),
  messages: JSON.parse(readFileSync(join(dir, f), 'utf8')),
}))

describe('where the assistant sends what you write', () => {
  it.each(locales.map((l) => [l.lang, l.messages]))('%s names the provider, in both places', (_lang, m) => {
    expect(m.privacy.ai_provider).toContain('Verda Cloud Oy')
    expect(m.privacy.ai_provider).not.toMatch(/Nebius/)
    // The stem: Finnish and Estonian inflect it ("Verdalle", "Verdale").
    expect(m.assist.processing_notice).toMatch(/Verda/)
    expect(m.provider_keys.builtin_note).toMatch(/Verda/)
  })

  it('says in English where it is processed, and what is kept', () => {
    const { privacy, assist } = locales.find((l) => l.lang === 'en').messages
    expect(privacy.ai_provider).toContain('in Germany')
    expect(privacy.ai_provider).toContain('does not store them')
    expect(privacy.ai_provider).toContain('at most two hours')
    expect(privacy.ai_provider).toContain('does not use them to train AI models')
    expect(assist.processing_notice).toContain('in Germany')
  })

  it('no longer promises an EU-based provider', () => {
    for (const { messages } of locales) {
      expect(messages.privacy.conversation_processing_is_performed_by_).toBeUndefined()
      expect(messages.assist.conversations_are_processed_by_an_eu_bas).toBeUndefined()
    }
  })

  it('is what the privacy page and the panel render', () => {
    expect(readFileSync('src/views/PrivacyView.vue', 'utf8')).toContain("$t('privacy.ai_provider')")
    expect(readFileSync('src/components/AssistPanel.vue', 'utf8')).toContain("$t('assist.processing_notice')")
  })
})
