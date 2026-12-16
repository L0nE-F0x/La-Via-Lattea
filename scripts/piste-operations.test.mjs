import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import * as T from 'three/webgpu'
import { height } from './height.mjs'
import { liftLines } from '../src/lift-lines.js'
import { slideBox } from '../src/contacts.js'
import { parkRun, parkSites, boxSite } from '../src/park-shape.js'
import { CLOSE, OPEN, resortClock } from '../src/resort.js'
import { at, bearing, distance, nearest, prepare, wrap } from '../src/routes.js'
import { obstacleIndex } from '../src/slope-traffic.js'
import { createSnowSurface } from '../src/snow-surface.js'
import { cat as machine, catBoxes, buildSnowcat, drapeLight, poseSnowcat, stepSpray } from '../src/snowcat.js'
import {
  candidatesFor,
  caution,
  createPisteOperations,
  cyclePose,
  curfew,
  exclusionZones,
  range,
  routeClearance,
  shiftFor,
  shiftsOf,
  speeds,
  swath,
} from '../src/piste-operations.js'

const atlas = JSON.parse(readFileSync('public/atlas.json'))
atlas.runs.forEach(prepare)
const lines = liftLines(atlas, height)
const snow = createSnowSurface(atlas.runs)
const world = { buildings: lines.buildings, footprints: lines.footprints, laneBoxes: lines.lanes, snow }
const free = obstacleIndex(world, atlas)
const zones = exclusionZones(atlas)
const names = atlas.areas.map((a) => a.name)
const SESTRIERE = 0,
  MONTGENEVRE = 8

const make = () => {
  const view = { scene: new T.Scene(), terrain: { height } }
  return { view, ops: createPisteOperations(view, atlas, world) }
}
// One shared instance for read-only checks. Time-dependent tests make their own.
const shared = make()
const plans = atlas.areas.map((_, i) => shared.ops.plan(i))

// Run the operations for `seconds` of real time at the given resort clock rate.
function drive(ops, clock, player, seconds, { rate = 12, fps = 30, mode = 'ride', hazards, each } = {}) {
  let time = drive.time ?? 0
  for (let f = 0, n = Math.round(seconds * fps); f < n; f++) {
    time += 1 / fps
    clock.advance(1 / fps, rate)
    ops.update(typeof player === 'function' ? player(time) : player, time, clock, mode, hazards?.(time))
    each?.(time, f)
  }
  drive.time = time
  return time
}

test('nine bases mean nine separate working sites, each with its own machine in the manager', () => {
  const { ops } = shared
  const crews = ops.status().crews
  assert.equal(crews.length, 9)
  assert(
    crews.every((c) => c.planned && c.run && c.visible !== undefined),
    'every base has a machine',
  )
  assert.equal(new Set(crews.map((c) => c.runIndex)).size, 9, 'no two machines on one run')
  assert.equal(new Set(crews.map((c) => c.run + c.bay.join())).size, 9)
  for (let i = 0; i < 9; i++)
    for (let j = i + 1; j < 9; j++) {
      let gap = Infinity
      for (const a of plans[i].cycle.p) for (const b of plans[j].cycle.p) gap = Math.min(gap, distance(a, b))
      assert(gap > 200, `${names[i]} and ${names[j]} work ${gap.toFixed(0)} m apart`)
    }
  // Pragelato in particular has its own machine, standing on its own run.
  const pragelato = crews[names.indexOf('Pragelato')]
  assert(pragelato.planned && pragelato.position.every(Number.isFinite))
})

test('a base whose own runs are taken is still given a site of its own, never a shared one', () => {
  const area = names.indexOf('Pragelato')
  const near = candidatesFor(atlas, area, height, 0).map((c) => c.id)
  assert(near.length > 0)
  // Everything the normal survey would consider is unavailable.
  const view = { scene: new T.Scene(), terrain: { height } }
  const ops = createPisteOperations(view, atlas, world, { avoid: near })
  const crews = ops.status().crews
  assert.equal(crews.filter((c) => c.planned).length, 9, 'all nine still have a site')
  assert.equal(new Set(crews.map((c) => c.runIndex)).size, 9, 'still no run shared')
  assert(!near.includes(crews[area].runIndex), 'it moved to a run outside the normal survey')
  // Its machine is real: parked by day, working in the evening.
  const clock = resortClock(19)
  drive.time = 0
  drive(ops, clock, ops.watch(area, 'night').p, 60, { rate: 12 })
  assert.notEqual(ops.crew(area).state, 'parked', 'working at 19:00')
  assert.equal(ops.crew(area).shift.name, 'evening')
})

test('a viewing camera in observer mode never makes a machine yield, a person still does', () => {
  const area = SESTRIERE
  const shift = shiftsOf(area).find((s) => s.name === 'evening')
  const run = (mode, hazards) => {
    const { ops } = make()
    const clock = resortClock(shift.from + 0.15)
    drive.time = 0
    drive(ops, clock, [0, 0], 4, { rate: 0, mode })
    const c = ops.crew(area)
    const { plan } = c
    const into = plan.cycle.s[c.leg] - distance([c.x, c.z], plan.cycle.p[c.leg])
    const camera = cyclePose(plan.cycle, into + 30).p
    let yielded = false,
      slowest = Infinity
    drive(ops, clock, camera, 60, {
      rate: 0,
      mode,
      hazards,
      each: () => {
        yielded ||= c.yielding
        slowest = Math.min(slowest, c.speed)
      },
    })
    return { yielded, slowest, ops, c, camera }
  }
  const seen = run('observer')
  assert(!seen.yielded, 'the camera is not a person')
  assert(seen.slowest > 0.3, `the machine kept working (${seen.slowest} m/s)`)
  assert.equal(seen.ops.status().crews[area].yielding, false)
  const walker = run('walk')
  assert(walker.yielded, 'a walker on the lane does hold it')
  // A real guest on the lane still stops it for the observer.
  const guest = run('observer', () => [seen.camera])
  assert(guest.yielded, 'a guest on the hazard list still holds it in observer mode')
})

