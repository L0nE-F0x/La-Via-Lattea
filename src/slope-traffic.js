import { clamp, mix, random } from './geometry.js'
import { at, bearing, distance, point, prepare, widthAt, wrap } from './routes.js'
import { slideBox } from './contacts.js'

const schools = new Set(['Baby sx', 'Le Lac', 'La Ciclabile bassa', '91 tris', '70 bassa'])
const cell = (x, z) => Math.floor(x / 32) + 2048 * Math.floor(z / 32)

// The same obstacles must be available at both ends of a route, even
// when the corresponding scenery has not been streamed in yet.
export function obstacleIndex(world, atlas) {
  const bins = new Map()
  const towers = atlas.towers.map(([x, z, , radius = 12]) => [x, z, radius * 2, radius * 2, 0])
  const entries = (atlas.doors ?? []).map((d) => d.block).filter(Boolean)
  for (const b of [...world.buildings, ...world.footprints, ...world.laneBoxes, ...towers, ...entries]) {
    const [x, z, w, d] = b,
      reach = Math.hypot(w, d) * 0.5 + 3
    for (let i = x - reach; i < x + reach + 32; i += 32)
      for (let j = z - reach; j < z + reach + 32; j += 32) {
        const k = cell(i, j)
        if (!bins.has(k)) bins.set(k, [])
        bins.get(k).push(b)
      }
  }
  const fixtures = [
    [world.hut, 17, 23, -3],
    [world.counter, 6, 5, 0],
    [world.vehicle, 3, 5, 0],
  ]
  const probe = [0, 0]
  const boxBuf = [0, 0, 0, 0, 0]
  return (p, pad = 1.29) => {
    const x = p[0],
      z = p[1]
    const near = bins.get(cell(x, z))
    if (near) {
      for (let i = 0; i < near.length; i++) {
        probe[0] = x
        probe[1] = z
        if (slideBox(probe, near[i], pad)) return false
      }
    }
    for (let i = 0; i < fixtures.length; i++) {
      const f = fixtures[i]
      const o = f[0]
      if (!o || Math.abs(x - o.position.x) + Math.abs(z - o.position.z) > 34) continue
      const yaw = o.rotation.y
      const off = f[3]
      boxBuf[0] = o.position.x + Math.sin(yaw) * off
      boxBuf[1] = o.position.z + Math.cos(yaw) * off
      boxBuf[2] = f[1]
      boxBuf[3] = f[2]
      boxBuf[4] = yaw
      probe[0] = x
      probe[1] = z
      if (slideBox(probe, boxBuf, pad)) return false
      // The ski rack and the pair talking beside the office move when
      // the player changes base, independently of the building index.
      if (o === world.counter && o.userData?.obstacles) {
        const obs = o.userData.obstacles
        for (let j = 0; j < obs.length; j++) {
          probe[0] = x
          probe[1] = z
          if (slideBox(probe, obs[j], pad)) return false
        }
      }
    }
    return true
  }
}

function clearSpan(a, b, free) {
  const steps = Math.ceil(distance(a, b) / 1.4)
  for (let i = 1; i <= steps; i++)
    if (!free([mix(a[0], b[0], i / steps), mix(a[1], b[1], i / steps)])) return false
  return true
}

