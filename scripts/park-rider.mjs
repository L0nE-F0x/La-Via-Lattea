import { crest, fallLine, fly, motion, rideStep, tick } from '../src/motion.js'
import { parkRide } from '../src/park-ride.js'
import { clamp } from '../src/geometry.js'
import { settleLanding, touchdown } from '../src/riding.js'
import { at, bearing, nearest, point, wrap } from '../src/routes.js'

// Ride a park on any piste without the browser, in the same order of events
// as the game loop. The rider drops in at the top and lines up at the gate.
export function rideLine(
  park,
  snow,
  {
    lane = park.spec.offset,
    speed = 3.25,
    charge = 0,
    hour = 9,
    limit = Infinity,
    tuck = false,
    steer = () => 0,
    flip = () => 0,
    grab = 0,
    stance = false,
    frame = () => {},
    tell,
  } = {},
) {
  const { line, spec, features } = park
  const path = (s) => {
    const side = bearing(at(line, s - 8), at(line, s + 8)) + Math.PI / 2
    return point(at(line, s), side, lane * clamp((s - spec.gate + 70) / 50))
  }
  const from = Math.min(20, line.len / 4),
    // Leave room for a jump that overshoots the last landing.
    end = Math.min(line.len - 3, features.at(-1).lip + features.at(-1).exit + 45)
  let p = path(from),
    time = 0
  const m = motion(bearing(p, path(from + 8)), speed)
  m.switch = stance
  const jumps = [],
    log = parkRide(park, { now: () => time, tell })
  while (time < 240 && nearest(line, p).s < end) {
    time += tick
    const before = park.height(...p)
    if (!m.lift) {
      const turn = 2 * wrap(bearing(p, path(nearest(line, p).s + 14)) - m.yaw)
      const slope = park.slope(park.height, p)
      rideStep(m, tick, slope, clamp(turn, -1, 1), tuck, m.groundSpeed > limit, snow.sample(p, hour), charge)
      const kicker = park.lip(p, m, tick)
      if (kicker) log.launch(m, p, kicker, charge)
      else if (m.speed >= 8) crest(m, park.height, p, before, tick)
    }
    p = [p[0] + m.vx * tick, p[1] + m.vz * tick]
    if (m.lift) {
      const t = m.flightTime
      const after = park.height(...p)
      if (fly(m, tick, before, after, fallLine(park.height, p), steer(t), grab, flip(t))) {
        const jump = log.touch(m, p)
        const impact = m.impact
        const landing = touchdown(m)
        if (jump) {
          landing.jump = jump
          jumps.push({ ...jump, ...landing, impact, landing, stance: m.switch })
        }
        log.landed(landing)
      } else log.air(tick, m)
    } else {
      const result = settleLanding(m, tick)
      if (result) log.paid(result, m.switch)
    }
    frame(m, p, log)
  }
  return { jumps, m, p, finished: nearest(line, p).s >= end }
}
