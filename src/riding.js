import { clamp, mix } from './geometry.js'
import { ease, spinSpeed } from './motion.js'
import { smooth } from './lift-system.js'

const spinTolerance = (34 * Math.PI) / 180

// For a YXZ rotation, pitch foreshortens the vertical component of the
// roll axis. Resolve both angles from one snow normal after steering.
export function boardSlope({ dx, dz }, yaw) {
  const s = Math.sin(yaw),
    c = Math.cos(yaw)
  const grade = dx * s + dz * c
  return {
    pitch: Math.atan(grade),
    roll: Math.atan2(dz * s - dx * c, Math.hypot(1, grade)),
  }
}

// A switch landing exchanges heel and toe. The path, spray and boot
// weighting stay relative to travel until the final pose.
export function carvePose(m) {
  const lead = m.switch ? -1 : 1
  const landing = m.landing
  const bendAmount = landing ? bend(landing) : 0
  const float = m.lift && !m.coastingAir ? smooth(0.04, 0.66, m.lift) : 0
  const pop = float * (1 - smooth(0.13, 0.42, m.flightTime))
  const rotation = m.lift
    ? m.spinRate * smooth(0, 0.09, m.flightTime)
    : landing
      ? landing.rate * (1 - smooth(0, 0.15, landing.age))
      : 0
  return {
    cant: m.cant * lead,
    lean: m.lean * lead,
    pressure: clamp(Math.abs(m.cant) / 0.83),
    brake: m.braking,
    transfer: m.transfer,
    wind: m.wind,
    float,
    pop: -0.22 * lead * pop,
    rotation: rotation / spinSpeed,
    absorb: landing ? landing.load * bendAmount : 0,
    save: landing ? clamp(landing.skid, -1, 1) * bendAmount : 0,
  }
}

// Travel heading is the velocity, never the nose of the board. Apply this
// rotation around the local snow normal after aligning to the slope.
export function boardRotation(m) {
  return (m.switch ? Math.PI : 0) + m.spin + m.skidAngle
}

export function landSpin(m) {
  const angle = m.spin + m.skidAngle
  const turns = Math.sign(angle) * Math.round(Math.abs(angle) / Math.PI)
  if (turns % 2) m.switch = !m.switch
  // Keep exactly the last airborne orientation, including any under- or
  // over-rotation. The edge scrubs off the remaining angle on the snow.
  m.skidAngle = angle - turns * Math.PI
  m.spin = 0
  // The nearer foot still leads if a rider lands almost broadside.
  // Only a rotation finished within 34 degrees earns the trick.
  return Math.abs(m.skidAngle) <= spinTolerance ? Math.abs(turns) * 180 : 0
}

export function touchdown(m) {
  const degrees = landSpin(m)
  const skid = m.skidAngle
  const speed = m.groundSpeed
  const rate = m.spinRate
  const grab = m.grabTime >= 0.15 ? m.grab : 0
  // A board already turning back into line gets more room to recover.
  // Tiny hops, natural crests and slow pivots are always rideable.
  const error = Math.abs(skid) + clamp(rate * Math.sign(skid) * 0.023, -0.15, 0.15)
  const load = clamp((m.impact - 0.5) / 4.7)
  const risk = clamp((speed - 6) / 9) * clamp((m.impact - 2.6) / 2.8)
  const caught = !m.coastingAir && risk > 0.12 && error > Math.PI / 2 - 0.42 * risk
  const save = Math.abs(skid) > spinTolerance || error > 0.52 || m.impact > 6
  const points = m.coastingAir || caught ? 0 : (50 + degrees + (grab ? 150 : 0)) * (save ? 0.5 : 1)
  m.spinRate *= 0.44
  m.grab = m.grasp = m.grabTime = m.flightTime = m.wind = 0
  m.coastingAir = false
  m.landing = { age: 0, rate, skid, load, caught, save, degrees, grab, points, settled: false }
  return m.landing
}

// Pay once, after the board has tracked on the snow. Another takeoff
// or a collision before that point clears the unearned trick.
export function settleLanding(m, dt) {
  const landing = m.landing
  if (!landing) return
  landing.age += dt
  if (!landing.settled && landing.age >= (landing.save ? 0.17 : 0.09) && Math.abs(m.skidAngle) < 0.2) {
    landing.settled = true
    if (landing.points) return landing
  }
  if (landing.age > 0.55) m.landing = null
}

