import { clearRange, playerRadius } from './contacts.js'
import { V, clamp, mix } from './geometry.js'
import { smooth } from './lift-system.js'
import { ease } from './motion.js'
import { wrap } from './routes.js'

// The whole ride is already known, so a replay camera never has to react.
// Plan each move ahead at 30 points a second, soften it with a window that
// looks both ways, and it starts to swing before the rider turns. A position
// depends only on the clip time. Scrubbing, stepping back and slow motion all
// show the same picture.
export const step = 1 / 30

export const cameras = [
  { id: 'auto', label: 'Director' },
  { id: 'ridden', label: 'As ridden' },
  { id: 'chase', label: 'Follow' },
  { id: 'front', label: 'Front' },
  { id: 'side', label: 'Tracking' },
  { id: 'planted', label: 'Trackside' },
  { id: 'orbit', label: 'Orbit' },
  { id: 'drone', label: 'Drone' },
  { id: 'free', label: 'Free' },
]

// Metres from the rider in a frame that follows the heading and leans with
// the slope. `behind` runs uphill on a descent. `up` starts at the snow.
const rigs = {
  chase: { behind: 4.9, lateral: 0.95, up: 1.85, ahead: 1.2, fov: 50 },
  front: { behind: -5.2, lateral: 1.75, up: 1.05, ahead: -0.2, fov: 44 },
  side: { behind: -0.6, lateral: 5.6, up: 0.95, ahead: 0.9, fov: 40 },
  drone: { behind: 9.5, lateral: 3.2, up: 7, ahead: 3.2, fov: 42, window: 0.5 },
}
const orbitRadius = 5.4

function kernel(seconds) {
  const sigma = seconds / step
  const reach = Math.max(1, Math.ceil(sigma * 3))
  const weights = Array.from({ length: 2 * reach + 1 }, (_, i) => Math.exp(-0.5 * ((i - reach) / sigma) ** 2))
  const total = weights.reduce((a, b) => a + b)
  return { reach, weights: weights.map((w) => w / total) }
}

// A centred Gaussian has no lag. Past either end of the clip continue the
// line by point reflection, so the first and last second do not drag.
export function soften(values, seconds) {
  const { reach, weights } = kernel(seconds)
  const last = values.length - 1
  const at = (i) =>
    i < 0
      ? 2 * values[0] - values[Math.min(last, -i)]
      : i > last
        ? 2 * values[last] - values[Math.max(0, 2 * last - i)]
        : values[i]
  return Float64Array.from(values, (_, i) => {
    let sum = 0
    for (let j = -reach; j <= reach; j++) sum += weights[j + reach] * at(i + j)
    return sum
  })
}

// Smooth a limit without ever crossing it. Spread the tightest value over the
// width of the window first, then every average stays on the safe side.
export function guard(values, seconds, tightest = Math.min) {
  const { reach, weights } = kernel(seconds)
  const last = values.length - 1
  const spread = Float64Array.from(values, (_, i) => {
    let bound = values[i]
    for (let j = Math.max(0, i - reach); j <= Math.min(last, i + reach); j++)
      bound = tightest(bound, values[j])
    return bound
  })
  return Float64Array.from(values, (_, i) => {
    let sum = 0
    for (let j = -reach; j <= reach; j++) sum += weights[j + reach] * spread[clamp(i + j, 0, last)]
    return tightest(sum, values[i])
  })
}

