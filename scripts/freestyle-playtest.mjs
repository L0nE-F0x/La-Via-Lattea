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
  async function ride(i, offset, end, expectCrash = false) {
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
      if (expectCrash && s.wipeout) break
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
  const replay = () => page.evaluate(() => window.viaLattea.replay.state())
  const openReplay = async () => {
    if (mobile) await tap('#replayBtn')
    else await page.keyboard.press('p')
    await page.locator('#replay [data-replay="toggle-play"]').waitFor()
    const r = await replay()
    assert(r.active && r.isLiveEngine && r.duration > 1)
  }
  async function seek(time) {
    const r = await replay()
    const value = Math.round(((time - r.startTime) / r.duration) * 1000)
    assert(value >= 0 && value <= 1000)
    await page.locator('.replay-scrubber').fill(String(value))
    await page.waitForFunction((time) => {
      const r = window.viaLattea.replay.state()
      return !r.playing && Math.abs(r.telemetry.time - time) <= r.duration / 1000
    }, time)
    return (await replay()).telemetry
  }
  async function checkCrash() {
    // Ride into the padded uphill gate leg on Standard.
    await ride(parkSite.run, parkSite.offset - 4.3, 77, true)
    const contact = await state()
    assert(contact.wipeout, 'missed the gate leg')
    const start = contact.time - contact.wipeout.age
    await page.waitForFunction((t) => window.viaLattea.state().time > t + 1.55, start)
    await openReplay()
    const frozen = await state()
    await tap('[data-cam="side"]')
    const sample = start + 0.65
    const reference = await seek(sample)
    assert(reference.wipeout)
    await shot('impact')
    for (const rate of [1, 0.25]) {
      await seek(start - 0.35)
      await tap('[data-speed="' + rate + '"]')
      await tap('[data-replay="toggle-play"]')
      await page.waitForFunction((t) => window.viaLattea.replay.state().currentTime > t, sample + 0.2)
      assert.equal((await replay()).speed, rate)
      assert.deepEqual(await seek(sample), reference)
      assert.deepEqual(await state(), frozen)
      await shot('impact-' + rate)
    }
    await tap('[data-replay="exit"]')
    await page.waitForFunction(() => !window.viaLattea.state().wipeout)
    assert.equal((await state()).score, frozen.score)
    console.log(device, 'impact, two seeks and recovery', contact.wipeout.kind)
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
  await travel(parkSite.run, 'snowpark')
  await checkCrash()
  assert.deepEqual(errors, [])
  await page.close()
}
try {
  await visit(false)
  await visit(true)
} finally {
  await browser.close()
}