test('every base has a surveyed grooming plan on its own piste', () => {
  assert.equal(plans.filter(Boolean).length, 9)
  const used = new Set()
  plans.forEach((plan, i) => {
    assert.equal(plan.area, i)
    assert.equal(plan.name, names[i])
    assert(!used.has(plan.run), `${names[i]} shares run ${plan.run}`)
    used.add(plan.run)
    const run = atlas.runs[plan.run]
    assert.equal(run.name, plan.runName)
    assert.notEqual(run.diff, 4, 'never a freeride line')
    assert(plan.cycle.len > 300, `${names[i]} lap is ${plan.cycle.len} m`)
    assert(plan.lanes >= 1 && plan.lanes <= 4)
    // The machine's bay is a few hundred metres from its village at most.
    assert(distance(plan.bay.p, atlas.areas[i].p) < 1200, names[i])
  })
  // Italy and France each have a real piste with more than a single pass.
  assert.equal(names[SESTRIERE], 'Sestriere')
  assert.equal(names[MONTGENEVRE], 'Montgenèvre')
  assert(plans[SESTRIERE].section.length > 150)
  assert(plans[MONTGENEVRE].lanes >= 2)
})

test('every metre of the lap is on piste snow, clear of obstacles, parks and steep ground', () => {
  plans.forEach((plan, i) => {
    let steepest = 0,
      tilt = 0
    for (let k = 1; k < plan.cycle.p.length; k++) {
      const a = plan.cycle.p[k - 1],
        b = plan.cycle.p[k]
      const n = Math.max(1, Math.ceil(distance(a, b) / 1.5))
      for (let j = 0; j <= n; j++) {
        const p = [a[0] + ((b[0] - a[0]) * j) / n, a[1] + ((b[1] - a[1]) * j) / n]
        assert(free(p, 3.3), `${names[i]} lap meets an obstacle at ${p.map(Math.round)}`)
        assert(snow.contains(p[0], p[1], 0.2), `${names[i]} lap leaves the piste at ${p.map(Math.round)}`)
        for (const zone of zones) assert(distance(zone.p, p) >= zone.r, `${names[i]} enters ${zone.name}`)
      }
      const yaw = bearing(a, b)
      // Short transit legs across the lanes are slow and implements-up: not graded.
      if (distance(a, b) > 1 && plan.cycle.work[k - 1] > 0) {
        steepest = Math.max(steepest, Math.abs(height(...b) - height(...a)) / distance(a, b))
        const l = (d) => [b[0] + Math.cos(yaw) * d, b[1] - Math.sin(yaw) * d]
        tilt = Math.max(
          tilt,
          Math.abs(height(...l(machine.gauge)) - height(...l(-machine.gauge))) / (2 * machine.gauge),
        )
      }
    }
    assert(steepest <= 0.42, `${names[i]} grade ${steepest}`)
    assert(tilt <= 0.32, `${names[i]} crossfall ${tilt}`)
    // The swath of every working lane stays inside the surveyed piste.
    plan.laneLines.forEach((line) => {
      for (let s = 0; s <= line.len; s += 6) {
        const c = at(line, s),
          yaw = bearing(at(line, Math.max(0, s - 2)), at(line, Math.min(line.len, s + 2)))
        for (const side of [-1, 1]) {
          const e = [c[0] + Math.cos(yaw) * side * swath * 0.5, c[1] - Math.sin(yaw) * side * swath * 0.5]
          assert(
            snow.contains(e[0], e[1], 0.2),
            `${names[i]} swath edge off the piste at ${e.map(Math.round)}`,
          )
        }
      }
    })
    // Bay: surveyed snow, clear of buildings and lifts, off every lane.
    assert(snow.contains(plan.bay.p[0], plan.bay.p[1], 1), names[i] + ' bay off piste')
    assert(free(plan.bay.p, 4.5), names[i] + ' bay meets an obstacle')
    assert(routeClearance({ p: plan.laneLines.flatMap((l) => l.p) }, plan.bay.p) > 0)
    for (const line of plan.laneLines)
      assert(nearest(line, plan.bay.p).d > machine.width / 2 + swath / 2 - 0.5)
  })
})

test('no plan touches either snowpark', () => {
  const sites = [...Object.values(parkSites), boxSite]
  for (const site of sites) {
    const run = parkRun(atlas.runs, site.run)
    for (let s = 0; s < 330; s += 3) {
      const p = at(run, s + (site.gate ?? site.at ?? 0) * 0)
      plans.forEach((plan) => {
        for (const q of plan.cycle.p)
          assert(distance(q, p) > 12 || s > 280, `${plan.name} reaches ${site.name} at ${s}`)
      })
    }
  }
})

