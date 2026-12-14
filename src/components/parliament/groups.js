/**
 * The European Parliament's political groups, as the site colours them.
 *
 * The colour is each group's own, dulled to sit on the page. It only helps
 * the eye: the group's name is always written beside it. A group not listed
 * here (a new one after an election) gets the neutral colour.
 */
const COLOURS = {
  PPE: '#3a78b5',
  'PPE-DE': '#3a78b5',
  'S&D': '#c8323c',
  PfE: '#2b3f73',
  ID: '#2b3f73',
  ECR: '#3b8fa8',
  Renew: '#c99a1d',
  'Verts/ALE': '#4a9a4f',
  'The Left': '#8c2f45',
  'GUE/NGL': '#8c2f45',
  ESN: '#6d6257',
  EFDD: '#4aa3a3',
  NI: '#85888c',
}
const NEUTRAL = '#85888c'

export const groupColour = (code) => COLOURS[code] || NEUTRAL

/** "Fabienne Keller" → "FK": first and last word's initials. */
export function initialsOf(name) {
  const words = String(name || '').split(/\s+/).filter(Boolean)
  if (!words.length) return '?'
  const last = words.length > 1 ? words.at(-1)[0] : ''
  return (words[0][0] + last).toLocaleUpperCase()
}

/** '2026-11-25' → '25 Nov 2026', never the American order. */
export function dayLabel(iso, locale) {
  if (!iso) return ''
  const d = new Date(`${String(iso).slice(0, 10)}T12:00:00Z`)
  if (Number.isNaN(d.getTime())) return String(iso)
  return d.toLocaleDateString(locale === 'en' ? 'en-GB' : locale, {
    day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC',
  })
}
