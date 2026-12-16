import assert from 'node:assert/strict'
import test from 'node:test'
import {
  cleanLandingRate,
  createRiderStats,
  formatDistance,
  formatResortClock,
  formatTimecode,
  formatTrickLabel,
  formatVertical,
  isInParkZone,
  loadStoredStats,
} from '../src/rider-stats.js'
import { createStatsObserver } from '../src/stats-observer.js'
import { createTelemetryReplayBuffer } from '../src/replay-contract.js'

function mockStorage(initial = null) {
  const map = new Map()
  if (initial !== null) map.set('viaStats', initial)
  return {
    localStorage: {
      getItem: (k) => (map.has(k) ? map.get(k) : null),
      setItem: (k, v) => map.set(k, v),
    },
    raw: () => map.get('viaStats'),
  }
}

test('session and career stats track tricks, streaks, wipeouts and Sestriere sector metrics', () => {
  const env = mockStorage()
  const stats = createRiderStats(env)

  stats.recordMotion({
    dt: 0.5,
    distanceM: 8.5,
    verticalDropM: 2.2,
    speedKmh: 58.4,
    isSwitch: false,
    surface: 'groomed',
    air: 0,
    area: 'Sestriere',
    route: 'Kandahar Agnelli',
    gameTime: 10,
  })
  stats.recordMotion({
    dt: 0.5,
    distanceM: 6.0,
    verticalDropM: 1.8,
    speedKmh: 44.0,
    isSwitch: true,
    surface: 'powder',
    air: 0.8,
    area: 'Sestriere',
    route: 'ex pista 7 (Grangesises)',
    gameTime: 10.5,
  })

  const t1 = stats.recordTrick({
    points: 780,
    degrees: 180,
    grab: 1,
    flip: -1,
    save: false,
    switchLanding: true,
    feature: 'Big Kicker',
    airTimeS: 1.25,
    airHeightM: 2.8,
    speedKmh: 52,
    area: 'Sestriere',
    route: 'Sestriere Snowpark',
    gameTime: 14.2,
    hour: 10.25,
  })
  assert.equal(t1.label, 'Big Kicker · Backflip · Indy · 180° · Switch')
  assert.equal(t1.outcome, 'clean')

  const t2 = stats.recordTrick({
    points: 115,
    degrees: 180,
    grab: 0,
    flip: 0,
    save: true,
    switchLanding: false,
    area: 'Borgata',
    route: 'Kandahar Nasi bis',
    gameTime: 22.0,
    hour: 10.3,
  })
  assert.equal(t2.outcome, 'saved')

  stats.recordLiftRide({ lift: 'Cit Roc', area: 'Sestriere' })
  stats.recordRunComplete({ route: 'Kandahar Agnelli', area: 'Sestriere', bonusPoints: 250 })

  const beforeFall = stats.getSessionStats()
  assert.equal(beforeFall.points, 1145)
  assert.equal(beforeFall.tricksLanded, 2)
  assert.equal(beforeFall.cleanLandings, 1)
  assert.equal(beforeFall.savedLandings, 1)
  assert.equal(beforeFall.flipsLanded, 1)
  assert.equal(beforeFall.grabsLanded, 1)
  assert.equal(beforeFall.spinsLanded, 2)
  assert.equal(beforeFall.parkHits, 1)
  assert.equal(beforeFall.currentStreak, 2)
  assert.equal(beforeFall.bestStreak, 2)
  assert.equal(beforeFall.liftsRidden, 1)
  assert.equal(beforeFall.runsCompleted, 1)
  assert.equal(beforeFall.sestriere.parkHits, 1)
  assert.equal(beforeFall.sestriere.bestTrickPoints, 780)
  assert(beforeFall.sestriere.lifts.includes('Cit Roc'))
  assert(beforeFall.sestriere.pistes.includes('Kandahar Agnelli'))
  assert.equal(cleanLandingRate(beforeFall), 100)

  stats.recordWipeout({
    kind: 'edge',
    impact: 9.5,
    area: 'Sestriere',
    route: 'Standard',
    gameTime: 30.0,
  })
  const afterFall = stats.getSessionStats()
  assert.equal(afterFall.wipeouts, 1)
  assert.equal(afterFall.currentStreak, 0)
  assert.equal(afterFall.bestStreak, 2)
  assert.equal(cleanLandingRate(afterFall), 67)

  // Filters and search
  assert.equal(stats.getHistory({ scope: 'session', filter: 'all' }).length, 3)
  assert.equal(stats.getHistory({ scope: 'session', filter: 'landed' }).length, 2)
  assert.equal(stats.getHistory({ scope: 'session', filter: 'wipeout' }).length, 1)
  assert.equal(stats.getHistory({ scope: 'session', filter: 'big' }).length, 2)
  assert.equal(stats.getHistory({ scope: 'session', query: 'kicker' }).length, 1)
  assert.equal(stats.getHistory({ scope: 'session', query: 'standard' }).length, 1)

  // Persistence round-trip into a fresh instance
  const reloaded = createRiderStats(env)
  const career = reloaded.getLifetimeStats()
  assert.equal(career.points, 1145)
  assert.equal(career.bestTrickPoints, 780)
  assert.equal(career.sestriere.parkHits, 1)
  assert.equal(reloaded.getSessionStats().points, 0)
  assert.equal(reloaded.getHistory({ scope: 'lifetime' }).length, 3)
  assert.equal(reloaded.getHistory({ scope: 'lifetime' })[0].inCurrentSession, false)

  // Session reset preserves career records; resetAll wipes both
  stats.resetSession()
  assert.equal(stats.getSessionStats().points, 0)
  assert.equal(stats.getLifetimeStats().points, 1145)
  assert.equal(stats.getHistory({ scope: 'lifetime' })[0].inCurrentSession, false)

  assert.equal(stats.resetAll(), true)
  assert.equal(stats.getLifetimeStats().points, 0)
  assert.equal(stats.getHistory({ scope: 'lifetime' }).length, 0)
})