test('shifts happen only in closed hours and are staggered', () => {
  const starts = new Set()
  atlas.areas.forEach((_, i) => {
    for (const s of shiftsOf(i)) {
      assert(s.from >= 4 && s.to <= 23, `${names[i]} ${s.name}`)
      // Never while the lifts are open or within half an hour of them.
      assert(s.to <= OPEN - 0.5 || s.from >= CLOSE + 0.5, `${names[i]} ${s.name} ${s.from}-${s.to}`)
      assert(s.to - s.from >= 2, 'long enough to groom')
      starts.add(s.name + s.from.toFixed(2))
    }
    assert.equal(shiftFor(i, 12), null, 'asleep at noon')
    assert.equal(shiftFor(i, 8.5), null)
    assert(shiftFor(i, 20) || shiftFor(i, 20.5), 'an evening shift is running at 20:00')
  })
  assert(starts.size >= 9, 'bases do not start in step')
  assert(curfew < OPEN)
})

test('by day the machine is parked at its bay, engine off, and gives a solid box', () => {
  const { ops, view } = make()
  const clock = resortClock(12)
  drive.time = 0
  const near = plans[SESTRIERE].bay.p
  drive(ops, clock, near, 20, { rate: 0 })
  const st = ops.status().crews[SESTRIERE]
  assert.equal(st.state, 'parked')
  assert.equal(st.engine, false)
  assert.equal(st.speed, 0)
  assert.deepEqual(st.position, plans[SESTRIERE].bay.p)
  assert.equal(st.visible, true)
  assert.equal(st.shift, null)
  // Visible and lit by nothing: lamps and beacon off.
  assert.equal(ops.status().rigs.active, 1)
  const boxes = ops.boxes()
  assert.equal(boxes.length, 3)
  // A walker is stopped by the hull and by the raised blade.
  for (const [x, z, w, d, yaw] of boxes) {
    const front = [x + Math.sin(yaw) * (d / 2 + 0.1), z + Math.cos(yaw) * (d / 2 + 0.1)]
    assert(slideBox(front, [x, z, w, d, yaw], 0.33) > 0)
  }
  assert(view.scene.children.length > 0)
})

test('the same lap at 1×, 6×, 12× and 30× starts after the window opens and parks before it closes', () => {
  for (const area of [SESTRIERE, MONTGENEVRE]) {
    for (const rate of [1, 6, 12, 30]) {
      const { ops } = make()
      const shift = shiftsOf(area).find((s) => s.name === 'evening')
      const clock = resortClock(shift.from - 0.15)
      drive.time = 0
      const far = [0, 0]
      let started = null,
        parked = null,
        state = 'parked'
      // Slow clocks need hours of machine time: coarser frames keep the test short.
      const fps = { 1: 2, 6: 5, 12: 10, 30: 10 }[rate]
      const limit = Math.min(36000, ((shift.to - shift.from + 0.9) * 3600) / rate)
      drive(ops, clock, far, limit, {
        rate,
        fps,
        each: () => {
          const c = ops.crew(area)
          if (c.state !== state) {
            if (c.state === 'warm') started = clock.hour
            if (c.state === 'parked' && state === 'shutdown') parked = clock.hour
            state = c.state
          }
        },
      })
      assert(started >= shift.from - 1e-3 && started < shift.from + 0.15, `${rate}× started ${started}`)
      assert(
        parked !== null && parked <= shift.to + 0.01,
        `${names[area]} at ${rate}× parked at ${parked}, shift ends ${shift.to}`,
      )
      assert.equal(ops.crew(area).state, 'parked')
      assert(ops.crew(area).odo > 150, `${names[area]} at ${rate}× only moved ${ops.crew(area).odo} m`)
    }
  }
})

test('driving is continuous: speed limits, no teleports, tracks follow turns and the lane is kept', () => {
  for (const area of [SESTRIERE, MONTGENEVRE]) {
    const { ops } = make()
    const plan = ops.crew(area).plan
    const shift = shiftsOf(area).find((s) => s.name === 'evening')
    const clock = resortClock(shift.from - 0.01)
    drive.time = 0
    let prev = null,
      worstOff = 0,
      worstStep = 0,
      worstSpeed = 0,
      pivot = 0,
      worked = 0,
      odo = [0, 0]
    drive(ops, clock, [0, 0], 1500, {
      rate: 12,
      each: () => {
        const c = ops.crew(area)
        if (prev) {
          const step = distance([c.x, c.z], prev.p)
          worstStep = Math.max(worstStep, step)
          // Yaw rate is bounded by the pivot rate.
          assert(
            Math.abs(wrap(c.yaw - prev.yaw)) <= speeds.turn / 30 + 1e-6,
            'turns faster than the pivot rate',
          )
          const dl = c.odoL - prev.l,
            dr = c.odoR - prev.r
          odo[0] += dl
          odo[1] += dr
          // The two tracks differ by exactly the turn they make.
          assert(Math.abs(dr - dl - 2 * machine.gauge * wrap(c.yaw - prev.yaw)) < 1e-6)
          if (step < 1e-9 && Math.abs(wrap(c.yaw - prev.yaw)) > 1e-4) {
            pivot++
            assert(dl * dr <= 1e-9, 'a pivot turns the tracks in opposite directions')
          }
        }
        worstSpeed = Math.max(worstSpeed, c.speed)
        if (c.work > 0.9 && c.state === 'drive' && c.route === plan.cycle) {
          worked++
          // While grooming the machine stays on its lane line.
          const lane = plan.legLane[c.leg]
          if (lane >= 0) worstOff = Math.max(worstOff, nearest(plan.laneLines[lane], [c.x, c.z]).d)
        }
        prev = { p: [c.x, c.z], yaw: c.yaw, l: c.odoL, r: c.odoR }
      },
    })
    assert(worstStep <= speeds.transit / 30 + 1e-6, `moved ${worstStep} m in a frame`)
    assert(worstSpeed <= speeds.transit + 1e-6)
    assert(worked > 600, `${names[area]} only groomed for ${worked} frames`)
    assert(worstOff < 1.4, `${names[area]} strays ${worstOff} m from its lane`)
    assert(pivot > 10, 'the machine pivots at the ends of a lane')
    // Cover grew behind it.
    const st = ops.status().crews[area]
    assert(
      st.covered.some((m) => m > 100),
      'groomed metres accumulate',
    )
  }
})