// Sample the rider on an even clock and work out where the ride is going.
export function trackRider(clip) {
  const n = Math.max(2, Math.ceil(clip.duration / step - 1e-9) + 1)
  const row = () => new Float64Array(n)
  const x = row(),
    y = row(),
    z = row(),
    feet = row(),
    air = row(),
    spin = row()
  for (let i = 0; i < n; i++) {
    const t = Math.min(clip.duration, i * step)
    const level = clip.value('p.y', t)
    air[i] = clip.value('carve.clearance', t) || clip.value('fall.air', t) || 0
    x[i] = clip.value('p.x', t)
    y[i] = level + 0.98 - 0.5 * (clip.value('fall.tilt', t) || 0)
    z[i] = clip.value('p.z', t)
    feet[i] = level - air[i]
    spin[i] = clip.value('spin', t) || 0
  }
  const bx = soften(x, 0.4),
    bz = soften(z, 0.4),
    ground = soften(feet, 0.4),
    lofted = soften(air, 0.2)
  const heading = row(),
    grade = row()
  // Standing still has no direction. Keep the last one that was ridden.
  let first = -1
  for (let i = 0; i < n; i++) {
    const a = Math.max(0, i - 1),
      b = Math.min(n - 1, i + 1)
    const dx = bx[b] - bx[a],
      dz = bz[b] - bz[a]
    const run = Math.hypot(dx, dz)
    if (run / ((b - a) * step) > 0.7) {
      const yaw = Math.atan2(dx, dz)
      heading[i] = first < 0 ? yaw : heading[i - 1] + wrap(yaw - heading[i - 1])
      grade[i] = clamp((ground[a] - ground[b]) / run, -1.2, 1.2)
      if (first < 0) first = i
    } else if (first >= 0) {
      heading[i] = heading[i - 1]
      grade[i] = grade[i - 1]
    }
  }
  if (first < 0) heading.fill(clip.value('rot', 0))
  else {
    heading.fill(heading[first], 0, first)
    grade.fill(grade[first], 0, first)
  }
  return {
    n,
    duration: clip.duration,
    trees: clip.trees,
    boxes: clip.boxes,
    markers: clip.markers ?? [],
    spin,
    x,
    y,
    z,
    // The dolly glides along the snow and lets the rider leave the ground.
    bx,
    by: ground.map((h, i) => h + 0.6 * lofted[i]),
    bz,
    heading: soften(heading, 0.55),
    grade: soften(grade, 0.6),
    // Close enough to hold the rider still in frame, without the chatter.
    ax: soften(x, 0.1),
    ay: soften(y, 0.1),
    az: soften(z, 0.1),
  }
}

// How far to raise the lens so snow never cuts the sight line to the rider.
// `least` is the closest it may come to the snow on the way.
export function snowLift(height, cx, cy, cz, ex, ey, ez, least = 0) {
  const length = Math.hypot(ex - cx, ez - cz)
  // Close enough together to catch the edge of a lip.
  const n = Math.max(1, Math.ceil(length / 0.3))
  let need = -Infinity
  for (let i = 1; i <= n; i++) {
    const s = i / n
    if (s * length < 0.7 && i < n) continue
    const snow = height(cx + (ex - cx) * s, cz + (ez - cz) * s) + Math.max(least, 0.2 + 0.42 * s)
    need = Math.max(need, cy + (snow - cy) / s)
  }
  return Math.max(0, need - ey)
}

// In the last few metres a lens pulled in behind a trunk looks over the helmet.
const overHelmet = (range) => 1.35 * smooth(2.7, 0.9, range)

// The game dissolves a piste marker that comes within about two metres of the
// lens, and it flickers as it goes. Count the points of a move that show one
// there or behind the marker, so that the director can choose another.
function passing(track, { start, n, eye }, height) {
  let count = 0
  for (const [x, z] of track.markers) {
    const top = height(x, z) + 2.3
    for (let i = 0; i < n; i++) {
      const ex = eye[3 * i],
        ez = eye[3 * i + 2]
      const px = x - ex,
        pz = z - ez
      if (Math.abs(px) > 8 || Math.abs(pz) > 8) continue
      const dx = track.ax[start + i] - ex,
        dz = track.az[start + i] - ez
      const range = Math.hypot(dx, dz) || 1
      const depth = (px * dx + pz * dz) / range,
        beside = Math.abs(px * dz - pz * dx) / range
      if (depth < 0.1 || depth > range) continue
      const line = mix(eye[3 * i + 1], track.ay[start + i], depth / range)
      if (beside < 0.35 ? line < top : depth < 2.6 && beside < depth && line - 0.6 * depth < top) count++
    }
  }
  return count
}