test('corrupt, malformed and blocked storage fail safely without throwing', () => {
  for (const raw of ['{broken', 'null', '[]', '42', '{"lifetime":"bad","history":"bad"}']) {
    const loaded = loadStoredStats(mockStorage(raw))
    assert.equal(loaded.lifetime.points, 0)
    assert.deepEqual(loaded.history, [])
  }
  const blocked = {
    get localStorage() {
      throw Error('Access denied')
    },
  }
  const stats = createRiderStats(blocked)
  stats.recordTrick({ points: 200, degrees: 180, area: 'Sestriere', route: 'Piste 1', gameTime: 4 })
  assert.equal(stats.storageAvailable, false)
  assert.equal(stats.getSessionStats().points, 200)
})

test('observer derives motion, teleports, single-counted settled tricks, buffered hops and wipeouts from snapshots', () => {
  const env = mockStorage()
  const stats = createRiderStats(env)
  const buffer = createTelemetryReplayBuffer()
  const fed = []
  let toastText = ''
  const observer = createStatsObserver({
    stats,
    replayBuffer: buffer,
    onFeed: (e) => fed.push(e),
    getToastText: () => toastText,
  })

  const baseSnap = (overrides = {}) => ({
    p: [0, 0],
    rot: 0,
    mode: 'ride',
    time: 0,
    speed: 12,
    surface: 'groomed',
    pitch: 16,
    air: 0,
    switch: false,
    spin: 0,
    flip: 0,
    landing: null,
    score: 0,
    wipeout: null,
    height: 2200,
    camYaw: 0,
    hour: 9.5,
    lift: null,
    departure: null,
    direction: null,
    route: 'Kandahar Agnelli',
    ...overrides,
  })

  // Normal descent frames
  observer.observe(baseSnap({ time: 1.0, p: [0, 0], height: 2200 }))
  observer.observe(baseSnap({ time: 1.5, p: [0, 6], height: 2198.2, speed: 12.5 }))
  // Fast travel teleport (should NOT add 500 m distance or vertical drop)
  observer.observe(baseSnap({ time: 1.6, p: [500, 0], height: 2050, speed: 3 }))

  const afterTravel = stats.getSessionStats()
  assert(Math.abs(afterTravel.distanceM - 6) < 1e-6)
  assert(Math.abs(afterTravel.verticalDropM - 1.8) < 1e-6)

  // Airborne jump -> touchdown -> settled landing repeated across 3 rAF frames
  observer.observe(baseSnap({ time: 2.0, p: [500, 4], height: 2049, air: 0.9, speed: 14, flip: -2.1 }))
  observer.observe(baseSnap({ time: 2.4, p: [500, 9.6], height: 2047.5, air: 2.1, speed: 14.5, flip: -4.8 }))
  const landing = {
    age: 0.12,
    points: 600,
    degrees: 0,
    grab: 1,
    flip: -1,
    save: false,
    caught: false,
    settled: true,
  }
  observer.observe(baseSnap({ time: 2.9, p: [500, 16], height: 2045.8, air: 0, score: 600, landing }))
  // Same landing still lingering on body for 0.45s -> must NOT double count!
  observer.observe(
    baseSnap({ time: 3.1, p: [500, 18.8], height: 2045.1, air: 0, score: 600, landing: { ...landing, age: 0.32 } }),
  )
  observer.observe(
    baseSnap({ time: 3.3, p: [500, 21.6], height: 2044.4, air: 0, score: 600, landing: { ...landing, age: 0.52 } }),
  )

  assert.equal(stats.getSessionStats().tricksLanded, 1)
  assert.equal(stats.getSessionStats().points, 600)
  assert.equal(fed.length, 1)
  assert.equal(fed[0].label, 'Backflip · Indy')
  assert.equal(buffer.getMarkers().length, 1)
  assert.equal(buffer.getMarkers()[0].kind, 'highlight')

  // Wipeout while flipping (under-rotated) -> logged once even across multiple recovery frames
  observer.observe(baseSnap({ time: 4.0, p: [500, 30], height: 2042, air: 1.2, flip: -2.5, score: 600 }))
  toastText = 'Under-rotated · Start the flip sooner'
  observer.observe(
    baseSnap({
      time: 4.4,
      p: [500, 35],
      height: 2040.8,
      air: 0,
      score: 600,
      wipeout: { kind: 'edge', age: 0.04, impact: 8.2 },
    }),
  )
  observer.observe(
    baseSnap({
      time: 4.7,
      p: [500, 37],
      height: 2040.2,
      air: 0,
      score: 600,
      wipeout: { kind: 'edge', age: 0.34, impact: 8.2 },
    }),
  )
  assert.equal(stats.getSessionStats().wipeouts, 1)
  assert.equal(stats.getHistory({ scope: 'session', filter: 'wipeout' })[0].label, 'Under-rotated flip')

  // Run completion toast (+250)
  toastText = 'Run complete · +250'
  observer.observe(baseSnap({ time: 5.2, p: [500, 42], height: 2039, score: 850, wipeout: null }))
  assert.equal(stats.getSessionStats().runsCompleted, 1)

  // External snowpark trick hook
  const parkTrick = observer.recordExternalTrick({
    points: 450,
    degrees: 360,
    grab: 'Melon',
    feature: 'Rainbow Rail',
    route: 'Sestriere Snowpark',
    area: 'Sestriere',
  })
  assert.equal(parkTrick.feature, 'Rainbow Rail')
  assert.equal(stats.getSessionStats().sestriere.parkHits, 1)
})

