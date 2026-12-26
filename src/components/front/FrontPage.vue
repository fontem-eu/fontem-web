<script setup>
/**
 * The top of the home page: a front page above the feed.
 *
 * Why (2026-12-05): the home page was one list of identical cards, most
 * of them notices in a language the reader may not read, and the data
 * stories — the site's own writing — first appeared on the second screen,
 * looking like everything else. Compared with a news portal's front page,
 * what was missing was a lead, a ranking and something close to home.
 *
 *   figures    the latest day's contracts at a glance (FiguresStrip)
 *   lead       the newest data story, big, and two more under it
 *   biggest    Europe's five biggest contracts of the last seven days
 *   local      the visitor's country: its four biggest of the last two
 *              weeks, and the way into that country's pages
 *
 * The feed itself follows as "Latest". This component only reads what the
 * feed already serves (see useFrontPage), and draws its own cards with its
 * own test ids: the feed's cards and ids stay one of a kind on the page.
 */
import { computed, onMounted, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useLang } from '../../composables/useLang.js'
import { useFrontPage } from './useFrontPage.js'
import FiguresStrip from './FiguresStrip.vue'
import ThemeChips from './ThemeChips.vue'
import { alpha2Of } from '../../utils/countryCodes.js'
import { countryName, flagOf } from '../country/countryNames.js'

const { t, locale } = useI18n()
const { lang } = useLang()
const { stories, biggest, themes, local, region, load } = useFrontPage()

onMounted(load)
// Titles and buyers come in the reader's language: a new language, a new page.
watch(lang, () => load())

const lead = computed(() => stories.value[0] || null)
const moreStories = computed(() => stories.value.slice(1))

/** NUTS uses EL for Greece and UK for the United Kingdom; ISO does not. */
const NUTS_TO_ISO = { EL: 'GR', UK: 'GB' }
function isoOfNuts(nuts) {
  const p = typeof nuts === 'string' ? nuts.slice(0, 2).toUpperCase() : ''
  return NUTS_TO_ISO[p] || (/^[A-Z]{2}$/.test(p) ? p : null)
}
function countryOfItem(item) {
  const iso = isoOfNuts(item.nuts?.[0])
  if (!iso) return null
  return { flag: flagOf(iso), name: countryName(iso, iso, iso, locale.value) }
}

/**
 * The member states: wealth and public finance exist for them only (the
 * country page draws those tabs for them alone, CountryView).
 */
const MEMBER_STATES = new Set([
  'AUT', 'BEL', 'BGR', 'HRV', 'CYP', 'CZE', 'DNK', 'EST', 'FIN', 'FRA', 'DEU', 'GRC', 'HUN', 'IRL',
  'ITA', 'LVA', 'LTU', 'LUX', 'MLT', 'NLD', 'POL', 'PRT', 'ROU', 'SVK', 'SVN', 'ESP', 'SWE',
])

const here = computed(() => {
  if (!region.value) return null
  const a3 = region.value.alpha3
  const iso = alpha2Of(a3)
  return { a3, flag: flagOf(iso), name: iso ? countryName(a3, iso, a3, locale.value) : a3 }
})

const countryLinks = computed(() => {
  if (!here.value) return []
  const base = `/country/${here.value.a3}`
  return [
    { key: 'overview', to: base, label: t('country.overview') },
    { key: 'imports', to: `${base}/imports`, label: t('country.imports') },
    ...(MEMBER_STATES.has(here.value.a3) ? [
      { key: 'wealth', to: `${base}/wealth`, label: t('country.wealth') },
      { key: 'finance', to: `${base}/finance`, label: t('country.finance') },
      { key: 'contracts', to: `${base}/contracts`, label: t('country.contracts') },
    ] : []),
    { key: 'ownership', to: `${base}/ownership`, label: t('country.ownership') },
    { key: 'spending', to: '/spending', label: t('front.who_wins') },
  ]
})

