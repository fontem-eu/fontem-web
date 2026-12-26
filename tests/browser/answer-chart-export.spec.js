/**
 * An answer's chart, downloaded, must look like the chart — in a real browser,
 * from the built bundle.
 *
 * Why this exists: the owner, 2026-11-20, on the exports from Dargle answers:
 * "looking terrible". The bare <svg> was written out. A chart's look lives in
 * the page's stylesheet, so in the file every line was filled black, the text
 * fell back to 16px serif, the grid vanished, and the legend and the title —
 * HTML around the svg — were not there at all. jsdom cannot see any of that:
 * it neither lays out nor paints. So this opens an answer with a line, a bar
 * chart and a map (network stubbed; the pipeline, DuckDB and maplibre run for
 * real), downloads them, and looks at the pixels.
 */
import { test, expect } from '@playwright/test'
import { readFile } from 'node:fs/promises'
import { painted } from './pixels.js'
import { bivariateGrid } from '../../src/widgets/atlas/colorScale.js'

const LINE = 'Average house price per m², Portugal and Spain'
const BARS = 'Procurement spend by country, 2023'
const MAP = 'Contracts per country, 2023'
const BIVAR = 'Fraud rate and contract volume, 2023'
const YEARS = Array.from({ length: 14 }, (_, i) => 2010 + i)
const ANSWER = {
  id: 'a1', question: 'How did house prices move?', visibility: 'public', status: 'ready',
  revision: 1, shown_revision: 1, mine: false, anonymous: false, can: {},
  created_at: '2026-11-20T10:00:00Z', updated_at: '2026-11-20T10:00:00Z', published_at: '2026-11-20T10:00:00Z',
  revisions: [{ n: 1, instruction: null, requested_as: 'owner', created_at: '2026-11-20T10:00:00Z' }],
  current: {
    n: 1, verdicts: [], gaps: [], grounding: {},
    body_md: `Prices rose in both.\n\n[[chart: ${LINE}]]\n\nSpend:\n\n[[chart: ${BARS}]]\n\nWhere:\n\n[[chart: ${MAP}]]\n\nBoth:\n\n[[chart: ${BIVAR}]]`,
    charts: [
      { id: 'c1', name: LINE, spec: { chart: 'line', x: 'year', y: '', series: ['Portugal', 'Spain'],
        sources: [{ name: 'prices', lang: 'sql', query: 'select prices' }], transform: '' } },
      { id: 'c2', name: BARS, spec: { chart: 'bar_h', x: 'country', y: 'spend',
        sources: [{ name: 'spend', lang: 'sql', query: 'select spend' }], transform: '' } },
      { id: 'c3', name: MAP, spec: { chart: 'atlas_map', x: 'country', y: 'contracts', level: 0,
        sources: [{ name: 'contracts', lang: 'sql', query: 'select contracts' }], transform: '' } },
      { id: 'c4', name: BIVAR, spec: { chart: 'atlas_map', x: 'country', y: 'rate', y2: 'volume',
        bivariate: 'choropleth', level: 0,
        sources: [{ name: 'both', lang: 'sql', query: 'select both' }], transform: '' } },
    ],
  },
}
const ROWS = {
  'select prices': { columns: ['year', 'Portugal', 'Spain'],
    rows: YEARS.map((y, i) => [y, 1100 + i * 95 + (i % 3) * 40, 1500 + i * 60 - (i % 4) * 30]) },
  'select spend': { columns: ['country', 'spend'], rows: [
    ['Germany', 182340000], ['France', 151200000], ['Italy', 98760000],
    ['Spain', 76540000], ['Portugal', 23450000], ['Netherlands', 19870000]] },
  'select contracts': { columns: ['country', 'contracts'],
    rows: [['AA', 10], ['BB', 20], ['CC', 30], ['DD', 40], ['EE', 50]] },
  'select both': { columns: ['country', 'rate', 'volume'],
    rows: [['AA', 1, 50], ['BB', 2, 10], ['CC', 3, 30], ['DD', 4, 20], ['EE', 5, 40]] },
}

// Five square "countries" in a row under the map's opening view ([10, 51],
// zoom 3), one per class of the five-colour ramp, and a sixth with no data.
const square = (w, s, e, n) => [[[w, s], [e, s], [e, n], [w, n], [w, s]]]
const BOUNDARIES = {
  type: 'FeatureCollection',
  features: ['AA', 'BB', 'CC', 'DD', 'EE', 'NV'].map((code, i) => ({
    type: 'Feature',
    properties: { nuts_code: code, name: `Land ${code}`, country_a3: null },
    geometry: { type: 'Polygon', coordinates: square(-26 + i * 11, 42, -17 + i * 11, 58) },
  })),
}

// The palettes, as Atlas offers them (src/widgets/atlas/colorScale.js).
const YLORRD = ['#ffffb2', '#fecc5c', '#fd8d3c', '#f03b20', '#bd0026']
const VIRIDIS = ['#440154', '#3b528b', '#21918c', '#5ec962', '#fde725']
const NO_DATA = '#cccccc'

