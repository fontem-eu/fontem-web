<script setup>
import { ref, watch, computed } from 'vue'
import { RouterLink } from 'vue-router'
import { useI18n } from 'vue-i18n'
import { fmtEur } from '../utils/format.js'
import PocketButton from './PocketButton.vue'
import ErrataIcon from './ErrataIcon.vue'
import ContractModificationModal from './ContractModificationModal.vue'
import DataConfidenceIcon from './DataConfidenceIcon.vue'
import DataConfidenceModal from './DataConfidenceModal.vue'
import { contractValueBadness } from '../utils/dataQuality.js'
import { withLang } from '../api/_lang.js'
import { contractId, contractPath } from '../utils/contractPath.js'
import { registerOf } from '../utils/contractRegister.js'
import { useLang } from '../composables/useLang.js'

const props = defineProps({
  symbol: { type: String, required: true },
  // When the parent has already resolved the entity type, pass it in
  // so the counterparty column header doesn't depend on data shape.
  // 'authority' → header is "Contractor", 'company' → "Authority",
  // null (default) → fall back to row-shape sniffing.
  entityKind: { type: String, default: null },
})

const { t } = useI18n()

const pocketConfig = computed(() => ({ entityId: props.symbol }))
const pocketName = computed(() => t('contracts.pocket_name', { name: props.symbol }))
const rootRef = ref(null)
const captureTarget = () => rootRef.value

const state = ref('loading')
const data = ref(null)
// The first rows, then more on request. Every loaded contract (up to 100)
// used to be drawn at once, which made a busy company's page a very long
// scroll on a phone. The order is the one the header asks for, so "more"
// always continues the same list.
const FIRST_ROWS = 10
const MORE_ROWS = 20
const shown = ref(FIRST_ROWS)
// The modification whose before→after modal is open (null = closed).
const errataContract = ref(null)
// The contract whose data-confidence modal is open (null = closed).
const confidenceContract = ref(null)
// Date and value are ordered by the API (`sort=`), so they rank the
// whole contract list and `limit` returns the top of it. Sorting here
// could only ever reorder the page the API already chose — and the old
// client-side comparator fell back to '' for missing values, so on a
// typical authority (81 of 100 contracts carry no value) almost every
// comparison was number-vs-string, which JavaScript calls neither
// smaller nor greater: the list came out shuffled.
//
// Title and counterparty have no server ordering; those still sort the
// loaded rows, which is all they ever claimed to do.
const SERVER_SORTS = {
  award_date: { desc: 'recent', asc: 'oldest' },
  value_eur: { desc: 'value_desc', asc: 'value_asc' },
}
const sortKey = ref('award_date')
const sortAsc = ref(false)
const apiSort = computed(
  () => SERVER_SORTS[sortKey.value]?.[sortAsc.value ? 'asc' : 'desc'] ?? 'recent',
)
// Remembered from the first load so a sort change re-fetches the list
// directly instead of resolving the id and probing both endpoints again.
const resolved = ref(null)

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

async function resolveGmrId(symbol) {
  if (UUID_RE.test(symbol)) return symbol
  const res = await fetch(`/api/tickers/search?query=${encodeURIComponent(symbol)}&limit=1`)
  if (!res.ok) return null
  const json = await res.json()
  const results = json.results || []
  return results.length > 0 ? results[0].gmr_id : null
}

// With the reader's language: titles come back translated where a machine
// translation exists, the original beside them as `title_original`.
function contractsUrl(kind, gmrId) {
  return withLang(`/api/${kind}/${encodeURIComponent(gmrId)}/contracts`
    + `?limit=100&sort=${apiSort.value}`)
}

// An authority response names its fields differently; normalise so the
// table renders one shape.
function fromAuthority(gmrId, json) {
  return {
    gmr_id: gmrId,
    company_name: json.authority_name,
    country: json.country,
    contract_count: json.contract_count,
    total_contract_value_eur: json.total_spend_eur,
    contracts: json.contracts || [],
  }
}