// Pull the ideal path in from trunks and walls, then lift it over the snow.
// Returns how much the move had to give up, as a cost for the director.
// `ahead` is the lead room in front of the rider. It shrinks with the range,
// or a close lens would look straight past them.
function settle(track, path, height, { ahead = 0, window = 0.28 } = {}) {
  const { start, n, eye, aim } = path
  const reach = new Float64Array(n).fill(1)
  let near = []
  for (let i = 0; i < n; i++) {
    const k = start + i
    if (i % 15 === 0)
      near = track.trees.filter((t) => Math.hypot(t[0] - track.ax[k], t[1] - track.az[k]) < 42)
    const dx = track.ax[k] - eye[3 * i],
      dz = track.az[k] - eye[3 * i + 2]
    const range = Math.hypot(dx, dz)
    if (range < 0.05) continue
    const centre = [track.ax[k], track.az[k]]
    const clear = clearRange(
      ...[centre, Math.atan2(dx, dz), range, track.boxes, near],
      ...[0, track.ay[k], eye[3 * i + 1], height, false],
    )
    reach[i] = clear / range
  }
  const kept = guard(reach, window)
  const lift = new Float64Array(n)
  for (let i = 0; i < n; i++) {
    const k = start + i,
      f = kept[i]
    const c = [track.ax[k], track.ay[k], track.az[k]]
    for (let j = 0; j < 3; j++) eye[3 * i + j] = c[j] + (eye[3 * i + j] - c[j]) * f
    if (f < 1) eye[3 * i + 1] += overHelmet(Math.hypot(eye[3 * i] - c[0], eye[3 * i + 2] - c[2]))
    lift[i] = snowLift(height, ...c, eye[3 * i], eye[3 * i + 1], eye[3 * i + 2], 0.45)
  }
  const raise = guard(lift, window, Math.max)
  let given = 0,
    close = Infinity
  for (let i = 0; i < n; i++) {
    eye[3 * i + 1] += raise[i]
    const k = start + i
    const range = Math.hypot(
      eye[3 * i] - track.ax[k],
      eye[3 * i + 1] - track.ay[k],
      eye[3 * i + 2] - track.az[k],
    )
    const lead = ahead * kept[i]
    aim[3 * i] = track.ax[k] + Math.sin(track.heading[k]) * lead
    aim[3 * i + 1] = track.ay[k] - lead * track.grade[k] * 0.9
    aim[3 * i + 2] = track.az[k] + Math.cos(track.heading[k]) * lead
    given += 3 * (1 - kept[i]) + 0.5 * Math.min(1, raise[i] / 3)
    close = Math.min(close, range)
  }
  const posts = passing(track, path, height)
  path.cost = given / n + Math.max(0, 2.6 - close) + (posts && 0.5 + 0.02 * posts)
  return path
}

function blank(track, from, to, camera) {
  const start = clamp(Math.floor(from / step) - 1, 0, track.n - 2)
  const end = clamp(Math.ceil(to / step) + 1, start + 1, track.n - 1)
  const n = end - start + 1
  return {
    camera,
    from,
    to,
    start,
    n,
    eye: new Float64Array(3 * n),
    aim: new Float64Array(3 * n),
    fov: new Float64Array(n),
    cost: 0,
  }
}

// `side` is 1 for the rider's right and -1 for the left.
function followShot(track, from, to, camera, side, height) {
  const rig = rigs[camera]
  const path = blank(track, from, to, camera)
  for (let i = 0; i < path.n; i++) {
    const k = path.start + i
    const s = Math.sin(track.heading[k]),
      c = Math.cos(track.heading[k])
    path.eye[3 * i] = track.bx[k] - s * rig.behind - c * rig.lateral * side
    path.eye[3 * i + 1] = track.by[k] + rig.up + rig.behind * track.grade[k] * 0.9
    path.eye[3 * i + 2] = track.bz[k] - c * rig.behind + s * rig.lateral * side
    path.fov[i] = rig.fov
  }
  return settle(track, path, height, rig)
}

// Swing from over the shoulder round to the rider's face. `pace` gives the
// playback rate, so the orbit turns evenly on screen through slow motion.
function orbitShot(track, from, to, side, height, { pace = () => 1, arc } = {}) {
  const path = blank(track, from, to, 'orbit')
  const turned = new Float64Array(path.n)
  for (let i = 1; i < path.n; i++) turned[i] = turned[i - 1] + step / pace((path.start + i) * step)
  const total = turned[path.n - 1]
  const sweep = arc ?? 0.42 * total
  for (let i = 0; i < path.n; i++) {
    const k = path.start + i
    const angle = track.heading[k] + side * (0.42 + (sweep * turned[i]) / total)
    path.eye[3 * i] = track.ax[k] - Math.sin(angle) * orbitRadius
    path.eye[3 * i + 1] =
      track.ay[k] + 0.35 + Math.cos(angle - track.heading[k]) * orbitRadius * track.grade[k] * 0.8
    path.eye[3 * i + 2] = track.az[k] - Math.cos(angle) * orbitRadius
    path.fov[i] = 42
  }
  return settle(track, path, height)
}

// The lowest boughs reach about ten times as far as the root flare that the
// contacts are made from.
const boughs = (tree) => (tree[3] === 'tree' ? 10.4 * (tree[2] - playerRadius) : 0)

