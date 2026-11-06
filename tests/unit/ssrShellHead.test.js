/**
 * Pages the SPA owns keep their own title where no JavaScript runs: in what a
 * crawler reads, and in the card a link-preview fetcher gets.
 */
import { describe, it, expect } from 'vitest'

import { previewCard } from '../../server/previewCard.js'
import { shellFor } from '../../server/shellHead.js'

const TEMPLATE = '<!doctype html><html><head><meta charset="utf-8">'
  + '<!--ssr-head--><title>placeholder</title><!--/ssr-head-->'
  + '</head><body><div id="app"><!--ssr-outlet--></div><script src="/assets/app.js"></script></body></html>'
const SHELL = '<!doctype html><html><head><title>Dargle — check claims about Europe against the numbers</title></head><body></body></html>'
const opts = { template: TEMPLATE, shell: SHELL, canonicalOrigin: 'https://dargle.eu' }

describe('shellFor', () => {
  it('gives a page with its own title that title and description', () => {
    const html = shellFor('/about', opts)
    expect(html).toContain('<title>About — Dargle</title>')
    expect(html).toContain('<meta property="og:title" content="About — Dargle"/>')
    expect(html).toMatch(/<meta name="description" content="A citizen initiative/)
    expect(html).toContain('<meta property="og:image" content="https://dargle.eu/og-card.png"/>')
  })

  it('is still the shell: the app mounts into an empty outlet', () => {
    const html = shellFor('/about', opts)
    expect(html).toContain('<div id="app"></div>')
    expect(html).toContain('/assets/app.js')
    expect(html).not.toContain('placeholder')
  })

  it('claims no canonical, as the shell does not', () => {
    expect(shellFor('/about', opts)).not.toContain('rel="canonical"')
  })

  it('reads a trailing slash as the same page', () => {
    expect(shellFor('/about/', opts)).toContain('<title>About — Dargle</title>')
  })

  it('leaves the shell alone for a page without its own title', () => {
    expect(shellFor('/briefings', opts)).toBe(SHELL)
  })

  it('carries through to the card a preview fetcher gets', () => {
    const card = previewCard(shellFor('/about', opts))
    expect(card).toContain('<title>About — Dargle</title>')
    expect(card).not.toContain('<script')
  })
})
