<script setup>
/**
 * Small inline icon set for the nav rail (avoids v-html).
 *
 * Carries its own width/height. The sizing used to live only in
 * AppSidebar's *scoped* style, so the moment this icon was rendered from
 * any other component (SettingsMenu) that rule no longer matched and the
 * SVG fell back to the default replaced-element size — a giant gear in
 * the rail. Intrinsic attributes travel with the component; CSS can
 * still override them.
 */
defineProps({ name: { type: String, required: true } })
</script>
<template>
  <svg class="rail-icon" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
    <template v-if="name === 'stories'"><polygon points="12 2 2 7 12 12 22 7 12 2" /><polyline points="2 17 12 22 22 17" /><polyline points="2 12 12 17 22 12" /></template>
    <template v-else-if="name === 'home'"><path d="M3 10.5 12 3l9 7.5" /><path d="M5 9.5V21h5v-6h4v6h5V9.5" /></template>
    <template v-else-if="name === 'menu'"><line x1="4" y1="7" x2="20" y2="7" /><line x1="4" y1="12" x2="20" y2="12" /><line x1="4" y1="17" x2="20" y2="17" /></template>
    <template v-else-if="name === 'spending'"><line x1="18" y1="20" x2="18" y2="10" /><line x1="12" y1="20" x2="12" y2="4" /><line x1="6" y1="20" x2="6" y2="14" /></template>
    <template v-else-if="name === 'map'"><polygon points="1 6 1 22 8 18 16 22 23 18 23 2 16 6 8 2 1 6" /><line x1="8" y1="2" x2="8" y2="18" /><line x1="16" y1="6" x2="16" y2="22" /></template>
    <template v-else-if="name === 'explore'"><circle cx="12" cy="12" r="10" /><polygon points="16.24 7.76 14.12 14.12 7.76 16.24 9.88 9.88 16.24 7.76" /></template>
    <template v-else-if="name === 'globe'"><circle cx="12" cy="12" r="10" /><line x1="2" y1="12" x2="22" y2="12" /><path d="M12 2a15.3 15.3 0 0 1 4 10 15.3 15.3 0 0 1-4 10 15.3 15.3 0 0 1-4-10 15.3 15.3 0 0 1 4-10Z" /></template>
    <template v-else-if="name === 'lock'"><rect x="3" y="11" width="18" height="11" rx="2" /><path d="M7 11V7a5 5 0 0 1 10 0v4" /></template>
    <template v-else-if="name === 'clock'"><circle cx="12" cy="12" r="10" /><polyline points="12 6 12 12 16 14" /></template>
    <template v-else-if="name === 'debates'"><path d="M4 5h11a1 1 0 0 1 1 1v6a1 1 0 0 1-1 1H9l-4 3v-3H4a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1Z" /><path d="M19 9h1a1 1 0 0 1 1 1v6a1 1 0 0 1-1 1h-1v3l-4-3h-3" /></template>
    <template v-else-if="name === 'parliament'"><path d="M3 21h18" /><path d="M5 21v-9" /><path d="M9.5 21v-9" /><path d="M14.5 21v-9" /><path d="M19 21v-9" /><path d="M2.5 12h19L12 4.5 2.5 12Z" /></template>
    <template v-else-if="name === 'petitions'"><path d="M3 11l18-8-4 18-6-5-4 4v-6Z" /></template>
    <template v-else-if="name === 'takepart'"><path d="m3 11 18-5v12L3 14v-3z" /><path d="M11.6 16.8a3 3 0 1 1-5.8-1.6" /></template>
    <template v-else-if="name === 'assistant'"><path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z" /></template>
    <template v-else-if="name === 'mystories'"><path d="M12 20h9" /><path d="M16.5 3.5a2.12 2.12 0 0 1 3 3L7 19l-4 1 1-4Z" /></template>
    <template v-else-if="name === 'account'"><path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2" /><circle cx="12" cy="7" r="4" /></template>
    <template v-else-if="name === 'studio'"><path d="M9 3h6M10 3v6l-5.5 9.5A2 2 0 0 0 6.2 21h11.6a2 2 0 0 0 1.7-3L14 9V3"/></template>
    <template v-else-if="name === 'answers'"><path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z" /><path d="M9.5 8.5a2.5 2.5 0 0 1 4.86.83c0 1.67-2.36 2.17-2.36 2.17" /><line x1="12" y1="13.5" x2="12.01" y2="13.5" /></template>
    <template v-else-if="name === 'help'"><circle cx="12" cy="12" r="10" /><path d="M9.09 9a3 3 0 0 1 5.83 1c0 2-3 3-3 3" /><line x1="12" y1="17" x2="12.01" y2="17" /></template>
    <template v-else-if="name === 'chevron'"><polyline points="15 18 9 12 15 6" /></template>
    <template v-else-if="name === 'catalogue'"><ellipse cx="12" cy="5" rx="9" ry="3" /><path d="M21 12c0 1.66-4 3-9 3s-9-1.34-9-3" /><path d="M3 5v14c0 1.66 4 3 9 3s9-1.34 9-3V5" /></template>
    <template v-else-if="name === 'dashboards'"><rect x="3" y="3" width="7" height="9" rx="1"/><rect x="14" y="3" width="7" height="5" rx="1"/><rect x="14" y="12" width="7" height="9" rx="1"/><rect x="3" y="16" width="7" height="5" rx="1"/></template>
    <template v-else-if="name === 'settings'"><circle cx="12" cy="12" r="3" /><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1 0 2.83 2 2 0 0 1-2.83 0l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-4 0v-.09a1.65 1.65 0 0 0-1-1.51 1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 0 1-2.83 0 2 2 0 0 1 0-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1 0-4h.09a1.65 1.65 0 0 0 1.51-1 1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 0 1 0-2.83 2 2 0 0 1 2.83 0l.06.06a1.65 1.65 0 0 0 1.82.33h0a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 4 0v.09a1.65 1.65 0 0 0 1 1.51h0a1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 0 1 2.83 0 2 2 0 0 1 0 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82v0a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z" /></template>
  </svg>
</template>

<style scoped>
/* Belt and braces with the width/height attributes above: keeps the box
   square if a parent ever sets one axis. */
.rail-icon { width: 20px; height: 20px; flex-shrink: 0; }
</style>
