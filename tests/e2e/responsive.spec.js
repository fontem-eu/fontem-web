import { test, expect, devices } from '@playwright/test'

// Force Pixel 7 viewport for every test in this file,
// regardless of which Playwright project runs it.
test.use({ ...devices['Pixel 7'] }) // 412×839

test.describe('Responsive layout — Android (Pixel 7, 412px)', () => {
  // ── Home page ────────────────────────────────────────────────

  test('home page has no horizontal overflow', async ({ page }) => {
    await page.goto('/')
    const overflow = await page.evaluate(() => document.body.scrollWidth > window.innerWidth)
    expect(overflow).toBe(false)
  })

  test('logo and search input are both visible in the header', async ({ page }) => {
    await page.goto('/')
    await expect(page.locator('h1')).toBeVisible()
    await expect(page.locator('input[type="search"]')).toBeVisible()
  })

  test('header does not overflow the viewport width', async ({ page }) => {
    await page.goto('/')
    const header = page.locator('header')
    const box = await header.boundingBox()
    expect(box.width).toBeLessThanOrEqual(412)
  })

  test('feature cards grid is hidden on mobile (compact landing)', async ({ page }) => {
    await page.goto('/')
    // Feature cards are desktop-only — hidden on mobile to keep the landing page compact
    await expect(page.locator('[data-testid="features-grid"]')).toBeHidden()
  })

  test('popular tickers are visible and tappable on mobile', async ({ page }) => {
    await page.goto('/')
    // Popular ticker buttons should be visible and usable
    const aaplBtn = page.locator('button', { hasText: 'AAPL' })
    await expect(aaplBtn).toBeVisible()
    const box = await aaplBtn.boundingBox()
    // Each button should be at least 24px tall for comfortable tapping
    expect(box.height).toBeGreaterThanOrEqual(24)
  })

  // ── Ticker detail layout ─────────────────────────────────────

  test("an entity page's section links scroll sideways, the page does not", async ({ page }) => {
    await page.goto('/authority/97cebd5c-0b1a-527b-b8fb-8053ee35f2a8')
    await page.locator('[data-testid="section-nav"]').waitFor({ timeout: 15000 })
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)
    expect(overflow).toBeLessThanOrEqual(1)
    await page.locator('[data-testid="section-link-contracts"]').click()
    await expect(page).toHaveURL(/#contracts$/)
  })


  test('ticker detail has no horizontal overflow', async ({ page }) => {
    await page.goto('/c/AAPL/fundamentals')
    await page.locator('[data-testid="financials-panel"]').waitFor({ timeout: 10000 })

    const overflow = await page.evaluate(() => document.body.scrollWidth > window.innerWidth)
    expect(overflow).toBe(false)
  })

  test('financials panel fills the viewport width on mobile', async ({ page }) => {
    await page.goto('/c/AAPL/fundamentals')
    await page.locator('[data-testid="financials-panel"]').waitFor({ timeout: 10000 })

    const panelBox = await page.locator('[data-testid="financials-panel"]').boundingBox()
    // Panel should be close to full viewport width (412px minus padding)
    expect(panelBox.width).toBeGreaterThan(350)
  })

  // ── Navigation on mobile ─────────────────────────────────────

  test('searching and clicking a ticker works on mobile', async ({ page }) => {
    await page.goto('/')
    await page.fill('input[type="search"]', 'AAPL')
    const card = page.locator('.gmr-card').filter({ hasText: 'AAPL' }).first()
    await card.waitFor({ timeout: 5000 })
    await card.click()

    await expect(page).toHaveURL(/\/c\/AAPL\//, { timeout: 3000 })
    await expect(page.locator('[data-testid="financials-panel"]')).toBeVisible({ timeout: 10000 })
  })

  test('logo click navigates home on mobile', async ({ page }) => {
    await page.goto('/c/AAPL/fundamentals')
    await page.locator('[data-testid="financials-panel"]').waitFor({ timeout: 10000 })

    await page.locator('h1').click()
    await expect(page).toHaveURL('/', { timeout: 3000 })
  })

  // ── Slim logo ────────────────────────────────────────────────

  test('logo reads only "GMR" on mobile (not "Knowledge Graph")', async ({ page }) => {
    await page.goto('/')
    // "GMR" is visible
    await expect(page.locator('h1 span').first()).toBeVisible()
    await expect(page.locator('h1 span').first()).toHaveText('GMR')
    // "Knowledge Graph" span exists in DOM but is hidden on mobile
    const kgSpan = page.locator('h1 span', { hasText: 'Knowledge Graph' })
    await expect(kgSpan).toBeHidden()
  })

  test('search input has enough width to be usable when logo is slim', async ({ page }) => {
    await page.goto('/')
    const input = page.locator('input[type="search"]')
    await expect(input).toBeVisible()
    const box = await input.boundingBox()
    // On Pixel 7 (412px) the search bar should have at least 200px to type in
    expect(box.width).toBeGreaterThan(200)
  })
})
