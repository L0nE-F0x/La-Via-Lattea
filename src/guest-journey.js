import { baseArrival } from './base-ground.js'
import { slideBox } from './contacts.js'
import { delayJourney } from './guest-contacts.js'
import { forest } from './forest.js'
import { clamp, mix } from './geometry.js'
import { exitPose, exitTime, landing } from './lift-people.js'
import {
  alignGlide,
  approach,
  bootPosition,
  carrierAt,
  occupant,
  place,
  release,
  slidesIn,
  smooth,
} from './lift-system.js'
import { CLOSE } from './resort.js'
import { unloadSpeed } from './unload.js'
import {
  at,
  bearing,
  distance,
  nearest,
  nearRoutes,
  point,
  prepare,
  smoothRoad,
  widthAt,
  wrap,
} from './routes.js'
import {
  changeTime,
  footing,
  sampleJourney,
  settle,
  tilt,
  timedPath,
  touchdown,
  walkSpeed,
  waypoints,
} from './slope-traffic.js'

// One guest per base spends the whole day on the same round: a café, the
// street, the lift line, the carrier, a piste and back to the café. The
// names are those of the mapped lift and runs, from top to bottom.
export const circuits = [
  { lift: 'Cit Roc', runs: ['1'], name: 'Alice', outfit: 2, variant: 0 },
  { lift: 'Trebials', runs: ['3'], name: 'Tommaso', outfit: 1, variant: 1 },
  { lift: 'Pattemouche-Anfiteatro', runs: ['Pattemouche'], name: 'Riccardo', outfit: 3, variant: 0 },
  { lift: 'Clotes', runs: ['52 alta', '52 bassa'], name: 'Irene', outfit: 4, variant: 1 },
  {
    lift: 'Jouvenceaux - Sportinia',
    runs: ['Link', 'Link', '16 bassa', '12 media', '12 bassa'],
    name: 'Ginevra',
    outfit: 7,
    variant: 1,
  },
  { lift: 'Ski Lodge - La Sellette', runs: ['72 media', '74'], name: 'Elena', outfit: 5, variant: 0 },
  { lift: 'Rafuyel', runs: ['90 tris'], name: 'Daniele', outfit: 6, variant: 2 },
  { lift: 'La Coche', runs: ['91'], name: 'Stefano', outfit: 3, variant: 2 },
  { lift: 'Prarial', runs: ['Mandarine'], name: 'Margaux', outfit: 4, variant: 2 },
]
export const stages = ['street', 'queue', 'lift', 'unload', 'piste', 'cafe']
const colours = [, 'teal', 'saffron', 'red', 'blue', 'plum', 'green', 'orange']

// Seconds on a break, and the time to turn round on the spot.
const rest = 42,
  pivot = 0.9
const skis = (r) => slidesIn(r)
const position = ({ x, z }) => [x, z]
const slug = (name) =>
  name
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .replace(/[^a-z]+/gi, '-')
    .toLowerCase()

// Join the mapped runs at their shared junctions into one line with its
// own widths. Several connecting trails can have the same name, so keep
// the combination that finishes closest to the lift.
export function descentLine(atlas, lift, names) {
  const base = lift.p[0]
  let best
  function follow(line, from, depth, parts) {
    if (depth === names.length - 1) {
      const all = [...parts, { line, from, to: line.len }]
      const len = all.reduce((sum, part) => sum + part.to - part.from, 0)
      const cost = distance(line.p.at(-1), base) * 3 + len * 0.2
      if (!(cost >= best?.cost)) best = { cost, parts: all }
      return
    }
    for (const [to, next, entry] of line.links ?? []) {
      const run = atlas.runs[next]
      if (to > from + 5 && run?.name === names[depth + 1])
        follow(run, entry, depth + 1, [...parts, { line, from, to }])
    }
  }
  for (const { line, s } of nearRoutes(atlas.runs, lift.p.at(-1), 95))
    if (line.name === names[0] && s < line.len * 0.6) follow(line, s, 0, [])
  if (!best) return null
  const p = [],
    widths = []
  for (const { line, from, to } of best.parts) {
    const stops = [from, ...line.s.filter((s) => s > from + 0.5 && s < to - 0.5), to]
    for (const s of stops) {
      const q = at(line, s)
      if (p.length && distance(p.at(-1), q) < 0.5) continue
      p.push(q)
      widths.push(widthAt(line, s))
    }
  }
  return prepare({ name: names.at(-1), p, widths, width: Math.max(...widths), parts: best.parts })
}

const nearestLift = (atlas, area, { lift }) =>
  atlas.lifts
    .filter((l) => l.name === lift && l.ops && l.stations?.[0])
    .sort((a, b) => distance(a.p[0], area.p) - distance(b.p[0], area.p))[0]

// The ticket office, rack and car are moved to whichever village the
// player visits. Keep their places clear in every village, all the time.
function arrivalBoxes(atlas, area) {
  const lift = atlas.lifts.reduce((a, b) => (distance(b.p[0], area.p) < distance(a.p[0], area.p) ? b : a))
  const { p, yaw } = baseArrival(area, lift)
  const office = point(point(p, yaw + Math.PI / 2, 2.86), yaw, 6.85)
  const r = yaw + Math.PI - 0.115
  const local = (u, v) => point(point(office, r + Math.PI / 2, u), r, v)
  return {
    p,
    boxes: [
      [...office, 6, 5, r],
      [...local(-4.67, 1.14), 2.6, 0.9, r],
      [...local(4.48, 2.51), 0.6, 0.6, r],
      [...local(5.62, 3.15), 0.6, 0.6, r],
      [...point(p, yaw - 1.035, 7.45), 2.4, 4.7, yaw - 1.075 + Math.PI],
    ],
  }
}

