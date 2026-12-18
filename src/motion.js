import { clamp, mix } from './geometry.js'
import { wrap } from './routes.js'
import { groomedSnow, deepSnow } from './snow-surface.js'

export const tick = 1 / 120
export const ease = (rate, dt) => 1 - Math.exp(-rate * dt)
export const spinSpeed = 7.4
const g = 9.81

// World-space downhill gradient. A footprint at least the length of the board
// filters out changes of normal at the edges of the elevation grid.
export function fallLine(H, [x, z], d = 1.45) {
  const dx = (H(x - d, z) - H(x + d, z)) / (2 * d)
  const dz = (H(x, z - d) - H(x, z + d)) / (2 * d)
  return { dx, dz, grade: Math.hypot(dx, dz), yaw: Math.atan2(dx, dz) }
}

export function motion(yaw, speed = 0) {
  return {
    vx: Math.sin(yaw) * speed,
    vz: Math.cos(yaw) * speed,
    yaw,
    speed,
    groundSpeed: speed,
    metric: 0,
    edge: 0,
    cant: 0,
    lean: 0,
    transfer: 0,
    twist: 0,
    braking: 0,
    brakeTime: 0,
    linked: 0,
    skis: false,
    stroke: 0,
    push: 0,
    plant: 0,
    tuck: 0,
    chatter: 0,
    impact: 0,
    slip: 0,
    switch: false,
    spin: 0,
    spinRate: 0,
    flip: 0,
    flipDirection: 0,
    flipStart: 0,
    flipDuration: 0,
    flipLock: 0,
    flipDenied: '',
    wind: 0,
    flightTime: 0,
    grab: 0,
    grabTime: 0,
    grasp: 0,
    landing: null,
    skidAngle: 0,
    skid: 1,
    compression: 0,
    lift: 0,
    coastingAir: false,
    vertical: 0,
  }
}

// Face the direction of the input independently of the orbit camera. Use a
// normalized stick so that diagonals and cardinal directions cover equal ground.
export function walkStep(m, dt, heading, left, forward, hurry, slope, airborne = false) {
  const length = Math.hypot(left, forward)
  const target = heading + Math.atan2(left, forward)
  const sin = Math.sin(target),
    cos = Math.cos(target)
  const uphill = -(slope.dx * sin + slope.dz * cos)
  const pace = ((hurry ? 4.95 : 2.64) * Math.min(1, length)) / (1 + Math.max(0, uphill) * 1.8)
  const response = ease(airborne ? (length ? 2.15 : 0.55) : length ? 13 : 21, dt)
  m.vx = mix(m.vx, sin * pace, response)
  m.vz = mix(m.vz, cos * pace, response)
  if (length) m.yaw += wrap(target - m.yaw) * ease(16, dt)
  m.speed = Math.hypot(m.vx, m.vz)
  if (m.speed < 0.01) m.vx = m.vz = m.speed = 0
  m.groundSpeed = m.speed
}

// The map works in horizontal metres. Kinetic energy, steering and snow
// resistance use actual speed along the snow, including its vertical part.
function groundVelocity(m, yaw, speed, dx, dz) {
  const sx = Math.sin(yaw),
    sz = Math.cos(yaw)
  m.metric = Math.hypot(1, dx * sx + dz * sz)
  m.groundSpeed = speed
  m.speed = speed / m.metric
  m.yaw = yaw
  m.vx = sx * m.speed
  m.vz = sz * m.speed
}

function snowUnderfoot(surface) {
  if (!surface) return groomedSnow
  return surface === true ? deepSnow : surface
}