// A tripod holds its foreground for the whole shot, so keep branches and
// piste markers off the lens. The moving cameras sweep past them.
function clutter(ex, ez, trees, markers) {
  let near = 0
  for (const tree of trees) near = Math.max(near, boughs(tree) + 1.8 - Math.hypot(tree[0] - ex, tree[1] - ez))
  for (const post of markers) near = Math.max(near, 4.5 - Math.hypot(post[0] - ex, post[1] - ez))
  return near
}

// Branches that hang across the sight line. A bough thins towards its tip.
const veiled = (x, z, ex, ez, trees) =>
  trees.some((tree) => {
    const dx = ex - x,
      dz = ez - z
    const u = clamp(((tree[0] - x) * dx + (tree[1] - z) * dz) / (dx * dx + dz * dz), 0, 1)
    return Math.hypot(x + dx * u - tree[0], z + dz * u - tree[1]) < 0.85 * boughs(tree)
  })

// A piste marker or a flag in front of the rider. `posts` holds x, z, half the
// width and the top of each, and `y` and `ey` are the two ends of the sight line.
const crossed = (x, y, z, ex, ey, ez, posts) =>
  posts.some(([px, pz, half, top]) => {
    const dx = x - ex,
      dz = z - ez,
      range = Math.hypot(dx, dz)
    const u = ((px - ex) * dx + (pz - ez) * dz) / range ** 2
    if (u <= 0 || u > 1 - 0.5 / range) return false
    const off = Math.abs((px - ex) * dz - (pz - ez) * dx) / range
    return off < half + 0.5 * u && ey + (y - 0.6 - ey) * u < top
  })

// One tripod in the snow beside the line. Try a grid of places around the
// action, as far as the landing of a big kicker, which its table hides from
// above. Keep the one that sees all of it without whipping round.
function plantedShot(track, from, to, side, height, { anchor = (from + to) / 2, pace = () => 1 } = {}) {
  const path = blank(track, from, to, 'planted')
  const k = clamp(Math.round(anchor / step), 0, track.n - 1)
  const s = Math.sin(track.heading[k]),
    c = Math.cos(track.heading[k])
  const near = track.trees.filter((t) => Math.hypot(t[0] - track.x[k], t[1] - track.z[k]) < 70)
  const markers = track.markers.filter((m) => Math.hypot(m[0] - track.x[k], m[1] - track.z[k]) < 25)
  const posts = markers.map(([x, z, half = 0.15, tall = 2.2]) => [x, z, half, height(x, z) + tall])
  let best = null
  for (const way of [side, -side])
    for (const along of [-3, 2, 7, 12, 19, 27])
      for (const lateral of [4.5, 7, 10, 13])
        for (const up of [0.7, 1.9, 3.4]) {
          const ex = track.bx[k] + s * along - c * lateral * way,
            ez = track.bz[k] + c * along + s * lateral * way
          // Raise the head of the tripod just enough to see over a lip.
          const stand = height(ex, ez) + up
          const lift = []
          for (let i = 0; i < path.n; i += 2) {
            const q = path.start + i
            lift.push(snowLift(height, track.x[q], track.y[q], track.z[q], ex, stand, ez, 0.55))
          }
          const raise = Math.min(2, Math.max(...lift))
          const ey = stand + raise
          let blocked = 0,
            hidden = 0,
            turned = 0,
            spread = 0,
            closest = Infinity,
            whip = 0,
            before
          for (let i = 0; i < path.n; i += 2) {
            const q = path.start + i
            const dx = track.x[q] - ex,
              dz = track.z[q] - ez
            const range = Math.hypot(dx, dz)
            const yaw = Math.atan2(dx, dz)
            const seen =
              clearRange(
                [track.x[q], track.z[q]],
                yaw,
                range,
                track.boxes,
                near,
                0,
                track.y[q],
                ey,
                height,
                false,
              ) >=
                range - 0.02 && lift[i / 2] < raise + 0.02
            if (!seen) blocked++
            else if (
              veiled(track.x[q], track.z[q], ex, ez, near) ||
              crossed(track.x[q], track.y[q], track.z[q], ex, ey, ez, posts)
            )
              hidden++
            // The chest faces the left of the piste, or the right when riding switch.
            if (way * Math.cos(track.spin[q]) > 0) turned++
            closest = Math.min(closest, range)
            spread += Math.abs(range - 8) / 8
            if (before !== undefined)
              whip = Math.max(whip, (Math.abs(wrap(yaw - before)) / (2 * step)) * pace(q * step))
            before = yaw
          }
          const count = Math.ceil(path.n / 2)
          const cost =
            (25 * blocked) / count +
            (8 * hidden) / count +
            (0.6 * turned) / count +
            1.2 * clutter(ex, ez, near, markers) +
            (0.35 * spread) / count +
            2 * Math.max(0, 3 - closest) +
            0.7 * Math.max(0, whip - 1.5) +
            (way === side ? 0 : 0.25)
          if (!best || cost < best.cost) best = { cost, ex, ey, ez }
        }
  const half = new Float64Array(path.n)
  for (let i = 0; i < path.n; i++) {
    const q = path.start + i
    path.eye.set([best.ex, best.ey, best.ez], 3 * i)
    path.aim.set([track.ax[q], track.ay[q], track.az[q]], 3 * i)
    const range = Math.hypot(track.x[q] - best.ex, track.y[q] - best.ey, track.z[q] - best.ez)
    // Zoom as the rider goes by to hold about the same size in frame.
    half[i] = clamp(Math.atan(2.15 / range), 0.14, 0.47)
  }
  const zoom = soften(half, 0.3)
  for (let i = 0; i < path.n; i++) path.fov[i] = (zoom[i] * 360) / Math.PI
  path.cost = best.cost
  return path
}

