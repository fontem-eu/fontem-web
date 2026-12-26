<script setup>
/**
 * One page per company, public body or investment fund: everything the
 * graph knows about it, one section after another, under one URL (the
 * owner's call, 2026-12-20).
 *
 * It replaced the tabbed shell (HomeView with the left-hand
 * DataViewSelector), where every tab was a URL of its own holding a sliver
 * of the entity — a search engine indexed a profile without its money, and
 * a reader had to know which tab to open. The old tab URLs redirect to the
 * section that took their place (/company/<id>/ownership → #ownership).
 *
 * Each section fetches its own data. The heavy ones (figures, map, graph,
 * discussions) mount when they come near the screen. A section with
 * nothing to say about this entity leaves the page and the section bar.
 */
import { computed, defineAsyncComponent, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { useI18n } from 'vue-i18n'
import { withLang } from '../api/_lang.js'
import { fetchFundamentals } from '../api/gmr.js'
import { getFund } from '../api/entities.js'
import { useLang } from '../composables/useLang.js'
import { alpha2Of } from '../utils/countryCodes.js'
import { fmtMoney } from '../utils/format.js'
import ProfileSection from '../components/profile/ProfileSection.vue'
import SectionNav from '../components/profile/SectionNav.vue'
import FinancialsSection from '../components/profile/FinancialsSection.vue'
import FilingsPanel from '../components/profile/FilingsPanel.vue'
import MarketPanel from '../components/profile/MarketPanel.vue'
import FundFacts from '../components/profile/FundFacts.vue'
import CompanyFacts from '../components/profile/CompanyFacts.vue'
import ProfilePanel from '../components/ProfilePanel.vue'
import OwnershipPanel from '../components/OwnershipPanel.vue'
import CapitalPanel from '../components/profile/CapitalPanel.vue'
import LobbyingPanel from '../components/profile/LobbyingPanel.vue'
import ContractsPanel from '../components/ContractsPanel.vue'
import AuthorityTwinContracts from '../components/AuthorityTwinContracts.vue'
import CohesionGrantsPanel from '../components/CohesionGrantsPanel.vue'
import WikidataPanel from '../components/WikidataPanel.vue'

// The heavy ones load with their section, not with the page.
const EntityNutsMap = defineAsyncComponent(() => import('../components/EntityNutsMap.vue'))
const GraphExplorer = defineAsyncComponent(() => import('../components/GraphExplorer.vue'))
const DiscussionsPanel = defineAsyncComponent(() => import('../components/discussions/DiscussionsPanel.vue'))

const route = useRoute()
const router = useRouter()
const { t, locale } = useI18n()
const { lang: uiLang } = useLang()

/** 'company' | 'authority' | 'fund': the route says which. */
const kind = computed(() => route.meta.entityKind || 'company')
const id = computed(() => route.params.gmr_id || route.params.authority_id || null)

const state = ref('loading') // 'loading' | 'ready' | 'notfound' | 'error'
const entity = ref(null)
const hasFinancials = ref(false)
// What the sections found, once they have looked (null: not yet).
const counts = ref({ filings: null, listings: null, venues: null, sanctions: null, capital: null, lobbying: null })
const linkCopied = ref(false)

const enc = encodeURIComponent

async function getOptional(path) {
  const res = await fetch(withLang(path))
  if (res.status === 404) return null
  if (!res.ok) throw new Error(`${res.status}`)
  return res.json()
}

/** Somewhere else is this entity's page: go there, on the same section. */
function moveTo(path) {
  router.replace({ path, hash: route.hash })
  return 'moved'
}

function figuresIn(fundamentals) {
  const years = fundamentals?.per_year || fundamentals?.annual_data || []
  return years.some((r) => r?.revenue != null || r?.net_income != null || r?.earnings != null)
    || fundamentals?.market_snapshot?.market_cap != null
}

async function loadCompany(gmrId) {
  const info = await getOptional(`/api/companies/${enc(gmrId)}`)
  // One public body with company records reads as the authority
  // (fontem/gitops#765): its page is the authority's.
  if (info?.authority_id) return moveTo(`/authority/${enc(info.authority_id)}`)
  if (!info?.company_name) {
    // A public body's or a fund's id under a company URL: a link from
    // before every kind had a page of its own (/c/<id> named them all).
    const body = await getOptional(`/api/authorities/${enc(gmrId)}`).catch(() => null)
    if (body?.authority_name) return moveTo(`/authority/${enc(gmrId)}`)
    const fund = await getFund(gmrId).catch(() => null)
    return fund?.name ? moveTo(`/fund/${enc(gmrId)}`) : 'notfound'
  }
  const fundamentals = await fetchFundamentals(gmrId).catch(() => null)
  hasFinancials.value = figuresIn(fundamentals)
  const base = {
    gmr_id: gmrId, company_name: info.company_name, ticker: gmrId,
    wikidata_qid: info.wikidata_qid || null, _entityType: 'company', profile: info,
  }
  entity.value = {
    kind: 'company', id: gmrId, name: info.company_name, country: info.country,
    contracts: info.contract_count || 0, value: info.total_contract_value_eur || 0,
    wikidataQid: info.wikidata_qid || null, companyId: gmrId, cohesionId: gmrId,
    data: hasFinancials.value ? { ...fundamentals, ...base, ticker: fundamentals.ticker || gmrId } : base,
  }
  return 'ready'
}

async function loadAuthority(authorityId) {
  const info = await getOptional(`/api/authorities/${enc(authorityId)}`)
  if (!info?.authority_name) return 'notfound'
  const asCompany = info.as_company || null
  entity.value = {
    kind: 'authority', id: authorityId, name: info.authority_name,
    nameOriginal: info.authority_name_original || null, country: info.country,
    contracts: info.contract_count || 0, spend: info.total_spend_eur || 0,
    wikidataQid: info.wikidata_qid || null, asCompany,
    // Its company records' filings, listings and owners are its own.
    companyId: asCompany?.gmr_id || null, cohesionId: asCompany?.gmr_id || null,
    data: {
      gmr_id: authorityId, company_name: info.authority_name,
      company_name_original: info.authority_name_original || null,
      wikidata_qid: info.wikidata_qid || null, contract_count: info.contract_count,
      as_company: asCompany, _entityType: 'authority', ticker: authorityId,
      country: info.country, total_spend_eur: info.total_spend_eur,
    },
  }
  return 'ready'
}

async function loadFund(gmrId) {
  const fund = await getFund(gmrId).catch((err) => {
    if (err?.status === 404) return null
    throw err
  })
  if (!fund?.name) return 'notfound'
  entity.value = {
    kind: 'fund', id: gmrId, name: fund.name, country: fund.country,
    wikidataQid: fund.wikidata_qid || null, companyId: gmrId, fund,
  }
  return 'ready'
}

let loadAsk = 0
async function load() {
  const mine = ++loadAsk
  state.value = 'loading'
  entity.value = null
  hasFinancials.value = false
  counts.value = { filings: null, listings: null, venues: null, sanctions: null, capital: null, lobbying: null }
  const loaders = { company: loadCompany, authority: loadAuthority, fund: loadFund }
  try {
    const outcome = await loaders[kind.value](id.value)
    if (mine !== loadAsk || outcome === 'moved') return
    state.value = outcome
    if (outcome === 'ready' && typeof document !== 'undefined') {
      document.title = `${entity.value.name} | Dargle`
    }
  } catch {
    if (mine === loadAsk) state.value = 'error'
  }
}

// ── Sections ────────────────────────────────────────────────────────

/** Shown until the section has looked; gone once it found nothing. */
const maybe = (n) => n === null || n > 0

const sections = computed(() => {
  const e = entity.value
  if (!e) return []
  const c = counts.value
  const market = c.listings === null ? null : c.listings + c.venues + c.sanctions
  return [
    { id: 'overview', label: t('entity_page.overview'), show: true },
    { id: 'financials', label: t('home.financials'), show: e.kind === 'company' && hasFinancials.value },
    { id: 'filings', label: t('entity_page.filings'), show: Boolean(e.companyId) && maybe(c.filings), count: c.filings },
    { id: 'markets', label: t('entity_page.markets'), show: Boolean(e.companyId) && maybe(market), count: c.listings || null },
    { id: 'ownership', label: t('home.ownership'), show: Boolean(e.companyId) },
    { id: 'capital', label: t('entity_page.capital'), show: Boolean(e.companyId) && maybe(c.capital) },
    { id: 'lobbying', label: t('entity_page.lobbying'), show: Boolean(e.companyId) && maybe(c.lobbying) },
    { id: 'contracts', label: t('entity_page.public_money'), show: e.kind !== 'fund', count: e.contracts || null },
    { id: 'map', label: t('home.business_map'), show: e.kind !== 'fund' },
    { id: 'connections', label: t('home.graph_explorer'), show: true },
    { id: 'discussions', label: t('home.discussions'), show: e.kind !== 'fund' },
  ].filter((s) => s.show)
})

const sectionRefs = {}
function setRef(key) {
  return (el) => { if (el) sectionRefs[key] = el }
}

function go(sectionId) {
  // Every lazy section above the target mounts first, so the jump lands
  // on the section and not on where it was before the others grew.
  for (const s of sections.value) {
    sectionRefs[s.id]?.reveal?.()
    if (s.id === sectionId) break
  }
  active.value = sectionId
  // A new hash scrolls by the router (scrollBehavior keeps the section clear
  // of the row of links); the same hash again scrolls here.
  if (route.hash !== `#${sectionId}`) router.replace({ hash: `#${sectionId}` })
  else nextTick(() => document.getElementById(sectionId)?.scrollIntoView({ behavior: 'smooth', block: 'start' }))
}

// A link to a section (/company/<id>#ownership) arrives before the page
// has its sections: go there once it does.
watch(state, (now) => {
  const target = route.hash?.slice(1)
  if (now === 'ready' && target) nextTick(() => go(target))
})

// The section being read, for the section bar: the last one whose top has
// passed a line a third of the way down the screen; at the top of the page,
// the first, however short. Worked out on scroll (once a frame), which no
// jump can skip past the way crossing events can.
const active = ref('overview')
function updateActive() {
  const list = sections.value
  if (!list.length || typeof window === 'undefined') return
  if (window.scrollY < 40) {
    active.value = list[0].id
    return
  }
  const line = window.innerHeight * 0.35
  let current = list[0].id
  for (const s of list) {
    const el = document.getElementById(s.id)
    if (el && el.getBoundingClientRect().top <= line) current = s.id
  }
  active.value = current
}
let frame = 0
function onScroll() {
  if (frame) return
  frame = requestAnimationFrame(() => { frame = 0; updateActive() })
}
onMounted(() => window.addEventListener('scroll', onScroll, { passive: true }))
onBeforeUnmount(() => {
  window.removeEventListener('scroll', onScroll)
  if (frame) cancelAnimationFrame(frame)
})
// Once the sections are on the page, and when one appears or goes.
watch([state, () => sections.value.map((s) => s.id).join()], ([now]) => {
  if (now === 'ready') nextTick(updateActive)
})

// ── Header ──────────────────────────────────────────────────────────

function countryName(code) {
  const a2 = code ? alpha2Of(code) : null
  if (!a2) return code || ''
  try {
    return new Intl.DisplayNames([locale.value], { type: 'region' }).of(a2) || code
  } catch {
    return code
  }
}

const n = (v) => Number(v || 0).toLocaleString(locale.value)

const headline = computed(() => {
  const e = entity.value
  if (!e) return []
  const out = []
  if (e.kind === 'company' && e.contracts) {
    out.push(t('entity_page.won_contracts', { n: n(e.contracts), value: fmtMoney(e.value) }))
  }
  if (e.kind === 'authority' && e.contracts) {
    out.push(t('entity_page.awarded_contracts', { n: n(e.contracts), value: fmtMoney(e.spend) }))
  }
  if (counts.value.filings) out.push(t('entity_page.filings_n', { n: n(counts.value.filings) }))
  if (counts.value.listings) out.push(t('entity_page.listings_n', { n: n(counts.value.listings) }))
  return out
})

function copyLink() {
  navigator.clipboard?.writeText(globalThis.location.href.split('#')[0]).then(() => {
    linkCopied.value = true
    setTimeout(() => { linkCopied.value = false }, 1800)
  })
}

watch([kind, id], () => { if (id.value) load() }, { immediate: true })
watch(uiLang, () => load())
</script>

<template>
  <main class="ep" data-testid="entity-profile">
    <p v-if="state === 'loading'" class="ep-msg" data-testid="entity-loading">{{ $t('app.loading') }}</p>
    <p v-else-if="state === 'notfound'" class="ep-msg" data-testid="entity-not-found">{{ $t('entity_page.not_found') }}</p>
    <p v-else-if="state === 'error'" class="ep-msg">
      {{ $t('entity_page.load_failed') }}
      <button type="button" class="ep-retry" @click="load">{{ $t('app.retry') }}</button>
    </p>

    <template v-else-if="entity">
      <header class="ep-head">
        <p class="ep-eyebrow">{{ $t(`entity_page.kind_${entity.kind}`) }}</p>
        <div class="ep-title-row">
          <h1
            class="ep-title"
            translate="no"
            data-testid="entity-title"
            :title="entity.nameOriginal ? $t('title_translation.name_hint', { original: entity.nameOriginal }) : undefined"
          >{{ entity.name }}</h1>
          <button
            type="button"
            class="ep-copy"
            data-testid="copy-link-btn"
            :aria-label="linkCopied ? $t('ticker_financials.link_copied') : $t('ticker_financials.copy_link')"
            @click="copyLink"
          >{{ linkCopied ? $t('ticker_financials.copied') : $t('ticker_financials.copy_link') }}</button>
        </div>
        <p class="ep-sub">
          <router-link v-if="entity.country" :to="`/country/${enc(entity.country)}`">{{ countryName(entity.country) }}</router-link>
          <template v-for="h in headline" :key="h"> · {{ h }}</template>
        </p>
        <p v-if="counts.sanctions" class="ep-sanctioned" data-testid="entity-sanctioned">
          <a href="#markets" @click.prevent="go('markets')">{{ $t('entity_page.on_sanctions_list') }}</a>
        </p>
      </header>

      <SectionNav :sections="sections" :active="active" @go="go" />

      <ProfileSection :ref="setRef('overview')" section-id="overview" :title="$t('entity_page.overview')">
        <template v-if="entity.kind === 'fund'">
          <FundFacts :fund="entity.fund" />
          <WikidataPanel v-if="entity.wikidataQid" :qid="entity.wikidataQid" />
        </template>
        <CompanyFacts v-if="entity.kind !== 'fund' && entity.companyId" :gmr-id="entity.companyId" />
        <ProfilePanel
          v-if="entity.kind !== 'fund'"
          :symbol="entity.id"
          :data="entity.data"
          :gmr-id="entity.id"
          :company-name="entity.name"
          :entity-kind="entity.kind"
          :show-header="false"
          :show-activity="false"
        />
      </ProfileSection>

      <ProfileSection
        v-if="sections.some((s) => s.id === 'financials')"
        :ref="setRef('financials')"
        section-id="financials"
        :title="$t('home.financials')"
        lazy
        :placeholder-rem="28"
      >
        <FinancialsSection :symbol="entity.id" />
      </ProfileSection>

      <ProfileSection
        v-if="sections.some((s) => s.id === 'filings')"
        :ref="setRef('filings')"
        section-id="filings"
        :title="$t('entity_page.filings')"
      >
        <FilingsPanel :gmr-id="entity.companyId" @count="(v) => (counts.filings = v)" />
      </ProfileSection>

      <ProfileSection
        v-if="sections.some((s) => s.id === 'markets')"
        :ref="setRef('markets')"
        section-id="markets"
        :title="$t('entity_page.markets')"
      >
        <MarketPanel :gmr-id="entity.companyId" @counts="(v) => Object.assign(counts, v)" />
      </ProfileSection>

      <ProfileSection
        v-if="entity.companyId"
        :ref="setRef('ownership')"
        section-id="ownership"
        :title="$t('home.ownership')"
      >
        <OwnershipPanel :gmr-id="entity.companyId" />
      </ProfileSection>

      <ProfileSection
        v-if="sections.some((s) => s.id === 'capital')"
        :ref="setRef('capital')"
        section-id="capital"
        :title="$t('entity_page.capital')"
      >
        <CapitalPanel :gmr-id="entity.companyId" @count="(v) => (counts.capital = v)" />
      </ProfileSection>

      <ProfileSection
        v-if="sections.some((s) => s.id === 'lobbying')"
        :ref="setRef('lobbying')"
        section-id="lobbying"
        :title="$t('entity_page.lobbying')"
      >
        <LobbyingPanel :gmr-id="entity.companyId" @count="(v) => (counts.lobbying = v)" />
      </ProfileSection>

      <ProfileSection
        v-if="entity.kind !== 'fund'"
        :ref="setRef('contracts')"
        section-id="contracts"
        :title="$t('entity_page.public_money')"
      >
        <AuthorityTwinContracts
          v-if="entity.asCompany"
          :authority-id="entity.id"
          :as-company="entity.asCompany"
          :bought-count="entity.contracts"
        />
        <ContractsPanel v-else :symbol="entity.id" :entity-kind="entity.kind" />
        <CohesionGrantsPanel v-if="entity.cohesionId" :gmr-id="entity.cohesionId" />
      </ProfileSection>

      <ProfileSection
        v-if="entity.kind !== 'fund'"
        :ref="setRef('map')"
        section-id="map"
        :title="$t('home.business_map')"
        lazy
        :placeholder-rem="26"
      >
        <EntityNutsMap :entity-id="entity.id" />
      </ProfileSection>

      <ProfileSection
        :ref="setRef('connections')"
        section-id="connections"
        :title="$t('home.graph_explorer')"
        lazy
        :placeholder-rem="32"
      >
        <GraphExplorer :entity-id="entity.id" />
      </ProfileSection>

      <ProfileSection
        v-if="entity.kind !== 'fund'"
        :ref="setRef('discussions')"
        section-id="discussions"
        :title="$t('home.discussions')"
        lazy
        :placeholder-rem="10"
      >
        <DiscussionsPanel :entity-type="entity.kind" :entity-id="entity.id" />
      </ProfileSection>
    </template>
  </main>
</template>

<style scoped>
.ep { max-width: 72rem; margin: 0 auto; padding: 1.25rem 1rem 4rem; }
.ep-msg { color: var(--muted); padding: 2rem 0; }
.ep-retry { margin-left: 0.5rem; font: inherit; border: 1px solid var(--border); border-radius: var(--radius); background: none; color: var(--text); cursor: pointer; }
.ep-head { margin: 0 0 0.75rem; }
.ep-eyebrow { text-transform: uppercase; letter-spacing: 0.08em; font-size: 0.72rem; color: var(--muted); margin: 0 0 0.2rem; }
.ep-title-row { display: flex; align-items: flex-start; justify-content: space-between; gap: 1rem; }
.ep-title { font-size: 1.65rem; line-height: 1.2; margin: 0; overflow-wrap: anywhere; }
.ep-copy {
  flex: 0 0 auto; font: inherit; font-size: 0.78rem; padding: 0.25rem 0.6rem; margin-top: 0.3rem;
  border: 1px solid var(--border); border-radius: var(--radius); background: none; color: var(--muted); cursor: pointer;
}
.ep-sub { margin: 0.4rem 0 0; color: var(--muted); font-size: 0.9rem; }
.ep-sub a { color: var(--accent); text-decoration: none; }
.ep-sanctioned {
  display: inline-block; margin: 0.6rem 0 0; padding: 0.2rem 0.65rem; border-radius: var(--radius-sm); font-size: 0.82rem;
  border: 1px solid color-mix(in srgb, var(--negative) 60%, transparent);
  background: color-mix(in srgb, var(--negative) 10%, transparent);
}
.ep-sanctioned a { color: var(--negative); text-decoration: none; font-weight: 600; }
</style>