test('formatting helpers return consistent tabular display strings', () => {
  assert.equal(formatDistance(420), '420 m')
  assert.equal(formatDistance(2450), '2.45 km')
  assert.equal(formatVertical(1240.6), '1,241 m')
  assert.equal(formatTimecode(74.84), '01:14.8')
  assert.equal(formatResortClock(9.5), '09:30')
  assert.equal(
    formatTrickLabel({ flip: 1, grab: -1, degrees: 360, switchLanding: true, save: true }),
    'Saved · Frontflip · Melon · 360° · Switch',
  )
})

test('dynamic state().park corridor detection works without hard-coded coordinates', () => {
  const park = {
    name: 'Sestriere Snowpark',
    area: 'Sestriere',
    route: 'Standard',
    startPoint: [512, 624],
    endPoint: [353, 487],
    halfWidth: 45,
  }
  assert.equal(isInParkZone([512, 624], null), false)
  assert.equal(isInParkZone([512, 624], park), true)
  assert.equal(isInParkZone([432, 555], park), true)
  assert.equal(isInParkZone([353, 487], park), true)
  assert.equal(isInParkZone([567, 668], park), false)
  assert.equal(isInParkZone([266, 415], park), false)
  assert.equal(isInParkZone([432 + 80, 555 - 80], park), false)

  const env = mockStorage()
  const stats = createRiderStats(env)
  const observer = createStatsObserver({ stats })
  observer.observe({
    p: [450, 570],
    mode: 'ride',
    time: 10.0,
    speed: 14,
    surface: 'groomed',
    pitch: 15,
    air: 0,
    switch: false,
    landing: null,
    score: 0,
    wipeout: null,
    height: 2050,
    hour: 10,
    route: 'Standard',
    park,
  })
  observer.observe({
    p: [440, 561],
    mode: 'ride',
    time: 10.8,
    speed: 14.2,
    surface: 'groomed',
    pitch: 15,
    air: 0,
    switch: false,
    landing: { age: 0.1, points: 350, degrees: 180, grab: 1, flip: 0, save: false, caught: false, settled: true },
    score: 350,
    wipeout: null,
    height: 2047.5,
    hour: 10,
    route: 'Standard',
    park,
  })
  const history = stats.getHistory({ scope: 'session', filter: 'sestriere' })
  assert.equal(history.length, 1)
  assert.equal(history[0].route, 'Sestriere Snowpark')
  assert.equal(history[0].area, 'Sestriere')
  assert.equal(stats.getSessionStats().parkHits, 0, 'ordinary jump without landing.jump does not count as parkHit')
  // Riding lower Standard through the snowpark counts as one piste ('Standard'), not two
  assert.deepEqual(stats.getSessionStats().pistesVisited, ['Standard'])
  assert.deepEqual(stats.getSessionStats().sestriere.pistes, ['Standard'])
})

