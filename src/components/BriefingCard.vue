<script setup>
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { briefingName } from '../utils/briefingName.js'

/**
 * One finding on the landing feed.
 *
 * The card used to lay out one string: the sentence its query composed,
 * "A awarded 34769555 EUR to B and 1 other". Measured on a 412px phone
 * that sentence took six lines at 16px while the contract's own title —
 * the part a reader recognises — sat clamped to one 12px row underneath.
 * The hierarchy was upside down and the interesting line was the one
 * being cut.
 *
 * Now the parts get their own places, in the order a reader wants them:
 *
 *   header    date · where (NUTS chain)
 *   headline  the contract's title, or the lobbyist's name — big
 *   value     how much, compact, with the integrity badge beside it
 *   relation  who → to whom, as a structure rather than a sentence
 *
 * The parts come from `facets`, which the query emits alongside the
 * sentence. Items that predate facets keep only the sentence, and the
 * card still renders: the sentence becomes the relation row and the
 * summary the headline. Nothing here assumes facets exist.
 *
 * Colour is a 4px left border keyed on the briefing group. A painted
 * card would fight the text; a rule in the margin reads at a glance and
 * costs nothing.
 */
const props = defineProps({
  item: { type: Object, required: true },
})

const { t, te, locale } = useI18n()

/** Which briefing found it, in the reader's language where we name it. */
const source = computed(() => briefingName({ t, te }, props.item._group, props.item._from))

/** Flag count → badge level, for counts of one or more. */
const LEVEL_ABOVE_ONE = { 1: 'warn', 2: 'bad' }

const facets = computed(() => props.item.facets || {})

/** The big text: what the query says the finding IS. */
const headline = computed(() => facets.value.headline || props.item.summary || '')
/** Shown on hover when the headline is a machine translation: what the
 *  source published (the briefing API keeps it as headline_original). */
const headlineHint = computed(() => (facets.value.headline_original
  ? t('title_translation.hint', { original: facets.value.headline_original })
  : undefined))

/** Buyer / declarant, and how many more stood beside them. */
const from = computed(() => facets.value.from || '')
/** Shown on hover when the buyer is named in the reader's language: the
 *  name the source published (the briefing API keeps it as from_original). */
const fromHint = computed(() => (facets.value.from_original
  ? t('title_translation.name_hint', { original: facets.value.from_original })
  : undefined))
const fromMore = computed(() => Number(facets.value.from_more) || 0)
/** Suppliers. `to_more` is how many the query left out of the list. */
const to = computed(() => (Array.isArray(facets.value.to) ? facets.value.to : []))
const toMore = computed(() => Number(facets.value.to_more) || 0)

/** True once the query gave us parts; false for a sentence-only item. */
const structured = computed(() => Boolean(from.value || to.value.length || isDebate.value))

/** What a lobby works for: the tweet-long summary of its goals, in the
 *  reader's language or the goals' own (facets.machine_summary_lang). */
const machineSummary = computed(() => facets.value.machine_summary || '')
const machineSummaryLang = computed(() => facets.value.machine_summary_lang || undefined)

/** A lobbying card names the registrant in its headline: a relation row
 *  with nothing but that name again says nothing. */
const repeatsHeadline = computed(() => facets.value.kind === 'lobby'
  && !to.value.length && from.value === headline.value)

/** A debate has people where a contract has money. */
const isDebate = computed(() => facets.value.kind === 'debate')
const speakers = computed(() => (isDebate.value && facets.value.speakers
  ? t('parliament.n_speakers', { n: new Intl.NumberFormat(locale.value).format(facets.value.speakers) })
  : ''))

const value = computed(() => {
  if (isDebate.value) return ''
  const v = facets.value.value_eur ?? props.item.rank_value
  if (v == null || !Number.isFinite(Number(v))) return ''
  try {
    return new Intl.NumberFormat(locale.value, {
      style: 'currency', currency: 'EUR', notation: 'compact',
      maximumFractionDigits: 1,
    }).format(Number(v))
  } catch {
    return `${Math.round(Number(v))} EUR`
  }
})

/**
 * The integrity badge, or null when the query said nothing.
 *
 * `red_flags` is a count from the ETL's own integrity checks. It is shown
 * as a plain fact in a neutral colour: an indicator next to a company's
 * name is a prompt to look, not a finding, and "no indicators" is not a
 * clean bill of health. The level classes stay for layout and tests. Null
 * means not assessed, so nothing is shown.
 */
const integrity = computed(() => {
  const n = facets.value.red_flags
  if (n === null || n === undefined || !Number.isFinite(Number(n))) return null
  const count = Number(n)
  // Zero is a clean finding, one is worth a look, two or more a hard one.
  const level = count === 0 ? 'ok' : LEVEL_ABOVE_ONE[Math.min(count, 2)]
  const reasons = []
  if (facets.value.single_bidder === true) reasons.push(t('feed.flag_single_bidder'))
  return {
    level, count,
    label: count === 0 ? t('feed.integrity_ok') : t('feed.integrity_flags', count, { n: count }),
    reasons,
  }
})

/**
 * "Modified": the contract's chain holds more than the award, or the
 * award was never loaded and everything we know is a restatement. The
 * value shown is then the latest restated one, and the reader should
 * know it moved.
 */
const modified = computed(() => facets.value.modified === true)
const awardMissing = computed(() => facets.value.award_ingested === false)

