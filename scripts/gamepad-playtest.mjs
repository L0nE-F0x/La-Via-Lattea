// Stub only the browser's standard pad and haptic actuator. Every input
// from title selection to retry and unplug goes through the normal polling loop.
import { mkdir } from 'node:fs/promises'
import { chromium } from 'playwright'
import { preview } from 'vite'
import assert from 'node:assert/strict'
const folder = process.env.CAPTURES
if (folder) await mkdir(folder, { recursive: true })
const server = process.env.GAME_URL ? null : await preview({ preview: { host: '127.0.0.1', port: 4346 } })
const browser = await chromium.launch({
  args: ['--enable-unsafe-webgpu', '--enable-features=Vulkan', '--use-angle=gl'],
})
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } })
const errors = []
page.on('pageerror', (e) => errors.push(e.message))
page.on('response', (r) => {
  if (r.status() >= 400) errors.push(r.status() + ' ' + r.url())
})
page.on('console', (m) => {
  if (m.type() === 'error') errors.push(m.text().slice(0, 220))
})
await page.addInitScript(() => {
  window.feedback = []
  const pad = (window.pad = {
    id: 'standard test',
    index: 1,
    mapping: 'standard',
    connected: true,
    axes: [0, 0, 0, 0],
    buttons: Array.from({ length: 17 }, () => ({ pressed: false, value: 0 })),
    vibrationActuator: {
      playEffect: (a, b) => {
        window.feedback.push(b)
        return Promise.resolve()
      },
    },
  })
  Object.defineProperty(navigator, 'getGamepads', { value: () => [null, pad] })
})
const state = () => page.evaluate(() => window.viaLattea.state())
const set = (x = 0, press = [], brake = 0, y = 0) =>
  page.evaluate(
    ({ x, y, press, brake }) => {
      pad.axes = [x, y, 0, 0]
      pad.buttons.forEach((b, i) => {
        b.value = i === 6 ? brake : Number(press.includes(i))
        b.pressed = b.value > 0.6
      })
    },
    { x, y, press, brake },
  )
const wait = (ms) => page.waitForTimeout(ms)
const shot = async (name) => {
  if (folder) await page.screenshot({ path: folder + '/pad-' + name + '.jpg', quality: 96 })
}
try {
  await page.goto(process.env.GAME_URL || server.resolvedUrls.local[0])
  const key = async (n) => {
    await set(0, [n])
    await wait(140)
    await set()
    await wait(175)
  }
  await page.waitForSelector('#home.pad-ready', { timeout: 3500 })
  await key(15)
  await shot('start')
  await key(2)
  await page.waitForFunction(() => window.viaLattea?.state().race?.sport === 'Skis', null, {
    timeout: 100000,
  })
  await wait(600)
  await set(0, [7])
  await page.waitForFunction(() => window.viaLattea?.state().race?.status === 'running', null, {
    timeout: 10000,
  })
  await key(9)
  await page.waitForSelector('dialog.pause.pad-ready', { timeout: 3000 })
  await shot('pause')
  await key(2)
  await page.waitForFunction(() => window.viaLattea?.state().race?.status === 'ready', null, {
    timeout: 3000,
  })
  await key(9)
  await page.waitForSelector('dialog.pause.pad-ready', { timeout: 3000 })
  await key(3)
  await page.waitForSelector('#home.pad-ready:visible', { timeout: 3000 })
  await key(14)
  await key(0)
  await page.waitForFunction(
    () => window.viaLattea?.state().sport === 'Snowboard' && !window.viaLattea.state().race,
    null,
    { timeout: 3000 },
  )
  console.log('pad-only ski race, pause, retry, menu and snowboard quick run OK')
  await set(0, [7])
  await wait(4250)
  await set(-0.55)
  await wait(520)
  const { edge } = await state()
  assert(edge > 0.41 && edge < 0.53)
  await set(1)
  await wait(540)
  await set(-1)
  await wait(480)
  await shot('turn')
  await set(0, [0])
  await wait(725)
  await set(0, [4])
  await wait(300)
  assert((await state()).air > 0.2)
  await shot('grab')
  await set()
  await wait(925)
  const landing = await state()
  assert.equal(landing.wipeout, null)
  assert(landing.score >= 100 && !landing.air)
  await set(0, [], 0.48)
  await wait(350)
  assert((await state()).speed > 10)
  await set(0, [], 1)
  await wait(3900)
  assert(await page.evaluate(() => window.feedback.some((v) => v.duration > 0)))
  assert((await state()).speed < 0.85)
  await set(0, [9])
  await wait(250)
  await set()
  await page.locator('dialog.pause').waitFor({ timeout: 3000 })
  await wait(200)
  await set(0, [9])
  await wait(250)
  await set()
  await page.locator('dialog.pause').waitFor({ timeout: 3000, state: 'hidden' })
  await set(0, [0])
  await wait(320)
  await page.evaluate(() => (window.pad.connected = false))
  await wait(350)
  assert.equal((await state()).air, 0)
  assert.deepEqual(errors, [])
  console.log('Partial steering and brake, grab, stop, rumble, menu and unplug passed')
} finally {
  await browser.close()
  await server?.close()
}
