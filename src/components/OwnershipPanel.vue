<script setup>
/**
 * A company's Ownership tab: everything the graph holds on who owns, runs
 * and groups it, people included (the owner's decision of 2026-12-10), from
 * fontem-api GET /companies/:id/ownership (docs/ownership-model.md there).
 *
 * - Owners and holdings: companies, funds and people, each stake as its
 *   source states it — a register's shares or nominal value, a market
 *   authority's percentages of capital and votes.
 * - Directors and officers, and the boards this company sits on.
 * - GLEIF's group: the parents it reports and the companies that report it.
 * - Declared changes: the threshold notices behind the declared stakes,
 *   each with its document.
 *
 * Stakes are never added up. A declaration (AMF) is the holder's latest,
 * filed when it crossed a threshold, so it can be years old: its date is
 * shown beside it. Former owners and seats are listed but folded away.
 * An annual report's owners' table (info-financière) gives every dated
 * stake: they unfold under the row, each linked to its page in the report.
 */
import { computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { getCompanyOwnership } from '../api/companies.js'
import { entityPath } from '../utils/entityPath.js'

const props = defineProps({
  gmrId: { type: String, required: true },
})

const { t, locale } = useI18n()

const state = ref('loading')
const data = ref(null)
const expanded = ref({})
const history = ref({})
const allSubsidiaries = ref(false)

/** Subsidiaries shown before "show all". */
const SUBSIDIARY_PREVIEW = 50

async function load() {
  state.value = 'loading'
  data.value = null
  expanded.value = {}
  history.value = {}
  allSubsidiaries.value = false
  try {
    data.value = await getCompanyOwnership(props.gmrId)
    state.value = 'ready'
  } catch (err) {
    state.value = err?.status === 404 ? 'empty' : 'error'
  }
}
watch(() => props.gmrId, load, { immediate: true })

const EMPTY_LIST = { total: 0, items: [] }
const list = (key) => data.value?.[key] || EMPTY_LIST

const fmtNumber = (n) => new Intl.NumberFormat(locale.value, { maximumFractionDigits: 0 }).format(n)
const fmtPct = (x) => new Intl.NumberFormat(locale.value, {
  style: 'percent', maximumFractionDigits: 2,
}).format(x / 100)

/** Where a party's page is: a person's, a public body's, a fund's, a company's. */
const partyLink = entityPath

/** A stake as its source states it: percentages, else shares, else value. */
function stakeText(stake) {
  if (!stake) return ''
  const parts = []
  if (stake.pct_capital != null) parts.push(t('company_ownership.pct_capital', { pct: fmtPct(stake.pct_capital) }))
  if (stake.pct_votes != null) parts.push(t('company_ownership.pct_votes', { pct: fmtPct(stake.pct_votes) }))
  if (!parts.length && stake.shares != null) parts.push(t('person.shares', { count: fmtNumber(stake.shares) }))
  if (!parts.length && stake.shares_value != null) {
    parts.push(t('company_ownership.nominal', {
      value: stake.shares_value, currency: stake.shares_currency || '',
    }).trim())
  }
  // A register's partner, with no share to state: what the register calls them.
  if (!parts.length && stake.role) parts.push(stake.role)
  return parts.join(' · ')
}

/** A date an owners' table gives by its year only reads as the year. */
const asOf = (rec) => (rec.year_only ? String(rec.as_of).slice(0, 4) : rec.as_of)

/** A declaration's date, else the span the source gives. */
function datesText(rec) {
  if (!rec) return ''
  if (rec.as_of) return t('company_ownership.as_of', { date: asOf(rec) })
  if (rec.valid_from && rec.valid_to) return t('person.from_to', { from: rec.valid_from, to: rec.valid_to })
  if (rec.valid_from) return t('person.since', { date: rec.valid_from })
  return ''
}

const SOURCE_LABELS = {
  'amf-bdif': 'company_ownership.source_amf',
  lv_business_register: 'company_ownership.source_lv',
  'inpi-rne': 'company_ownership.source_inpi',
  'fr-info-financiere': 'company_ownership.source_infofin',
}
const sourceLabel = (ds) => (SOURCE_LABELS[ds] ? t(SOURCE_LABELS[ds]) : ds || '')

const detail = (row) => row.stake || row.seat || {}
const isCurrent = (row) => detail(row).current !== false

/** A list's rows to show: current ones, and former ones once unfolded. */
function rowsOf(key) {
  const items = list(key).items || []
  return expanded.value[key] ? items : items.filter(isCurrent)
}
const formerCount = (key) => (list(key).items || []).filter((r) => !isCurrent(r)).length
const toggleFormer = (key) => { expanded.value = { ...expanded.value, [key]: !expanded.value[key] } }

/** A stake's dates, newest first, when its source gives more than one. */
const datedStakes = (row) => (row.stake?.history?.length > 1 ? row.stake.history : [])
const rowKey = (key, row, i) => `${key}-${row.party?.id}-${i}`
const toggleHistory = (k) => { history.value = { ...history.value, [k]: !history.value[k] } }

const group = computed(() => data.value?.group || { parents: [], subsidiaries: EMPTY_LIST })
const subsidiaries = computed(() => {
  const items = group.value.subsidiaries?.items || []
  return allSubsidiaries.value ? items : items.slice(0, SUBSIDIARY_PREVIEW)
})
const declared = computed(() => data.value?.declared_changes || [])
const sources = computed(() => data.value?.sources || [])

const hasAny = computed(() => ['owners', 'holdings', 'directors', 'board_seats']
  .some((k) => list(k).total > 0)
  || group.value.parents?.length > 0
  || (group.value.subsidiaries?.total || 0) > 0
  || declared.value.length > 0)

const STAKE_SECTIONS = [
  { key: 'owners', title: 'company_ownership.owners', lead: 'company_ownership.owners_lead',
    party: 'company_ownership.col_holder' },
  { key: 'holdings', title: 'company_ownership.holdings', lead: 'company_ownership.holdings_lead',
    party: 'company_ownership.col_company' },
]
const SEAT_SECTIONS = [
  { key: 'directors', title: 'profile.directors_amp_officers', party: 'company_ownership.col_name' },
  { key: 'board_seats', title: 'company_ownership.board_seats', party: 'company_ownership.col_company' },
]

/** Only the sections with something in them. */
const stakeSections = computed(() => STAKE_SECTIONS.filter((sec) => list(sec.key).total > 0))
const seatSections = computed(() => SEAT_SECTIONS.filter((sec) => list(sec.key).total > 0))

const directionMark = (d) => {
  if (d === 'up') return '↑'
  if (d === 'down') return '↓'
  return ''
}
const directionLabel = (d) => (d ? t(`company_ownership.${d}`) : '')
const thresholdsText = (xs) => (xs || []).map((x) => fmtPct(x)).join(', ')
function afterText(row) {
  return stakeText({ pct_capital: row.pct_capital, pct_votes: row.pct_votes })
}
const consolidation = (c) => (c === 'ultimate' ? t('company_ownership.ultimate') : t('company_ownership.direct'))
</script>

<template>
  <div class="own" data-testid="ownership-panel">
    <p v-if="state === 'loading'" class="own-msg">{{ $t('app.loading') }}</p>
    <p v-else-if="state === 'error'" class="own-msg" data-testid="ownership-error">
      {{ $t('company_ownership.load_error') }}
    </p>
    <p v-else-if="state === 'empty' || !hasAny" class="own-msg" data-testid="ownership-empty">
      {{ $t('company_ownership.empty') }}
    </p>

    <template v-else>
      <!-- Owners and holdings -->
      <section
        v-for="s in stakeSections"
        :key="s.key"
        class="own-section"
        :data-testid="`ownership-${s.key}`"
      >
        <h3>{{ $t(s.title) }}</h3>
        <p class="own-lead">{{ $t(s.lead) }}</p>
        <table class="own-table">
          <thead>
            <tr>
              <th>{{ $t(s.party) }}</th>
              <th>{{ $t('company_ownership.col_country') }}</th>
              <th>{{ $t('company_ownership.col_stake') }}</th>
              <th>{{ $t('company_ownership.col_date') }}</th>
              <th>{{ $t('company_ownership.col_source') }}</th>
            </tr>
          </thead>
          <tbody>
            <template v-for="(r, i) in rowsOf(s.key)" :key="rowKey(s.key, r, i)">
              <tr
                :class="{ 'own-row--former': !isCurrent(r) }"
                :data-testid="`ownership-${s.key}-row`"
              >
                <td>
                  <router-link v-if="partyLink(r.party)" :to="partyLink(r.party)" translate="no">{{ r.party.name || r.party.id }}</router-link>
                  <span v-else translate="no">{{ r.party?.name }}</span>
                  <span v-if="!isCurrent(r)" class="own-former">{{ $t('profile_panel.former') }}</span>
                  <span v-for="g in r.stake?.groups || []" :key="g" class="own-group">{{ $t('company_ownership.in_group', { group: g }) }}</span>
                </td>
                <td translate="no">{{ r.party?.country }}</td>
                <td>{{ stakeText(r.stake) }}</td>
                <td class="own-date">
                  {{ datesText(r.stake) }}
                  <button
                    v-if="datedStakes(r).length"
                    type="button"
                    class="own-toggle own-history-toggle"
                    :aria-expanded="Boolean(history[rowKey(s.key, r, i)])"
                    data-testid="ownership-history-toggle"
                    @click="toggleHistory(rowKey(s.key, r, i))"
                  >{{ history[rowKey(s.key, r, i)] ? $t('company_ownership.hide_dates') : $t('company_ownership.all_dates', { n: datedStakes(r).length }) }}</button>
                </td>
                <td>
                  <a v-if="r.stake?.url" :href="r.stake.url" target="_blank" rel="noopener noreferrer" class="own-chip own-chip--link" data-testid="ownership-report-link">{{ sourceLabel(r.stake?.source_dataset) }}</a>
                  <span v-else class="own-chip">{{ sourceLabel(r.stake?.source_dataset) }}</span>
                </td>
              </tr>
              <tr v-if="history[rowKey(s.key, r, i)]" class="own-history" data-testid="ownership-history">
                <td colspan="5">
                  <table class="own-history-table">
                    <thead>
                      <tr>
                        <th>{{ $t('company_ownership.col_date') }}</th>
                        <th>{{ $t('company_ownership.col_stake') }}</th>
                        <th>{{ $t('company_capital.col_shares') }}</th>
                        <th>{{ $t('company_capital.col_document') }}</th>
                      </tr>
                    </thead>
                    <tbody>
                      <tr v-for="h in datedStakes(r)" :key="h.as_of" data-testid="ownership-history-row">
                        <td class="own-date">{{ asOf(h) }}</td>
                        <td>{{ stakeText({ pct_capital: h.pct_capital, pct_votes: h.pct_votes }) }}</td>
                        <td>{{ h.shares != null ? fmtNumber(h.shares) : '' }}</td>
                        <td><a v-if="h.url" :href="h.url" target="_blank" rel="noopener noreferrer">{{ $t('company_capital.pdf') }}</a></td>
                      </tr>
                    </tbody>
                  </table>
                </td>
              </tr>
            </template>
          </tbody>
        </table>
        <p v-if="list(s.key).total > list(s.key).items.length" class="own-note">
          {{ $t('company_ownership.showing', { shown: fmtNumber(list(s.key).items.length), total: fmtNumber(list(s.key).total) }) }}
        </p>
        <button
          v-if="formerCount(s.key) > 0"
          type="button"
          class="own-toggle"
          :data-testid="`ownership-${s.key}-former-toggle`"
          @click="toggleFormer(s.key)"
        >
          {{ expanded[s.key] ? $t('company_ownership.hide_former') : $t('company_ownership.show_former', { n: fmtNumber(formerCount(s.key)) }) }}
        </button>
      </section>

      <!-- Directors and officers; board seats held elsewhere -->
      <section
        v-for="s in seatSections"
        :key="s.key"
        class="own-section"
        :data-testid="`ownership-${s.key}`"
      >
        <h3>{{ $t(s.title) }}</h3>
        <table class="own-table">
          <thead>
            <tr>
              <th>{{ $t(s.party) }}</th>
              <th>{{ $t('company_ownership.col_role') }}</th>
              <th>{{ $t('company_ownership.col_date') }}</th>
              <th>{{ $t('company_ownership.col_source') }}</th>
            </tr>
          </thead>
          <tbody>
            <tr
              v-for="(r, i) in rowsOf(s.key)"
              :key="`${s.key}-${r.party?.id}-${i}`"
              :class="{ 'own-row--former': !isCurrent(r) }"
              :data-testid="`ownership-${s.key}-row`"
            >
              <td>
                <router-link v-if="partyLink(r.party)" :to="partyLink(r.party)" translate="no">{{ r.party.name || r.party.id }}</router-link>
                <span v-else translate="no">{{ r.party?.name }}</span>
                <span v-if="!isCurrent(r)" class="own-former">{{ $t('profile_panel.former') }}</span>
              </td>
              <td translate="no">{{ r.seat?.role }}</td>
              <td class="own-date">{{ datesText(r.seat) }}</td>
              <td><span class="own-chip">{{ sourceLabel(r.seat?.source_dataset) }}</span></td>
            </tr>
          </tbody>
        </table>
        <button
          v-if="formerCount(s.key) > 0"
          type="button"
          class="own-toggle"
          :data-testid="`ownership-${s.key}-former-toggle`"
          @click="toggleFormer(s.key)"
        >
          {{ expanded[s.key] ? $t('company_ownership.hide_former') : $t('company_ownership.show_former', { n: fmtNumber(formerCount(s.key)) }) }}
        </button>
      </section>

      <!-- GLEIF group -->
      <section
        v-if="group.parents?.length || group.subsidiaries?.total"
        class="own-section"
        data-testid="ownership-group"
      >
        <h3>{{ $t('profile.corporate_group') }}</h3>
        <div v-if="group.parents?.length" class="own-sub">
          <h4>{{ $t('company_ownership.parents') }}</h4>
          <ul class="own-list">
            <li v-for="p in group.parents" :key="`${p.party?.id}-${p.consolidation_type}`" data-testid="ownership-parent">
              <router-link v-if="partyLink(p.party)" :to="partyLink(p.party)" translate="no">{{ p.party.name || p.party.id }}</router-link>
              <span class="own-chip">{{ consolidation(p.consolidation_type) }}</span>
              <span class="own-country" translate="no">{{ p.party?.country }}</span>
            </li>
          </ul>
        </div>
        <div v-if="group.subsidiaries?.total" class="own-sub">
          <h4>{{ $t('company_ownership.subsidiaries', { n: fmtNumber(group.subsidiaries.total) }) }}</h4>
          <ul class="own-list">
            <li v-for="(c, i) in subsidiaries" :key="`${c.party?.id}-${i}`" data-testid="ownership-subsidiary">
              <router-link v-if="partyLink(c.party)" :to="partyLink(c.party)" translate="no">{{ c.party.name || c.party.id }}</router-link>
              <span class="own-chip">{{ consolidation(c.consolidation_type) }}</span>
              <span class="own-country" translate="no">{{ c.party?.country }}</span>
            </li>
          </ul>
          <button
            v-if="!allSubsidiaries && group.subsidiaries.items.length > SUBSIDIARY_PREVIEW"
            type="button"
            class="own-toggle"
            data-testid="ownership-subsidiaries-all"
            @click="allSubsidiaries = true"
          >
            {{ $t('profile_panel.show_all') }}
          </button>
          <p v-if="group.subsidiaries.total > group.subsidiaries.items.length" class="own-note">
            {{ $t('company_ownership.showing', { shown: fmtNumber(group.subsidiaries.items.length), total: fmtNumber(group.subsidiaries.total) }) }}
          </p>
        </div>
      </section>

      <!-- Declared changes (threshold notices) -->
      <section v-if="declared.length" class="own-section" data-testid="ownership-declared">
        <h3>{{ $t('company_ownership.declared') }}</h3>
        <p class="own-lead">{{ $t('company_ownership.declared_lead') }}</p>
        <table class="own-table">
          <thead>
            <tr>
              <th>{{ $t('company_ownership.col_date') }}</th>
              <th>{{ $t('company_ownership.col_holder') }}</th>
              <th>{{ $t('company_ownership.col_change') }}</th>
              <th>{{ $t('company_ownership.col_thresholds') }}</th>
              <th>{{ $t('company_ownership.col_after') }}</th>
              <th>{{ $t('company_ownership.notice') }}</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="(d, i) in declared" :key="`${d.notice}-${i}`" data-testid="ownership-declared-row">
              <td class="own-date">{{ d.date }}</td>
              <td translate="no">{{ d.holder || d.declarant }}</td>
              <td>
                <span v-if="d.direction" :aria-label="directionLabel(d.direction)" :title="directionLabel(d.direction)">{{ directionMark(d.direction) }}</span>
              </td>
              <td>{{ thresholdsText(d.thresholds) }}</td>
              <td>{{ afterText(d) }}</td>
              <td>
                <a v-if="d.url" :href="d.url" target="_blank" rel="noopener noreferrer" translate="no">{{ d.notice }}</a>
                <span v-else translate="no">{{ d.notice }}</span>
              </td>
            </tr>
          </tbody>
        </table>
      </section>

      <p v-if="sources.length" class="own-sources" data-testid="ownership-sources">
        {{ $t('ownership.sources') }}
        <template v-for="(src, i) in sources" :key="src.url || src.name">
          <a v-if="src.url" :href="src.url" target="_blank" rel="noopener noreferrer">{{ src.name }}</a>
          <span v-else>{{ src.name }}</span><span v-if="i < sources.length - 1">; </span>
        </template>
      </p>
    </template>
  </div>
</template>

<style scoped>
.own { padding: 8px 0 24px; }
.own-msg { color: var(--text-muted, #666); }
.own-section { margin: 0 0 28px; }
.own-section h3 { font-size: 1.05rem; margin: 0 0 4px; }
.own-sub h4 { font-size: .9rem; margin: 8px 0 4px; color: var(--text-muted, #666); }
.own-lead { margin: 0 0 8px; font-size: .85rem; color: var(--text-muted, #666); }
.own-table { width: 100%; border-collapse: collapse; font-size: .9rem; }
.own-table th { text-align: left; font-weight: 600; font-size: .8rem; color: var(--text-muted, #666); padding: 4px 8px; border-bottom: 1px solid var(--border, #ddd); }
.own-table td { padding: 5px 8px; border-bottom: 1px solid var(--border); vertical-align: top; }
.own-row--former { opacity: .6; }
.own-former { margin-left: 6px; font-size: .75rem; color: var(--text-muted, #666); }
.own-date { white-space: nowrap; }
.own-chip { display: inline-block; font-size: .72rem; padding: 1px 6px; border-radius: var(--radius); background: color-mix(in srgb, var(--border) 60%, transparent); color: var(--text); }
.own-chip--link { color: inherit; text-decoration: underline; text-decoration-color: var(--accent); }
.own-group { display: block; font-size: .75rem; color: var(--text-muted, #666); }
.own-history-toggle { display: block; margin-top: 2px; font-size: .78rem; }
.own-history > td { padding: 0 8px 8px 24px; }
.own-history-table { border-collapse: collapse; font-size: .82rem; }
.own-history-table th { text-align: left; font-weight: 600; font-size: .75rem; color: var(--text-muted, #666); padding: 2px 10px 2px 0; }
.own-history-table td { padding: 2px 10px 2px 0; }
.own-history-table a { color: var(--accent); }
.own-note { font-size: .8rem; color: var(--text-muted, #666); margin: 4px 0 0; }
.own-toggle { margin-top: 6px; font-size: .85rem; background: none; border: none; color: var(--accent); cursor: pointer; padding: 0; }
.own-list { list-style: none; padding: 0; margin: 0; display: grid; gap: 4px; }
.own-list li { display: flex; flex-wrap: wrap; gap: 8px; align-items: baseline; }
.own-country { font-size: .8rem; color: var(--text-muted, #666); }
.own-sources { font-size: .8rem; color: var(--text-muted, #666); }
</style>
