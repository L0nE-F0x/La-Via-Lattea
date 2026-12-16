// Drive from the public map. Only use the live read-only rider state to
// decide when to steer, never reposition a rider or inject a trick.
import { strict as assert } from 'node:assert'
import { readFile, mkdir } from 'node:fs/promises'
import { chromium } from 'playwright'
import { at, bearing, point, wrap, nearest } from '../src/routes.js'
import { boxSite, parkSite } from '../src/park-shape.js'

const atlas = JSON.parse(await readFile(new URL('../public/atlas.json', import.meta.url)))
const browser = await chromium.launch({
  args: ['--enable-unsafe-webgpu', '--enable-features=Vulkan', '--use-angle=gl'],
})
const url = process.env.GAME_URL || 'http://127.0.0.1:4268/'
const webgl = new URL(url).searchParams.has('webgl')
const quality = webgl ? 'Balanced' : 'High'
const folder = process.env.CAPTURES
if (folder) await mkdir(folder, { recursive: true })
async function visit(mobile) {
  const device = mobile ? 'touch' : 'keyboard'
  const page = await browser.newPage({
    hasTouch: mobile,
    isMobile: mobile,
    viewport: mobile ? { width: 844, height: 390 } : { width: 1440, height: 810 },
  })
  const cdp = await page.context().newCDPSession(page)
  const errors = []
  page.on('pageerror', (e) => {
    if (!errors.length) console.log(e)
    errors.push(e.message)
  })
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
  const stats = () => page.evaluate(() => window.viaLattea.stats.snapshot())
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
  await travel(boxSite.run, 'Beginner box')
  await page.locator('[data-act=purchase]').waitFor({ timeout: 120000 })
  await tap('[data-act=purchase]')
  await page.waitForFunction(() => window.viaLattea.state().mode === 'ride')
  let blackAir, deckTime
  async function ride(i, offset, end, { expectCrash, sideways } = {}) {
    const line = atlas.runs[i]
    const stick = mobile ? await page.locator('.stick').boundingBox() : null
    let key = ''
    const views = i === boxSite.run ? [65, 86, 94, 102, 107, 118] : [70, 90, 143, 216, 242]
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
      if (s.box.on && s.box.metres >= 5 && s.box.metres <= 8) deckTime = s.time
      if (i === parkSite.run && progress >= 218 && progress < 223 && s.air > 0.3) blackAir = s.time
      if (s.landing?.settled && s.landing.jump) seen.set(s.landing.jump.size, s.landing)
      if (expectCrash && s.wipeout) break
      if (progress >= end) break
      assert(s.time - start.time < 45 && s.mode === 'ride' && !s.wipeout, JSON.stringify(s))
      const ahead = progress + 10
      const yaw = bearing(at(line, ahead - 8), at(line, ahead + 8))
      const goal = point(at(line, ahead), yaw + Math.PI / 2, offset)
      const change = wrap(bearing(s.p, goal) - s.rot) - s.edge * 0.07
      const turn = s.air > 0 || Math.abs(change) < 0.011 ? 0 : Math.sign(change)
      await steer(i === boxSite.run && s.box.on ? (sideways ? 1 : 0) : turn)
      if (folder && progress >= views[0])
        await shot(
          (i === boxSite.run ? 'box-' + offset + (s.switch ? '-switch' : sideways ? '-turn' : '') : i) +
            '-' +
            views.shift(),
        )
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
  async function photo(name) {
    const [file] = await Promise.all([
      page.waitForEvent('download', { timeout: 12000 }),
      mobile ? tap('[data-photo="capture"]') : page.keyboard.press('s'),
    ])
    assert(file.suggestedFilename().endsWith('.png'))
    if (folder) await file.saveAs(folder + '/' + device + '-' + name + '.png')
    const png = await readFile(await file.path())
    // Compare the file with the composited scene under the grid and controls.
    const scene = await page.screenshot({ style: '#replay { visibility: hidden !important }' })
    const metrics = await page.evaluate(
      async ([a, b]) => {
        const canvas = document.querySelector('#game')
        const thumb = document.createElement('canvas')
        thumb.width = 160
        thumb.height = 90
        const ctx = thumb.getContext('2d')
        async function decode(src) {
          const image = await createImageBitmap(await (await fetch('data:image/png;base64,' + src)).blob())
          const size = [image.width, image.height]
          ctx.clearRect(0, 0, 160, 90)
          ctx.drawImage(image, 0, 0, 160, 90)
          image.close()
          return { size, data: ctx.getImageData(0, 0, 160, 90).data }
        }
        const shot = await decode(a)
        const view = await decode(b)
        let min = 255,
          max = 0,
          error = 0
        for (let i = 0; i < shot.data.length; i++) {
          if (i % 4 === 3) continue
          min = Math.min(min, shot.data[i])
          max = Math.max(max, shot.data[i])
          error += Math.abs(shot.data[i] - view.data[i])
        }
        return {
          size: shot.size,
          canvas: [canvas.width, canvas.height],
          range: max - min,
          error: error / (160 * 90 * 3),
        }
      },
      [png.toString('base64'), scene.toString('base64')],
    )
    console.log(device, file.suggestedFilename(), metrics)
    assert.deepEqual(metrics.size, metrics.canvas)
    assert(metrics.range > 90 && metrics.error < 5)
    return png
  }

  async function checkPhoto() {
    await openReplay()
    const live = await state()
    const before = await stats()
    const sample = await seek(blackAir)
    assert(sample.air > 0.3)
    await tap('[data-cam="planted"]')
    const original = await replay()
    if (mobile) await tap('[data-replay="photo"]')
    else await page.keyboard.press('s')
    await page.locator('#replay.is-photo').waitFor()
    await tap('[data-photo="grid"]')
    await shot('compose')
    const first = await photo('black')
    await tap('[data-cam="orbit"]')
    await page.waitForFunction(() => window.viaLattea.replay.state().camera === 'orbit')
    assert(!first.equals(await photo('orbit')))
    if (mobile) {
      await page.setViewportSize({ width: 320, height: 568 })
      await shot('compose-portrait')
      await photo('portrait')
      await page.setViewportSize({ width: 844, height: 390 })
      await tap('[data-photo="exit"]')
    } else await page.keyboard.press('Escape')
    const after = await replay()
    assert(!after.playing && after.active && after.camera === original.camera)
    assert.equal(after.currentTime, original.currentTime)
    if (!mobile) {
      // Exercise the encoder failure path without changing the ride or replay.
      await page.keyboard.press('s')
      await tap('[data-cam="orbit"]')
      await page.evaluate(() => {
        const canvas = document.querySelector('#game')
        canvas.toBlob = (done) => {
          delete canvas.toBlob
          done(null)
        }
      })
      await page.keyboard.press('s')
      await page.locator('[data-photo-el="notice"]').waitFor({ timeout: 5000 })
      await tap('[data-photo="dismiss-notice"]')
      const restored = await replay()
      assert(!restored.playing && restored.camera === original.camera)
      assert.equal(restored.currentTime, original.currentTime)
    }
    assert.deepEqual(await state(), live)
    assert.deepEqual(await stats(), before)
    await tap('[data-replay="exit"]')
  }
  async function checkCrash() {
    // Ride into the padded uphill gate leg on Standard.
    await ride(parkSite.run, parkSite.offset - 4.3, 77, { expectCrash: true })
    const contact = await state()
    assert(contact.wipeout, 'missed the gate leg')
    await page.locator('#line[data-status="ended"]').waitFor()
    assert.equal((await stats()).session.sestriere.linesLinked, 1)
    const start = contact.time - contact.wipeout.age
    await page.waitForFunction((t) => window.viaLattea.state().time > t + 1.55, start)
    await openReplay()
    const frozen = await state()
    await tap('[data-cam="side"]')
    const sample = start + 0.65
    const reference = await seek(sample)
    assert(reference.wipeout)
    await shot('impact')
    await tap('[data-replay="photo"]')
    await photo('fall')
    await tap('[data-photo="exit"]')
    assert.deepEqual((await replay()).telemetry, reference)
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
  async function checkLineLayout() {
    // Pause on the actual retry card. Hold a long waypoint and trick message
    // together while resizing, without changing the ride or its score.
    await tap('#tools [data-act="pause"]')
    await page.locator('#line button').waitFor()
    const original = page.viewportSize()
    const sizes = mobile
      ? [
          [320, 568],
          [390, 844],
          [568, 320],
          [667, 375],
          [844, 390],
        ]
      : [
          [820, 640],
          [1280, 720],
        ]
    for (const [width, height] of sizes) {
      await page.setViewportSize({ width, height })
      const overlaps = await page.evaluate(async () => {
        const objective = document.querySelector('#objective')
        objective.innerHTML =
          '<span class="direction"><span>↑</span>Soleil Boeuf - Roccia Rotonda · Upper station · 12345 m<button>×</button></span>'
        const toast = document.querySelector('#toast')
        toast.textContent = 'Saved · Indy · 360° · Switch · +280 · Hold Jump longer to flip'
        toast.classList.add('show')
        await document.fonts.ready
        const selectors = [
          '#line',
          '#objective',
          '#toast',
          '#tools',
          '#place',
          '#gauge',
          '#trick-feed',
          '#radar',
          '#shortcuts',
          '#touch .stick',
          '#touch [data-key=" "]',
        ]
        const boxes = selectors
          .map((s) => [s, document.querySelector(s)?.getBoundingClientRect()])
          .filter(([, r]) => r?.width && r.height)
        const issues = []
        for (const name of ['#line', '#objective', '#toast']) {
          const el = document.querySelector(name)
          if (!el.offsetWidth || el.scrollWidth > el.clientWidth + 1)
            issues.push(name + ' missing or clipped')
        }
        for (const [i, [name, a]] of boxes.entries()) {
          for (const [other, b] of boxes.slice(i + 1)) {
            if (a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom)
              issues.push(name + ' overlaps ' + other)
          }
        }
        return issues
      })
      assert.deepEqual(overlaps, [], `${width}×${height} ${overlaps.join(', ')}`)
    }
    await page.setViewportSize(original)
    console.log(device, 'line HUD clear at', sizes.length, 'sizes')
  }
  async function checkBox() {
    for (const [offset, sideways, points] of [
      [boxSite.offset, false, 100],
      [boxSite.offset, true, 150],
      [-1, false, 0],
    ]) {
      if (sideways || !points) await travel(boxSite.run, 'Beginner box')
      const initial = await state()
      const session = (await stats()).session
      await ride(boxSite.run, offset, 130, { sideways })
      const end = await state()
      console.log(device, 'Baby dx', end.boxResult?.label ?? 'bypass', end.score - initial.score)
      assert.equal(end.score - initial.score, points)
      assert.equal((await stats()).session.tricksLanded - session.tricksLanded, points ? 1 : 0)
      const markers = (await replay()).markers.filter((m) => m.time > initial.time)
      assert.deepEqual(
        markers.map((m) => m.points),
        points ? [points] : [],
      )
      if (points) {
        assert.equal(end.boxResult.label, sideways ? 'Boardslide' : '50-50')
        assert(end.boxResult.distance > 7 && !end.boxResult.switch)
        assert.equal(markers[0].time, end.boxResult.at)
      } else assert.equal(end.boxResult, null)
    }
  }
  async function checkSwitch() {
    await travel(boxSite.run, 'Beginner box')
    await page.keyboard.down('Space')
    await page.waitForFunction(() => document.querySelector('#gauge progress')?.value === 0.75)
    await page.keyboard.up('Space')
    await page.waitForFunction(() => window.viaLattea.state().air > 0.1)
    await page.keyboard.down('a')
    await page.waitForFunction(() => window.viaLattea.state().spin > 2.1, null, { timeout: 3000 })
    await page.keyboard.up('a')
    await page.waitForFunction(() => window.viaLattea.state().landing?.settled, null, { timeout: 3000 })
    const switched = await state()
    assert(switched.switch)
    deckTime = undefined
    await ride(boxSite.run, boxSite.offset, 130, { sideways: true })
    const end = await state()
    assert(end.switch && end.boxResult.switch && end.score === switched.score + 150)
    assert(Number.isFinite(deckTime))
    await openReplay()
    const clip = await replay()
    assert.equal(clip.markers.length, 2)
    assert.match(clip.markers[1].label, /Boardslide.*Switch/)
    await seek(deckTime)
    await tap('[data-cam="side"]')
    await tap('[data-replay="photo"]')
    await photo('switch')
    await tap('[data-photo="exit"]')
    await tap('[data-replay="exit"]')
    assert.equal((await state()).score, end.score)
  }
  await checkBox()
  if (!mobile) await checkSwitch()
  await travel(parkSite.run, 'snowpark')
  const baseScore = (await state()).score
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
  const card = page.locator('#line')
  assert.equal(await card.getAttribute('data-status'), 'complete', await card.textContent())
  assert.equal((await stats()).session.sestriere.linesLinked, 1)
  const score = results.reduce((sum, r) => sum + r.points, 0)
  assert.equal((await state()).score, baseScore + score)
  await checkPhoto()
  await page.locator('#replay').waitFor({ state: 'hidden', timeout: 3000 })
  const before = await state()
  if (mobile) await tap('#line button')
  else await page.keyboard.press('Enter')
  await page.waitForFunction((attempt) => window.viaLattea.state().attempt !== attempt, before.attempt, {
    timeout: 3000,
  })
  assert.equal((await state()).runIndex, parkSite.run)
  await checkCrash()
  const { lifetime } = await stats()
  await checkLineLayout()
  await page.reload()
  await tap('[data-act=start]')
  await page.waitForFunction(() => window.viaLattea?.state()?.mode === 'walk')
  const restored = await stats()
  assert.equal(restored.lifetime.sestriere.linesLinked, 1)
  assert.equal(restored.lifetime.tricksLanded, lifetime.tricksLanded)
  assert.equal(restored.session.tricksLanded, 0)
  await tap('[data-act=settings]')
  const backend = await page.locator('#panel .mini').last().textContent()
  const preset = await page.locator('[name=quality]').inputValue()
  console.log(device, backend, preset)
  if (process.env.VULKAN) {
    assert.equal(backend.trim(), webgl ? 'WebGL 2' : 'WebGPU')
    assert.equal(preset, quality)
  }
  assert.deepEqual(errors, [])
  console.log(device, 'stats restored on reload', lifetime.tricksLanded, 'tricks')
  await page.close()
}
try {
  await visit(false)
  await visit(true)
} finally {
  await browser.close()
}
