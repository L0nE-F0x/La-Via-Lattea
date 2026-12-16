import { clamp, mix } from './geometry.js'
import { fallLine, resetFlip } from './motion.js'
import { lipRun, lipStep } from './park-shape.js'

// Shapers till the landing ramps. The loose top gives under the board and
// takes the sting out of a long drop. The deck and the piste stay firm.
const tilled = 0.68

const smooth = (a, b, x) => {
  const t = clamp((x - a) / (b - a))
  return t * t * (3 - 2 * t)
}

// Leave the lip along the ramp. The shape supplies most of the height, so
// a full crouch adds about half of the spring of an ollie on the flat.
// Riding off without a jump still leaves enough air for a spin or a grab.
export function kick(m, { dx, dz }, charge = 0, held = 0) {
  const pop = charge ? 0.6 + 1.6 * clamp(charge / 0.75) : 0
  const normal = (0.5 * pop) / Math.hypot(1, dx, dz)
  // rideStep keeps the board's actual speed along the ramp. Resolve it
  // onto the last tangent before adding the push from the knees.
  if (m.speed > 0.05) {
    const grade = (dx * m.vx + dz * m.vz) / m.speed
    const ratio = m.groundSpeed / Math.hypot(1, grade) / m.speed
    m.vx *= ratio
    m.vz *= ratio
  }
  m.vertical = -dx * m.vx - dz * m.vz + 0.5 * pop + normal
  m.vx += dx * normal
  m.vz += dz * normal
  m.speed = Math.hypot(m.vx, m.vz)
  m.groundSpeed = Math.hypot(m.speed, m.vertical)
  m.landing = null
  m.spinRate = 4.8 * m.wind
  resetFlip(m)
  // A tuck held over the lip is never a trick request.
  m.flipLock = Math.sign(held)
  // Rolling off the small lip leaves no time for a flip. Without a pop it
  // takes speed over one of the steeper ramps.
  const room = charge || m.vertical > 0.7
  m.flipDuration = room ? 0.71 + 0.07 * (1 - clamp(charge / 0.75)) : 0
  m.flightTime = m.grab = m.grasp = m.grabTime = 0
  m.lift = 0.003
  m.impact = 0
  // Rolling slowly off the end is a drop, not a trick.
  m.coastingAir = !charge && m.speed < 7
}

// One rider on the jump line: the last contact with the lip, the flight
// and the first contact beyond it. Keep the numbers from each jump on the
// landing so that trick history and replays can read them. `now` is the game
// clock and `tell` hears about each jump, as listed in park-events.js.
export function parkRide(shape, { now = () => 0, tell = () => {} } = {}) {
  let flight = null,
    jumps = 0
  const park = shape.site.name
  function launch(m, p, feature, charge = 0, held = 0) {
    kick(m, feature.takeoff, charge, held)
    const { name, size } = feature
    flight = {
      id: ++jumps,
      feature,
      from: [...p],
      height: shape.height(...p),
      speed: m.groundSpeed,
      time: 0,
      peak: 0,
    }
    tell('jump', { id: jumps, at: now(), park, name, size, speed: m.groundSpeed, p: [...p] })
  }
  // Letting go of Jump part of the way up the ramp springs from the lip.
  function waits(p, m) {
    const hit = shape.ramp(p)
    if (!hit) return false
    const [sin, cos] = hit.f.heading
    return m.vx * sin + m.vz * cos > 2.5
  }
  function air(dt, m) {
    if (!flight) return
    if (!m.lift) flight = null
    else {
      flight.time += dt
      flight.peak = Math.max(flight.peak, m.lift)
    }
  }
  // Call with the measured impact, before judging the landing.
  function touch(m, p) {
    if (!flight) return null
    const { id, feature, from, height, speed, time, peak } = flight
    flight = null
    const [u] = feature.local(...p)
    const zone = u < feature.deck - 1 ? 'deck' : u < feature.exit ? 'landing' : 'runout'
    if (zone === 'landing') m.impact *= tilled
    const distance = Math.hypot(p[0] - from[0], p[1] - from[1], shape.height(...p) - height)
    return { id, park, name: feature.name, size: feature.size, distance, time, peak, speed, zone }
  }
  // Call once the landing has been judged, and again when it pays out.
  function landed({ jump, caught }) {
    if (jump) tell('landing', { ...jump, at: now(), caught })
  }
  function paid({ jump, degrees, grab, flip, save, points }, backwards) {
    if (jump) tell('trick', { ...jump, at: now(), degrees, grab, flip, save, switch: backwards, points })
  }
  // Carry the angle of the ramp into the air, then let the board come
  // round to meet the landing instead of copying the deck below it.
  function plane(surface, p, d) {
    if (!flight) return shape.slope(surface, p, d)
    const { dx, dz } = fallLine(surface, p, d)
    const { takeoff } = flight.feature
    const t = smooth(0.06, 0.62, flight.time)
    return { dx: mix(takeoff.dx, dx, t), dz: mix(takeoff.dz, dz, t) }
  }
  // The chase camera follows a blend of the snow and the rider. Ease the
  // cut behind the lip into that blend, or the lens drops with it in one
  // frame at speed. The rider's own altitude is the same either way.
  function framing(p, ground, lift) {
    if (!flight) return { ground, air: lift }
    const [u] = flight.feature.local(...p)
    const cut = lipStep * smooth(0, lipRun, u) * (1 - smooth(1, 9, u))
    const ease = Math.min(cut, lift)
    return { ground: ground + ease, air: lift - ease }
  }
  return {
    launch,
    waits,
    air,
    touch,
    landed,
    paid,
    plane,
    framing,
    clear() {
      flight = null
    },
    get flight() {
      return flight && { ...flight, feature: flight.feature.name }
    },
  }
}