function money(item) {
  const v = Number(item.facets?.value_eur ?? item.rank_value)
  try {
    return new Intl.NumberFormat(locale.value, {
      style: 'currency', currency: 'EUR', notation: 'compact', maximumFractionDigits: 1,
    }).format(v)
  } catch {
    return `${Math.round(v)} EUR`
  }
}

function dateOf(raw, withYear = false) {
  if (!raw) return ''
  try {
    return new Date(raw).toLocaleDateString(locale.value === 'en' ? 'en-GB' : locale.value, {
      day: 'numeric', month: 'short', ...(withYear ? { year: 'numeric' } : {}),
    })
  } catch {
    return ''
  }
}

const headline = (item) => item.facets?.headline || item.summary || ''
/** On hover, what the source published, when the headline is a translation. */
const headlineHint = (item) => (item.facets?.headline_original
  ? t('title_translation.hint', { original: item.facets.headline_original })
  : undefined)
const buyer = (item) => item.facets?.from || ''
const winners = (item) => {
  const to = Array.isArray(item.facets?.to) ? item.facets.to : []
  if (!to.length) return ''
  const more = Number(item.facets?.to_more) || 0
  return more ? `${to.join(', ')} +${more}` : to.join(', ')
}

const shown = computed(() => Boolean(lead.value || biggest.value.length || local.value.length))
</script>

<template>
  <section v-if="shown" class="front" data-testid="front-page" :aria-label="$t('front.label')">
    <!-- The latest day's contracts, at a glance: it loads on its own. -->
    <FiguresStrip />
    <div class="front-top" :class="{ 'front-top--two': lead && biggest.length }">
      <article v-if="lead" class="front-lead" data-testid="front-lead">
        <!-- The story's cover: one of its own charts, which its author chose. -->
        <router-link v-if="lead.cover_image" :to="`/stories/${lead.id}`" class="front-lead-cover-link" tabindex="-1" aria-hidden="true">
          <img :src="lead.cover_image" alt="" class="front-lead-cover" data-testid="front-lead-cover" loading="lazy" decoding="async">
        </router-link>
        <p class="front-kicker"><span aria-hidden="true">◆</span> {{ $t('feed.data_story') }}</p>
        <h2 class="front-lead-title">
          <router-link :to="`/stories/${lead.id}`" data-testid="front-lead-link">{{ lead.title }}</router-link>
        </h2>
        <p v-if="lead.abstract" class="front-lead-dek">{{ lead.abstract }}</p>
        <p class="front-lead-meta">
          <time v-if="lead.updated_at || lead.created_at">{{ dateOf(lead.updated_at || lead.created_at, true) }}</time>
          <span v-for="tag in (lead.tags || []).slice(0, 3)" :key="tag" class="front-tag">{{ tag }}</span>
        </p>
        <div v-if="moreStories.length" class="front-more">
          <h3 class="front-more-h">{{ $t('front.more_stories') }}</h3>
          <ul class="front-more-list">
            <li v-for="s in moreStories" :key="s.id">
              <router-link :to="`/stories/${s.id}`" :data-testid="`front-story-${s.id}`">{{ s.title }}</router-link>
            </li>
          </ul>
        </div>
      </article>

      <section v-if="biggest.length" class="front-rank" data-testid="front-biggest">
        <h2 class="front-h">{{ $t('front.biggest_title') }}</h2>
        <p class="front-sub">{{ $t('front.biggest_sub') }}</p>
        <ol class="front-rank-list">
          <li v-for="(c, i) in biggest" :key="c.item_id" class="front-rank-item" :data-testid="`front-biggest-${i + 1}`">
            <span class="front-rank-n" aria-hidden="true">{{ i + 1 }}</span>
            <div class="front-rank-body">
              <p class="front-rank-figures">
                <strong class="front-amount">{{ money(c) }}</strong>
                <span v-if="countryOfItem(c)" class="front-country" :title="countryOfItem(c).name">
                  <span aria-hidden="true">{{ countryOfItem(c).flag }}</span>
                  {{ countryOfItem(c).name }}
                </span>
              </p>
              <router-link
                v-if="c._link.kind === 'internal'"
                :to="c._link.to"
                class="front-rank-title"
                :title="headlineHint(c)"
                :data-testid="`front-biggest-link-${i + 1}`"
              >{{ headline(c) }}</router-link>
              <p v-else class="front-rank-title" :title="headlineHint(c)">{{ headline(c) }}</p>
              <p v-if="buyer(c)" class="front-parties">
                {{ buyer(c) }}<template v-if="winners(c)">{{ ' ' }}<span aria-hidden="true">→</span>{{ ' ' + winners(c) }}</template>
              </p>
            </div>
          </li>
        </ol>
      </section>
    </div>

    <!-- What Europe is buying: each chip opens the feed on one CPV division. -->
    <ThemeChips v-if="themes.length" :codes="themes" />

    <section v-if="here && local.length" class="front-local" data-testid="front-local">
      <h2 class="front-h">
        <span aria-hidden="true">{{ here.flag }}</span> {{ here.name }}
      </h2>
      <p class="front-sub">{{ $t('front.local_sub') }}</p>
      <ul class="front-local-grid">
        <li v-for="(c, i) in local" :key="c.item_id" class="front-card" :data-testid="`front-local-${i + 1}`">
          <p class="front-card-figures">
            <strong class="front-amount">{{ money(c) }}</strong>
            <time v-if="c.item_time" class="front-date">{{ dateOf(c.item_time) }}</time>
          </p>
          <router-link
            v-if="c._link.kind === 'internal'"
            :to="c._link.to"
            class="front-card-title"
            :title="headlineHint(c)"
            :data-testid="`front-local-link-${i + 1}`"
          >{{ headline(c) }}</router-link>
          <p v-else class="front-card-title" :title="headlineHint(c)">{{ headline(c) }}</p>
          <p v-if="buyer(c)" class="front-parties">
            {{ buyer(c) }}<template v-if="winners(c)">{{ ' ' }}<span aria-hidden="true">→</span>{{ ' ' + winners(c) }}</template>
          </p>
        </li>
      </ul>
      <nav class="front-country-links" :aria-label="$t('country.sections')" data-testid="front-country-links">
        <router-link
          v-for="l in countryLinks"
          :key="l.key"
          :to="l.to"
          class="front-chip"
          :data-testid="`front-country-${l.key}`"
        >{{ l.label }}</router-link>
      </nav>
    </section>
  </section>