// With one foot free the rider can pivot at rest, push off and drag
// the boot to a stop. Only the planted backswing supplies thrust. Finish
// a stride on release so the boot never snaps back through the board.
export function skateStep(m, dt, slope, steer, pushing, brake, surface) {
  const { dx, dz } = slope
  const { grip, drag, depth } = snowUnderfoot(surface)
  const speed = m.groundSpeed
  const stride = pushing && !brake && speed < 4.65
  const previous = m.stroke
  if (stride || previous) {
    m.stroke += dt * (1.24 + 0.1 * speed)
    if (m.stroke >= 1) m.stroke = stride ? m.stroke - 1 : 0
  }
  const contact = clamp((m.stroke - 0.22) / 0.34)
  m.push = brake || contact === 1 ? 0 : Math.sin(Math.PI * contact) ** 2 * clamp(1 - (speed / 4.7) ** 2)
  const plant = brake || (!pushing && !m.stroke)
  m.plant = mix(m.plant, plant ? 1 : 0, ease(brake ? 16 : 9, dt))
  m.edge = mix(m.edge, steer * 0.55, ease(10, dt))
  const yaw = m.yaw + m.edge * dt * (3.4 - 0.24 * speed)
  const grade = dx * Math.sin(yaw) + dz * Math.cos(yaw)
  const gravity = (g * grade) / Math.hypot(1, grade)
  // The loose boot holds a traverse and arrests a backwards slide. On
  // steeper snow feather the edge before outrunning the pushing foot.
  const check = clamp((speed - 4.1) / 1.15)
  const resistance = g * drag + depth * speed * 0.36 + speed ** 2 * 0.03
  const hold = Math.max(check, m.plant)
  const force =
    gravity + m.push * 13.2 * grip - resistance - hold * (Math.max(0, gravity) + (brake ? 6.5 : 2.65))
  groundVelocity(m, yaw, !speed && plant ? 0 : Math.max(0, speed + force * dt), dx, dz)
  return !brake && previous < 0.22 && m.stroke >= 0.22
}

// Positive angles load the left edge in the direction of travel. The
// ankles tip the deck first. The hips follow as the edge takes the load.
function loadEdge(m, dt, force, grip, tracking, stop) {
  const limit = 0.43 + 0.4 * grip
  const angle = Math.atan(force)
  const cant = clamp(angle * 1.09, -limit, limit)
  const lead = 2.9 * Math.abs(cant - m.cant) - 0.48 * Math.abs(cant) - 0.47 * stop
  m.transfer = mix(m.transfer, tracking * clamp(lead, -1, 1), ease(11, dt))
  m.cant = mix(m.cant, cant, ease(19, dt))
  m.lean = mix(m.lean, cant * (0.69 + 0.12 * tracking), ease(12, dt))
}

export function releaseEdge(m, dt) {
  const decay = Math.exp(-dt * 11)
  m.cant *= decay
  m.lean *= decay
  m.transfer *= decay
  m.twist *= decay
  m.braking *= decay
}

// The snow takes up the last few degrees of rotation over both feet.
// A critically damped spring preserves the angle and lets a spinning
// board travel a little farther before the sidecut straightens it.
function settleBoard(m, dt, grip) {
  if (!m.skidAngle && !m.spinRate) return
  const rate = 9 + 7 * grip
  const decay = Math.exp(-dt * rate)
  const step = (m.spinRate + m.skidAngle * rate) * dt
  m.skidAngle = (m.skidAngle + step) * decay
  m.spinRate = (m.spinRate - step * rate) * decay
  if (Math.abs(m.skidAngle) + Math.abs(m.spinRate) < 0.0001) m.skidAngle = m.spinRate = 0
}

// The box and the open piste share the same aerodynamic resistance.
// Air resistance grows more sharply above 130 km/h, without clipping
// speed on a pitch change, a landing or a long steep face.
export function boardDrag(speed, tuck, stop = 0) {
  const area = mix(0.00285 + 0.00075 * clamp((speed - 10) / 5), 0.00185, tuck)
  return mix(area, 0.0086, stop) * speed ** 2 + 0.015 * Math.max(0, speed - 36) ** 2
}

// Emphasise the fall line once gliding. Use the signed pitch under the
// board, so traverses get no boost and climbs pay it back.
export function pitchAcceleration(pitch, glide) {
  const steep = clamp((Math.abs(pitch) - 0.12) / 0.3)
  return g * pitch * (1 + 0.2 * steep * glide)
}

