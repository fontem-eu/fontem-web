/**
 * A briefing's name in the reader's language.
 *
 * Briefings are named in the database by whoever made them, so the name
 * comes in one language: a Portuguese reader saw "Public investment" over
 * every card (2026-12-05). The briefings the platform itself seeds every
 * visitor with have their names in the locales (briefing_names.<slug>,
 * hyphens as underscores); any other briefing keeps the name it was given.
 *
 * @param {{ t: Function, te: Function }} i18n  from useI18n()
 * @param {string} slug
 * @param {string} name  the stored name
 */
export function briefingName({ t, te }, slug, name) {
  const key = `briefing_names.${String(slug || '').replaceAll('-', '_')}`
  return slug && te(key) ? t(key) : (name || slug || '')
}
