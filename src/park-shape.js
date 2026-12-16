import { clamp, mix } from './geometry.js'
import { fallLine } from './motion.js'
import { at, bearing, point } from './routes.js'

const radians = Math.PI / 180
const smooth = (a, b, x) => {
  const t = clamp((x - a) / (b - a))
  return t * t * (3 - 2 * t)
}

// Three tabletops on the left of Baby dx, where the piste is straight and
// nearly 40 m wide. Distances are metres along the run. Angles are from the
// horizontal. A rider who drops in and lets the board run reaches each lip
// at about 15, 17 and 19 m/s, and comes down on the landing ramp.
export const sestrierePark = {
  run: 'Baby dx',
  offset: 9.6,
  gate: 74,
  features: [
    {
      name: 'Blue kicker',
      size: 'S',
      color: 0x177dcc,
      lip: 90,
      ramp: 4.8,
      up: 2,
      width: 5,
      deck: 6.5,
      deckGrade: 6.5,
      land: 21.5,
      landWidth: 7.6,
    },
    {
      name: 'Red kicker',
      size: 'M',
      color: 0xdb3014,
      lip: 142,
      ramp: 6.6,
      up: 2.5,
      width: 5.4,
      deck: 9.5,
      deckGrade: 8,
      land: 23,
      landWidth: 8.4,
    },
    {
      name: 'Black kicker',
      size: 'L',
      color: 0x112638,
      lip: 201,
      ramp: 8,
      up: 4.5,
      width: 5.8,
      deck: 13,
      deckGrade: 6,
      land: 23.5,
      landWidth: 9,
    },
  ],
}

// Height of the cut behind the lip, and the last straight metre of ramp
// that sets the takeoff angle. Batter is the slope of the shaped sides.
export const lipStep = 0.3
export const lipRun = 0.42
const straight = 1.1
const batter = 1
const shoulder = 0.55
const knuckle = 2.6

// A maximum with a rounded inside corner. Outside the fillet it returns
// the larger height exactly, so untouched piste keeps its survey height.
function fillet(a, b, r) {
  const d = r - Math.abs(a - b)
  return Math.max(a, b) + (d > 0 ? (d * d) / (4 * r) : 0)
}

// Height along the centre line, relative to the snow where the ramp starts.
// The run-in follows the hill, bends up along a constant radius and holds
// its angle to the lip. The deck falls more gently than the hill, rolls
// over the knuckle and continues down the landing ramp.
function section(spec, entryGrade) {
  const { ramp, deck } = spec
  const up = Math.tan(spec.up * radians)
  const a = Math.sin(Math.atan(entryGrade)),
    b = Math.sin(spec.up * radians)
  const arc = ramp - straight
  const radius = arc / (a + b)
  const rise = radius * (Math.sqrt(1 - a * a) - Math.sqrt(1 - b * b))
  const lip = rise + up * straight
  const deckGrade = Math.tan(spec.deckGrade * radians),
    landGrade = Math.tan(spec.land * radians)
  function surface(u) {
    if (u <= -ramp) return -entryGrade * (u + ramp) + 0.05 * (u + ramp)
    if (u < -straight) {
      const t = (u + ramp) / arc
      return radius * (Math.sqrt(1 - a * a) - Math.sqrt(1 - ((a + b) * t - a) ** 2))
    }
    return lip + up * Math.min(u, 0)
  }
  function beyond(u) {
    const cut = lipStep * smooth(0, lipRun, u)
    // Integrate the change of grade over the knuckle.
    const t = clamp((u - deck + knuckle) / (2 * knuckle))
    const past = Math.max(0, u - deck - knuckle)
    const bend = (landGrade - deckGrade) * (knuckle * t * t + past)
    return lip - cut - deckGrade * u - bend
  }
  return {
    lip,
    up,
    profile: (u) => (u <= 0 ? surface(u) : beyond(u)),
    // The ramp carried on past the lip, for the board's last contact.
    extended: (u) => (u <= 0 ? surface(u) : lip + up * u),
  }
}

