import { strict as assert } from 'node:assert'
import { mkdir } from 'node:fs/promises'
import { chromium } from 'playwright'

const url = process.env.GAME_URL || 'http://127.0.0.1:4283/'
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
  page.setDefaultTimeout(30000)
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
  try {
    await page.addInitScript(
      (quality) => localStorage.setItem('viaSettings', JSON.stringify({ quality, clockRate: '1' })),
      webgl ? 'Balanced' : 'High',
    )
    // Hold only the first grain image (timber). The separate terrain
    // loader must still finish before the renderer is configured.
    if (process.env.AISLE && process.env.SLOW_GRAIN) {
      await page.addInitScript(() => {
        const proto = HTMLImageElement.prototype
        const src = Object.getOwnPropertyDescriptor(proto, 'src')
        Object.defineProperty(proto, 'src', {
          ...src,
          set(url) {
            if (!String(url).endsWith('/grain.png')) return src.set.call(this, url)
            Object.defineProperty(proto, 'src', src)
            window.releaseGrain = () => src.set.call(this, url)
          },
        })
      })
    }
    await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 45000 })
    await page.evaluate(() => document.fonts.ready)
    const select = async (selector) => {
      const locator = page.locator(selector + ':visible').first()
      await (mobile ? locator.tap() : locator.click())
    }
    async function go(name, tag) {
      if (mobile) await select('#radar')
      else await page.keyboard.press('m')
      await select('[data-tab="doors"]')
      await page.locator('input[aria-label="Search map"]:visible').fill(name)
      await select('.list [data-index]')
      await page.waitForTimeout(750)
      if (tag === 'cinema') await shot('map')
      await select('.jump-card [data-act^="travel:"]')
      await until('mode', 'walk')
      await page.waitForTimeout(1300)
      const s = await state()
      console.log(device, name, s.p.map(Math.round), s.interact)
      await shot(tag)
      return s
    }
    await trip('home')
    await trip('towns')
    await page.locator('[name=village]').selectOption('0')
    if (process.env.AISLE) {
      await act('travel:aisle')
      await until('mode', 'drive', 120000)
      const start = await state()
      assert.equal(start.street, 'Piazzale Kandahar')
      assert.equal(start.driving.parked, null)
      await shot('entrance')
      if (process.env.SLOW_GRAIN) await page.evaluate(() => window.releaseGrain())
      const cdp = mobile && (await page.context().newCDPSession(page))
      if (mobile) {
        const b = await page.locator('.stick').boundingBox()
        await cdp.send('Input.dispatchTouchEvent', {
          type: 'touchStart',
          touchPoints: [{ x: b.x + b.width * 0.5, y: b.y + b.height * 0.03 }],
        })
      } else await page.keyboard.down('w')
      try {
        await page.waitForFunction(() => window.viaLattea.state().p[1] > 311, null, { timeout: 60000 })
      } finally {
        if (mobile) await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
        else await page.keyboard.up('w')
      }
      const end = await state()
      assert.equal(end.street, start.street)
      assert(Math.hypot(start.p[0] - end.p[0], start.p[1] - end.p[1]) > 170)
      await shot('exit')
      assert.deepEqual(errors, [])
      console.log(device, start.backend, 'Kandahar drive passed', end.p)
      return
    }
    await act('travel:kandahar')
    await until('mode', 'drive', 120000)
    await page.waitForTimeout(1000)
    const from = await state()
    console.log(from.street, from.p, from.driving.parked)
    assert.equal(from.street, 'Piazzale Kandahar')
    assert.equal(from.driving.parked?.name, 'Piazzale Kandahar')
    await shot('parking')
    await use()
    await until('mode', 'walk')
    const sq = await go('Piazza Fraiteve', 'piazza')
    assert.ok(Math.hypot(sq.p[0] + 94, sq.p[1] - 208) < 1)
    const cinema = await go('Cinema Fraiteve', 'cinema')
    assert.ok(Math.hypot(cinema.p[0] + 85, cinema.p[1] - 195) < 2)
    await go('Via Louset', 'louset')
    for (const [name, key] of [
      ['Mercato Alpino', 'market'],
      ['Preskige', 'school'],
      ['Surf Shoppe', 'surf'],
    ]) {
      const door = await go(name, key)
      assert.equal(door.interact, 'enter')
      await use()
      await until('mode', 'inside')
      assert.equal((await state()).interior, name)
      await page.keyboard.press('f')
      await until('mode', 'walk')
    }
    if (process.env.WALK) {
      const { promenade } = await import('../src/sestriere-centre.js')
      await go('Surf Shoppe', 'start')
      const walk = await page.evaluate(async (points) => {
        const read = () => window.viaLattea.state()
        const frame = () => new Promise((resolve) => requestAnimationFrame(resolve))
        const keys = new Set()
        function hold(key, down) {
          if (keys.has(key) === down) return
          document.body.dispatchEvent(new KeyboardEvent(down ? 'keydown' : 'keyup', { key, bubbles: true }))
          if (down) keys.add(key)
          else keys.delete(key)
        }
        const start = read().time
        let then = start,
          yaw = read().rot,
          turn = 0
        const times = []
        try {
          hold('Shift', true)
          for (const [x, z] of points.slice(1)) {
            let best = Infinity,
              at = then
            for (;;) {
              await frame()
              const { p, time, mode } = read()
              if (mode !== 'walk') throw Error(mode)
              yaw += (time - then) * turn * 2.2
              then = time
              const d = Math.hypot(x - p[0], z - p[1])
              if (d < best - 0.1) {
                at = then
                best = d
              }
              if (then - at > 4) throw Error('Stuck at ' + p + ' going to ' + [x, z])
              if (d < 0.96) break
              const gap = Math.atan2(x - p[0], z - p[1]) - yaw
              const angle = Math.atan2(Math.sin(gap), Math.cos(gap))
              turn = Math.abs(angle) > 0.025 ? Math.sign(angle) : 0
              hold('ArrowLeft', turn > 0)
              hold('ArrowRight', turn < 0)
              hold('w', Math.abs(angle) < 0.62)
            }
            times.push([x, z, +(then - start).toFixed(1)])
          }
        } finally {
          for (const key of keys) hold(key, false)
        }
        return times
      }, promenade)
      console.log('Walk', walk)
      await shot('finish')
    }
    assert.deepEqual(errors, [])
    console.log(device, from.backend, 'centre passed')
  } catch (error) {
    console.error(await state().then((s) => [s?.mode, s?.interact, s?.p]))
    await shot('failure')
    throw error
  } finally {
    await page.close()
  }
}
try {
  await visit(webgl)
} finally {
  await browser.close()
}
