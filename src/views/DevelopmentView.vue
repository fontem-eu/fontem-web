<script setup>
/**
 * Development — how the platform is built.
 *
 * Reachable from the footer, not the top nav: the walkthrough video of how
 * Dargle is built. The code is not public, so this page must not say it is,
 * and it has no repository to point to. The video is served same-origin at /media/… — nginx proxies that path to the env's
 * MinIO bucket (public-read "media/" prefix), so the 24 MB asset stays out
 * of the repo and image while remaining CSP-compliant. It preloads nothing
 * until the visitor presses play.
 */
import { onMounted } from 'vue'

// Bound (not static) on purpose: a literal `src`/`poster` attribute is
// rewritten by @vitejs/plugin-vue's transformAssetUrls into a build-time
// `import`, which fails to resolve because these files live in MinIO, not
// the repo (breaking `npm run build`/prerender and the tests). Binding them
// keeps them as plain runtime URLs the browser fetches via the nginx
// /media/ proxy.
const videoUrl = '/media/fontem-devenv.mp4'
const posterUrl = '/media/fontem-devenv-poster.jpg'

onMounted(() => { document.title = 'Development — Dargle' })
</script>

<template>
  <div class="dev" data-testid="development-view">
    <header class="dev-hdr">
      <h1>{{ $t('development.title') }}</h1>
    </header>

    <section class="dev-section">
      <h2>{{ $t('development.how_we_build') }}</h2>
      <p>{{ $t('development.video_desc') }}</p>
      <video
        class="dev-video"
        controls
        preload="none"
        playsinline
        :poster="posterUrl"
        data-testid="development-video"
      >
        <source :src="videoUrl" type="video/mp4" >
      </video>
    </section>
  </div>
</template>

<style scoped>
.dev { max-width: 52rem; margin: 0 auto; padding: 0 1rem 4rem; }
.dev-hdr { padding: 1.5rem 0 1rem; border-bottom: 1px solid var(--border); margin-bottom: 1.75rem; }
.dev-hdr h1 { font-size: 1.5rem; font-weight: 700; margin: 0; }
.dev-section { margin-bottom: 2.25rem; }
.dev-section h2 { font-size: 1.05rem; font-weight: 700; margin: 0 0 0.4rem; }
.dev-section p { font-size: 0.9rem; color: var(--muted); margin: 0 0 0.9rem; line-height: 1.5; }
.dev-video {
  width: 100%; max-width: 100%; border-radius: 10px; display: block;
  border: 1px solid var(--border); background: #000; aspect-ratio: 16 / 9;
}
</style>