async function stubNetwork(page) {
  // No basemap: the map's own colours are what is measured.
  await page.route(/tile\.openstreetmap\.org/, (route) => route.abort())
  await page.route(/\/(api|capi)\//, (route) => {
    const req = route.request()
    const path = new URL(req.url()).pathname
    const json = (body, status = 200) =>
      route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(body) })
    if (path === '/capi/answers/a1') return json(ANSWER)
    if (path === '/api/query/sql') return json(ROWS[JSON.parse(req.postData()).query])
    if (path === '/api/geo/nuts-boundaries') return json(BOUNDARIES)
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

// A map has drawn its regions once one answers the pointer.
async function whenDrawn(page, map) {
  const canvas = map.locator('[data-testid="studio-map"] canvas')
  await canvas.scrollIntoViewIfNeeded()
  const box = await canvas.boundingBox()
  await expect(async () => {
    await page.mouse.move(box.x + box.width / 2 + 3, box.y + box.height / 2 + 3)
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2)
    await expect(map.getByTestId('map-hover-readout')).toBeVisible({ timeout: 500 })
  }).toPass({ timeout: 30_000 })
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

// The share of an image's pixels painted in each of `fills` (pixels.js).
async function shares(page, bytes, fills) {
  const { n, counts } = await painted(page, bytes, fills)
  return counts.map((c) => c / n)
}

test.describe('an answer chart, downloaded', () => {
  // An export takes the colours the chart is shown in, and the measures
  // below (near-black share, a see-through background) are taken against
  // the light theme. Dark became the default on 2026-12-26, so pin light.
  test.beforeEach(async ({ page }) => {
    await page.addInitScript(() => localStorage.setItem('dargle-theme', 'light'))
  })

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

  test('on the dark theme, the default: an opaque dark ground under the same labels', async ({ page }) => {
    await page.addInitScript(() => localStorage.setItem('dargle-theme', 'dark'))
    const charts = await openAnswer(page)
    const { bytes } = await download(page, charts.nth(0), 'pocket-download-svg-btn')
    const svg = bytes.toString('utf8')
    expect(svg).toContain('>Portugal</text>')
    const seen = await look(page, 'image/svg+xml', bytes)
    expect(seen.transparent).toBe(0)
    expect(seen.dark).toBeGreaterThan(0.5)
  })

  test('a bar chart keeps its longest value inside the picture', async ({ page }) => {
    const charts = await openAnswer(page)
    const box = await charts.nth(1).locator('.hbc svg').boundingBox()
    const value = await charts.nth(1).locator('.hbc svg text', { hasText: '182,340,000' }).boundingBox()
    expect(value.x + value.width).toBeLessThanOrEqual(box.x + box.width)
    const { bytes } = await download(page, charts.nth(1), 'pocket-download-svg-btn')
    expect(bytes.toString('utf8')).toContain(`>${BARS}</text>`)
  })

  // The owner, 2026-11-20: a map exported as an image came out black, and
  // answer maps ignored the palette chosen for Atlas.
  test('a map: the regions as drawn, in the palette the reader chose', async ({ page }) => {
    await page.addInitScript(() => localStorage.setItem('gmr-atlas-palette', 'ylorrd'))
    const charts = await openAnswer(page)
    const map = charts.nth(2)
    await whenDrawn(page, map)
    const { name, bytes } = await download(page, map, 'pocket-download-btn')
    await test.info().attach('map.png', { body: bytes, contentType: 'image/png' })
    expect(name).toMatch(/\.png$/)
    const [ylorrd, noData, viridis] = [
      YLORRD.map((hex) => ({ hex, alpha: 0.75 })),
      [{ hex: NO_DATA, alpha: 0.55 }],
      VIRIDIS.map((hex) => ({ hex, alpha: 0.75 })),
    ]
    const seen = await shares(page, bytes, [...ylorrd, ...noData, ...viridis])
    // Each region is about 2% of the figure: every class, and the no-data one.
    for (const share of seen.slice(0, 6)) expect(share).toBeGreaterThan(0.005)
    for (const share of seen.slice(6)) expect(share).toBeLessThan(0.0005)
  })

  // The owner, 2026-11-21: a two-variable map's scale was not in the picture,
  // and its colours were always the same pink and teal.
  test('a two-variable map: its 3×3 key is in the picture, in the reader\'s palette', async ({ page }) => {
    await page.addInitScript(() => localStorage.setItem('gmr-atlas-palette', 'ylorrd'))
    const charts = await openAnswer(page)
    const map = charts.nth(3)
    await whenDrawn(page, map)
    const { bytes } = await download(page, map, 'pocket-download-btn')
    await test.info().attach('bivariate.png', { body: bytes, contentType: 'image/png' })
    const key = bivariateGrid('ylorrd').flat()
    const OLD = ['#be64ac', '#5ac8c8', '#3b4994'] // the fixed key's three outer corners
    const { counts } = await painted(page, bytes, [...key, ...OLD].map((hex) => ({ hex })))
    // A key cell is 14 px square, drawn at twice the size: some 780 pixels.
    for (const n of counts.slice(0, 9)) expect(n).toBeGreaterThan(400)
    for (const n of counts.slice(9)) expect(n).toBeLessThan(50)
  })
})
