import { ref, nextTick, onMounted, onBeforeUnmount } from 'vue'

/**
 * A popover menu teleported to <body> and placed under its trigger,
 * right-aligned to it, in viewport coordinates: no ancestor's overflow or
 * transform can clip it (the rail's drawer did, the sticky header can).
 *
 * Shared by the header's menus (SettingsMenu, LanguageMenu). It owns
 * the open state, the placement, and closing: a click outside both the
 * component and the menu, Escape (which hands focus back to the
 * trigger), and it follows the trigger on resize and on any scroll.
 *
 *   root     the component's own element (clicks inside keep it open)
 *   trigger  the button that opens it
 *   menu     the teleported menu element
 *   fitHeight  cap the menu at the space left below the trigger, so a
 *              long list scrolls inside it rather than off the screen
 */
export function useAnchoredMenu({ fallbackWidth = 260, fitHeight = false } = {}) {
  const root = ref(null)
  const trigger = ref(null)
  const menu = ref(null)
  const open = ref(false)
  const style = ref({})
  // Teleport only once we're on the client: during SSR <body> isn't a
  // mountable target and the menu is closed anyway.
  const mounted = ref(false)

  // The fallback width is only for the first placement. The menu's real
  // width depends on its longest translated label, so clamping against a
  // constant alone let it overhang the viewport (measured 279px at 412px
  // wide, running to x=423); once it has rendered it is placed again.
  function place() {
    if (!trigger.value) return
    const r = trigger.value.getBoundingClientRect()
    const vw = globalThis.innerWidth || 0
    const vh = globalThis.innerHeight || 0
    const mw = menu.value?.offsetWidth || fallbackWidth
    const top = Math.min(r.bottom + 6, Math.max(8, vh - 8))
    style.value = {
      position: 'fixed',
      left: Math.max(8, Math.min(r.right - mw, vw - mw - 8)) + 'px',
      top: top + 'px',
      ...(fitHeight && vh ? { maxHeight: Math.max(120, vh - top - 8) + 'px' } : {}),
    }
  }

  async function show() {
    open.value = true
    place()          // before paint, with the fallback width
    await nextTick()
    place()          // again, now that its real width is known
  }
  function close() { open.value = false }
  async function toggle() {
    if (open.value) close()
    else await show()
  }

  function onDocumentClick(event) {
    // The menu is teleported out of the component's subtree, so testing
    // the root alone would take a click inside the menu for an outside one.
    if (root.value?.contains(event.target)) return
    if (menu.value?.contains(event.target)) return
    close()
  }
  function onKeydown(event) {
    if (event.key !== 'Escape' || !open.value) return
    close()
    trigger.value?.focus?.()
  }

  onMounted(() => {
    mounted.value = true
    document.addEventListener('click', onDocumentClick)
    document.addEventListener('keydown', onKeydown)
    globalThis.addEventListener('resize', place)
    // Capture phase: a scroll inside any scrolling container, not only
    // the window, must move the menu with its trigger.
    globalThis.addEventListener('scroll', place, true)
  })
  onBeforeUnmount(() => {
    document.removeEventListener('click', onDocumentClick)
    document.removeEventListener('keydown', onKeydown)
    globalThis.removeEventListener('resize', place)
    globalThis.removeEventListener('scroll', place, true)
  })

  return { root, trigger, menu, open, style, mounted, show, close, toggle }
}