// Look up trunks and boulders by place. A village has hundreds of them.
function scatter(reach = 8) {
  const bins = new Map()
  const key = (x, z) => Math.floor(x / reach) * 65536 + Math.floor(z / reach)
  return {
    add(x, z, r) {
      for (const u of new Set([key(x - r, z - r), key(x + r, z - r), key(x - r, z + r), key(x + r, z + r)])) {
        if (!bins.has(u)) bins.set(u, [])
        bins.get(u).push({ x, z, r })
      }
    },
    hits([x, z]) {
      const near = bins.get(key(x, z))
      if (near) for (const o of near) if ((o.x - x) ** 2 + (o.z - z) ** 2 < o.r ** 2) return true
      return false
    },
  }
}

const cell = 1.25
const steps = [
  [1, 0],
  [-1, 0],
  [0, 1],
  [0, -1],
  [1, 1],
  [1, -1],
  [-1, 1],
  [-1, -1],
]

// Find a way on foot between two points. `cost` is the weight of a spot per
// metre, or Infinity inside an obstacle. Yields now and then so a caller
// can spread a long search over several frames.
export function* footpath(from, to, H, cost) {
  const spots = new Map()
  const id = (i, j) => (i + 2048) * 4096 + j + 2048
  function spot(i, j) {
    const k = id(i, j)
    let n = spots.get(k)
    if (!n) {
      const p = [from[0] + i * cell, from[1] + j * cell]
      n = { i, j, p, h: H(...p), w: i || j ? cost(p) : 1, g: Infinity }
      spots.set(k, n)
    }
    return n
  }
  const grade = (a, b) => Math.abs(a.h - b.h) / distance(a.p, b.p)
  const toll = (n, slope) => n.w * (1 + 9 * Math.max(0, slope - 0.13))
  const heap = []
  function push(n, f) {
    let i = heap.push([f, n]) - 1
    while (i && heap[(i - 1) >> 1][0] > heap[i][0]) {
      const up = (i - 1) >> 1
      ;[heap[up], heap[i]] = [heap[i], heap[up]]
      i = up
    }
  }
  function pop() {
    const top = heap[0],
      last = heap.pop()
    if (heap.length) {
      heap[0] = last
      for (let i = 0; ;) {
        let k = i
        for (const child of [2 * i + 1, 2 * i + 2])
          if (child < heap.length && heap[child][0] < heap[k][0]) k = child
        if (k === i) break
        ;[heap[k], heap[i]] = [heap[i], heap[k]]
        i = k
      }
    }
    return top
  }
  const start = spot(0, 0)
  start.g = 0
  push(start, distance(from, to))
  let end
  for (let count = 0; heap.length && count < 42000; count++) {
    const [f, n] = pop()
    if (f > n.g + distance(n.p, to) + 1e-6) continue
    if (distance(n.p, to) < cell) {
      end = n
      break
    }
    for (const [u, v] of steps) {
      const m = spot(n.i + u, n.j + v)
      if (m.w === Infinity) continue
      // A diagonal step must not squeeze between two corners.
      if (u && v && (spot(n.i + u, n.j).w === Infinity || spot(n.i, n.j + v).w === Infinity)) continue
      const slope = grade(n, m)
      if (slope > 0.8) continue
      const g = n.g + distance(n.p, m.p) * toll(m, slope)
      if (g >= m.g - 1e-9) continue
      m.g = g
      m.from = n
      push(m, g + distance(m.p, to))
    }
    if (count % 50 === 49) yield
  }
  if (!end) return null
  const path = []
  for (let n = end; n; n = n.from) path.unshift(n)
  path.push({ p: to, h: H(...to), w: 1, g: end.g })
  // Straighten the grid where a direct line is as easy to walk.
  const line = [path[0].p]
  for (let i = 0; i < path.length - 1;) {
    let j = Math.min(path.length - 1, i + 42)
    for (; j > i + 1; j--) {
      if (direct(path[i], path[j], H, cost, toll)) break
      if (j % 6 === 0) yield
    }
    line.push(path[j].p)
    i = j
    yield
  }
  const soft = resample(smoothRoad(line), 1.7)
  return soft.every((p, i) => !i || clearWalk(soft[i - 1], p, cost)) ? soft : resample(line, 1.7)
}

function clearWalk(a, b, cost) {
  const n = Math.ceil(distance(a, b) / 0.45)
  for (let i = 1; i < n; i++)
    if (cost([mix(a[0], b[0], i / n), mix(a[1], b[1], i / n)]) === Infinity) return false
  return true
}

function direct(a, b, H, cost, toll) {
  const len = distance(a.p, b.p)
  const n = Math.ceil(len / 0.6)
  let total = 0,
    h = a.h
  for (let i = 1; i <= n; i++) {
    const p = [mix(a.p[0], b.p[0], i / n), mix(a.p[1], b.p[1], i / n)]
    const w = i === n ? b.w : cost(p)
    if (w === Infinity) return false
    const next = H(...p)
    total += (len / n) * toll({ w }, (Math.abs(next - h) * n) / len)
    h = next
  }
  return total <= (b.g - a.g) * 1.015 + 0.05
}

function resample(points, step) {
  const line = prepare({ p: points })
  const n = Math.max(1, Math.ceil(line.len / step))
  return Array.from({ length: n + 1 }, (_, i) => at(line, (line.len * i) / n))
}

