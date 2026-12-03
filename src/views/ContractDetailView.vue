<script setup>
import { ref, onMounted, computed, watch } from 'vue'
import { useRoute } from 'vue-router'
import { useI18n } from 'vue-i18n'
import { useBack } from '../composables/useBack.js'
import ThemeToggle from '../components/ThemeToggle.vue'
import { fmtEur, fmtMoney } from '../utils/format.js'
import { tedNoticeUrl } from '../utils/tedUrl.js'
import { contractId, contractPath } from '../utils/contractPath.js'
import { withLang } from '../api/_lang.js'
import { useLang } from '../composables/useLang.js'
import DiscussionsPanel from '../components/discussions/DiscussionsPanel.vue'

const route = useRoute()
const { t, te } = useI18n()

// On hover, the name the buyer published, when it is shown in translation.
const buyerHint = computed(() => {
  const original = contract.value?.authority?.name_original
  return original ? t('title_translation.name_hint', { original }) : undefined
})

// Back means back. Readers reach a contract from the feed, a briefing,
// a search or a shared link, and this used to send every one of them to
// /spending. When there is somewhere to return to we pop the history
// entry; when there is not — a shared link opened cold — /spending is
// still the honest destination, so it stays as the fallback.
const { goBack, cameFromApp } = useBack('/spending')

/**
 * Plain left-click goes back; anything the reader meant for a new tab
 * or window is left to the browser, which is why this stays an <a> with
 * a real href rather than becoming a button.
 */
function onBackClick(event) {
  if (event.defaultPrevented) return
  if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return
  event.preventDefault()
  goBack()
}

const noticeId = computed(() => route.params.noticeId)
const state = ref('loading')
const contract = ref(null)

// Which load is current. A reader who follows one contract to another before
// the first answers must not have the slower, older answer painted over the
// newer one.
let latestLoad = 0

async function load() {
  const mine = ++latestLoad
  state.value = 'loading'
  contract.value = null
  try {
    // With the reader's language: the title comes back translated where a
    // machine translation exists, with the original as title_original.
    const res = await fetch(withLang(`/api/contracts/${encodeURIComponent(noticeId.value)}`))
    if (mine !== latestLoad) return
    if (res.status === 404) { state.value = 'notfound'; return }
    if (!res.ok) { state.value = 'error'; return }
    const body = await res.json()
    if (mine !== latestLoad) return
    contract.value = body
    state.value = 'ready'
  } catch {
    if (mine === latestLoad) state.value = 'error'
  }
}

onMounted(load)
// The view is reused when one contract links to another (only the kept-alive
// feeds are re-created per path; see viewKey), so a new notice id reloads.
watch(noticeId, (next, previous) => { if (next !== previous) load() })
const { lang: uiLang } = useLang()
watch(uiLang, () => load())

const integrity = computed(() => contract.value?.integrity || {})
// The investigative red flags, in display order with human labels.
const flags = computed(() => {
  const i = integrity.value
  return [
    { key: 'is_single_bidder', label: 'contract_detail.single_bidder', on: i.is_single_bidder,
      hint: 'contract_detail.single_bidder_hint' },
    { key: 'is_non_open', label: 'contract_detail.non_open_procedure', on: i.is_non_open,
      hint: 'contract_detail.non_open_hint' },
    { key: 'is_no_call', label: 'contract_detail.no_call_for_bids', on: i.is_no_call,
      hint: 'contract_detail.no_call_hint' },
    { key: 'is_price_only', label: 'contract_detail.lowest_price_only', on: i.is_price_only,
      hint: 'contract_detail.price_only_hint' },
  ].filter((f) => f.on !== undefined && f.on !== null)
})
const redFlagCount = computed(() => integrity.value.integrity_red_flags ?? 0)