export function rideStep(m, dt, slope, steer, tuck, brake, surface, charge = 0) {
  const { dx, dz } = slope
  const { grip, roughness, drag, powder, depth, wetness } = snowUnderfoot(surface)
  const normalLength = Math.hypot(dx, 1, dz)
  const normalLoad = g / normalLength
  const initial = dx * Math.sin(m.yaw) + dz * Math.cos(m.yaw)
  const metric = Math.hypot(1, initial)
  const speed = m.speed * (m.metric || metric)
  settleBoard(m, dt, grip)
  const tracking = clamp(speed / 3.8)
  const input = clamp(steer, -1, 1)
  // Twisting against the loaded edge gives a head start on release.
  if (charge || m.wind) {
    m.wind = mix(m.wind, input * clamp(charge / 0.32), ease(14, dt))
    if (!charge && Math.abs(m.wind) < 0.001) m.wind = 0
  }
  // Release the old edge first. Knees and torso still follow the actual
  // force on the snow, so a quick change of line doesn't snap the pose.
  const skis = m.skis
  const response = !input ? 23 : m.edge * input < 0 ? 26 : skis ? 19 : 14.8
  m.edge = mix(m.edge, input, ease(response - powder * 2.6, dt))
  const pressure = Math.abs(m.edge)
  if (!brake && pressure > 0.12) m.skid = Math.sign(m.edge)
  // A diagonal stick pull can choose a side from straight running.
  // Commit to that edge until release, even if steering crosses centre.
  if (brake && m.braking < 0.06 && Math.abs(m.slip) < 0.3) {
    if (pressure > 0.12) m.skid = Math.sign(m.edge)
    else if (Math.abs(input) > 0.12) m.skid = Math.sign(input)
    else if (Math.abs(m.cant) > 0.12) m.skid = Math.sign(m.cant)
  }
  m.braking = mix(m.braking, Number(brake) || 0, ease(brake ? 12 : 15, dt))
  m.brakeTime = brake ? m.brakeTime + dt : Math.max(0, m.brakeTime - 2 * dt)
  const stop = m.braking * (brake ? 1 : clamp(speed / 1.5))
  // A quick check on the steering side pivots through the corner.
  // A longer pull, or braking in a straight line, sets a full stop.
  const check = clamp((0.38 - m.brakeTime) / 0.18) * clamp(input * m.skid * 2) * tracking
  const nose = m.edge * tracking * (0.11 + 0.19 * (1 - grip) + 0.04 * pressure) * (skis ? 0.52 : 1)
  let target = mix(nose, m.skid * (1.31 - 0.72 * check), m.braking)
  if (brake && speed < 3.8 && normalLength > 1.001) {
    // Settle onto the nearest contour regardless of which way the rider
    // approached it. Both directions along the contour are valid.
    const contour = Math.atan2(dx, dz) + Math.PI / 2
    const delta = 2 * (contour - m.yaw - m.slip)
    const align = 0.5 * Math.atan2(Math.sin(delta), Math.cos(delta))
    target = mix(target, m.slip + align, stop ** 3 * (1 - tracking))
  }
  m.slip += clamp(wrap(target - m.slip) * ease(brake ? 13 : 19, dt), -6.2 * dt, 6.2 * dt)
  // Limit the shoulder turn when velocity reverses underneath the rider.
  const twist = clamp(m.slip, -Math.PI / 2, Math.PI / 2)
  m.twist += clamp(twist - m.twist, -6.2 * dt, 6.2 * dt)
  m.chatter = roughness * clamp(speed / 13) * (0.44 + 0.36 * pressure + 0.2 * stop)
  const pushing = tuck && !brake
  const low = pushing ? clamp((speed - 3) / 4) * (1 - 0.38 * pressure) : 0
  m.tuck = mix(m.tuck, low, ease(4.6, dt))

  // As momentum runs out, support the component of gravity across the
  // deck. This keeps the uphill edge set even with no steering input.
  const skid = m.slip + m.skidAngle
  const uphill = dz * Math.sin(m.yaw + skid) - dx * Math.cos(m.yaw + skid)
  const hold = stop * uphill
  if (brake && speed < 0.12) {
    if (skis) m.stroke = m.push = 0
    loadEdge(m, dt, hold, grip, 0, stop)
    groundVelocity(m, m.yaw, 0, dx, dz)
    return
  }

  // Rotate momentum in the tangent plane. A finite sidecut radius limits
  // tight turns at low speed and available edge force limits them at speed.
  // Changing heading or pitch alone cannot create kinetic energy.
  // Short turns at learning speed keep the original sidecut. At racing
  // speeds a loaded edge bites harder, while a small input still trims
  // the line without the abrupt scrub of a full carve.
  const tilled = slope.tilled || 0
  const fast = clamp((speed - 12) / 24) * (1 - tilled)
  const purchase = (12.8 + 8.6 * fast) * grip * (skis ? 1.22 - 0.16 * powder : 1 + 0.09 * powder)
  const radius = (skis ? 1.86 : 2.1) + (speed * speed) / purchase
  const angular = speed / radius + 0.92 * (1 - tracking)
  const rate = m.edge * angular * (1 + (1.3 * check - 0.58) * stop)
  const turn = (rate * dt * metric ** 2) / normalLength
  const middle = m.yaw + turn * 0.5
  const sx = Math.sin(middle),
    sz = Math.cos(middle)
  const grade = dx * sx + dz * sz
  const cross = dx * sz - dz * sx
  const stretch = Math.hypot(1, grade)

  // Project gravity onto two orthogonal tangents, along the course and
  // across it. Without momentum, both components act freely. At speed a
  // planted edge resists the cross-slope force and holds a traverse.
  // Keep the braking edge planted through the last metre. Free lateral
  // drift here can swing the nose downhill in a single frame at rest.
  const bite = mix(tracking * clamp((0.79 + 0.24 * pressure) * grip), 1, stop * (1 - tracking))
  const pitch = grade / stretch
  const glide = clamp((speed - 5) / 4) * (1 - 0.8 * powder) * (1 - stop) * (1 - tilled)
  // Short double-pole strokes can carry skis across a runout without
  // opening a binding. Fade the drive away entirely by gliding speed.
  let thrust = 0
  if (skis) {
    const plant = pushing && !charge && speed < 4.65 && pitch > -0.13 && pitch < 0.1
    m.stroke = plant ? (m.stroke + dt * 1.3) % 1 : 0
    m.push = plant ? Math.sin(Math.PI * clamp(m.stroke * 1.8)) ** 2 : 0
    thrust = m.push * 9.4 * clamp(1 - (speed / 4.65) ** 2)
  }
  const along = speed + dt * (pitchAcceleration(pitch, glide) + thrust)
  const lateral = (dt * normalLoad * cross * (1 - bite)) / stretch
  const vx = sx * along + ((sz + dz * grade) * lateral) / normalLength
  const vz = sz * along - ((sx + dx * grade) * lateral) / normalLength
  const heading = Math.atan2(vx, vz) + turn * 0.5

  // Kinetic friction scales with normal force. Cutting a furrow in
  // unpacked snow costs speed even when running straight. The quadratic
  // term gives each grade a terminal speed without an artificial cap.
  const base = normalLoad * mix(Math.min(0.016, drag), drag, tracking) * (1 - glide * 0.32)
  const plough = depth * speed * (0.118 + 0.046 * wetness + 0.0037 * speed)
  // Raked jump approaches retain their shaper's original speed curve.
  // Never take speed off in one tick or clamp the entry to a kicker.
  const resistance = boardDrag(speed, m.tuck, stop)
  const air = tilled
    ? mix(resistance, (0.0066 - 0.0028 * m.tuck + 0.002 * stop) * speed ** 2, tilled)
    : resistance
  // Rolling into a moderate arc carries more speed than forcing a hard
  // turn at full pressure. Preserve the drag of sustained racing turns.
  // Link clean edges to carry momentum into the next turn. Only
  // reduce the carving loss. A slide, brake or tuck gains no thrust.
  const clean = clamp((m.linked - 1) / 4) * clamp(1.5 - Math.abs(skid) * 3) * (1 - stop)
  const carve =
    pressure ** 2 *
    tracking *
    (0.52 + 0.96 * (1 - grip) + 3.25 * fast) *
    (0.65 + 0.35 * pressure) *
    (skis ? 0.85 + 0.25 * powder : 1) *
    (1 - 0.28 * clean)
  // With a broadside stop the rider loads the uphill edge harder as the
  // pitch increases. Powder gives way under that edge but piles up in front.
  const dig = 0.45 * clamp(grade / stretch)
  const across = Math.sin(skid)
  const dragEdge = stop * (0.56 + 0.44 * Math.abs(across))
  const scrape =
    dragEdge * (normalLoad * (0.93 - 0.12 * powder - 0.055 * roughness) + g * dig) * (1 - 0.54 * check)
  // Resolve the turn and braking reactions onto the same edge. Gravity
  // supplies some of the turn downhill, and opposes it on a traverse.
  const side = (speed * rate) / normalLoad - (cross * bite) / stretch
  const load = side * Math.cos(skid) + (scrape / normalLoad) * across
  loadEdge(m, dt, mix(load, hold, stop * (1 - tracking)), grip, tracking, stop)
  const loss = base + air + plough + carve + scrape + speed * 1.9 * Math.sin(m.skidAngle) ** 2
  const next = Math.max(0, Math.hypot(along, lateral) - loss * dt)
  const yaw = next ? m.yaw + wrap(heading - m.yaw) : m.yaw + turn
  // At rest gravity can redirect the velocity by half a turn in one
  // tick. Let the board sideslip until the nose catches up.
  if (speed < 1.5) m.slip = wrap(m.slip - wrap(yaw - m.yaw - turn) * (1 - speed / 1.5))
  groundVelocity(m, yaw, next, dx, dz)
}

