import { clamp, mix } from './geometry.js'
import { fallLine, motion, rideStep, tick } from './motion.js'
import { at, bearing, nearest, point, widthAt, wrap } from './routes.js'

const radians = Math.PI / 180
const smooth = (a, b, x) => {
  const t = clamp((x - a) / (b - a))
  return t * t * (3 - 2 * t)
}

// Where the park stands. This is the only thing to change to move it. `run`
// is the name of a piste, or its index where two share a name. `gate` is in
// metres from the top. `offset` is the middle of the jumps, positive to the
// rider's left. Leave it out to use as much of the width as guests can spare.
// `slim` builds narrower jumps and keeps the furniture off the open side.
export const parkSites = {
  // The Phase 1 section, 70 to 280 m. It narrows to 15 m beside the red
  // landing, and guests keep at least 5.5 m all the way past.
  standard: { park: 'Snowpark Sestriere', area: 'Sestriere', run: 55, gate: 70, offset: 2.5, slim: true },
  babyDx: { park: 'Snowpark Sestriere', area: 'Sestriere', run: 'Baby dx', gate: 74, offset: 9.6 },
}
export const parkSite = parkSites.standard

// Where the box stands. This is the only thing to change to move it. `at` is
// the front edge of the deck in metres from the top of the run, and `offset`
// its middle, positive to the rider's left. See `boxShape` for the rest.
export const boxSite = { name: 'Baby dx box', run: 19, at: 96, offset: 9 }

// Three tabletops, without a hill. `runIn` is the clear piste before each
// ramp. Angles are in degrees from the hill under them: the lip points
// `kick` above it, the deck falls `ease` less and the landing `drop` more.
// Tables are drawn for a rider who reaches the lip at `pace` in m/s.
export const jumpLine = [
  {
    name: 'Blue kicker',
    size: 'S',
    color: 0x177dcc,
    runIn: 11.2,
    ramp: 4.8,
    kick: 16.6,
    width: 5,
    deck: 6.5,
    ease: 8.1,
    drop: 6.9,
    landWidth: 7.6,
    pace: 15.5,
  },
  {
    name: 'Red kicker',
    size: 'M',
    color: 0xdb3014,
    runIn: 20.9,
    ramp: 6.6,
    kick: 18.7,
    width: 5.4,
    deck: 9.5,
    ease: 8.2,
    drop: 6.8,
    landWidth: 8.4,
    pace: 17.1,
  },
  {
    name: 'Black kicker',
    size: 'L',
    color: 0x112638,
    runIn: 16.5,
    ramp: 8,
    kick: 19,
    width: 5.8,
    deck: 13,
    ease: 8.5,
    drop: 9,
    landWidth: 9,
    pace: 18.4,
  },
]

// The same jumps for a narrow piste. Less snow flares out at either end
// and the sides are cut steeper.
const slimWidths = { S: [3.4, 4.2], M: [3.6, 4.2], L: [3.8, 4.4] }
export const slimLine = jumpLine.map((jump) => {
  const [width, landWidth] = slimWidths[jump.size]
  return { ...jump, width, landWidth, flare: 0.3, batter: 1.2 }
})

// Height of the cut behind the lip, and the last straight metre of ramp
// that sets the takeoff angle.
export const lipStep = 0.3
export const lipRun = 0.42
const straight = 1.1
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
  const { ramp, deck, width, landWidth, flare = 1, batter = 1 } = spec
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
      ? width / 2 + 0.7 * flare * smooth(-1.5, -ramp, u)
      : mix(width, landWidth, smooth(0.2, 3, u)) / 2 + 0.9 * flare * smooth(deck + 6, exit, u)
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

// Shapers rake softer snow into the approach and between the jumps.
// Feather the transition so a fast entry can still overshoot a landing.
const approach = (s, gate) => smooth(gate - 300, gate - 144, s)

