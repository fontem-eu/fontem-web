<script setup>
/**
 * What the registers and the notices say a company is, from fontem-api
 * GET /companies/:id/facts: every distinct value across the company's
 * records (GLEIF's, a national register's, the tender notices', a market's).
 *
 * - Identifiers: LEI (and former ones), register numbers with the register
 *   named, VAT, SEC CIK; each links to where it can be checked.
 * - Legal form (GLEIF's code named), jurisdiction, kind, status, LEI status,
 *   founding and striking-off dates.
 * - Activity code, share capital, size; addresses; other names.
 * - What its tender notices give: towns, regions, websites, e-mail domains,
 *   size, listing, owners' countries.
 *
 * A sole trader is a person: the API leaves out their street and postcodes.
 * A company none of this is known for shows nothing.
 */
import { computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { getCompanyFacts } from '../../api/entities.js'
import { useLang } from '../../composables/useLang.js'
import { alpha2Of } from '../../utils/countryCodes.js'

const props = defineProps({
  gmrId: { type: String, required: true },
})

const { t, locale } = useI18n()
const { lang: uiLang } = useLang()

const data = ref(null)
const open = ref({})
let ask = 0

/** Values shown before "and N more", per list. */
const PREVIEW = 8

async function load() {
  const mine = ++ask
  data.value = null
  open.value = {}
  try {
    const got = await getCompanyFacts(props.gmrId)
    if (mine === ask) data.value = got
  } catch {
    if (mine === ask) data.value = null
  }
}
watch(() => props.gmrId, load, { immediate: true })
watch(uiLang, load)

const enc = encodeURIComponent

function date(value) {
  if (!value) return ''
  try {
    return new Intl.DateTimeFormat(locale.value, { dateStyle: 'medium', timeZone: 'UTC' })
      .format(new Date(`${value}T00:00:00Z`))
  } catch {
    return value
  }
}
function money(amount, currency) {
  try {
    return new Intl.NumberFormat(locale.value, {
      style: 'currency', currency: currency || 'EUR', maximumFractionDigits: 2,
    }).format(amount)
  } catch {
    return `${amount} ${currency || ''}`.trim()
  }
}
/** A country's name from its ISO code (two or three letters), or a region's
 *  code ("US-DE") after its country's name. */
function place(code) {
  if (!code) return ''
  const [cc, sub] = String(code).split('-')
  const name = countryName(cc.length === 3 ? alpha2Of(cc) : cc) || cc
  return sub ? `${name} (${code})` : name
}
function countryName(a2) {
  if (!a2) return null
  try {
    return new Intl.DisplayNames([locale.value], { type: 'region' }).of(a2)
  } catch {
    return null
  }
}

const KINDS = new Set(['BRANCH', 'SOLE_PROPRIETOR', 'NATURAL_PERSON', 'RESIDENT_GOVERNMENT_ENTITY',
  'INTERNATIONAL_ORGANIZATION', 'FUND'])
const LEI_STATUSES = new Set(['ISSUED', 'LAPSED', 'RETIRED', 'DUPLICATE', 'ANNULLED', 'MERGED',
  'PENDING_TRANSFER', 'PENDING_ARCHIVAL'])
const SIZES = new Set(['PME', 'ETI', 'GE', 'micro', 'small', 'medium', 'sme', 'large'])
const kindLabel = (k) => (KINDS.has(k) ? t(`company_facts.kind_${k.toLowerCase()}`) : k)
const leiStatus = (s) => (LEI_STATUSES.has(s) ? t(`company_facts.lei_${s.toLowerCase()}`) : s)
const sizeLabel = (s) => (SIZES.has(s) ? t(`company_facts.size_${s.toLowerCase()}`) : s)

function legalFormText(f) {
  if (!f.name) return t('company_facts.legal_form_other')
  return f.abbr && f.abbr !== f.name ? `${f.name} (${f.abbr})` : f.name
}
function addressText(a) {
  const town = [a.postal_code, a.city].filter(Boolean).join(' ')
  return [a.street, town, a.region, place(a.country)].filter(Boolean).join(', ')
}
function statusText(active) {
  if (active.length > 1) return t('company_facts.status_mixed')
  return active[0] ? t('company_facts.active') : t('company_facts.inactive')
}

/** A link to check a value at its source. */
const leiUrl = (lei) => `https://search.gleif.org/#/record/${enc(lei)}`
const cikUrl = (cik) => `https://www.sec.gov/cgi-bin/browse-edgar?action=getcompany&CIK=${enc(cik)}`
function websiteUrl(site) {
  if (!site) return null
  return /^https?:\/\//i.test(site) ? site : `https://${site}`
}

/** A list as given, or none. */
const list = (v) => (Array.isArray(v) ? v : [])
/** A list's values to show, each its text (and link) as `fn` makes it. */
const shown = (values, fn = (v) => ({ text: v })) => list(values).map(fn)
const lei = (v) => ({ text: v, href: leiUrl(v) })
function registration(r) {
  const reg = r.register
  return {
    text: [r.number, reg && (reg.local_name || reg.name || reg.code)].filter(Boolean).join(' · '),
    title: reg?.local_organisation || reg?.organisation || undefined,
    href: websiteUrl(reg?.website),
  }
}
const row = (key, label, values, code = false) => ({ key, label, values, code })

/** The rows to show, in order, each with its values: only those with any. */
const rows = computed(() => {
  const f = data.value
  if (!f) return []
  const ids = f.identifiers ?? {}
  const legal = f.legal ?? {}
  const act = f.activity ?? {}
  return [
    row('lei', 'fund.lei', shown(ids.lei, lei), true),
    row('former_leis', 'company_facts.former_leis', shown(ids.former_leis, lei), true),
    row('registration', 'company_facts.registration', shown(ids.registrations, registration)),
    row('vat', 'company_facts.vat', shown(ids.vat), true),
    row('cik', 'company_facts.cik', shown(ids.cik, (v) => ({ text: v, href: cikUrl(v) })), true),
    row('legal_form', 'fund.legal_form', shown(legal.legal_forms, (v) => ({ text: legalFormText(v) }))),
    row('jurisdiction', 'fund.jurisdiction', shown(legal.jurisdictions, (v) => ({ text: place(v) }))),
    row('kind', 'company_facts.kind',
      shown(list(legal.kinds).filter((k) => k !== 'GENERAL'), (v) => ({ text: kindLabel(v) }))),
    row('status', 'company_facts.status',
      list(legal.active).length ? [{ text: statusText(legal.active) }] : []),
    row('struck_off', 'company_facts.struck_off', shown(legal.struck_off, (v) => ({ text: date(v) }))),
    row('lei_status', 'company_facts.lei_status', shown(legal.lei_status, (v) => ({ text: leiStatus(v) }))),
    row('founded', 'company_facts.founded', shown(legal.founded, (v) => ({ text: date(v) }))),
    row('activity_code', 'company_facts.activity_code', shown(act.codes), true),
    row('share_capital', 'company_facts.share_capital',
      shown(act.share_capital, (v) => ({ text: money(v.amount, v.currency) }))),
    row('size', 'company_facts.size', shown(act.size, (v) => ({ text: sizeLabel(v) }))),
    row('nuts', 'company_facts.nuts', shown(act.nuts), true),
    ...list(f.addresses).map((a, i) => row(`address-${i}`,
      a.kind === 'hq' ? 'fund.headquarters' : 'fund.address', [{ text: addressText(a) }])),
    row('names', 'fund.aliases', shown(f.names), true),
  ].filter((r) => r.values.length)
})

const notices = computed(() => {
  const n = data.value?.notices
  if (!n) return []
  const yesNo = n.listed == null ? [] : [{ text: n.listed ? t('company_facts.yes') : t('company_facts.no') }]
  return [
    row('notice-cities', 'company_facts.notice_cities', shown(n.cities), true),
    row('notice-postal_codes', 'company_facts.notice_postal_codes', shown(n.postal_codes), true),
    row('notice-nuts', 'company_facts.notice_nuts', shown(n.nuts), true),
    row('notice-websites', 'company_facts.notice_websites',
      shown(n.websites, (v) => ({ text: v, href: websiteUrl(v), nofollow: true })), true),
    row('notice-email_domains', 'company_facts.notice_email_domains', shown(n.email_domains), true),
    row('notice-sizes', 'company_facts.size', shown(n.sizes, (v) => ({ text: sizeLabel(v) }))),
    row('notice-listed', 'company_facts.notice_listed', yesNo),
    row('notice-owner_countries', 'company_facts.notice_owner_countries',
      shown(n.owner_countries, (v) => ({ text: place(v) }))),
  ].filter((r) => r.values.length)
})

const shownValues = (row) => (open.value[row.key] ? row.values : row.values.slice(0, PREVIEW))
/** The two lists: the registers' facts, then what the notices say. */
const groups = computed(() => [
  { id: 'registers', title: null, rows: rows.value },
  { id: 'notices', title: 'company_facts.notices', rows: notices.value },
].filter((g) => g.rows.length))
const toggle = (key) => { open.value = { ...open.value, [key]: !open.value[key] } }
const sources = computed(() => data.value?.sources || [])
</script>

<template>
  <section v-if="groups.length" class="cf" data-testid="company-facts">
    <template v-for="g in groups" :key="g.id">
      <h3 v-if="g.title" class="cf-sub">{{ $t(g.title) }}</h3>
      <dl class="cf-list" :data-testid="`company-facts-${g.id}`">
        <template v-for="r in g.rows" :key="r.key">
          <dt>{{ $t(r.label) }}</dt>
          <dd :data-testid="`company-fact-${r.key}`">
            <template v-for="(v, i) in shownValues(r)" :key="`${r.key}-${i}`">
              <a
                v-if="v.href"
                :href="v.href"
                :title="v.title"
                target="_blank"
                :rel="v.nofollow ? 'noopener noreferrer nofollow' : 'noopener noreferrer'"
                :translate="r.code ? 'no' : undefined"
              >{{ v.text }}</a>
              <span v-else :title="v.title" :translate="r.code ? 'no' : undefined">{{ v.text }}</span>
              <span v-if="i < shownValues(r).length - 1" class="cf-sep">; </span>
            </template>
            <button
              v-if="r.values.length > PREVIEW"
              type="button"
              class="cf-more"
              @click="toggle(r.key)"
            >{{ open[r.key] ? $t('company_facts.fewer') : $t('company_facts.more', { n: r.values.length - PREVIEW }) }}</button>
          </dd>
        </template>
      </dl>
    </template>

    <p class="cf-note">
      <span v-if="data.records > 1">{{ $t('company_facts.records', { n: data.records }) }}</span>
      <template v-if="sources.length">
        {{ $t('ownership.sources') }}
        <template v-for="(src, i) in sources" :key="src.url || src.name">
          <a v-if="src.url" :href="src.url" target="_blank" rel="noopener noreferrer">{{ src.name }}</a>
          <span v-else>{{ src.name }}</span><span v-if="i < sources.length - 1">; </span>
        </template>
      </template>
    </p>
  </section>
</template>

<style scoped>
.cf { margin: 0 0 1.25rem; }
.cf-list { display: grid; grid-template-columns: max-content 1fr; gap: 0.4rem 1.25rem; margin: 0 0 0.75rem; }
.cf-list dt { color: var(--muted); font-size: 0.85rem; }
.cf-list dd { margin: 0; overflow-wrap: anywhere; }
.cf-list a { color: var(--accent); }
.cf-sep { color: var(--muted); }
.cf-more { margin-left: 0.4rem; font: inherit; font-size: 0.8rem; border: 0; background: none; color: var(--accent); cursor: pointer; padding: 0; }
.cf-sub { font-size: 0.95rem; margin: 0.75rem 0 0.4rem; }
.cf-note { font-size: 0.78rem; color: var(--muted); margin: 0.25rem 0 0; }
.cf-note a { color: var(--accent); }
@media (max-width: 560px) { .cf-list { grid-template-columns: 1fr; gap: 0.1rem; } .cf-list dd { margin-bottom: 0.4rem; } }
</style>