async function _contractsOf(kind, gmrId) {
  const res = await fetch(contractsUrl(kind, gmrId))
  return res.ok ? res.json() : null
}

function _show(json, kind, gmrId) {
  data.value = kind === 'authorities' ? fromAuthority(gmrId, json) : json
  resolved.value = { kind, gmrId }
  state.value = json.contract_count > 0 ? 'done' : 'empty'
}

async function loadContracts(symbol) {
  state.value = 'loading'
  try {
    const gmrId = await resolveGmrId(symbol)
    if (!gmrId) {
      state.value = 'empty'
      return
    }
    // When the kind is known, only its endpoint is asked. Otherwise a
    // company first, then an authority: an authority id answers the
    // company endpoint with no contracts.
    if (props.entityKind !== 'authority') {
      const json = await _contractsOf('companies', gmrId)
      if (json && (json.contract_count > 0 || props.entityKind === 'company')) {
        _show(json, 'companies', gmrId)
        return
      }
      if (props.entityKind === 'company') {
        state.value = 'empty'
        return
      }
    }
    const json = await _contractsOf('authorities', gmrId)
    if (json) {
      _show(json, 'authorities', gmrId)
      return
    }
    state.value = 'empty'
  } catch {
    state.value = 'error'
  }
}

// Re-ask for the list in the new order. The rows on screen are the top
// 100 of the old ordering, so re-sorting them locally would answer a
// different question than the header says.
async function reloadSorted() {
  const target = resolved.value
  if (!target) return loadContracts(props.symbol)
  try {
    const res = await fetch(contractsUrl(target.kind, target.gmrId))
    if (!res.ok) return
    const json = await res.json()
    data.value = target.kind === 'authorities'
      ? fromAuthority(target.gmrId, json)
      : json
  } catch {
    state.value = 'error'
  }
  return undefined
}

watch(() => props.symbol, (sym) => {
  resolved.value = null
  shown.value = FIRST_ROWS
  if (sym) void loadContracts(sym)
}, { immediate: true })

// A new UI language means the titles in that language.
const { lang: uiLang } = useLang()

/** A count in the reader's language ("4.268" in German). */
function fmtCount(n) {
  return Number(n).toLocaleString(uiLang.value || undefined)
}
watch(uiLang, () => {
  if (resolved.value) void reloadSorted()
  else if (props.symbol) void loadContracts(props.symbol)
})

function sortBy(key) {
  if (sortKey.value === key) {
    sortAsc.value = !sortAsc.value
  } else {
    sortKey.value = key
    // First click on a column picks the direction that column is
    // usually read in: newest and largest first, names A→Z.
    sortAsc.value = !SERVER_SORTS[key]
  }
  if (SERVER_SORTS[sortKey.value]) void reloadSorted()
}

const sortedContracts = computed(() => {
  const rows = data.value?.contracts || []
  // Date and value arrive ordered; re-sorting would only shuffle the
  // page around within itself.
  if (SERVER_SORTS[sortKey.value]) return rows
  const dir = sortAsc.value ? 1 : -1
  return [...rows].sort((a, b) => {
    const va = a[sortKey.value]
    const vb = b[sortKey.value]
    // Missing stays at the bottom whichever way the column points.
    if (va == null && vb == null) return 0
    if (va == null) return 1
    if (vb == null) return -1
    return String(va).localeCompare(String(vb)) * dir
  })
})

const visibleContracts = computed(() => sortedContracts.value.slice(0, shown.value))
const hiddenCount = computed(() => Math.max(0, sortedContracts.value.length - shown.value))
function showMore() {
  shown.value += MORE_ROWS
}

function indicator(key) {
  if (sortKey.value !== key) return ''
  return sortAsc.value ? ' \u25B2' : ' \u25BC'
}