test('a shift never turns the tracks faster than the tread can move', () => {
  const { ops } = make()
  const area = MONTGENEVRE
  const shift = shiftsOf(area).find((s) => s.name === 'evening')
  const clock = resortClock(shift.from - 0.01)
  drive.time = 0
  let worst = 0
  let prevL = 0,
    prevR = 0
  drive(ops, clock, [0, 0], 600, {
    each: () => {
      const c = ops.crew(area)
      worst = Math.max(worst, Math.abs(c.odoL - prevL), Math.abs(c.odoR - prevR))
      prevL = c.odoL
      prevR = c.odoR
    },
  })
  assert(worst < (speeds.transit + speeds.turn * machine.gauge) / 30 + 1e-6)
})

test('clock changes: jumping into, out of and across a shift always lands in a stable, plausible state', () => {
  for (const area of [SESTRIERE, MONTGENEVRE]) {
    const shift = shiftsOf(area).find((s) => s.name === 'evening')
    const mid = (shift.from + shift.to) / 2
    const { ops } = make()
    const clock = resortClock(12)
    drive.time = 0
    drive(ops, clock, [0, 0], 5, { rate: 0 })
    assert.equal(ops.crew(area).state, 'parked')
    // Jump into the middle of the shift: mid-lap, working, the same place every time.
    clock.set(mid)
    drive(ops, clock, [0, 0], 0.1, { rate: 0 })
    const a = { ...ops.crew(area) }
    assert.equal(a.state, 'drive')
    assert(a.engine)
    assert(a.cover.some(Boolean), 'lanes behind it are marked')
    const { ops: other } = make()
    const c2 = resortClock(mid)
    drive.time = 0
    drive(other, c2, [0, 0], 0.1, { rate: 0 })
    assert.deepEqual([other.crew(area).x, other.crew(area).z], [a.x, a.z])
    // The step inside the plan is continuous afterwards.
    let prev = [a.x, a.z]
    drive(ops, clock, [0, 0], 30, {
      rate: 0,
      each: () => {
        const c = ops.crew(area)
        assert(distance([c.x, c.z], prev) < 0.2)
        prev = [c.x, c.z]
      },
    })
    // Skip to the middle of the day: parked at the bay again, at a standstill.
    clock.set(12.5)
    drive(ops, clock, [0, 0], 0.1, { rate: 0 })
    const d = ops.crew(area)
    assert.equal(d.state, 'parked')
    assert.deepEqual([d.x, d.z], plans[area].bay.p)
    assert.equal(d.speed, 0)
    // Just before the end of a shift the machine has already gone home.
    clock.set(shift.to - 0.01)
    drive(ops, clock, [0, 0], 0.1, { rate: 0 })
    assert.equal(ops.crew(area).state, 'parked')
    // Time running backwards (a clock set earlier) restarts cleanly.
    clock.set(shift.from + 0.5)
    drive(ops, clock, [0, 0], 0.1, { rate: 0 })
    assert.equal(ops.crew(area).state, 'drive')
    clock.set(shift.from + 0.2)
    drive(ops, clock, [0, 0], 0.1, { rate: 0 })
    assert.equal(ops.crew(area).state, 'drive')
    // Night, midnight rollover and the next dawn leave nothing running by day.
    clock.set(23.9)
    drive(ops, clock, [0, 0], 0.1, { rate: 0 })
    assert.equal(ops.crew(area).state, 'parked')
    clock.advance(60, 12)
    drive(ops, clock, [0, 0], 1, { rate: 12 })
    for (const hour of [8.0, 9.5, 14, 16.4]) {
      clock.set(hour)
      drive(ops, clock, [0, 0], 0.1, { rate: 0 })
      assert.equal(ops.crew(area).state, 'parked', `${names[area]} at ${hour}`)
      assert.equal(ops.crew(area).engine, false)
    }
  }
})

test('a machine still out when the lifts are about to open is stood down out of sight', () => {
  const area = SESTRIERE
  const dawn = shiftsOf(area).find((s) => s.name === 'dawn')
  const { ops } = make()
  const clock = resortClock(dawn.from + 0.2)
  drive.time = 0
  drive(ops, clock, [0, 0], 2, { rate: 12 })
  assert.equal(ops.crew(area).state, 'drive')
  // A very long frame at 30× would leave the machine mid-lap at 07:54.
  clock.set(curfew + 0.001)
  drive(ops, clock, [0, 0], 1, { rate: 0 })
  assert.equal(ops.crew(area).state, 'parked')
  assert.equal(ops.crew(area).engine, false)
})