// Follow the mapped centre, softening survey corners before applying a
// skier's linked turns. If a lane crosses a lift, steer around the fence or
// end the run on its approach. Never hide a rider to pass through an object.
export function waypoints(line, seed, H, free, lesson = false, width = 1) {
  const rng = random(seed)
  const reverse = H(...line.p[0]) < H(...line.p.at(-1))
  const direction = reverse ? -1 : 1
  const phase = rng() * 6.28,
    rate = lesson ? 0.19 : 0.047 + rng() * 0.051
  const bias = lesson ? 0 : (rng() - 0.5) * width
  const points = []
  let prev,
    lateral,
    minHeight = Infinity
  const count = Math.ceil(line.len / 3.8)
  for (let i = 0; i <= count; i++) {
    const d = (line.len * i) / count,
      s = reverse ? line.len - d : d
    const start = at(line, s - 6 * direction),
      end = at(line, s + 6 * direction),
      mid = at(line, s)
    const center = [(start[0] + 2 * mid[0] + end[0]) * 0.25, (start[1] + 2 * mid[1] + end[1]) * 0.25]
    const normal = bearing(start, end) + Math.PI / 2
    const range = widthAt(line, s) * 0.39
    const swing = (lesson ? Math.min(range, 2.43) : Math.min(range * 0.48, 0.459 / rate)) * width
    const target =
      bias * Math.min(14, range) + swing * Math.sin(phase + d * rate + 0.54 * Math.sin(d * 0.028 + phase))
    const u = prev ? mix(lateral, target, 0.61) : target
    let next
    // Try progressively wider lines. Bound lateral movement so a blocked
    // section never results in reversing direction or jumping a gate.
    const n = prev ? 6 : 13
    for (let k = 0; k <= 2 * n; k++) {
      const v = clamp(u + Math.ceil(k / 2) * (k % 2 ? -0.93 : 0.93), -range, range)
      if (prev && Math.abs(v - lateral) > 3.2) continue
      const q = point(center, normal, v)
      if (!free(q)) continue
      if (prev) {
        const len = distance(prev, q)
        if (len < 0.86 || len > 6.1 || Math.abs(wrap(bearing(prev, q) - normal + Math.PI / 2)) > 1.1) continue
        if (!clearSpan(prev, q, free)) continue
      }
      next = q
      lateral = v
      break
    }
    if (!next) {
      if (points.length > 10) break
      points.length = 0
      prev = undefined
      minHeight = Infinity
      continue
    }
    // Ignore isolated DEM ripples. A sustained climb needs a stop.
    const height = H(...next)
    if (height > minHeight + 6.5 && points.length > 16) break
    minHeight = Math.min(minHeight, height)
    points.push(next)
    prev = next
  }
  return points
}

// A downhill rider may coast across a short bench on stored momentum. A
// longer run-out needs a stop, and a sustained descent to put the gear back
// on. Look ahead along the route rather than using the cross-slope gradient.
export const walkSpeed = 1.46
export const changeTime = 1.64
function flatFinish(path, i) {
  const end = path[i],
    prior = path[Math.max(0, i - 3)]
  return end.h >= prior.h - 0.046 * (end.s - prior.s)
}

// v² = u² + 2gΔh, less snow friction and drag per metre.
function availableEnergy(v2, drop, len) {
  return v2 + 19.62 * drop - len * (0.73 + 0.009 * v2)
}

// Nobody stops dead where a lift lets go of them. A skier glides a few
// metres before taking the skis off on level ground. A walker finishes a
// stride before putting them on.
function travelModes(path, gear, launch, onFoot) {
  const gliding = gear && launch > 0 && onFoot === false
  let riding = gliding,
    coast = 0,
    nextStart = launch > 0 && onFoot ? 1.4 : 0,
    first = 0,
    energy = launch * launch
  for (let i = 0; i + 1 < path.length; i++) {
    const n = path[i],
      next = path[i + 1]
    const drop = n.h - next.h
    let j = i + 1
    while (j + 1 < path.length && path[j].s - n.s < 17) j++
    const span = path[j].s - n.s
    const grade = (n.h - path[j].h) / span
    const descent = grade > 0.071 && drop > 0.041 * next.len && span >= 11
    if (!riding && gear && descent && n.s >= nextStart) {
      first = i
      riding = true
      coast = 0
      if (i) energy = 0
    }
    if (riding) {
      energy = Math.min(next.speed ** 2, availableEnergy(energy, drop, next.len))
      // Filter small bumps from the DEM. Never replace lost kinetic
      // energy with a guaranteed minimum ski speed across the village.
      coast = grade < 0.046 ? coast + next.len : 0
      const leaving = gliding && !first
      const slow = energy < 4 && grade < 0.038 && !(leaving && n.s < 1.2)
      if (energy <= 0 || slow || (coast > 28 && span > 8)) {
        riding = false
        // A DEM ripple is too short to justify two equipment changes.
        if (!leaving && n.s - path[first].s < 11) for (let k = first; k < i; k++) path[k].walk = true
        nextStart = n.s + 9
      }
    }
    n.walk = !riding
  }
  path.at(-1).walk = path.at(-2).walk || flatFinish(path, path.length - 1)
}

