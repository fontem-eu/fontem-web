/**
 * The page of an entity the API names as a party ({kind, id}): a person's,
 * a public body's, an investment fund's or a company's. One place, so a
 * kind that gains a page (funds did, 2026-12-20) gains it everywhere.
 */
const PREFIX = {
  person: '/person/',
  authority: '/authority/',
  fund: '/fund/',
  company: '/company/',
}

export function entityPath(party) {
  if (!party?.id) return null
  return `${PREFIX[party.kind] || PREFIX.company}${encodeURIComponent(party.id)}`
}
