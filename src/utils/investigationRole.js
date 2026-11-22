/**
 * Investigation membership roles: viewer < contributor < admin < owner.
 * A single linear role replaces the old capability-flag grid.
 */
import { say } from '../api/apiError.js'

export const ROLES = ['viewer', 'contributor', 'admin', 'owner']
export const ROLE_RANK = { viewer: 0, contributor: 1, admin: 2, owner: 3 }

/** Short display label for a membership's role, in the reader's language. */
export function roleLabel(membership) {
  const role = ROLES.includes(membership?.role) ? membership.role : 'viewer'
  return say(`investigations.role_${role}`)
}

/** True if the membership's role is at or above `min`. */
export function roleAtLeast(membership, min) {
  return (ROLE_RANK[membership?.role] ?? -1) >= ROLE_RANK[min]
}

/** Can this member add/edit stories + viz in the investigation (contributor+). */
export function canContribute(membership) {
  return roleAtLeast(membership, 'contributor')
}
