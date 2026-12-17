import { clearRange } from './contacts.js'
import { clamp, mix } from './math.js'
import { smooth } from './lift-system.js'
import { ease } from './motion.js'
import { wrap } from './routes.js'

// See a change of grade before it reaches the board. The longer baseline
// filters small undulations without following the roll of a carving rider.
export function slopeAhead(height, [x, z], angle, rush = 0) {
  const s = Math.sin(angle),
    c = Math.cos(angle)
  const back = height(x - s * 4, z - c * 4)
  const distance = 8 + 9 * rush
  const ahead = height(x + s * distance, z + c * distance)
  return Math.atan((back - ahead) / (4 + distance))
}

export function followSlope(previous, target, dt) {
  if (previous == null) return target
  return previous + clamp((target - previous) * ease(5.4, dt), -1.12 * dt, 1.12 * dt)
}

// Raise the lens just enough to see over convex snow and terrace steps.
// Use the entire diagonal from the rider to the actual shoulder position.
function groundLimit(height, p, x, z, base) {
  const n = Math.ceil(Math.hypot(x, z) / 0.8)
  let floor = -Infinity
  for (let i = 1; i <= n; i++) {
    const t = i / n
    const snow = height(p[0] + x * t, p[1] + z * t)
    floor = Math.max(floor, base + (snow + 0.24 + 0.74 * t * t - base) / t)
  }
  return floor
}

export function chaseView(
  state,
  dt,
  {
    p,
    angle,
    desired,
    shoulder,
    speed = 0,
    lower = 0,
    height,
    ground,
    air,
    slope,
    fall,
    pullback,
    walk,
    skating,
    lookUp,
    boxes,
    walls,
    trees,
    towers,
  },
) {
  const sin = Math.sin(angle),
    cos = Math.cos(angle)
  const down = fall?.tilt ?? 0
  const base = ground + air + (walk ? 1.04 : 0.94 - 0.53 * down)
  const rise = Math.sin(slope) * 0.82
  const high = ground + 2.13 + air * 0.62 + pullback * 0.32 - lower
  const side = shoulder * (1 - 0.7 * down)
  // Try the open-slope composition first. If the shoulder would catch
  // a corner, tuck it in and sweep again along the corrected sight line.
  let y
  function limitAt(yaw, shift) {
    return Math.min(
      clearRange(p, yaw, desired, boxes, trees, shift, base, y, height),
      clearRange(p, yaw, desired, walls, towers, shift),
    )
  }
  function sweep(shift) {
    const x = -sin * desired - cos * shift,
      z = -cos * desired + sin * shift
    y = Math.max(high + desired * rise, groundLimit(height, p, x, z, base))
    return limitAt(angle, shift)
  }
  let limit = sweep(side)
  const target = side * smooth(1.1, desired, limit)
  const prior = state.shift ?? target
  state.shift = mix(prior, target, ease(target < prior ? 16 : 4, dt))
  if (Math.abs(state.shift - side) < 0.002) state.shift = side
  else limit = sweep(state.shift)

  // Pull in immediately to stay outside solids. Let the closest point
  // pass before opening back out between closely spaced trees.
  const previous = state.range ?? limit
  const turn = wrap(angle - (state.angle ?? angle))
  state.angle = angle
  let targetRange = limit
  // Anticipate an orbit around a post or wall. At riding speed the
  // centre of that orbit will already have moved past nearby trees.
  const preview = 0.16 * smooth(4.5, 0.5, speed)
  if (dt && preview && Math.abs(turn) > dt * 0.35 && Math.abs(turn) < 0.35) {
    const ahead = angle + clamp((turn * preview) / dt, -0.4, 0.4)
    targetRange = Math.min(limit, limitAt(ahead, state.shift) + 0.15)
  }
  if (previous - targetRange > dt) state.hold = 0.105
  else state.hold = Math.max(0, (state.hold || 0) - dt)
  const exit = mix(1.3, skating ? 2.5 : 4.6, smooth(0.3, 2.5, previous))
  const rate = targetRange < previous ? 11 : state.hold ? 0 : exit
  const opening = Math.min(previous + 10 * dt, mix(previous, targetRange, ease(rate, dt)))
  state.range = Math.max(0.02, Math.min(limit, opening))
  const range = state.range
  const shift = state.shift * (range / desired)
  const tight = smooth(3.5, 0.65, range)
  // The shortened boom stays on or above the swept segment. Pivot up
  // over the helmet in the last metre so the character stays on screen.
  const eye = Math.max(
    mix(base, y, range / desired),
    mix(high + rise * range, ground + air + (walk ? 2.44 : 2.64), tight),
  )
  const focus = ground + air * 0.8 + (walk ? 1.05 : 1.36 - down * 0.68)
  const center = ground + air + (walk ? 0.9 : 0.78 - down * 0.32)
  const drop = eye - mix(focus, center, tight)
  const aim = eye - range * (drop / (range + 0.1 * tight) - lookUp)
  return { range, shift, eye, aim, widen: 15 * tight }
}
