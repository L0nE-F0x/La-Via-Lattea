import { clamp, mix } from './geometry.js'
import { ease, resetFlip, spinSpeed } from './motion.js'
import { smooth } from './lift-system.js'
import { groomedSnow } from './snow-surface.js'
import { glancing } from './crash-playback.js'
import { sweepContact } from './contacts.js'

const spinTolerance = (34 * Math.PI) / 180
const fullTurn = 2 * Math.PI

function pitchError(angle) {
  return angle - Math.round(angle / fullTurn) * fullTurn
}

function landingPitch(landing) {
  return landing.flipError * (1 - smooth(0, 0.15, landing.age))
}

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
    flip: landing ? landingPitch(landing) : m.flip,
    clearance: m.lift,
    pop: -0.22 * lead * pop,
    rotation: rotation / spinSpeed,
    absorb: landing ? landing.load * bendAmount : 0,
    save: landing ? clamp(landing.skid, -1, 1) * bendAmount : 0,
  }
}

// Pitch about the tucked hips, before applying the board's spin. This
// keeps forward in the direction of travel even after a switch landing.
export function pitchFlip(root, angle, clearance, spin = 0, skid = 0) {
  // A wipeout folds the residual spin into the rider's heading. Undo
  // that change just for the pitch axis to keep the last pose intact.
  if (skid) root.rotateY(-skid)
  const height = 0.77
  const extent = 0.85 * Math.abs(Math.cos(spin + skid)) + 0.15 * Math.abs(Math.sin(spin + skid))
  const tip = extent * Math.abs(Math.sin(angle)) - height * (1 - Math.cos(angle))
  root.translateY(height + Math.max(0, tip - clearance))
  root.rotateX(angle)
  root.translateY(-height)
  if (skid) root.rotateY(skid)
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
  const flipError = pitchError(m.flip)
  // A sudden bank can interrupt the turn before even half of it is
  // complete. Count the full rotation, not just the final board angle.
  const missedFlip = !!m.flipDirection && Math.abs(m.flip) < fullTurn - spinTolerance
  const flip = missedFlip ? 0 : m.flipDirection
  const flipDenied = m.flipDenied
  // A board already turning back into line gets more room to recover.
  // Tiny hops, natural crests and slow pivots are always rideable.
  const error = Math.abs(skid) + clamp(rate * Math.sign(skid) * 0.023, -0.15, 0.15)
  const load = clamp((m.impact - 0.5) / 4.7)
  const risk = clamp((speed - 6) / 9) * clamp((m.impact - 2.6) / 2.8)
  const caught = missedFlip || (!m.coastingAir && risk > 0.12 && error > Math.PI / 2 - 0.42 * risk)
  const save = Math.abs(flipError) > 0.24 || Math.abs(skid) > spinTolerance || error > 0.52 || m.impact > 6
  const value = 50 + degrees + (grab ? 150 : 0) + (flip ? 400 : 0)
  const points = m.coastingAir || caught ? 0 : value * (save ? 0.5 : 1)
  m.spinRate *= 0.44
  m.grab = m.grasp = m.grabTime = m.flightTime = m.wind = 0
  m.coastingAir = false
  resetFlip(m)
  m.landing = {
    age: 0,
    rate,
    skid,
    load,
    caught,
    save,
    degrees,
    grab,
    flip,
    flipError,
    missedFlip,
    flipDenied,
    points,
    settled: false,
  }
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
  const gather = m.flip ? Math.sin(m.flip / 2) ** 2 : 0
  const target = m.lift ? 0.08 + 0.61 * tuck + 0.3 * gather : Math.max(ride, charge / 0.75, clamp(absorb))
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
  if (!caught) landSpin(m)
  const lead = m.switch ? -1 : 1
  const boardYaw = m.yaw + (m.slip || 0) + boardRotation(m)
  const lateral = nx * Math.cos(boardYaw) - nz * Math.sin(boardYaw)
  // A scrape carries the rider along the obstacle. A square hit spends
  // most of its energy on the spot. Keep the recoil small even when the
  // other guest supplied all of the closing speed.
  const carry = hit.body ? 0.62 : 0.71 - 0.14 * force
  const recoil = 1.65 + 1.07 * force
  const vx = caught ? m.vx * 0.55 : (m.vx - nx * into) * carry + nx * recoil
  const vz = caught ? m.vz * 0.55 : (m.vz - nz * into) * carry + nz * recoil
  const fall = {
    kind: hit.body?.kind ?? hit.kind,
    glance: caught ? 0 : glancing(m, hit),
    flipError: m.landing ? landingPitch(m.landing) : pitchError(m.flip),
    flipSkid: m.skidAngle,
    age: 0,
    force,
    impact,
    lead,
    // An edge pitches the shoulders along the original path. A side
    // strike folds them away from the trunk, on either leading foot.
    side: caught ? Math.sign(Math.sin(boardYaw - m.yaw)) || lead : -Math.sign(lateral) || lead,
    boardYaw,
    turn: (m.spinRate || 0) * 0.56 + lateral * lead * (1.6 + force * 2.6),
    vx,
    vz,
    speed: Math.hypot(vx, vz),
    air: m.lift || 0,
    vy: m.lift ? Math.min(0, m.vertical) : null,
    contact: 0,
    rise: caught ? 0.64 + 0.52 * force : 1.02 + 0.85 * force,
    duration: caught ? 0.87 : 1.08,
    tilt: 0,
  }
  hit.body?.hit(m.vx, m.vz, fall.glance)
  m.slip = (m.slip || 0) + m.skidAngle
  m.skidAngle = 0
  m.vx = m.vz = m.speed = m.groundSpeed = m.vertical = m.lift = 0
  m.edge = m.push = m.tuck = m.chatter = m.braking = 0
  m.cant = m.lean = m.transfer = m.twist = 0
  m.grab = m.grasp = m.grabTime = m.flightTime = m.spinRate = m.wind = 0
  resetFlip(m)
  m.landing = null
  m.coastingAir = false
  return fall
}