test('slow 0-point kicker roll-offs do not count as landed tricks, parkHits or streaks', () => {
  const env = mockStorage()
  const stats = createRiderStats(env)
  const observer = createStatsObserver({ stats })
  const park = { name: 'Snowpark Sestriere', route: 'Standard', startPoint: [512, 624], endPoint: [353, 487], halfWidth: 45 }
  observer.observe({
    p: [460, 578],
    mode: 'ride',
    time: 5.0,
    speed: 5,
    surface: 'groomed',
    pitch: 12,
    air: 0,
    switch: false,
    landing: null,
    score: 0,
    wipeout: null,
    height: 2060,
    hour: 10,
    route: 'Standard',
    park,
  })
  observer.observe({
    p: [458, 576],
    mode: 'ride',
    time: 5.5,
    speed: 5,
    surface: 'groomed',
    pitch: 12,
    air: 0,
    switch: false,
    landing: {
      age: 0.1,
      points: 0,
      degrees: 0,
      grab: 0,
      flip: 0,
      save: false,
      caught: false,
      settled: true,
      jump: { name: 'Blue kicker', size: 'S', distance: 1.7, time: 0.3, peak: 0.2, speed: 5, zone: 'deck' },
    },
    score: 0,
    wipeout: null,
    height: 2059,
    hour: 10,
    route: 'Standard',
    park,
  })
  const s = stats.getSessionStats()
  assert.equal(s.tricksLanded, 0)
  assert.equal(s.parkHits, 0)
  assert.equal(s.currentStreak, 0)
  assert.deepEqual(s.pistesVisited, ['Standard'])
})