// TED's codes are not words: "meat" is "most economically advantageous
// tender", and it read as a joke on the page. An unknown code stays visible
// rather than vanishing.
const AWARD_LABELS = { meat: 'contract_detail.award_meat', price: 'contract_detail.award_price' }
const PROCEDURE_LABELS = {
  open: 'contract_detail.procedure_open',
  restricted: 'contract_detail.procedure_restricted',
  'neg-w-call': 'contract_detail.procedure_neg_w_call',
  'neg-wo-call': 'contract_detail.procedure_neg_wo_call',
  'comp-dial': 'contract_detail.procedure_comp_dial',
  innovation: 'contract_detail.procedure_innovation',
  'oth-single': 'contract_detail.procedure_oth_single',
  'oth-mult': 'contract_detail.procedure_oth_mult',
  unpublished: 'contract_detail.procedure_unpublished',
}
const codeLabel = (labels, code) => {
  if (!code) return t('contract_detail.not_stated')
  return labels[code] ? t(labels[code]) : code
}
const awardLabel = computed(() => codeLabel(AWARD_LABELS, integrity.value.award_criterion_type))
const procedureLabel = computed(() => codeLabel(PROCEDURE_LABELS, integrity.value.procedure_type))
const euFundedLabel = computed(() => {
  const funded = integrity.value.eu_funded
  if (funded === true) return t('contract_detail.yes')
  if (funded === false) return t('contract_detail.no')
  return t('contract_detail.not_stated')
})

// The suppliers the notice named that the cleaning stage refused to
// mint a company for: the name field held a sentence, a web address, a
// placeholder (data-backlog Part 5, C2). Such a contract has no
// contractor to link, and an empty cell read as if the page had lost
// it. When these are the only trace of a supplier, the honest label is
// "not disclosed in the notice", with the published text kept as a
// pointer to where the real award lives.
const withheld = computed(() => (
  Array.isArray(contract.value?.suppliers_withheld)
    ? contract.value.suppliers_withheld.filter((w) => w && w.name_raw)
    : []
))
const supplierNotDisclosed = computed(
  () => !contract.value?.contractor && withheld.value.length > 0,
)
// One short explanation per cleaning rule id (`it.notice_text_in_
// supplier_name` -> contract.withheld_reason.it_notice_text_in_supplier
// _name). A rule this build has no words for still gets a truthful
// generic line rather than a raw id or a blank.
function withheldReason(reason) {
  const key = `contract.withheld_reason.${String(reason || '').replace(/\./g, '_')}`
  return te(key) ? t(key) : t('contract.withheld_reason.unknown')
}
// The framework agreement this award belongs to. The key behind it is
// eForms OPT-100 (efac:SettledContract/cac:NoticeDocumentReference/cbc:ID),
// which the framework-establishing notice and every call-off under it
// carry identically — a grouping key, not a pointer. ~80% of the time it
// names a call for competition, which this platform does not ingest, so
// the sibling list is other awards we happen to hold under the same key
// and nothing in the data ranks them. Every field may be missing on its
// own, so each is guarded separately and the panel degrades to nothing.
const framework = computed(() => contract.value?.framework || null)
// Capacity terms of the agreement, in display order. The value is
// pre-formatted here so the template does not have to fork per term.
const frameworkTerms = computed(() => {
  const f = framework.value
  if (!f) return []
  return [
    { key: 'max-value', label: 'contract.framework.max_value',
      value: f.max_value_eur != null ? fmtEur(f.max_value_eur) : null },
    { key: 'reestimated-value', label: 'contract.framework.reestimated_value',
      value: f.reestimated_value_eur != null ? fmtEur(f.reestimated_value_eur) : null },
    { key: 'duration', label: 'contract.framework.duration_months',
      value: f.duration_months != null ? String(f.duration_months) : null },
    { key: 'max-operators', label: 'contract.framework.max_operators',
      value: f.max_operators != null ? String(f.max_operators) : null },
  ].filter((term) => term.value !== null)
})
// A ceiling is what the agreement may buy, not what was paid. Wherever
// one of the two value terms is on screen the caption saying so goes
// with it, or a reader adds it to spend.
const showsFrameworkCeiling = computed(
  () => framework.value != null
    && (framework.value.max_value_eur != null || framework.value.reestimated_value_eur != null),
)
const frameworkSiblingCount = computed(() => framework.value?.sibling_count ?? 0)
const frameworkSiblings = computed(() => framework.value?.siblings || [])
// The API returns at most ten; say how many were left out rather than
// letting the list pass for the whole cluster (the largest real one has
// 148 award notices).
const frameworkSiblingsHidden = computed(
  () => Math.max(0, frameworkSiblingCount.value - frameworkSiblings.value.length),
)
// A contract flagged as framework but with no published key and no terms
// has nothing to show, and "no framework" would be a lie for every
// pre-2024 notice, which carries no key at all. Show nothing instead.
const showFramework = computed(() => (
  framework.value != null
  && (frameworkTerms.value.length > 0
    || !!framework.value.ted_url
    || frameworkSiblingCount.value >= 1)
))

