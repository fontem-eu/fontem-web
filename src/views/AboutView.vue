<script setup>
/**
 * About — what the platform is + how to use it.
 *
 * Lifted out of the old HomeView when Feed became the landing.
 * Same content (Recently-Published carousel, "Try:" chips,
 * how-it-works grid) — same component for the carousel so any
 * future polish there flows through.
 *
 * Reachable from the footer link, not the top nav. The IA reading
 * is now: Stories (landing) → Spending → Map are the platform; the
 * About page is the explainer for new visitors.
 */
import { ref, onMounted } from 'vue'
import Wordmark from '../components/Wordmark.vue'
import RecentlyPublishedCarousel from '../components/RecentlyPublishedCarousel.vue'
import { listReports } from '../api/community.js'

// Each chip lands on a different part of the platform. Routes and searches
// only, never an entity id: all three ids this list used to hold had gone
// dead after re-ingests, with nothing to say so.
const EXAMPLE_CHIPS = [
  { key: 'company', labelKey: 'about.chip_company', to: '/search?q=Siemens' },
  { key: 'country', labelKey: 'about.chip_country', to: '/countries' },
  { key: 'story', labelKey: 'about.chip_story', to: '/?show=stories' },
  { key: 'map', labelKey: 'about.chip_map', to: '/map' },
]

// `gif` slot is reserved (CSS aspect-ratio 16/9). When the asset
// lands in public/ via a follow-up PR, set the path here and the
// slot un-hides without reflowing the surrounding layout.
const STEPS = [
  {
    key: 'search',
    nameKey: 'about.step_search_name',
    descKey: 'about.step_search_desc',
    svg: '<svg viewBox="0 0 24 24" width="32" height="32" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/></svg>',
    gif: null,
    gifAltKey: 'about.step_search_gif_alt',
  },
  {
    key: 'crosscheck',
    nameKey: 'about.step_crosscheck_name',
    descKey: 'about.step_crosscheck_desc',
    svg: '<svg viewBox="0 0 24 24" width="32" height="32" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M7 7H3v4"/><path d="M3 7l5 5"/><path d="M17 17h4v-4"/><path d="M21 17l-5-5"/></svg>',
    gif: null,
    gifAltKey: 'about.step_crosscheck_gif_alt',
  },
  {
    key: 'publish',
    nameKey: 'about.step_publish_name',
    descKey: 'about.step_publish_desc',
    svg: '<svg viewBox="0 0 24 24" width="32" height="32" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><path d="M14 2v6h6"/><path d="M9 14h6"/><path d="M9 18h4"/></svg>',
    gif: null,
    gifAltKey: 'about.step_publish_gif_alt',
  },
]

// The three principles under the mission statement: what we stand on
// (sourced), how we behave (neutral), and how far to trust it (gaps).
const VALUES = [
  { key: 'sourced', titleKey: 'about.value_sourced_title', descKey: 'about.value_sourced_desc' },
  { key: 'neutral', titleKey: 'about.value_neutral_title', descKey: 'about.value_neutral_desc' },
  { key: 'gaps', titleKey: 'about.value_gaps_title', descKey: 'about.value_gaps_desc' },
]

const recentStories = ref([])

onMounted(async () => {
  try {
    // 8 stories = ~40s carousel loop; long enough to read each
    // card without feeling stale.
    const data = await listReports({ scope: 'public', limit: 8 })
    recentStories.value = Array.isArray(data)
      ? data
      : (data?.stories ?? data?.reports ?? [])
  } catch {
    // Silent degrade — never a scary banner on the homepage.
  }
})
</script>

