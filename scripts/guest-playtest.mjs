// Stay with a single named guest for an uninterrupted trip. Run separately
// from the short resort check as the lifts operate on their real timetable.
import assert from 'node:assert/strict'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { chromium } from 'playwright'
import { height } from './height.mjs'
import { liftLines } from '../src/lift-lines.js'
import { prepare } from '../src/routes.js'

const atlas = JSON.parse(await readFile(new URL('../public/atlas.json', import.meta.url)))
atlas.runs.forEach(prepare)
liftLines(atlas, height)
const url = process.env.GAME_URL || 'http://127.0.0.1:4268/'
const webgl = new URL(url).searchParams.has('webgl')
const folder = process.env.CAPTURES
if (folder) await mkdir(folder, { recursive: true })
const browser = await chromium.launch({
  args: ['--enable-unsafe-webgpu', '--enable-features=Vulkan', '--use-angle=gl'],
})
const expected = ['street', 'queue', 'lift', 'unload', 'piste', 'cafe']
async function trip(area) {
  const page = await browser.newPage({
    viewport: webgl ? { width: 844, height: 390 } : { width: 1440, height: 810 },
    isMobile: webgl,
    hasTouch: webgl,
  })
  const errors = []
  page.on('pageerror', (e) => {
    console.error(e)
    errors.push(e.message)
  })
  page.on('response', (r) => {
    if (r.status() >= 400) errors.push(r.url())
  })
  const act = async (key) => {
    const el = page.locator('[data-act="' + key + '"]:visible').first()
    await (webgl ? el.tap() : el.click())
  }
  const state = () =>
    page.evaluate(() => {
      const { time, p, score, pass, money, resort } = window.viaLattea.state()
      return { time, p, score, pass, money, guest: resort.guest }
    })
  const shot = async (key) => {
    if (folder) await page.screenshot({ path: folder + '/' + area + '-' + key + '.jpg', quality: 95 })
  }
  const trace = []
  try {
    await page.addInitScript(
      (quality) => localStorage.setItem('viaSettings', JSON.stringify({ quality, clockRate: '1' })),
      webgl ? 'Balanced' : 'High',
    )
    await page.goto(url)
    await act('map')
    await act('villages')
    await page.getByRole('combobox', { name: 'Village' }).selectOption(String(area))
    await act('travel:guest' + area)
    await page.waitForFunction(() => window.viaLattea?.state().resort.guest?.present, null, {
      timeout: 120000,
    })
    const { guest: first, p, score, money, pass } = await state()
    assert.equal(first.area, area)
    await act('guest-rate')
    const visited = []
    let note = '',
      stamp = 0
    while (true) {
      const s = await state()
      const g = s.guest
      assert.deepEqual(s.p, p)
      assert.equal(s.score, score)
      assert.equal(s.money, money)
      assert.equal(s.pass, pass)
      assert.equal(g?.id, first.id)
      assert.equal(g.outfit, first.outfit)
      assert.equal(g.variant, first.variant)
      if (g.stage === 'piste') assert.equal(g.activity.startsWith('Skiing down'), g.carried === 'feet')
      const [x, z] = g.p
      assert.ok([x, z, g.y, g.yaw].every(Number.isFinite))
      const last = trace.at(-1)
      if (last) {
        const travel = Math.hypot(x - last.x, z - last.z)
        assert.ok(travel < 1.5 + 36 * (s.time - last.time), g.activity + ' jumped ' + travel + ' m')
      }
      trace.push({ time: s.time, x, z, y: g.y, stage: g.stage })
      if (visited.at(-1) !== g.stage) visited.push(g.stage)
      if (g.activity !== note) {
        note = g.activity
        console.log(area, Math.round(s.time), g.name, g.stage, note, [x, z], g.carried)
        await shot(g.stage + '-' + visited.length + '-' + Math.round(s.time))
        stamp = s.time + 32
      }
      if (s.time >= stamp) {
        await shot(g.stage + '-' + Math.round(s.time))
        stamp = s.time + 32
      }
      if (g.stage === 'cafe' && g.activity.startsWith('On a break')) break
      if (s.time > 1200) throw Error('No café stop after 20 minutes')
      assert.deepEqual(errors, [])
      await page.waitForTimeout(110)
    }
    assert.deepEqual(visited, expected)
    // Each handover occurred between two samples. The resulting interval
    // must contain the scheduled ride time, even when the browser is busy.
    const scheduled = atlas.lifts.find((l) => l.name === first.lift).ops.trip
    const i = trace.findIndex((s) => s.stage === 'lift')
    const j = trace.findIndex((s) => s.stage === 'unload')
    assert.ok(scheduled >= trace[j - 1].time - trace[i].time)
    assert.ok(scheduled <= trace[j].time - trace[i - 1].time)
    await act('guest-end')
    const end = await state()
    assert.equal(end.guest, null)
    assert.deepEqual(end.p, p)
    console.log(area, 'complete', visited, trace.length, 'samples')
    assert.deepEqual(errors, [])
  } catch (e) {
    await shot('failed')
    throw e
  } finally {
    if (folder) await writeFile(folder + '/' + area + '-trace.json', JSON.stringify(trace))
    await page.close()
  }
}
try {
  for (const area of (process.env.AREAS || '0,8').split(',')) await trip(+area)
} finally {
  await browser.close()
}