const tedHref = computed(() => contract.value && tedNoticeUrl(contract.value))

// Portugal's public-procurement register (BASE). A contract it publishes has
// no TED notice: its page carries the register's own detail, and when TED
// also reports it (a linked pair, counted once) the other publication and
// every field the two disagree on — either source can be wrong, and TED's
// values carry known entry and scale errors, so neither is preferred here.
const isBase = computed(() => contract.value?.source === 'base-pt')
const register = computed(() => contract.value?.register || null)
const twins = computed(() => contract.value?.twins || null)
// The other side: from a BASE contract, its TED contract; from a TED
// contract, the BASE contracts (its lots) it covers.
const twinOthers = computed(() => {
  const tw = twins.value
  if (!tw) return []
  return isBase.value ? [tw.ted] : (tw.base || [])
})
const CONFLICT_LABELS = {
  value_eur: 'contract.twins.field_value_eur',
  winners: 'contract.twins.field_winners',
  procedure_type: 'contract.twins.field_procedure_type',
  tenders_received: 'contract.twins.field_tenders_received',
}
function conflictValue(field, value) {
  if (value == null) return '—'
  if (field === 'value_eur') return fmtEur(value)
  if (field === 'procedure_type') {
    return (Array.isArray(value) ? value : [value]).map((code) => codeLabel(PROCEDURE_LABELS, code)).join(', ')
  }
  return Array.isArray(value) ? value.join('; ') : String(value)
}
const conflicts = computed(() => (twins.value?.conflicts || []).map((c) => ({
  field: c.field,
  label: CONFLICT_LABELS[c.field] ? t(CONFLICT_LABELS[c.field]) : c.field,
  ted: conflictValue(c.field, c.ted),
  base: conflictValue(c.field, c.base),
  pct: c.difference_pct,
})))
const day = (d) => (d ? String(d).substring(0, 10) : null)
// The register's detail in display order; a fact it does not state is left
// out rather than shown as empty.
const registerFacts = computed(() => {
  const r = register.value
  if (!r) return []
  const tender = r.notice_publication_date || r.submission_deadline
    ? [day(r.notice_publication_date), day(r.submission_deadline)].filter(Boolean).join(' → ')
      + (r.submission_days != null ? ` (${t('contract.register.days', { n: r.submission_days })})` : '')
    : null
  const closed = r.closing_date ? [day(r.closing_date), r.end_reason].filter(Boolean).join(' — ') : null
  return [
    { key: 'signed', label: 'contract.register.signed', value: day(r.signed_date) },
    { key: 'decision', label: 'contract.register.decision', value: day(r.decision_date) },
    { key: 'procedure', label: 'contract_detail.procedure', value: r.procedure_type_raw },
    { key: 'legal-basis', label: 'contract.register.legal_basis', value: r.legal_basis },
    { key: 'regime', label: 'contract.register.regime', value: r.legal_regime },
    { key: 'direct-award-reason', label: 'contract.register.direct_award_reason',
      value: r.direct_award_reason },
    { key: 'tender-period', label: 'contract.register.tender_period', value: tender },
    { key: 'base-price', label: 'contract.register.base_price',
      value: r.base_price_eur != null ? fmtEur(r.base_price_eur) : null },
    { key: 'modifications', label: 'contract.register.modifications',
      value: r.modification_count ? String(r.modification_count) : null },
    { key: 'current-value', label: 'contract.register.current_value',
      value: r.modification_count && r.current_value != null ? fmtEur(r.current_value) : null },
    { key: 'lot', label: 'contract.register.lot', value: r.lot_title },
    { key: 'framework', label: 'contract.register.framework', value: r.framework_title },
    { key: 'closed', label: 'contract.register.closed', value: closed },
    { key: 'documents', label: 'contract.register.documents', href: r.documents_url,
      value: r.documents_url ? t('contract.register.open_link') : null },
    { key: 'notice', label: 'contract.register.notice', href: r.notice_url,
      value: r.notice_url ? t('contract.register.open_link') : null },
  ].filter((f) => f.value)
})
</script>

