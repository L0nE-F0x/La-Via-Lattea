// Drive from the public map. Only use the live read-only rider state to
// decide when to steer, never reposition a rider or inject a trick.
import { strict as assert } from 'node:assert'
import { readFile } from 'node:fs/promises'
import { chromium } from 'playwright'
import { at, bearing, point, wrap, nearest } from '../src/routes.js'
import { parkSite } from '../src/park-shape.js'

const atlas = JSON.parse(await readFile(new URL('../public/atlas.json', import.meta.url)))
const browser = await chromium.launch({
  args: ['--enable-unsafe-webgpu', '--enable-features=Vulkan', '--use-angle=gl'],
})
const url = process.env.GAME_URL || 'http://127.0.0.1:4268/'
const quality = url.includes('webgl') ? 'Balanced' : 'High'
const folder = process.env.CAPTURES
async function visit(mobile) {
  const device = mobile ? 'touch' : 'keyboard'
  const page = await browser.newPage({
    hasTouch: mobile,
    isMobile: mobile,
    viewport: mobile ? { width: 844, height: 390 } : { width: 1440, height: 810 },
  })
  const cdp = await page.context().newCDPSession(page)
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('response', (r) => {
    if (r.status() >= 400) errors.push(r.status() + ' ' + r.url())
  })
  const tap = async (selector) => {
    const el = page.locator(selector + ':visible').first()
    await (mobile ? el.tap() : el.click())
  }
  const shot = async (name) => {
    if (folder) await page.screenshot({ path: folder + '/' + device + '-' + name + '.jpg', quality: 95 })
  }
  const state = () => page.evaluate(() => window.viaLattea.state())
  const travel = async (i, search) => {
    await tap('[data-act=map]')
    await tap('[data-tab=runs]')
    await page.getByRole('searchbox').fill(search)
    await tap('[role=option][data-index="' + i + '"]')
    await tap('[data-act="travel:runs' + i + '"]')
  }
  await page.addInitScript(
    (quality) => localStorage.setItem('viaSettings', JSON.stringify({ quality })),
    quality,
  )
  await page.goto(url)
  await travel(parkSite.run, 'snowpark')
  await page.locator('[data-act=purchase]').waitFor({ timeout: 120000 })
  await tap('[data-act=purchase]')
  await page.waitForFunction(() => window.viaLattea.state().mode === 'ride')
  async function ride(i, offset, end) {
    const line = atlas.runs[i]
    const stick = mobile ? await page.locator('.stick').boundingBox() : null
    let key = ''
    const views = [70, 90, 143, 216, 242]
    const touch = (type, steer) =>
      cdp.send('Input.dispatchTouchEvent', {
        type,
        touchPoints:
          type === 'touchEnd'
            ? []
            : [{ x: stick.x + stick.width * (0.5 - 0.4 * steer), y: stick.y + stick.height / 2 }],
      })
    if (mobile) await touch('touchStart', 0)
    const steer = async (value) => {
      const target = value > 0 ? 'a' : value < 0 ? 'd' : ''
      if (target === key) return
      if (mobile) await touch('touchMove', value)
      else {
        if (key) await page.keyboard.up(key)
        if (target) await page.keyboard.down(target)
      }
      key = target
    }
    const seen = new Map()
    const start = await state()
    const deadline = Date.now() + 90000
    assert.equal(start.runIndex, i)
    for (;;) {
      assert(Date.now() < deadline, 'ride stalled')
      await page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => resolve())))
      const s = await state()
      const { s: progress } = nearest(line, s.p)
      if (s.landing?.settled && s.landing.jump) seen.set(s.landing.jump.size, s.landing)
      if (progress >= end) break
      assert(s.time - start.time < 45 && s.mode === 'ride' && !s.wipeout, JSON.stringify(s))
      const ahead = progress + 10
      const yaw = bearing(at(line, ahead - 8), at(line, ahead + 8))
      const goal = point(at(line, ahead), yaw + Math.PI / 2, offset)
      const change = wrap(bearing(s.p, goal) - s.rot) - s.edge * 0.07
      await steer(s.air > 0 || Math.abs(change) < 0.011 ? 0 : Math.sign(change))
      if (folder && progress >= views[0]) await shot(i + '-' + views.shift())
    }
    await steer(0)
    if (mobile) await touch('touchEnd')
    return [...seen.values()]
  }
  const results = await ride(parkSite.run, parkSite.offset, 245)
  console.log(
    device,
    'Standard',
    results.map((r) => [r.jump.name, r.points, r.save]),
  )
  assert.deepEqual(
    results.map((r) => r.jump.size),
    ['S', 'M', 'L'],
  )
  assert(results.every((r) => r.points > 0 && !r.save && !r.caught))
  await shot('line')
  assert.deepEqual(errors, [])
  await page.close()
}
try {
  await visit(false)
  await visit(true)
} finally {
  await browser.close()
}