export function resetFlip(m) {
  m.flip = m.flipDirection = m.flipStart = m.flipDuration = m.flipLock = 0
  m.flipDenied = ''
}

export function launch(m, slope, charge, surface, held = 0) {
  const { dx, dz } = slope
  const { depth } = snowUnderfoot(surface)
  const pop = (2.54 + 2.02 * clamp(charge / 0.75)) * (1 - 0.42 * depth)
  const normal = (0.55 * pop) / Math.hypot(1, dx, dz)
  // Take off from the actual tangent. A part of the extension is vertical,
  // the rest pushes away from the slope along the contact normal.
  m.vertical = -dx * m.vx - dz * m.vz + 0.45 * pop + normal
  m.vx += dx * normal
  m.vz += dz * normal
  m.speed = Math.hypot(m.vx, m.vz)
  if (m.speed > 0.05) m.yaw += wrap(Math.atan2(m.vx, m.vz) - m.yaw)
  m.groundSpeed = Math.hypot(m.speed, m.vertical)
  m.coastingAir = false
  m.landing = null
  m.spinRate = 4.8 * m.wind
  resetFlip(m)
  // A tuck or a brake carried over the lip isn't a trick request.
  m.flipLock = Math.sign(held)
  if (charge >= 0.45) m.flipDuration = 0.71 + 0.07 * (1 - clamp(charge / 0.75))
  m.flightTime = m.grab = m.grasp = m.grabTime = 0
  m.lift = 0.003
  m.impact = 0
}