<template>
  <main class="contract-detail" data-testid="contract-detail-view">
    <header class="cd-head">
      <a
        href="/spending"
        class="cd-back"
        data-testid="contract-back"
        @click="onBackClick"
      >&larr; {{ cameFromApp ? $t('contract_detail.back') : $t('contract_detail.public_spending') }}</a>
      <ThemeToggle />
    </header>

    <p v-if="state === 'loading'" class="cd-state">{{ $t('contract_detail.loading') }}</p>
    <p v-else-if="state === 'notfound'" class="cd-state" data-testid="contract-notfound">
      {{ $t('contract_detail.contract_not_found') }}
    </p>
    <p v-else-if="state === 'error'" class="cd-state">{{ $t('contract_detail.couldnt_load_this_contract') }}</p>

    <article v-else-if="state === 'ready'" data-testid="contract-detail">
      <div class="cd-titlerow">
        <h1 class="cd-title" data-testid="contract-title">{{ contract.title || $t('contract_detail.untitled_contract') }}</h1>
        <!-- Deliberately beside the title and not in .cd-flags below:
             that list is the red-flag row and a framework agreement is a
             procurement instrument, not a risk. The wording is "part of"
             because is_framework (the lot's ContractingSystemTypeCode
             starting `fa`) is carried by establishing notices and
             call-offs alike — 344 of 351 sampled call-offs have it — so
             the data cannot say which this one is. -->
        <span
          v-if="integrity.is_framework"
          class="badge badge-tag cd-fw-badge"
          data-testid="framework-badge"
          :title="$t('contract.framework.badge_hint')"
        >{{ $t('contract.framework.badge') }}</span>
        <span
          v-if="isBase"
          class="badge badge-tag"
          data-testid="base-badge"
          :title="$t('contract.base.badge_hint')"
        >{{ $t('contract.base.badge') }}</span>
      </div>
      <!-- A machine translation is shown in the reader's language; what the
           buyer actually published stays one line below it. -->
      <p v-if="contract.title_original" class="cd-original" data-testid="contract-title-original">
        <!-- One line, so the space between label and title survives. -->
        <span class="cd-original-label">{{ $t('title_translation.original_title') }}<template v-if="contract.title_lang"> ({{ contract.title_lang.toUpperCase() }})</template>:</span> <span :lang="contract.title_lang || undefined">{{ contract.title_original }}</span>
      </p>

      <!-- Integrity profile — the investigative lede -->
      <section class="cd-integrity" data-testid="integrity-profile">
        <div class="cd-flagcount" data-testid="red-flag-count">
          {{ redFlagCount === 0 ? $t('feed.integrity_ok') : $t('feed.integrity_flags', redFlagCount, { n: redFlagCount }) }}
        </div>
        <ul class="cd-flags">
          <li
v-for="f in flags" :key="f.key" :class="{ on: f.on }"
              :data-testid="`flag-${f.key}`" :title="$t(f.hint)">
            <span class="dot" :class="{ on: f.on }"></span>{{ $t(f.label) }}
          </li>
          <li