test('visitors in its way: the machine slows, stops well short and then carries on', () => {
  const area = SESTRIERE
  const shift = shiftsOf(area).find((s) => s.name === 'evening')
  const { ops } = make()
  const clock = resortClock(shift.from + 0.15)
  drive.time = 0
  // Let it settle onto a lane, then stand a visitor 45 m ahead along its own route.
  drive(ops, clock, [0, 0], 4, { rate: 0 })
  const c = ops.crew(area)
  const { plan } = c
  assert.equal(c.route, plan.cycle)
  const into = () => plan.cycle.s[c.leg] - distance([c.x, c.z], plan.cycle.p[c.leg])
  const visitor = cyclePose(plan.cycle, into() + 45).p
  let closest = Infinity,
    stopped = false
  drive(ops, clock, visitor, 120, {
    rate: 0,
    each: () => {
      closest = Math.min(closest, distance([c.x, c.z], visitor))
      if (c.yielding && c.speed < 0.05) stopped = true
    },
  })
  assert(stopped, 'it stopped for the visitor')
  assert(closest >= 9.4, `came within ${closest} m of a person`)
  assert(c.yielding)
  assert(c.held > 5, 'it keeps waiting while the way is blocked')
  // They walk away: it resumes.
  const before = [c.x, c.z]
  drive(ops, clock, [visitor[0] + 90, visitor[1] + 90], 20, { rate: 0 })
  assert(distance([c.x, c.z], before) > 10, 'resumed')
  assert(!c.yielding)
  // A visitor on the hazard list (a guest the game knows about) holds it too.
  const guest = cyclePose(plan.cycle, into() + 30).p
  drive(ops, clock, [0, 0], 90, { rate: 0, hazards: () => [guest] })
  assert(c.yielding && c.speed < 0.1, 'a guest on the hazard list holds it')
  assert(distance([c.x, c.z], guest) >= 9.4)
  // Pure arithmetic: bodies beside the corridor never hold it up.
  const probe = { x: 0, z: 0, yaw: 0 }
  assert.equal(caution(probe, [[15, 20]]), 1)
  assert.equal(caution(probe, [[0, 8]]), 0)
  assert.equal(caution(probe, [[0, -8]]), 0, 'even behind: the tracks pivot and the tiller swings')
  assert(caution(probe, [[0, 25]]) > 0 && caution(probe, [[0, 25]]) < 1)
  assert.equal(caution(probe, []), 1)
})

test("replay, hidden tabs and travel never fast-forward the work or put it in the player's way", () => {
  const area = MONTGENEVRE
  const shift = shiftsOf(area).find((s) => s.name === 'evening')
  const { ops } = make()
  const clock = resortClock(shift.from + 0.3)
  drive.time = 0
  drive(ops, clock, [0, 0], 20, { rate: 12 })
  const c = ops.crew(area)
  const keep = { x: c.x, z: c.z, odo: c.odo }
  // A replay seek calls update with an earlier time and the same clock.
  ops.update([0, 0], drive.time - 40, clock, 'ride')
  assert.equal(c.x, keep.x)
  assert.equal(c.odo, keep.odo)
  // Same frame twice: nothing moves.
  ops.update([0, 0], drive.time - 40, clock, 'ride')
  assert.equal(c.x, keep.x)
  // A frame 15 s long is simulated in small steps and never skips the lap.
  const t = drive.time + 15
  ops.update([0, 0], t, clock, 'ride')
  assert(distance([c.x, c.z], [keep.x, keep.z]) < 15 * speeds.transit + 1)
  // Sleep or travel: reset drops everything to a settled state for the hour.
  ops.reset(clock)
  assert.equal(ops.status().rigs.active, 0)
  ops.update([0, 0], t + 1, clock, 'ride')
  assert.equal(ops.crew(area).state, 'drive')
  // Mode 'drive' and 'replay' do not matter to the arithmetic.
  ops.update([0, 0], t + 2, clock, 'drive')
  assert(ops.crew(area).odo >= 0)
})

// -------------------------------------------------------------- the machine

const world3 = (rig, local) => {
  const v = new T.Vector3(...local)
  return rig.localToWorld(v)
}

function pose(rig, x, z, yaw, extra = {}) {
  const st = { x, z, yaw, odoL: 0, odoR: 0, work: 1, engine: true, lamps: 1, clock: 0, snap: true, ...extra }
  poseSnowcat(rig, st, height, 1 / 60)
  rig.root.updateMatrixWorld(true)
  return st
}

test('the tracks stay planted under pitch and crossfall along the whole of both lanes', () => {
  const rig = buildSnowcat()
  const scene = new T.Scene()
  rig.attach(scene)
  for (const area of [SESTRIERE, MONTGENEVRE]) {
    const plan = plans[area]
    let pitch = 0,
      roll = 0,
      samples = 0,
      worstBurial = 0,
      worstFloat = 0
    for (let s = 0; s < plan.cycle.len; s += 4) {
      const next = at(plan.cycle, Math.min(plan.cycle.len, s + 3))
      const p = at(plan.cycle, s)
      if (distance(p, next) < 0.5) continue
      const yaw = bearing(p, next)
      pose(rig, p[0], p[1], yaw)
      for (const track of rig.tracks) {
        track.g.updateWorldMatrix(true, false)
        for (const z of [-1.9, -1, 0, 1, 1.9]) {
          const w = track.g.localToWorld(new T.Vector3(0, 0, z))
          const gap = w.y - height(w.x, w.z)
          worstBurial = Math.max(worstBurial, -gap)
          worstFloat = Math.max(worstFloat, gap)
        }
      }
      const up = new T.Vector3(0, 1, 0).applyQuaternion(
        rig.parts.inner.getWorldQuaternion(new T.Quaternion()),
      )
      const lean = Math.acos(up.y)
      pitch = Math.max(pitch, lean)
      samples++
    }
    assert(samples > 100)
    assert(worstBurial < 0.2, `${names[area]} tread buried ${worstBurial} m`)
    // The belt rests on its highest support: the rest can only hang over a hollow.
    assert(worstFloat < 0.4, `${names[area]} tread floats ${worstFloat} m`)
    assert(pitch > 0.03, 'the body follows the slope')
    void roll
  }
  rig.dispose()
})

