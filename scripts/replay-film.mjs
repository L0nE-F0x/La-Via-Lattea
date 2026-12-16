import { strict as assert } from 'node:assert'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { chromium } from 'playwright'
import { createServer } from 'vite'
import { nearest } from '../src/routes.js'
import { wire } from './replay-wiring.mjs'

// Ride a piste in the real game, then replay it through every camera.
//   node scripts/replay-film.mjs <folder>
//   RUN=55 JUMP=8 VULKAN=1 to pick the piste, the takeoff and a real GPU
//   FILM=30 also saves the director's cut as 30 pictures a second
// The wiring is applied in memory. Nothing in src is changed.
const folder = process.argv[2]
if (!folder) throw Error('Name a folder for the pictures')
await mkdir(folder, { recursive: true })
const run = Number(process.env.RUN ?? 55)
const takeoff = Number(process.env.JUMP ?? 8)
const quality = process.env.QUALITY ?? 'High'

const server = await createServer({
  logLevel: 'warn',
  server: { host: '127.0.0.1', port: 4187, hmr: false, watch: null },
  plugins: [
    {
      name: 'replay-wiring',
      enforce: 'pre',
      transform(code, id) {
        if (id.endsWith('/src/game.js')) return wire(code)
        if (id.endsWith('/src/main.js')) {
          const line = 'window.viaLattea = {'
          assert.equal(code.split(line).length, 2, 'src/main.js starts the game some other way')
          return code.replace(line, 'window.replay = game.replay.source\n  ' + line)
        }
      },
    },
  ],
})
await server.listen()
const browser = await chromium.launch({
  args: process.env.VULKAN
    ? ['--enable-unsafe-webgpu', '--enable-features=Vulkan', '--use-angle=vulkan', '--ignore-gpu-blocklist']
    : ['--enable-unsafe-swiftshader'],
})
const failures = []
try {
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 } })
  page.on('pageerror', (e) => failures.push(e.stack ?? e.message))
  page.on('console', (m) => m.type() === 'error' && failures.push(m.text()))
  await page.addInitScript(
    (quality) =>
      localStorage.setItem(
        'viaSettings',
        JSON.stringify({ quality, weather: 'Golden hour', clockRate: '1', music: 'Off', audio: false }),
      ),
    quality,
  )
  await page.goto(server.resolvedUrls.local[0])
  const act = (name) =>
    page.evaluate((name) => {
      const button = document.createElement('button')
      button.dataset.act = name
      document.body.append(button)
      button.click()
      button.remove()
    }, name)
  await act('travel:runs' + run)
  await page.waitForFunction(() => window.viaLattea, null, { timeout: 120000 })
  await page.locator('[data-act="purchase"]').waitFor()
  await act('purchase')
  await page.waitForFunction(() => window.viaLattea?.state().mode === 'ride', null, { timeout: 60000 })

  // Copy the canvas in the same frame that drew it.
  await page.evaluate(() => {
    window.grab = () => {
      const from = document.querySelector('#game')
      const to = document.createElement('canvas')
      to.width = from.width
      to.height = from.height
      to.getContext('2d').drawImage(from, 0, 0)
      return to
    }
  })
  // Hold real keys. Steer down the middle of the piste, then charge, flip
  // and grab on the way.
  const ride = await page.evaluate(
    async ({ run, takeoff }) => {
      const line = (await (await fetch('/atlas.json')).json()).runs[run].p
      const held = new Set()
      const key = (k, on) => {
        if (held.has(k) === on) return
        on ? held.add(k) : held.delete(k)
        document.body.dispatchEvent(new KeyboardEvent(on ? 'keydown' : 'keyup', { key: k, bubbles: true }))
      }
      const start = window.viaLattea.state().time
      const log = []
      let flipped = false,
        taken = 0
      return await new Promise((done) => {
        function frame() {
          const s = window.viaLattea.state()
          const t = s.time - start
          log.push({ t, speed: s.speed, air: s.air, flip: s.flip, score: s.score, wipeout: !!s.wipeout })
          let best = 0
          for (const [i, q] of line.entries())
            if (
              Math.hypot(q[0] - s.p[0], q[1] - s.p[1]) <
              Math.hypot(line[best][0] - s.p[0], line[best][1] - s.p[1])
            )
              best = i
          let goal = line.at(-1),
            along = 0
          for (let i = best; i < line.length - 1 && along < 16; i++) {
            along += Math.hypot(line[i + 1][0] - line[i][0], line[i + 1][1] - line[i][1])
            goal = line[i + 1]
          }
          const want = Math.atan2(goal[0] - s.p[0], goal[1] - s.p[1])
          const off = Math.atan2(Math.sin(want - s.rot), Math.cos(want - s.rot))
          key('a', !s.air && off > 0.06)
          key('d', !s.air && off < -0.06)
          key('w', t < takeoff - 1 && s.speed < 15)
          key(' ', t > takeoff - 0.85 && t < takeoff)
          // Keep one picture from the middle of the flip to hold against the tape.
          if (flipped && !window.live && t > taken + 0.5) {
            window.live = { time: s.time, picture: window.grab() }
          }
          if (s.air > 0.15 && t > takeoff && !flipped) {
            flipped = true
            taken = t
            key('s', true)
            setTimeout(() => key('s', false), 60)
            setTimeout(() => (key('q', true), setTimeout(() => key('q', false), 90)), 160)
          }
          if (t < takeoff + 6) requestAnimationFrame(frame)
          else {
            for (const k of [...held]) key(k, false)
            done(log)
          }
        }
        frame()
      })
    },
    { run, takeoff },
  )
  const fps = ride.length / (ride.at(-1).t - ride[0].t)
  const moments = await page.evaluate(() => window.replay.moments())
  console.log(
    `Rode ${ride.at(-1).t.toFixed(1)} s at ${fps.toFixed(0)} fps`,
    await page.evaluate(() => document.querySelector('#toast').textContent),
  )
  console.log(moments)
  await page.addStyleTag({ content: '#play, #tools, #panel { visibility: hidden !important }' })

  const shot = async (name) => page.locator('#game').screenshot({ path: `${folder}/${name}.png` })
  const show = (t) =>
    page.evaluate(async (t) => {
      window.replay.pause()
      window.replay.seek(t)
      // One frame to place the camera, one for the snow and leaves around it.
      for (let i = 0; i < 4; i++) await new Promise(requestAnimationFrame)
      return window.replay.state()
    }, t)
  const jump = moments.find((m) => m.type === 'jump' && m.airtime > 0.5)
  assert(jump, 'the ride needs a jump')

  const live = await page.evaluate(async () => {
    const s = window.viaLattea.state()
    return { p: s.p, time: s.time }
  })
  const opened = await page.evaluate((id) => {
    const before = performance.now()
    const state = window.replay.open({ moment: id, before: 5, after: 4 })
    return { state, took: performance.now() - before }
  }, jump.id)
  console.log('Opened in', opened.took.toFixed(1), 'ms', opened.state.shots)
  const at = opened.state.moments.find((m) => m.id === jump.id)
  const line = JSON.parse(await readFile(new URL('../public/atlas.json', import.meta.url))).runs[run]
  const spots = await page.evaluate(
    ({ at, until }) =>
      [at, until].map((t) => {
        const { p } = window.replay.clip.sample(t)
        return [p.x, p.z]
      }),
    at,
  )
  const section = spots.map((p) => Math.round(nearest(line, p).s))
  console.log(`Jumped on ${line.name} from ${section[0]} to ${section[1]} m`)
  const apex = (at.at + at.until) / 2

  const cameras = await page.evaluate(() => window.replay.cameras.map((c) => c.id))
  const views = {}
  for (const camera of cameras) {
    await page.evaluate((c) => window.replay.camera(c), camera)
    if (camera === 'free')
      await page.evaluate(() => (window.replay.look(-0.9, -0.12), window.replay.zoom(0.75)))
    const seen = await show(apex)
    views[camera] = { shot: seen.shot, rider: seen.rider }
    await shot('camera-' + camera)
  }
  // The frame the rider saw against the same frame off the tape, with the
  // whole clip's half second earlier as a yardstick for a real difference.
  const match = await page.evaluate(async () => {
    const { replay, live, grab } = window
    replay.camera('ridden')
    const pixels = (c) => c.getContext('2d').getImageData(0, 0, c.width, c.height).data
    const at = async (time) => {
      replay.pause()
      replay.seek(time - replay.clip.from)
      for (let i = 0; i < 4; i++) await new Promise(requestAnimationFrame)
      return grab()
    }
    const gap = (a, b) => {
      const [p, q] = [pixels(a), pixels(b)]
      let sum = 0,
        off = 0
      for (let i = 0; i < p.length; i += 4) {
        const d = Math.max(...[0, 1, 2].map((k) => Math.abs(p[i + k] - q[i + k])))
        sum += d
        off += d > 24
      }
      return { mean: (sum * 4) / p.length, changed: (off * 4) / p.length }
    }
    const tape = await at(live.time)
    const earlier = await at(live.time - 0.5)
    return {
      same: gap(live.picture, tape),
      earlier: gap(live.picture, earlier),
      live: live.picture.toDataURL('image/png'),
      tape: tape.toDataURL('image/png'),
    }
  })
  for (const name of ['live', 'tape']) {
    await writeFile(`${folder}/match-${name}.png`, Buffer.from(match[name].split(',')[1], 'base64'))
    delete match[name]
  }
  console.log('Live against tape', match)

  // Let it run in real time and watch the pace of the picture.
  const pace = await page.evaluate(async () => {
    const { replay } = window
    replay.camera('chase')
    replay.seek(0)
    replay.play()
    await new Promise(requestAnimationFrame)
    const gaps = [],
      from = replay.state().time,
      start = performance.now()
    let last = start
    while (last - start < 4000) {
      const now = await new Promise(requestAnimationFrame)
      gaps.push(now - last)
      last = now
    }
    replay.pause()
    gaps.sort((a, b) => a - b)
    return {
      wall: (last - start) / 1000,
      played: replay.state().time - from,
      median: gaps[gaps.length >> 1],
      p99: gaps[Math.floor(gaps.length * 0.99)],
      worst: gaps.at(-1),
    }
  })
  console.log('Real time playback', pace)

  // Play the director's cut on an exact clock and keep every frame asked for.
  await page.evaluate(() => (window.replay.camera('auto'), window.replay.seek(0)))
  const film = Number(process.env.FILM ?? 0)
  const strip = []
  for (const [i, { from, to, camera }] of opened.state.shots.entries()) {
    for (const u of [0.12, 0.5, 0.88]) {
      const t = from + (to - from) * u
      await show(t)
      const name = `cut-${i}-${camera}-${Math.round(u * 100)}`
      await shot(name)
      strip.push(name)
    }
  }
  if (film) {
    await mkdir(folder + '/film', { recursive: true })
    await page.evaluate(() => window.replay.seek(0))
    let ended = false,
      i = 0
    while (!ended) {
      ended = await page.evaluate(async (dt) => {
        const { replay } = window
        replay.play()
        replay.frame(dt)
        const { ended } = replay.state()
        replay.pause()
        await new Promise(requestAnimationFrame)
        return ended
      }, 1 / film)
      const path = `${folder}/film/${String(i++).padStart(4, '0')}.jpg`
      await page.locator('#game').screenshot({ path, type: 'jpeg', quality: 92 })
    }
    console.log('Filmed', i, 'frames')
  }
  // The oldest footage is far uphill. Its piste and forest have to be there.
  const far = await page.evaluate(() => {
    const { replay } = window
    replay.close()
    replay.open({ last: Infinity })
    replay.camera('drone')
    const p = window.viaLattea.state().p
    const q = replay.clip.sample(0).p
    return { seconds: replay.clip.duration, metres: Math.hypot(q.x - p[0], q.z - p[1]) }
  })
  await show(0.5)
  await shot('oldest')
  console.log('Oldest footage', far)
  // Leave the replay: the ride carries on from the same spot.
  await page.evaluate(() => window.replay.close())
  await page.waitForFunction((t) => window.viaLattea.state().time > t, live.time)
  const after = await page.evaluate(() => window.viaLattea.state())
  assert(Math.hypot(after.p[0] - live.p[0], after.p[1] - live.p[1]) < 6, 'the ride resumes where it stopped')
  await shot('resumed')
  await writeFile(
    folder + '/report.json',
    JSON.stringify(
      { fps, piste: line.name, section, moments, opened, views, match, pace, far, strip, failures },
      null,
      2,
    ),
  )
  assert.deepEqual(failures, [])
} finally {
  await browser.close()
  await server.close()
}
