<script setup>
/** Every debate of the European Parliament's plenary, newest first. */
import { onMounted, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { listDebates } from '../api/parliament.js'
import { useLang } from '../composables/useLang.js'
import { usePagedList } from '../composables/usePagedList.js'
import DebateRow from '../components/parliament/DebateRow.vue'
import PagedList from '../components/parliament/PagedList.vue'

// Named so App.vue's KeepAlive can match it: back from a debate, the list
// is where the reader left it.
defineOptions({ name: 'DebatesView' })

const { t } = useI18n()
const { lang } = useLang()
const debates = usePagedList((offset) => listDebates({ offset }))
onMounted(debates.reset)
watch(lang, debates.reset)
</script>

<template>
  <main class="dv" data-testid="debates-view">
    <h1>{{ t('parliament.debates_title') }}</h1>
    <p class="dv-sub">{{ t('parliament.debates_sub') }}</p>
    <PagedList v-slot="{ item }" :list="debates" name="debates">
      <DebateRow :debate="item" />
    </PagedList>
  </main>
</template>

<style scoped>
.dv { max-width: 900px; margin: 0 auto; padding: 1.5rem 1rem 3rem; }
.dv h1 { margin: 0 0 0.25rem; font-size: 1.7rem; line-height: 1.25; }
.dv-sub { margin: 0 0 1.5rem; color: var(--muted); }
</style>
