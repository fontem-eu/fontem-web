import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

import { describe, expect, it } from 'vitest'

const LOCALES = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..', 'src', 'locales')

const read = (name) => JSON.parse(fs.readFileSync(path.join(LOCALES, name), 'utf8'))

function flatten(obj, prefix = '') {
  const out = {}
  for (const [k, v] of Object.entries(obj)) {
    const key = prefix ? `${prefix}.${k}` : k
    if (v && typeof v === 'object' && !Array.isArray(v)) Object.assign(out, flatten(v, key))
    else out[key] = v
  }
  return out
}

const others = fs.readdirSync(LOCALES).filter((f) => f.endsWith('.json') && f !== 'en.json')
const en = flatten(read('en.json'))

describe('locale parity', () => {
  // The platform ships 24 EU languages. A key added to en.json and nowhere
  // else does not fail loudly — vue-i18n falls back to English — so the UI
  // silently goes half-translated and nobody notices until a speaker of
  // that language looks at it. That is exactly how the Help page, the MCP
  // token card and the provider-key card ended up untranslated.
  it('ships 23 locales besides English', () => {
    expect(others).toHaveLength(23)
  })

  it.each(others)('%s has every key en.json has, and no others', (file) => {
    const loc = flatten(read(file))
    const missing = Object.keys(en).filter((k) => !(k in loc))
    const extra = Object.keys(loc).filter((k) => !(k in en))
    expect({ missing, extra }).toEqual({ missing: [], extra: [] })
  })

  it.each(others)('%s preserves every interpolation placeholder', (file) => {
    // A dropped {date} or a translated {n} does not throw — vue-i18n just
    // renders the braces literally, so the user sees "added {date}".
    const loc = flatten(read(file))
    const names = (s) => [...String(s).matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort()
    const drift = Object.keys(en)
      .filter((k) => k in loc)
      .map((k) => ({ key: k, en: names(en[k]), loc: names(loc[k]) }))
      .filter((r) => r.en.join() !== r.loc.join())
    expect(drift).toEqual([])
  })

  it.each(others)('%s is not a verbatim copy of English', (file) => {
    // Some values legitimately match — brand names, "Claude Code", "{n} min".
    // A locale that matches on most of its long strings has not been
    // translated at all, which a key-parity check alone would call fine.
    const loc = flatten(read(file))
    const long = Object.keys(en).filter((k) => typeof en[k] === 'string' && en[k].length > 40)
    const identical = long.filter((k) => loc[k] === en[k])
    expect(identical.length / long.length).toBeLessThan(0.2)
  })

  // The same check, a key at a time. A whole section can be left in English
  // and still pass the one above: on 2026-11-22 the review screens were
  // English in 19 languages and the authority page in all 23. A value that
  // reads exactly as in English in at least half the other locales was not
  // translated, unless it is the same in every language: a name, an acronym,
  // a unit, a format. A word that happens to match in a few languages
  // ("Region" in German, "Partner" in Dutch) stays under the bar.
  const SAME_EVERYWHERE = new Set([
    // Names of sources, products and the brand.
    'app.esef', 'app.gleif', 'app.ted', 'app_footer.sparql', 'data_quality.sec_edgar',
    'data_quality.ted_tenders_electronic_daily', 'data_quality_hub.us_edgar', 'data_quality_hub.eu_esef',
    'help.claude_desktop', 'help.claude_code', 'help.chatgpt', 'privacy.kohesio',
    'wordmark.name', 'atlas.atlas', 'nav.atlas', 'pocket_button.pocket', 'atlas.pocket_name',
    'atlas.pocket_name_year', 'theme_scaffold.doc_title', 'ownership.via_gleif',
    // The brand line stays in English in every language, and the titles that carry it.
    'wordmark.tagline', 'meta.title.home', 'meta.title.sparql',
    // Formats, protocols, identifiers.
    'person.from_to',
    'contracts.cpv', 'graph_explorer.json', 'graph_explorer.png', 'graph_explorer.svg', 'company_capital.pdf',
    'company_facts.cik',
    'triples_d_q.virtuoso_sparql_url', 'user_profile.link_url',
    'user_profile.email_address', 'etl_runs_d_q.cronjob',
    'market.isin', 'fund.lei', 'legal_act.celex',
    // Units, ratios and terms of the trade written the same way across the EU.
    'admin.ai_ms', 'admin.ai_minutes', 'article_quality.minutes', 'atlas_legend.log',
    'valuation_panel.ev_ebitda', 'valuation_panel.ev_ebit', 'valuation_panel.ev_fcf',
    'summary_panel.beta', 'ticker_financials.beta', 'cashflow_panel.capex', 'connectedness_d_q.min',
    'overview_d_q.field_lei', 'ticker_financials.eps', 'ticker_financials.roe', 'source_health.dlq_pct',
    'countries.km2', 'market.ticker',
    // Words most EU languages share.
    'lobbyist.interest_values.sport', 'country.partner',
    'discussions.category.spam', 'discussions.report_reasons.spam',
  ])
  const locales = Object.fromEntries(others.map((f) => [f, flatten(read(f))]))

  it('no value is left in English across the languages', () => {
    const untranslated = Object.keys(en).filter((k) => {
      if (SAME_EVERYWHERE.has(k) || typeof en[k] !== 'string' || !/\p{L}{2}/u.test(en[k])) return false
      const same = others.filter((f) => locales[f][k] === en[k]).length
      return same >= others.length / 2
    })
    expect(untranslated).toEqual([])
  })

  it('every key said to be the same everywhere exists', () => {
    expect([...SAME_EVERYWHERE].filter((k) => !(k in en))).toEqual([])
  })
})
