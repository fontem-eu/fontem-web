import { watch, onMounted, onUnmounted } from 'vue'
import { useRoute } from 'vue-router'
import { useI18n } from 'vue-i18n'
import { DEFAULT_TITLE } from '../ssr/meta.js'

const ROUTE_TO_KEY = {
  '/': 'home',
  '/about': 'about',
  '/privacy': 'privacy',
  '/data-quality': 'data_quality',
  '/sparql': 'sparql',
  '/communications': 'communications',
  '/sources': 'sources',
  '/map': 'map',
  '/spending': 'spending',
  '/debates': 'debates',
  '/login': 'login',
}

function setDescriptionMeta(text) {
  if (typeof document === 'undefined') return
  let el = document.querySelector('meta[name="description"]')
  if (!el) {
    el = document.createElement('meta')
    el.setAttribute('name', 'description')
    document.head.appendChild(el)
  }
  el.setAttribute('content', text)
}

// The default title this set last, so a change of language replaces it.
let defaultTitle = null

export function useDocumentMeta() {
  if (typeof document === 'undefined') return
  const route = useRoute()
  const { t, locale } = useI18n()

  const apply = () => {
    const key = ROUTE_TO_KEY[route.path]
    if (!key) {
      // A page with no title of its own keeps the shell's, which is English
      // (src/ssr/meta.js). Say it in the reader's language, unless the page
      // has set a title of its own.
      const current = document.title
      if (!current || current === DEFAULT_TITLE || current === defaultTitle) {
        defaultTitle = t('meta.title.default')
        document.title = defaultTitle
      }
      return
    }
    const title = t(`meta.title.${key}`)
    const desc = t(`meta.description.${key}`)
    if (title) document.title = title
    if (desc) setDescriptionMeta(desc)
  }

  onMounted(apply)
  const stop = watch([() => route.path, locale], apply)
  onUnmounted(stop)
}