// Time each leg once. Stop to change equipment, ease to a halt before
// bends, then accelerate from rest using the available drop on the snow.
export function timedPath(input, H, maxSpeed, launch = 3.1, startOnFoot) {
  const path = []
  for (const p of input) {
    const prev = path.at(-1)
    const len = prev ? distance(prev.p, p) : 0
    if (prev && len < 0.045) continue
    path.push({ p, len, s: (prev?.s ?? 0) + len, h: H(...p), speed: maxSpeed, time: 0 })
  }
  if (path.length < 2) return null
  for (let i = 0; i < path.length; i++) {
    const n = path[i],
      prev = path[i - 1],
      next = path[i + 1]
    const a = prev ? bearing(prev.p, n.p) : bearing(n.p, next.p)
    const bend = next ? wrap(bearing(n.p, next.p) - a) : 0
    n.yaw = a + 0.5 * bend
    n.curve = bend / Math.max(1, n.len)
    n.speed = Math.min(maxSpeed, Math.sqrt(5.6 / Math.max(0.001, Math.abs(n.curve))))
  }
  travelModes(path, maxSpeed > walkSpeed, launch, startOnFoot)
  for (let i = 0; i < path.length; i++) {
    const n = path[i]
    const change = i ? n.walk !== path[i - 1].walk : startOnFoot !== undefined && startOnFoot !== n.walk
    n.hold = change ? changeTime : 0
    if (change) n.speed = 0
    else if (n.walk) n.speed = Math.min(walkSpeed, n.speed)
  }
  path.at(-1).speed = 0
  for (let i = path.length - 2; i >= 0; i--) {
    const n = path[i],
      next = path[i + 1]
    n.speed = Math.min(n.speed, Math.sqrt(next.speed ** 2 + 6.2 * next.len))
  }
  path[0].speed = Math.min(path[0].speed, launch)
  path[0].time = path[0].hold
  for (let i = 1; i < path.length; i++) {
    const n = path[i],
      prev = path[i - 1]
    const v2 = prev.speed ** 2
    const available = availableEnergy(v2, prev.h - n.h, n.len)
    if (!prev.walk) n.speed = Math.min(n.speed, Math.sqrt(Math.max(0, available)))
    const speedSum = prev.speed + n.speed
    // A short footpath between stops has no intermediate sample. Use a
    // smooth standstill-to-standstill stride for this one interval.
    const duration = speedSum ? (2 * n.len) / speedSum : (1.5 * n.len) / walkSpeed
    n.time = prev.time + duration + n.hold
  }
  return { path, duration: path.at(-1).time }
}

function changing(n, age) {
  const t = clamp(1 - (n.time - age) / n.hold)
  const lift = t * t * (3 - 2 * t)
  return {
    x: n.p[0],
    z: n.p[1],
    yaw: n.yaw,
    speed: 0,
    turn: 0,
    walk: true,
    carry: n.walk ? lift : 1 - lift,
    step: n.s * 4.76,
  }
}

