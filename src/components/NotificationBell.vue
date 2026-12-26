<script setup>
/**
 * The bell: replies and new discussions the reader asked, by taking part,
 * to hear about, and the badges they earn (see useNotifications.js and,
 * server-side, fontem-community-api src/domain/notification.py).
 * Signed-in only.
 *
 * Teleported to <body> and placed in viewport coordinates, like the gear
 * (SettingsMenu.vue), so the sticky header cannot clip it.
 */
import { computed, nextTick, onBeforeUnmount, onMounted, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRouter } from 'vue-router'
import { useNotifications } from '../composables/useNotifications.js'
import { currentUser } from '../api/session.js'
import { since as sinceIn } from '../utils/since.js'

const { t, locale } = useI18n()
const router = useRouter()
const { state, load, loadMore, readOne, readAll } = useNotifications()

const open = ref(false)
const mounted = ref(false)
const rootRef = ref(null)
const triggerRef = ref(null)
const menuRef = ref(null)
const menuStyle = ref({})

const MENU_W = 340
const badge = computed(() => (state.unread > 99 ? '99+' : String(state.unread)))
const triggerLabel = computed(() => (state.unread
  ? t('notifications.open_unread', { n: state.unread })
  : t('notifications.open')))

function updatePosition() {
  if (!triggerRef.value) return
  const r = triggerRef.value.getBoundingClientRect()
  const vw = globalThis.innerWidth || 0
  const mw = Math.min(menuRef.value?.offsetWidth || MENU_W, vw - 16)
  menuStyle.value = {
    position: 'fixed',
    left: Math.max(8, Math.min(r.right - mw, vw - mw - 8)) + 'px',
    top: r.bottom + 6 + 'px',
  }
}

async function toggleOpen() {
  open.value = !open.value
  if (!open.value) return
  updatePosition()
  if (!state.loaded) void load()
  await nextTick()
  updatePosition()
}

function close() { open.value = false }

function text(n) {
  if (n.kind === 'achievement') {
    return t('notifications.reason.achievement', { badge: t(`achievements.codes.${n.code}.title`) })
  }
  const params = {
    name: n.actor?.name || t('notifications.someone'),
    title: n.title || '',
    story: n.entity_label || '',
  }
  return t(`notifications.reason.${n.reason}`, params)
}

function target(n) {
  if (n.kind === 'achievement') return `/users/${currentUser.value?.id}#badges`
  return n.is_opening
    ? `/discussions/${n.discussion_id}`
    : `/discussions/${n.discussion_id}#post-${n.post_id}`
}

function choose(n) {
  void readOne(n)
  close()
  void router.push(target(n))
}

function onDocumentClick(event) {
  if (rootRef.value?.contains(event.target)) return
  if (menuRef.value?.contains(event.target)) return
  close()
}
function onKeydown(event) { if (event.key === 'Escape') close() }

onMounted(() => {
  mounted.value = true
  document.addEventListener('click', onDocumentClick)
  document.addEventListener('keydown', onKeydown)
  globalThis.addEventListener('resize', updatePosition)
})
onBeforeUnmount(() => {
  document.removeEventListener('click', onDocumentClick)
  document.removeEventListener('keydown', onKeydown)
  globalThis.removeEventListener('resize', updatePosition)
})
</script>

<template>
  <div ref="rootRef" class="bell">
    <button
      ref="triggerRef"
      type="button"
      class="bell-trigger"
      :aria-expanded="open"
      aria-haspopup="true"
      :aria-label="triggerLabel"
      data-testid="notifications-bell"
      @click.stop="toggleOpen"
    >
      <svg
        width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor"
        stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"
      >
        <path d="M18 8a6 6 0 0 0-12 0c0 7-3 9-3 9h18s-3-2-3-9" />
        <path d="M13.73 21a2 2 0 0 1-3.46 0" />
      </svg>
      <span v-if="state.unread" class="bell-badge" data-testid="notifications-unread">{{ badge }}</span>
    </button>
    <Teleport v-if="mounted" to="body">
      <dialog
        v-if="open"
        ref="menuRef"
        open
        class="bell-menu"
        :style="menuStyle"
        :aria-label="t('notifications.title')"
        data-testid="notifications-menu"
      >
        <div class="bell-head">
          <span class="bell-title">{{ t('notifications.title') }}</span>
          <button
            v-if="state.unread"
            type="button"
            class="bell-link"
            data-testid="notifications-read-all"
            @click="readAll"
          >
            {{ t('notifications.mark_all') }}
          </button>
        </div>
        <p v-if="state.loading && !state.items.length" class="bell-empty">{{ t('notifications.loading') }}</p>
        <p v-else-if="state.error && !state.items.length" class="bell-empty">{{ t('notifications.failed') }}</p>
        <p v-else-if="!state.items.length" class="bell-empty" data-testid="notifications-empty">
          {{ t('notifications.empty') }}
        </p>
        <ul v-else class="bell-list">
          <li v-for="n in state.items" :key="n.id">
            <button
              type="button"
              class="bell-item"
              :class="{ 'bell-item--unread': !n.read }"
              :data-testid="`notification-${n.id}`"
              @click="choose(n)"
            >
              <span class="bell-text">{{ text(n) }}</span>
              <span v-if="n.excerpt" class="bell-excerpt">{{ n.excerpt }}</span>
              <span class="bell-when">{{ sinceIn(n.created_at, locale) }}</span>
            </button>
          </li>
        </ul>
        <button
          v-if="state.next"
          type="button"
          class="bell-more"
          :disabled="state.loading"
          @click="loadMore"
        >
          {{ t('notifications.more') }}
        </button>
      </dialog>
    </Teleport>
  </div>