function bend({ age, load }) {
  return smooth(0, 0.072, age) * (1 - smooth(0.08, 0.24 + 0.29 * load, age))
}

export function flex(m, charge, time, dt) {
  // Extend through takeoff, pull the knees up, then reach for the snow.
  // Harder landings close the knees deeper and take longer to unload.
  const ride = m.tuck * 0.42 + m.chatter * (0.09 + 0.07 * Math.sin(time * 38))
  const tuck = smooth(0.04, 0.63, m.lift) * smooth(0.06, 0.24, m.flightTime)
  const absorb = m.landing ? bend(m.landing) * (0.24 + 0.85 * m.landing.load) : 0
  const target = m.lift ? 0.08 + 0.61 * tuck : Math.max(ride, charge / 0.75, clamp(absorb))
  m.compression = mix(m.compression, target, ease(m.lift || absorb > ride ? 26 : 17, dt))
}

export function impactSpeed(m, hit) {
  const dx = (hit.body?.vx ?? 0) - m.vx,
    dz = (hit.body?.vz ?? 0) - m.vz
  // Relative closing speed distinguishes a hard cross-traffic collision
  // from following another guest or brushing a trunk at the same speed.
  return Math.max(0, dx * hit.nx + dz * hit.nz)
}

export function wipeout(m, hit, impact) {
  const force = clamp((impact - 4) / 15)
  const caught = hit.kind === 'edge'
  const { nx = 0, nz = 0 } = hit
  const into = m.vx * nx + m.vz * nz
  const slip = 0.14 + 0.14 * force
  const bounce = 1.6 + force * 2.2
  const fall = {
    kind: hit.body?.kind ?? hit.kind,
    age: 0,
    force,
    impact,
    side: (nx * Math.cos(m.yaw) - nz * Math.sin(m.yaw) > 0 ? -1 : 1) * (m.switch ? -1 : 1),
    vx: (m.vx - nx * into) * slip + nx * bounce,
    vz: (m.vz - nz * into) * slip + nz * bounce,
    rise: 1.02 + 0.85 * force,
    duration: 1.08,
    tilt: 0,
  }
  if (caught) {
    // The leading edge bites and pitches the rider downhill. There is
    // no obstacle to bounce off, so carry some speed into the slide.
    fall.side = Math.sign(m.skidAngle) * (m.switch ? -1 : 1)
    fall.skid = m.skidAngle
    fall.vx = m.vx * 0.52
    fall.vz = m.vz * 0.52
    fall.rise = 0.64 + 0.52 * force
    fall.duration = 0.87
  }
  hit.body?.hit(m.vx, m.vz)
  m.vx = m.vz = m.speed = m.groundSpeed = m.vertical = m.lift = 0
  m.edge = m.push = m.tuck = m.chatter = m.braking = 0
  m.cant = m.lean = m.transfer = m.twist = 0
  m.grab = m.grasp = m.grabTime = m.flightTime = m.spinRate = m.wind = 0
  m.landing = null
  m.coastingAir = false
  if (!caught) landSpin(m)
  return fall
}

// The sideways stance puts the toes along local +Z. Pivot on the
// downhill edge until the hip or a knee takes the rider's weight.
export function boardSupport(actor, angle) {
  const s = Math.sin(angle)
  const c = Math.cos(angle)
  const hip = actor.hips.position
  let support = Math.max(0.135 * Math.abs(s), 0.11 - hip.y * c - hip.z * s)
  for (const { calf } of actor.limbs) {
    const knee = calf.position
    support = Math.max(support, 0.082 - knee.y * c - knee.z * s)
  }
  return support
}

export function fallStep(fall, dt) {
  fall.age += dt
  const age = fall.age
  const ease = (t) => t * t * (3 - 2 * t)
  const down = ease(clamp(age / (0.43 - 0.13 * fall.force)))
  const up = ease(clamp((age - fall.rise) / fall.duration))
  fall.tilt = down * (1 - up)
  fall.vx *= Math.exp(-dt * 3.6)
  fall.vz *= Math.exp(-dt * 3.6)
  return up === 1
}
