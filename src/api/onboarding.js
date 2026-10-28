/**
 * Badges and guided tours. See fontem-community-api
 * src/services/achievement_service.py.
 */
import { request } from './community.js'

/** The signed-in user's badges and the tours they have been through. */
export function getOnboarding() {
  return request('GET', '/users/me/onboarding')
}

/** A tour ended: status is 'done' or 'skipped'. */
export function endTour(tour, status) {
  return request('PUT', `/users/me/tours/${tour}`, { status })
}

/** Forget every tour, so each is offered again where it starts. */
export function replayTours() {
  return request('DELETE', '/users/me/tours')
}

/** A badge only the browser sees earned: 'searched' or 'explored_map'. */
export function reportAchievement(code) {
  return request('POST', `/users/me/achievements/${code}`)
}

/** A profile's badges: all to its owner, the public ones to anyone else. */
export function userAchievements(userId) {
  return request('GET', `/users/${userId}/achievements`)
}