export function makeShot(track, camera, from, to, side, height, options) {
  if (camera === 'orbit') return orbitShot(track, from, to, side, height, options)
  if (camera === 'planted') return plantedShot(track, from, to, side, height, options)
  return followShot(track, from, to, camera, side, height)
}

// Pass through every planned point with a continuous speed. Carry the end
// speed past both ends instead of braking on the first and last frame.
function curve(list, size, i, u, j) {
  const last = list.length / size - 1
  const value = (k) => list[k * size + j]
  const at = (k) =>
    k < 0 ? 2 * value(0) - value(1) : k > last ? 2 * value(last) - value(last - 1) : value(k)
  const a = at(i),
    b = at(i + 1)
  const m = (b - at(i - 1)) / 2,
    n = (at(i + 2) - a) / 2
  return a + u * (m + u * (3 * (b - a) - 2 * m - n + u * (2 * (a - b) + m + n)))
}

export function shotAt(path, seconds, out = { eye: V(), aim: V(), fov: 50 }) {
  const t = clamp(seconds / step - path.start, 0, path.n - 1)
  const i = Math.min(path.n - 2, Math.floor(t)),
    u = t - i
  out.eye.set(...[0, 1, 2].map((j) => curve(path.eye, 3, i, u, j)))
  out.aim.set(...[0, 1, 2].map((j) => curve(path.aim, 3, i, u, j)))
  out.fov = curve(path.fov, 1, i, u, 0)
  return out
}

// The one camera a viewer holds. It answers on the next frame and pulls in
// at once, because nobody can know where it will be pointed next.
export function freeCamera({ yaw = 0, pitch = 0.25, distance = 5, range } = {}) {
  return {
    clone: () => freeCamera({ yaw, pitch, distance, range }),
    // Pick up from the shot on screen, without a jump.
    take(eye, aim) {
      const dx = aim.x - eye.x,
        dz = aim.z - eye.z
      const flat = Math.hypot(dx, dz)
      yaw = Math.atan2(dx, dz)
      pitch = clamp(Math.atan2(eye.y - aim.y, flat), -0.2, 1.35)
      distance = clamp(Math.hypot(flat, eye.y - aim.y), 2.2, 16)
      range = undefined
    },
    look(dx, dy) {
      yaw = wrap(yaw - dx)
      pitch = clamp(pitch + dy, -0.2, 1.35)
    },
    zoom(factor) {
      if (factor > 0) distance = clamp(distance * factor, 2.2, 16)
    },
    view(centre, dt, { trees, boxes }, height, out = { eye: V(), aim: V(), fov: 46 }) {
      const flat = Math.cos(pitch) * distance
      const rise = Math.sin(pitch) * distance
      const near = trees.filter((t) => Math.hypot(t[0] - centre.x, t[1] - centre.z) < 20)
      const open =
        clearRange([centre.x, centre.z], yaw, flat, boxes, near, 0, centre.y, centre.y + rise, height) /
        (flat || 1)
      range = range === undefined || open < range ? open : mix(range, open, ease(4, dt))
      out.eye.set(
        centre.x - Math.sin(yaw) * flat * range,
        centre.y + rise * range,
        centre.z - Math.cos(yaw) * flat * range,
      )
      if (range < 1) out.eye.y += overHelmet(flat * range)
      out.eye.y += snowLift(height, centre.x, centre.y, centre.z, out.eye.x, out.eye.y, out.eye.z)
      out.aim.copy(centre)
      out.fov = 46
      return out
    },
  }
}