// The "counterparty" column shows the awarding authority when we're
// rendering a company profile's contracts, and the receiving contractor
// when we're rendering an authority profile's contracts. We detect mode
// by which entity-id field the rows carry: company-view rows have
// `authority_id`, authority-view rows have `contractor_gmr_id`.
// Prefer the parent-supplied kind (the entity resolver knows
// authoritatively); fall back to row-shape sniffing so callers
// that don't pass the prop still work as before.
const isAuthorityView = computed(() => {
  if (props.entityKind === 'authority') return true
  if (props.entityKind === 'company') return false
  return (data.value?.contracts || []).some((c) => 'contractor_gmr_id' in c)
})
const counterpartyHeader = computed(
  () => isAuthorityView.value ? t('contracts.contractor') : t('contracts.authority'),
)
const counterpartySortKey = computed(
  () => isAuthorityView.value ? 'contractor' : 'authority',
)
// One representation per row that the cell renderer can consume blindly,
// so the template doesn't have to fork on view mode. `profileId` being
// non-null is the signal to render a clickable link.
function counterpartyFor(c) {
  if (c.contractor_gmr_id || c.contractor) {
    return {
      label: c.contractor,
      country: c.contractor_country,
      profileId: c.contractor_gmr_id,
      profilePath: c.contractor_gmr_id ? `/company/${encodeURIComponent(c.contractor_gmr_id)}` : null,
    }
  }
  // A supplier-less row on an authority profile: the notice named
  // nobody the cleaning stage would mint a company for (a sentence, a
  // web address, a placeholder in the name field — data-backlog Part 5,
  // C2), so there is no one to link, and "—" would read as if the
  // notice had no supplier field at all. `withheld` makes the template
  // say "not disclosed in the notice" instead.
  if (isAuthorityView.value && (c.supplier_withheld_count ?? 0) > 0) {
    return { label: null, country: null, profileId: null, withheld: true }
  }
  return {
    label: c.authority,
    // The name the buyer published, when `label` is a translation of it.
    original: c.authority_original || null,
    country: c.authority_country,
    profileId: c.authority_id,
    profilePath: c.authority_id ? `/authority/${encodeURIComponent(c.authority_id)}` : null,
  }
}

/** On hover, the published name of a counterparty shown in translation. */
function counterpartyHint(c) {
  const original = counterpartyFor(c).original
  return original ? t('title_translation.name_hint', { original }) : undefined
}

const topAuthority = computed(() => {
  if (!data.value?.contracts?.length) return null
  const counts = {}
  for (const c of data.value.contracts) {
    const a = c.authority || t('app.unknown')
    counts[a] = (counts[a] || 0) + 1
  }
  return Object.entries(counts).sort((a, b) => b[1] - a[1])[0]?.[0]
})

const topCpv = computed(() => {
  if (!data.value?.contracts?.length) return null
  const counts = {}
  for (const c of data.value.contracts) {
    const cpv = c.cpv || t('app.unknown')
    counts[cpv] = (counts[cpv] || 0) + 1
  }
  return Object.entries(counts).sort((a, b) => b[1] - a[1])[0]?.[0]
})
</script>

