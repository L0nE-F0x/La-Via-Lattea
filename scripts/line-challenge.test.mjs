import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { createLineChallenge, createLineHUD, lineText, standardLine } from '../src/line-challenge.js'
import { createTelemetryReplayBuffer } from '../src/replay-contract.js'
import { createRiderStats, loadStoredStats } from '../src/rider-stats.js'
import { createStatsObserver } from '../src/stats-observer.js'
import { parkRun, parkShape, parkSite } from '../src/park-shape.js'
import { nearest, prepare } from '../src/routes.js'
import { createSnowSurface } from '../src/snow-surface.js'
import { tick } from '../src/motion.js'
import { height } from './height.mjs'
import { rideLine } from './park-rider.mjs'

const atlas = JSON.parse(readFileSync(new URL('../public/atlas.json', import.meta.url)))
atlas.runs.forEach(prepare)
const run = parkRun(atlas.runs, parkSite.run)
const park = parkShape(run, height, parkSite)
const snow = createSnowSurface(atlas.runs)

function storage(initial = null) {
  const map = new Map(initial === null ? [] : [['viaStats', initial]])
  return {
    localStorage: { getItem: (k) => map.get(k) ?? null, setItem: (k, v) => map.set(k, v) },
    raw: () => map.get('viaStats'),
  }
}

// The observer with everything it talks to, and the snapshots the game
// would hand over. Each one only lists what differs from a plain ride.
function session(env = storage()) {
  const stats = createRiderStats(env)
  const buffer = createTelemetryReplayBuffer()
  const lines = []
  const fed = []
  const observer = createStatsObserver({
    stats,
    replayBuffer: buffer,
    onFeed: (entry) => fed.push(entry),
    onLine: (state) => lines.push(state),
  })
  const tail = { time: 0, score: 0, s: 20, attempt: 1 }
  const see = (change = {}) => {
    Object.assign(tail, { time: tail.time + 0.1 }, change)
    const snap = {
      p: [500, 600 - tail.s],
      mode: 'ride',
      speed: 15,
      surface: 'groomed',
      air: 0,
      switch: false,
      flip: 0,
      landing: null,
      wipeout: null,
      height: 2100 - tail.s * 0.3,
      hour: 10,
      route: 'Standard',
      runIndex: 55,
      ...change,
      time: tail.time,
      score: tail.score,
      s: tail.s,
      attempt: tail.attempt,
    }
    observer.observe(snap)
    return snap
  }
  let jumps = 0
  const landing = (kicker, over = {}) => ({
    age: 0.1,
    points: 50,
    degrees: 0,
    grab: 0,
    flip: 0,
    save: false,
    caught: false,
    settled: true,
    jump: {
      id: ++jumps,
      name: kicker.name,
      size: kicker.size,
      distance: 18,
      time: 1,
      peak: 1,
      speed: 17,
      zone: 'landing',
    },
    ...over,
  })
  // Over one lip and down again, the way the game reports it.
  const hit = (i, over = {}) => {
    const kicker = standardLine.kickers[i]
    see({ s: kicker.lip - 2 })
    see({ s: kicker.lip + 8, air: 0.9 })
    const result = landing(kicker, over)
    see({ s: kicker.lip + 19, landing: { ...result, age: 0.02, settled: false } })
    return see({ s: kicker.lip + 20, landing: result, score: tail.score + result.points })
  }
  return { stats, buffer, lines, fed, observer, see, hit, landing, tail, env, last: () => lines.at(-1) }
}

test('the line lists the kickers where the snowpark builds them', () => {
  assert.equal(standardLine.run, parkSite.run)
  assert.deepEqual(
    standardLine.kickers.map(({ name, size, lip }) => ({ name, size, lip })),
    park.features.map(({ name, size, lip }) => ({ name, size, lip })),
  )
})

test('three clean tricks in order link the line and pay nothing extra', () => {
  const { stats, lines, hit, see, last } = session()
  see()
  assert.equal(last().status, 'ready')
  hit(0)
  assert.equal(last().status, 'linking')
  assert.deepEqual(
    last().steps.map((s) => s.status),
    ['clean', 'next', 'pending'],
  )
  hit(1, { points: 230, degrees: 180 })
  hit(2, { points: 200, grab: 1 })
  assert.equal(last().status, 'complete')
  assert.equal(last().linked, 3)
  assert.equal(last().points, 480)
  assert.equal(lineText(last()), 'Line linked · 480 pts')
  assert.equal(stats.getSessionStats().points, 480)
  assert.equal(stats.getSessionStats().tricksLanded, 3)
  assert.equal(stats.getSessionStats().sestriere.linesLinked, 1)
  assert.deepEqual(
    lines.map((l) => l.status),
    ['ready', 'linking', 'linking', 'complete'],
  )
})