// Slope of the snow under a pair of skis or a board.
export function tilt(H, x, z, yaw) {
  const sx = Math.sin(yaw) * 0.72,
    sz = Math.cos(yaw) * 0.72
  return {
    pitch: Math.atan2(H(x - sx, z - sz) - H(x + sx, z + sz), 1.44),
    roll: Math.atan2(H(x + sz, z - sx) - H(x - sz, z + sx), 1.44),
  }
}
// Height of the soles above the surveyed terrain. A groomed piste is a
// little higher, and boots sink in further than a pair of skis.
export const footing = (walk, ski, piste, scale = 1) =>
  walk ? 0.043 + 0.037 * piste : (ski ? 0.042 : 0.036) * scale + 0.057 * piste

// A lift ramp is built up above the terrain. Remember the difference where
// a guest leaves it and take it out over the next few metres.
export function touchdown(q, skis, H, snow) {
  const ground = tilt(H, q.x, q.z, q.yaw)
  return {
    y: Math.max(0, q.y - H(q.x, q.z) - footing(!skis, true, snow.groomedAt(q.x, q.z))),
    pitch: skis ? (q.pitch ?? 0) - ground.pitch : 0,
    roll: skis ? (q.roll ?? 0) - ground.roll : 0,
  }
}
export function settle(start, age) {
  const t = clamp(age / 0.95)
  if (!start || t === 1) return undefined
  const f = 1 - t * t * (3 - 2 * t)
  return { y: start.y * f, pitch: start.pitch * f, roll: start.roll * f }
}

// Constant tangential acceleration and cubic Hermite interpolation. Time
// and position belong to this guest, independent of the observer.
export function sampleJourney(track, age) {
  const { path } = track
  if (path.length === 1) {
    const {
      p: [x, z],
      yaw,
    } = path[0]
    return { x, z, yaw, speed: 0, turn: 0, walk: true, step: 0 }
  }
  if (path[0].hold && age <= path[0].time) return changing(path[0], age)
  let lo = 0,
    hi = path.length - 1
  while (hi > lo + 1) {
    const k = (lo + hi) >>> 1
    if (path[k].time < age) lo = k
    else hi = k
  }
  const a = path[lo],
    b = path[hi],
    dt = b.time - b.hold - a.time
  if (b.hold && age >= b.time - b.hold) return changing(b, age)
  const t = clamp((age - a.time) / dt)
  const stationary = !(a.speed + b.speed)
  const speed = stationary ? (6 * t * (1 - t) * b.len) / dt : mix(a.speed, b.speed, t)
  const u = stationary ? t * t * (3 - 2 * t) : clamp((t * dt * (a.speed + speed) * 0.5) / b.len),
    v = 1 - u
  const delta = u * u * (3 - 2 * u)
  const forward = b.len * u * v
  const sin = Math.sin,
    cos = Math.cos
  const x = mix(a.p[0], b.p[0], delta) + forward * (v * sin(a.yaw) - u * sin(b.yaw))
  const z = mix(a.p[1], b.p[1], delta) + forward * (v * cos(a.yaw) - u * cos(b.yaw))
  const heading = (axis, fn) =>
    (6 * u * v * (b.p[axis] - a.p[axis])) / b.len + v * (1 - 3 * u) * fn(a.yaw) + u * (3 * u - 2) * fn(b.yaw)
  const yaw = Math.atan2(heading(0, sin), heading(1, cos))
  const turn = a.walk ? 0 : clamp((-mix(a.curve, b.curve, u) * speed * speed) / 9.81, -0.65, 0.65)
  return { x, z, yaw, speed, turn, walk: a.walk, carry: +a.walk, step: (a.s + u * b.len) * 4.76 }
}

