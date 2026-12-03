/**
 * The URL of a contract page.
 *
 * TED names every notice published before eForms twice: by its Official
 * Journal reference, "2019/S 200-484950", and by its publication number,
 * "484950-2019". The first carries a slash and a space, so no proxy on the
 * way passes it as one path segment, and 1.6M contracts are stored under
 * it. The second is what TED's own URLs use, and the API resolves it to
 * the same contract, so links are built from that.
 */

const OJ_S = /^(\d{4})\/S (\d{1,3})-(\d{6})$/

/** True for an Official Journal reference ("2019/S 200-484950"). */
export function isOjsReference(id) {
  return OJ_S.test(String(id ?? ''))
}

/** The id a contract URL carries: the publication number for an OJ S
 *  reference, any other id unchanged. */
export function contractUrlId(id) {
  const m = OJ_S.exec(String(id ?? ''))
  return m ? `${m[3]}-${m[1]}` : String(id)
}

/** The id a contract is reached by: its TED notice id, or — for a national
 *  register's contract (Portugal's BASE), which has none — its contract_key
 *  ("base-pt:11486932"). */
export function contractId(contract) {
  return contract?.ted_notice_id || contract?.contract_key || null
}

export function contractPath(id) {
  return `/contract/${encodeURIComponent(contractUrlId(id))}`
}