test('each way to lose the line gives its reason, and the trick scores stand', () => {
  const cases = {
    saved: [({ hit }) => hit(1, { points: 25, save: true }), 75, 'Red was a rough landing'],
    flat: [({ hit }) => hit(1, { points: 0 }), 50, 'No trick off Red'],
    missed: [({ see }) => see({ s: 141 }), 50, 'Missed Red'],
    fall: [({ see }) => see({ s: 120, wipeout: { kind: 'tree', age: 0.02, impact: 8 } }), 50, 'Wipeout'],
  }
  for (const [reason, [spoil, points, text]] of Object.entries(cases)) {
    const s = session()
    s.see()
    s.hit(0)
    spoil(s)
    assert.equal(s.last().status, 'ended', reason)
    assert.equal(s.last().reason, reason)
    assert.equal(lineText(s.last()), text)
    assert.deepEqual(
      s.last().steps.map((x) => x.status),
      ['clean', 'failed', 'pending'],
    )
    assert.equal(s.stats.getSessionStats().points, points)
    // Landing Black afterwards is still a trick. It can't revive the line.
    s.hit(2)
    assert.equal(s.last().status, 'ended')
    assert.equal(s.stats.getSessionStats().points, points + 50)
    assert.equal(s.stats.getSessionStats().sestriere.linesLinked, 0)
  }
})

test('a caught edge, a lost landing and a skipped kicker all end the line', () => {
  const caught = session()
  caught.see()
  caught.see({ s: 100, air: 0.8 })
  caught.see({ s: 106, wipeout: { kind: 'edge', age: 0.02, impact: 8 } })
  assert.equal(caught.last().reason, 'fall')

  const lost = session()
  lost.see()
  lost.see({ s: 104, landing: { ...lost.landing(standardLine.kickers[0]), settled: false } })
  lost.see({ s: 110 })
  assert.equal(lost.last().reason, 'flat')
  assert.equal(lost.stats.getSessionStats().tricksLanded, 0)

  const skipped = session()
  skipped.see()
  skipped.see({ s: 84 })
  skipped.hit(1)
  assert.equal(skipped.last().reason, 'missed')
  assert.equal(skipped.stats.getSessionStats().tricksLanded, 1)
})

test('the last centimetres before touchdown are still part of the jump', () => {
  const { see, last, hit } = session()
  see()
  see({ s: 100, air: 0.5 })
  see({ s: 103.5, air: 0.0186 })
  assert.equal(last().status, 'ready')
  hit(0)
  assert.equal(last().status, 'linking')
})

test('tricks between the kickers are left alone', () => {
  const { see, hit, landing, last, stats, tail } = session()
  see()
  hit(0)
  see({ s: 118, air: 0.4 })
  const ollie = { ...landing(standardLine.kickers[0]), points: 25, save: true, jump: undefined }
  see({ s: 122, landing: ollie, score: tail.score + 25 })
  assert.equal(stats.getSessionStats().tricksLanded, 2)
  assert.equal(last().status, 'linking')
  hit(1)
  hit(2)
  assert.equal(last().status, 'complete')
  assert.equal(last().points, 150)
})

test('a fall on the gate leg offers a retry before the first lip', () => {
  const { see, last } = session()
  see()
  see({ s: parkSite.gate - 1, wipeout: { kind: 'obstacle', age: 0.02, impact: 12 } })
  assert.equal(last().status, 'ended')
  assert.equal(last().reason, 'fall')
  assert.equal(last().linked, 0)
})

test('a tumble on the run-in costs nothing', () => {
  const { see, hit, last } = session()
  see()
  see({ s: 50, wipeout: { kind: 'tree', age: 0.02, impact: 6 } })
  see({ s: 51, wipeout: { kind: 'tree', age: 0.12, impact: 6 } })
  see({ s: 52 })
  assert.equal(last().status, 'ready')
  hit(0)
  assert.equal(last().status, 'linking')
})