<template>
  <div ref="rootRef" data-testid="contracts-panel" class="contracts-panel">
    <!-- Loading -->
    <div v-if="state === 'loading'" class="contracts-msg">{{ $t('contracts.loading_procurement_data') }}</div>

    <!-- Error -->
    <div v-else-if="state === 'error'" class="contracts-msg" data-testid="contracts-error">{{ $t('contracts.failed_to_load_procurement_data') }}</div>

    <!-- Empty -->
    <div v-else-if="state === 'empty'" class="contracts-msg" data-testid="contracts-empty">
      <p>{{ $t('contracts.no_eu_public_procurement_data_found_for_') }}</p>
      <p class="contracts-note">
        {{ $t('contracts.ted_thresholds_note', { services: fmtEur(140_000), works: fmtEur(5_400_000), count: 27 }) }}
      </p>
    </div>

    <!-- Data -->
    <div v-else-if="state === 'done' && data">
      <!-- Pocket + Summary cards -->
      <div class="contracts-toolbar">
        <PocketButton
          widget-type="contracts_table"
          :config="pocketConfig"
          :default-name="pocketName"
          :capture-target="captureTarget"
        />
      </div>
      <div class="contracts-summary" data-testid="contracts-summary">
        <div class="cs-card">
          <span class="cs-num">{{ fmtCount(data.contract_count) }}</span>
          <span class="cs-label">{{ $t('app.contracts') }}</span>
        </div>
        <div class="cs-card">
          <span class="cs-num">{{ fmtEur(data.total_contract_value_eur) }}</span>
          <span class="cs-label">{{ $t('app.total_value_eur') }}</span>
        </div>
        <div v-if="topAuthority" class="cs-card cs-card--wide">
          <span class="cs-num cs-num--sm">{{ topAuthority }}</span>
          <span class="cs-label">{{ $t('contracts.top_authority') }}</span>
        </div>
        <div v-if="topCpv" class="cs-card cs-card--wide">
          <span class="cs-num cs-num--sm">{{ topCpv }}</span>
          <span class="cs-label">{{ $t('contracts.top_sector_cpv') }}</span>
        </div>
      </div>

      <!-- Desktop: table -->
      <div class="contracts-table-wrap">
        <table class="contracts-table" data-testid="contracts-table">
          <thead>
            <tr>
              <!-- A button in each sortable header, so the keyboard sorts too. -->
              <th class="sortable"><button type="button" class="sort-btn" @click="sortBy('award_date')">{{ $t('contracts.date') }}{{ indicator('award_date') }}</button></th>
              <th class="sortable"><button type="button" class="sort-btn" @click="sortBy('title')">{{ $t('contracts.title') }}{{ indicator('title') }}</button></th>
              <th class="sortable"><button type="button" class="sort-btn" @click="sortBy('value_eur')">{{ $t('contracts.value') }}{{ indicator('value_eur') }}</button></th>
              <th class="sortable">
                <button
                  type="button" class="sort-btn"
                  @click="sortBy(counterpartySortKey)"
                >{{ counterpartyHeader }}{{ indicator(counterpartySortKey) }}</button>
              </th>
              <th>{{ $t('contracts.cpv') }}</th>
              <th>{{ $t('contracts.type') }}</th>
              <th>{{ $t('app.ted') }}</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="(c, i) in visibleContracts" :key="contractId(c) || `row-${i}`" :data-testid="`contract-row-${c.ted_notice_id ?? i}`">
              <td class="nowrap">{{ c.award_date?.substring(0, 10) || '—' }}</td>
              <td>
                  <!-- Only link when there is somewhere to link to. Most
                       contracts still carry no ted_notice_id (data-backlog
                       item 25, 94% NULL), and this cell used to render a
                       RouterLink to `/contract/null` for every one of them
                       (19 of 19 for Siemens AG in testing); clicking any of
                       them landed on a dead page. Unlinked rows render the
                       title as plain text now. The row :key was also
                       `c.ted_notice_id`, so all unlinked rows shared the
                       key `null`. -->
                  <RouterLink
                    v-if="contractId(c)"
                    :to="contractPath(contractId(c))"
                    :data-testid="`contract-title-link-${c.ted_notice_id}`"
                    :title="c.title_original ? $t('title_translation.hint', { original: c.title_original }) : undefined"
                  >{{ c.title }}</RouterLink>
                  <span v-else data-testid="contract-title-unlinked" :title="c.title_original ? $t('title_translation.hint', { original: c.title_original }) : undefined">{{ c.title }}</span>
                  <!-- "Part of", not "is": is_framework marks a notice
                       that belongs to a framework procedure, and
                       establishing notices and call-offs carry it
                       alike. Unlinked — the framework's own notice is
                       usually a call for competition we do not hold, so
                       there is nothing here to click through to. -->
                  <span
                    v-if="c.is_framework"
                    class="ctag fw-tag"
                    :title="$t('contract.framework.badge_hint')"
                    :data-testid="`contract-framework-tag-${c.ted_notice_id ?? i}`"
                  >{{ $t('contract.framework.badge') }}</span>
                  <!-- A national register (Portugal's BASE, France's DECP),
                       not TED: a contract that may have a TED twin
                       (counted once). -->
                  <span
                    v-if="registerOf(c.source)"
                    class="ctag"
                    translate="no"
                    :title="$t(`contract.${registerOf(c.source).texts}.badge_hint`)"
                    :data-testid="`contract-source-tag-${contractId(c) ?? i}`"
                  >{{ registerOf(c.source).tag }}</span>
              </td>
              <td class="num">{{ c.value_eur ? fmtEur(c.value_eur) : '—' }}<DataConfidenceIcon v-if="contractValueBadness(c)" :badness="contractValueBadness(c)" @click="confidenceContract = c" /><ErrataIcon v-if="c.value_before_eur != null" @click="errataContract = c" /></td>
              <td>
                <template v-if="counterpartyFor(c).profileId">
                  <RouterLink
                    :to="counterpartyFor(c).profilePath"
                    class="counterparty-link"
                    :data-testid="`contract-counterparty-link-${c.ted_notice_id ?? i}`"
                    :title="counterpartyHint(c)"
                  >{{ counterpartyFor(c).label || '—' }}</RouterLink>
                </template>
                <span
                  v-else-if="counterpartyFor(c).withheld"
                  class="withheld"
                  :title="$t('contract.supplier_not_disclosed_note')"
                  :data-testid="`contract-counterparty-withheld-${c.ted_notice_id ?? i}`"
                >{{ $t('contract.supplier_not_disclosed') }}</span>
                <span v-else :title="counterpartyHint(c)">{{ counterpartyFor(c).label || '—' }}</span>
                <span v-if="counterpartyFor(c).country" class="ctag">{{ counterpartyFor(c).country }}</span>
              </td>
              <td class="nowrap">{{ c.cpv || '—' }}</td>
              <td class="nowrap">{{ c.procedure_type || '—' }}</td>
              <td class="nowrap">
                <RouterLink
                  v-if="contractId(c)"
                  :to="contractPath(contractId(c))"
                  class="ted-link"
                  :data-testid="`contract-details-link-${c.ted_notice_id}`"
                  :title="$t('contracts.open_contract_details', { id: c.ted_notice_id })"
                >{{ $t('contracts.details_link') }}</RouterLink>
                <span v-else class="ted-none">—</span>
              </td>
            </tr>
          </tbody>
        </table>
      </div>

      <!-- Mobile: card list -->
      <div class="contracts-cards">
        <div
          v-for="(c, i) in visibleContracts"
          :key="contractId(c) || `card-${i}`"
          class="contract-card"
          :data-testid="`contract-card-${c.ted_notice_id ?? i}`"
        >
          <div class="cc-header">
            <RouterLink
              v-if="contractId(c)"
              :to="contractPath(contractId(c))"
              class="cc-title"
              :data-testid="`contract-card-title-link-${c.ted_notice_id}`"
              :title="c.title_original ? $t('title_translation.hint', { original: c.title_original }) : undefined"
            >{{ c.title }}</RouterLink>
            <span v-else class="cc-title" data-testid="contract-card-title-unlinked" :title="c.title_original ? $t('title_translation.hint', { original: c.title_original }) : undefined">{{ c.title }}</span>
          </div>
          <div class="cc-details">
            <span v-if="c.value_eur" class="cc-value">{{ fmtEur(c.value_eur) }}</span><DataConfidenceIcon v-if="contractValueBadness(c)" :badness="contractValueBadness(c)" @click="confidenceContract = c" /><ErrataIcon v-if="c.value_before_eur != null" @click="errataContract = c" />
            <span v-if="c.award_date" class="cc-date">{{ c.award_date.substring(0, 10) }}</span>
            <span v-if="c.procedure_type" class="ctag">{{ c.procedure_type }}</span>
            <span
              v-if="c.is_framework"
              class="ctag fw-tag"
              :title="$t('contract.framework.badge_hint')"
              :data-testid="`contract-card-framework-tag-${c.ted_notice_id ?? i}`"
            >{{ $t('contract.framework.badge') }}</span>
            <span
              v-if="registerOf(c.source)"
              class="ctag"
              translate="no"
              :title="$t(`contract.${registerOf(c.source).texts}.badge_hint`)"
              :data-testid="`contract-card-source-tag-${contractId(c) ?? i}`"
            >{{ registerOf(c.source).tag }}</span>
          </div>
          <div class="cc-meta">
            <template v-if="counterpartyFor(c).profileId">
              <RouterLink
                :to="counterpartyFor(c).profilePath"
                class="counterparty-link"
                :data-testid="`contract-card-counterparty-link-${c.ted_notice_id ?? i}`"
                :title="counterpartyHint(c)"
              >{{ counterpartyFor(c).label || '—' }}</RouterLink>
            </template>
            <span
              v-else-if="counterpartyFor(c).withheld"
              class="withheld"
              :title="$t('contract.supplier_not_disclosed_note')"
              :data-testid="`contract-card-counterparty-withheld-${c.ted_notice_id ?? i}`"
            >{{ $t('contract.supplier_not_disclosed') }}</span>
            <template v-else>
              <span :title="counterpartyHint(c)">{{ counterpartyFor(c).label || '—' }}</span>
            </template>
            <span v-if="counterpartyFor(c).country" class="ctag">{{ counterpartyFor(c).country }}</span>
            <span v-if="c.cpv" class="cc-cpv">{{ c.cpv }}</span>
          </div>
          <RouterLink
            v-if="contractId(c)"
            :to="contractPath(contractId(c))"
            class="cc-ted-link"
            :data-testid="`contract-card-details-link-${c.ted_notice_id}`"
            :aria-label="$t('contracts.open_contract_details', { id: c.ted_notice_id })"
          >{{ $t('contracts.view_details_link') }}</RouterLink>
        </div>
      </div>

      <button
        v-if="hiddenCount > 0"
        type="button"
        class="contracts-more"
        data-testid="contracts-show-more"
        @click="showMore"
      >{{ $t('contracts.show_more', { shown: visibleContracts.length, total: sortedContracts.length }) }}</button>
    </div>
    <DataConfidenceModal
      :visible="confidenceContract != null"
      :contract="confidenceContract"
      :badness="contractValueBadness(confidenceContract)"
      @close="confidenceContract = null"
    />
    <ContractModificationModal
      :visible="errataContract != null"
      :contract="errataContract"
      @close="errataContract = null"
    />
  </div>
