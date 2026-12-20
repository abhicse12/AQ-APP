import { chromium } from 'playwright-core'
import assert from 'node:assert/strict'
import { mkdir } from 'node:fs/promises'

await mkdir('.tmp', { recursive: true })
const browser = await chromium.launch({
  channel: process.env.BROWSER_CHANNEL || 'chrome',
  headless: true,
})
const errors = []
try {
  for (const width of [1440, 390]) {
    const page = await browser.newPage({ viewport: { width, height: width === 390 ? 844 : 960 } })
    page.setDefaultTimeout(16000)
    page.on('pageerror', (e) => {
      errors.push(e.message)
      console.error(e.message)
    })
    page.on('console', (m) => {
      if (m.type() === 'error') console.log(m.text().slice(0, 120))
    })
    const button = (name) => page.getByRole('button', { name, exact: true })
    await page.goto(process.env.APP_URL || 'http://127.0.0.1:5173', { timeout: 60000 })
    await page.getByText('Practice planner', { exact: true }).waitFor()
    await page.waitForTimeout(1900)
    await page.screenshot({ path: '.tmp/planner-' + width + '.png', fullPage: true })
    assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
    await button('Share plan').click()
    const link = await page.getByLabel('Practice link').inputValue()
    assert(link.startsWith(new URL(page.url()).origin + '/#practice='))
    await page.keyboard.press('Escape')
    const teammate = await browser.newPage({ viewport: { width, height: 844 } })
    const apiCalls = []
    teammate.on('request', (r) => {
      if (r.url().includes('amazonaws.com')) apiCalls.push(r.method())
    })
    await teammate.goto(link)
    await teammate.getByText('Replay snapshot', { exact: true }).waitFor()
    assert.equal(await teammate.getByRole('button').count(), 0)
    assert.equal(await teammate.locator('.observation').count(), 3)
    assert(await teammate.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
    assert.deepEqual(apiCalls, [])
    await teammate.screenshot({ path: '.tmp/share-' + width + '.png', fullPage: true })
    await teammate.close()
    await button('View estimate').click()
    await page
      .getByRole('dialog')
      .getByText(/Station weight/)
      .first()
      .waitFor()
    await page.keyboard.press('Escape')
    await page.getByLabel('Simulate stale station').selectOption('3409439')
    assert.match(await page.locator('.recommendation h2').innerText(), /SP College Ground/)
    await button('Reset').click()
    await page.getByLabel('Practice date').selectOption('1')
    await page.locator('.reading').first().click()
    await page.keyboard.press('Escape')
    await button('Grounds').click()
    await button('Add ground').waitFor()
    await page.evaluate(() => document.fonts.ready)
    await page.waitForTimeout(1250)
    await page.screenshot({ path: '.tmp/grounds-' + width + '.png', fullPage: true })
    assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
    await button('Add ground').click()
    await page.locator('.leaflet-container').click({ position: { x: 110, y: 120 } })
    assert(await page.getByLabel('Latitude').inputValue())
    await page.getByLabel('Ground name').fill('QA Ground')
    await button('Save ground').click()
    await button('Edit QA Ground').click()
    await page.getByLabel('Ground name').fill('Renamed')
    await button('Save ground').click()
    await button('Delete Renamed').waitFor()
    await page.reload()
    await button('Grounds').click()
    await button('Delete Renamed').click()
    await button('Delete ground').click()
    await button('Delete Renamed').waitFor({ state: 'detached' })
    await button('Practice settings').first().click()
    await page.getByRole('checkbox').check()
    await button('Save settings').click()
    await page.reload()
    await button('Practice settings').first().click()
    assert(await page.getByRole('checkbox').isChecked())
    await page.keyboard.press('Escape')
    console.log(width + 'px ground and settings checks passed')
    await page.close()
  }
  assert.deepEqual(errors, [])
} finally {
  await browser.close()
}