v-if="integrity.tenders_received != null"
              data-testid="bidder-count">{{ integrity.tenders_received }} {{ $t('contract_detail.bidder_s') }}</li>
        </ul>
        <p class="cd-note">
          {{ $t('contract_detail.risk_indicators_note') }}
        </p>
      </section>

      <dl class="cd-facts">
        <dt>{{ $t('contract_detail.value') }}</dt><dd>{{ fmtMoney(contract.value_eur) }}</dd>
        <dt>{{ $t('contract_detail.procedure') }}</dt><dd>{{ procedureLabel }}</dd>
        <dt>{{ $t('contract_detail.award_criteria') }}</dt><dd>{{ awardLabel }}</dd>
        <dt>{{ $t('contract_detail.eu_funded') }}</dt><dd>{{ euFundedLabel }}</dd>
        <dt>{{ $t('contract_detail.buyer') }}</dt>
        <dd>
          <!-- Linked on the same terms as the supplier below: only when
               the record carries an id, so a buyer we cannot resolve
               stays plain text rather than offering a dead click. -->
          <RouterLink
            v-if="contract.authority?.authority_id"
            :to="`/authority/${contract.authority.authority_id}`"
            data-testid="contract-authority-link"
            :title="buyerHint"
          >{{ contract.authority.name }}</RouterLink>
          <span v-else :title="buyerHint">{{ contract.authority?.name }}</span>
          <template v-if="contract.authority?.country"> ({{ contract.authority.country }})</template>
        </dd>
        <dt>{{ $t('contract_detail.contractor') }}</dt>
        <dd>
          <RouterLink
v-if="contract.contractor?.gmr_id"
            :to="`/company/${contract.contractor.gmr_id}`">{{ contract.contractor.name }}</RouterLink>
          <span v-else-if="contract.contractor">{{ contract.contractor.name }}</span>
          <!-- No company, but the notice did put something in the name
               field: say so, and let the reader see exactly what was
               published and why it was not taken for a name. -->
          <details
            v-else-if="supplierNotDisclosed"
            class="cd-withheld"
            data-testid="supplier-not-disclosed"
          >
            <summary :title="withheld[0].name_raw">{{ $t('contract.supplier_not_disclosed') }}</summary>
            <p class="cd-note">{{ $t('contract.supplier_not_disclosed_note') }}</p>
            <ul class="cd-withheld-list">
              <li v-for="(w, i) in withheld" :key="i" :data-testid="`withheld-supplier-${i}`">
                <span class="cd-withheld-why">{{ withheldReason(w.reason) }}</span>
                <blockquote class="cd-withheld-raw">{{ w.name_raw }}</blockquote>
              </li>
            </ul>
          </details>
          <span v-else>—</span>
        </dd>
        <dt>{{ $t('contracts.cpv') }}</dt><dd>{{ contract.cpv_main || '—' }}</dd>
        <dt>{{ $t('contract_detail.award_date') }}</dt><dd>{{ contract.award_date || '—' }}</dd>
      </dl>

      <section v-if="showFramework" class="cd-framework" data-testid="framework-panel">
        <h2 class="cd-fw-head">{{ $t('contract.framework.heading') }}</h2>
        <dl v-if="frameworkTerms.length" class="cd-facts cd-fw-facts">
          <template v-for="term in frameworkTerms" :key="term.key">
            <dt>{{ $t(term.label) }}</dt>
            <dd :data-testid="`framework-${term.key}`">{{ term.value }}</dd>
          </template>
        </dl>
        <p v-if="showsFrameworkCeiling" class="cd-note">{{ $t('contract.framework.ceiling_note') }}</p>

        <a
v-if="framework.ted_url" :href="framework.ted_url"
           target="_blank" rel="noopener noreferrer"
           class="cd-ted cd-fw-ted" data-testid="framework-ted-link">
          {{ $t('contract.framework.ted_link') }}<template
            v-if="framework.framework_id"> ({{ framework.framework_id }})</template> &nearr;
        </a>

        <template v-if="frameworkSiblingCount >= 1">
          <h3 class="cd-fw-sub">
            {{ $t('contract.framework.siblings_heading', { n: frameworkSiblingCount }) }}
          </h3>
          <ul class="cd-fw-siblings" data-testid="framework-siblings">
            <li