// Put the guest's whole round together from the survey: where they rest,
// which side of the line they join, the run and both walks in the village.
export function* layout(index, atlas, world, terrain, free) {
  const H = terrain.height
  const area = atlas.areas[index],
    circuit = circuits[index]
  if (!area || !circuit || !world.cable) return null
  const lift = nearestLift(atlas, area, circuit)
  const line = lift && descentLine(atlas, lift, circuit.runs)
  if (!line) return null
  const st = lift.stations[0]
  const huts = atlas.huts.filter((h) => distance(h.p, area.p) < 600 || nearest(line, h.p).d < 60)
  const arrival = arrivalBoxes(atlas, area)

  // Trees and rocks are planted from a fixed seed. Look up the ones in the
  // village without generating the rest of the valley around it.
  const trees = scatter()
  if (terrain.land) {
    const reach = 190
    const [x, z] = st.entrance
    const visit = forest(
      {
        height: H,
        forestClear: terrain.forestClear,
        woodland: terrain.woodland,
        towns: terrain.towns,
        land: (X, Z) => (Math.abs(X - x) < reach && Math.abs(Z - z) < reach ? terrain.land(X, Z) : 2),
      },
      false,
    )
    visit(
      x,
      z,
      (X, Z, h, d, seed, size) => trees.add(X, Z, 0.55 + 0.3 * size),
      (X, Z, h, d, seed, size) => trees.add(X, Z, 0.5 + 1.3 * size),
    )
    yield
  }
  const road = atlas.road?.filter((p) => distance(p, st.entrance) < 900)
  const street = road?.length > 1 ? prepare({ p: road }) : null
  // Other people file into the line from behind the entrance.
  const file = (p) => {
    const [u, v] = st.local(p)
    return Math.abs(u - st.rail) < 2.1 && v < -16 && v > -33
  }
  function cost(p) {
    if (!free(p, 0.62)) return Infinity
    for (const box of arrival.boxes) if (slideBox([...p], box, 0.7)) return Infinity
    for (const h of huts) if (distance(h.p, p) < 14) return Infinity
    if (trees.hits(p)) return Infinity
    let w = free(p, 1.29) ? 1 : 1.9
    if (world.snow?.contains(...p)) w *= 1.2
    if (distance(p, arrival.p) < 2.8 || file(p)) w *= 3.5
    if (street) {
      const { d } = nearest(street, p)
      if (d < 7) w += d < 5.5 ? 6 : 1.5
    }
    return w
  }

  // Ski down the mapped line first. Its last point decides which café is
  // on the way. Narrow the turns if a wide one clips the next bend.
  const open = (p, pad) => free(p, pad) && huts.every((h) => distance(h.p, p) > 13.5)
  let run = []
  search: for (const width of [0.8, 0.5, 0.24])
    for (let k = 0; k < 8; k++) {
      const points = waypoints(line, 7919 * (index + 1) + 131 * k, H, open, false, width)
      if (points.length > run.length) run = points
      yield
      if (run.length && distance(run.at(-1), line.p.at(-1)) < 15) break search
    }
  if (run.length < 14) return null
  const finish = run.at(-1)

  // Stand to one side of the file, put the skis on and then step in. Each
  // lane leaves the lift on its own side and needs its own way to the run.
  const bays = []
  for (const lane of [-1, 1]) {
    const descent = yield* downhill(lift, lane, run, H, open, world, cost)
    if (!descent) continue
    for (const v of [-19.6, -21.4, -23.5]) {
      const p = st.world(st.rail + lane * 3.1, v)
      if (cost(p) < Infinity) bays.push({ lane, descent, p, far: -v })
    }
  }
  const spots = services(index, atlas, world, cost)
    .map((s) => ({ ...s, far: distance(s.p, st.entrance) + 0.6 * distance(s.p, finish) }))
    .sort((a, b) => a.far - b.far)
  for (const spot of spots.slice(0, 5)) {
    const home = yield* footpath(finish, spot.p, H, cost)
    if (!home) continue
    const sides = bays.sort((a, b) => distance(a.p, spot.p) + a.far - distance(b.p, spot.p) - b.far)
    for (const { lane, descent, p: bay } of sides.slice(0, 2)) {
      const out = yield* footpath(spot.p, bay, H, cost)
      if (!out) continue
      const last = descent.path.at(-1)
      return {
        index,
        area,
        lift,
        st,
        line,
        lane,
        service: spot,
        bay,
        out: timedPath(out, H, walkSpeed, 0, true),
        home: timedPath(home, H, walkSpeed, 0, last.walk),
        descent,
        points: { street: out, piste: descent.path.map((n) => n.p), cafe: home },
      }
    }
  }
  return null
}

// Prefer the village's own meeting place. Otherwise wait beside a café
// door, leaving the doorway free for the player.
function services(index, atlas, world, cost) {
  const beside = (p, yaw, reach) =>
    reach.map((d) => point(p, yaw + Math.PI / 2, d)).find((q) => cost(q) < Infinity)
  const found = []
  for (const { area, name, cafe, p, service } of world.places ?? []) {
    if (area !== index || !service) continue
    const q = beside(service, bearing(service, p ?? service), [1, -1, 1.6, -1.6, 0])
    if (q) found.push({ name: cafe ?? name, p: q, face: p ? bearing(q, p) : 0 })
  }
  if (found.length) return found
  for (const { area, kind, name, p, yaw } of atlas.doors ?? []) {
    if (area !== index || kind !== 'cafe') continue
    const q = beside(p, yaw, [2.1, -2.1, 2.7, -2.7, 3.3, -3.3])
    if (q) found.push({ name, p: q, face: yaw + 0.45 * Math.sign(wrap(bearing(q, p) - yaw)) })
  }
  return found
}