// At a convex break in the slope, carry the velocity from the snow under
// the back half of the board. Let the knees take small changes in grade.
// A longer probe alone would lift the board before reaching the crest.
export function crest(m, H, [x, z], height, dt) {
  if (m.speed < 8) return
  const sample = (t) => H(x + m.vx * t, z + m.vz * t)
  const pitch = (height - sample(-0.68 / m.speed)) / 0.68
  // At the last contact, use the tangent under the tail in place of the
  // smoothed fall line. Reorient the same momentum without adding a pop.
  const metric = Math.hypot(1, pitch)
  const speed = m.metric ? m.groundSpeed / metric : m.speed
  const ratio = speed / m.speed
  const vertical = pitch * speed
  const clearance = (t) => height + (vertical - 0.5 * g * t) * t - sample(t * ratio)
  if (clearance(dt) <= 0.004 || clearance(0.16) < 0.14) return
  m.vx *= ratio
  m.vz *= ratio
  m.speed = speed
  m.metric = metric
  m.groundSpeed = speed * metric
  m.lift = 0.001
  m.vertical = vertical
  m.coastingAir = true
  resetFlip(m)
  m.landing = null
  m.flightTime = m.spinRate = 0
  m.impact = 0
}

// A fresh fore/aft tap commits to one turn. Allow the stick to drift a
// little around centre. Check the local trajectory once at initiation so
// rising snow or a late start can still catch a rider short on landing.
function flipInAir(m, dt, input, closing) {
  if (!m.flipDirection) {
    if (Math.abs(input) < 0.25) m.flipLock = 0
    if (Math.abs(input) < 0.58 || Math.sign(input) === m.flipLock || m.flipDenied) return
    const remaining = (Math.sqrt(closing ** 2 + 2 * g * Math.max(0, m.lift)) - closing) / g
    if (!m.flipDuration || remaining < 0.54) {
      m.flipDenied = m.flipDuration ? 'late' : 'charge'
      return
    }
    m.flipDirection = Math.sign(input)
    m.flipStart = m.flightTime - dt
  }
  // Gather the knees, rotate fastest while tucked, open to spot the snow.
  const u = clamp((m.flightTime - m.flipStart) / m.flipDuration)
  const ramp = 0.18
  const end = Math.min(u, 1 - u)
  const arc = (end < ramp ? end ** 2 / (2 * ramp) : end - ramp / 2) / (1 - ramp)
  m.flip = m.flipDirection * 2 * Math.PI * (u <= 0.5 ? arc : 1 - arc)
}

