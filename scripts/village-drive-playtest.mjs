import { strict as assert } from 'node:assert'
import { mkdir } from 'node:fs/promises'
import { chromium } from 'playwright'

const url = process.env.GAME_URL || 'http://127.0.0.1:4268/'
const webgl = new URL(url).searchParams.has('webgl')
const folder = process.env.CAPTURES
if (folder) await mkdir(folder, { recursive: true })
const browser = await chromium.launch({
  args: ['--enable-unsafe-webgpu', '--enable-features=Vulkan', '--use-angle=gl'],
})
async function visit(mobile) {
  const device = mobile ? 'touch' : 'keyboard'
  const page = await browser.newPage({
    viewport: mobile ? { width: 390, height: 844 } : { width: 1440, height: 810 },
    hasTouch: mobile,
    isMobile: mobile,
  })
  const cdp = await page.context().newCDPSession(page)
  const errors = []
  page.on('pageerror', (err) => {
    errors.push(err.message)
    console.error(err)
  })
  page.on('console', (m) => {
    if (['error', 'warning'].includes(m.type())) console.warn(m.text().slice(0, 230))
  })
  page.on('response', (r) => {
    if (r.status() >= 400 && new URL(r.url()).origin === new URL(url).origin)
      errors.push(r.status() + ' ' + r.url())
  })
  page.setDefaultTimeout(9000)
  const act = async (name) => {
    const b = page.locator('[data-act="' + name + '"]:visible').first()
    await (mobile ? b.tap() : b.click())
  }
  const trip = (k) => act('trip:' + k)
  const state = () => page.evaluate(() => window.viaLattea?.state())
  const until = (field, value, timeout = 9000) =>
    page.waitForFunction(([f, v]) => window.viaLattea?.state()[f] === v, [field, value], { timeout })
  const shot = async (name) => {
    if (folder) await page.screenshot({ path: folder + '/' + device + '-' + name + '.jpg', quality: 96 })
  }
  const use = () => (mobile ? act('interact') : page.keyboard.press('e'))
  async function move(down, x = 0, y = -1) {
    if (!mobile) {
      const key = y > 0 ? 's' : x < 0 ? 'a' : x > 0 ? 'd' : 'w'
      return down ? page.keyboard.down(key) : page.keyboard.up(key)
    }
    const b = await page.locator('.stick').boundingBox()
    await cdp.send('Input.dispatchTouchEvent', {
      type: down ? 'touchStart' : 'touchEnd',
      touchPoints: down
        ? [{ x: b.x + b.width * (0.5 + x * 0.47), y: b.y + b.height * (0.5 + y * 0.47) }]
        : [],
    })
  }
  try {
    await page.addInitScript(
      (quality) => localStorage.setItem('viaSettings', JSON.stringify({ quality, clockRate: '1' })),
      webgl ? 'Balanced' : 'High',
    )
    await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 45000 })
    await page.evaluate(() => document.fonts.ready)
    await trip('home')
    let parked = 0
    for (let i = 1; i <= 8; i++) {
      if (i !== 1) {
        await act('pause')
        await trip('home')
      }
      if (i % 2 === 1) {
        await trip('drives')
        await page.locator('[data-act="travel:streets1"]').waitFor()
        if (i === 1) await shot('drives')
      } else {
        await trip('towns')
        await page.locator('[name=village]').selectOption(String(i))
        if (i === 4 || i === 8) await shot('map-' + i)
      }
      assert.ok(await page.locator('#panel').evaluate((d) => d.scrollWidth <= d.clientWidth + 1))
      await act('travel:streets' + i)
      await until('mode', 'drive', 100000)
      await page.waitForFunction((i) => window.viaLattea.state().driving?.area === i, i)
      await page.waitForTimeout(750)
      const start = await state()
      assert.ok(start.street)
      assert.equal(start.driving.blocked, false)
      await shot('town-' + i)
      console.log(device, start.backend, i, start.street, start.p)
      await move(true)
      await page.waitForFunction(([x, z]) => {
        const s = window.viaLattea.state()
        return Math.hypot(s.p[0] - x, s.p[1] - z) > 5.8
      }, start.p)
      await move(false)
      await move(true, 0, 1)
      await page.waitForFunction(() => window.viaLattea.state().driving.speed < 0.06)
      await move(false, 0, 1)
      await page.waitForTimeout(250)
      const stop = await state()
      if (stop.driving.parked) {
        assert.ok(stop.driving.parked.bay >= 1 && stop.driving.parked.bay <= 3)
        parked++
      }
      console.log('stopped', Math.hypot(stop.p[0] - start.p[0], stop.p[1] - start.p[1]), stop.driving.parked)
      if (i === 2 || i === 7) await shot('stop-' + i)
      await use()
      await until('mode', 'walk')
      await until('interact', 'car')
      if (i === 2 || i === 7) await shot('walk-' + i)
      await use()
      await until('mode', 'drive')
      assert.equal((await state()).driving.area, i)
      assert.ok(Math.hypot((await state()).p[0] - stop.p[0], (await state()).p[1] - stop.p[1]) < 0.3)
      if (i === 3 || i === 8) {
        await move(true, -0.84, 0)
        await page.waitForFunction(() => Math.abs(window.viaLattea.state().driving.wheel) > 0.1)
        await move(false, -0.84, 0)
        if (mobile) await page.locator('[data-key=r]').tap()
        else await page.keyboard.press('r')
        await page.waitForFunction(
          (p) => Math.hypot(...window.viaLattea.state().p.map((q, i) => q - p[i])) < 0.1,
          start.p,
        )
      }
      assert.deepEqual(errors, [])
    }
    // Grades change the braking distance. Check that rolling into a marked
    // bay worked as well as getting out on an unmarked stretch.
    assert.ok(parked > 0)
    await act('pause')
    await trip('home')
    await trip('towns')
    await page.locator('[name=village]').selectOption('7')
    await act('travel:tour7')
    await page.waitForFunction(() => window.viaLattea.state().driving?.area === 7)
    const from = await state()
    assert.equal(from.street, 'Via Nazionale')
    assert.equal(from.driving.parked, null)
    await move(true)
    await page.waitForFunction(([x, z]) => {
      const { p } = window.viaLattea.state()
      return Math.hypot(p[0] - x, p[1] - z) > 10
    }, from.p)
    await move(false)
    await shot('approach')
    assert.deepEqual(errors, [])
    console.log(device, parked, 'marked stops, 8 re-entries and Via Nazionale passed')
  } catch (error) {
    console.error(await state().then((s) => [s?.mode, s?.driving, s?.interact, s?.p]))
    await shot('failure')
    throw error
  } finally {
    await page.close()
  }
}
try {
  await visit(false)
  await visit(true)
} finally {
  await browser.close()
}
