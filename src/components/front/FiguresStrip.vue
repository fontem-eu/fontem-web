<script setup>
/**
 * The figures strip at the top of the front page: the latest day's
 * contracts, at a glance, the way a news front page opens with the day's
 * scores.
 *
 *   the latest day   how many contracts were published, their value, from
 *                    how many countries
 *   its biggest      the largest of them, with its buyer
 *   earlier days     the days before it, value and count
 *
 * Counted and summed by the API (GET /api/contracts/daily) the way every
 * total on the site is: once per contract, over trusted values. A day
 * with no publication (TED has none at weekends) is not shown as zero.
 * The numbers stand under labels rather than inside sentences, so no
 * language has to inflect a count.
 */
import { computed, onMounted, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useLang } from '../../composables/useLang.js'
import { fetchDailyFigures } from '../../api/contracts.js'
import { contractId, contractPath } from '../../utils/contractPath.js'
import { alpha2Of } from '../../utils/countryCodes.js'
import { countryName, flagOf } from '../country/countryNames.js'

/** The latest day and the four before it. */
const EARLIER = 4

const { t, locale } = useI18n()
const { lang } = useLang()
const days = ref([])
const biggest = ref(null)

async function load() {
  try {
    const data = await fetchDailyFigures(7)
    days.value = Array.isArray(data?.days) ? data.days : []
    biggest.value = data?.biggest || null
  } catch {
    // The strip is a summary; the front page under it stands without it.
    days.value = []
    biggest.value = null
  }
}
onMounted(load)
watch(lang, load)

const latest = computed(() => days.value[0] || null)
const earlier = computed(() => days.value.slice(1, 1 + EARLIER))

const loc = () => (locale.value === 'en' ? 'en-GB' : locale.value)

/** "Thursday, 4 December": the day is a date, not "yesterday", because
 *  it is the last day anything was published, which a weekend moves. */
function longDay(iso) {
  try {
    return new Date(`${iso}T12:00:00Z`).toLocaleDateString(loc(), {
      weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC',
    })
  } catch {
    return iso
  }
}
function shortDay(iso) {
  try {
    return new Date(`${iso}T12:00:00Z`).toLocaleDateString(loc(), {
      weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC',
    })
  } catch {
    return iso
  }
}
function count(n) {
  try {
    return new Intl.NumberFormat(locale.value).format(n)
  } catch {
    return String(n)
  }
}
function money(v) {
  try {
    return new Intl.NumberFormat(locale.value, {
      style: 'currency', currency: 'EUR', notation: 'compact', maximumFractionDigits: 1,
    }).format(v)
  } catch {
    return `${Math.round(v)} EUR`
  }
}

const biggestCountry = computed(() => {
  const a3 = biggest.value?.country
  const iso = alpha2Of(a3)
  if (!iso) return null
  return { flag: flagOf(iso), name: countryName(a3, iso, a3, locale.value) }
})
const biggestLink = computed(() => {
  const id = biggest.value ? contractId(biggest.value) : null
  return id ? contractPath(id) : null
})
const biggestHint = computed(() => (biggest.value?.title_original
  ? t('title_translation.hint', { original: biggest.value.title_original })
  : undefined))
</script>

