// Play both sports from the title, including a live gear change and a seek
// back into a loaded turn. No injected game state or simulation time.
import { strict as assert } from 'node:assert'
import { mkdir } from 'node:fs/promises'
import { chromium } from 'playwright'
import { preview } from 'vite'

const folder = process.env.CAPTURES
if (folder) await mkdir(folder, { recursive: true })
const server = process.env.GAME_URL ? null : await preview({ preview: { host: '127.0.0.1', port: 4308 } })
const url = process.env.GAME_URL || server.resolvedUrls.local[0] + (process.env.WEBGL ? '?webgl' : '')
const browser = await chromium.launch({
  args: ['--enable-unsafe-webgpu', '--enable-features=Vulkan', '--use-angle=gl'],
})
async function ride(mobile, sport) {
  const viewport = mobile ? { width: 844, height: 390 } : { width: 1440, height: 810 }
  const page = await browser.newPage({ viewport, hasTouch: mobile, isMobile: mobile })
  const device = mobile ? 'touch' : 'keyboard'
  const id = device + '-' + sport.toLowerCase()
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('response', (r) => {
    if (r.status() >= 400) errors.push(r.status() + ' ' + r.url())
  })
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text().slice(0, 220))
  })
  const shot = async (name) => {
    if (folder) await page.screenshot({ path: folder + '/' + id + '-' + name + '.jpg', quality: 96 })
  }
  const tap = async (selector) => {
    const button = page.locator(selector + ':visible').first()
    return mobile ? button.tap() : button.click()
  }
  const state = () => page.evaluate(() => window.viaLattea.state())
  const wait = async (seconds) => {
    const target = (await state()).time + seconds
    await page.waitForFunction((t) => window.viaLattea.state().time >= t, target, { timeout: 8000 })
  }
  const cdp = await page.context().newCDPSession(page)
  const touch = (type, x, y) =>
    cdp.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x, y, id: 1 }] })
  const hold = async (key, seconds) => {
    if (mobile) {
      const jump = key === 'Space'
      const rect = await page.locator(jump ? '#touch [data-key=" "]' : '#touch .stick').boundingBox()
      assert(rect)
      const x = rect.x + rect.width / 2,
        y = rect.y + rect.height / 2
      await touch('touchStart', x, y)
      if (!jump) {
        const dir = { a: [-1, 0], d: [1, 0], s: [0, 1], w: [0, -1] }[key]
        await touch('touchMove', x + rect.width * 0.47 * dir[0], y + rect.height * 0.47 * dir[1])
      }
    } else await page.keyboard.down(key)
    await wait(seconds)
    if (mobile) await touch('touchEnd')
    else await page.keyboard.up(key)
  }
  try {
    await page.goto(url)
    await tap('[data-act="sport:' + sport + '"]')
    await shot('menu')
    await tap('[data-act=quick]')
    await page.waitForFunction(() => window.viaLattea?.state().mode === 'ride', null, { timeout: 90000 })
    const start = await state()
    assert.equal(start.sport, sport)
    assert.equal(start.trip.mode, 'free')
    assert.equal(start.runIndex, 25)
    await hold('w', 3.95)
    await hold('a', 0.44)
    await hold('d', 0.88)
    await hold('a', 0.88)
    const arc = await state()
    assert(arc.linkedTurns >= 3 && arc.score >= 75, 'Alternating arcs should score')
    await hold('d', 0.46)
    await shot('turn')
    await hold('Space', 0.65)
    await wait(0.28)
    const jump = await state()
    assert(jump.air > 0.28 && !jump.wipeout, 'Jump clears the snow')
    await shot('air')
    await wait(0.94)
    const landing = await state()
    assert(!landing.wipeout && !landing.air && landing.score > arc.score, 'Landed cleanly')
    await hold('s', 3.95)
    const stopped = await state()
    assert(stopped.speed < 0.85 && stopped.linkedTurns === 0, 'Holding brake stops the rider')
    const stats = await page.evaluate(() => window.viaLattea.stats.snapshot())
    assert(stats.session.bestLinkedTurns >= 3 && stats.session.turnPoints >= 75)
    assert.equal(stats.recentTricks[0].label, sport === 'Skis' ? 'Straight air' : 'Ollie')
    await tap('[data-act=settings]')
    const next = sport === 'Skis' ? 'Snowboard' : 'Skis'
    await page.locator('select[name=sport]').selectOption(next)
    await tap('[data-act=close]')
    await wait(0.28)
    assert.equal((await state()).sport, next)
    await tap('#replayBtn')
    await page.locator('#replay [data-replay="toggle-play"]').waitFor()
    const r = await page.evaluate(() => window.viaLattea.replay.state())
    const seek = Math.round((1000 * (arc.time - r.startTime)) / r.duration)
    await page.locator('.replay-scrubber').fill(String(seek))
    await page.waitForFunction((time) => {
      const r = window.viaLattea.replay.state()
      return !r.playing && Math.abs(r.telemetry.time - time) < 0.08
    }, arc.time)
    const then = await page.evaluate(() => window.viaLattea.replay.state().telemetry)
    assert.equal(then.mode, sport === 'Skis' ? 'ski' : 'ride')
    if (!mobile) {
      await tap('[data-cam="side"]')
      await page.waitForTimeout(250)
    }
    await shot('replay')
    await tap('[data-replay="exit"]')
    await tap('[data-act=pause]')
    await tap('[data-act=restart-run]')
    await page.waitForFunction(() => window.viaLattea.state().s < 25)
    const fresh = await state()
    assert.equal(fresh.sport, next)
    assert.equal(fresh.linkedTurns, 0)
    assert.deepEqual(errors, [])
    console.log(
      id,
      start.backend,
      'links',
      stats.session.bestLinkedTurns,
      'points',
      stats.session.points,
      'air',
      jump.air.toFixed(2),
      'm, stopped at',
      stopped.speed.toFixed(2),
      'm/s, replay and restart OK',
    )
  } catch (e) {
    await shot('failed')
    console.error(id, errors.slice(0, 4))
    throw e
  } finally {
    await page.close()
  }
}
try {
  if (!process.env.TOUCH) await ride(false, 'Skis')
  if (!process.env.DESKTOP) await ride(true, 'Snowboard')
} finally {
  await browser.close()
  await server?.close()
}