<template>
  <div class="mx-auto w-full max-w-3xl px-4 sm:px-6">
    <main>
      <div class="landing" data-testid="about">
        <div class="landing-card">
          <div class="landing-logo"><Wordmark size="lg" /></div>
          <p class="landing-hint">{{ $t('about.hero_lead') }}</p>
        </div>

        <!-- Order: why it exists, what's new, where to go next, how it
             works, who runs it and what the name means. -->
        <section class="landing-extra" data-testid="landing-extra">
          <!-- Mission / vision. Leads the page (above the living
               carousel) so a first-time visitor learns why Dargle
               exists before what's newest. -->
          <section class="mission" data-testid="mission">
            <h2 class="mission-title">{{ $t('about.mission_title') }}</h2>
            <p class="mission-lead">{{ $t('about.mission_lead') }}</p>
            <p class="mission-body">{{ $t('about.mission_body_1') }}</p>
            <p class="mission-body">{{ $t('about.mission_body_2') }}</p>
            <ul class="mission-values">
              <li
                v-for="v in VALUES"
                :key="v.key"
                class="mission-value"
                :data-testid="`mission-value-${v.key}`"
              >
                <span class="mission-value-title">{{ $t(v.titleKey) }}</span>
                <span class="mission-value-desc">{{ $t(v.descKey) }}</span>
              </li>
            </ul>
          </section>

          <section
            v-if="recentStories.length"
            class="recent-reports"
            data-testid="recent-stories"
          >
            <h2 class="recent-reports-title">{{ $t('about.recently_published') }}</h2>
            <RecentlyPublishedCarousel :stories="recentStories" />
            <router-link to="/" class="recent-reports-more">{{ $t('about.see_all_public_data_stories') }}</router-link>
          </section>

          <div class="example-chips" data-testid="example-chips">
            <span class="example-chips-label">{{ $t('about.try') }}</span>
            <router-link
              v-for="c in EXAMPLE_CHIPS"
              :key="c.key"
              :to="c.to"
              class="example-chip"
              :data-testid="`example-chip-${c.key}`"
            >{{ $t(c.labelKey) }}</router-link>
          </div>

          <section class="howitworks" data-testid="howitworks">
            <h2 class="howitworks-title">{{ $t('about.how_it_works') }}</h2>
            <div class="howitworks-grid">
              <div
                v-for="s in STEPS"
                :key="s.key"
                class="howitworks-step"
                :class="{ 'has-gif': !!s.gif }"
                :data-testid="`howitworks-step-${s.key}`"
              >
                <!-- Inline SVG from a hardcoded const, no user input. -->
                <!-- eslint-disable-next-line vue/no-v-html -->
                <div class="howitworks-icon" aria-hidden="true" v-html="s.svg" />
                <div class="howitworks-step-name">{{ $t(s.nameKey) }}</div>
                <p class="howitworks-step-desc">{{ $t(s.descKey) }}</p>
                <div
                  v-if="s.gif"
                  class="howitworks-gif"
                  :style="{ backgroundImage: `url(${s.gif})` }"
                  role="img"
                  :aria-label="$t(s.gifAltKey)"
                />
              </div>
            </div>
          </section>

          <section class="about-who" data-testid="about-who">
            <h2 class="about-who-title">{{ $t('about.who_title') }}</h2>
            <p class="about-who-body">{{ $t('about.who_body') }}</p>
            <h2 class="about-who-title">{{ $t('about.name_title') }}</h2>
            <p class="about-who-body">{{ $t('about.name_body') }}</p>
          </section>
        </section>
      </div>
    </main>
  </div>
</template>

<style scoped>
.landing {
  display: flex;
  flex-direction: column;
  align-items: stretch;
  padding: 3rem 0 4rem;
}
.landing-card {
  border: 1px solid var(--border);
  border-radius: var(--radius);
  background: var(--surface);
  padding: 2rem 1.5rem;
  text-align: center;
  box-shadow: 0 1px 2px rgba(0, 0, 0, 0.04);
  max-width: 32rem;
  width: 100%;
  margin: 0 auto;
}
.landing-logo { margin-bottom: 1.25rem; line-height: 1; }
.landing-hint {
  margin: 0.85rem 0 0;
  font-size: 0.8rem;
  color: var(--muted);
  line-height: 1.4;
}
@media (min-width: 640px) { .landing-card { padding: 2.5rem 2rem; } }

.landing-extra {
  display: flex;
  flex-direction: column;
  gap: 2rem;
  margin-top: 2.25rem;
}

