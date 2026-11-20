/**
 * An answer's chart, downloaded, must look like the chart — in a real browser,
 * from the built bundle.
 *
 * Why this exists: the owner, 2026-11-20, on the exports from Dargle answers:
 * "looking terrible". The bare <svg> was written out. A chart's look lives in
 * the page's stylesheet, so in the file every line was filled black, the text
 * fell back to 16px serif, the grid vanished, and the legend and the title —
 * HTML around the svg — were not there at all. jsdom cannot see any of that:
 * it neither lays out nor paints. So this opens an answer with a line and a
 * bar chart (network stubbed; the pipeline and DuckDB run for real), downloads
 * each as SVG and as PNG, and looks at the pixels.
 */
import { test, expect } from '@playwright/test'
import { readFile } from 'node:fs/promises'

const LINE = 'Average house price per m², Portugal and Spain'
const BARS = 'Procurement spend by country, 2023'
const YEARS = Array.from({ length: 14 }, (_, i) => 2010 + i)
const ANSWER = {
  id: 'a1', question: 'How did house prices move?', visibility: 'public', status: 'ready',
  revision: 1, shown_revision: 1, mine: false, anonymous: false, can: {},
  created_at: '2026-11-20T10:00:00Z', updated_at: '2026-11-20T10:00:00Z', published_at: '2026-11-20T10:00:00Z',
  revisions: [{ n: 1, instruction: null, requested_as: 'owner', created_at: '2026-11-20T10:00:00Z' }],
  current: {
    n: 1, verdicts: [], gaps: [], grounding: {},
    body_md: `Prices rose in both.\n\n[[chart: ${LINE}]]\n\nSpend:\n\n[[chart: ${BARS}]]`,
    charts: [
      { id: 'c1', name: LINE, spec: { chart: 'line', x: 'year', y: '', series: ['Portugal', 'Spain'],
        sources: [{ name: 'prices', lang: 'sql', query: 'select prices' }], transform: '' } },
      { id: 'c2', name: BARS, spec: { chart: 'bar_h', x: 'country', y: 'spend',
        sources: [{ name: 'spend', lang: 'sql', query: 'select spend' }], transform: '' } },
    ],
  },
}
const ROWS = {
  'select prices': { columns: ['year', 'Portugal', 'Spain'],
    rows: YEARS.map((y, i) => [y, 1100 + i * 95 + (i % 3) * 40, 1500 + i * 60 - (i % 4) * 30]) },
  'select spend': { columns: ['country', 'spend'], rows: [
    ['Germany', 182340000], ['France', 151200000], ['Italy', 98760000],
    ['Spain', 76540000], ['Portugal', 23450000], ['Netherlands', 19870000]] },
}

async function stubNetwork(page) {
  await page.route(/\/(api|capi)\//, (route) => {
    const req = route.request()
    const path = new URL(req.url()).pathname
    const json = (body, status = 200) =>
      route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(body) })
    if (path === '/capi/answers/a1') return json(ANSWER)
    if (path === '/api/query/sql') return json(ROWS[JSON.parse(req.postData()).query])
    return json({ detail: 'stubbed' }, 401)
  })
}

/** Open the answer; return its two charts once both have drawn. */
async function openAnswer(page) {
  await stubNetwork(page)
  await page.goto('/answers/a1')
  const charts = page.getByTestId('ask-chart')
  await expect(charts.nth(0).locator('[data-testid="multi-line-chart"] svg path')).toHaveCount(2, { timeout: 30_000 })
  await expect(charts.nth(1).locator('.hbc svg rect')).toHaveCount(6, { timeout: 30_000 })
  return charts
}

async function download(page, chart, item) {
  await chart.getByTestId('pocket-menu-btn').click()
  const [file] = await Promise.all([page.waitForEvent('download'), chart.getByTestId(item).click()])
  return { name: file.suggestedFilename(), bytes: await readFile(await file.path()) }
}

/**
 * Draw an image in the page and measure it: its size, how much of it is
 * see-through, and the share of its pixels that are near black. On the light
 * theme only the text is that dark: about 0.25% of this figure. The export
 * before 2026-11-20, lines filled black between their ends, came to 1%.
 */
async function look(page, mime, bytes) {
  const src = `data:${mime};base64,${bytes.toString('base64')}`
  return page.evaluate(async (url) => {
    const img = new Image()
    await new Promise((ok, fail) => { img.onload = ok; img.onerror = fail; img.src = url })
    const c = document.createElement('canvas')
    c.width = img.naturalWidth; c.height = img.naturalHeight
    const ctx = c.getContext('2d')
    ctx.drawImage(img, 0, 0)
    const px = ctx.getImageData(0, 0, c.width, c.height).data
    let dark = 0; let transparent = 0
    for (let i = 0; i < px.length; i += 4) {
      if (px[i + 3] < 200) transparent++
      else if (0.2126 * px[i] + 0.7152 * px[i + 1] + 0.0722 * px[i + 2] < 60) dark++
    }
    const n = px.length / 4
    return { width: c.width, height: c.height, dark: dark / n, transparent: transparent / n }
  }, src)
}

test.describe('an answer chart, downloaded', () => {
  test('as SVG: the chart with its title, legend and look', async ({ page }) => {
    const charts = await openAnswer(page)
    const { name, bytes } = await download(page, charts.nth(0), 'pocket-download-svg-btn')
    expect(name).toMatch(/\.svg$/)
    const svg = bytes.toString('utf8')
    expect(svg).toContain(`>${LINE}</text>`)
    expect(svg).toContain('>Portugal</text>')
    expect(svg).toContain('>Spain</text>')
    for (const path of svg.match(/<path[^>]*>/g)) expect(path).toMatch(/fill:\s*none/)
    const seen = await look(page, 'image/svg+xml', bytes)
    expect(seen.transparent).toBe(0)
    expect(seen.dark).toBeLessThan(0.006)
  })

  test('as PNG: the same figure, at twice the size', async ({ page }) => {
    const charts = await openAnswer(page)
    const svg = await download(page, charts.nth(0), 'pocket-download-svg-btn')
    const png = await download(page, charts.nth(0), 'pocket-download-btn')
    expect(png.name).toMatch(/\.png$/)
    expect(png.bytes.subarray(1, 4).toString()).toBe('PNG')
    const width = Number(svg.bytes.toString('utf8').match(/<svg xmlns="[^"]+" width="(\d+)"/)[1])
    const seen = await look(page, 'image/png', png.bytes)
    expect(seen.width).toBe(width * 2)
    expect(seen.transparent).toBe(0)
    expect(seen.dark).toBeLessThan(0.006)
  })

  test('a bar chart keeps its longest value inside the picture', async ({ page }) => {
    const charts = await openAnswer(page)
    const box = await charts.nth(1).locator('.hbc svg').boundingBox()
    const value = await charts.nth(1).locator('.hbc svg text', { hasText: '182,340,000' }).boundingBox()
    expect(value.x + value.width).toBeLessThanOrEqual(box.x + box.width)
    const { bytes } = await download(page, charts.nth(1), 'pocket-download-svg-btn')
    expect(bytes.toString('utf8')).toContain(`>${BARS}</text>`)
  })
})