export const fallImpactTime = (force) => 0.43 - 0.13 * force
const flat = { dx: 0, dz: 0 }
const gravity = 9.81

// The rider turns with the remaining spin, then swings the board across
// the slide. Near rest, plant the nearer edge along the local contour.
function setEdge(f, dt, dx, dz, brake) {
  f.boardYaw += f.turn * dt
  f.turn *= Math.exp(-dt * (2 + 4 * f.tilt))
  const moving = f.speed > 1.6
  if (!moving && Math.hypot(dx, dz) < 0.045) return
  const across = (moving ? Math.atan2(f.vx, f.vz) : Math.atan2(dx, dz)) + Math.PI / 2
  const delta = 2 * (across - f.boardYaw)
  const error = 0.5 * Math.atan2(Math.sin(delta), Math.cos(delta))
  const purchase = smooth(0.12, brake ? 0.35 : 0.56, f.contact)
  f.boardYaw += clamp(error * ease(6, dt), -3.7 * dt, 3.7 * dt) * purchase
}

export function fallStep(f, dt, { dx, dz } = flat, surface = groomedSnow, brake = false) {
  f.age += dt
  const down = smooth(0, fallImpactTime(f.force), f.age)
  if (f.air > 0) {
    f.air = Math.max(0, f.air + dt * (f.vy + dx * f.vx + dz * f.vz - gravity * dt * 0.5))
    f.vy -= gravity * dt
  } else f.contact += dt
  setEdge(f, dt, dx, dz, brake)
  if (!f.air) {
    // Project momentum, including the vertical component from the last
    // patch of snow, onto this tangent. Gravity acts in the same plane.
    const n2 = 1 + dx * dx + dz * dz
    const normal = gravity / Math.sqrt(n2)
    const incoming = f.vy === null ? 0 : f.vy + dx * f.vx + dz * f.vz
    const impulse = (gravity * dt - incoming) / n2
    const vx = f.vx + dx * impulse
    const vz = f.vz + dz * impulse
    const speed = Math.hypot(vx, vz, dx * vx + dz * vz)
    const { drag, roughness, depth, grip } = surface
    // Clothing skims hardpack. Loose snow piles against the body and
    // the board cuts more deeply as it turns broadside. Late in the
    // slide both boots dig in to support the rider on steep terrain.
    const cross = Math.abs(vx * Math.cos(f.boardYaw) - vz * Math.sin(f.boardYaw))
    const broadside = cross / (Math.hypot(vx, vz) || 1)
    const press = smooth(0.21, 0.85, f.contact)
    const brace = smooth(0.23, 0.97, f.contact)
    const cloth = 0.21 + 0.16 * down + 3.4 * drag + 0.14 * roughness + 0.59 * depth
    const edge = (press + (brake ? down * 0.66 : 0)) * grip * (0.36 + 0.5 * broadside)
    const plough = speed * (depth * 1.34 + 0.019 * speed)
    const resistance = normal * (cloth + edge) + plough + brace * Math.hypot(dx, dz) * normal
    const remaining = Math.max(0, speed - resistance * dt)
    const fraction = remaining / (speed || 1)
    f.vx = vx * fraction
    f.vz = vz * fraction
    f.vy = -dx * f.vx - dz * f.vz
    f.speed = remaining
  } else f.speed = Math.hypot(f.vx, f.vy, f.vz)
  // The hands cannot push off while the rider is still moving.
  if (f.speed || f.air) f.rise = Math.max(f.rise, f.age + 0.07)
  const up = smooth(f.rise, f.rise + f.duration, f.age)
  f.tilt = down * (1 - up)
  return up === 1
}

// A second impact arrests just the velocity into the new obstacle.
// Project its reaction into the snow plane so a banked wall cannot
// inject speed or send the board away from the ground.
export function checkSlide(f, x, z, { dx, dz }) {
  const into = -f.vx * x - f.vz * z
  if (into <= 0) return
  const dot = f.air ? 0 : (dx * x + dz * z) / (1 + dx * dx + dz * dz)
  const u = x - dx * dot
  const v = z - dz * dot
  const impulse = into / (x * u + z * v)
  f.vx += impulse * u
  f.vz += impulse * v
  if (!f.air) f.vy = -dx * f.vx - dz * f.vz
  f.speed = Math.hypot(f.vx, f.vy, f.vz)
}

// Keep the original recovery clock through a second contact. A passing
// guest can fall too. An overlap from a moving guest is settled gently
// with the other solids instead of jumping to the far side of their path.
export function slideToContact(f, p, slope, dt, trees, bodies, startTime) {
  const next = [p[0] + f.vx * dt, p[1] + f.vz * dt]
  const hit = sweepContact(p, next, trees, bodies, f.air, dt, startTime)
  if (!hit) return next
  if (hit.body && !hit.body.down && impactSpeed(f, hit) >= 4.2)
    hit.body.hit(f.vx, f.vz, glancing(f, hit))
  const x = p[0] + f.vx * dt * hit.t
  const z = p[1] + f.vz * dt * hit.t
  checkSlide(f, hit.nx, hit.nz, slope)
  next[0] = x + f.vx * dt * (1 - hit.t)
  next[1] = z + f.vz * dt * (1 - hit.t)
  return next
}
