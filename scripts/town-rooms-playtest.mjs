// Open real map entries and visit the rooms behind refitted game doors.
import { strict as assert } from 'node:assert'
import { readFile, mkdir } from 'node:fs/promises'
import { execFileSync } from 'node:child_process'
import { chromium } from 'playwright'

const url = process.env.GAME_URL || 'http://127.0.0.1:4283/'
const folder = process.env.CAPTURES
if (folder) await mkdir(folder, { recursive: true })
const browser = await chromium.launch({
  args: ['--enable-unsafe-webgpu', '--enable-features=Vulkan', '--use-angle=gl'],
})
const towns = (process.env.TOWN || 'borgata').split(' ')
const mobile = !!process.env.MOBILE
const page = await browser.newPage({
  viewport: mobile ? { width: 844, height: 390 } : { width: 1366, height: 768 },
  hasTouch: mobile,
  isMobile: mobile,
})
const errors = []
page.on('pageerror', (e) => errors.push(e.message))
page.on('response', (r) => {
  if (r.status() >= 400 && new URL(r.url()).origin === new URL(url).origin) errors.push(r.url())
})
await page.addInitScript(
  (quality) => localStorage.setItem('viaSettings', JSON.stringify({ quality, clockRate: '1' })),
  mobile ? 'Balanced' : 'High',
)
page.setDefaultTimeout(10000)
const select = async (selector) => {
  const el = page.locator(selector + ':visible').first()
  await (mobile ? el.tap() : el.click())
}
const act = (key) => select('[data-act="' + key + '"]')
const state = () => page.evaluate(() => window.viaLattea.state())
const until = (field, value, timeout = 8000) =>
  page.waitForFunction(([k, v]) => window.viaLattea?.state()[k] === v, [field, value], { timeout })
const shot = (name) => folder && page.screenshot({ path: folder + '/' + name + '.jpg', quality: 89 })
try {
  await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 30000 })
  await page.evaluate(() => document.fonts.ready)
  await act('start')
  await until('mode', 'walk', 45000)
  for (const town of towns) {
    const data = JSON.parse(await readFile('public/towns/' + town + '.json', 'utf8'))
    const rooms =
      data.rooms ??
      JSON.parse(
        execFileSync(process.execPath, ['scripts/towns/layout.mjs'], {
          encoding: 'utf8',
          maxBuffer: 16 * 1024 * 1024,
        }),
      )
        .doors.map((d, index) => ({ ...d, index }))
        .filter((d) => d.area === data.area)
    assert(rooms.length)
    for (const { index, wall, yaw } of rooms) {
      if (process.env.INDICES && !process.env.INDICES.split(' ').includes(String(index))) continue
      if (mobile) await select('#radar')
      else await page.keyboard.press('m')
      await select('[data-tab="doors"]')
      await select('.list [data-index="' + index + '"]')
      await act('travel:doors' + index)
      await until('mode', 'walk')
      await until('interact', 'enter')
      const before = await state()
      const [x, z] = wall
      const delta = Math.hypot(x + Math.sin(yaw) * 1.95 - before.p[0], z + Math.cos(yaw) * 1.95 - before.p[1])
      assert(delta < 0.03, town + ' ' + index + ' missed by ' + delta)
      if (folder) {
        await page.waitForTimeout(420)
        await shot(town + '-' + index)
      }
      await act('interact')
      await until('mode', 'inside')
      await until('interact', 'outside')
      if (process.env.INDOORS) await shot(town + '-' + index + '-inside')
      await act('interact')
      await until('mode', 'walk')
      const after = await state()
      assert.deepEqual(after.p, before.p)
      console.log(town, index, before.p, after.interact)
    }
  }
  assert.deepEqual(errors, [])
} catch (e) {
  const s = await state().catch(() => null)
  console.warn(s?.p, s?.mode, s?.interact, errors)
  await shot('failed')
  throw e
} finally {
  await browser.close()
}
