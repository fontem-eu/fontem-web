import { test, expect } from '@playwright/test'

/**
 * Display settings must work with no account.
 *
 * Regression guard: 5dd542d ("lean profile menu") folded theme /
 * language / palette into the signed-in-only profile surface and moved
 * them to /account, and a visitor had no discoverable way to change
 * language. Then the header gear held them, on desktop only, and a
 * Portuguese reader in France still did not find how to leave French
 * (2026-12-05). So a signed-out visitor now has a globe and a theme
 * switch in the header on every width, and log in beside them (a door
 * icon on a phone). The gear is for signed-in users. /account still holds
 * every preference, the palette included, through the drawer's account
 * row ("Log in · Preferences").
 *
 * Playwright's default context carries no cookies or localStorage, so
 * every test below is anonymous; `expectAnonymous` asserts that rather
 * than relying on it.
 */

async function expectAnonymous(page) {
  const user = await page.evaluate(() => globalThis.localStorage?.getItem('fontem-user') ?? null)
  expect(user).toBeNull()
}

/** Pick a language from the header globe; the menu closes on a pick. */
async function pickLanguage(page, code) {
  await page.locator('[data-testid="header-lang"]').click()
  await expect(page.locator('[data-testid="header-lang-menu"]')).toBeVisible()
  await page.locator(`[data-testid="header-lang-${code}"]`).click()
  await expect(page.locator('html')).toHaveAttribute('lang', code)
}

test.describe('Anonymous display settings', () => {
  test('an unauthenticated visitor can change the language from the header globe', async ({ page }) => {
    await page.goto('/')
    await expectAnonymous(page)

    const globe = page.locator('[data-testid="header-lang"]')
    await expect(globe).toBeVisible()

    await pickLanguage(page, 'fr')
    await expectAnonymous(page)

    // German is fully translated, so the label must actually resolve to
    // the German string rather than falling back to English.
    await pickLanguage(page, 'de')
    await expect(globe).toHaveAttribute('aria-label', 'Sprache')

    // The choice survives a reload, still with no account.
    await page.reload()
    await expect(page.locator('html')).toHaveAttribute('lang', 'de')
    await expectAnonymous(page)
  })

  test('the rail has no Preferences button; its account row leads to the settings', async ({ page }) => {
    await page.goto('/')
    await expectAnonymous(page)
    await expect(page.locator('[data-testid="rail-settings"]')).toHaveCount(0)
    const account = page.locator('[data-testid="rail-account"]')
    await expect(account).toContainText('Preferences')
    await account.click()
    await page.locator('[data-testid="account-lang-picker"]').selectOption('de')
    await expect(page.locator('html')).toHaveAttribute('lang', 'de')
    await expectAnonymous(page)
  })

  test('the header theme switch flips the theme with no account, and keeps it', async ({ page }) => {
    await page.goto('/')
    await expectAnonymous(page)
    const dark = () => page.evaluate(() => document.documentElement.classList.contains('dark'))
    const before = await dark()
    await page.locator('[data-testid="header-theme"]').click()
    await expect.poll(dark).toBe(!before)
    await page.reload()
    await expect.poll(dark).toBe(!before)
    await expectAnonymous(page)
  })

  test('a visitor gets no gear: the globe and the theme switch replace it', async ({ page }) => {
    await page.goto('/')
    await expect(page.locator('[data-testid="settings-trigger"]')).toHaveCount(0)
    await expect(page.locator('[data-testid="header-login"]')).toHaveText('Log in / Sign up')
  })
})

test.describe('Language switching', () => {
  test('plural keys render different numerals in the same locale', async ({ page }) => {
    await page.goto('/')
    await expect(page.locator('[data-testid="i18n-plural-zero"]')).toContainText('no contracts')
    await expect(page.locator('[data-testid="i18n-plural-one"]')).toContainText('1 contract')
    await expect(page.locator('[data-testid="i18n-plural-many"]')).toContainText('5 contracts')

    // German uses 2 CLDR forms (one | other); count=0 picks the
    // 'no contracts' form, 1 the singular, 5 the plural.
    await pickLanguage(page, 'de')
    await expect(page.locator('[data-testid="i18n-plural-zero"]')).toContainText('keine Aufträge')
    await expect(page.locator('[data-testid="i18n-plural-one"]')).toContainText('1 Auftrag')
    await expect(page.locator('[data-testid="i18n-plural-many"]')).toContainText('5 Aufträge')
  })
})

