<script setup>
/**
 * Communications — Dargle's films.
 *
 * Reachable from the footer, not the top nav. It was /development, which
 * now redirects here. Two films:
 *
 *   - "So much noise", the one-minute promo, rendered in all 24 official
 *     languages (fontem/dargle-animation). It opens in the reader's site
 *     language; the picker swaps in another without changing the site's.
 *   - The walkthrough of how Dargle is built. The code is not public, so
 *     this page must not say it is, and it has no repository to point to.
 *
 * Each film and language also has a page of its own,
 * /communications/so-much-noise/<lang>: what "Copy link" copies. The
 * renderer gives it that language's card (src/ssr/films.js), and here it
 * opens with that language picked.
 *
 * The films are served same-origin at /media/… — nginx proxies that path
 * to the env's MinIO bucket (public-read "media/" prefix), so the files
 * stay out of the repo and the image while remaining CSP-compliant. Nothing
 * preloads until the visitor presses play.
 */
import { computed, onBeforeUnmount, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { EU_CODES, EU_LANGUAGES, normaliseLang } from '../composables/eu-languages.js'

// From a share link's path (/communications/so-much-noise/<lang>).
const props = defineProps({ lang: { type: String, default: '' } })

const { locale } = useI18n()

// Bound (not static) on purpose: a literal `src`/`poster` attribute is
// rewritten by @vitejs/plugin-vue's transformAssetUrls into a build-time
// `import`, which fails to resolve because these files live in MinIO, not
// the repo (breaking `npm run build`/prerender and the tests). Binding them
// keeps them as plain runtime URLs the browser fetches via the nginx
// /media/ proxy.
const devVideoUrl = '/media/fontem-devenv.mp4'
const devPosterUrl = '/media/fontem-devenv-poster.jpg'

// The reader's pick, or the share link's language; until then the film
// follows the site's language.
const picked = ref(EU_CODES.includes(props.lang) ? props.lang : '')
const promoLang = computed(() => picked.value || normaliseLang(locale.value) || 'en')
const promoBase = computed(() => `/media/promo/so-much-noise/${promoLang.value}`)
const promoFile = computed(() => `dargle-so-much-noise-${promoLang.value}.mp4`)

function choose(event) {
  const code = event.target.value
  if (EU_CODES.includes(code)) picked.value = code
}

// The link to this film in the picked language, on whatever host serves
// the page, so a link copied in staging stays in staging.
const shareUrl = computed(() => {
  const origin = typeof window !== 'undefined' ? window.location.origin : 'https://dargle.eu'
  return `${origin}/communications/so-much-noise/${promoLang.value}`
})
const copied = ref(false)
let copiedTimer = null
async function copyLink() {
  try {
    await navigator.clipboard.writeText(shareUrl.value)
    copied.value = true
    clearTimeout(copiedTimer)
    copiedTimer = setTimeout(() => { copied.value = false }, 2000)
  } catch {
    // No clipboard (an insecure context, a refused permission): the link
    // is the button's own href, so a right-click still copies it.
  }
}
onBeforeUnmount(() => clearTimeout(copiedTimer))
</script>

<template>
  <div class="comms" data-testid="communications-view">
    <header class="comms-hdr">
      <h1>{{ $t('communications.title') }}</h1>
    </header>

    <section class="comms-section" data-testid="promo">
      <h2>{{ $t('communications.promo_title') }}</h2>
      <p>{{ $t('communications.promo_desc') }}</p>
      <div class="comms-controls">
        <label for="promo-lang">{{ $t('communications.video_language') }}</label>
        <select id="promo-lang" :value="promoLang" data-testid="promo-lang" @change="choose">
          <option v-for="l in EU_LANGUAGES" :key="l.code" :value="l.code" :lang="l.code">{{ l.label }}</option>
        </select>
        <span class="comms-actions">
          <a :href="shareUrl" data-testid="promo-share" @click.prevent="copyLink">
            <span aria-live="polite">{{ copied ? $t('communications.link_copied') : $t('communications.copy_link') }}</span>
          </a>
          <a :href="`${promoBase}.mp4`" :download="promoFile" data-testid="promo-download">{{ $t('communications.download') }}</a>
        </span>
      </div>
      <!-- Keyed on the language, so a new pick loads the new file rather
           than carrying on with the old one. -->
      <video
        :key="promoLang"
        class="comms-video"
        controls
        preload="none"
        playsinline
        :lang="promoLang"
        :src="`${promoBase}.mp4`"
        :poster="`${promoBase}.jpg`"
        data-testid="promo-video"
      />
    </section>

    <section class="comms-section">
      <h2>{{ $t('communications.how_we_build') }}</h2>
      <p>{{ $t('communications.video_desc') }}</p>
      <video
        class="comms-video"
        controls
        preload="none"
        playsinline
        :poster="devPosterUrl"
        data-testid="development-video"
      >
        <source :src="devVideoUrl" type="video/mp4" >
      </video>
    </section>
  </div>
</template>

<style scoped>
.comms { max-width: 52rem; margin: 0 auto; padding: 0 1rem 4rem; }
.comms-hdr { padding: 1.5rem 0 1rem; border-bottom: 1px solid var(--border); margin-bottom: 1.75rem; }
.comms-hdr h1 { font-size: 1.5rem; font-weight: 700; margin: 0; }
.comms-section { margin-bottom: 2.25rem; }
.comms-section h2 { font-size: 1.05rem; font-weight: 700; margin: 0 0 0.4rem; }
.comms-section p { font-size: 0.9rem; color: var(--muted); margin: 0 0 0.9rem; line-height: 1.5; }
.comms-controls {
  display: flex; flex-wrap: wrap; align-items: center; gap: 0.5rem 0.75rem;
  margin: 0 0 0.75rem; font-size: 0.85rem;
}
.comms-controls label { color: var(--muted); }
.comms-controls select { font: inherit; padding: 0.3rem 0.5rem; border: 1px solid var(--border); border-radius: var(--radius); background: var(--surface); color: inherit; }
.comms-actions { margin-left: auto; display: flex; gap: 1rem; }
.comms-controls a { color: var(--accent); }
.comms-video {
  width: 100%; max-width: 100%; border-radius: var(--radius); display: block;
  border: 1px solid var(--border); background: #000; aspect-ratio: 16 / 9;
}
</style>