</template>

<style scoped>
.contracts-panel { padding: 0.5rem 0; }
.contracts-toolbar { display: flex; justify-content: flex-end; margin-bottom: 0.5rem; }

.contracts-msg {
  text-align: center;
  padding: 3rem 1rem;
  color: var(--muted, #888);
}
.contracts-note { font-size: 0.85rem; margin-top: 0.5rem; opacity: 0.7; }

/* ── Summary cards ── */
.contracts-summary {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(140px, 1fr));
  gap: 0.75rem;
  margin-bottom: 1.25rem;
}
.cs-card {
  padding: 0.6rem 0.8rem;
  background: var(--surface, #f6f8fa);
  border: 1px solid var(--border, #d0d7de);
  border-radius: var(--radius);
}
.cs-card--wide { grid-column: span 2; }
@media (max-width: 500px) { .cs-card--wide { grid-column: span 1; } }
.cs-num { display: block; font-size: 1.3rem; font-weight: 700; color: var(--accent, #0969da); }
.cs-num--sm { font-size: 0.9rem; font-weight: 600; color: var(--text, #1f2328); }
.cs-label { font-size: 0.75rem; color: var(--muted, #888); }

/* ── Desktop table ── */
.contracts-table-wrap { overflow-x: auto; }
.contracts-table { width: 100%; border-collapse: collapse; font-size: 0.82rem; }
.contracts-table th {
  text-align: left; padding: 0.45rem 0.5rem;
  border-bottom: 2px solid var(--border, #d0d7de);
  font-weight: 600; white-space: nowrap;
}
.contracts-table th.sortable { padding: 0; user-select: none; }
.contracts-table th.sortable:hover { color: var(--accent, #0969da); }
/* The header cell's padding moves onto its button, so the whole cell still
   sorts; the button otherwise takes the header's own look. */
.contracts-table .sort-btn {
  display: block; width: 100%; margin: 0; padding: 0.45rem 0.5rem;
  border: 0; background: none; font: inherit; color: inherit;
  text-align: inherit; white-space: inherit; cursor: pointer;
}
.contracts-table td {
  padding: 0.35rem 0.5rem;
  border-bottom: 1px solid var(--border, #d0d7de);
  vertical-align: top;
}
.contracts-table a { color: var(--accent, #0969da); text-decoration: none; }
.contracts-table a:hover { text-decoration: underline; }
.counterparty-link {
  color: var(--accent, #0969da);
  text-decoration: none;
  font-weight: 500;
}
.withheld { color: var(--muted, #6b7280); font-style: italic; }
.fw-tag { margin-left: 0.35rem; white-space: normal; }
.counterparty-link:hover { text-decoration: underline; }
.ted-link {
  font-size: 0.75rem;
  font-weight: 500;
  white-space: nowrap;
}
.num { text-align: right; font-variant-numeric: tabular-nums; }
.nowrap { white-space: nowrap; }

/* ── Mobile cards ── */
.contracts-cards { display: none; }
.contract-card {
  padding: 0.7rem;
  border: 1px solid var(--border, #d0d7de);
  border-radius: var(--radius);
  margin-bottom: 0.5rem;
}
.cc-header { margin-bottom: 0.3rem; }
.cc-title { font-weight: 600; font-size: 0.9rem; color: var(--accent, #0969da); text-decoration: none; display: block; }
.cc-title:hover { text-decoration: underline; }
.cc-details { display: flex; gap: 0.5rem; flex-wrap: wrap; align-items: center; margin-bottom: 0.3rem; }
.cc-value { font-weight: 700; font-size: 0.95rem; }
.cc-date { font-size: 0.8rem; color: var(--muted, #888); }
.cc-meta { font-size: 0.8rem; color: var(--muted, #888); display: flex; gap: 0.4rem; flex-wrap: wrap; align-items: center; }
.cc-cpv { font-size: 0.75rem; opacity: 0.7; }
.cc-ted-link {
  display: inline-block;
  margin-top: 0.45rem;
  font-size: 0.78rem;
  font-weight: 500;
  color: var(--accent, #0969da);
  text-decoration: none;
}
.cc-ted-link:hover { text-decoration: underline; }

.ctag {
  display: inline-block; font-size: 0.7rem;
  background: var(--surface, #f6f8fa);
  border: 1px solid var(--border, #d0d7de);
  border-radius: 3px; padding: 0 0.25rem;
}

/* ── Show more ── */
.contracts-more {
  display: block;
  width: 100%;
  margin-top: 0.75rem;
  padding: 0.55rem 1rem;
  font: inherit;
  font-size: 0.85rem;
  font-weight: 600;
  color: var(--accent, #0969da);
  background: var(--surface, #f6f8fa);
  border: 1px solid var(--border, #d0d7de);
  border-radius: var(--radius);
  cursor: pointer;
}
.contracts-more:hover { border-color: var(--accent, #0969da); }
.contracts-more:focus-visible { outline: 2px solid var(--accent, #0969da); outline-offset: 2px; }

/* ── Responsive switch ── */
@media (max-width: 640px) {
  .contracts-table-wrap { display: none; }
  .contracts-cards { display: block; }
}
</style>
