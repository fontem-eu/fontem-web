/**
 * What an indexing crawler gets for a rendered page: the page, without the
 * app bundle that would replace it with whatever the renderer could load.
 */
import { describe, it, expect } from 'vitest'

import { crawlerPage, isIndexingCrawler } from '../../server/crawlerPage.js'

const PAGE = `<!doctype html><html lang="en"><head>
<title>Acme — Dargle</title>
<link rel="canonical" href="https://dargle.eu/company/acme">
<script type="application/ld+json">{"@type":"Organization","name":"Acme"}</script>
<script>document.documentElement.lang = 'en'</script>
<script src="/umami-config.js"></script>
<script type="module" crossorigin src="/assets/index-D8L9CoUG.js"></script>
<link rel="modulepreload" crossorigin href="/assets/vendor-AbC123.js">
<link rel="stylesheet" crossorigin href="/assets/index-D4O5UD9c.css">
</head><body><div id="app"><h1>Acme</h1><table><tr><td>€1,000,000</td></tr></table></div></body></html>`

describe('crawlerPage', () => {
  const out = crawlerPage(PAGE)

  it('leaves out the app bundle', () => {
    expect(out).not.toContain('type="module"')
    expect(out).not.toContain('/assets/index-D8L9CoUG.js')
    expect(out).not.toContain('modulepreload')
  })

  it('keeps the page, its head and its structured data', () => {
    expect(out).toContain('<h1>Acme</h1>')
    expect(out).toContain('€1,000,000')
    expect(out).toContain('rel="canonical"')
    expect(out).toContain('application/ld+json')
    expect(out).toContain('rel="stylesheet"')
    expect(out).toContain("document.documentElement.lang = 'en'")
  })

  it('changes nothing else', () => {
    const bundle = [
      '<script type="module" crossorigin src="/assets/index-D8L9CoUG.js"></script>',
      '<link rel="modulepreload" crossorigin href="/assets/vendor-AbC123.js">',
    ]
    expect(out).toBe(bundle.reduce((html, tag) => html.replace(tag, ''), PAGE))
  })
})

describe('isIndexingCrawler', () => {
  it.each([
    'Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)',
    'Mozilla/5.0 (Linux; Android 6.0.1; Nexus 5X Build/MMB29P) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)',
    'Mozilla/5.0 (compatible; Google-InspectionTool/1.0;)',
    'Mozilla/5.0 AppleWebKit/537.36 (KHTML, like Gecko; compatible; bingbot/2.0; +http://www.bing.com/bingbot.htm) Chrome/116.0.1938.76 Safari/537.36',
    'Mozilla/5.0 AppleWebKit/537.36 (KHTML, like Gecko); compatible; GPTBot/1.1; +https://openai.com/gptbot',
    'Mozilla/5.0 AppleWebKit/537.36 (KHTML, like Gecko; compatible; ClaudeBot/1.0; +claudebot@anthropic.com)',
    'CCBot/2.0 (https://commoncrawl.org/faq/)',
  ])('knows %s', (ua) => {
    expect(isIndexingCrawler(ua)).toBe(true)
  })

  it.each([
    'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
    // The smoke suite's browsers: they drive the app, so they must get it.
    'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) HeadlessChrome/131.0.0.0 Safari/537.36',
    'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1',
    'curl/8.5.0',
    '',
    undefined,
  ])('leaves %s with the app', (ua) => {
    expect(isIndexingCrawler(ua)).toBe(false)
  })
})
