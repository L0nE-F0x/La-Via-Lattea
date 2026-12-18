import { strict as assert } from 'node:assert'
import { mkdir } from 'node:fs/promises'
import { chromium } from 'playwright'
import { preview } from 'vite'
import { atlas, controls } from './speed-survey.mjs'
import { nearest } from '../src/routes.js'
import { raceGates } from '../src/gate-race.js'

const folder = process.env.CAPTURES
if (folder) await mkdir(folder, { recursive: true })
const line = atlas.runs.find((line) => line.name === 'Kandahar Agnelli' && line.len > 800),
  gates = raceGates(line)
const server = process.env.GAME_URL ? null : await preview({ preview: { host: '127.0.0.1', port: 4313 } })
const browser = await chromium.launch({
  args: ['--enable-unsafe-webgpu', '--enable-features=Vulkan', '--use-angle=gl'],
})
const mobile = !!process.env.TOUCH,
  sport = process.env.SPORT || 'Skis'
const page = await browser.newPage({
  viewport: mobile
    ? process.env.TOUCH === 'portrait'
      ? { width: 390, height: 844 }
      : { width: 844, height: 390 }
    : { width: 1440, height: 810 },
  hasTouch: mobile,
  isMobile: mobile,
})
const errors = []
page.on('pageerror', (e) => {
  console.error(e)
  errors.push(e.message)
})
page.on('response', (r) => {
  if (r.status() >= 400) errors.push(r.status() + ' ' + r.url())
})
page.on('console', (m) => {
  if (m.type() === 'error') {
    console.error(m.text().slice(0, 300))
    errors.push(m.text().slice(0, 200))
  }
})
const tap = (selector) =>
  page
    .locator(selector + ':visible')
    .first()
    [mobile ? 'tap' : 'click']()
const shot = async (name) => {
  if (folder) await page.screenshot({ path: folder + '/' + name + '.jpg', quality: 96 })
}
const state = () =>
  page.evaluate(
    () =>
      new Promise((resolve) =>
        requestAnimationFrame(() => {
          const { speed, p, time, rot, s, race, air, edge, wipeout } = window.viaLattea.state()
          resolve({ speed, p, time, rot, s, race, air, edge, wipeout })
        }),
      ),
  )
// Follow a continuous line through the inner part of each gate. All steering
// goes through keyboard events or CDP taps on the real on-screen stick.
const offset = (s) => {
  const next = gates.findIndex((g) => g.s > s)
  if (next <= 0) return 0
  const a = gates[next - 1],
    b = gates[next]
  const t = (s - a.s) / (b.s - a.s)
  return (a.offset + (b.offset - a.offset) * (0.5 - 0.5 * Math.cos(Math.PI * t))) * 0.65
}
const cdp = await page.context().newCDPSession(page)
let base
const thumb = (type, x = 0, y = 0) =>
  cdp.send('Input.dispatchTouchEvent', {
    type,
    touchPoints:
      type === 'touchEnd'
        ? []
        : [{ x: base.x + base.width * (0.5 + x * 0.48), y: base.y + base.height * (0.5 + y * 0.48), id: 1 }],
  })
let last = ''
const steer = async (key) => {
  if (key === last) return
  if (mobile) await thumb('touchMove', key === 'a' ? -0.95 : key === 'd' ? 0.95 : 0, key ? -0.58 : -1)
  else {
    if (last) await page.keyboard.up(last)
    if (key) await page.keyboard.down(key)
  }
  last = key
}
try {
  await page.goto(process.env.GAME_URL || server.resolvedUrls.local[0])
  await tap('[data-act="sport:' + sport + '"]')
  await page.waitForTimeout(260)
  await shot('title')
  await tap('[data-act="race"]')
  await page.waitForFunction(() => window.viaLattea?.state().race?.status === 'ready', null, {
    timeout: 90000,
  })
  await shot('start')
  if (mobile) {
    base = await page.locator('.stick').boundingBox()
    await thumb('touchStart')
    await thumb('touchMove', 0, -1)
  } else await page.keyboard.down('w')
  let prev = 0,
    fall = false
  const snaps = [139, 196, 280, 355, 494, 600, 626]
  const start = await state()
  assert.equal(start.race.sport, sport)
  assert.equal(start.race.best, null)
  let finish
  for (;;) {
    const now = await state()
    const q = now.race
    if (!q || now.time - start.time > 48) throw Error('race lost')
    if (now.wipeout && !fall) {
      console.log('fall', now.wipeout, now.s)
      fall = true
      await shot('impact')
    }
    if (q.next > prev) {
      const g = gates[q.next - 1]
      const side = (now.p[0] - g.x) * g.dz - (now.p[1] - g.z) * g.dx
      console.log(
        'gate',
        g.index,
        now.s.toFixed(1),
        'offset',
        side.toFixed(2),
        'speed',
        (now.speed * 3.6).toFixed(1),
        'penalty',
        q.penalty,
        't',
        q.elapsed.toFixed(2),
      )
      prev = q.next
    }
    if (q.status === 'finished' || q.status === 'outside') {
      finish = q
      break
    }
    const s = nearest(line, now.p).s
    const { steer: direction } = controls(line, s, now.p, now.rot, now.speed, offset)
    const correction = direction - now.edge * 0.2
    await steer(Math.abs(correction) < 0.087 || now.air ? '' : correction > 0 ? 'a' : 'd')
    if (s >= snaps[0]) await shot('gate' + snaps.shift())
  }
  await steer('')
  if (mobile) await thumb('touchEnd')
  else await page.keyboard.up('w')
  await page.waitForTimeout(200)
  await shot('finish')
  assert.equal(finish.status, 'finished')
  assert.equal(finish.passed, 9)
  assert.equal(finish.penalty, 0)
  assert.equal(finish.splits.length, 11)
  assert(finish.personalBest && finish.elapsed > 0 && finish.elapsed < 35)
  console.log(sport, mobile ? 'touch' : 'keyboard', finish.elapsed.toFixed(2) + 's', finish.passed + ' gates')
  await tap('#race button')
  await page.waitForFunction(() => window.viaLattea?.state().race.status === 'ready')
  const retry = (await state()).race
  assert.equal(retry.best, finish.elapsed)
  assert.equal(retry.elapsed, 0)
  assert.equal(retry.passed, 0)
  await shot('retry')
  await tap('[data-act=pause]')
  await tap('[data-act=leave-race]')
  assert.equal((await state()).race, null)
  assert.deepEqual(errors, [])
} finally {
  await browser.close()
  await server?.close()
}
