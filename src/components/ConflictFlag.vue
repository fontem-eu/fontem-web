<script setup>
/**
 * A flag beside a value the contract's two publications — TED and a
 * national register (`register`: utils/contractRegister.js) — state
 * differently. The page shows the
 * register's reading; selecting the flag opens both, so the other is never
 * hidden. Either source can be wrong: TED values carry known scale and
 * entry errors, and the register is not free of them.
 *
 * `conflict` is `{ field, base, ted, pct }` with the readings already
 * formatted for display; null renders nothing.
 */
import { ref, useId } from 'vue'
import { useI18n } from 'vue-i18n'

const props = defineProps({
  conflict: { type: Object, default: null },
  register: { type: Object, default: null },
})
const { t } = useI18n()
const key = (name) => `contract.${props.register?.texts || 'base'}.${name}`
const open = ref(false)
const panelId = useId()
const signed = (pct) => `${pct > 0 ? '+' : ''}${pct}%`
</script>

<template>
  <span v-if="conflict" class="conflict">
    <button
      type="button"
      class="conflict-flag"
      :aria-expanded="open ? 'true' : 'false'"
      :aria-controls="panelId"
      :title="t(key('conflict_flag'))"
      :aria-label="t(key('conflict_flag'))"
      :data-testid="`conflict-flag-${conflict.field}`"
      @click="open = !open"
    >
      <!-- A pennant: two sources, one value marked. -->
      <svg viewBox="0 0 16 16" width="13" height="13" aria-hidden="true">
        <path d="M3.5 1.5v13" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" />
        <path
          d="M4 2.2h8.2l-2 3 2 3H4z"
          fill="currentColor"
          fill-opacity="0.25"
          stroke="currentColor"
          stroke-width="1.1"
          stroke-linejoin="round"
        />
      </svg>
    </button>
    <span
      v-if="open"
      :id="panelId"
      class="conflict-panel"
      role="note"
      :data-testid="`conflict-panel-${conflict.field}`"
    >
      <span class="conflict-head">{{ t('contract.conflict.heading') }}</span>
      <span class="conflict-row" data-testid="conflict-base">
        <span class="conflict-src">{{ t(key('conflict_source')) }}</span>
        <span data-i18n-content>{{ conflict.base }}</span>
        <span class="conflict-shown">{{ t('contract.conflict.shown') }}</span>
      </span>
      <span class="conflict-row" data-testid="conflict-ted">
        <span class="conflict-src" translate="no">{{ 'TED' }}</span>
        <span data-i18n-content>{{ conflict.ted }}</span>
      </span>
      <span v-if="conflict.pct != null" class="conflict-row conflict-diff">
        {{ t('contract.conflict.difference', { pct: signed(conflict.pct) }) }}
      </span>
    </span>
  </span>
</template>

<style scoped>
.conflict { display: inline; }
.conflict-flag {
  display: inline-flex;
  align-items: center;
  margin-left: 0.35em;
  padding: 0;
  background: none;
  border: none;
  cursor: pointer;
  color: var(--warning, #b45309);
  vertical-align: middle;
}
.conflict-flag:hover { color: #92400e; }
.conflict-flag:focus-visible { outline: 2px solid var(--warning, #b45309); outline-offset: 1px; border-radius: 2px; }
.conflict-panel {
  display: block;
  margin: 0.35rem 0 0.15rem;
  padding: 0.45rem 0.65rem;
  border: 1px solid var(--warning, #b45309);
  border-radius: var(--radius);
  background: color-mix(in srgb, var(--warning, #b45309) 8%, transparent);
  font-size: 0.85rem;
}
.conflict-head { display: block; font-weight: 600; margin-bottom: 0.2rem; }
.conflict-row { display: flex; flex-wrap: wrap; gap: 0.15rem 0.5rem; }
.conflict-src { color: var(--muted, #6b7280); min-width: 11em; }
.conflict-shown { color: var(--muted, #6b7280); font-style: italic; }
.conflict-diff { color: var(--muted, #6b7280); margin-top: 0.15rem; }
</style>