function build(spec, line, offset, ground) {
  const axis = bearing(at(line, spec.lip - 24), at(line, spec.lip + 24))
  const origin = point(at(line, spec.lip), axis + Math.PI / 2, offset)
  const sin = Math.sin(axis),
    cos = Math.cos(axis)
  const place = (u, v) => [origin[0] + sin * u + cos * v, origin[1] + cos * u - sin * v]
  const local = (x, z) => {
    const dx = x - origin[0],
      dz = z - origin[1]
    return [sin * dx + cos * dz, cos * dx - sin * dz]
  }
  const { ramp, deck, width, landWidth } = spec
  const snow = (u, v = 0) => ground(...place(u, v))
  // Fit the approach over a few metres so a dimple in the survey cannot
  // tip the run-in. Cross slope blends from the piste to a level lip.
  const entry = (snow(-ramp - 7) - snow(-ramp + 1)) / 8
  const across = (u) => (snow(u, 3) - snow(u, -3)) / 6
  const start = snow(-ramp)
  const shape = section(spec, entry)
  const bank = across(-ramp)
  // Stop once the landing has met the hill, with room for its fillet.
  let end = deck
  while (end < deck + 60 && start + shape.profile(end) > snow(end) - 0.9) end += 0.5
  const exit = end
  const runout = across(exit - 2)
  function tilt(u) {
    return u < 0 ? bank * (1 - smooth(-ramp, -straight, u)) : runout * smooth(deck + 4, exit, u)
  }
  const halfWidth = (u) =>
    u <= 0
      ? width / 2 + 0.7 * smooth(-1.5, -ramp, u)
      : mix(width, landWidth, smooth(0.2, 3, u)) / 2 + 0.9 * smooth(deck + 6, exit, u)
  // Let the shaped snow run out well below the hill at both ends.
  const reach = [-ramp - 8, exit]
  const half = Math.max(width, landWidth) / 2 + 0.9 + 6
  function height(u, v, base, curve = shape.profile) {
    const over = Math.max(0, Math.abs(v) - halfWidth(u))
    const turn = shoulder * batter
    const side = over < turn ? (over * over) / (2 * shoulder) : batter * (over - turn / 2)
    const top = start + curve(u) + tilt(u) * v - side
    if (top < base - 0.9) return base
    // A long, soft compression at the foot of the landing. Tighter toes
    // along the shaped sides where a rider never needs to cross them.
    const soft = mix(0.28, 0.85, smooth(deck, exit, u) * smooth(1.2, 0, over))
    return fillet(top, base, soft)
  }
  const covers = (u, v) => u > reach[0] && u < reach[1] && Math.abs(v) < half
  const up = shape.up
  return {
    ...spec,
    axis,
    origin,
    place,
    local,
    covers,
    height,
    halfWidth,
    reach,
    half,
    exit,
    profile: shape.profile,
    extended: shape.extended,
    start,
    grade: entry,
    lipHeight: start + shape.lip,
    // Downhill gradient of the takeoff, in world axes.
    takeoff: { dx: -up * sin, dz: -up * cos, grade: up, yaw: axis + Math.PI },
    heading: [sin, cos],
  }
}

// The shaped snow is only ever added on top of the surveyed hill. Every
// consumer of the height sees the same jumps: board, camera, spray, falls.
export function parkShape(line, ground, spec = sestrierePark) {
  const features = spec.features.map((f) => build(f, line, spec.offset, ground))
  const bounds = features.reduce(
    (b, f) => {
      for (const u of f.reach)
        for (const v of [-f.half, f.half]) {
          const [x, z] = f.place(u, v)
          b = [Math.min(b[0], x), Math.min(b[1], z), Math.max(b[2], x), Math.max(b[3], z)]
        }
      return b
    },
    [Infinity, Infinity, -Infinity, -Infinity],
  )
  const outside = (x, z) => x < bounds[0] || x > bounds[2] || z < bounds[1] || z > bounds[3]
  function find(x, z) {
    if (outside(x, z)) return null
    for (const f of features) {
      const [u, v] = f.local(x, z)
      if (f.covers(u, v)) return { f, u, v }
    }
    return null
  }
  function height(x, z) {
    const base = ground(x, z)
    const hit = find(x, z)
    return hit ? hit.f.height(hit.u, hit.v, base) : base
  }
  const lift = (x, z) => height(x, z) - ground(x, z)

  // The kicker under the board, until the moment it leaves the lip.
  function ramp([x, z], margin = 0.35) {
    const hit = find(x, z)
    if (!hit || hit.u > 0 || hit.u < -hit.f.ramp) return null
    return Math.abs(hit.v) <= hit.f.width / 2 + margin ? hit : null
  }
  // A central difference across the lip would average the ramp with the
  // deck behind it and drop the nose before takeoff. The board is stiff.
  // Let it run out along the ramp until its last contact.
  function slope(surface, p, d = 1.45) {
    const hit = ramp(p)
    if (!hit || hit.u < -d) return fallLine(surface, p, d)
    const { f } = hit
    return fallLine((x, z) => f.height(...f.local(x, z), ground(x, z), f.extended), p, d)
  }
  // Will this step carry the rider over the lip?
  function lip(p, { vx, vz }, dt) {
    const hit = ramp(p)
    if (!hit) return null
    const { f, u } = hit
    const ahead = vx * f.heading[0] + vz * f.heading[1]
    return ahead > 2.5 && u + ahead * dt >= 0 ? f : null
  }
  // Positions across the whole park, in the same metres as the run.
  const axis = features[0].axis
  const lane = (s, v) => point(at(line, s), axis + Math.PI / 2, v)
  function strip(a, b, thickness) {
    const yaw = bearing(a, b)
    const length = Math.hypot(b[0] - a[0], b[1] - a[1])
    return [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, thickness, length, yaw]
  }
  // Guests on the piste stay out of the jump lane. The first box steers
  // them across before the gate, the second holds them clear of the snow.
  const last = features.at(-1)
  const keepOut = [
    strip(lane(spec.gate - 36, 18.5), lane(spec.gate - 7, 1), 0.5),
    strip(lane(spec.gate - 8, 12.6), lane(last.lip + last.exit + 5, 12.6), 23.2),
  ]
  return { line, spec, features, height, lift, find, ramp, slope, lip, bounds, axis, lane, strip, keepOut }
}
