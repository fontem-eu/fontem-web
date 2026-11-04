/** A signed-in user at today's spending cap, rather than a visitor's spent
 *  allowance: signing in is no way out of this one. */
export function isSpendCap(e) {
  return e?.status === 429 && (e?.body?.detail ?? e?.detail)?.reason === 'spend_cap'
}

/** What to tell someone whose action on an answer was refused. */
export function answerRefusal(e, t, locale) {
  const detail = e?.body?.detail ?? e?.detail
  if (e?.status === 422 && detail?.message) return t('answers.refused', { reason: detail.message })
  if (isSpendCap(e)) return t('ask.spend_cap', { date: allowanceDate(detail?.reset_at, locale) })
  if (e?.status === 429) return t('ask.allowance_spent', { date: allowanceDate(detail?.reset_at, locale) })
  if (e?.status === 503) return t('answers.check_unavailable')
  return typeof detail === 'string' ? detail : t('answers.action_failed')
}

/** When a spent allowance comes back, as a date: `resetAt` is in seconds. */
export function allowanceDate(resetAt, locale) {
  if (!resetAt) return ''
  return new Date(resetAt * 1000).toLocaleDateString(locale, { month: 'long', day: 'numeric' })
}
