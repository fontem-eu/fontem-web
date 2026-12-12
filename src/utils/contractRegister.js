/**
 * The national registers a contract can come from besides TED, by the API's
 * `source`: Portugal's BASE and France's DECP. `tag` is the register's own
 * short name, shown as it is in every language; `texts` the i18n block that
 * names it (contract.<texts>.badge, .badge_hint, .heading, ...).
 */
const REGISTERS = {
  'base-pt': { tag: 'BASE', texts: 'base' },
  'decp-fr': { tag: 'DECP', texts: 'decp' },
}

/** The register a `source` names, or null (TED, or none). */
export function registerOf(source) {
  return REGISTERS[source] || null
}

/** The register a contract's page shows beside TED, or on its own: from
 *  `sources` (["ted", "decp-fr"]) when both publish it, else `source`. */
export function contractRegister(contract) {
  const source = (contract?.sources || []).find((s) => REGISTERS[s]) || contract?.source
  return registerOf(source)
}

/** Whether TED and a register both publish the contract. */
export function isRegisterPair(contract) {
  const sources = contract?.sources || []
  return sources.includes('ted') && sources.some((s) => REGISTERS[s])
}
