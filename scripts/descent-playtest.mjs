// Ride the whole way with real key events. The controller reads the map
// and the public player state. No position, game-clock or physics overrides.
// CAPTURES=... node scripts/descent-playtest.mjs [run indices]
import { strict as assert } from 'node:assert'
import { mkdir, writeFile } from 'node:fs/promises'
import { chromium } from 'playwright'
import { preview } from 'vite'
import { atlas, controls } from './speed-survey.mjs'
import { nearest, widthAt } from '../src/routes.js'

const folder = process.env.CAPTURES
const indices = process.argv.slice(2).map(Number)
const server = process.env.GAME_URL
  ? null
  : await preview({
      build: { outDir: process.env.BUILD_DIR || 'dist' },
      preview: { host: '127.0.0.1', port: 4287 },
    })
const url = process.env.GAME_URL || server.resolvedUrls.local[0] + (process.env.WEBGL ? '?webgl' : '')
const webgl = new URL(url).searchParams.has('webgl')
const browser = await chromium.launch({
  args: ['--enable-unsafe-webgpu', '--enable-features=Vulkan', '--use-angle=gl'],
})
const reduced = !!process.env.REDUCED
const round = (n) => +n.toFixed(2)
const errors = []
const kmh = (v) => round(v * 3.6)
const held = new Set()
if (folder) await mkdir(folder, { recursive: true })
const page = await browser.newPage({
  viewport: { width: 1280, height: 720 },
  reducedMotion: reduced ? 'reduce' : 'no-preference',
})
page.on('pageerror', (e) => errors.push(e.message))
page.on('response', (r) => {
  if (r.status() >= 400) errors.push(r.status() + ' ' + r.url())
})
page.on('crash', () => errors.push('Browser crashed'))
const tap = (selector) =>
  page
    .locator(selector + ':visible')
    .first()
    .click()
async function keys(...wanted) {
  for (const key of held)
    if (!wanted.includes(key)) {
      await page.keyboard.up(key)
      held.delete(key)
    }
  for (const key of wanted)
    if (key && !held.has(key)) {
      await page.keyboard.down(key)
      held.add(key)
    }
}
// CHECK_EFFECTS=1 listens to the mixed output at the game’s own master
// bus and records vibration requests. Never trigger a physical vibration.
function monitor() {
  const log = (window.rideMonitor = { pulses: [], levels: 0, peak: 0, squares: 0 })
  Object.defineProperty(navigator, 'vibrate', {
    value: (duration) => {
      log.pulses.push(duration)
      return true
    },
  })
  const connect = AudioNode.prototype.connect
  AudioNode.prototype.connect = function (destination, ...args) {
    const result = connect.call(this, destination, ...args)
    if (destination === this.context.destination && this instanceof WaveShaperNode) {
      const meter = this.context.createAnalyser()
      connect.call(this, meter)
      const values = new Float32Array(meter.fftSize)
      setInterval(() => {
        if ((window.viaLattea?.state()?.speed ?? 0) < 28) return
        meter.getFloatTimeDomainData(values)
        for (const n of values) {
          log.levels++
          log.peak = Math.max(Math.abs(n), log.peak)
          log.squares += n * n
        }
      }, 100)
    }
    return result
  }
}
const state = () =>
  page.evaluate(
    () =>
      new Promise((resolve) =>
        requestAnimationFrame(() => {
          const { resort, trip, ...player } = window.viaLattea.state()
          resolve(player)
        }),
      ),
  )