</template>

<style scoped>
.bell { position: relative; display: inline-flex; align-items: center; }

.bell-trigger {
  position: relative;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  padding: 0.3rem;
  border: 1px solid var(--border);
  border-radius: var(--radius);
  background: transparent;
  color: var(--text);
  cursor: pointer;
}
.bell-trigger:hover { border-color: var(--accent); color: var(--accent); }
.bell-trigger:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; }

.bell-badge {
  position: absolute;
  top: -0.35rem;
  right: -0.4rem;
  min-width: 1.05rem;
  height: 1.05rem;
  padding: 0 0.25rem;
  border-radius: var(--radius-sm);
  background: var(--accent);
  color: var(--bg);
  font-size: 0.66rem;
  font-weight: 700;
  line-height: 1.05rem;
  text-align: center;
}

/* A non-modal <dialog>: undo the user agent's centring, border and padding. */
.bell-menu {
  inset: auto;
  margin: 0;
  padding: 0;
  color: var(--text);
  width: 340px;
  max-width: calc(100vw - 16px);
  max-height: min(70vh, 32rem);
  overflow-y: auto;
  background: var(--surface);
  border: 1px solid var(--border);
  border-radius: var(--radius);
  box-shadow: 0 6px 20px rgba(0, 0, 0, 0.16);
  z-index: 90;
}

.bell-head {
  position: sticky;
  top: 0;
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 0.6rem 0.75rem;
  background: var(--surface);
  border-bottom: 1px solid var(--border);
}
.bell-title { font-weight: 600; color: var(--text); }
.bell-link, .bell-more {
  border: 0;
  background: transparent;
  color: var(--accent);
  font: inherit;
  font-size: 0.85rem;
  cursor: pointer;
}
.bell-link:hover, .bell-more:hover { text-decoration: underline; }
.bell-more { display: block; width: 100%; padding: 0.6rem; }

.bell-empty { margin: 0; padding: 1rem 0.75rem; color: var(--muted); font-size: 0.9rem; }

.bell-list { list-style: none; margin: 0; padding: 0; }
.bell-item {
  display: flex;
  flex-direction: column;
  gap: 0.2rem;
  width: 100%;
  padding: 0.6rem 0.75rem;
  border: 0;
  border-bottom: 1px solid var(--border);
  background: transparent;
  color: var(--text);
  font: inherit;
  text-align: start;
  cursor: pointer;
}
.bell-item:hover { background: color-mix(in srgb, var(--accent) 8%, transparent); }
.bell-item:focus-visible { outline: 2px solid var(--accent); outline-offset: -2px; }
.bell-item--unread { background: color-mix(in srgb, var(--accent) 6%, transparent); }
.bell-item--unread .bell-text { font-weight: 600; }
.bell-item--unread .bell-text::before {
  content: "";
  display: inline-block;
  width: 0.45rem;
  height: 0.45rem;
  margin-inline-end: 0.4rem;
  border-radius: 50%;
  background: var(--accent);
  vertical-align: middle;
}
.bell-text { font-size: 0.9rem; line-height: 1.35; }
.bell-excerpt {
  overflow: hidden;
  color: var(--muted);
  font-size: 0.82rem;
  white-space: nowrap;
  text-overflow: ellipsis;
}
.bell-when { color: var(--muted); font-size: 0.75rem; }
</style>
