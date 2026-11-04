/**
 * What a link-preview fetcher gets when the access gate lets it through only
 * for that. The gate cannot verify these fetchers, so a User-Agent is all it
 * has: this reduction is the whole reason a spoofed one gains nothing.
 */
import { describe, it, expect } from 'vitest'

import { previewCard } from '../../server/previewCard.js'

const PAGE = `<!doctype html><html lang="en"><head>
<title>Acme — Dargle</title>
<meta name="description" content="Contracts won by Acme">
<meta property="og:image" content="https://dargle.eu/og-card.png">
<link rel="canonical" href="https://dargle.eu/company/acme">
<link rel="stylesheet" href="/assets/app.css">
<script src="/assets/app.js"></script>
</head><body><h1>Acme</h1><table><tr><td>€1,000,000</td></tr></table></body></html>`

describe('previewCard', () => {
  const card = previewCard(PAGE)

  it('keeps what a preview shows', () => {
    expect(card).toContain('<title>Acme — Dargle</title>')
    expect(card).toContain('name="description"')
    expect(card).toContain('property="og:image"')
    expect(card).toContain('rel="canonical"')
  })

  it('leaves the page itself behind', () => {
    expect(card).not.toContain('Acme</h1>')
    expect(card).not.toContain('€1,000,000')
    expect(card).not.toContain('<script')
    expect(card).not.toContain('stylesheet')
  })

  it('ignores tag-like text in the body', () => {
    const out = previewCard(`<head><title>T</title></head><body><meta name="x" content="body"></body>`)
    expect(out).toContain('<title>T</title>')
    expect(out).not.toContain('content="body"')
  })

  it('still answers a well-formed page when there is nothing to keep', () => {
    expect(previewCard('')).toBe('<!doctype html><html><head></head><body></body></html>')
  })
})