</template>

<style scoped>
.front {
  /* The feed's gold for data stories (feed-card.css): a person wrote it. */
  --front-story: #8f5e00;
  display: flex;
  flex-direction: column;
  gap: 1.75rem;
  margin: 0 0 2rem;
}
:global(.dark .front) { --front-story: #f0c04a; }
.front-top { display: grid; gap: 1.75rem; }
@media (min-width: 1100px) {
  .front-top--two { grid-template-columns: minmax(0, 1.55fr) minmax(0, 1fr); align-items: start; }
}

/* ── Lead ─────────────────────────────────────────────── */
.front-lead {
  padding: 1.25rem 1.25rem 1.1rem;
  background: var(--surface);
  border: 1px solid var(--border);
  border-left: 4px solid var(--front-story);
  border-radius: var(--radius);
}
.front-lead-cover-link { display: block; margin: -0.25rem 0 0.9rem; }
.front-lead-cover {
  display: block; width: 100%; height: auto; max-height: 300px; object-fit: contain;
  border-radius: var(--radius); background: var(--bg, transparent);
}
.front-kicker {
  margin: 0 0 0.5rem;
  font-size: 0.75rem;
  font-weight: 700;
  letter-spacing: 0.04em;
  text-transform: uppercase;
  color: var(--front-story);
}
.front-lead-title {
  margin: 0 0 0.6rem;
  font-size: clamp(1.35rem, 1.1rem + 1.2vw, 1.9rem);
  line-height: 1.2;
  font-weight: 750;
}
.front-lead-title a { color: var(--text); text-decoration: none; }
.front-lead-title a:hover { text-decoration: underline; }
.front-lead-dek {
  margin: 0 0 0.75rem;
  font-size: 1rem;
  line-height: 1.5;
  color: var(--text);
  display: -webkit-box;
  -webkit-line-clamp: 5;
  -webkit-box-orient: vertical;
  overflow: hidden;
}
.front-lead-meta {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.4rem 0.6rem;
  margin: 0;
  font-size: 0.8rem;
  color: var(--muted);
}
.front-tag {
  padding: 0.1rem 0.5rem;
  border-radius: var(--radius-sm);
  background: color-mix(in srgb, var(--accent) 10%, transparent);
  color: var(--text);
}
.front-more { margin-top: 1rem; padding-top: 0.85rem; border-top: 1px solid var(--border); }
.front-more-h {
  margin: 0 0 0.4rem;
  font-size: 0.75rem;
  font-weight: 700;
  letter-spacing: 0.04em;
  text-transform: uppercase;
  color: var(--muted);
}
.front-more-list { margin: 0; padding: 0; list-style: none; display: grid; gap: 0.45rem; }
.front-more-list a { color: var(--text); font-weight: 600; text-decoration: none; line-height: 1.35; }
.front-more-list a:hover { text-decoration: underline; }

/* ── Section heads ────────────────────────────────────── */
.front-h { margin: 0; font-size: 1.15rem; font-weight: 750; color: var(--text); }
.front-sub { margin: 0.15rem 0 0.75rem; font-size: 0.8rem; color: var(--muted); }

/* ── Ranking ──────────────────────────────────────────── */
.front-rank-list { margin: 0; padding: 0; list-style: none; display: grid; gap: 0.15rem; }
.front-rank-item {
  display: grid;
  grid-template-columns: 2rem minmax(0, 1fr);
  gap: 0.5rem;
  padding: 0.6rem 0;
  border-top: 1px solid var(--border);
}
.front-rank-item:first-child { border-top: 0; padding-top: 0.2rem; }
.front-rank-n {
  font-size: 1.6rem;
  font-weight: 800;
  line-height: 1;
  color: var(--accent);
  font-variant-numeric: tabular-nums;
}
.front-rank-body { min-width: 0; }
.front-rank-figures, .front-card-figures {
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  gap: 0.2rem 0.6rem;
  margin: 0 0 0.15rem;
}
.front-amount { font-size: 1.05rem; font-weight: 750; color: var(--text); font-variant-numeric: tabular-nums; }
.front-country, .front-date { font-size: 0.78rem; color: var(--muted); }
.front-rank-title, .front-card-title {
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
a.front-rank-title:hover, a.front-card-title:hover { text-decoration: underline; }
.front-parties {
  margin: 0.2rem 0 0;
  font-size: 0.78rem;
  color: var(--muted);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

/* ── The visitor's country ────────────────────────────── */
.front-local {
  padding: 1rem 1.1rem 1.1rem;
  border-radius: var(--radius);
  background: color-mix(in srgb, var(--accent) 6%, var(--surface));
  border: 1px solid var(--border);
}
.front-local-grid {
  margin: 0 0 0.9rem;
  padding: 0;
  list-style: none;
  display: grid;
  gap: 0.75rem;
  grid-template-columns: repeat(auto-fill, minmax(min(100%, 15rem), 1fr));
}
.front-card {
  padding: 0.75rem 0.85rem;
  background: var(--surface);
  border: 1px solid var(--border);
  border-radius: var(--radius);
  min-width: 0;
}
.front-country-links { display: flex; flex-wrap: wrap; gap: 0.4rem; }
.front-chip {
  padding: 0.3rem 0.75rem;
  border: 1px solid var(--border);
  border-radius: var(--radius-sm);
  background: var(--surface);
  color: var(--text);
  font-size: 0.82rem;
  text-decoration: none;
}
.front-chip:hover, .front-chip:focus-visible {
  border-color: var(--accent);
  color: var(--accent);
}
</style>