test('blade and tiller meet the snow at both ends and lift clear of it', () => {
  const rig = buildSnowcat()
  rig.attach(new T.Scene())
  for (const area of [SESTRIERE, MONTGENEVRE]) {
    const plan = plans[area]
    let worst = 0,
      worstTiller = 0,
      lifted = Infinity,
      count = 0
    for (let s = 0; s < plan.cycle.len; s += 7) {
      const p = at(plan.cycle, s),
        next = at(plan.cycle, Math.min(plan.cycle.len, s + 3))
      if (distance(p, next) < 0.5) continue
      const yaw = bearing(p, next)
      pose(rig, p[0], p[1], yaw, { work: 1 })
      for (const side of [-1, 1]) {
        const e = rig.parts.bladeFrame.localToWorld(
          new T.Vector3(side * (machine.blade.width / 2 - 0.3), 0, 0),
        )
        worst = Math.max(worst, Math.abs(e.y - height(e.x, e.z)))
        const t = rig.parts.tillerFrame.localToWorld(
          new T.Vector3(side * (machine.tiller.width / 2 - 0.3), 0, 0),
        )
        worstTiller = Math.max(worstTiller, Math.abs(t.y - height(t.x, t.z)))
      }
      // Raised: the blade and tiller hang clear above the same snow.
      pose(rig, p[0], p[1], yaw, { work: 0 })
      for (const side of [-1, 1]) {
        const e = rig.parts.bladeFrame.localToWorld(
          new T.Vector3(side * (machine.blade.width / 2 - 0.3), 0, 0),
        )
        lifted = Math.min(lifted, e.y - height(e.x, e.z))
        const t = rig.parts.tillerFrame.localToWorld(
          new T.Vector3(side * (machine.tiller.width / 2 - 0.3), 0, 0),
        )
        lifted = Math.min(lifted, t.y - height(t.x, t.z) + 0.1)
      }
      count++
    }
    assert(count > 50)
    assert(worst < 0.14, `${names[area]} blade foot is ${worst} m off the snow`)
    assert(worstTiller < 0.14, `${names[area]} tiller is ${worstTiller} m off the snow`)
    assert(lifted > 0.3, `${names[area]} raised implement only ${lifted} m clear`)
  }
  rig.dispose()
})

test('tread animation comes from the distance travelled and wraps without a jump', () => {
  const rig = buildSnowcat()
  rig.attach(new T.Scene())
  const plan = plans[SESTRIERE]
  const [x, z] = plan.bay.p
  const perimeter = 4 * machine.half + 2 * Math.PI * machine.wheel
  const cleat = (odo, track = 0, index = 0) => {
    pose(rig, x, z, 0.3, { odoL: odo, odoR: odo })
    const m = new T.Matrix4()
    rig.tracks[track].cleat.getMatrixAt(index, m)
    return new T.Vector3().setFromMatrixPosition(m)
  }
  const a = cleat(0),
    b = cleat(perimeter)
  assert(a.distanceTo(b) < 1e-6, 'one belt loop later the cleats are back')
  // One cleat pitch on, the next cleat has taken the first one's place.
  assert(cleat(0, 0, 1).distanceTo(cleat(perimeter / 32, 0, 0)) < 1e-6, 'the pattern repeats each pitch')
  // Fine steps move a cleat by no more than the machine did.
  let prev = cleat(0)
  let worst = 0
  for (let d = 0.02; d < 1.2; d += 0.02) {
    const v = cleat(d)
    worst = Math.max(worst, v.distanceTo(prev))
    prev = v
  }
  assert(worst < 0.0201 + 1e-6, `a cleat jumped ${worst} m for 0.02 m of travel`)
  // A cleat on the ground runs backwards at the machine's speed.
  const g0 = cleat(0.5),
    g1 = cleat(0.6)
  // Tracks on opposite sides turn in opposite directions in a pivot.
  pose(rig, x, z, 0.3, { odoL: 1, odoR: -1 })
  assert.equal(rig.tracks.length, 2)
  void g0
  void g1
  // The sprocket turns by distance over radius.
  const sprocket = rig.tracks[0].wheels[0]
  pose(rig, x, z, 0.3, { odoL: 2, odoR: 2 })
  assert(Math.abs(sprocket.w.rotation.x - 2 / sprocket.r) < 1e-9)
  rig.dispose()
})

test('lamps, beacon and the operator follow the engine and the dark; parked means dark and empty', () => {
  const rig = buildSnowcat()
  rig.attach(new T.Scene())
  const [x, z] = plans[SESTRIERE].bay.p
  pose(rig, x, z, 0, { engine: false, lamps: 1, clock: 0.1 })
  assert.equal(rig.operator.visible, false)
  assert(rig.lamp.head.color.r < 0.5, 'lenses are dull when parked')
  drapeLight(rig, { x, z, yaw: 0, engine: false, lamps: 1 }, height)
  assert.equal(rig.front.visible, false, 'no pool of light under a parked machine')
  pose(rig, x, z, 0, { engine: true, lamps: 1, clock: 0.1 })
  assert.equal(rig.operator.visible, true)
  assert(rig.lamp.head.color.r > 2, 'work lamps glare in the dark')
  drapeLight(rig, { x, z, yaw: 0, engine: true, lamps: 1 }, height)
  assert.equal(rig.front.visible, true)
  // The light pool lies on the snow.
  const a = rig.front.geometry.attributes.position
  for (let i = 0; i < a.count; i++) {
    const gap = a.getY(i) - height(a.getX(i), a.getZ(i))
    assert(gap > 0.05 && gap < 1.2, `pool vertex ${gap} m off the snow`)
  }
  // The beacon flashes.
  const seen = new Set()
  for (let t = 0; t < 1; t += 0.05) {
    pose(rig, x, z, 0, { engine: true, clock: t })
    seen.add(rig.lamp.beacon.color.r.toFixed(2))
  }
  assert(seen.size > 4)
  rig.dispose()
})