<template>
  <section v-if="latest" class="figs" data-testid="front-figures" :aria-label="$t('front.figures_label')">
    <div class="figs-latest" data-testid="front-figures-latest">
      <p class="figs-day">{{ longDay(latest.date) }}</p>
      <dl class="figs-stats">
        <div class="figs-stat">
          <dt>{{ $t('front.stat_contracts') }}</dt>
          <dd data-testid="front-figures-contracts">{{ count(latest.contracts) }}</dd>
        </div>
        <div class="figs-stat">
          <dt>{{ $t('front.stat_value') }}</dt>
          <dd data-testid="front-figures-value">{{ money(latest.value_eur) }}</dd>
        </div>
        <div class="figs-stat">
          <dt>{{ $t('front.stat_countries') }}</dt>
          <dd data-testid="front-figures-countries">{{ count(latest.countries) }}</dd>
        </div>
      </dl>
    </div>

    <div v-if="biggest" class="figs-biggest" data-testid="front-figures-biggest">
      <p class="figs-kicker">{{ $t('front.biggest_of_day') }}</p>
      <p class="figs-biggest-figures">
        <strong>{{ money(biggest.value_eur) }}</strong>
        <span v-if="biggestCountry" class="figs-muted">
          <span aria-hidden="true">{{ biggestCountry.flag }}</span> {{ biggestCountry.name }}
        </span>
      </p>
      <router-link
        v-if="biggestLink"
        :to="biggestLink"
        class="figs-biggest-title"
        :title="biggestHint"
        data-testid="front-figures-biggest-link"
      >{{ biggest.title }}</router-link>
      <p v-else class="figs-biggest-title" :title="biggestHint">{{ biggest.title }}</p>
      <p v-if="biggest.authority" class="figs-muted figs-buyer">{{ biggest.authority }}</p>
    </div>

    <div v-if="earlier.length" class="figs-earlier">
      <p class="figs-kicker">{{ $t('front.earlier_days') }}</p>
      <ol class="figs-days">
        <li v-for="d in earlier" :key="d.date" class="figs-chip" :data-testid="`front-figures-day-${d.date}`">
          <span class="figs-chip-day">{{ shortDay(d.date) }}</span>
          <strong class="figs-chip-value">{{ money(d.value_eur) }}</strong>
          <span class="figs-muted">{{ $t('front.stat_contracts') }}: {{ count(d.contracts) }}</span>
        </li>
      </ol>
    </div>
  </section>
</template>

<style scoped>
.figs {
  display: grid;
  gap: 1rem 1.5rem;
  padding: 1rem 1.1rem;
  border-radius: var(--radius);
  background: var(--surface);
  border: 1px solid var(--border);
  border-top: 3px solid var(--accent);
}
@media (min-width: 1100px) {
  .figs { grid-template-columns: minmax(0, 1.1fr) minmax(0, 1fr) minmax(0, 1.2fr); align-items: start; }
}
.figs-day {
  margin: 0 0 0.5rem;
  font-size: 0.8rem;
  font-weight: 700;
  letter-spacing: 0.03em;
  text-transform: uppercase;
  color: var(--muted);
}
.figs-kicker {
  margin: 0 0 0.35rem;
  font-size: 0.75rem;
  font-weight: 700;
  letter-spacing: 0.03em;
  text-transform: uppercase;
  color: var(--muted);
}
.figs-stats { display: flex; flex-wrap: wrap; gap: 0.5rem 1.5rem; margin: 0; }
.figs-stat { min-width: 0; }
.figs-stat dt { font-size: 0.75rem; color: var(--muted); }
.figs-stat dd {
  margin: 0;
  font-size: 1.6rem;
  font-weight: 800;
  line-height: 1.1;
  color: var(--text);
  font-variant-numeric: tabular-nums;
}
.figs-biggest { min-width: 0; }
.figs-biggest-figures { display: flex; flex-wrap: wrap; align-items: baseline; gap: 0.2rem 0.6rem; margin: 0 0 0.15rem; }
.figs-biggest-figures strong { font-size: 1.1rem; color: var(--text); font-variant-numeric: tabular-nums; }
.figs-biggest-title {
  display: -webkit-box;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
  overflow: hidden;
  margin: 0;
  font-size: 0.92rem;
  font-weight: 600;
  line-height: 1.35;
  color: var(--text);
  text-decoration: none;
}
a.figs-biggest-title:hover { text-decoration: underline; }
.figs-muted { font-size: 0.78rem; color: var(--muted); }
.figs-buyer { margin: 0.2rem 0 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.figs-earlier { min-width: 0; }
/* On a phone the earlier days scroll sideways, under the thumb, rather
   than stacking four more rows above the stories. */
.figs-days {
  display: flex;
  gap: 0.5rem;
  margin: 0;
  padding: 0 0 0.25rem;
  list-style: none;
  overflow-x: auto;
  overscroll-behavior-x: contain;
  scrollbar-width: thin;
}
@media (min-width: 1100px) {
  .figs-days { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); overflow: visible; }
}
.figs-chip {
  display: flex;
  flex-direction: column;
  gap: 0.05rem;
  flex: 0 0 auto;
  min-width: 8.5rem;
  padding: 0.45rem 0.6rem;
  border: 1px solid var(--border);
  border-radius: var(--radius);
  background: var(--bg);
}
.figs-chip-day { font-size: 0.75rem; color: var(--muted); }
.figs-chip-value { font-size: 0.95rem; color: var(--text); font-variant-numeric: tabular-nums; }
</style>