// Many summits let people off facing away from their piste. Turn on an arc
// and straighten up towards the run, clear of fences and of the middle lane
// where the player stops. Keep the climb small enough to glide over.
const bends = [-1, 1].flatMap((side) =>
  [4.2, 6.5, 10, 15].flatMap((radius) => [0, 3].map((lead) => [side, radius, lead])),
)
function* carve(q, run, H, free) {
  const p = position(q)
  const narrow = !free(p)
  const room = (target) =>
    distance(q.runout, target) > 2.35 &&
    free(target, narrow ? Math.min(1.29, 0.68 + 0.1 * distance(p, target)) : 1.29)
  let best = Infinity,
    way = null
  for (let i = 0; i < Math.min(60, run.length - 12); i++) {
    const goal = run[i]
    if (distance(goal, p) > 160) continue
    const onward = bearing(goal, run[i + 1])
    for (const [side, radius, lead] of bends) {
      const start = point(p, q.yaw, lead)
      const centre = point(start, q.yaw + (side * Math.PI) / 2, radius)
      const away = distance(centre, goal)
      if (away < radius + 0.5) continue
      const straight = Math.sqrt(away ** 2 - radius ** 2)
      const heading = bearing(centre, goal) + side * Math.atan2(radius, straight)
      const arc = (((side * (heading - q.yaw)) % (2 * Math.PI)) + 2 * Math.PI) % (2 * Math.PI)
      const merge = Math.abs(wrap(onward - heading))
      const len = lead + radius * arc + straight
      let cost = len + arc * 3 + merge * 14
      if (arc > 3.7 || merge > 1.1 || cost >= best) continue
      const points = lead ? [p, point(p, q.yaw, lead / 2), start] : [p]
      const turns = Math.ceil((radius * arc) / 1.4)
      // A short first step leaves room to stop if the ramp leads uphill.
      for (let j = lead ? 1 : 0.4; j <= turns; j = Math.floor(j) + 1)
        points.push(point(centre, q.yaw + side * ((arc * j) / turns) - (side * Math.PI) / 2, radius))
      const curved = points.length
      const from = points.at(-1),
        count = Math.ceil(straight / 1.4)
      for (let j = 1; j < count; j++)
        points.push([mix(from[0], goal[0], j / count), mix(from[1], goal[1], j / count)])
      let climb = 0
      for (let j = 1; j < points.length; j++) climb += Math.max(0, H(...points[j]) - H(...points[j - 1]))
      // Leave enough speed to glide clear of the ramp before any climb.
      cost += climb * 12 + 60 * Math.max(0, H(...points[2]) - H(...p) - 0.05)
      if (climb > 4 || cost >= best || !points.every((target, j) => !j || room(target))) continue
      best = cost
      // Thin out the straight. The run itself has a point every few metres.
      way = [...points.filter((_, j) => j < curved || (j - curved) % 2), ...run.slice(i)]
    }
    if (i % 6 === 5) yield
  }
  return way
}

// Time the descent from the exact spot where this lane leaves the lift.
// Off a chair ski straight on. Out of a cabin walk to the snow first.
function* downhill(l, lane, run, H, free, { cable, snow }, cost) {
  const r = { l, dir: 1, type: l.citRoc ? 'six' : l.type, at: 0 }
  const end = carrierAt(r, l.ops.trip, cable)
  const start = landing(r, end, lane, H)
  const onSkis = skis(r)
  const track = (points) => ({
    ...timedPath(points, H, 10.8, onSkis ? unloadSpeed : walkSpeed, !onSkis),
    heading: start.yaw,
    ramp: touchdown(start, onSkis, H, snow),
  })
  if (onSkis) {
    const points = yield* carve(start, run, H, free)
    if (points) return track(points)
  }
  // Otherwise glide clear of the ramp and walk round to the start of the run.
  const p = position(start)
  const ahead = onSkis ? [1.5, 3].map((d) => point(p, start.yaw, d)) : []
  const from = ahead.at(-1) ?? p
  if (!ahead.every((q) => free(q, 0.62))) return null
  let first = 0
  while (first < run.length - 12 && (distance(run[first], p) < 12 || H(...run[first]) > H(...p) + 1)) first++
  const walk = yield* footpath(from, run[first], H, (q) => {
    if (start.runout && distance(start.runout, q) < 2.35) return Infinity
    return distance(q, from) < 6 && free(q, 0.3) ? 1 : cost(q)
  })
  return walk && track([...(ahead.length ? [p, ahead[0]] : []), ...walk, ...run.slice(first + 1)])
}

