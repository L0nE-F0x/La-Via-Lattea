import { strict as assert } from 'node:assert'
import { mkdir } from 'node:fs/promises'
import { chromium } from 'playwright'

const url = process.env.GAME_URL || 'http://127.0.0.1:4268/'
const sport = process.env.SPORT || 'Snowboard'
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
      const key = x < 0 ? 'a' : x > 0 ? 'd' : 'w'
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
      ([quality, sport]) =>
        localStorage.setItem('viaSettings', JSON.stringify({ quality, sport, clockRate: '1' })),
      [webgl ? 'Balanced' : 'High', sport],
    )
    await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 45000 })
    await page.evaluate(() => document.fonts.ready)
    await page.waitForTimeout(400)
    await shot('title')
    await trip('home')
    await page.waitForTimeout(400)
    await fits()
    await shot('plan')
    assert.equal(await page.locator('[data-total]').textContent(), '€557')
    await page.locator('[name=lesson]').uncheck()
    assert.equal(await page.locator('[data-total]').textContent(), '€502')
    await page.locator('[name=lesson]').check()
    const [file] = await Promise.all([page.waitForEvent('download'), trip('calendar')])
    assert.ok(file.suggestedFilename().endsWith('.ics'))
    await trip('towns')
    await page.locator('[name=village]').waitFor()
    assert.equal(await page.locator('[name=village] option').count(), 9)
    await fits()
    await shot('streets')
    for (let i = 1; i < 9; i++) await page.locator('[name=village]').selectOption(String(i))
    await shot('france')
    await trip('forecast')
    await page.waitForFunction(
      () => !document.querySelector('[data-days]').innerText.includes('Checking'),
      null,
      { timeout: 12000 },
    )
    console.log(
      device,
      await page
        .locator('[data-days]')
        .innerText()
        .then((t) => t.slice(0, 62)),
    )
    await shot('weather')
    await trip('plan')
    await trip('begin')
    await counter('rent')
    assert.match(
      await page.locator('#panel').innerText(),
      sport === 'Skis' ? /ski rental/i : /snowboard rental/i,
    )
    await page.locator('[name=board][value=powder]').check()
    await page.locator('[name=boots]').selectOption('soft')
    await page.locator('[name=bindings]').selectOption('stiff')
    await trip('buy-rental')
    assert.deepEqual((await state()).trip.setup, { board: 'powder', boots: 'soft', bindings: 'stiff' })
    await trip('buy-multi')
    assert.equal((await state()).money, 641)
    await shot('today')
    await trip('go-school')
    await counter('lesson')
    await trip('buy-lesson')
    await trip('go-meeting')
    assert.ok((await state()).trip.stamps.includes('meeting'))
    await page.waitForTimeout(300)
    await shot('cit-roc')
    await menu()
    await trip('go-turns')
    await until('mode', 'ride')
    await page.waitForTimeout(1600)
    for (const x of [-1, 1, -1]) {
      await move(true, x, 0)
      await page.waitForTimeout(660)
      await move(false, x, 0)
      await page.waitForTimeout(220)
    }
    const ride = await state()
    assert.equal(ride.trip.setup.board, 'powder')
    console.log(device, 'riding', ride.speed, ride.trip.turns, ride.trip.energy)
    assert.equal(ride.trip.turns, 3)
    await shot('riding')
    if (mobile) {
      await act('pause')
      await act('replay')
    } else await page.keyboard.press('p')
    const tap = (sel) =>
      mobile
        ? page
            .locator(sel + ':visible')
            .first()
            .tap()
        : page
            .locator(sel + ':visible')
            .first()
            .click()
    await tap('[data-replay="photo"]')
    await Promise.all([page.waitForEvent('download', { timeout: 16000 }), tap('[data-photo="capture"]')])
    await page.waitForFunction(() => window.viaLattea.state().trip.stamps.includes('photo'))
    await tap('[data-photo="exit"]')
    await tap('[data-replay="exit"]')
    await menu()
    await trip('go-food')
    await act('order:0')
    await until('mode', 'meal')
    assert.equal((await state()).money, 573)
    await menu()
    await trip('go-drive')
    await until('street', 'Via Fraiteve')
    await move(true)
    await page.waitForTimeout(4000)
    await shot('drive')
    await until('mode', 'walk', 65000)
    await move(false)
    assert.ok((await state()).trip.stamps.includes('drive'))
    await menu()
    await trip('go-sleep')
    await counter('hotel')
    await trip('stay')
    await until('day', 2)
    await page.reload({ waitUntil: 'domcontentloaded', timeout: 40000 })
    await trip('home')
    await trip('resume')
    await until('day', 2, 100000)
    const restored = await state()
    assert.equal(restored.money, 478)
    assert.equal(restored.trip.setup, null)
    assert.equal(restored.trip.energy > 99, true)
    assert.ok(restored.pass && restored.trip.stamps.includes('sleep'))
    await menu()
    await trip('journal')
    await page.locator('.trip-photos img').evaluate((img) => img.decode())
    await shot('journal')
    await trip('today')
    await trip('free')
    await until('pass', true)
    assert.equal((await state()).trip.mode, 'free')
    assert.deepEqual(errors, [])
    console.log(device, webgl ? 'WebGL' : 'WebGPU', 'PASS', restored.trip)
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
