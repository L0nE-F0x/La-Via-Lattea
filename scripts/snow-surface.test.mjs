import assert from 'node:assert/strict'
import test from 'node:test'
import { readFileSync } from 'node:fs'
import { at, bearing, prepare } from '../src/routes.js'
import { height } from './height.mjs'
import { createSnowSurface, snowConditions } from '../src/snow-surface.js'
import { motion, rideStep, tick, fallLine, crest, fly } from '../src/motion.js'

const runs = [
  {
    p: [
      [-96, -5],
      [96, -5],
    ],
    width: 20,
  },
  {
    p: [
      [0, -140],
      [0, 140],
    ],
    width: 28,
  },
]
const snow = createSnowSurface(runs)

test('surface depends on every piste at a crossing, independent of route order and direction', () => {
  const reversed = createSnowSurface(
    runs
      .slice()
      .reverse()
      .map((r) => ({ ...r, p: r.p.slice().reverse() })),
  )
  for (const p of [
    [-48, -5],
    [0, -5],
    [0, 46],
    [-60, -12],
    [20, 30],
  ]) {
    assert.deepEqual(snow.sample(p, 14), reversed.sample(p, 14))
    assert.equal(snow.groomedAt(...p), snow.sample(p, 14).groomed)
  }
  assert.equal(snow.sample([-48, -5]).groomed, 1)
  assert.equal(snow.sample([0, 46]).groomed, 1)
  assert.equal(snow.sample([0, 4]).groomed, 1)
  assert.equal(snow.sample([20, 30]).powder, 1)
  assert(snow.contains(0, 5, 1))
  assert(!snow.contains(-50, 5, 1))
  assert(!snow.contains(20, 30))
  assert.equal(createSnowSurface([]).sample([0, 0]).kind, 'powder')
})

test('verges blend into deep snow across variable segment widths without a grid seam', () => {
  const surface = createSnowSurface([
    {
      p: [
        [0, -120],
        [0, 120],
      ],
      width: 20,
      widths: [10, 30],
    },
  ])
  assert.equal(surface.sample([7, -60]).powder, 1)
  assert.equal(surface.sample([7, 60]).powder, 0)
  assert(!surface.contains(8, -60))
  assert(surface.contains(8, 60))
  assert(surface.contains(12, 60))
  assert(!surface.contains(12, 60, 1))
  assert(surface.sample([7, 0]).powder > 0 && surface.sample([7, 0]).powder < 1)
  let prev = 0
  for (let x = 0; x <= 13; x += 0.1) {
    const value = surface.sample([x, 0]).powder
    assert.equal(value, 1 - surface.groomedAt(x, 0))
    assert(value >= prev && value - prev < 0.051)
    prev = value
  }
  assert.equal(prev, 1)
  assert(Math.abs(surface.sample([10, 47.999]).powder - surface.sample([10, 48.001]).powder) < 0.001)
})

test('morning corduroy gets worn and wet through the day, then resets overnight', () => {
  const p = [0, 0],
    morning = snow.sample(p, 8),
    afternoon = snow.sample(p, 15),
    powder = snow.sample([80, 80], 15)
  assert.equal(morning.kind, 'groomed')
  assert.equal(afternoon.kind, 'tracked')
  assert.equal(powder.kind, 'powder')
  assert(morning.drag < afternoon.drag && afternoon.drag < powder.drag)
  assert(morning.grip > afternoon.grip && afternoon.grip > powder.grip)
  assert(afternoon.roughness > morning.roughness)
  assert(afternoon.wetness > morning.wetness)
  assert(powder.depth > afternoon.depth + 0.1)
  assert.deepEqual(snow.sample(p, 4), morning)
  for (let hour = 0; hour <= 24; hour += 0.25) {
    for (const value of Object.values(snowConditions(hour))) assert(value >= 0 && value <= 1)
  }
})

test('the same slope and input carry less speed and more chatter through tracked and deep snow', () => {
  const ride = (surface) => {
    const rider = motion(0, 11)
    for (let i = 0; i < 600; i++) rideStep(rider, tick, { dx: 0, dz: 0.27 }, 0, false, false, surface)
    return rider
  }
  const groomed = ride(snow.sample([0, 0], 8)),
    tracked = ride(snow.sample([0, 0], 15)),
    powder = ride(snow.sample([80, 80], 15))
  assert(groomed.speed > tracked.speed && tracked.speed > powder.speed)
  assert(groomed.chatter < tracked.chatter && groomed.chatter < powder.chatter)
})

test('real piste grades accelerate a board on steeps and slow it on gentle runouts', () => {
  const atlas = JSON.parse(readFileSync(new URL('../public/atlas.json', import.meta.url)))
  // Each segment starts with the same kinetic energy. After choosing the
  // initial heading there is no steering, skating or path following.
  const entry = 15
  const routeNames = new Set(['1', 'Standard', 'Kandahar Agnelli', '99', 'Prarial'])
  const pistes = atlas.runs.filter((run) => routeNames.has(run.name)).map(prepare)
  const surface = createSnowSurface(atlas.runs)
  const stats = { steep: [], flat: [] }

  for (const run of pistes) {
    for (let s = 12; s < run.len - 15; s += 10) {
      const start = at(run, s)
      const end = at(run, s + 12)
      const grade = (height(...start) - height(...end)) / 12
      const band = grade >= 0.29 ? 'steep' : grade >= 0 && grade < 0.1 ? 'flat' : null
      if (!band) continue
      const p = start.slice()
      const yaw = bearing(start, end)
      const slope = fallLine(height, p)
      const pitch = slope.dx * Math.sin(yaw) + slope.dz * Math.cos(yaw)
      const rider = motion(yaw, entry / Math.hypot(1, pitch))
      for (let frame = 0; frame < 0.8 / tick; frame++) {
        const h = height(...p)
        if (!rider.lift) {
          rideStep(rider, tick, fallLine(height, p), 0, false, false, surface.sample(p, 8))
          crest(rider, height, p, h, tick)
        }
        p[0] += rider.vx * tick
        p[1] += rider.vz * tick
        if (rider.lift) fly(rider, tick, h, height(...p), fallLine(height, p))
      }
      stats[band].push(rider.groundSpeed)
    }
  }

  const { steep, flat } = stats
  assert(steep.length > 50 && flat.length > 50)
  assert(steep.filter((v) => v > entry).length >= steep.length * 0.95)
  assert(flat.filter((v) => v < entry).length >= flat.length * 0.95)
})

test('the morning rush leaves more wear per hour than lunchtime, without a reset when lifts close', () => {
  const wear = (hour) => snowConditions(hour).wear
  assert(wear(11) - wear(10) > 2 * (wear(13) - wear(12)))
  assert.equal(wear(17), 1)
  assert.equal(wear(23), 0)
})