test('recordMotion totals remain accurate and frame-rate invariant across 30, 60, 120 and 144 fps including lifetime, Sestriere subtotal and reload', () => {
  const duration = 60
  const speedMs = 10.95 // 657 m over 60 s
  const dropRate = 116 / 60 // 116 m vertical drop over 60 s
  for (const fps of [30, 60, 120, 144]) {
    const env = mockStorage()
    const stats = createRiderStats(env)
    const dt = 1 / fps
    const steps = duration * fps
    for (let i = 0; i < steps; i++) {
      const t = i * dt
      const inAir = (t >= 10 && t < 11.5) || (t >= 25 && t < 26.5) || (t >= 40 && t < 41.5)
      stats.recordMotion({
        dt,
        distanceM: speedMs * dt,
        verticalDropM: dropRate * dt,
        speedKmh: speedMs * 3.6,
        isSwitch: t >= 30,
        surface: t >= 45 ? 'powder' : 'groomed',
        air: inAir ? 1.8 : 0,
        area: 'Sestriere',
        route: 'Standard',
        piste: 'Standard',
        gameTime: t,
      })
    }
    stats.flush(true)
    const reloaded = createRiderStats(env)
    const run = stats.getActiveRun()
    for (const [label, b] of [
      ['session', stats.getSessionStats()],
      ['lifetime', stats.getLifetimeStats()],
      ['reloaded', reloaded.getLifetimeStats()],
    ]) {
      assert(Math.abs(b.rideTimeS - 60) < 0.15, `${fps}fps ${label} rideTimeS=${b.rideTimeS}`)
      assert(Math.abs(b.airTimeS - 4.5) < 0.15, `${fps}fps ${label} airTimeS=${b.airTimeS}`)
      assert(Math.abs(b.distanceM - 657) < 0.5, `${fps}fps ${label} distanceM=${b.distanceM}`)
      assert(Math.abs(b.verticalDropM - 116) < 0.5, `${fps}fps ${label} verticalDropM=${b.verticalDropM}`)
      assert(Math.abs(b.switchDistanceM - 328.5) < 0.5, `${fps}fps ${label} switchDistanceM=${b.switchDistanceM}`)
      assert(Math.abs(b.powderDistanceM - 164.25) < 0.5, `${fps}fps ${label} powderDistanceM=${b.powderDistanceM}`)
      assert(Math.abs(b.sestriere.distanceM - 657) < 0.5, `${fps}fps ${label} sestriere.distanceM=${b.sestriere.distanceM}`)
      assert(Math.abs(b.sestriere.verticalDropM - 116) < 0.5, `${fps}fps ${label} sestriere.verticalDropM=${b.sestriere.verticalDropM}`)
    }
    assert(Math.abs(run.distanceM - 657) < 0.5, `${fps}fps activeRun.distanceM=${run.distanceM}`)
    assert(Math.abs(run.verticalDropM - 116) < 0.5, `${fps}fps activeRun.verticalDropM=${run.verticalDropM}`)
  }
})