v-for="(sib, i) in frameworkSiblings" :key="contractId(sib) || i"
                :data-testid="`framework-sibling-${i}`">
              <!-- Linked only when there is somewhere to link to, like
                   every other contract link in the app: a row without a
                   notice id would otherwise be a click to /contract/undefined. -->
              <RouterLink
                v-if="contractId(sib)"
                :to="contractPath(contractId(sib))"
                :title="sib.title_original ? t('title_translation.hint', { original: sib.title_original }) : undefined"
              >{{ sib.title || $t('contract_detail.untitled_contract') }}</RouterLink>
              <span
                v-else
                :title="sib.title_original ? t('title_translation.hint', { original: sib.title_original }) : undefined"
              >{{ sib.title || $t('contract_detail.untitled_contract') }}</span>
              <span class="cd-fw-meta">
                <span v-if="sib.supplier">{{ sib.supplier }}</span>
                <span v-if="sib.country">{{ sib.country }}</span>
                <span v-if="sib.value_eur != null">{{ fmtEur(sib.value_eur) }}</span>
                <span v-if="sib.publication_date">{{ String(sib.publication_date).substring(0, 10) }}</span>
              </span>
            </li>
          </ul>
          <p
v-if="frameworkSiblingsHidden > 0" class="cd-note"
             data-testid="framework-siblings-more">
            {{ $t('contract.framework.siblings_more', { n: frameworkSiblingsHidden }) }}
          </p>
          <p class="cd-note">{{ $t('contract.framework.siblings_note') }}</p>
        </template>
      </section>

      <!-- What Portugal's register (BASE) records about its contract. -->
      <section v-if="register" class="cd-register" data-testid="register-panel">
        <h2 class="cd-fw-head">{{ $t('contract.register.heading') }}</h2>
        <dl class="cd-facts">
          <template v-for="f in registerFacts" :key="f.key">
            <dt>{{ $t(f.label) }}</dt>
            <dd :data-testid="`register-${f.key}`">
              <a v-if="f.href" :href="f.href" target="_blank" rel="noopener noreferrer">{{ f.value }} &nearr;</a>
              <span v-else data-i18n-content>{{ f.value }}</span>
            </dd>
          </template>
        </dl>
      </section>

      <!-- One contract, two publications: TED and Portugal's register. -->
      <section v-if="twins" class="cd-twins" data-testid="twins-panel">
        <h2 class="cd-fw-head">{{ isBase ? $t('contract.twins.heading_ted') : $t('contract.twins.heading_base') }}</h2>
        <ul class="cd-fw-siblings" data-testid="twins-list">
          <li v-for="(o, i) in twinOthers" :key="contractId(o) || i">
            <RouterLink v-if="contractId(o)" :to="contractPath(contractId(o))" data-i18n-content>{{ o.title || contractId(o) }}</RouterLink>
            <span class="cd-fw-meta">
              <span v-if="o.value_eur != null">{{ fmtEur(o.value_eur) }}</span>
              <span v-if="o.date">{{ String(o.date).substring(0, 10) }}</span>
              <span v-if="o.winners && o.winners.length" data-i18n-content>{{ o.winners.join('; ') }}</span>
            </span>
          </li>
        </ul>
        <p class="cd-note">{{ $t('contract.twins.counted_once') }}</p>
        <div v-if="conflicts.length" class="cd-conflicts" role="note" data-testid="twin-conflicts">
          <p class="cd-conflicts-head">{{ $t('contract.twins.disagree') }}</p>
          <table class="cd-conflict-table">
            <thead>
              <tr>
                <th scope="col">{{ $t('contract.twins.field') }}</th>
                <th scope="col" translate="no">{{ 'TED' }}</th>
                <th scope="col" translate="no">{{ 'BASE' }}</th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="c in conflicts" :key="c.field" :data-testid="`twin-conflict-${c.field}`">
                <th scope="row">{{ c.label }}</th>
                <td data-i18n-content>{{ c.ted }}</td>
                <td data-i18n-content>{{ c.base }}<template v-if="c.pct != null"> ({{ c.pct > 0 ? '+' : '' }}{{ c.pct }}%)</template></td>
              </tr>
            </tbody>
          </table>
        </div>
        <p v-else class="cd-note" data-testid="twin-agree">{{ $t('contract.twins.agree') }}</p>
      </section>

      <!-- The outward link to the original TED notice -->
      <a
v-if="tedHref" :href="tedHref" target="_blank" rel="noopener noreferrer"
         class="cd-ted" data-testid="ted-outlink">
        {{ $t('contract_detail.view_original_notice_on_ted') }} &nearr;
      </a>
    </article>

    <!-- Keyed by the contract's current notice, so every older notice of
         the same contract opens the same discussions. -->
    <DiscussionsPanel v-if="state === 'ready' && contract" entity-type="contract" :entity-id="contract.ted_notice_id || noticeId" />
  </main>
