<script setup>
import { computed } from 'vue'
import { fmtCompact, fmtMoney } from '../utils/format.js'

const props = defineProps({
  data:         { type: Object, required: true },
  displayYears: { type: Number, default: 10 },
})

function fmtPct(n) {
  if (n == null) return '—'
  return `${Number(n).toFixed(1)}%`
}

function fmtRatio(n, decimals = 2) {
  return n == null ? '—' : `${Number(n).toFixed(decimals)}x`
}

// ── Valuation snapshot items ──────────────────────────────────
function snapItems(snap) {
  if (!snap) return []
  return [
    // In the latest filing's currency (the API converts the price into it).
    { label: 'valuation_panel.enterprise_value', value: fmtMoney(snap.enterprise_value, props.data?.currency || null), testid: 'val-ev' },
    { label: 'valuation_panel.market_cap', value: fmtMoney(snap.market_cap, props.data?.currency || null), testid: 'val-mcap' },
    { label: 'valuation_panel.ev_ebitda', value: fmtRatio(snap.ev_ebitda), testid: 'val-ev-ebitda' },
    { label: 'valuation_panel.ev_revenue', value: fmtRatio(snap.ev_revenue), testid: 'val-ev-rev' },
    { label: 'valuation_panel.ev_fcf', value: fmtRatio(snap.ev_fcf), testid: 'val-ev-fcf' },
    { label: 'valuation_panel.ev_ebit', value: fmtRatio(snap.ev_ebit), testid: 'val-ev-ebit' },
  ]
}

// ── Summary items ─────────────────────────────────────────────
function summaryItems(summary) {
  if (!summary) return []
  return [
    { label: 'valuation_panel.avg_ebitda_margin', value: fmtPct(summary.avg_ebitda_margin) },
    { label: 'valuation_panel.avg_roic', value: fmtPct(summary.avg_roic) },
    { label: 'valuation_panel.avg_interest_coverage', value: fmtRatio(summary.avg_interest_coverage) },
    { label: 'valuation_panel.avg_net_debt_ebitda', value: fmtRatio(summary.avg_net_debt_to_ebitda) },
  ]
}

// ── Per-year table config ─────────────────────────────────────
const perYearRows = [
  { key: 'da', label: 'D&A', fmt: fmtCompact, currency: true },
  { key: 'interest_expense', label: 'valuation_panel.interest_expense', fmt: fmtCompact, currency: true },
  { key: 'cash_and_equivalents', label: 'valuation_panel.cash_and_equiv', fmt: fmtCompact, currency: true },
  { key: 'long_term_debt', label: 'valuation_panel.lt_debt', fmt: fmtCompact, currency: true },
  { key: 'ebitda', label: 'EBITDA', fmt: fmtCompact, currency: true },
  { key: 'ebitda_margin', label: 'valuation_panel.ebitda_margin', fmt: fmtPct },
  { key: 'net_debt', label: 'valuation_panel.net_debt', fmt: fmtCompact, currency: true },
  { key: 'net_debt_to_ebitda', label: 'valuation_panel.net_debt_ebitda', fmt: fmtRatio },
  { key: 'interest_coverage', label: 'valuation_panel.interest_coverage', fmt: fmtRatio },
  { key: 'effective_tax_rate', label: 'valuation_panel.eff_tax_rate', fmt: fmtPct },
  { key: 'nopat', label: 'NOPAT', fmt: fmtCompact, currency: true },
  { key: 'invested_capital', label: 'valuation_panel.invested_capital', fmt: fmtCompact, currency: true },
  { key: 'roic', label: 'ROIC', fmt: fmtPct },
]

const sortedYears = computed(() => {
  const perYear = props.data.per_year
  if (!perYear?.length) return []
  return [...perYear]
    .filter((r) => r.ebitda != null || r.roic != null)
    .sort((a, b) => b.year - a.year)
    .slice(0, props.displayYears)
    .map((r) => r.year)
})

const yearMap = computed(() => {
  const perYear = props.data.per_year
  if (!perYear?.length) return {}
  return Object.fromEntries(perYear.map((r) => [r.year, r]))
})

// A year's amounts are in the currency its filing gives (EUR for Mota-Engil,
// USD for a US filer); when no currency is known they get no sign.
function yearCurrency(year) {
  return yearMap.value[year]?.currency || props.data?.currency || null
}

function cellValue(year, row) {
  const v = yearMap.value[year]?.[row.key]
  return row.currency ? row.fmt(v, yearCurrency(year)) : row.fmt(v)
}

function isNeg(year, key) {
  const v = yearMap.value[year]?.[key]
  return v != null && v < 0
}
</script>

<template>
  <div data-testid="valuation-panel">
    <!-- ── EV Snapshot ──────────────────────────────────── -->
    <div class="gmr-snap" data-testid="val-snapshot">
      <div
        v-for="item in snapItems(data.valuation_snapshot)"
        :key="item.label"
        class="gmr-snap__cell"
        :data-testid="item.testid"
      >
        <div class="gmr-snap__label">{{ $t(item.label) }}</div>
        <div class="gmr-snap__value">{{ item.value }}</div>
      </div>
    </div>

    <!-- ── Summary averages ─────────────────────────────── -->
    <div class="gmr-fin__section-label">{{ $t('valuation.averages') }}</div>

    <div class="gmr-snap gmr-snap--wide" data-testid="val-summary">
      <div
        v-for="item in summaryItems(data.summary)"
        :key="item.label"
        class="gmr-snap__cell"
      >
        <div class="gmr-snap__label">{{ $t(item.label) }}</div>
        <div class="gmr-snap__value">{{ item.value }}</div>
      </div>
    </div>

    <!-- ── Per-year table ───────────────────────────────── -->
    <div class="gmr-fin__section-label">{{ $t('app.per_year') }}</div>

    <div class="gmr-ann-wrap" data-testid="val-annual-table">
      <table class="gmr-ann">
        <thead>
          <tr>
            <th>{{ $t('app.metric') }}</th>
            <th v-for="year in sortedYears" :key="year">{{ year }}</th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="row in perYearRows" :key="row.key">
            <td>{{ $t(row.label) }}</td>
            <td
              v-for="year in sortedYears"
              :key="year"
              :class="{ 'gmr-ann__neg': isNeg(year, row.key) }"
            >
              {{ cellValue(year, row) }}
            </td>
          </tr>
        </tbody>
      </table>
    </div>
  </div>
</template>