// A course retains its roster through culling, changes in demand and
// crossing a junction. A skier may take another lap only after stopping
// clear of the observer. School members share one clock and one path.
export function course(line, id, H, free) {
  if (!line.s) prepare(line)
  const school = schools.has(line.name)
  const rng = random(Math.imul(10319, id + 11))
  const tracks = [],
    stops = []
  const roster = []
  function add(lesson, i) {
    const seed = Math.floor(2147483647 * rng())
    let points = waypoints(line, seed, H, free, lesson)
    // On hairpins a wide outer carve may clip the next bend. Try a
    // progressively narrower line before settling for a shorter journey.
    for (const width of [0.62, 0.28]) {
      if (points.length * 3.8 > line.len * 0.89) break
      const narrow = waypoints(line, seed, H, free, lesson, width)
      if (narrow.length > points.length) points = narrow
    }
    if (points.length < 14) return
    const limit = lesson ? 4.28 : 8.5 + rng() * 6.9
    const track = timedPath(points, H, limit)
    const count = lesson
      ? 1
      : Math.max(1, Math.round((points.length * 3.8) / (line.name === 'Link' ? 280 : 152)))
    const period = track.duration + (lesson ? 14 : 8)
    const phase = (lesson ? 0.79 : rng()) * period
    tracks.push(track)
    const rank = [0, 1, 3, 2, 1, 4]
    for (let j = 0; j < count; j++) {
      const squad = []
      if (lesson)
        for (const [n, outfit] of [4, 2, 1, 5].entries())
          squad.push({
            kind: 'board',
            outfit,
            scale: n ? 0.78 - 0.046 * n : 1,
            delay: n * 1.1,
            teacher: n === 0,
          })
      else
        squad.push({
          kind: rng() < 0.61 ? 'ski' : 'board',
          outfit: 1 + Math.floor(rng() * 7),
          variant: (seed + j) % 3,
          scale: rng() < 0.159 ? 0.719 : 1,
          delay: 0,
        })
      // Keep neighbouring lines from depositing everyone on the same
      // patch of snow. Reserve the stopping places closest to the bottom.
      let slot = points.length - 1
      while (slot > points.length * 0.77 && stops.some((p) => distance(points[slot], p) < 3.5)) slot--
      const goals = squad.map((_, k) => points[slot - k])
      stops.push(...goals)
      const entry = {
        track,
        period,
        squad,
        delay: (phase + (j * period) / count) % period,
        rank: lesson ? 0 : rank[(i + j) % rank.length],
        goals,
        slot,
      }
      roster.push(entry)
    }
  }
  if (school) add(true, 0)
  if (line.name !== 'Link' || line.len > 205) {
    add(false, 0)
    if (line.name !== 'Link') {
      add(false, 1)
      if (line.len > 400) add(false, 2)
    }
  }
  return { tracks, roster }
}

export function advance(entry, now, demand, observed, emit) {
  const { track, squad, period, delay } = entry
  const first = track.path[0].p
  if (entry.started === undefined) {
    const age = (now + delay) % period
    entry.started = now - age
    entry.present = entry.rank < demand
  }
  let age = now - entry.started
  if (age >= period && !(entry.present && entry.goals.some(observed))) {
    // Keep each departure on its own timetable across a long absence.
    // Skip an entrance that would appear in view. Existing guests remain
    // visible at their stop until they have genuinely left view.
    entry.started += Math.floor(age / period) * period
    age = now - entry.started
    const q = sampleJourney(track, age)
    entry.present = entry.rank < demand && !observed(first) && !observed([q.x, q.z])
  }
  if (!entry.present) return
  for (let i = 0; i < squad.length; i++) {
    const person = squad[i]
    const time = age + squad.at(-1).delay - person.delay
    const index = entry.slot - i
    const goal = track.path[index]
    // A reserved stopping place may be partway through a run-out, or
    // just where the group ahead straps back in. Stay on foot there.
    const stop = goal.time - goal.hold
    const park = goal.walk || goal.hold > 0 || flatFinish(track.path, index)
    const tail = goal.speed === 0 ? 0 : Math.min(2.15, stop)
    const brake = tail ? clamp((time - stop + tail) / (2 * tail)) : 0
    const pose = sampleJourney(track, brake ? stop - tail * (1 - brake) ** 2 : Math.min(time, stop))
    pose.speed *= 1 - brake
    pose.turn *= 1 - brake
    if (park && time >= stop + tail) {
      const arrivingOnFoot = track.path[index - 1].walk
      pose.walk = true
      pose.turn = 0
      const f = clamp((time - stop - tail) / changeTime)
      pose.carry = arrivingOnFoot ? 1 : f * f * (3 - 2 * f)
    }
    // Set an edge across the fall line during the final skidding stop.
    const skid = park || pose.walk ? 0 : clamp(1 - (stop + tail - time) / 1.17)
    pose.yaw += (person.outfit % 2 ? 1 : -1) * 1.26 * skid * skid * (3 - 2 * skid)
    emit(person, pose)
  }
}

