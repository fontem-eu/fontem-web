<script setup>
/**
 * The European Parliament, for the people it represents (owner, 2026-12-18:
 * "a page for the EU citizens to see what their parliament has been doing").
 *
 * At the top, the Parliament today: how many members from how many
 * countries, the term, and what its plenary has done in it, in numbers. Then
 * its seats as the chamber draws them, a wedge per political group, each
 * group with its countries and largest national parties, and the seats by
 * country. Below, three tabs: the members (sitting now or before, by group,
 * country or name), the latest votes on whole texts with how each group
 * voted, and the latest debates.
 *
 * Everything is the Parliament's public record, as the graph API serves it
 * (fontem-api /parliament/*, /debates). A filter is in the URL, so a group's
 * members or a country's can be linked to.
 */
import { computed, onMounted, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { useI18n } from 'vue-i18n'
import { getParliament, listDebates, listFinalVotes, listMembers } from '../api/parliament.js'
import { useLang } from '../composables/useLang.js'
import { usePagedList } from '../composables/usePagedList.js'
import { alpha2Of } from '../utils/countryCodes.js'
import { countryName, flagOf } from '../components/country/countryNames.js'
import DebateRow from '../components/parliament/DebateRow.vue'
import GroupBadge from '../components/parliament/GroupBadge.vue'
import GroupVoteBars from '../components/parliament/GroupVoteBars.vue'
import Hemicycle from '../components/parliament/Hemicycle.vue'
import PagedList from '../components/parliament/PagedList.vue'
import PoliticianIdentity from '../components/parliament/PoliticianIdentity.vue'
import VoteRow from '../components/parliament/VoteRow.vue'
import { dayLabel, groupColour } from '../components/parliament/groups.js'

defineOptions({ name: 'ParliamentView' })

const route = useRoute()
const router = useRouter()
const { t, locale } = useI18n()
const { lang } = useLang()

const state = ref('loading')
const overview = ref(null)
const number = (n) => new Intl.NumberFormat(locale.value).format(n || 0)
const percent = (share) => new Intl.NumberFormat(locale.value, { style: 'percent', maximumFractionDigits: 1 }).format(share || 0)

async function load() {
  state.value = 'loading'
  try {
    overview.value = await getParliament()
    state.value = 'ready'
  } catch {
    state.value = 'error'
  }
}

const seats = computed(() => overview.value?.seats || { total: 0, groups: [], countries: [] })
const groups = computed(() => seats.value.groups.filter((g) => g.code))
const activity = computed(() => overview.value?.activity || {})
const term = computed(() => overview.value?.term || {})
const STATS = ['sittings', 'debates', 'speeches', 'votes', 'adopted']
const country = (code) => {
  const a2 = alpha2Of(code)
  return { flag: flagOf(a2), name: countryName(code, a2, code, locale.value) }
}
const hemicycleLabel = computed(() => t('parliament.hub.hemicycle_label', {
  seats: number(seats.value.total),
  groups: groups.value.map((g) => `${g.code} ${number(g.seats)}`).join(', '),
}))

// ── What the URL says: the tab and the members' filters ─────────────────
const TABS = ['members', 'votes', 'debates']
const q = (name) => (typeof route.query[name] === 'string' ? route.query[name] : '')
const tab = computed(() => (TABS.includes(q('tab')) ? q('tab') : 'members'))
const filters = computed(() => ({
  status: q('status') === 'former' ? 'former' : 'current',
  group: q('group'), country: q('country'), q: q('q'),
}))
function setQuery(changes) {
  const query = { ...route.query, ...changes }
  for (const [key, value] of Object.entries(query)) if (!value) delete query[key]
  router.replace({ query })
}
const setTab = (key) => setQuery({ tab: key === 'members' ? '' : key })
function pickGroup(code) {
  setQuery({ group: code, tab: '' })
}
function pickCountry(code) {
  setQuery({ country: code === filters.value.country ? '' : code, tab: '' })
}
const searchText = ref(filters.value.q)
let typing = null
watch(searchText, (text) => {
  clearTimeout(typing)
  typing = setTimeout(() => setQuery({ q: text.trim() }), 300)
})

const members = usePagedList((offset) => listMembers({ ...filters.value, offset }))
const votes = usePagedList((offset) => listFinalVotes({ offset }))
const debates = usePagedList((offset) => listDebates({ offset }))
const LISTS = { members, votes, debates }
let loaded = new Set()
function show(key) {
  if (loaded.has(key)) return
  loaded.add(key)
  LISTS[key].reset()
}

onMounted(() => {
  document.title = `${t('parliament.hub.title')} | Dargle`
  load()
  show(tab.value)
})
watch(tab, show)
watch(filters, () => { if (loaded.has('members')) members.reset() })
// Titles are in the reader's language: another language, the lists again.
watch(lang, () => {
  loaded = new Set()
  show(tab.value)
})

const SIDES = ['for', 'against', 'abstention']
/** A group's majority in a vote: the side most of its members took. */
const majority = (row) => SIDES.reduce((best, side) => ((row[side] || 0) > (row[best] || 0) ? side : best), 'for')
const named = (rows) => rows.filter((row) => row.group)
</script>

<template>
  <main class="ep" data-testid="parliament-view">
    <header class="ep-hero">
      <p class="ep-eyebrow">{{ t('parliament.hub.eyebrow') }}</p>
      <h1>{{ t('parliament.hub.title') }}</h1>
      <p class="ep-lede">{{ t('parliament.hub.lede') }}</p>
      <p v-if="state === 'loading'" class="ep-note">{{ t('app.loading') }}</p>
      <p v-else-if="state === 'error'" class="ep-note" role="alert" data-testid="parliament-failed">{{ t('parliament.load_error') }}</p>
      <template v-else>
        <p class="ep-term" data-testid="parliament-term">
          {{ t('parliament.hub.members_from', { seats: number(seats.total), countries: number(seats.countries.length) }) }}
          <span v-if="term.number"> · {{ t('parliament.hub.term', { n: term.number, date: dayLabel(term.since, locale) }) }}</span>
          <span v-if="activity.last_sitting"> · {{ t('parliament.hub.last_sitting', { date: dayLabel(activity.last_sitting, locale) }) }}</span>
        </p>
        <dl class="ep-stats" data-testid="parliament-stats">
          <div v-for="key in STATS" :key="key" class="ep-stat">
            <dt>{{ t(`parliament.hub.stat.${key}`) }}</dt>
            <dd>{{ number(activity[key]) }}</dd>
          </div>
        </dl>
        <p class="ep-note">{{ t('parliament.hub.stats_note') }}</p>
      </template>
    </header>

    <section v-if="state === 'ready'" class="ep-seats" :aria-label="t('parliament.hub.seats_title')">
      <h2>{{ t('parliament.hub.seats_title') }}</h2>
      <p class="ep-note">{{ t('parliament.hub.seats_note') }}</p>
      <Hemicycle :groups="groups" :selected="filters.group" :label="hemicycleLabel" @select="pickGroup" />
      <ul class="ep-groups" data-testid="parliament-groups">
        <li v-for="g in groups" :key="g.code">
          <button
            type="button"
            class="ep-group"
            :class="{ 'ep-group--on': filters.group === g.code }"
            :aria-pressed="filters.group === g.code"
            :style="{ '--group': groupColour(g.code) }"
            :data-testid="`parliament-group-${g.code}`"
            @click="pickGroup(filters.group === g.code ? '' : g.code)"
          >
            <span class="ep-group-head">
              <GroupBadge :code="g.code" :name="g.name || ''" />
              <strong>{{ t('parliament.hub.seats_n', { n: number(g.seats) }) }}</strong>
              <span class="ep-muted">{{ percent(g.share) }}</span>
            </span>
            <span class="ep-group-name" translate="no">{{ g.name }}</span>
            <span class="ep-muted">{{ t('parliament.hub.countries_n', { n: number(g.countries) }) }}</span>
            <span v-if="g.parties.length" class="ep-parties" translate="no">
              {{ g.parties.map((p) => `${p.name || p.code} (${number(p.seats)})`).join(' · ') }}
            </span>
          </button>
        </li>
      </ul>
      <details class="ep-countries" data-testid="parliament-countries">
        <summary>{{ t('parliament.hub.countries_title') }}</summary>
        <ul>
          <li v-for="c in seats.countries" :key="c.country">
            <button
              type="button"
              class="ep-country"
              :class="{ 'ep-country--on': filters.country === c.country }"
              :aria-pressed="filters.country === c.country"
              :data-testid="`parliament-country-${c.country}`"
              @click="pickCountry(c.country)"
            >
              <span aria-hidden="true">{{ country(c.country).flag }}</span>
              <span>{{ country(c.country).name }}</span>
              <strong>{{ number(c.seats) }}</strong>
            </button>
          </li>
        </ul>
      </details>
    </section>

    <div class="ep-tabs" role="tablist" :aria-label="t('parliament.hub.title')">
      <button
        v-for="key in TABS"
        :id="`ep-tab-${key}`"
        :key="key"
        type="button"
        role="tab"
        class="ep-tab"
        :aria-selected="tab === key"
        aria-controls="ep-panel"
        :data-testid="`parliament-tab-${key}`"
        @click="setTab(key)"
      >{{ t(`parliament.hub.tab.${key}`) }}</button>
    </div>

    <section id="ep-panel" role="tabpanel" :aria-labelledby="`ep-tab-${tab}`">
      <template v-if="tab === 'members'">
        <div class="ep-filters">
          <input
            v-model="searchText"
            type="search"
            class="ep-search"
            :placeholder="t('parliament.hub.search')"
            :aria-label="t('parliament.hub.search')"
            data-testid="parliament-search"
          >
          <select
            :value="filters.group"
            :aria-label="t('parliament.hub.all_groups')"
            data-testid="parliament-filter-group"
            @change="pickGroup($event.target.value)"
          >
            <option value="">{{ t('parliament.hub.all_groups') }}</option>
            <option v-for="g in groups" :key="g.code" :value="g.code" translate="no">{{ g.code }}</option>
          </select>
          <select
            :value="filters.country"
            :aria-label="t('parliament.hub.all_countries')"
            data-testid="parliament-filter-country"
            @change="setQuery({ country: $event.target.value })"
          >
            <option value="">{{ t('parliament.hub.all_countries') }}</option>
            <option v-for="c in seats.countries" :key="c.country" :value="c.country">{{ country(c.country).name }}</option>
          </select>
          <span class="ep-status" role="group" :aria-label="t('parliament.hub.status')">
            <button
              v-for="key in ['current', 'former']"
              :key="key"
              type="button"
              class="ep-chip"
              :aria-pressed="filters.status === key"
              :data-testid="`parliament-status-${key}`"
              @click="setQuery({ status: key === 'former' ? 'former' : '' })"
            >{{ t(`parliament.hub.${key}`) }}</button>
          </span>
        </div>
        <p v-if="members.total.value != null" class="ep-note" data-testid="parliament-members-total">
          {{ t('parliament.hub.members_n', { n: number(members.total.value) }) }}
        </p>
        <PagedList v-slot="{ item }" :list="members" name="members">
          <router-link class="ep-member" :to="`/politician/${encodeURIComponent(item.person_id)}`" data-testid="parliament-member">
            <PoliticianIdentity :person="item" />
            <span v-if="filters.status === 'former' && item.until" class="ep-muted">
              {{ t('parliament.hub.until', { date: dayLabel(item.until, locale) }) }}
            </span>
          </router-link>
        </PagedList>
      </template>

      <template v-else-if="tab === 'votes'">
        <p class="ep-note">{{ t('parliament.hub.votes_note') }}</p>
        <PagedList v-slot="{ item }" :list="votes" name="votes">
          <article class="ep-vote" data-testid="parliament-vote">
            <VoteRow :vote="item" />
            <p v-if="named(item.groups || []).length" class="ep-majorities" data-testid="parliament-vote-majorities">
              <span
                v-for="row in named(item.groups)"
                :key="row.group"
                class="ep-majority"
                :class="`ep-majority--${majority(row)}`"
                :title="t(`parliament.position.${majority(row)}`)"
              >
                <span class="ep-dot" :style="{ background: groupColour(row.group) }" aria-hidden="true" />
                <span translate="no">{{ row.group }}</span>
                <span class="ep-sr">: {{ t(`parliament.position.${majority(row)}`) }}</span>
              </span>
            </p>
            <details v-if="item.groups?.length">
              <summary>{{ t('parliament.hub.how_groups_voted') }}</summary>
              <GroupVoteBars :groups="item.groups" />
            </details>
          </article>
        </PagedList>
      </template>

      <template v-else>
        <p class="ep-note">{{ t('parliament.debates_sub') }}</p>
        <PagedList v-slot="{ item }" :list="debates" name="hub-debates">
          <DebateRow :debate="item" />
        </PagedList>
        <router-link class="ep-all" to="/debates" data-testid="parliament-all-debates">{{ t('parliament.hub.all_debates') }}</router-link>
      </template>
    </section>
  </main>
</template>

<style scoped>
.ep { max-width: 980px; margin: 0 auto; padding: 1.5rem 1rem 3rem; }
.ep-hero { margin-bottom: 1.5rem; }
.ep-eyebrow { margin: 0; text-transform: uppercase; letter-spacing: 0.08em; font-size: 0.75rem; font-weight: 700; color: var(--accent); }
.ep h1 { margin: 0.15rem 0 0.35rem; font-size: 1.9rem; line-height: 1.2; }
.ep h2 { margin: 0 0 0.25rem; font-size: 1.25rem; }
.ep-lede { margin: 0 0 0.6rem; font-size: 1.05rem; color: var(--text); max-width: 46rem; }
.ep-term { margin: 0 0 1rem; color: var(--muted); }
.ep-note { margin: 0.25rem 0 0.75rem; color: var(--muted); font-size: 0.88rem; }
.ep-muted { color: var(--muted); font-size: 0.85rem; }
.ep-stats { display: grid; grid-template-columns: repeat(auto-fit, minmax(8.5rem, 1fr)); gap: 0.6rem; margin: 0; }
.ep-stat { border: 1px solid var(--border); border-radius: var(--radius); padding: 0.7rem 0.85rem; background: var(--surface, transparent); }
.ep-stat dt { font-size: 0.8rem; color: var(--muted); }
.ep-stat dd { margin: 0.15rem 0 0; font-size: 1.45rem; font-weight: 700; font-variant-numeric: tabular-nums; }
.ep-seats { margin: 0 0 1.75rem; }
.ep-groups { list-style: none; margin: 1rem 0 0; padding: 0; display: grid; grid-template-columns: repeat(auto-fill, minmax(14rem, 1fr)); gap: 0.6rem; }
.ep-group {
  width: 100%; height: 100%; text-align: left; display: flex; flex-direction: column; gap: 0.3rem;
  padding: 0.75rem 0.85rem; border: 1px solid var(--border); border-left: 4px solid var(--group);
  border-radius: var(--radius); background: var(--surface, transparent); color: var(--text); cursor: pointer; font: inherit;
}
.ep-group:hover, .ep-group--on { border-color: var(--group); box-shadow: 0 0 0 1px var(--group) inset; }
.ep-group-head { display: flex; align-items: center; gap: 0.5rem; flex-wrap: wrap; }
.ep-group-name { font-size: 0.85rem; line-height: 1.3; }
.ep-parties { font-size: 0.78rem; color: var(--muted); line-height: 1.35; }
.ep-countries { margin-top: 1rem; }
.ep-countries summary { cursor: pointer; font-weight: 600; }
.ep-countries ul { list-style: none; margin: 0.6rem 0 0; padding: 0; display: grid; grid-template-columns: repeat(auto-fill, minmax(11rem, 1fr)); gap: 0.35rem; }
.ep-country {
  width: 100%; display: flex; align-items: center; gap: 0.45rem; padding: 0.35rem 0.55rem; font: inherit; font-size: 0.88rem;
  border: 1px solid var(--border); border-radius: var(--radius); background: none; color: var(--text); cursor: pointer; text-align: left;
}
.ep-country strong { margin-left: auto; font-variant-numeric: tabular-nums; }
.ep-country--on { border-color: var(--accent); box-shadow: 0 0 0 1px var(--accent) inset; }
.ep-tabs { display: flex; gap: 0.25rem; border-bottom: 1px solid var(--border); margin: 0 0 1rem; overflow-x: auto; }
.ep-tab {
  padding: 0.55rem 0.9rem; background: none; border: 0; border-bottom: 2px solid transparent; color: var(--muted);
  font: inherit; font-weight: 600; cursor: pointer; white-space: nowrap;
}
.ep-tab[aria-selected='true'] { color: var(--text); border-bottom-color: var(--accent); }
.ep-filters { display: flex; flex-wrap: wrap; gap: 0.5rem; align-items: center; margin-bottom: 0.5rem; }
.ep-search { flex: 1 1 14rem; min-width: 0; }
.ep-search, .ep-filters select { padding: 0.45rem 0.6rem; border: 1px solid var(--border); border-radius: var(--radius); background: var(--surface, transparent); color: var(--text); font: inherit; }
.ep-status { display: inline-flex; gap: 0.25rem; }
.ep-chip { padding: 0.35rem 0.7rem; border: 1px solid var(--border); border-radius: var(--radius-sm); background: none; color: var(--text); font: inherit; font-size: 0.85rem; cursor: pointer; }
.ep-chip[aria-pressed='true'] { background: var(--accent); border-color: var(--accent); color: var(--on-accent); }
.ep-member { display: flex; flex-direction: column; gap: 0.2rem; padding: 0.7rem; border: 1px solid var(--border); border-radius: var(--radius); color: inherit; text-decoration: none; }
.ep-member:hover { border-color: var(--accent); }
.ep-vote { border-top: 1px solid var(--border); padding-bottom: 0.5rem; }
.ep-vote :deep(.vr) { border-top: 0; }
.ep-vote details summary { cursor: pointer; font-size: 0.85rem; color: var(--accent); }
.ep-majorities { display: flex; flex-wrap: wrap; gap: 0.3rem; margin: 0 0 0.4rem; }
.ep-majority { display: inline-flex; align-items: center; gap: 0.3rem; padding: 0.1rem 0.45rem; border-radius: var(--radius-sm); font-size: 0.78rem; font-weight: 600; border: 1px solid; }
.ep-majority--for { color: #2d7a3e; }
.ep-majority--against { color: #b03030; }
.ep-majority--abstention { color: var(--muted); }
:global(.dark) .ep-majority--for { color: #7cc98d; }
:global(.dark) .ep-majority--against { color: #f09a9a; }
.ep-dot { width: 0.55rem; height: 0.55rem; border-radius: 50%; }
.ep-sr { position: absolute; width: 1px; height: 1px; overflow: hidden; clip: rect(0 0 0 0); white-space: nowrap; }
.ep-all { display: inline-block; margin-top: 1rem; color: var(--accent); }
</style>
