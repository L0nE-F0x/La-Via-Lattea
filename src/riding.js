import { clamp } from './geometry.js'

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
  return {
    cant: m.cant * lead,
    lean: m.lean * lead,
    pressure: clamp(Math.abs(m.cant) / 0.83),
    brake: m.braking,
    transfer: m.transfer,
  }
}

// Travel heading is the velocity, never the nose of the board. Apply this
// rotation around the local snow normal after aligning to the slope.
export function boardRotation(m) {
  return (m.switch ? Math.PI : 0) + m.spin + m.skidAngle
}

export function landSpin(m) {
  const turns = Math.sign(m.spin) * Math.round(Math.abs(m.spin) / Math.PI)
  if (turns % 2) m.switch = !m.switch
  // Keep exactly the last airborne orientation, including any under- or
  // over-rotation. The edge scrubs off the remaining angle on the snow.
  m.skidAngle += m.spin - turns * Math.PI
  m.spin = 0
  return Math.abs(turns) * 180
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
  const { nx, nz } = hit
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
  hit.body?.hit(m.vx, m.vz)
  m.vx = m.vz = m.speed = m.groundSpeed = m.vertical = m.lift = 0
  m.edge = m.push = m.tuck = m.chatter = m.braking = 0
  m.cant = m.lean = m.transfer = m.twist = 0
  m.coastingAir = false
  landSpin(m)
  return fall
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