test('a retry starts clean, Reset ends the line and keeps the card, travel clears it', () => {
  const s = session()
  s.see()
  s.hit(0)
  // Retry from the top in mid-line.
  s.see({ s: 0, attempt: 2 })
  assert.equal(s.last().status, 'ready')
  assert.equal(s.last().linked, 0)
  assert.equal(s.last().points, 0)
  s.hit(0)
  // Reset steps back four metres, which is beyond Blue.
  s.see({ s: 102, attempt: 3 })
  assert.equal(s.last().reason, 'restart')
  s.hit(1)
  assert.equal(s.last().status, 'ended')
  const card = s.last()
  s.see({ s: 155, attempt: 4 })
  assert.equal(s.last(), card, 'the retry stays in view after another Reset')
  s.see({ s: 10, attempt: 5, runIndex: 19, route: 'Baby dx' })
  assert.equal(s.last().status, 'idle')

  const walk = session()
  walk.see()
  walk.hit(0)
  walk.see({ mode: 'walk', attempt: 2, runIndex: -1 })
  assert.equal(walk.last().status, 'idle')
  // Strapping in halfway down isn't a new line.
  const count = walk.lines.length
  walk.see({ s: 120, attempt: 3 })
  walk.hit(1)
  assert.equal(walk.lines.length, count)
})

test('a landing that settles in the frame of a restart stays with the old attempt', () => {
  const s = session()
  s.see()
  s.hit(0)
  s.hit(1)
  s.see({ s: 220, air: 1 })
  const black = s.landing(standardLine.kickers[2])
  s.see({ s: 224, landing: { ...black, age: 0.05, settled: false } })
  // It pays and the rider resets before the next frame is read.
  s.see({ s: 222, attempt: 2, score: s.tail.score + 50 })
  assert.equal(s.stats.getSessionStats().points, 150)
  assert.equal(s.stats.getSessionStats().sestriere.linesLinked, 1)
  s.see({ s: 0, attempt: 3 })
  assert.equal(s.last().status, 'ready')
  assert.equal(s.last().linked, 0)
})

test('a short swerve off the edge is forgiven, riding away is not', () => {
  const s = session()
  s.see()
  s.hit(0)
  s.see({ s: 115, runIndex: -1 })
  s.see({ s: 116, runIndex: -1 })
  s.see({ s: 120 })
  assert.equal(s.last().status, 'linking')
  for (let i = 0; i < 13; i++) s.see({ runIndex: -1 })
  assert.equal(s.last().reason, 'left')
  assert.deepEqual(
    s.last().steps.map((x) => x.status),
    ['clean', 'pending', 'pending'],
  )
})

test('other pistes and a game without the new fields never start a line', () => {
  const other = session()
  other.see({ runIndex: 54 })
  other.hit(0)
  assert.equal(other.lines[0].status, 'ready', 'the fixture returns to Standard')
  const old = []
  const challenge = createLineChallenge({ onChange: (s) => old.push(s) })
  for (let i = 0; i < 20; i++)
    challenge.step({ time: i, mode: 'ride', s: i * 12, air: 0, landing: null, wipeout: null })
  assert.equal(old.length, 0)
  for (let i = 0; i < 20; i++)
    challenge.step({ time: 20 + i, mode: 'ride', runIndex: 54, attempt: 1, s: i * 12, air: 0 })
  assert.equal(old.length, 0)
})

test('a finished line leaves the screen on the game clock', () => {
  const s = session()
  s.see()
  for (const i of [0, 1, 2]) s.hit(i)
  const done = s.tail.time
  while (s.tail.time < done + 11.8) s.see({ s: 300 })
  assert.equal(s.last().status, 'complete')
  for (let i = 0; i < 5; i++) s.see({ s: 300 })
  assert.equal(s.last().status, 'idle')
  assert.equal(s.lines.filter((l) => l.status === 'complete').length, 1)
})

test('repeated snapshots, replay footage and duplicate events never count twice', () => {
  const s = session()
  const live = [s.see()]
  for (const i of [0, 1, 2]) live.push(s.hit(i))
  const totals = () =>
    JSON.stringify([s.stats.getSessionStats(), s.stats.getHistory().length, s.buffer.getMarkers().length])
  const before = totals()
  const states = s.lines.length
  // The same frame again, then the whole run played back.
  for (let i = 0; i < 3; i++) s.observer.observe(live.at(-1))
  for (const snap of live) s.observer.observe(snap)
  for (const snap of live) {
    const detail = { ...snap.landing?.jump, at: snap.time, points: 50 }
    s.observer.onParkJump(detail)
    s.observer.onParkLanding(detail)
    s.observer.onParkTrick(detail)
  }
  assert.equal(totals(), before)
  assert.equal(s.lines.length, states)
  // Back in the live game, the last landing is still on the body.
  const { landing } = live.at(-1)
  s.see({ s: 226, landing: { ...landing, age: 0.2 } })
  s.see({ s: 228, landing: { ...landing, age: 0.05 } })
  assert.equal(s.stats.getSessionStats().tricksLanded, 3)
  assert.equal(s.stats.getSessionStats().points, 150)
  assert.equal(s.stats.getSessionStats().sestriere.linesLinked, 1)
})