</template>

<style scoped>
.cd-conflicts { margin-top: 0.75rem; padding: 0.6rem 0.8rem; border: 1px solid var(--warning, #b7791f); border-radius: 6px; background: color-mix(in srgb, var(--warning, #b7791f) 8%, transparent); }
.cd-conflicts-head { font-weight: 600; margin: 0 0 0.4rem; }
.cd-conflict-table { width: 100%; border-collapse: collapse; font-size: 0.9rem; }
.cd-conflict-table th, .cd-conflict-table td { text-align: left; padding: 0.25rem 0.5rem 0.25rem 0; vertical-align: top; }
.cd-register, .cd-twins { margin-top: 1.5rem; }
.contract-detail { max-width: 760px; margin: 0 auto; padding: 1.5rem 1rem; }
.cd-head { display: flex; justify-content: space-between; align-items: center; margin-bottom: 1rem; }
.cd-back { color: var(--accent, #2563eb); text-decoration: none; }
.cd-state { color: var(--muted, #6b7280); padding: 2rem 0; }
.cd-titlerow { display: flex; flex-wrap: wrap; align-items: baseline; gap: .5rem; margin-bottom: 1rem; }
.cd-title { font-size: 1.4rem; margin: 0; }
.cd-titlerow + .cd-original { margin: -0.6rem 0 1rem; font-size: .85rem; color: var(--muted); }
.cd-original-label { font-weight: 600; }
.cd-fw-badge { border-radius: 999px; }
.cd-integrity { border: 1px solid var(--border, #e5e7eb); border-radius: 8px; padding: 1rem; margin-bottom: 1.25rem; }
.cd-flagcount { font-weight: 700; }
.cd-flags { list-style: none; padding: 0; margin: .5rem 0; display: flex; flex-wrap: wrap; gap: .5rem 1rem; }
.cd-flags li { display: flex; align-items: center; gap: .4rem; color: var(--muted, #6b7280); }
.cd-flags li.on { color: #b45309; font-weight: 600; }
.dot { width: .6rem; height: .6rem; border-radius: 50%; background: var(--border, #d1d5db); }
.dot.on { background: #b45309; }
.cd-note { font-size: .8rem; color: var(--muted, #6b7280); margin: .5rem 0 0; }
.cd-facts { display: grid; grid-template-columns: max-content 1fr; gap: .35rem 1rem; margin-bottom: 1.25rem; }
.cd-facts dt { color: var(--muted, #6b7280); }
.cd-ted { display: inline-block; color: var(--accent, #2563eb); text-decoration: none; font-weight: 600; }
.cd-framework { border: 1px solid var(--border, #e5e7eb); border-radius: 8px; padding: 1rem; margin-bottom: 1.25rem; }
.cd-fw-head { font-size: 1rem; font-weight: 700; margin: 0 0 .6rem; }
.cd-fw-facts { margin-bottom: 0; }
.cd-fw-ted { margin-top: .75rem; }
.cd-fw-sub { font-size: .9rem; font-weight: 700; margin: 1rem 0 .4rem; }
.cd-fw-siblings { list-style: none; padding: 0; margin: 0; }
.cd-fw-siblings li { padding: .35rem 0; border-top: 1px solid var(--border, #e5e7eb); }
.cd-fw-siblings a { color: var(--accent, #2563eb); text-decoration: none; }
.cd-fw-meta { display: flex; flex-wrap: wrap; gap: .5rem; font-size: .8rem; color: var(--muted, #6b7280); }
.cd-withheld > summary { cursor: pointer; color: var(--muted, #6b7280); font-style: italic; }
.cd-withheld-list { list-style: none; padding: 0; margin: .35rem 0 0; }
.cd-withheld-why { font-size: .8rem; color: var(--muted, #6b7280); }
.cd-withheld-raw { margin: .15rem 0 .5rem; padding: .35rem .6rem; border-left: 3px solid var(--border, #e5e7eb); font-size: .9rem; white-space: pre-wrap; overflow-wrap: anywhere; }
</style>