test('Snowpark v2: snapshot() is sole trick counter with landing.jump ({name,size,distance,time,peak,speed,zone}) and events never double-count', () => {
  const env = mockStorage()
  const stats = createRiderStats(env)
  const buffer = createTelemetryReplayBuffer()
  const observer = createStatsObserver({ stats, replayBuffer: buffer })

  const landingJump1 = {
    name: 'Red kicker',
    size: 'M',
    distance: 18.6,
    time: 1.32, // airtime in seconds
    peak: 3.1,
    speed: 16.2,
    zone: 'landing',
  }

  // Baseline frame before landing
  observer.observe({
    p: [460, 578],
    mode: 'ride',
    time: 20.0,
    speed: 16.0,
    surface: 'groomed',
    pitch: 15,
    air: 0,
    switch: false,
    landing: null,
    score: 0,
    wipeout: null,
    height: 2058,
    hour: 10.5,
    route: 'Standard',
  })

  // Snowpark v2 events fire around the kicker jump
  observer.onParkJump({ id: 101, at: 20.08, park: 'Sestriere Snowpark', name: 'Red kicker', size: 'M', speed: 16.2, p: [460, 578] })
  observer.onParkLanding({ id: 101, at: 21.4, park: 'Sestriere Snowpark', caught: false, ...landingJump1 })
  observer.onParkTrick({
    id: 101,
    at: 21.5,
    park: 'Sestriere Snowpark',
    ...landingJump1,
    degrees: 360,
    grab: 1,
    flip: -1,
    save: false,
    switch: true,
    points: 780,
  })
  // Event listener alone must NOT count before snapshot() observes settled landing
  assert.equal(stats.getSessionStats().tricksLanded, 0)

  // Snapshot observer counts it exactly once, keeping replayTime = snap.time (not airtime!)
  observer.observe({
    p: [442, 563],
    mode: 'ride',
    time: 21.5,
    speed: 14.5,
    surface: 'groomed',
    pitch: 15,
    air: 0,
    switch: true,
    landing: {
      age: 0.11,
      points: 780,
      degrees: 360,
      grab: 1,
      flip: -1,
      save: false,
      caught: false,
      settled: true,
      jump: landingJump1,
    },
    score: 780,
    wipeout: null,
    height: 2052,
    hour: 10.5,
    route: 'Standard',
  })

  // Repeated onParkTrick or repeated settled frames must NOT double-count
  observer.onParkTrick({ id: 101, at: 21.5, park: 'Sestriere Snowpark', ...landingJump1, degrees: 360, grab: 1, flip: -1, save: false, switch: true, points: 780 })

  const s = stats.getSessionStats()
  assert.equal(s.tricksLanded, 1, 'vialattea:trick + snapshot never double-count')
  assert.equal(s.parkHits, 1)
  assert.equal(s.points, 780)
  assert.equal(s.longestJumpM, 18.6)
  assert.equal(s.longestAirS, 1.3)
  assert.equal(s.highestAirM, 3.1)
  assert.equal(s.sestriere.longestJumpM, 18.6)
  const landed = stats.getHistory({ scope: 'session', filter: 'park' })[0]
  assert.equal(landed.feature, 'Red kicker')
  assert.equal(landed.jumpSize, 'M')
  assert.equal(landed.jumpDistanceM, 18.6)
  assert.equal(landed.jumpZone, 'landing')
  assert.equal(landed.airTimeS, 1.3)
  assert.equal(landed.airHeightM, 3.1)
  assert.equal(landed.replayTime, 21.5, 'replayTime uses snap.time, not landing.jump.time airtime')
  assert.equal(landed.route, 'Sestriere Snowpark')

  // Caught kicker landing enriches wipeout entry with kicker metadata
  observer.onParkLanding({
    id: 103,
    at: 30.0,
    park: 'Sestriere Snowpark',
    caught: true,
    name: 'Black kicker',
    size: 'L',
    distance: 14.2,
    time: 1.1,
    peak: 2.5,
    speed: 15.0,
    zone: 'deck',
  })
  observer.observe({
    p: [370, 500],
    mode: 'ride',
    time: 30.05,
    speed: 8,
    surface: 'groomed',
    pitch: 14,
    air: 0,
    switch: false,
    landing: null,
    score: 780,
    wipeout: { kind: 'edge', age: 0.03, impact: 9.1 },
    height: 2032,
    hour: 10.5,
    route: 'Standard',
  })
  const wipeouts = stats.getHistory({ scope: 'session', filter: 'wipeout' })
  assert.equal(wipeouts.length, 1)
  assert.equal(wipeouts[0].feature, 'Black kicker')
  assert.equal(wipeouts[0].jumpSize, 'L')
  assert.equal(wipeouts[0].jumpDistanceM, 14.2)
  assert.equal(wipeouts[0].jumpZone, 'deck')
  assert.equal(wipeouts[0].airTimeS, 1.1)
  assert.equal(wipeouts[0].airHeightM, 2.5)
  assert.equal(buffer.getMarkers()[0].kind, 'highlight')
  assert(buffer.getMarkers()[0].label.includes('18.6 m'))
})
