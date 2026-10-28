/**
 * Runs a guided tour (src/onboarding/tours.js) with driver.js.
 *
 * driver.js is loaded on first use, not with the app: most page views never
 * show a tour. It writes popover text with innerHTML, so every string handed
 * to it is escaped here — the locales are ours, but a translation with an
 * ampersand should not become markup, and nothing user-written may ever
 * reach it unescaped.
 *
 * One tour at a time. How it ended — 'done' when the last step's Done was
 * pressed, 'skipped' for any other way out (Skip, ×, Esc, a click on the
 * backdrop) — goes to onEnd, which records it so it is not offered again.
 *
 * Every way out calls end() itself. driver.js's onDestroyed is not enough:
 * it is skipped when the tour is left from a centred step, which has no
 * element — and the welcome tour's first step is one.
 */
import { ref } from 'vue'
import { TOURS, WIDE_QUERY, selector, visibleSteps } from '../onboarding/tours.js'
import { useAnalytics } from './useAnalytics.js'

export const tourRunning = ref(false)

const ESCAPES = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }

export function escapeHtml(text) {
  return String(text ?? '').replace(/[&<>"']/g, (c) => ESCAPES[c])
}

function isWide() {
  const mm = globalThis.matchMedia
  return typeof mm === 'function' ? mm(WIDE_QUERY).matches : true
}

let loading = null
function loadDriver() {
  loading ||= Promise.all([
    import('driver.js'),
    import('driver.js/dist/driver.css'),
    import('../onboarding/tour.css'),
  ]).then(([mod]) => mod.driver)
  return loading
}

/**
 * Start a tour. Resolves false when it could not start — another is running,
 * or nothing it points at is on screen — and true once it is showing.
 */
export async function runTour(tourId, { t, onEnd = () => {} }) {
  if (tourRunning.value || !TOURS[tourId]) return false
  const steps = visibleSteps(tourId, { wide: isWide() })
  if (!steps.length) return false
  tourRunning.value = true
  let driver
  try {
    driver = await loadDriver()
  } catch {
    tourRunning.value = false
    return false
  }
  const { track } = useAnalytics()
  const words = (key, part) => escapeHtml(t(`tours.${tourId}.${key}_${part}`))
  let reached = 0
  let ended = false
  let tour = null

  function end(outcome) {
    if (ended) return
    ended = true
    if (tour?.isActive()) tour.destroy()
    tourRunning.value = false
    track('tour-end', { tour: tourId, outcome, step: reached + 1, steps: steps.length })
    onEnd(outcome)
  }

  tour = driver({
    steps: steps.map((s) => ({
      element: s.el ? selector(s.el) : undefined,
      popover: { title: words(s.key, 'title'), description: words(s.key, 'body') },
    })),
    popoverClass: 'dargle-tour',
    showProgress: steps.length > 1,
    // driver.js fills {{current}} and {{total}} in; the locale has {current}.
    progressText: escapeHtml(t('tours.progress', { current: '{{current}}', total: '{{total}}' })),
    nextBtnText: escapeHtml(t('tours.next')),
    prevBtnText: escapeHtml(t('tours.prev')),
    doneBtnText: escapeHtml(t('tours.done')),
    closeBtnLabel: t('tours.skip'),
    overlayOpacity: 0.55,
    stagePadding: 6,
    stageRadius: 8,
    smoothScroll: true,
    onHighlighted: () => { reached = Math.max(reached, tour.getActiveIndex() ?? 0) },
    // A visible way out on every step but the last, where Done is the way
    // out; no Back on the first, where there is nothing to go back to.
    onPopoverRender: (popover) => {
      if (tour.isFirstStep()) popover.previousButton.style.display = 'none'
      if (tour.isLastStep()) return
      const skip = document.createElement('button')
      skip.type = 'button'
      skip.className = 'dargle-tour-skip'
      skip.dataset.testid = 'tour-skip'
      skip.textContent = t('tours.skip')
      skip.addEventListener('click', () => end('skipped'))
      popover.footer.insertBefore(skip, popover.footer.firstChild)
    },
    onNextClick: () => {
      if (tour.isLastStep()) end('done')
      else tour.moveNext()
    },
    // ×, Esc, a click on the backdrop.
    onDestroyStarted: () => end('skipped'),
    onDestroyed: () => end('skipped'),
  })
  track('tour-start', { tour: tourId, steps: steps.length })
  tour.drive()
  return true
}