const slide = (over = {}) => ({
  id: 'box-1',
  at: 3.2,
  points: 150,
  feature: 'Baby dx box',
  label: 'Boardslide',
  distance: 5.84,
  switch: false,
  ...over,
})

test('a box slide counts once by id, at its own time, beside the line', () => {
  const s = session()
  s.see({ runIndex: 19, route: 'Baby dx', time: 3 })
  const boxResult = slide()
  for (let i = 0; i < 6; i++) s.see({ runIndex: 19, route: 'Baby dx', boxResult, score: 150 })
  const [entry, ...rest] = s.stats.getHistory()
  assert.equal(rest.length, 0)
  assert.equal(entry.label, 'Baby dx box · Boardslide')
  assert.equal(entry.points, 150)
  assert.equal(entry.replayTime, 3.2)
  assert.equal(entry.slideDistanceM, 5.8)
  assert.equal(entry.jumpDistanceM, 0)
  assert.equal(entry.route, 'Baby dx')
  const totals = s.stats.getSessionStats()
  assert.equal(totals.points, 150)
  assert.equal(totals.parkHits, 1)
  assert.equal(totals.longestJumpM, 0, 'a slide is not a jump')
  assert.equal(s.buffer.getMarkers().length, 1)
  assert.equal(s.buffer.getMarkers()[0].time, 3.2)
  assert.equal(s.fed.length, 1)
  assert.equal(s.lines.length, 0)

  s.see({
    runIndex: 19,
    boxResult: slide({ id: 'box-2', at: 9, points: 100, label: '50-50', switch: true }),
    score: 250,
  })
  assert.equal(s.stats.getHistory()[0].label, 'Baby dx box · 50-50 · Switch')
  assert.equal(s.stats.getSessionStats().points, 250)
  // A slide that paid nothing is not a trick.
  s.see({ runIndex: 19, boxResult: slide({ id: 'box-3', points: 0 }) })
  assert.equal(s.stats.getSessionStats().tricksLanded, 2)
})

test('box points never pass for a jump or a finished run', () => {
  const env = storage()
  const stats = createRiderStats(env)
  const observer = createStatsObserver({ stats, getToastText: () => 'Run complete · +250' })
  const snap = (time, over) => ({
    time,
    p: [0, 0],
    mode: 'ride',
    speed: 8,
    air: 0,
    landing: null,
    score: 0,
    attempt: 1,
    runIndex: 19,
    ...over,
  })
  const open = { age: 0.05, points: 100, settled: false, caught: false }
  observer.observe(snap(1))
  observer.observe(snap(1.1, { landing: open }))
  // The landing is lost while a slide pays the same number of points.
  observer.observe(snap(1.2, { score: 100, boxResult: slide({ id: 'a', points: 100, label: '50-50' }) }))
  assert.equal(stats.getSessionStats().tricksLanded, 1)
  assert.equal(stats.getSessionStats().points, 100)
  observer.observe(snap(1.3, { score: 350, boxResult: slide({ id: 'b', points: 250 }) }))
  assert.equal(stats.getSessionStats().runsCompleted, 0)
  // A run that ends in the same frame as a slide still counts.
  observer.observe(snap(1.4, { score: 750, boxResult: slide({ id: 'c', points: 150 }) }))
  assert.equal(stats.getSessionStats().runsCompleted, 1)
  assert.equal(stats.getSessionStats().points, 750)
})

test('a landing paid between two frames still counts from the score alone', () => {
  const s = session()
  s.see()
  s.see({ s: 84 })
  s.see({ s: 95, air: 0.9 })
  const blue = s.landing(standardLine.kickers[0])
  s.see({ s: 105, landing: { ...blue, age: 0.05, settled: false } })
  // Settled, paid and airborne again before the next frame.
  s.see({ s: 107, air: 0.2, score: 50 })
  assert.equal(s.stats.getSessionStats().points, 50)
  assert.equal(s.last().status, 'linking')
})