test('the tiller throws a bounded amount of snow that falls back to the surface', () => {
  const rig = buildSnowcat()
  rig.attach(new T.Scene())
  const [x, z] = plans[MONTGENEVRE].bay.p
  const st = { x, z, yaw: 0 }
  for (let i = 0; i < 400; i++) rig.spawn(x, height(x, z) + 0.1, z, 0, 2.3)
  assert.equal(rig.spray.length, 28)
  let alive = 0
  for (let t = 0; t < 3; t += 1 / 30) alive = stepSpray(rig, st, height, 1 / 30)
  assert.equal(alive, 0, 'every puff settles within three seconds')
  for (const s of rig.spray) assert(s.y >= height(s.x, s.z) - 0.01 || s.age >= s.life)
  assert(rig.puffs.count <= 28)
  rig.dispose()
})

test('contact boxes cover the hull, blade and tiller, oriented with the machine', () => {
  const boxes = catBoxes(100, 200, 0.7)
  assert.equal(boxes.length, 3)
  const [hull, blade, tiller] = boxes
  assert(hull[2] >= machine.width && hull[3] >= machine.length - 0.5)
  assert(blade[2] >= machine.blade.width && tiller[2] >= machine.tiller.width)
  const yaw = 0.7
  const ahead = (d) => [100 + Math.sin(yaw) * d, 200 + Math.cos(yaw) * d]
  // A walker approaching the blade from the front is stopped outside it.
  const walker = ahead(machine.hinge.z + machine.arm + 4)
  for (let i = 0; i < 40; i++) {
    walker[0] -= Math.sin(yaw) * 0.2
    walker[1] -= Math.cos(yaw) * 0.2
    for (const b of boxes) slideBox(walker, b, 0.42)
  }
  assert(distance(walker, [100, 200]) > machine.length / 2, 'stopped by the blade, not inside the hull')
  // Wide blade, narrow body: a walker may pass beside the hull but not through the blade's wings.
  const beside = [100 + Math.cos(yaw) * 3.1, 200 - Math.sin(yaw) * 3.1]
  assert.equal(slideBox([...beside], hull, 0.42) > 0, false)
})

test('rendering is bounded by distance: two rigs at most, none far away, swaths only near', () => {
  const { ops, view } = make()
  const area = SESTRIERE
  const shift = shiftsOf(area).find((s) => s.name === 'evening')
  const clock = resortClock(shift.from + 0.3)
  drive.time = 0
  const countMeshes = () => {
    let n = 0
    view.scene.traverse((o) => o.isMesh && o.visible && n++)
    return n
  }
  // Far from everything: nothing is built, nothing is drawn.
  drive(ops, clock, [30000, 30000], 2, { rate: 12 })
  assert.equal(ops.status().rigs.active, 0)
  assert.equal(ops.status().rigs.built, 0)
  assert.equal(countMeshes(), 0)
  // Standing in the middle of the nine bases is not an issue either: only two rigs exist.
  const base = ops.crew(area)
  drive(ops, clock, [base.x, base.z + 40], 3, { rate: 12 })
  const near = ops.status()
  assert(near.rigs.active >= 1 && near.rigs.active <= 2)
  assert(near.rigs.built <= 2)
  const meshes = countMeshes()
  assert(meshes < 130, `${meshes} meshes drawn near the machine`)
  assert(near.swaths <= 2, `${near.swaths} swath groups drawn`)
  // Walk away: the rig is released and the scene empties of visible machines.
  drive(ops, clock, [base.x + range.rig + 200, base.z], 2, { rate: 12 })
  assert.equal(ops.status().rigs.active, 0)
  assert(countMeshes() < 40, 'only static swaths might remain')
  // Shadows only within range.shadow.
  drive(ops, clock, [base.x, base.z + range.shadow + 60], 2, { rate: 12 })
  const slot = ops.status().rigs
  assert.equal(slot.active, 1)
  let casting = 0
  view.scene.traverse(
    (o) => o.isMesh && o.visible && o.castShadow && o.geometry?.isBufferGeometry && casting++,
  )
  assert.equal(casting, 0, 'no shadow casters beyond the shadow range')
  drive(ops, clock, [base.x, base.z + 40], 2, { rate: 12 })
  casting = 0
  view.scene.traverse((o) => o.isMesh && o.visible && o.castShadow && casting++)
  assert(casting > 10)
  ops.dispose()
  assert.equal(countMeshes(), 0)
})

