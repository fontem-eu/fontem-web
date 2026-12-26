<script setup>
/**
 * A listed company's capital as its regulated filings state it, from
 * fontem-api GET /companies/:id/capital (France's info-financière today):
 *
 * - Shares and voting rights by date, from the monthly notices.
 * - The owners' tables of its annual reports, one a date, every row as
 *   printed: holders, groups with their members under them, the public,
 *   treasury shares, employees. People and families are names on a page
 *   here, never links (the owner's decision of 2026-12-25).
 * - Buybacks: the programmes its general meetings authorised, its liquidity
 *   contract (balances, and what it bought and sold by period), and its own
 *   trades by month.
 *
 * Every row links to the PDF page it was read from. A company none of this
 * is known for emits a count of 0 and its section leaves the page.
 */
import { computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { getCompanyCapital } from '../../api/companies.js'

const props = defineProps({
  gmrId: { type: String, required: true },
})

const emit = defineEmits(['count'])

/** Rows shown before "show all", per list. */
const PREVIEW = 12

const { t, locale } = useI18n()

const state = ref('loading')
const data = ref(null)
const tableIndex = ref(0)
const all = ref({})
let ask = 0

const EMPTY_BUYBACKS = { programmes: [], positions: [], periods: [], monthly: [] }

async function load() {
  const mine = ++ask
  state.value = 'loading'
  data.value = null
  tableIndex.value = 0
  all.value = {}
  try {
    const got = await getCompanyCapital(props.gmrId)
    if (mine !== ask) return
    data.value = got
    state.value = 'ready'
    emit('count', found.value)
  } catch (err) {
    if (mine !== ask) return
    state.value = err?.status === 404 ? 'empty' : 'error'
    emit('count', 0)
  }
}
watch(() => props.gmrId, load, { immediate: true })

const shareCounts = computed(() => data.value?.share_counts || [])
const tables = computed(() => data.value?.owners_tables || [])
const buybacks = computed(() => ({ ...EMPTY_BUYBACKS, ...data.value?.buybacks }))
const sources = computed(() => data.value?.sources || [])
const table = computed(() => tables.value[tableIndex.value] || null)
const latestPosition = computed(() => buybacks.value.positions[0] || null)

/** How many things the section has to show: 0 hides it. */
const found = computed(() => shareCounts.value.length + tables.value.length
  + buybacks.value.programmes.length + buybacks.value.positions.length
  + buybacks.value.periods.length + buybacks.value.monthly.length)

const hasLiquidity = computed(() => buybacks.value.positions.length > 0 || buybacks.value.periods.length > 0)
const hasBuybacks = computed(() => hasLiquidity.value || buybacks.value.programmes.length > 0
  || buybacks.value.monthly.length > 0)

/** A list's rows to show: the first few, all once asked. */
const shown = (key, rows) => (all.value[key] ? rows : rows.slice(0, PREVIEW))
const toggleAll = (key) => { all.value = { ...all.value, [key]: !all.value[key] } }

const fmtNumber = (n) => (n == null ? '' : new Intl.NumberFormat(locale.value, { maximumFractionDigits: 0 }).format(n))
const fmtPct = (x) => (x == null ? '' : new Intl.NumberFormat(locale.value, {
  style: 'percent', maximumFractionDigits: 2,
}).format(x / 100))
function fmtMoney(x, currency, digits = 0) {
  if (x == null) return ''
  try {
    return new Intl.NumberFormat(locale.value, {
      style: 'currency', currency: currency || 'EUR', maximumFractionDigits: digits,
    }).format(x)
  } catch {
    return `${fmtNumber(x)} ${currency || ''}`.trim()
  }
}
function fmtDate(value) {
  if (!value) return ''
  try {
    return new Intl.DateTimeFormat(locale.value, { dateStyle: 'medium', timeZone: 'UTC' })
      .format(new Date(`${value}T00:00:00Z`))
  } catch {
    return value
  }
}
function fmtMonth(value) {
  if (!value) return ''
  try {
    return new Intl.DateTimeFormat(locale.value, { year: 'numeric', month: 'short', timeZone: 'UTC' })
      .format(new Date(`${value}-01T00:00:00Z`))
  } catch {
    return value
  }
}
/** A table dated by its year only reads as the year. */
const tableDate = (tb) => (tb.year_only ? tb.date.slice(0, 4) : fmtDate(tb.date))
const period = (p) => `${fmtDate(p.start)} – ${fmtDate(p.end)}`

const KINDS = new Set(['public', 'treasury', 'employees', 'group', 'other'])
const PARTIES = new Set(['person', 'family'])
const SIDES = new Set(['buy', 'sell'])
const kindLabel = (row) => (KINDS.has(row.kind) ? t(`company_capital.kind_${row.kind}`) : '')
const partyLabel = (row) => (PARTIES.has(row.party) ? t(`company_capital.party_${row.party}`) : '')
const votesOf = (row) => (row.pct_votes != null ? row.pct_votes : row.pct_votes_net)

function flowText(side, currency) {
  if (!side) return ''
  const parts = [t('company_capital.shares_n', { n: fmtNumber(side.shares) })]
  if (side.amount != null) parts.push(fmtMoney(side.amount, currency))
  if (side.trades != null) parts.push(t('company_capital.trades_n', { n: fmtNumber(side.trades) }))
  return parts.join(' · ')
}
const sideLabel = (side) => t(`company_capital.side_${SIDES.has(side) ? side : 'unknown'}`)
</script>

<template>
  <div class="cap" data-testid="capital-panel">
    <p v-if="state === 'loading'" class="cap-muted">{{ $t('app.loading') }}</p>
    <p v-else-if="state === 'error'" class="cap-muted" data-testid="capital-error">{{ $t('company_capital.load_error') }}</p>

    <template v-else-if="state === 'ready' && found">
      <!-- Shares and voting rights -->
      <section v-if="shareCounts.length" class="cap-section" data-testid="capital-shares">
        <h3>{{ $t('company_capital.shares') }}</h3>
        <p class="cap-lead">{{ $t('company_capital.shares_lead') }}</p>
        <div class="cap-scroll"><table class="cap-table">
          <thead>
            <tr>
              <th>{{ $t('company_capital.col_date') }}</th>
              <th class="cap-num">{{ $t('company_capital.col_shares') }}</th>
              <th class="cap-num">{{ $t('company_capital.col_votes_gross') }}</th>
              <th class="cap-num">{{ $t('company_capital.col_votes_net') }}</th>
              <th>{{ $t('company_capital.col_document') }}</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="c in shown('shares', shareCounts)" :key="c.date" data-testid="capital-shares-row">
              <td class="cap-date">{{ fmtDate(c.date) }}</td>
              <td class="cap-num">{{ fmtNumber(c.shares) }}</td>
              <td class="cap-num">{{ fmtNumber(c.votes_gross ?? c.votes) }}</td>
              <td class="cap-num">{{ fmtNumber(c.votes_net) }}</td>
              <td><a v-if="c.url" :href="c.url" target="_blank" rel="noopener noreferrer">{{ $t('company_capital.pdf') }}</a></td>
            </tr>
          </tbody>
        </table></div>
        <button
          v-if="shareCounts.length > PREVIEW"
          type="button"
          class="cap-toggle"
          data-testid="capital-shares-all"
          @click="toggleAll('shares')"
        >{{ all.shares ? $t('company_capital.show_fewer') : $t('company_capital.show_all', { n: fmtNumber(shareCounts.length) }) }}</button>
      </section>

      <!-- Owners' tables of the annual reports -->
      <section v-if="table" class="cap-section" data-testid="capital-owners">
        <h3>{{ $t('company_capital.owners') }}</h3>
        <p class="cap-lead">{{ $t('company_capital.owners_lead') }}</p>
        <fieldset v-if="tables.length > 1" class="cap-dates">
          <legend class="cap-legend">{{ $t('company_capital.pick_date') }}</legend>
          <button
            v-for="(tb, i) in tables"
            :key="tb.date"
            type="button"
            class="cap-date-btn"
            :class="{ 'cap-date-btn--on': i === tableIndex }"
            :aria-pressed="i === tableIndex"
            data-testid="capital-owners-date"
            @click="tableIndex = i"
          >{{ tableDate(tb) }}</button>
        </fieldset>
        <div class="cap-scroll"><table class="cap-table">
          <caption class="cap-caption">{{ $t('company_capital.table_of', { date: tableDate(table) }) }}</caption>
          <thead>
            <tr>
              <th>{{ $t('company_capital.col_holder') }}</th>
              <th class="cap-num">{{ $t('company_capital.col_pct_capital') }}</th>
              <th class="cap-num">{{ $t('company_capital.col_pct_votes') }}</th>
              <th class="cap-num">{{ $t('company_capital.col_shares') }}</th>
            </tr>
          </thead>
          <tbody>
            <tr
              v-for="(r, i) in table.rows"
              :key="`${table.date}-${r.name}-${i}`"
              :class="{ 'cap-member': r.group }"
              data-testid="capital-owners-row"
            >
              <td>
                <span translate="no">{{ r.name }}</span>
                <span v-if="kindLabel(r)" class="cap-chip">{{ kindLabel(r) }}</span>
                <span v-if="partyLabel(r)" class="cap-chip cap-chip--party">{{ partyLabel(r) }}</span>
              </td>
              <td class="cap-num">{{ fmtPct(r.pct_capital) }}</td>
              <td class="cap-num">{{ fmtPct(votesOf(r)) }}</td>
              <td class="cap-num">{{ fmtNumber(r.shares) }}</td>
            </tr>
          </tbody>
        </table></div>
        <p class="cap-note">
          <a v-if="table.url" :href="table.url" target="_blank" rel="noopener noreferrer" data-testid="capital-owners-report">{{ $t('company_capital.read_report') }}</a>
          <span v-if="table.total_shares" class="cap-total">{{ $t('company_capital.total_shares', { n: fmtNumber(table.total_shares) }) }}</span>
        </p>
        <p v-if="table.checks_hold === false" class="cap-note cap-warn" data-testid="capital-owners-check">{{ $t('company_capital.not_adding_up') }}</p>
      </section>

      <!-- Buybacks -->
      <section v-if="hasBuybacks" class="cap-section" data-testid="capital-buybacks">
        <h3>{{ $t('company_capital.buybacks') }}</h3>
        <p class="cap-lead">{{ $t('company_capital.buybacks_lead') }}</p>

        <div v-if="buybacks.programmes.length" class="cap-sub" data-testid="capital-programmes">
          <h4>{{ $t('company_capital.programmes') }}</h4>
          <div class="cap-scroll"><table class="cap-table">
            <thead>
              <tr>
                <th>{{ $t('company_capital.col_meeting') }}</th>
                <th class="cap-num">{{ $t('company_capital.col_max_percent') }}</th>
                <th class="cap-num">{{ $t('company_capital.col_max_shares') }}</th>
                <th class="cap-num">{{ $t('company_capital.col_max_price') }}</th>
                <th class="cap-num">{{ $t('company_capital.col_months') }}</th>
                <th>{{ $t('company_capital.col_document') }}</th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="(p, i) in shown('programmes', buybacks.programmes)" :key="`${p.meeting}-${i}`" data-testid="capital-programme-row">
                <td class="cap-date">{{ fmtDate(p.meeting) }}</td>
                <td class="cap-num">{{ fmtPct(p.max_percent) }}</td>
                <td class="cap-num">{{ fmtNumber(p.max_shares) }}</td>
                <td class="cap-num">{{ fmtMoney(p.max_price, 'EUR', 2) }}</td>
                <td class="cap-num">{{ p.months ?? '' }}</td>
                <td><a v-if="p.url" :href="p.url" target="_blank" rel="noopener noreferrer">{{ $t('company_capital.pdf') }}</a></td>
              </tr>
            </tbody>
          </table></div>
          <button
            v-if="buybacks.programmes.length > PREVIEW"
            type="button"
            class="cap-toggle"
            @click="toggleAll('programmes')"
          >{{ all.programmes ? $t('company_capital.show_fewer') : $t('company_capital.show_all', { n: fmtNumber(buybacks.programmes.length) }) }}</button>
        </div>

        <div v-if="hasLiquidity" class="cap-sub" data-testid="capital-liquidity">
          <h4>{{ $t('company_capital.liquidity') }}</h4>
          <p class="cap-lead">{{ $t('company_capital.liquidity_lead') }}</p>
          <p v-if="latestPosition" class="cap-balance" data-testid="capital-balance">
            {{ $t('company_capital.balance', {
              date: fmtDate(latestPosition.date),
              shares: fmtNumber(latestPosition.shares),
              cash: fmtMoney(latestPosition.cash, latestPosition.currency, 2),
            }) }}
            <a v-if="latestPosition.url" :href="latestPosition.url" target="_blank" rel="noopener noreferrer">{{ $t('company_capital.pdf') }}</a>
          </p>
          <div v-if="buybacks.periods.length" class="cap-scroll"><table class="cap-table">
            <thead>
              <tr>
                <th>{{ $t('company_capital.col_period') }}</th>
                <th>{{ $t('company_capital.col_bought') }}</th>
                <th>{{ $t('company_capital.col_sold') }}</th>
                <th>{{ $t('company_capital.col_document') }}</th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="p in shown('periods', buybacks.periods)" :key="`${p.start}-${p.end}`" data-testid="capital-period-row">
                <td class="cap-date">{{ period(p) }}</td>
                <td>{{ flowText(p.bought, p.currency) }}</td>
                <td>{{ flowText(p.sold, p.currency) }}</td>
                <td><a v-if="p.url" :href="p.url" target="_blank" rel="noopener noreferrer">{{ $t('company_capital.pdf') }}</a></td>
              </tr>
            </tbody>
          </table></div>
          <button
            v-if="buybacks.periods.length > PREVIEW"
            type="button"
            class="cap-toggle"
            @click="toggleAll('periods')"
          >{{ all.periods ? $t('company_capital.show_fewer') : $t('company_capital.show_all', { n: fmtNumber(buybacks.periods.length) }) }}</button>
        </div>

        <div v-if="buybacks.monthly.length" class="cap-sub" data-testid="capital-trades">
          <h4>{{ $t('company_capital.trades') }}</h4>
          <p class="cap-lead">{{ $t('company_capital.trades_lead') }}</p>
          <div class="cap-scroll"><table class="cap-table">
            <thead>
              <tr>
                <th>{{ $t('company_capital.col_month') }}</th>
                <th>{{ $t('company_capital.col_side') }}</th>
                <th class="cap-num">{{ $t('company_capital.col_shares') }}</th>
                <th class="cap-num">{{ $t('company_capital.col_amount') }}</th>
                <th class="cap-num">{{ $t('company_capital.col_avg_price') }}</th>
                <th class="cap-num">{{ $t('company_capital.col_days') }}</th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="m in shown('monthly', buybacks.monthly)" :key="`${m.month}-${m.side}`" data-testid="capital-trade-row">
                <td class="cap-date">{{ fmtMonth(m.month) }}</td>
                <td>{{ sideLabel(m.side) }}</td>
                <td class="cap-num">{{ fmtNumber(m.shares) }}</td>
                <td class="cap-num">{{ fmtMoney(m.amount) }}</td>
                <td class="cap-num">{{ fmtMoney(m.average_price, 'EUR', 2) }}</td>
                <td class="cap-num">{{ fmtNumber(m.days) }}</td>
              </tr>
            </tbody>
          </table></div>
          <button
            v-if="buybacks.monthly.length > PREVIEW"
            type="button"
            class="cap-toggle"
            @click="toggleAll('monthly')"
          >{{ all.monthly ? $t('company_capital.show_fewer') : $t('company_capital.show_all', { n: fmtNumber(buybacks.monthly.length) }) }}</button>
        </div>
      </section>

      <p v-if="sources.length" class="cap-sources" data-testid="capital-sources">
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
.cap { padding: 4px 0 16px; }
.cap-muted { color: var(--muted); }
.cap-section { margin: 0 0 28px; }
.cap-section h3 { font-size: 1.05rem; margin: 0 0 4px; }
.cap-sub { margin: 14px 0 0; }
.cap-sub h4 { font-size: .92rem; margin: 0 0 4px; }
.cap-lead { margin: 0 0 8px; font-size: .85rem; color: var(--muted); }
.cap-scroll { overflow-x: auto; }
.cap-table { width: 100%; border-collapse: collapse; font-size: .9rem; }
.cap-table th { text-align: left; font-weight: 600; font-size: .8rem; color: var(--muted); padding: 4px 8px; border-bottom: 1px solid var(--border); }
.cap-table td { padding: 5px 8px; border-bottom: 1px solid var(--border); vertical-align: top; }
.cap-table a, .cap-note a, .cap-balance a, .cap-sources a { color: var(--accent); }
.cap-num { text-align: right; font-variant-numeric: tabular-nums; white-space: nowrap; }
.cap-table th.cap-num { text-align: right; }
.cap-date { white-space: nowrap; }
.cap-caption { caption-side: top; text-align: left; font-size: .82rem; color: var(--muted); padding: 0 0 4px; }
.cap-member td:first-child { padding-left: 1.6rem; }
.cap-chip { display: inline-block; margin-left: 6px; font-size: .72rem; padding: 1px 6px; border-radius: var(--radius); background: color-mix(in srgb, var(--border) 60%, transparent); color: var(--muted); }
.cap-chip--party { font-style: italic; }
.cap-dates { display: flex; flex-wrap: wrap; gap: .35rem; margin: 0 0 .6rem; padding: 0; border: 0; min-width: 0; }
.cap-legend {
  position: absolute; width: 1px; height: 1px; padding: 0; margin: -1px;
  overflow: hidden; clip: rect(0, 0, 0, 0); white-space: nowrap; border: 0;
}
.cap-date-btn {
  font: inherit; font-size: .78rem; padding: .2rem .55rem; border-radius: var(--radius-sm);
  border: 1px solid var(--border); background: none; color: var(--text); cursor: pointer;
}
.cap-date-btn--on { border-color: var(--accent); background: color-mix(in srgb, var(--accent) 14%, transparent); }
.cap-note { margin: 6px 0 0; font-size: .82rem; color: var(--muted); display: flex; flex-wrap: wrap; gap: .3rem 1rem; }
.cap-warn { color: var(--negative, #b91c1c); }
.cap-balance { margin: 0 0 8px; font-size: .88rem; }
.cap-toggle { margin-top: 6px; font: inherit; font-size: .85rem; background: none; border: none; color: var(--accent); cursor: pointer; padding: 0; }
.cap-sources { font-size: .8rem; color: var(--muted); margin: 0; }
@media (max-width: 640px) {
  .cap-table { font-size: .82rem; }
  .cap-table th, .cap-table td { padding: 4px 5px; }
}
</style>