/**
 * Mobile. At 412px the bar holds the brand, the search box and a visitor's
 * three icons: globe, theme, and log in as a door. Written out, log in
 * left the search box 206px in English and 150px in Portuguese; three
 * 32px icons leave it 226px in every language (measured 2026-12-05).
 * responsive.spec.js holds the 200px floor.
 */
test.describe('Anonymous display settings — mobile', () => {
  test.use({ viewport: { width: 412, height: 915 } })

  test('the bar has the globe, the theme switch and the door, and search stays usable', async ({ page }) => {
    await page.goto('/')
    for (const id of ['header-lang', 'header-theme', 'header-login']) {
      await expect(page.locator(`[data-testid="${id}"]`)).toBeVisible()
    }
    await expect(page.locator('[data-testid="settings-trigger"]')).toHaveCount(0)
    // The door: an icon with the full label as its name, no words in the bar.
    const login = page.locator('[data-testid="header-login"]')
    await expect(login).toHaveAttribute('aria-label', 'Log in / Sign up')
    await expect(login.locator('.profile-login-text')).toBeHidden()
    const box = await page.locator('input[type="search"]').boundingBox()
    expect(box.width).toBeGreaterThan(200)
  })

  test('a visitor changes the language from the globe on a phone', async ({ page }) => {
    await page.goto('/')
    await expectAnonymous(page)
    await pickLanguage(page, 'pt')
    await expect(page.locator('[data-testid="header-login"]')).toHaveAttribute('aria-label', 'Iniciar sessão / Registar')
    await expectAnonymous(page)
  })

  test('settings are still reachable from the nav drawer, via the account row', async ({ page }) => {
    await page.goto('/')
    await expectAnonymous(page)
    // The brand mark is the menu control below the rail breakpoint.
    await page.locator('[data-testid="nav-toggle"]').click()
    const account = page.locator('[data-testid="rail-account"]')
    await expect(account).toBeVisible()
    await expect(account).toContainText('Preferences')
    await account.click()
    await page.locator('[data-testid="account-lang-picker"]').selectOption('de')
    await expect(page.locator('html')).toHaveAttribute('lang', 'de')
    await expectAnonymous(page)
  })
})

/**
 * The globe's list is teleported to <body>; assert it is genuinely on
 * screen and on top, not merely laid out. Its last row is the case that
 * failed: on a first visit the cookie banner covered Română to Svenska.
 */
test.describe('Language menu — rendering', () => {
  for (const viewport of [{ width: 1280, height: 800 }, { width: 412, height: 915 }]) {
    test(`the globe's list is on screen and on top, last row included (${viewport.width}px)`, async ({ page }) => {
      await page.setViewportSize(viewport)
      await page.goto('/')
      await page.locator('[data-testid="header-lang"]').click()
      const menu = page.locator('[data-testid="header-lang-menu"]')
      const box = await menu.boundingBox()
      expect(box.x).toBeGreaterThanOrEqual(0)
      expect(box.y).toBeGreaterThanOrEqual(0)
      expect(box.x + box.width).toBeLessThanOrEqual(viewport.width + 1)
      expect(box.y + box.height).toBeLessThanOrEqual(viewport.height + 1)
      const last = page.locator('[data-testid="header-lang-sv"]')
      await last.scrollIntoViewIfNeeded()
      const row = await last.boundingBox()
      const onTop = await page.evaluate(({ x, y }) => {
        const el = document.elementFromPoint(x, y)
        return !!el?.closest('[data-testid="header-lang-menu"]')
      }, { x: row.x + row.width / 2, y: row.y + row.height / 2 })
      expect(onTop).toBe(true)
    })
  }
})