// Speed of a rider who lets the board run from the top, by distance.
function coast(line, ground, end, gate) {
  const start = Math.min(20, line.len / 4)
  let p = at(line, start)
  const m = motion(bearing(p, at(line, start + 8)), 3.25)
  const speeds = [[start, m.speed]]
  for (let i = 0; i < 240 / tick; i++) {
    const { s } = nearest(line, p)
    if (s >= end) break
    if (s > speeds.at(-1)[0] + 1) speeds.push([s, m.groundSpeed])
    const turn = 2 * wrap(bearing(p, at(line, s + 14)) - m.yaw)
    const slope = fallLine(ground, p)
    rideStep(m, tick, { ...slope, tilled: approach(s, gate) }, clamp(turn, -1, 1), false, false)
    p = [p[0] + m.vx * tick, p[1] + m.vz * tick]
  }
  return (s) => speeds.findLast((v) => v[0] <= s)?.[1] ?? speeds[0][1]
}

const half = (x) => Math.round(x * 2) / 2

// Set the jumps out on a real slope. Each one takes its angles from the
// hill around it and its table from the speed a rider brings, and starts
// where the one before has run out. Jumps that no longer fit are left out.
function setOut(line, ground, site, jumps) {
  const width = (a, b) => {
    let w = Infinity
    for (let s = a; s <= b; s += 5) w = Math.min(w, widthAt(line, s))
    return w
  }
  const room = Math.max(...jumps.map((j) => j.landWidth)) / 2 + 4.6
  const offset =
    site.offset ?? Math.min(9.6, width(site.gate, Math.min(site.gate + 170, line.len)) / 2 - room)
  const speed = coast(line, ground, line.len - 5, site.gate)
  const features = []
  let s = site.gate
  for (const jump of jumps) {
    const lip = s + jump.runIn + jump.ramp
    const reach = lip + jump.deck + 20
    if (reach > line.len) break
    const high = point(
      at(line, lip - 12),
      bearing(at(line, lip - 24), at(line, lip + 24)) + Math.PI / 2,
      offset,
    )
    const low = point(at(line, reach), bearing(at(line, lip - 24), at(line, lip + 24)) + Math.PI / 2, offset)
    const hill = Math.atan((ground(...high) - ground(...low)) / (reach - lip + 12)) / radians
    // Flights grow with the square of the speed. A slow approach gets a
    // shorter table. A fast one gets a longer table and gentler angles, so
    // the time in the air and the weight of the landing stay the same.
    const fast = Math.max(1, speed(lip) / jump.pace)
    const slow = Math.min(1, speed(lip) / jump.pace)
    const deck = half(jump.deck * Math.max(0.4, fast * slow ** 2))
    const f = build(
      {
        ...jump,
        lip,
        deck,
        up: jump.kick / fast - hill,
        deckGrade: hill - jump.ease,
        land: hill + jump.drop / fast,
      },
      line,
      offset,
      ground,
    )
    if (lip + f.exit + 15 > line.len) break
    features.push(f)
    s = lip + f.exit
  }
  if (!features.length) throw Error(`No room for a snowpark on ${line.name} at ${site.gate} m`)
  return { ...site, offset, side: Math.sign(offset) || 1, features }
}

// A piste by index, or by a name that only one piste has.
export function parkRun(runs, run) {
  const found = typeof run === 'number' ? runs.slice(run, run + 1) : runs.filter((r) => r.name === run)
  if (found.length !== 1) throw Error(`${found.length} pistes match the snowpark site ${run}`)
  return found[0]
}