export function guestJourneys(atlas, world, { terrain, free, observed = () => false }) {
  const H = terrain.height
  let time = 0,
    previous,
    planning = null
  const travellers = []

  for (const [index, area] of atlas.areas.entries()) {
    const circuit = circuits[index]
    const lift = circuit && world.cable && nearestLift(atlas, area, circuit)
    if (!lift) continue
    const { name, outfit, variant } = circuit
    const id = slug(area.name) + '-' + slug(name)
    // One object for the pooled actors, contacts and the replay tape.
    const guest = { kind: 'ski', outfit, variant, scale: 1, name, journey: id }
    const record = {
      id,
      name,
      area: index,
      areaName: area.name,
      kind: 'ski',
      outfit,
      variant,
      colour: colours[outfit],
      lift: circuit.lift,
      runs: circuit.runs.filter((run) => run !== 'Link'),
      place: null,
      stage: 'cafe',
      activity: 'Getting ready',
      doneForDay: false,
      present: false,
      carried: null,
      p: [...area.p],
      y: H(...area.p),
      yaw: 0,
      speed: 0,
      wait: null,
      departure: null,
      lap: 0,
    }
    travellers.push({
      index,
      lift,
      guest,
      record,
      plan: undefined,
      leg: 'rest',
      started: 0,
      from: 0,
      pace: 1,
      held: 0,
      seat: null,
      r: null,
      join: null,
      riding: false,
      // The last few times this guest got on or off a lift.
      moves: [],
      handoff: null,
      epoch: -1,
      clock: 0,
      hour: 0,
    })
  }

  // Finish the round for one village now, or keep going for a moment.
  function prepareRound(s, until = Infinity) {
    s.search ??= layout(s.index, atlas, world, terrain, free)
    for (;;) {
      const step = s.search.next()
      if (step.done) {
        s.plan = step.value ?? null
        s.search = null
        if (!s.plan) {
          console.warn('No guest round for', s.record.areaName)
          return true
        }
        s.record.place = s.plan.service.name
        s.record.p = [...s.plan.service.p]
        s.record.y = soles(s, s.record.p, true)
        s.from = s.plan.service.face
        return true
      }
      if (performance.now() > until) return false
    }
  }
  const clockOf = (s) => s.plan.lift.ops.clock

  // ---- On the lift, timed by the lift's own clock ----------------------

  // Either the lift or the crowd draws a guest, never both.
  function handOver(s, riding) {
    if (s.riding === riding) return
    s.riding = riding
    s.moves.push({ at: time, riding })
    if (s.moves.length > 8) s.moves.shift()
  }
  function leaveSeat(s) {
    if (s.seat) {
      const i = s.r.seats.indexOf(s.seat)
      if (i >= 0) s.r.seats.splice(i, 1)
    }
    s.seat = s.r = s.join = null
    handOver(s, false)
  }

  // Take a real place on a departure. Never replace somebody who has
  // already been seen waiting for it, or another guest's reservation.
  function reserve(s, r, force = false) {
    const { lane } = s.plan
    const i = r.seats.findIndex((g) => g.lane === lane)
    const taken = r.seats[i]
    if (taken && (taken.journey || (!force && world.traffic.shown?.has(taken)))) return false
    leaveSeat(s)
    const { outfit, variant } = s.guest
    s.seat = { lane, outfit, variant, journey: s.guest, carry: skis(r) ? undefined : 1, boarded: false }
    s.seat.enter = (q, now) => stepIn(s, q, now)
    s.r = r
    if (taken) r.seats[i] = s.seat
    else r.seats.push(s.seat)
    return true
  }

  // Cable cars leave minutes apart and their passengers stand in view the
  // whole time. Book the first one this guest can reach on foot.
  function bookAhead(s, eta) {
    const op = s.plan.lift.ops,
      clock = op.clock
    if (!s.plan.lift.tram || !clock.open || s.r) return
    const first = op.number(clock.now + release + eta, 1) + 1
    for (let n = first; n < first + 3; n++) if (reserve(s, op.departure(n, 1, clock.hour))) return
  }

  // Step into the file behind the last group, once that group has gone by.
  function joinLine(s) {
    const { lift, st, lane, bay } = s.plan
    const op = lift.ops,
      { now, hour, open } = op.clock
    if (!open) return false
    if (!lift.tram) {
      const depth = op.count(hour, 1)
      const r = op.departure(op.number(now + release, 1) + 1 + depth, 1, hour)
      const spare = (r.at - release - now) / op.spacing - depth
      if (spare > 0.42 || !reserve(s, r)) return false
    } else {
      // The two departures on show. A later one has no line to stand in.
      const last = op.number(now + release, 1) + 2
      if (!s.r || s.r.at - release - now < 9 || s.r.seq > last) {
        leaveSeat(s)
        for (let n = op.number(now + release + 9, 1) + 1; n <= last && !s.r; n++)
          reserve(s, op.departure(n, 1, hour))
        if (!s.r) return false
      }
    }
    const { r } = s
    const boots = { x: bay[0], z: bay[1], yaw: st.yaw }
    const start = skis(r) ? place(boots, 0, -0.47) : boots
    const row = approach(st, r, lane, now - r.at)
    const far = distance(position(row), position(start))
    s.join = { at: now, start, duration: clamp(far / 1.1, 1.8, Math.max(1.8, r.at - release - now - 0.7)) }
    s.seat.boarded = true
    handOver(s, true)
    return true
  }

  // Blend from the bay beside the line into the moving file. Slide across
  // behind the fence first, then follow the lane.
  function stepIn(s, q, now) {
    const { at: began, start, duration } = s.join
    if (now >= began + duration) return q
    const { st } = s.plan
    const a = st.local(position(start)),
      b = st.local(position(q))
    const spot = (age) => {
      const f = smooth(0, duration, age)
      const v = mix(a[1], b[1], f)
      const edge = Math.max(a[1] + 0.6, Math.min(-17.2, b[1]))
      return [mix(a[0], b[0], smooth(a[1], edge, v)), v]
    }
    const age = Math.max(0, now - began)
    const f = smooth(0, duration, age)
    const here = spot(age)
    const back = spot(Math.max(0, age - 0.06)),
      ahead = spot(Math.min(duration, age + 0.06))
    const u = ahead[0] - back[0],
      v = ahead[1] - back[1]
    const pace = Math.hypot(u, v) / 0.12
    const [x, z] = st.world(...here)
    const yaw = st.yaw + Math.atan2(u, Math.max(v, 1e-6)) * clamp(pace / 0.7)
    const snow = H(x, z) + footing(!skis(s.r), true, world.snow.groomedAt(x, z))
    const out = { ...q, x, z, yaw, y: mix(snow, st.height(...here), f) }
    if (q.pitch !== undefined) {
      const ground = tilt(H, x, z, yaw)
      out.pitch = mix(ground.pitch, q.pitch, f)
      out.roll = mix(ground.roll, q.roll, f)
    }
    return out
  }

  // Where this passenger is in the lift's frame, seen or unseen.
  function aboard(s, now) {
    const { r, plan } = s
    const { st, lane } = plan,
      { cable } = world
    const t = now - r.at,
      { trip } = r.l.ops
    if (t < 0) {
      const q = approach(st, r, lane, t)
      if (skis(r)) alignGlide(st, q, t)
      return stepIn(s, q, now)
    }
    if (t < trip) return occupant(carrierAt(r, t, cable), r, lane)
    return exitPose(r, carrierAt(r, trip, cable), lane, t - trip, H).q
  }

  // A guest on the last chair still needs the descent and the walk home.
  const onRun = (s) => s.riding || s.leg === 'piste' || s.leg === 'cafe'

  function atCafe(s) {
    leaveSeat(s)
    s.leg = 'rest'
    s.from = s.plan.service.face
    s.handoff = { age: 0 }
    s.guest.fall = null
  }

  // Closing time reached a guest still outside the reader. Turn round,
  // shoulder the skis and go back the way they came.
  function turnAway(s, now) {
    const { st, points, lift } = s.plan
    const q = aboard(s, now)
    const boots = skis(s.r) ? bootPosition(q) : q
    const [u, v] = st.local(position(boots))
    const back = [position(boots)]
    if (v > -17) back.push(st.world(u, mix(v, -17.2, 0.5)), st.world(u, -17.4))
    const out = resample([...back, ...points.street.slice(0, -1).reverse()], 1.7)
    leaveSeat(s)
    s.leg = 'return'
    s.from = q.yaw
    s.track = timedPath(out, H, walkSpeed, 0, lift.tram)
    s.handoff = { age: 0 }
  }

  // Runs before the lift draws this frame, so each guest is either in the
  // line, on a carrier or on the snow. A replay keeps the clock still and
  // nothing moves on.
  function ride() {
    for (const s of travellers) {
      if (!s.plan) continue
      const op = s.plan.lift.ops,
        { clock } = op
      if (!clock || s.epoch < 0) continue
      if (s.epoch !== op.epoch) {
        // The service restarted: another morning, or the player chose a
        // different hour. The old departures are gone.
        const jumped = clock.now < s.clock || (clock.hour - s.hour + 24) % 24 > 0.1
        s.epoch = op.epoch
        if (s.riding || (jumped && !clock.open && onRun(s))) atCafe(s)
        else leaveSeat(s)
        if (jumped && clock.open && !s.record.present) {
          s.record.present = true
          atCafe(s)
        }
        bookAhead(s, remaining(s))
      }
      s.clock = clock.now
      s.hour = clock.hour
      if (!s.r) continue
      const t = clock.now - s.r.at
      if (!s.riding) {
        // Too late for the booked cabin. Leave the place empty.
        if (t > -release - 4 || !op.holds(s.r)) leaveSeat(s)
        continue
      }
      if (t < -release && !op.holds(s.r)) {
        turnAway(s, clock.now)
        continue
      }
      const age = t - op.trip - exitTime(s.r)
      if (age >= 0) {
        leaveSeat(s)
        s.leg = 'piste'
        s.handoff = { age }
        s.record.lap++
        bookAhead(s, remaining(s))
        continue
      }
      // Report the boots. On a chair they are ahead of the seat.
      const seat = aboard(s, clock.now)
      const q = skis(s.r) ? bootPosition(seat) : seat
      note(s, q, t < 0 ? 'queue' : t < op.trip ? 'lift' : 'unload')
      s.record.y = q.y
      s.record.wait = t < 0 ? -t : null
    }
  }

  // ---- On the snow and in the street, timed by the game ----------------

  const legs = {
    rest: () => rest,
    street: (s) => pivot + s.plan.out.duration,
    gear: (s) => (s.plan.lift.tram ? 0.7 : changeTime + 0.2),
    piste: (s) => s.plan.descent.duration,
    cafe: (s) => s.plan.home.duration + turn(s.plan.home),
    return: (s) => s.track.duration + turn(s.track),
  }
  const turn = (track) => (track.path[0].hold ? 0 : pivot)
  // Seconds until this guest could be standing beside the lift line.
  function remaining(s) {
    const order = ['piste', 'cafe', 'rest', 'street', 'gear']
    const i = Math.max(0, order.indexOf(s.leg === 'return' ? 'cafe' : s.leg))
    const spent = s.handoff ? s.handoff.age : time - s.started
    return order.slice(i).reduce((sum, leg) => sum + legs[leg](s), 0) - Math.min(spent, legs[order[i]](s))
  }

  // Follow a track from a standstill, facing the way we were looking.
  function along(s, track, age) {
    const wait = turn(track)
    const q = sampleJourney(track, Math.max(0, age - wait))
    const f = smooth(0, pivot, age)
    if (f < 1) q.yaw = s.from + wrap(q.yaw - s.from) * f
    return q
  }
  const still = (p, yaw, more) => ({ x: p[0], z: p[1], yaw, speed: 0, turn: 0, step: 0, walk: true, ...more })

  function next(s, leg, yaw, over = 0) {
    s.leg = leg
    s.from = yaw
    s.started = time - over
  }

  // A chair leaves every few seconds. Stay at the café until the next cabin
  // is due, and stay for good when the lifts are about to close.
  function due(s, clock) {
    if (!clock?.open || clock.hour > CLOSE - 0.3) return false
    if (!s.plan.lift.tram) return true
    const walk = legs.street(s) + legs.gear(s) + 2
    bookAhead(s, walk)
    return !!s.r && s.r.at - release - clock.now < walk + 24
  }

  // The pose at this moment. Any time left over from one leg carries into
  // the next, however long the frame was.
  function pose(s) {
    const { plan, guest } = s
    const clock = clockOf(s)
    for (let i = 0; ; i++) {
      const age = time - s.started
      const over = age - legs[s.leg](s)
      const done = over >= 0 && !guest.fall && i < 6
      switch (s.leg) {
        case 'rest': {
          const { p, face } = plan.service
          const q = still(p, s.from + wrap(face - s.from) * smooth(0, pivot, age), { carry: 1 })
          if (done && due(s, clock)) next(s, 'street', face)
          return q
        }
        case 'street': {
          const q = along(s, plan.out, age)
          if (!done) return q
          next(s, 'gear', plan.out.path.at(-1).yaw, over)
          continue
        }
        case 'gear': {
          const yaw = s.from + wrap(plan.st.yaw - s.from) * smooth(0, 0.8, age)
          const f = plan.lift.tram ? 1 : 1 - smooth(0.2, changeTime + 0.2, age)
          const q = still(plan.bay, yaw, { walk: f > 0, carry: f })
          if (!done) return q
          if (!clock?.open) {
            s.track = timedPath([...plan.points.street].reverse(), H, walkSpeed, 0, !!plan.lift.tram)
            next(s, 'return', yaw)
          } else joinLine(s)
          return q
        }
        case 'piste': {
          const q = sampleJourney(plan.descent, age)
          q.yaw += wrap(plan.descent.heading - q.yaw) * (1 - smooth(0, pivot, age))
          q.settle = settle(plan.descent.ramp, age)
          if (!done) return q
          next(s, 'cafe', q.yaw, over)
          continue
        }
        default: {
          const q = along(s, s.leg === 'cafe' ? plan.home : s.track, age)
          if (!done) return q
          next(s, 'rest', q.yaw, over)
        }
      }
    }
  }

  // Let the player stand in the way for a moment before squeezing past.
  function giveWay(s, q, p, onFoot, dt) {
    const dx = p[0] - q.x,
      dz = p[1] - q.z
    const ahead = dx * Math.sin(q.yaw) + dz * Math.cos(q.yaw),
      side = Math.abs(dx * Math.cos(q.yaw) - dz * Math.sin(q.yaw))
    const blocked = onFoot && q.walk && s.leg !== 'rest' && s.leg !== 'gear'
    const near = blocked && ahead > 0.1 && ahead < 1.7 && side < 0.7
    s.held = near ? s.held + dt : Math.max(0, s.held - dt * 0.5)
    const target = near && s.held < 5 ? 0 : 1
    s.pace += clamp(target - s.pace, -3.4 * dt, 2.2 * dt)
    if (s.pace < 1) {
      s.started += dt * (1 - s.pace)
      q.speed *= s.pace
    }
  }

  const doing = {
    queue: (s) => 'Waiting for ' + s.record.lift,
    lift: (s) => 'Riding ' + s.record.lift,
    unload: (s) => 'Getting off ' + s.record.lift,
    piste: (s, q) => (q.walk ? 'On foot · ' : 'Skiing down ') + (s.runsText ??= s.record.runs.join(', ')),
    street: (s) => 'Walking to ' + s.record.lift,
    gear: (s) => 'Getting ready at ' + s.record.lift,
    cafe: (s) => 'Walking to ' + s.record.place,
    return: (s) => 'Walking back to ' + s.record.place,
    rest: (s) => 'On a break at ' + s.record.place,
  }
  const stageOf = {
    rest: 'cafe',
    street: 'street',
    gear: 'street',
    piste: 'piste',
    cafe: 'cafe',
    return: 'cafe',
  }
  // Where the crowd draws the boots, so that a camera can follow `record.y`
  // from the snow to a carrier and back.
  const soles = (s, x, z, walking) =>
    H(x, z) + footing(walking, !walking, world.snow.groomedAt(x, z), s.guest.scale)

  // Lazily evaluate record.y for distant guests (>450 m) so far-away villages
  // never pay for H() + snow.groomedAt() until followed or inspected.
  for (const s of travellers) {
    s.yVal = s.record.y ?? 0
    s.yDirty = false
    s.yWalk = true
    s.ySettle = 0
    Object.defineProperty(s.record, 'y', {
      enumerable: true,
      configurable: true,
      get() {
        if (s.yDirty) {
          s.yVal = soles(s, s.record.p[0], s.record.p[1], s.yWalk) + s.ySettle
          s.yDirty = false
        }
        return s.yVal
      },
      set(v) {
        s.yVal = v
        s.yDirty = false
      },
    })
  }

  function note(s, q, leg) {
    const { record } = s
    record.stage = stageOf[leg] ?? leg
    const walkKey = leg === 'piste' ? Boolean(q.walk) : false
    if (s.actLeg !== leg || s.actWalk !== walkKey || !record.activity) {
      s.actLeg = leg
      s.actWalk = walkKey
      record.activity = doing[leg](s, q)
    }
    // The café stage includes the walk back. Finish only on arrival.
    record.doneForDay = leg === 'rest' && !clockOf(s).open
    record.p[0] = q.x
    record.p[1] = q.z
    record.yaw = q.yaw
    record.speed = q.speed ?? 0
    // A cabin booked for later says nothing about the skis right now.
    record.carried = q.walk || (s.riding && s.seat.carry) ? 'back' : 'feet'
    record.departure = s.riding ? s.r.seq : null
  }

  function walk(t, p, onFoot, emit) {
    const dt = clamp(t - (previous ?? t), 0, 0.125)
    previous = time = t
    // Nobody sets out before the lifts have a timetable.
    if (!travellers.some((s) => s.lift.ops.clock)) return
    // Arriving by fast travel is already a cut. Plan that village at once
    // and the others a little at a time.
    for (const s of travellers)
      if (s.plan === undefined && distance(p, atlas.areas[s.index].p) < 700) prepareRound(s)
    planning = planning?.plan === undefined ? planning : null
    planning ??= travellers.find((s) => s.plan === undefined)
    if (planning) prepareRound(planning, performance.now() + 1.5)

    for (const s of travellers) {
      if (!s.plan || s.riding) continue
      const { guest, record } = s
      const clock = clockOf(s)
      if (!clock) continue
      if (s.epoch < 0) {
        // Join the day part way through a break, a little apart.
        s.epoch = s.plan.lift.ops.epoch
        s.clock = clock.now
        s.hour = clock.hour
        record.present = clock.open
        s.leg = 'rest'
        s.handoff = { age: rest - 12 - ((s.index * 7) % 23) }
        bookAhead(s, remaining(s))
      }
      if (s.handoff) {
        s.started = t - s.handoff.age
        s.handoff = null
      }
      if (!record.present) {
        // Come out for the first lift while nobody is looking.
        if (!clock.open || clock.hour > CLOSE - 1 || observed(s.plan.service.p)) continue
        record.present = true
        next(s, 'rest', s.plan.service.face)
      }
      if (guest.fall) delayJourney(guest, t, s)
      const q = pose(s)
      const dist = Math.hypot(p[0] - q.x, p[1] - q.z)
      if (dist < 4) giveWay(s, q, p, onFoot, dt)
      else if (s.pace < 1 || s.held > 0) giveWay(s, q, p, onFoot, dt)
      const leg = s.riding ? 'gear' : s.leg
      note(s, q, leg)
      const settleY = q.settle?.y ?? 0
      if (dist <= 450) {
        s.yVal = soles(s, q.x, q.z, q.walk) + settleY
        s.yDirty = false
      } else {
        s.yWalk = q.walk
        s.ySettle = settleY
        s.yDirty = true
      }
      record.wait = null
      // Off home after the last run, once out of sight.
      if (record.doneForDay && t - s.started > rest && !observed(record.p)) {
        record.present = false
        s.actLeg = null
        record.activity = 'Home until the first lift'
        continue
      }
      if (dist <= 450 || guest.fall) emit(guest, q)
    }
  }

  const find = (key) => travellers.find((s) => s.index === key || s.record.id === key)

  // Put a guest at the beginning of a stage. This is a cut, meant for a
  // guide that is about to travel there, for captures and for tests.
  function start(key, stage = 'street') {
    const s = find(key)
    if (!s || !stages.includes(stage)) return null
    if (s.plan === undefined) prepareRound(s)
    const op = s.plan?.lift.ops,
      clock = op?.clock
    if (!clock) return null
    s.epoch = op.epoch
    s.clock = clock.now
    s.hour = clock.hour
    if (['queue', 'lift', 'unload'].includes(stage) && !clock.open) return null
    let carrier = null
    if (stage === 'lift' || stage === 'unload') {
      // Sit down on a carrier that has left already. Between two cable
      // cars there may not be one, so leave the guest where they are.
      const before = stage === 'lift' ? 2 : Math.max(2, op.trip - op.spacing - 2)
      carrier = op.departure(op.number(clock.now - before, 1), 1, clock.hour)
      if (clock.now - carrier.at > op.trip - 1) return null
    }
    leaveSeat(s)
    s.guest.fall = null
    s.handoff = null
    s.record.present = true
    s.pace = 1
    s.held = 0
    const { plan } = s
    if (carrier) {
      reserve(s, carrier, true)
      s.join = { at: -Infinity, duration: 0, start: null }
      s.seat.boarded = true
      handOver(s, true)
      ride()
      return s.record
    }
    if (stage === 'street') next(s, 'street', plan.service.face)
    else if (stage === 'queue') next(s, 'gear', plan.out.path.at(-1).yaw)
    else if (stage === 'piste') next(s, 'piste', plan.descent.path[0].yaw)
    else next(s, 'cafe', plan.descent.path.at(-1).yaw)
    const p = { street: plan.service.p, queue: plan.bay, piste: plan.descent.path[0].p }[stage]
    const [x, z] = p ?? plan.home.path[0].p
    note(s, { x, z, yaw: s.from, walk: stage !== 'piste' }, s.leg)
    bookAhead(s, remaining(s))
    return s.record
  }

  // The tape shows this guest on the snow while the lift, which stays as
  // it was when the replay opened, has them aboard. Believe the tape. It
  // keeps each sample until the next one, up to a tenth of a second.
  const afoot = (s, t) => {
    const last = s.moves.findLast((move) => move.at <= t)
    return last ? !last.riding : !s.moves.length || s.moves[0].riding
  }
  function playback(t) {
    for (const s of travellers)
      if (s.riding && (afoot(s, t) || afoot(s, t - 0.12))) world.traffic.conceal?.(s.guest)
  }

  return {
    records: travellers.map((s) => s.record),
    get: (key) => find(key)?.record ?? null,
    activeRun(key) {
      const s = find(key)
      return s?.record.present && onRun(s) ? s.plan.points : null
    },
    route: (key) => {
      const s = find(key)
      if (s && s.plan === undefined) prepareRound(s)
      return s?.plan ?? null
    },
    start,
    ride,
    walk,
    playback,
    guests: travellers.map((s) => s.guest),
  }
}
