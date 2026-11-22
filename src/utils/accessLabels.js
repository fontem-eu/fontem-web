/**
 * Access levels, visibilities and where access comes from, in the reader's
 * language (2026-11-22).
 *
 * The three share dialogs (story, Studio project, dossier) showed the API's
 * values as they came ("viewer", "public_open") and English built in script
 * ("Shared directly"). The page check cannot open a dialog, which is how
 * they lasted. A value with no message is shown as the API named it.
 */
import { knows, say } from '../api/apiError.js'

function labelled(prefix, value) {
  const key = `${prefix}_${value}`
  return value && knows(key) ? say(key) : value
}

/** "viewer" → "Viewer", in the reader's language. */
export const levelLabel = (level) => labelled('access.level', level)

/** "public_open" → "Public", in the reader's language. */
export const visibilityLabel = (visibility) => labelled('access.visibility', visibility)

/** Where someone's access comes from: owning it, a direct share, an investigation. */
export function sourceLabel(source) {
  if (source === 'owner') return say('access.source_owner')
  if (source === 'direct') return say('access.source_direct')
  if (source?.startsWith('inherited:')) return say('access.source_investigation', { id: source.split(':')[1] })
  return source
}
