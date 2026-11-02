/**
 * Where to go once signed in. A page that sends someone to /login with work
 * in hand (/ask, with the text they selected) leaves its path here; the login
 * page goes back to it rather than to the home page. Same-tab, one use, and
 * only ever a path on this site.
 */
const KEY = 'dargle-after-login'

function isLocalPath(path) {
  return typeof path === 'string' && path.startsWith('/') && !path.startsWith('//') && !path.includes('\\')
}

export function returnAfterLogin(path) {
  if (!isLocalPath(path)) return
  try { sessionStorage.setItem(KEY, path) } catch { /* private mode: goes home */ }
}

export function takeAfterLogin(fallback = '/') {
  try {
    const path = sessionStorage.getItem(KEY)
    sessionStorage.removeItem(KEY)
    return isLocalPath(path) ? path : fallback
  } catch {
    return fallback
  }
}
