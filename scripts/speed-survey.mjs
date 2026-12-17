// Repeatable physics measurements. Speeds are along the snow, in m/s
// internally. No camera, weather change, traffic, path snapping or teleports.
import { readFileSync } from 'node:fs'
import { height } from './height.mjs'
import { clamp } from '../src/geometry.js'
import { crest, fallLine, fly, motion, tick } from '../src/motion.js'
import { boardStep, settleLanding, touchdown } from '../src/riding.js'
import { at, bearing, nearest, point, prepare, widthAt, wrap } from '../src/routes.js'
import { createSnowSurface, groomedSnow } from '../src/snow-surface.js'

const round = (x) => +x.toFixed(2)
const kmh = (v) => round(v * 3.6)
const plane = (degrees) => ({ dx: 0, dz: Math.tan((degrees * Math.PI) / 180) })

export function measureSlope(degrees, tuck) {
  const slope = plane(degrees)
  const m = motion(0)
  let acceleration, five, ten
  for (let i = 1; i <= 120 / tick; i++) {
    const before = m.groundSpeed
    boardStep(m, tick, slope, 0, tuck, false, groomedSnow)
    if (before < 15 && m.groundSpeed >= 15) acceleration = round((m.groundSpeed - before) / tick)
    if (i === 5 / tick) five = kmh(m.groundSpeed)
    if (i === 10 / tick) ten = kmh(m.groundSpeed)
  }
  return { degrees, tuck, accelerationAt54: acceleration, five, ten, terminal: kmh(m.groundSpeed) }
}

export function runout(start, tuck = false, brake = false, degrees = 0, setup = undefined) {
  const slope = plane(degrees)
  const m = motion(0, (start / 3.6) * Math.cos((degrees * Math.PI) / 180))
  m.setup = setup
  m.tuck = +tuck
  let metres = 0,
    seconds = 0,
    half,
    at100
  while (m.speed > 0 && seconds < 180) {
    boardStep(m, tick, slope, 0, tuck, brake, groomedSnow)
    metres += tick * m.groundSpeed
    seconds += tick
    if (!half && m.groundSpeed * 3.6 < start / 2) half = round(metres)
    if (metres >= 100 && !at100) at100 = kmh(m.groundSpeed)
  }
  return {
    start,
    tuck,
    brake,
    degrees,
    half,
    at100,
    metres: round(metres),
    seconds: round(seconds),
    stopped: !m.speed,
  }
}

// Steer toward a point on the mapped run. Read the bends ahead to brake
// *before* reaching one. The board is moved only by its own physics.
export function controls(line, s, p, yaw, speed, offset = null) {
  const ahead = Math.max(10, speed * 0.72)
  const target = at(line, s + ahead)
  const side = bearing(at(line, s + ahead - 5), at(line, s + ahead + 5)) + Math.PI / 2
  const delta = wrap(bearing(p, offset ? point(target, side, offset(s + ahead)) : target) - yaw)
  const steer = clamp(delta * Math.max(2.3, speed * 0.22), -1, 1)
  let brake = false
  for (let d = 0; d <= (speed * speed) / 12 + 12 && s + d < line.len - 15; d += 8) {
    const here = at(line, s + d)
    const before = bearing(at(line, s + d - 18), here)
    const after = bearing(here, at(line, s + d + 18))
    if (s + d < 5) continue
    const curve = Math.abs(wrap(after - before))
    if (speed * speed > 12 * Math.max(0, d - 8) + 210 / Math.max(0.01, curve)) {
      brake = true
      break
    }
  }
  return { steer, brake }
}

export const atlas = JSON.parse(readFileSync(new URL('../public/atlas.json', import.meta.url)))
atlas.runs.forEach(prepare)
const snow = createSnowSurface(atlas.runs)

export function descend(index, tuck = true, setup = undefined, hour = 9) {
  const line = atlas.runs[index]
  let p = at(line, 20)
  const m = motion(bearing(at(line, 19), at(line, 32)), 3.25)
  m.setup = setup
  let elapsed = 0,
    peak = 0,
    off = 0,
    airtime = 0,
    brakes = 0,
    last100,
    progress = 0
  while (elapsed < 240) {
    const { s, d } = nearest(line, p)
    progress = s
    if (s >= line.len - 3 || d > 50) break
    if (s >= line.len - 100 && !last100) last100 = kmh(m.groundSpeed)
    off = Math.max(off, d - widthAt(line, s) / 2)
    const h = height(...p)
    if (!m.lift) {
      const { steer, brake } = controls(line, s, p, m.yaw, m.groundSpeed)
      if (brake) brakes += tick
      boardStep(m, tick, fallLine(height, p), steer, tuck && !brake, brake, snow.sample(p, hour))
      crest(m, height, p, h, tick)
    }
    p = [p[0] + m.vx * tick, p[1] + m.vz * tick]
    if (m.lift) {
      airtime += tick
      if (fly(m, tick, h, height(...p), fallLine(height, p))) touchdown(m)
    } else settleLanding(m, tick)
    elapsed += tick
    peak = Math.max(peak, m.groundSpeed)
  }
  return {
    index,
    name: line.name,
    length: round(line.len),
    tuck,
    finish: progress >= line.len - 3,
    distance: round(progress),
    peak: kmh(peak),
    last100,
    end: kmh(m.groundSpeed),
    seconds: round(elapsed),
    outside: round(off),
    air: round(airtime),
    braking: round(brakes),
  }
}

if (import.meta.main) {
  const indices = process.argv.slice(2).map(Number)
  const results = {
    slopes: [5, 10, 15, 20, 25, 30, 40].flatMap((d) => [false, true].map((t) => measureSlope(d, t))),
    flat: [72, 108].flatMap((k) => [runout(k), runout(k, true), runout(k, false, true)]),
    steepStop: [108, 144].map((k) => runout(k, false, true, 25)),
    pistes: (indices.length ? indices : [25, 3, 57, 60, 388]).flatMap((i) =>
      [false, true].map((t) => descend(i, t)),
    ),
  }
  if (process.env.JSON_OUT) console.log(JSON.stringify(results, null, 2))
  else for (const samples of Object.values(results)) console.table(samples)
}
