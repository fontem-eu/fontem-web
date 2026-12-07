/**
 * A supplier the cleaning stage withheld (`suppliers_withheld[]`): the
 * notice's supplier name field held no company name, so no company was
 * minted. eForms notices can still carry the name the buyer wrote for the
 * winning bid itself (the tendering-party name, `declared_name`): CP's
 * train award names "Preencher" as the organisation, the form's untouched
 * default, and the three builders behind the bid only there.
 *
 * That text is the buyer's own words, not an identified company: it is
 * shown quoted, never linked. It adds something only when it says more
 * than the name field did, so a blank one, or one that reads the same as
 * `name_raw` once case, accents and spacing are folded, gives null.
 */
import { foldText } from './foldText.js'

export function declaredName(withheld) {
  const raw = withheld?.declared_name
  const name = typeof raw === 'string' ? raw.trim() : ''
  if (!name) return null
  return foldText(name) === foldText(withheld.name_raw) ? null : name
}
