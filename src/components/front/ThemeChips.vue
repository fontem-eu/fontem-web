<script setup>
/**
 * Contracts by what they buy: a chip per CPV division, each opening the
 * feed on that division's contracts across Europe (?cpv=45). The names are
 * the EU's own (GET /api/cpv/divisions), in the reader's language; a long
 * one is cut on screen and given whole as the chip's title.
 */
import { computed, onMounted, ref, watch } from 'vue'
import { useLang } from '../../composables/useLang.js'
import { fetchCpvDivisions } from '../../api/cpv.js'

const props = defineProps({
  /** Two-digit divisions, in the order to show them. */
  codes: { type: Array, required: true },
  /** The division the feed is showing, if any. */
  active: { type: String, default: null },
})

const { lang } = useLang()
const labels = ref({})

async function load() {
  try {
    labels.value = Object.fromEntries((await fetchCpvDivisions()).map((d) => [d.code, d.label]))
  } catch {
    // Chips are a way in, never a blocker: without names there are none.
    labels.value = {}
  }
}
onMounted(load)
watch(lang, load)

const chips = computed(() => props.codes
  .filter((code) => labels.value[code])
  .map((code) => ({ code, label: labels.value[code] })))
</script>

<template>
  <nav v-if="chips.length" class="themes" aria-labelledby="themes-h" data-testid="theme-chips">
    <h2 id="themes-h" class="themes-h">{{ $t('front.themes_title') }}</h2>
    <ul class="themes-list">
      <li v-for="c in chips" :key="c.code">
        <router-link
          :to="{ path: '/', query: { cpv: c.code } }"
          class="theme-chip"
          :class="{ active: c.code === active }"
          :aria-current="c.code === active ? 'page' : undefined"
          :title="c.label"
          :data-testid="`theme-chip-${c.code}`"
        >{{ c.label }}</router-link>
      </li>
    </ul>
  </nav>
</template>

<style scoped>
.themes { margin: 1.25rem 0 0; }
.themes-h { margin: 0 0 0.5rem; font-size: 0.8rem; font-weight: 700; letter-spacing: 0.04em; text-transform: uppercase; color: var(--text-muted, var(--text)); }
.themes-list { display: flex; flex-wrap: wrap; gap: 0.4rem; margin: 0; padding: 0; list-style: none; }
.theme-chip {
  display: inline-block; max-width: 18rem; overflow: hidden; text-overflow: ellipsis; white-space: nowrap;
  padding: 0.3rem 0.75rem; border: 1px solid var(--border); border-radius: var(--radius-sm);
  background: var(--surface, transparent); color: var(--text); font-size: 0.85rem; text-decoration: none;
}
.theme-chip:hover { border-color: var(--accent); color: var(--accent); }
.theme-chip:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; }
.theme-chip.active { background: var(--accent); border-color: var(--accent); color: var(--on-accent); }
/* A phone gets one row it can swipe, not a column of chips. */
@media (max-width: 599px) {
  .themes-list { flex-wrap: nowrap; overflow-x: auto; scrollbar-width: none; padding-bottom: 0.15rem; }
  .themes-list::-webkit-scrollbar { display: none; }
  .themes-list > li { flex: 0 0 auto; }
  .theme-chip { max-width: 14rem; }
}
</style>