// Steering controls rotation independently of the flight path. Opening
// up bleeds speed over roughly a tenth of a second. Countersteering
// checks a spin faster, but cannot reverse it in one step.
function rotateInAir(m, dt, steer, grab, closing, flip) {
  m.edge *= Math.exp(-dt * 5)
  m.slip *= Math.exp(-dt * 8)
  m.wind *= Math.exp(-dt * 15)
  m.flightTime += dt
  if (m.coastingAir) return
  flipInAir(m, dt, flip, closing)
  let target = spinSpeed * clamp(steer, -1, 1)
  let response = target * m.spinRate < 0 ? 14 : 10.8
  if (!target) {
    // Open up when the board comes into line. This can brake a
    // rotation but never steers the rider towards a scoring angle.
    const across = Math.sin(m.spin - m.spinRate * 0.025)
    response = 7.8 + 16 * clamp(1.22 - Math.abs(across) * 1.32)
  } else if (m.lift > 0 && closing > 0 && m.spinRate * target > 0) {
    // Estimate the remaining flight against the local slope. Extend
    // the legs if the board is about to turn past the direction of travel.
    // A held input still turns all the way through contact.
    const left = (2 * m.lift) / (closing + Math.sqrt(closing * closing + 2 * g * m.lift))
    const ahead = m.spin + left * m.spinRate
    const past = Math.sign(target) * (ahead - Math.round(ahead / Math.PI) * Math.PI)
    const extend = clamp((0.25 - left) / 0.11) * clamp(past / 0.6) * clamp((Math.PI / 2 - past) / 0.5)
    if (Math.abs(ahead) > Math.PI / 2) target *= 1 - 0.78 * extend
  }
  const change = (target - m.spinRate) * ease(response, dt)
  m.spin += target * dt - change / response
  m.spinRate += change
  // A tap commits to a grab. The hand needs time to reach the edge.
  if (grab && m.grab !== grab) {
    m.grab = grab
    m.grabTime = 0
  }
  m.grasp = m.grab * clamp((m.lift - 0.08) / (0.24 + 0.32 * clamp((closing - 1.35) / 2.55)))
  m.grabTime += dt * Math.abs(m.grasp)
}

// Integrate in world space. A landing on falling terrain happens later
// than a landing on rising terrain, even at the same takeoff speed.
export function fly(m, dt, oldHeight, newHeight, slope, steer = 0, grab = 0, flip = 0) {
  releaseEdge(m, dt)
  const clearance = m.lift,
    launchSpeed = m.vertical
  m.lift += oldHeight - newHeight + dt * (launchSpeed - g * dt * 0.5)
  m.vertical -= g * dt
  m.groundSpeed = Math.hypot(m.speed, m.vertical)
  if (m.lift > 0) {
    rotateInAir(m, dt, steer, grab, (clearance - m.lift) / dt, flip)
    return false
  }
  // Intersect the parabola with the snow crossed during this tick, rather
  // than using extra falling time after the board has already touched down.
  const relative = launchSpeed + (oldHeight - newHeight) / dt
  const time = (relative + Math.sqrt(relative * relative + 2 * g * clearance)) / g
  rotateInAir(m, time, steer, grab, -relative, flip)
  const vertical = launchSpeed - g * time
  // The knees absorb the component into the landing surface. Preserve
  // tangent velocity, including downhill speed earned during the flight.
  const dx = slope?.dx ?? 0,
    dz = slope?.dz ?? 0
  const n = Math.hypot(1, dx, dz)
  const contact = -(vertical + dx * m.vx + dz * m.vz) / n
  m.impact = Math.max(0, contact)
  const impulse = contact / n
  m.vx += dx * impulse
  m.vz += dz * impulse
  m.speed = Math.hypot(m.vx, m.vz)
  if (m.speed > 0.05) m.yaw += wrap(Math.atan2(m.vx, m.vz) - m.yaw)
  m.groundSpeed = Math.hypot(m.speed, dx * m.vx + dz * m.vz)
  m.metric = m.speed > 0 ? m.groundSpeed / m.speed : 1
  m.lift = m.vertical = 0
  return true
}

// Remove only the component pointing into the contact. Repeated face
// contacts must never compound a slowdown along the tangent.
export function deflect(m, x, z) {
  const length = Math.hypot(x, z)
  if (length < 0.000001) return 0
  const nx = x / length,
    nz = z / length
  const impact = Math.max(0, -m.vx * nx - m.vz * nz)
  m.vx += nx * impact
  m.vz += nz * impact
  m.speed = Math.hypot(m.vx, m.vz)
  m.groundSpeed = m.speed * (m.metric || 1)
  if (m.speed > 0.12) m.yaw += wrap(Math.atan2(m.vx, m.vz) - m.yaw)
  return impact
}
