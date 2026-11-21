/**
 * A chart in a published story carries the ⋮ menu, and its download is the
 * chart — in a real browser, from the built bundle.
 *
 * Why this exists: the owner, 2026-11-20: "I don't see the little dots
 * neither in data stories nor in the data studio". A story draws its charts
 * inside a read-only editor (a TipTap node view), which is where a click can
 * get lost and which jsdom does not lay out, so this opens one for real
 * (network stubbed; the pipeline and DuckDB run), uses the menu, and looks
 * at the file.
 */
import { test, expect } from '@playwright/test'
import { readFile } from 'node:fs/promises'

const TITLE = 'Procurement spend by country, 2023'
const STORY = {
  id: 's1', title: 'Where the money went', status: 'published', visibility: 'public',
  created_by: null, created_at: '2026-11-20T10:00:00Z', updated_at: '2026-11-20T10:00:00Z',
  published_at: '2026-11-20T10:00:00Z', tags: [], sections: [],
  content_doc: {
    version: 2,
    tiptap: {
      type: 'doc',
      content: [
        { type: 'paragraph', content: [{ type: 'text', text: 'Germany spent the most.' }] },
        { type: 'widget', attrs: {
          widget_type: 'pipeline', schema_version: 1, title: TITLE,
          data_params: { sources: [{ name: 'spend', lang: 'sql', query: 'select spend' }], transform: '' },
          ui_params: { chart: 'bar_h', x: 'country', y: 'spend' },
        } },
      ],
    },
  },
}
const ROWS = { columns: ['country', 'spend'], rows: [
  ['Germany', 182340000], ['France', 151200000], ['Italy', 98760000], ['Spain', 76540000]] }

async function openStory(page) {
  await page.route(/\/(api|capi)\//, (route) => {
    const path = new URL(route.request().url()).pathname
    const json = (body, status = 200) =>
      route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(body) })
    if (path.endsWith('/data-stories/s1')) return json(STORY)
    if (path === '/api/query/sql') return json(ROWS)
    return json({ detail: 'stubbed' }, 401)
  })
  await page.goto('/stories/s1')
  const chart = page.getByTestId('story-body').getByTestId('shareable-chart')
  await expect(chart.locator('.hbc svg rect')).toHaveCount(4, { timeout: 30_000 })
  return chart
}

test('a story chart: the menu is there, and downloads the chart', async ({ page }) => {
  const chart = await openStory(page)
  // A reader gets the chart, not the editor's header (widget type, remove).
  await expect(page.getByTestId('widget-node').locator('.widget-node-header')).toHaveCount(0)
  await chart.getByTestId('pocket-menu-btn').click()
  const menu = chart.getByTestId('pocket-menu')
  await expect(menu.getByTestId('pocket-save-btn')).toBeVisible()
  await expect(menu.getByTestId('pocket-add-investigation-btn')).toBeVisible()
  const [file] = await Promise.all([page.waitForEvent('download'), menu.getByTestId('pocket-download-svg-btn').click()])
  expect(file.suggestedFilename()).toMatch(/\.svg$/)
  const svg = (await readFile(await file.path())).toString('utf8')
  expect(svg).toContain(`>${TITLE}</text>`)
  expect(svg).toContain('>Germany</text>')
})

test('a story chart: saved to the pocket under its title', async ({ page }) => {
  const chart = await openStory(page)
  await chart.getByTestId('pocket-menu-btn').click()
  await chart.getByTestId('pocket-save-btn').click()
  await expect(page.getByTestId('pocket-name-input')).toHaveValue(TITLE)
  await page.getByTestId('pocket-confirm').click()
  const saved = await page.evaluate(() => JSON.parse(localStorage.getItem('gmr-pocket') || '[]'))
  expect(saved[0]).toMatchObject({ name: TITLE, widget_type: 'pipeline' })
  expect(saved[0].config.ui_params).toEqual({ chart: 'bar_h', x: 'country', y: 'spend' })
})