async function checkReplay(samples, index) {
  await page.keyboard.press('p')
  await page.locator('#replay [data-replay="toggle-play"]').waitFor()
  const replay = () => page.evaluate(() => window.viaLattea.replay.state())
  const r = await replay()
  assert(r.active && r.isLiveEngine && r.duration > 1)
  const [peak] = samples
    .filter((q) => q.time >= r.startTime && q.time <= r.endTime)
    .sort((a, b) => b.speed - a.speed)
  assert(peak)
  const value = Math.round(((peak.time - r.startTime) / r.duration) * 1000)
  await page.locator('.replay-scrubber').fill(String(value))
  await page.waitForFunction((time) => {
    const r = window.viaLattea.replay.state()
    return !r.playing && Math.abs(r.telemetry.time - time) <= r.duration / 1000
  }, peak.time)
  const { telemetry } = await replay()
  assert(Math.abs(telemetry.speed - peak.speed) < 0.7, 'Peak speed in live-engine replay')
  assert.equal(telemetry.route, peak.route ?? '', 'Piste recorded at peak speed')
  if (folder) await page.screenshot({ path: folder + '/' + index + '-replay.jpg', quality: 94 })
  await tap('[data-replay="exit"]')
  await page.locator('#replay').waitFor({ state: 'hidden' })
  console.log('Replay frame', kmh(telemetry.speed), 'km/h, original', kmh(peak.speed), 'km/h')
}
async function run(i, first) {
  const line = atlas.runs[i]
  await tap('[data-act=map]')
  await tap('[data-tab=runs]')
  await page.getByRole('searchbox').fill(line.name)
  await tap('[role=option][data-index="' + i + '"]')
  await tap('[data-act="travel:runs' + i + '"]')
  if (first) {
    await page.locator('[data-act=purchase]').waitFor({ timeout: 120000 })
    await tap('[data-act=purchase]')
  }
  await page.waitForFunction((index) => window.viaLattea.state().runIndex === index, i)
  // For paired streaming checks use PERF=1, no CAPTURES and one browser
  // at a time. Report the delivered frames independently of the key loop.
  if (process.env.PERF)
    await page.evaluate(() => {
      const log = (window.rideFrames = { intervals: [], heap: performance.memory?.usedJSHeapSize })
      let last = 0
      function tick(now) {
        if (window.rideFrames !== log) return
        if (last) log.intervals.push(now - last)
        last = now
        requestAnimationFrame(tick)
      }
      requestAnimationFrame(tick)
    })
  const start = await state()
  console.log('Starting', i, line.name, start.backend, start.mode, 'from', Math.round(start.s), 'm')
  assert.equal(start.mode, 'ride')
  // Piste 10 crosses a chair tower almost exactly on the mapped line.
  // Take a gentle arc to its left, or use IMPACT=1 to test the collision.
  const impact = i === 57 && !!process.env.IMPACT
  let crowdedUntil = 0,
    avoidUntil = 0,
    side = 0
  const offset = (s) => {
    const tower = i === 57 && !impact ? 4 * Math.exp(-(((s - 308) / 45) ** 2)) : 0
    return tower > 0.1 ? tower : side
  }
  const snapshots = []
  const shots = [50, 0.36 * line.len, 0.68 * line.len, line.len - 90]
  const deadline = Date.now() + 240000
  let journey = 0
  let peak = 0,
    last,
    last100,
    outside = 0
  for (;;) {
    const s = await state()
    const { s: progress, d } = nearest(line, s.p)
    if (progress >= journey) {
      if (process.env.TRACE) console.log(round(s.time), 's', Math.round(progress), 'm', kmh(s.speed), 'km/h')
      journey += 100
    }
    peak = Math.max(peak, s.speed)
    outside = Math.max(outside, d - widthAt(line, progress) / 2)
    if (progress > line.len - 100 && !last100) last100 = kmh(s.speed)
    last = { ...s, progress, d }
    if (progress >= line.len - 4 || s.wipeout || s.mode !== 'ride' || d > 25 || Date.now() > deadline) break
    if (s.time > avoidUntil) {
      side = 0
      // Watch a safe near miss without swerving into the other lane.
      if (!impact && s.traffic && Math.abs(s.traffic.side) < 1.65) {
        // Respond to the same amber warning shown on the HUD.
        side = (s.traffic.side < 0 ? 1 : -1) * Math.min(5, widthAt(line, progress) * 0.27)
        avoidUntil = s.time + s.traffic.seconds + 0.4
        if (folder && !snapshots.some((q) => q.traffic)) {
          await page.screenshot({ path: folder + '/' + i + '-warning.jpg', quality: 94 })
        }
      }
    }
    // Guests turn as they descend. Give a turning rider a wider berth
    // when the same pass becomes unsafe again during the approach.
    // The last stretch can have multiple trails merging and people on
    // foot. Check speed early there, before the next crossing rider.
    if (s.traffic && line.len - progress < 110) crowdedUntil = s.time + 1.2
    let slow = s.time < crowdedUntil && s.speed > 14
    if (!impact && side && s.traffic?.seconds < 1.15) {
      const sign = Math.sign(side)
      if (s.traffic.side * side > 0 && Math.abs(s.traffic.side) < 1.6) {
        side = 0
        avoidUntil = s.time + 0.25
        slow = true
      } else if (s.traffic.side * side <= 0) {
        side = sign * Math.min(8.5, widthAt(line, progress) * 0.42)
      }
      if (s.traffic.seconds < 0.75 && Math.abs(s.traffic.side) < 1.5) slow = true
    }
    const { steer, brake } = controls(line, progress, s.p, s.rot, s.speed, offset)
    const correction = steer - s.edge * 0.2
    const turn = Math.abs(correction) < 0.085 || s.air ? '' : correction > 0 ? 'a' : 'd'
    await keys(turn, slow || brake ? 's' : 'w')
    if (!snapshots.length || s.time - snapshots.at(-1).time >= 0.1) snapshots.push(last)
    if (folder && progress >= shots[0]) {
      const tag = Math.round(shots.shift())
      await page.screenshot({ path: folder + '/' + i + '-' + tag + '.jpg', quality: 94 })
    }
  }
  await keys()
  const summary = {
    index: i,
    name: line.name,
    length: round(line.len),
    start: round(start.s),
    end: round(last.progress),
    peak: kmh(peak),
    last100,
    finish: kmh(last.speed),
    seconds: round(last.time - start.time),
    outside: round(outside),
    score: last.score,
    maxFov: round(Math.max(...snapshots.map((q) => q.fov ?? 0))),
    warnings: snapshots.filter((q) => q.traffic).length,
    wipeout: last.wipeout,
  }
  if (process.env.PERF)
    summary.frames = await page.evaluate(() => {
      const { intervals, heap } = window.rideFrames
      window.rideFrames = null
      const size = (n) => Math.round(n / (1024 * 1024))
      const ms = (x) => Math.round(x * 10) / 10
      const n = intervals.length
      intervals.sort((a, b) => a - b)
      return {
        count: n,
        fps: Math.round((1000 * n) / intervals.reduce((a, b) => a + b, 0)),
        median: ms(intervals[Math.floor(n / 2)]),
        p95: ms(intervals[Math.floor(n * 0.95)]),
        max: ms(intervals[n - 1]),
        over100: intervals.filter((v) => v > 100).length,
        initialHeapMiB: size(heap),
        endHeapMiB: size(performance.memory?.usedJSHeapSize),
      }
    })
  if (process.env.CHECK_EFFECTS && peak > 30) {
    const meter = await page.evaluate(() => window.rideMonitor)
    summary.signal = {
      rms: Math.sqrt(meter.squares / meter.levels),
      peak: meter.peak,
      pulses: meter.pulses,
    }
    assert(summary.signal.rms > 0.001 && meter.peak < 0.8, 'Wind and snow audible without clipping')
    assert(reduced ? !meter.pulses.length : meter.pulses.length > 0, 'Haptics follow motion preference')
    assert(meter.pulses.every((n) => n > 0 && n <= 33))
  }
  console.log(JSON.stringify(summary))
  if (folder) {
    await page.screenshot({ path: folder + '/' + i + '-end.jpg', quality: 94 })
    await writeFile(
      folder + '/' + i + '.json',
      JSON.stringify({ summary, start, last, snapshots, errors }, null, 2),
    )
  }
  if (snapshots.some((q) => q.fov) && peak > 34 && !impact)
    assert(reduced ? summary.maxFov < 57 : summary.maxFov > 66, 'FOV response')
  if (process.env.REVIEW && !last.wipeout) await checkReplay(snapshots, i)
  if (impact) return last.wipeout?.kind === 'obstacle' && Math.abs(last.progress - 308) < 3
  return !last.wipeout && last.progress >= line.len - 4
}

try {
  if (process.env.CHECK_EFFECTS) await page.addInitScript(monitor)
  await page.addInitScript((settings) => localStorage.setItem('viaSettings', JSON.stringify(settings)), {
    quality: process.env.QUALITY || (webgl ? 'Balanced' : 'High'),
    sport: process.env.SPORT || 'Snowboard',
    music: 'Off',
    camera: process.env.CAMERA || 'Chase',
    clockRate: '0',
  })
  await page.goto(url)
  const failures = []
  for (const [k, i] of (indices.length ? indices : [25, 3, 388]).entries()) {
    if (!(await run(i, !k))) failures.push(i)
  }
  assert.deepEqual(errors, [])
  assert.deepEqual(failures, [], 'Incomplete runs')
} finally {
  await browser.close()
  await server?.close()
}
