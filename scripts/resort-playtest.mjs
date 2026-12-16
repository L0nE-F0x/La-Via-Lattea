// Use the public travel and camera controls throughout. The only automatic
// input on the snow is walking towards the counter from the marked arrival.
import { strict as assert } from 'node:assert'
import { mkdir, readFile } from 'node:fs/promises'
import { chromium } from 'playwright'
import { distance } from '../src/routes.js'
import { specials } from '../src/resort-guide.js'

const { areas } = JSON.parse(await readFile(new URL('../public/atlas.json', import.meta.url)))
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
  page.on('pageerror', (e) => {
    console.error(e)
    errors.push(e.message)
  })
  page.on('response', (r) => {
    if (r.status() >= 400) errors.push(r.status() + ' ' + r.url())
  })
  const act = async (name) => {
    const button = page.locator('[data-act="' + name + '"]:visible').first()
    await (mobile ? button.tap() : button.click())
  }
  const state = () => page.evaluate(() => window.viaLattea.state())
  const shot = async (name) => {
    if (folder) await page.screenshot({ path: folder + '/' + device + '-' + name + '.jpg', quality: 95 })
  }
  async function openGuide(i) {
    if (mobile) {
      await act('map')
      await page.locator('dialog .village-link').tap()
    } else await page.keyboard.press('g')
    const picker = page.getByRole('combobox', { name: 'Village' })
    await picker.selectOption(String(i))
    const panel = page.locator('dialog.villages')
    assert.ok(await panel.evaluate((d) => d.scrollWidth <= d.clientWidth + 1))
  }
  async function travel(where, i) {
    const attempt = await page.evaluate(() => window.viaLattea?.state().attempt)
    await openGuide(i)
    if (where === 'night' || where === 'shift') {
      const button = page.locator('[data-shift]')
      await (mobile ? button.tap() : button.click())
    }
    await act('travel:' + where + i)
    await page.waitForFunction(
      (previous) => {
        const s = window.viaLattea?.state()
        return s && s.attempt !== previous && s.time > 0.25
      },
      attempt,
      { timeout: 120000 },
    )
    await page.waitForTimeout(350)
  }
  async function forward(down) {
    if (!mobile) return down ? page.keyboard.down('w') : page.keyboard.up('w')
    const b = await page.locator('.stick').boundingBox()
    await cdp.send('Input.dispatchTouchEvent', {
      type: down ? 'touchStart' : 'touchEnd',
      touchPoints: down ? [{ x: b.x + b.width / 2, y: b.y + b.height * 0.03 }] : [],
    })
  }
  async function square(i) {
    await travel('square', i)
    const s = await state()
    assert.equal(s.mode, 'walk')
    assert.ok(distance(s.p, areas[i].p) < 450, areas[i].name + ' arrival')
    await shot('square-' + i)
    if (s.interact !== 'counter') {
      await forward(true)
      await page.waitForFunction(() => window.viaLattea.state().interact === 'counter', null, {
        timeout: 9000,
      })
      await forward(false)
    }
    await (mobile ? act('interact') : page.keyboard.press('e'))
    const paid = await state()
    assert.equal(paid.money, s.money - specials[i][1], areas[i].name + ' counter')
    console.log(device, areas[i].name, s.p, 'to counter', paid.p)
  }
  async function watch(i) {
    await travel('guest', i)
    await page.waitForFunction(() => window.viaLattea.state().resort.guest?.stage)
    const before = await state()
    const stats = await page.evaluate(() => window.viaLattea.stats.snapshot())
    const entry = before.resort.guest
    assert.equal(before.resort.journeys.length, areas.length)
    assert.equal(entry.id, before.resort.journeys[i].id)
    assert.equal(entry.area, i)
    await shot('street-' + i)
    await act('guest-rate')
    await page.waitForTimeout(650)
    const next = await state()
    assert.deepEqual(next.p, before.p)
    assert.equal(next.resort.guest.id, entry.id)
    assert.equal(next.resort.guest.outfit, entry.outfit)
    assert.ok(next.time > before.time)
    assert.deepEqual(await page.evaluate(() => window.viaLattea.stats.snapshot()), stats)
    await (mobile ? act('guest-end') : page.keyboard.press('Escape'))
    await page.waitForSelector('#journey', { state: 'hidden' })
    assert.deepEqual((await state()).p, before.p)
  }
  async function drive(i) {
    await travel('road', i)
    assert.equal((await state()).mode, 'drive')
    await forward(true)
    await page.waitForFunction(() => window.viaLattea.state().resort.road.next?.ahead < 48, null, {
      timeout: 48000,
    })
    await shot('road-' + i)
    await page.waitForFunction(() => window.viaLattea.state().resort.road.encounters.length > 0)
    await forward(false)
    const road = (await state()).resort.road
    console.log(device, 'Passing', road.encounters[0])
    assert.ok(road.closest > 0)
  }
  try {
    await page.addInitScript(
      (quality) => localStorage.setItem('viaSettings', JSON.stringify({ quality })),
      webgl ? 'Balanced' : 'High',
    )
    await page.goto(url)
    await square(0)
    await act('settings')
    assert.ok(
      (await page.locator('dialog.settings .mini').first().textContent()).includes(
        webgl ? 'WebGL 2' : 'WebGPU',
      ),
    )
    await act('close')
    await square(8)
    await watch(mobile ? 8 : 0)
    if (!mobile) for (let i = 1; i < 8; i++) await square(i)
    if (mobile) await page.setViewportSize({ width: 844, height: 390 })
    await drive(mobile ? 8 : 0)
    const area = mobile ? 8 : 0
    await travel('shift', area)
    const day = (await state()).resort.operations.crews[area]
    assert.ok(day.planned)
    assert.equal(day.state, 'parked')
    await shot('parked')
    await travel('night', area)
    const initial = (await state()).resort.operations.crews[area]
    // A turn can start with the tracks pivoting in place. Wait for a
    // metre of actual travel before judging the observer's clearance.
    await page.waitForFunction(
      ([i, start]) => window.viaLattea.state().resort.operations.crews[i].odometer > start + 1,
      [area, initial.odometer],
      { timeout: 12000 },
    )
    const night = (await state()).resort.operations.crews[area]
    console.log(device, night.name, night.shift, night.run, night.position)
    assert.ok(night.engine && night.visible)
    assert.ok(night.odometer > initial.odometer, 'The observer must not stop the groomer')
    assert.ok(distance(day.position, night.position) > 1)
    await shot('night')
    await act('guest-end')
    await openGuide(8)
    await shot('guide')
    assert.equal(await page.locator('[data-act^="travel:guest"]').count(), 0)
    assert.deepEqual(errors, [])
    console.log(device, 'passed')
  } catch (error) {
    await shot('failed')
    console.error('Errors', errors)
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