// Continue from the actual unloading position. Choose an accessible point
// ahead on a descending piste and join its time/speed profile, or ski out
// to a clear stopping spot. Cabin occupants walk away at boot speed.
export function afterLift(q, skis, seed, tracks, H, free, resume = false) {
  const p = [q.x, q.z],
    forward = point(p, q.yaw, 1.7)
  const points = [p]
  // A few adjacent nursery tows put a fence beside the unloading spot.
  // Allow a narrower berth until clear, then restore normal piste spacing.
  const narrow = !free(p)
  const room = (target) => {
    if (q.runout && distance(q.runout, target) < 2.35) return false
    return narrow ? free(target, Math.min(1.29, 0.68 + 0.1 * distance(p, target))) : free(target)
  }
  if (clearSpan(p, forward, room)) points.push(forward)
  let best = 111,
    join
  if (skis)
    for (const { path } of tracks) {
      for (let i = 0; i < path.length - 10; i += 2) {
        const n = path[i],
          d = distance(n.p, p)
        if (n.walk || d < 7 || d > best || n.h > q.y + 2) continue
        const heading = bearing(points.at(-1), n.p)
        const turn = Math.abs(wrap(heading - q.yaw))
        const merge = Math.abs(wrap(n.yaw - heading))
        const cost = d + turn * 13 + merge * 8 + Math.max(0, 100 - path.length + i) * 0.22
        // Approaching the nearest point on the wrong side of a hairpin
        // would require a U-turn. Let this skier carve a way out instead.
        if (turn > 1.63 || merge > 1.33 || cost >= best || !clearSpan(points.at(-1), n.p, room)) continue
        best = cost
        join = { path, i }
      }
    }
  if (join) {
    const { path, i } = join
    const a = points.at(-1),
      end = path[i].p
    const count = Math.ceil(distance(a, end) / 3.5)
    for (let j = 1; j < count; j++) points.push([mix(a[0], end[0], j / count), mix(a[1], end[1], j / count)])
    for (let j = i; j < path.length; j++) points.push(path[j].p)
  } else {
    const rng = random(Math.imul(seed + 411, 123457))
    let angle = q.yaw
    const turn = (rng() - 0.5) * 0.82
    for (let j = 0; j < (skis ? 34 : 18); j++) {
      const origin = points.at(-1)
      const goal = angle + (j < 5 ? turn * 0.39 : 0.15 * Math.sin(j * 0.62))
      const h = H(...origin)
      let next,
        score = -Infinity
      for (const k of [0, 1, -1, 2, -2, 3, -3]) {
        const r = goal + k * 0.365
        const target = point(origin, r, skis ? 3.8 : 2.7)
        const drop = h - H(...target)
        const value = (skis ? drop : 0) - k * k * 0.135
        if (value > score && (!skis || drop > -0.44) && clearSpan(origin, target, room)) {
          angle = r
          next = target
          score = value
          if (!skis) break
        }
      }
      if (!next) break
      points.push(next)
    }
  }
  // If even a short shuffle is blocked, stay at the unload until unseen.
  const track = timedPath(
    points,
    H,
    skis ? 10.8 : walkSpeed,
    resume ? 0 : skis ? 2.26 : walkSpeed,
    !skis || (resume && q.walk),
  )
  if (!track) return { duration: 0, path: [{ p, yaw: q.yaw }] }
  return track
}