.mission { display: flex; flex-direction: column; }
.mission-title {
  font-size: 0.78rem;
  font-weight: 700;
  color: var(--muted);
  text-transform: uppercase;
  letter-spacing: 0.06em;
  margin: 0 0 0.5rem;
  text-align: center;
}
.mission-lead {
  font-size: 1.4rem;
  font-weight: 700;
  line-height: 1.3;
  color: var(--text);
  text-align: center;
  margin: 0 0 1rem;
  text-wrap: balance;
}
.mission-body {
  font-size: 0.95rem;
  line-height: 1.6;
  color: var(--text);
  margin: 0 auto 0.85rem;
  max-width: 42rem;
}
.mission-body:last-of-type { margin-bottom: 1.5rem; }
.mission-values {
  list-style: none;
  padding: 0;
  margin: 0;
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(200px, 1fr));
  gap: 1rem;
}
.mission-value {
  display: flex;
  flex-direction: column;
  gap: 0.3rem;
  padding: 1rem 1.1rem;
  background: var(--surface);
  border: 1px solid var(--border);
  border-left: 3px solid var(--accent);
  border-radius: var(--radius);
}
.mission-value-title {
  font-size: 0.9rem;
  font-weight: 700;
  color: var(--text);
}
.mission-value-desc {
  font-size: 0.85rem;
  line-height: 1.5;
  color: var(--muted);
}
@media (min-width: 640px) { .mission-lead { font-size: 1.6rem; } }
.example-chips {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: center;
  gap: 0.5rem;
}
.example-chips-label {
  font-size: 0.78rem;
  color: var(--muted);
  margin-right: 0.25rem;
}
.example-chip {
  display: inline-flex;
  align-items: center;
  padding: 0.4rem 0.9rem;
  border: 1px solid var(--border);
  border-radius: var(--radius-sm);
  font-size: 0.85rem;
  color: var(--text);
  text-decoration: none;
  background: var(--surface);
  transition: border-color 0.15s, transform 0.15s, color 0.15s;
}
.example-chip:hover {
  border-color: var(--accent);
  color: var(--accent);
  transform: translateY(-1px);
}

.howitworks-title,
.recent-reports-title {
  font-size: 1rem;
  font-weight: 700;
  color: var(--text);
  margin: 0 0 0.85rem;
  text-align: center;
}
.howitworks-grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(220px, 1fr));
  gap: 1rem;
}
.howitworks-step {
  display: flex;
  flex-direction: column;
  padding: 1.25rem 1.1rem;
  background: var(--surface);
  border: 1px solid var(--border);
  border-radius: var(--radius);
  transition: border-color 0.15s, transform 0.15s;
}
.howitworks-step:hover {
  border-color: var(--accent);
  transform: translateY(-2px);
}
.howitworks-icon { color: var(--accent); margin-bottom: 0.5rem; line-height: 0; }
.howitworks-step-name {
  font-size: 0.78rem;
  font-weight: 700;
  color: var(--muted);
  text-transform: uppercase;
  letter-spacing: 0.06em;
  margin-bottom: 0.25rem;
}
.howitworks-step-desc {
  font-size: 0.85rem;
  color: var(--text);
  line-height: 1.5;
  margin: 0;
}
.howitworks-gif {
  display: none;
  aspect-ratio: 16 / 9;
  background-size: cover;
  background-position: center;
  background-color: var(--bg);
  border: 1px solid var(--border);
  border-radius: var(--radius);
  margin-top: 0.75rem;
}
.howitworks-step.has-gif .howitworks-gif { display: block; }


.recent-reports { display: flex; flex-direction: column; }
.recent-reports-more {
  align-self: flex-end;
  margin-top: 0.65rem;
  font-size: 0.8rem;
  color: var(--accent);
  text-decoration: none;
}
.recent-reports-more:hover { text-decoration: underline; }
.about-who { margin-top: 2rem; max-width: 42rem; }
.about-who-title { font-size: 1.05rem; font-weight: 700; margin: 1.25rem 0 0.4rem; }
.about-who-body { margin: 0; color: var(--text); line-height: 1.6; }
</style>
