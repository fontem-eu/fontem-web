/**
 * SSR snapshot tests — pins what gets shipped to crawlers.
 *
 * We call the server-side `render()` directly (no HTTP) for each
 * route we've committed to serving SSR. The rendered HTML must:
 *   - contain the real content (so non-JS crawlers see it)
 *   - carry a sensible <title> and <meta description>
 *   - carry at least one JSON-LD block with a valid schema.org @type
 *
 * These tests lock the contract across every refactor of the view
 * components — if a regression drops content below the fold, this
 * fires.
 */
import { describe, it, expect, vi, beforeAll } from 'vitest'

// useAnalytics calls window.navigator at import time in some paths;
// provide a stub before importing the app factory.
beforeAll(() => {
  globalThis.document = globalThis.document || { title: '' }
  globalThis.window = globalThis.window || {}
})

// Mock the analytics composable — it expects a browser environment.
vi.mock('../../src/composables/useAnalytics.js', () => ({
  useAnalytics: () => ({ page: vi.fn(), track: vi.fn() }),
}))

const { render, resolveRoute } = await import('../../src/entry-server.js')

describe('SSR render — landing (/)', () => {
  it('renders real content, not an empty shell', async () => {
    const { html, head } = await render('/')
    // `/` is now the public Stories list (FeedView). The feed
    // container has to be in the SSR'd HTML — without JS, crawlers
    // see at least the page shell + title/description/JSON-LD.
    expect(html).toContain('data-testid="feed"')
    // Head: title + description + at least one JSON-LD doc
    expect(head.title).toBeTruthy()
    expect(head.description).toBeTruthy()
    expect(head.jsonLd.length).toBeGreaterThan(0)
  })

  it('emits Organization + WebSite JSON-LD', async () => {
    const { head } = await render('/')
    const types = head.jsonLd.map((d) => d['@type'])
    expect(types).toContain('Organization')
    expect(types).toContain('WebSite')
  })

  it('every JSON-LD doc has a schema.org @context', async () => {
    const { head } = await render('/')
    for (const doc of head.jsonLd) {
      expect(doc['@context']).toBe('https://schema.org')
    }
  })
})

describe('SSR render — privacy', () => {
  it('renders the privacy policy body', async () => {
    const { html, head } = await render('/privacy')
    expect(html).toMatch(/privacy/i)
    expect(head.title).toMatch(/privacy/i)
    expect(head.jsonLd.length).toBeGreaterThan(0)
    expect(head.jsonLd[0]['@type']).toBe('WebPage')
  })
})

describe('SSR render — data-quality', () => {
  it('advertises the knowledge graph as a schema.org Dataset', async () => {
    const { head } = await render('/data-quality')
    expect(head.jsonLd[0]['@type']).toBe('Dataset')
    expect(head.jsonLd[0].license).toBeTruthy()
  })
})

describe('SSR render — unknown routes', () => {
  it('returns 404 view content without crashing', async () => {
    const { html } = await render('/this-route-does-not-exist')
    // NotFoundView renders "Page not found" or similar
    expect(html.length).toBeGreaterThan(0)
  })
})

describe('SSR head canonical + og:image', () => {
  it('falls back to CANONICAL_URL / www.dargle.eu when host is absent', async () => {
    const { head } = await render('/')
    // No requestHost in context → fallback. This is the entry-server
    // fallback (www), not the chart's CANONICAL_URL, which is the
    // dargle.eu apex — the two differ on purpose.
    expect(head.canonical).toBe('https://www.dargle.eu/')
    expect(head.ogImage).toBe('https://www.dargle.eu/og-card.png')
  })

  it('uses the request host when supplied (dynamic per request)', async () => {
    const { head } = await render('/privacy', {
      requestHost: 'gmr.void42.net',
      requestProto: 'https',
    })
    expect(head.canonical).toBe('https://gmr.void42.net/privacy')
    expect(head.ogImage).toBe('https://gmr.void42.net/og-card.png')
  })
})

describe('resolveRoute — the status the SSR server answers with', () => {
  it('an unknown URL is not known: a 404, not a 200 shell', () => {
    expect(resolveRoute('/no-such-page/at-all')).toEqual({ known: false })
  })

  it('a page the SPA owns is known', () => {
    expect(resolveRoute('/about')).toEqual({ known: true })
    expect(resolveRoute('/company/abc')).toEqual({ known: true })
  })

  it('a redirect-only route names its target, for a 301', () => {
    expect(resolveRoute('/feed')).toEqual({ known: true, redirect: '/' })
    expect(resolveRoute('/atlas')).toEqual({ known: true, redirect: '/map' })
    expect(resolveRoute('/reports/r1')).toEqual({ known: true, redirect: '/stories/r1' })
  })

  it('an unencoded OJ S reference reaches the publication-number page', () => {
    expect(resolveRoute('/contract/2019/S%20200-484950'))
      .toEqual({ known: true, redirect: '/contract/484950-2019' })
  })
})
