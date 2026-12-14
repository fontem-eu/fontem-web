<script setup>
/**
 * Who a politician is, in one block: their initials ringed in their group's
 * colour, their name, the group and the national party, and the country they
 * represent. The same block on a search result, above a speech and at the
 * head of their own page, so a politician is recognisable as one anywhere.
 *
 * Someone who spoke as something else than a member (a commissioner, a
 * minister, the rapporteur) has that role beside or in place of it.
 */
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { alpha2Of } from '../../utils/countryCodes.js'
import { countryName, flagOf } from '../country/countryNames.js'
import GroupBadge from './GroupBadge.vue'
import { groupColour, initialsOf } from './groups.js'

const props = defineProps({
  person: { type: Object, required: true },
  /** 'card' in a list, 'page' at the head of their own page. */
  size: { type: String, default: 'card' },
  /** The tag of the name: a heading on their page. */
  nameTag: { type: String, default: 'span' },
})

const { t, locale } = useI18n()
const group = computed(() => props.person.group || '')
// Their own page says it in a sentence.
const former = computed(() => props.size === 'card' && Boolean(props.person.is_member) && props.person.in_office === false)
const country = computed(() => {
  const code = props.person.country
  if (!code) return null
  const a2 = alpha2Of(code)
  return { flag: flagOf(a2), name: countryName(code, a2, code, locale.value) }
})
const party = computed(() => props.person.party_name || props.person.party || '')
</script>

<template>
  <span class="pi" :class="`pi--${size}`" data-testid="politician-identity">
    <span
      class="pi-avatar"
      :style="{ borderColor: groupColour(group) }"
      aria-hidden="true"
      translate="no"
    >{{ initialsOf(person.name) }}</span>
    <span class="pi-body">
      <component :is="nameTag" class="pi-name" translate="no" data-testid="politician-name">{{ person.name }}</component>
      <span class="pi-line">
        <GroupBadge :code="group" :name="person.group_name || ''" />
        <span v-if="party" class="pi-party" translate="no" data-testid="politician-party">{{ party }}</span>
        <span v-if="person.role" class="pi-role" translate="no" lang="en" data-testid="politician-role">{{ person.role }}</span>
        <span v-if="country" class="pi-country" data-testid="politician-country">
          <span v-if="country.flag" aria-hidden="true">{{ country.flag + ' ' }}</span>{{ country.name }}
        </span>
        <span v-if="former" data-testid="politician-former">{{ t('parliament.former_member') }}</span>
      </span>
    </span>
  </span>
</template>

<style scoped>
.pi { display: flex; align-items: center; gap: 0.75rem; min-width: 0; }
.pi-avatar {
  flex: none; display: grid; place-items: center; width: 2.6rem; height: 2.6rem;
  border: 3px solid var(--border); border-radius: 50%; background: var(--surface);
  font-size: 0.85rem; font-weight: 700; color: var(--text);
}
.pi-body { display: flex; flex-direction: column; gap: 0.25rem; min-width: 0; }
.pi-name { font-weight: 600; margin: 0; overflow-wrap: anywhere; }
.pi-line { display: flex; flex-wrap: wrap; align-items: center; gap: 0.25rem 0.6rem; font-size: 0.85rem; color: var(--muted); }
.pi-party { color: var(--text); }
.pi--page { gap: 1.1rem; }
.pi--page .pi-avatar { width: 4.5rem; height: 4.5rem; border-width: 5px; font-size: 1.5rem; }
.pi--page .pi-name { font-size: 1.8rem; line-height: 1.2; }
.pi--page .pi-line { font-size: 0.95rem; }
@media (max-width: 520px) {
  .pi--page .pi-avatar { width: 3.4rem; height: 3.4rem; font-size: 1.15rem; }
  .pi--page .pi-name { font-size: 1.4rem; }
}
</style>
