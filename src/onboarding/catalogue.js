/**
 * The badges, as the client shows them. The server owns the codes and who
 * earns what (fontem-community-api src/domain/achievement.py); this adds
 * where each one is earned, so the checklist can send you there.
 *
 * The words live in the locales: achievements.codes.<code>.{title,desc}
 * for every badge, plus .task for the checklist items.
 */

/** The Getting started checklist, in the order a newcomer meets them. */
export const GETTING_STARTED = [
  { code: 'searched', to: '/search' },
  { code: 'explored_map', to: '/map' },
  // No page: the assistant is a panel on every page, so the item opens it.
  { code: 'asked_assistant', action: 'assistant' },
  { code: 'followed_tag', to: '/?show=stories' },
  { code: 'first_story', to: '/my-stories' },
  { code: 'studio_query', to: '/studio' },
  { code: 'first_post', to: '/discussions' },
  { code: 'published_story', to: '/my-stories' },
]

/** Badges past the checklist. */
export const FURTHER = ['studio_chart', 'briefing_watch', 'profile_complete', 'flower_received']

export const CODES = [...GETTING_STARTED.map((i) => i.code), ...FURTHER]

/** Only the browser sees these earned, so it reports them itself. */
export const CLIENT_REPORTED = new Set(['searched', 'explored_map'])