const date = computed(() => {
  const iso = props.item.item_time
  if (!iso) return ''
  try {
    // 3 Nov 2026 in every language, never 11/03/2026, which most of Europe
    // reads as the 11th of March. Plain "en" would format as American.
    return new Date(iso).toLocaleDateString(locale.value === 'en' ? 'en-GB' : locale.value, {
      day: 'numeric', month: 'short', year: 'numeric',
    })
  } catch {
    return iso
  }
})

const link = computed(() => props.item._link || { kind: 'none' })
</script>

<template>
  <article
    class="bcard"
    :class="[`bcard--${item._group || 'default'}`, { 'bcard--linked': link.kind !== 'none' }]"
  >
    <p class="bcard-head">
      <span class="bcard-src" data-testid="feed-briefing-source">{{ source }}</span>
      <time v-if="date" class="bcard-date">{{ date }}</time>
      <span
        v-if="item._where && !isDebate"
        class="bcard-where"
        :data-testid="`feed-briefing-where-${item.item_id}`"
      >{{ item._where }}</span>
    </p>

    <!-- The headline is the link when there is one: it is the thing the
         record is about, so it is the thing a reader clicks. -->
    <template v-if="headline">
      <router-link
        v-if="link.kind === 'internal'"
        :to="link.to"
        class="bcard-headline bcard-link"
        :data-testid="`feed-briefing-link-${item.item_id}`"
      ><span :data-testid="`feed-briefing-what-${item.item_id}`" :title="headlineHint">{{ headline }}</span></router-link>
      <a
        v-else-if="link.kind === 'external'"
        :href="link.to"
        target="_blank"
        rel="noopener noreferrer"
        class="bcard-headline bcard-link"
        :data-testid="`feed-briefing-link-${item.item_id}`"
      ><span :data-testid="`feed-briefing-what-${item.item_id}`" :title="headlineHint">{{ headline }}</span></a>
      <p
        v-else
        class="bcard-headline"
        :data-testid="`feed-briefing-detail-${item.item_id}`"
      ><span :data-testid="`feed-briefing-what-${item.item_id}`" :title="headlineHint">{{ headline }}</span></p>
    </template>

    <p
      v-if="machineSummary"
      class="bcard-summary"
      :data-testid="`feed-briefing-summary-${item.item_id}`"
    >
      <span :lang="machineSummaryLang">{{ machineSummary }}</span>
      <span class="bcard-summary-note">{{ t('lobbyist.machine_summary') }}</span>
    </p>

    <p v-if="value || integrity || modified || speakers" class="bcard-figures">
      <strong v-if="speakers" class="bcard-value" :data-testid="`feed-briefing-speakers-${item.item_id}`">{{ speakers }}</strong>
      <strong v-if="value" class="bcard-value" :data-testid="`feed-briefing-value-${item.item_id}`">{{ value }}</strong>
      <span
        v-if="modified"
        class="bcard-badge bcard-badge--mod"
        :data-testid="`feed-briefing-modified-${item.item_id}`"
        :title="awardMissing ? t('feed.modified_award_missing') : t('feed.modified')"
      >{{ awardMissing ? t('feed.modified_award_missing') : t('feed.modified') }}</span>
      <span
        v-if="integrity"
        class="bcard-badge"
        :class="`bcard-badge--${integrity.level}`"
        :data-testid="`feed-briefing-integrity-${item.item_id}`"
        :title="[integrity.label, ...integrity.reasons].join(' · ')"
      >
        <span class="bcard-badge-text">{{ integrity.label }}<template v-if="integrity.reasons.length"> · {{ integrity.reasons.join(' · ') }}</template></span>
      </span>
    </p>

    <!-- who → to whom. When the query gave no parts, the sentence it
         composed stands in, and it doubles as the link if nothing above
         could. -->
    <p
      v-if="structured && !repeatsHeadline && !isDebate"
      class="bcard-relation"
      :data-testid="`feed-briefing-relation-${item.item_id}`"
    >
      <span
        class="bcard-party"
        :title="fromHint"
        :data-testid="`feed-briefing-from-${item.item_id}`"
      >{{ from }}<span v-if="fromMore" class="bcard-more"> +{{ fromMore }}</span></span>
      <!-- The arrow belongs to the supplier, not to the buyer: kept in
           the same span so a wrap moves "→ B" down together rather than
           leaving the arrow dangling at the end of the line above. -->
      <span v-if="to.length" class="bcard-party">
        <span class="bcard-arrow" aria-hidden="true">→</span>
        <template v-for="(name, i) in to" :key="name">{{ i ? ', ' : '' }}{{ name }}</template>
        <span v-if="toMore" class="bcard-more"> +{{ toMore }}</span>
      </span>
    </p>
    <p v-else-if="!structured" class="bcard-relation bcard-relation--prose">
      <router-link
        v-if="!headline && link.kind === 'internal'"
        :to="link.to"
        class="bcard-link"
        :data-testid="`feed-briefing-link-${item.item_id}`"
      >{{ item.title || item.name || item.item_id }}</router-link>
      <a
        v-else-if="!headline && link.kind === 'external'"
        :href="link.to"
        target="_blank"
        rel="noopener noreferrer"
        class="bcard-link"
        :data-testid="`feed-briefing-link-${item.item_id}`"
      >{{ item.title || item.name || item.item_id }}</a>
      <span v-else>{{ item.title || item.name || item.item_id }}</span>
    </p>
  </article>
</template>

<!-- The card's styles are shared with StoryCard and live in
     src/assets/feed-card.css: a briefing finding and a data story sit in
     the same stream and must read as the same kind of object, differing
     only by the accent colour and the label. -->
