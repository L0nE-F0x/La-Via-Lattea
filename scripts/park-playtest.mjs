// Cold start from the map. The day pass must work on the very first click,
// even when the renderer is still compiling shaders for the arrival frame.
import { strict as assert } from 'node:assert'
import { chromium } from 'playwright'
import { preview } from 'vite'
import { parkSite } from '../src/park-shape.js'

const server = process.env.GAME_URL ? null : await preview({ preview: { host: '127.0.0.1', port: 4191 } })
const url = process.env.GAME_URL || server.resolvedUrls.local[0]
const browser = await chromium.launch({
  args: process.env.VULKAN
    ? ['--enable-unsafe-webgpu', '--enable-features=Vulkan', '--use-angle=gl']
    : ['--enable-unsafe-swiftshader'],
})

async function visit(mobile) {
  const page = await browser.newPage({
    hasTouch: mobile,
    isMobile: mobile,
    viewport: mobile ? { width: 844, height: 390 } : { width: 1440, height: 810 },
  })
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('response', (r) => {
    if (r.status() >= 400) errors.push(r.status() + ' ' + r.url())
  })
  const tap = (selector) => {
    const button = page.locator(selector).first()
    return mobile ? button.tap() : button.click()
  }

  if (new URL(url).searchParams.has('webgl'))
    await page.addInitScript(() => localStorage.setItem('viaSettings', JSON.stringify({ quality: 'Balanced' })))
  await page.goto(url)
  await tap('[data-act="map"]')
  await tap('[data-tab="runs"]')
  await page.getByRole('searchbox').fill('snowpark')
  const results = page.locator('[role="option"][data-index]')
  assert.equal(await results.count(), 1)
  assert.equal(await results.first().getAttribute('data-index'), String(parkSite.run))
  await tap('[role="option"][data-index]')
  await tap('[data-act="travel:runs' + parkSite.run + '"]')
  await page.locator('[data-act="purchase"]').waitFor({ timeout: 120000 })
  assert(await page.evaluate(() => document.querySelector('#loading').hidden && !!window.viaLattea))
  await tap('[data-act="purchase"]')
  await page.waitForFunction(() => {
    const s = window.viaLattea.state()
    return s.mode === 'ride' && s.pass && s.time > 3
  })
  const site = await page.evaluate(() => window.viaLattea.state().park)
  assert.equal(site.name, parkSite.park)
  if (mobile) await tap('#replayBtn')
  else await page.keyboard.press('p')
  await tap('#replay [data-cam="planted"]')
  await page.waitForFunction(() => window.viaLattea.replay.state().camera === 'planted')
  assert.equal(await page.locator('#replay [data-cam]').count(), 9)
  if (mobile) {
    await tap('[data-cam="orbit"]')
    for (const [width, height] of [
      [390, 844],
      [320, 568],
      [844, 390],
    ]) {
      await page.setViewportSize({ width, height })
      await page.waitForFunction(() => {
        const cam = document.querySelector('[data-cam="orbit"][aria-pressed="true"]')
        if (!cam) return false
        const strip = cam.parentElement.getBoundingClientRect()
        const rect = cam.getBoundingClientRect()
        return rect.left >= strip.left && rect.right <= strip.right
      })
      for (const button of ['clean', 'exit']) {
        const bounds = await page.locator('.replay-top [data-replay="' + button + '"]').boundingBox()
        assert(bounds && bounds.x >= 0 && bounds.x + bounds.width <= width, button + ' at ' + width)
      }
      await tap('.replay-top [data-replay="clean"]')
      await page.locator('.replay-top').waitFor({ state: 'hidden' })
      await tap('.replay-clean-pill')
    }
    await page.setViewportSize({ width: 320, height: 568 })
    await tap('[data-replay="exit"]')
    await tap('#tools [data-act="pause"]')
    await tap('#panel [data-act="replay"]')
  }
  await tap('[data-replay="exit"]')
  if (mobile) {
    await page.setViewportSize({ width: 844, height: 390 })
    await tap('#statsBtn')
  } else await page.keyboard.press('i')
  await tap('[data-tab="history"]')
  await page.locator('.history-list').waitFor({ state: 'attached' })
  assert.deepEqual(errors, [])
  console.log(mobile ? 'Touch' : 'Desktop', site.name, '· pass, ride, Trackside and history passed')
  await page.close()
}

try {
  await visit(false)
  await visit(true)
} finally {
  await browser.close()
  await server?.close()
}