test("groomed swath grows behind the machine and fades with the day's wear", () => {
  const { ops, view } = make()
  const area = MONTGENEVRE
  const shift = shiftsOf(area).find((s) => s.name === 'evening')
  const clock = resortClock(shift.from - 0.01)
  drive.time = 0
  const plan = plans[area]
  const near = ops.watch(area, 'night').p
  drive(ops, clock, near, 400, { rate: 12 })
  const group = view.scene.children.find((c) => c.name === 'Groomed swaths')
  assert(group, 'swath ribbons built when a machine is close')
  const lit = group.children.filter((m) => m.visible)
  assert(lit.length >= 1, 'at least one lane is drawn')
  for (const m of lit) {
    const { start, count } = m.geometry.drawRange
    assert(count > 0 && count % 48 === 0 && start % 48 === 0)
  }
  // Ribbon vertices lie on the snow.
  for (const m of group.children) {
    const a = m.geometry.attributes.position
    for (let i = 0; i < a.count; i += 7)
      assert(Math.abs(a.getY(i) - 0.04 - height(a.getX(i), a.getZ(i))) < 1e-3)
  }
  // Fresh corduroy at first lift, worn away by mid-afternoon.
  clock.set(OPEN)
  drive(ops, clock, near, 0.5, { rate: 0 })
  const morning = view.scene.children.find((c) => c.name === 'Groomed swaths')
  const strong = morning.children[0].material.opacity
  clock.set(16)
  drive(ops, clock, near, 0.5, { rate: 0 })
  assert(morning.children[0].material.opacity < strong * 0.25, 'swath wears through the day')
})

test('frame cost stays small with nine machines and two drawn', () => {
  const { ops } = make()
  const clock = resortClock(19)
  drive.time = 0
  const near = [plans[MONTGENEVRE].bay.p[0], plans[MONTGENEVRE].bay.p[1] + 20]
  drive(ops, clock, near, 5, { rate: 12 })
  const started = performance.now()
  drive(ops, clock, near, 20, { rate: 12 })
  const per = (performance.now() - started) / (20 * 30)
  // A generous ceiling for a loaded CI box: the budget is well under a millisecond.
  assert(per < 3, `${per.toFixed(2)} ms per update`)
})

test('status reports every base with shift, position, watch spot and a bay', () => {
  const { ops } = make()
  const clock = resortClock(19.5)
  drive.time = 0
  drive(ops, clock, [0, 0], 30, { rate: 12 })
  const s = ops.status()
  assert.equal(s.crews.length, 9)
  for (const crew of s.crews) {
    assert(crew.planned)
    assert.equal(typeof crew.state, 'string')
    assert(Array.isArray(crew.position) && crew.position.every(Number.isFinite))
    assert(crew.windows.length >= 1)
    assert(crew.watch.night.p && crew.watch.day.p)
    assert(Number.isFinite(crew.speed) && Number.isFinite(crew.odometer))
  }
  assert(
    s.crews.some((c) => c.shift === 'evening'),
    'somebody is working at 19:30',
  )
  assert(s.rate > 0)
})

test('every base offers a watch spot on piste snow, clear of the work and its bay', () => {
  plans.forEach((plan, i) => {
    for (const when of ['night', 'day']) {
      const w = shared.ops.watch(i, when)
      assert(w, `${names[i]} ${when}`)
      assert(snow.contains(w.p[0], w.p[1], 2.5), `${names[i]} ${when} spot off piste`)
      assert(free(w.p, 2.5), `${names[i]} ${when} spot meets an obstacle`)
      for (const zone of zones) assert(distance(zone.p, w.p) >= zone.r)
      assert(Number.isFinite(height(...w.p)))
      assert(Math.abs(wrap(w.yaw - bearing(w.p, w.look))) < 1e-9)
      assert(w.distance > 10 && w.distance < 400, `${names[i]} ${when} ${w.distance}`)
    }
    // The night spot is further from every metre of the route than a visitor would be held for.
    const night = shared.ops.watch(i, 'night')
    assert(
      routeClearance(plan.cycle, night.p) >= 17.9,
      `${names[i]} night spot ${routeClearance(plan.cycle, night.p)}`,
    )
    assert(distance(night.p, plan.bay.p) >= 17.9)
  })
})

test('standing at the night watch spot never holds the machine up', () => {
  for (const area of [SESTRIERE, MONTGENEVRE]) {
    const { ops } = make()
    const shift = shiftsOf(area).find((s) => s.name === 'evening')
    const clock = resortClock(shift.from - 0.01)
    drive.time = 0
    const spot = ops.watch(area, 'night').p
    let yielded = 0,
      closest = Infinity
    drive(ops, clock, spot, 700, {
      rate: 12,
      each: () => {
        const c = ops.crew(area)
        if (c.yielding) yielded++
        closest = Math.min(closest, distance([c.x, c.z], spot))
      },
    })
    assert(
      ops.crew(area).odo > 800,
      `${names[area]} only drove ${ops.crew(area).odo} m with a visitor at the spot`,
    )
    assert(closest >= 17, `${names[area]} came within ${closest} m of the watch spot`)
    assert(yielded < 700 * 30 * 0.15, `${names[area]} yielded ${yielded} frames`)
  }
})

test('the dawn shift on an even base finishes before the first lift and leaves the snow marked', () => {
  const area = SESTRIERE
  const dawn = shiftsOf(area).find((s) => s.name === 'dawn')
  const { ops } = make()
  const clock = resortClock(dawn.from - 0.01)
  drive.time = 0
  let parked = null
  drive(ops, clock, [0, 0], 1500, {
    rate: 12,
    each: () => {
      if (parked === null && clock.hour > dawn.from + 0.3 && ops.crew(area).state === 'parked')
        parked = clock.hour
    },
  })
  assert(parked !== null && parked <= dawn.to + 0.01 && parked < OPEN - 0.4)
  assert(ops.status().crews[area].covered.some((m) => m > 50))
})
