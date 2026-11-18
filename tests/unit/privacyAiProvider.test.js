/**
 * What the site tells people about where their questions go.
 *
 * The assistant runs on a public Nebius Token Factory endpoint, whose region is
 * "Global": Nebius picks where each request runs and it can be outside the EU.
 * The policy used to say "EU-based AI providers", which reads as a promise about
 * location that nobody here can keep, so it says what actually happens, in every
 * language, in both places a reader meets it.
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
    expect(m.privacy.ai_provider).toContain('Nebius Token Factory')
    expect(m.privacy.ai_provider).toContain('Nebius B.V')
    // Not the literal name: Finnish inflects it ("Nebiukselle").
    expect(m.assist.processing_notice).toMatch(/Nebi/)
  })

  it('says in English that the region is not ours to choose, and what is kept', () => {
    const { privacy, assist } = locales.find((l) => l.lang === 'en').messages
    expect(privacy.ai_provider).toContain('we cannot choose the region')
    expect(privacy.ai_provider).toContain('outside the EU')
    expect(privacy.ai_provider).toContain('stored in Finland')
    expect(assist.processing_notice).toContain('outside the EU')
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