// The shaped snow is only ever added on top of the surveyed hill. Every
// consumer of the height sees the same jumps: board, camera, spray, falls.
export function parkShape(line, ground, site = parkSite, jumps = site.slim ? slimLine : jumpLine) {
  const spec = setOut(line, ground, site, jumps)
  const { features } = spec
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
  const [minX, minZ, maxX, maxZ] = bounds
  function find(x, z) {
    if (x < minX || x > maxX || z < minZ || z > maxZ) return null
    for (let i = 0; i < features.length; i++) {
      const f = features[i]
      const dx = x - f.origin[0],
        dz = z - f.origin[1]
      const u = f.heading[0] * dx + f.heading[1] * dz
      if (!(u > f.reach[0] && u < f.reach[1])) continue
      const v = f.heading[1] * dx - f.heading[0] * dz
      if (Math.abs(v) < f.half) return { f, u, v }
    }
    return null
  }
  function height(x, z) {
    const base = ground(x, z)
    if (x < minX || x > maxX || z < minZ || z > maxZ) return base
    for (let i = 0; i < features.length; i++) {
      const f = features[i]
      const dx = x - f.origin[0],
        dz = z - f.origin[1]
      const u = f.heading[0] * dx + f.heading[1] * dz
      if (!(u > f.reach[0] && u < f.reach[1])) continue
      const v = f.heading[1] * dx - f.heading[0] * dz
      if (Math.abs(v) < f.half) return f.height(u, v, base)
    }
    return base
  }
  function lift(x, z) {
    if (x < minX || x > maxX || z < minZ || z > maxZ) return 0
    for (let i = 0; i < features.length; i++) {
      const f = features[i]
      const dx = x - f.origin[0],
        dz = z - f.origin[1]
      const u = f.heading[0] * dx + f.heading[1] * dz
      if (!(u > f.reach[0] && u < f.reach[1])) continue
      const v = f.heading[1] * dx - f.heading[0] * dz
      if (Math.abs(v) < f.half) {
        const base = ground(x, z)
        return f.height(u, v, base) - base
      }
    }
    return 0
  }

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
    const groundAt = hit && hit.u >= -d
      ? (x, z) => hit.f.height(...hit.f.local(x, z), ground(x, z), hit.f.extended)
      : surface
    const grade = fallLine(groundAt, p, d)
    const amount = tilled(p)
    return amount ? { ...grade, tilled: amount } : grade
  }
  function tilled(p) {
    if (p[0] < minX - runIn || p[0] > maxX + runIn || p[1] < minZ - runIn || p[1] > maxZ + runIn)
      return 0
    const { s, d: across } = nearest(line, p)
    const verge = widthAt(line, s) * 0.5
    return smooth(verge + 1, verge - 1, across) * approach(s, spec.gate) * smooth(foot + 18, foot, s)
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
  // The same from the middle of the jumps, positive towards the trees.
  const aside = (s, d) => lane(s, spec.offset + spec.side * d)
  function strip(a, b, thickness) {
    const yaw = bearing(a, b)
    const length = Math.hypot(b[0] - a[0], b[1] - a[1])
    return [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, thickness, length, yaw]
  }
  // How far the shaped snow reaches towards the open side of the piste.
  function spread(from, to) {
    let most = 0
    for (const f of features)
      for (let u = Math.max(from - f.lip, f.reach[0]); u <= Math.min(to - f.lip, f.exit); u += 0.5)
        for (let d = f.half; d > most; d -= 0.1) if (lift(...f.place(u, -spec.side * d)) > 0.05) most = d
    return most
  }
  // Guests on the piste stay out of the jump lane. The first box steers
  // them across before the gate. The rest follow the run down and hold
  // them clear of the snow. On a narrow piste they close in between jumps.
  const last = features.at(-1),
    foot = last.lip + last.exit
  const runIn = Math.min(spec.gate, 300) + 32
  const gateEdge = spec.slim ? 6.4 : 8.6
  const keepOut = [strip(aside(spec.gate - 36, 8.9), aside(spec.gate - 7, -gateEdge), 0.5)]
  for (let s = spec.gate - 8; s < foot + 5;) {
    const end = keepOut.length < 2 ? spec.gate + 4 : Math.min(s + 24, foot + 5)
    const edge = !spec.slim || keepOut.length < 2 ? gateEdge : spread(s - 2, end + 2) + 0.25
    const middle = (14.6 - edge) / 2
    keepOut.push(strip(aside(s, middle), aside(end, middle), 14.6 + edge))
    s = end
  }
  // Where the park is, for maps, statistics and cameras.
  const placed = {
    name: spec.park,
    area: spec.area,
    route: line.name,
    startPoint: aside(spec.gate, 0),
    endPoint: aside(foot, 0),
    halfWidth: last.half + 2,
  }
  // For the banner, rounded as the resort signs are.
  const altitude = Math.round(ground(...aside(spec.gate, 0)) / 10) * 10
  return {
    line,
    spec,
    features,
    height,
    lift,
    find,
    ramp,
    slope,
    tilled,
    lip,
    bounds,
    axis,
    lane,
    aside,
    strip,
    keepOut,
    site: placed,
    altitude,
  }
}
