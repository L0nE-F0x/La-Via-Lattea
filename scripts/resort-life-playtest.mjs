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
  const menu = () => (mobile ? page.locator('#tripTracker').tap() : page.keyboard.press('h'))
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
  async function counter(action) {
    await until('interact', 'enter', 100000)
    await page.waitForTimeout(360)
    await shot(action + '-street')
    await use()
    await until('mode', 'inside')
    await page.waitForTimeout(300)
    await shot(action + '-room')
    await move(true)
    await until('interact', action)
    await move(false)
    console.log(device, (await state()).interior, action)
    await use()
    await page.locator('#panel.holiday[open]').waitFor()
    await shot(action + '-desk')
  }
  async function fits() {
    assert.ok(await page.locator('#panel').evaluate((d) => d.scrollWidth <= d.clientWidth + 1))
  }
  try {
    await page.addInitScript(
      (quality) => localStorage.setItem('viaSettings', JSON.stringify({ quality, clockRate: '1' })),
      webgl ? 'Balanced' : 'High',
    )
    await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 45000 })
    await page.evaluate(() => document.fonts.ready)
    await page.waitForTimeout(400)
    await shot('title')
    await trip('home')
    await page.waitForTimeout(400)
    await fits()
    const side = process.env.APPROACH || (mobile ? 'west' : 'east')
    const select = (name, value) => page.locator('[name=' + name + ']').selectOption(value)
    await select('stay', 'day')
    assert.equal(await page.locator('.trip-length').isVisible(), false)
    if (process.env.DAY_VISIT) {
      assert.equal(await page.locator('[data-total]').textContent(), '€165')
      await trip('begin')
      await until('mode', 'walk', 100000)
      assert.equal((await state()).trip.days, 1)
      await menu()
      await trip('drives')
      await act('travel:upper')
      await until('mode', 'drive')
      await page.waitForTimeout(550)
      const start = await state()
      assert.match(start.street, /Fraiteve/)
      await move(true)
      await page.waitForTimeout(1200)
      if (!mobile) await page.keyboard.down('a')
      else await move(true, -0.74, -0.65)
      await page.waitForFunction(() => Math.abs(window.viaLattea.state().driving.wheel) > 0.07)
      if (!mobile) await page.keyboard.up('a')
      await move(false)
      assert.notDeepEqual((await state()).p, start.p)
      await shot('upper')
      await menu()
      await trip('go-sleep')
      await trip('next')
      await page.waitForFunction(() => window.viaLattea.state().trip.mode === 'free')
      await shot('finished')
      const saved = await page.evaluate(() => JSON.parse(localStorage.getItem('viaHoliday.v1')))
      assert.ok(saved.trip.finished)
      assert.equal(saved.trip.money, 350)
      assert.deepEqual(errors, [])
      console.log(device, 'PASS day visit, steering and finish')
      return
    }
    await select('stay', mobile ? 'home' : 'apartment')
    await select('base', mobile ? 'Sestriere' : 'Pragelato')
    await select('arrivalRoute', side)
    await shot('planner')
    await trip('begin')
    await until('gateway', side, 100000)
    assert.equal((await state()).backend, webgl ? 'WebGL 2' : 'WebGPU')
    await page.waitForTimeout(500)
    await move(true)
    await page.waitForTimeout(1800)
    await shot(side)
    console.log(device, side, (await state()).p)
    if (process.env.APPROACH) {
      for (let n = 0; n < 100; n++) {
        await page.waitForTimeout(8800)
        const s = await state()
        if (s.mode !== 'drive') break
        console.log(s.time.toFixed(1), s.speed.toFixed(1), s.p.map(Math.round))
        if (!(n % 3)) await shot(side + n)
      }
      await move(false)
      assert.ok((await state()).trip.stamps.includes('arrival'))
      assert.deepEqual(errors, [])
      console.log('Completed', side)
      return
    }
    await move(false)
    await use()
    await page.locator('[data-act="travel:motor"]').waitFor()
    await shot('arrival')
    await act('travel:motor')
    await until('mode', 'drive')
    await page.waitForTimeout(400)
    await shot('town')
    const car = await state()
    assert.ok(car.driving)
    await move(true)
    await page.waitForTimeout(1300)
    await move(false)
    assert.ok((await state()).speed > 0)
    await shot('street')
    await move(true, 0, 1)
    await page.waitForFunction(() => window.viaLattea.state().speed < -0.3)
    await move(false, 0, 1)
    await shot('reverse')
    if (mobile) await page.locator('[data-key=r]').tap()
    else await page.keyboard.press('r')
    await until('speed', 0)
    await page.waitForTimeout(400)
    await use()
    await until('mode', 'walk')
    await until('interact', 'car')
    await use()
    await until('mode', 'drive')
    assert.ok((await state()).driving)
    await menu()
    await trip('drives')
    await act('travel:garage')
    await page.waitForTimeout(600)
    await shot('garage')
    const from = await state()
    console.log('Garage', from.p, from.rot)
    await move(true)
    await page.waitForFunction(([x, z]) => {
      const s = window.viaLattea.state()
      return Math.hypot(s.p[0] - x, s.p[1] - z) > 3.76
    }, from.p)
    await move(false)
    await move(true, 0, 1)
    await page.waitForFunction(() => Math.abs(window.viaLattea.state().speed) < 0.1)
    await move(false, 0, 1)
    await page.waitForTimeout(450)
    console.log('In bay', (await state()).p, (await state()).driving)
    await shot('bay')
    await use()
    await until('mode', 'walk')
    await menu()
    await trip('go-square')
    await until('mode', 'walk')
    await page.waitForTimeout(600)
    await shot('square')
    await move(true)
    await page.waitForTimeout(1500)
    await move(false)
    await shot('steps')
    await menu()
    await trip('go-coffee')
    await until('interact', 'coffee')
    await page.waitForTimeout(450)
    await shot('coffee')
    await use()
    await menu()
    await trip('go-market')
    await counter('market')
    await fits()
    await trip('bundle')
    await trip('add-cheese')
    await trip('add-pasta')
    await shot('order')
    await trip('checkout')
    await trip('pack-apple')
    await fits()
    await trip('go-sleep')
    await counter('prep')
    await trip('make-dinner')
    await trip('make-sandwich')
    await trip('make-tea')
    await fits()
    await shot('packed')
    assert.deepEqual((await state()).trip.food, { shelf: {}, pack: { apple: 1, sandwich: 1, tea: 1 } })
    await trip('stay')
    await until('day', 2)
    assert.equal((await state()).money, 850 - (mobile ? 0 : 144) - 2 - 16)
    await menu()
    await trip('bag')
    await shot('bag')
    await trip('go-glade')
    await until('mode', 'walk')
    await page.waitForTimeout(700)
    await shot('clearing')
    console.log('Clearing', (await state()).p)
    await menu()
    await trip('bag')
    await trip('pic-start')
    await until('mode', 'picnic')
    await page.waitForTimeout(1100)
    await shot('picnic')
    for (const id of ['sandwich', 'tea']) {
      await use()
      await trip('taste-' + id)
      await page.waitForTimeout(id === 'sandwich' ? 1960 : 730)
      await shot(id)
      assert.equal((await state()).picnic.food, id)
      await page.waitForTimeout(1450)
    }
    await use()
    await trip('pic-photo')
    await page.waitForFunction(() => window.viaLattea.state().trip.stamps.includes('photo'))
    await use()
    await trip('pic-end')
    await until('mode', 'walk')
    await menu()
    await trip('journal')
    await page.locator('.trip-photos img').evaluate((img) => img.decode())
    await shot('journal')
    assert.deepEqual((await state()).trip.food.pack, { apple: 1 })
    assert.deepEqual(errors, [])
    console.log(device, webgl ? 'WebGL' : 'WebGPU', 'PASS', (await state()).trip)
  } catch (error) {
    console.log(
      await state()
        .then((s) => s && [s.mode, s.interact, s.p, s.interior, s.interiorPosition, s.trip])
        .catch(() => null),
    )
    await shot('failed')
    throw error
  } finally {
    await page.close()
  }
}
try {
  if (!process.env.TOUCH_ONLY) await visit(false)
  if (!process.env.DESKTOP_ONLY) await visit(true)
} finally {
  await browser.close()
}