test('a new day clears the line and does not count what is left on the rider', () => {
  const s = session()
  s.see()
  const held = s.hit(0)
  s.observer.resetTracking()
  assert.equal(s.last().status, 'idle')
  s.see({ s: 107, landing: held.landing, boxResult: slide() })
  s.see({ s: 108, landing: held.landing, boxResult: slide() })
  assert.equal(s.stats.getSessionStats().tricksLanded, 1)
})

test('saves from before the line load unchanged and the tally survives a reload', () => {
  const old = JSON.stringify({
    version: 1,
    lifetime: {
      points: 1145,
      tricksLanded: 9,
      sestriere: { parkHits: 4, longestJumpM: 21.3, pistes: ['Standard'], lifts: [] },
    },
    history: [
      {
        id: 'tr-3',
        seq: 3,
        label: 'Red kicker',
        points: 50,
        feature: 'Red kicker',
        jumpSize: 'M',
        jumpDistanceM: 18.6,
      },
    ],
  })
  const loaded = loadStoredStats(storage(old))
  assert.equal(loaded.lifetime.points, 1145)
  assert.equal(loaded.lifetime.sestriere.parkHits, 4)
  assert.equal(loaded.lifetime.sestriere.linesLinked, 0)
  assert.equal(loaded.history[0].slideDistanceM, 0)

  const s = session(storage(old))
  s.see()
  for (const i of [0, 1, 2]) s.hit(i)
  s.see({ runIndex: 19, boxResult: slide(), score: 300 })
  const again = createRiderStats(s.env)
  assert.equal(again.getLifetimeStats().points, 1145 + 300)
  assert.equal(again.getLifetimeStats().sestriere.linesLinked, 1)
  assert.equal(again.getSessionStats().sestriere.linesLinked, 0)
  assert.equal(again.getHistory({ scope: 'lifetime' })[0].slideDistanceM, 5.8)
  assert.equal(JSON.parse(s.env.raw()).version, 1)
})

// Ride the real park and read it at different frame rates, the way the page
// samples the game from its own animation frame.
function film(hz, options = {}) {
  const s = session()
  const frames = []
  let time = 0,
    score = 0,
    next = 0
  const paid = new Set()
  rideLine(park, snow, {
    ...options,
    frame(m, p) {
      time += tick
      const { landing } = m
      if (landing?.settled && landing.points && !paid.has(landing)) {
        paid.add(landing)
        score += landing.points
      }
      if (time < next) return
      next += 1 / hz
      frames.push({
        time,
        p: [...p],
        mode: 'ride',
        speed: m.groundSpeed,
        surface: 'groomed',
        air: m.lift,
        flip: m.flip,
        switch: m.switch,
        landing: landing && { ...landing },
        wipeout: null,
        score,
        height: park.height(...p),
        hour: 10,
        route: 'Standard',
        runIndex: 55,
        attempt: 1,
        s: nearest(run, p).s,
        park: park.site,
      })
    },
  })
  for (const frame of frames) s.observer.observe(frame)
  return { ...s, score, frames }
}

test('the real run links at 30, 60 and 120 frames a second with the same result', () => {
  for (const hz of [30, 60, 120]) {
    const plain = film(hz)
    assert.equal(plain.last().status, 'complete', hz + ' Hz')
    assert.deepEqual(
      plain.last().steps.map((x) => x.points),
      [50, 50, 50],
    )
    assert.equal(plain.stats.getSessionStats().points, plain.score)
    assert.equal(plain.stats.getSessionStats().tricksLanded, 3)
    assert.deepEqual(
      plain.lines.map((l) => l.status),
      ['ready', 'linking', 'linking', 'complete'],
    )

    const spins = film(hz, { steer: (t) => (t < 0.45 ? 1 : 0) })
    assert.equal(spins.last().status, 'complete', hz + ' Hz spins')
    assert.equal(spins.last().points, spins.score)
    assert(spins.score > 150)

    const rough = film(hz, { steer: (t) => (t < 0.2 ? 1 : 0) })
    assert.equal(rough.lines.find((l) => l.status === 'ended').reason, 'saved', hz + ' Hz rough')
    assert.equal(rough.stats.getSessionStats().points, rough.score)

    // The open side of the piste goes round all three.
    const bypass = film(hz, { lane: -4.5 })
    assert.equal(bypass.lines.find((l) => l.status === 'ended').reason, 'missed', hz + ' Hz bypass')
    assert.equal(bypass.stats.getSessionStats().sestriere.linesLinked, 0)
  }
})

test('the card has nothing to do without its element', () => {
  const hud = createLineHUD(null)
  hud.update({ status: 'ready' })
  hud.clear()
  assert.equal(hud.canRetry(), false)
})
