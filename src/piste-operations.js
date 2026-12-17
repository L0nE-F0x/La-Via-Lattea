import { clamp, mix } from './geometry.js'
import { at, bearing, distance, nearest, point, prepare, widthAt, wrap } from './routes.js'
import { obstacleIndex } from './slope-traffic.js'
import { CLOSE, OPEN } from './resort.js'
import { parkRun, parkSites, boxSite } from './park-shape.js'
import { snowConditions } from './snow-surface.js'
import { buildSnowcat, cat, catBoxes, drapeLight, poseSnowcat, stepSpray } from './snowcat.js'
import * as T from 'three/webgpu'

// Piste operations: one grooming machine for each of the nine bases. The
// simulation is pure arithmetic on the atlas, so the planner and the shift
// logic run in node. Only the few machines near the camera get a mesh.
//
// Everything below is [x, z] in metres, hours are local fractional hours and
// movement uses the real seconds the game passes to `update`.

export const swath = 5.0 // width of one groomed pass, with the tiller down
export const laneStep = 4.6 // spacing between passes, a little overlap
export const edgePad = 2.4 // outer swath edge keeps this far inside the verge
export const reach = 700 // longest stretch of run one machine is given
export const speeds = { work: 2.3, transit: 3.7, uphill: 1.5, turn: 0.85 }
export const range = {
  rig: 640,
  shadow: 150,
  swath: 900,
  spray: 90,
  yield: 70,
}
const slopeLimit = 0.38, // steepest grade a lane may have, about 23 degrees
  crossLimit = 0.3 // steepest crossfall under the tracks

// Two after-hours shifts. The lifts close at 16:30, the evening machine goes
// out after the last guests have left and the snow resets for tomorrow at
// 22:00. The dawn machine finishes well before the 08:00 first lift.
// Each base starts a few minutes apart so the nine do not move in step.
export function shiftFor(area, hour) {
  for (const s of shiftsOf(area)) if (hour >= s.from && hour < s.to) return s
  return null
}
const table = new Map()
export function shiftsOf(area) {
  if (!table.has(area)) table.set(area, shiftTable(area))
  return table.get(area)
}
function shiftTable(area) {
  const early = (area * 7) % 5
  const out = [
    {
      name: 'evening',
      id: 1,
      from: 17.1 + 0.12 * (area % 5) + 0.04 * early,
      to: 21.7 + 0.1 * (area % 4),
    },
  ]
  // Every other base also sends a machine out before the lifts open.
  if (area % 2 === 0)
    out.unshift({
      name: 'dawn',
      id: 0,
      from: 4.6 + 0.18 * (area % 5),
      to: 7.35 + 0.05 * (area % 3),
    })
  return out
}
// Latest the machine may still be driving. After this only a far-away
// machine is taken home in one step.
export const curfew = OPEN - 0.1

// ---------------------------------------------------------------- planning

const rot = (v, a) => [v[0] * Math.cos(a) - v[1] * Math.sin(a), v[0] * Math.sin(a) + v[1] * Math.cos(a)]
// Offset to the machine's left of a heading.
export const left = (p, yaw, d) => point(p, yaw + Math.PI / 2, d)

// Where a groomer must stay out: the two snowparks and everything in them.
export function exclusionZones(atlas) {
  const zones = []
  for (const site of [...Object.values(parkSites), boxSite]) {
    try {
      const line = parkRun(atlas.runs, site.run)
      const s = site.gate ?? site.at ?? 0
      zones.push({
        p: at(line, s + 110),
        r: 190,
        name: site.park ?? site.name,
      })
    } catch {
      // A renamed run is not a reason to stop grooming.
    }
  }
  return zones
}

// Cheap run profile from the base end up. u is metres from the lower end.
function profile(run, H, step = 6) {
  const flip = H(...run.p[0]) < H(...run.p.at(-1)) ? false : true
  // flip: the run starts at the top, so metres from base are len - s.
  const along = (u) => (flip ? run.len - u : u)
  const rows = []
  for (let u = 0; u + step <= run.len; u += step) {
    const s = along(u),
      s2 = along(u + step)
    const a = at(run, s),
      b = at(run, s2)
    const yaw = bearing(a, b)
    rows.push({
      u,
      p: a,
      yaw, // the way up the run
      half: widthAt(run, s) / 2,
      grade: Math.abs(H(...b) - H(...a)) / step,
      cross: Math.abs(H(...left(a, yaw, 3)) - H(...left(a, yaw, -3))) / 6,
    })
  }
  return { rows, flip }
}

// Lane geometry for one run section. Returns null when it cannot be done.
// Returns every workable stretch, nearest the base end first.
function lanesOf(run, rows, H, free, zones, snow) {
  const ok = (row, offset, pad) => {
    const p = left(row.p, row.yaw, offset)
    if (zones.some((z) => distance(z.p, p) < z.r)) return false
    if (!free(p, pad)) return false
    return snow ? snow.contains(p[0], p[1], 0.4) : true
  }
  const fits = rows.map((row) => {
    if (row.grade > slopeLimit || row.cross > crossLimit) return 0
    const usable = row.half * 2 - 2 * edgePad - swath
    return usable < 0 ? 0 : usable + 0.01
  })
  const stretches = []
  let start = -1
  for (let i = 0; i <= rows.length; i++) {
    const good = i < rows.length && fits[i] > 0
    if (good && start < 0) start = i
    if (!good && start >= 0) {
      if (i - start >= 40) stretches.push([start, i])
      start = -1
    }
  }
  const found = []
  for (let [i0, i1] of stretches) {
    // Trim the stretch to where every candidate lane is free of obstacles.
    for (let tries = 0; tries < 8; tries++) {
      const usable = Math.min(...fits.slice(i0, i1))
      const n = Math.min(4, Math.floor(usable / laneStep) + 1)
      if (n < 1 || i1 - i0 < 40) break
      const spacing = n > 1 ? Math.min(laneStep, usable / (n - 1)) : 0
      const offsets = Array.from({ length: n }, (_, k) => (k - (n - 1) / 2) * spacing)
      let cut = -1
      for (let i = i0; i < i1 && cut < 0; i++) for (const o of offsets) if (!ok(rows[i], o, 3.5)) cut = i
      if (cut < 0) {
        // Fewer lanes are kept as fallbacks for ground that tilts too far.
        for (let m = n; m >= 1; m--)
          found.push({
            i0,
            i1,
            offsets: Array.from({ length: m }, (_, k) => (k - (m - 1) / 2) * spacing),
            spacing,
          })
        break
      }
      if (cut - i0 >= i1 - cut - 1) i1 = cut
      else i0 = cut + 1
    }
  }
  return found
}

// Find a bay for the machine to wait in by day, on the piste edge. The
// machine sits on surveyed snow clear of buildings, cables and lanes.
function bay(rows, plan, H, free, zones, snow) {
  // The apron is the first stretch of the section, before the first lane.
  const candidates = []
  for (const du of [1, 2, 0, 3]) {
    const row = rows[Math.min(plan.i0 + du, rows.length - 1)]
    for (const side of [Math.sign(plan.offsets[0]) || 1, -(Math.sign(plan.offsets[0]) || 1)]) {
      for (const margin of [1.6, 2.4, 3.2]) {
        candidates.push({
          row,
          lat: side * (row.half - cat.width / 2 - margin),
        })
      }
    }
  }
  for (const { row, lat } of candidates) {
    const p = left(row.p, row.yaw, lat)
    if (zones.some((z) => distance(z.p, p) < z.r)) continue
    if (!free(p, 4.6) || !snow.contains(p[0], p[1], 1.8)) continue
    // Steady ground under the tracks and the implements.
    const a = point(p, row.yaw, 3.4),
      b = point(p, row.yaw, -3.4)
    const grade = Math.abs(H(...a) - H(...b)) / 6.8
    const cross = Math.abs(H(...left(p, row.yaw, 1.6)) - H(...left(p, row.yaw, -1.6))) / 3.2
    if (grade > 0.22 || cross > 0.2) continue
    return { p, yaw: row.yaw }
  }
  return null
}

// A route is a list of points with, for each leg, whether the blade and
// tiller are working. `turn` is the heading change at the end of a leg.
function route(points, work) {
  const p = points.map((v) => [v[0], v[1]])
  const s = [0]
  for (let i = 1; i < p.length; i++) s.push(s[i - 1] + distance(p[i - 1], p[i]))
  // The end of a route is a stop: whatever follows starts from rest.
  const turn = p.map((_, i) => {
    if (i === 0) return 0
    if (i === p.length - 1) return Math.PI
    return Math.abs(wrap(bearing(p[i], p[i + 1]) - bearing(p[i - 1], p[i])))
  })
  return { p, s, len: s.at(-1), work, turn }
}

// How hard to look for a site. Level 0 is the normal survey: gentle runs near
// the village. Each further level widens the search a little so that a base
// whose own runs are taken or blocked still gets its own piste.
export const levels = [
  { reach: 1400, length: 260, pool: 18, links: false },
  { reach: 2600, length: 200, pool: 40, links: false },
  { reach: 5000, length: 140, pool: 90, links: true },
]

// Runs a survey at `level` would consider for a base, nearest first.
export function candidatesFor(atlas, areaIndex, H, level = 0) {
  const { reach: far, length, links } = levels[level]
  const base = atlas.areas[areaIndex]
  const candidates = []
  atlas.runs.forEach((run, id) => {
    if (run.diff === 4 || run.len < length || (run.name === 'Link' && !links)) return
    const lower = H(...run.p[0]) < H(...run.p.at(-1)) ? run.p[0] : run.p.at(-1)
    const d = distance(base.p, lower)
    if (d > far) return
    // Prefer nearby, gentle runs of this base. Reds only if nothing easier is close.
    candidates.push({
      id,
      run,
      score: d + run.diff * 120 + (run.area === areaIndex ? 0 : 300),
    })
  })
  return candidates.sort((a, b) => a.score - b.score)
}

// The full plan for one base. `ctx` supplies the real surfaces.
export function planArea(atlas, areaIndex, ctx, level = 0) {
  const { H, free, snow, zones } = ctx
  const base = atlas.areas[areaIndex]
  const candidates = candidatesFor(atlas, areaIndex, H, level)
  const valid = []
  const span = (points, pad = 3.3) => {
    for (let i = 1; i < points.length; i++) {
      const n = Math.ceil(distance(points[i - 1], points[i]) / 1.5)
      for (let k = 0; k <= n; k++)
        if (
          !free([mix(points[i - 1][0], points[i][0], k / n), mix(points[i - 1][1], points[i][1], k / n)], pad)
        )
          return false
    }
    return true
  }
  for (const { id, run } of candidates.slice(0, levels[level].pool)) {
    if (ctx.taken?.has(id) || valid.length >= 5) continue
    const { rows, flip } = profile(run, H)
    const trimmed = rows.slice(0, 300)
    const stretches = lanesOf(run, trimmed, H, free, zones, snow)
    if (!stretches.length) ctx.log?.(`${run.name}: no lanes`)
    for (const found of stretches.slice(0, 12)) {
      const { offsets, spacing } = found
      // The bay stands on an apron just below the first lane, off the lanes.
      let home = null,
        i0 = found.i0
      for (let b = found.i0; b <= found.i1 - 34 && !home; b++) {
        home = bay(rows, { i0: b, offsets }, H, free, zones, snow)
        if (home) i0 = b + 4
      }
      const i1 = Math.min(found.i1, i0 + Math.round(reach / 6))
      if (!home || i1 - i0 < 30) {
        ctx.log?.(`${run.name}: no bay (${i0}-${i1}, ${offsets.length} lanes)`)
        continue
      }
      // Lanes run from the base end upwards. Each is a list of [x, z].
      const lanes = offsets.map((o) => {
        const pts = []
        for (let i = i0; i < i1; i++) pts.push(left(rows[i].p, rows[i].yaw, o))
        return pts
      })
      let worstGrade = 0,
        worstCross = 0
      for (const pts of lanes)
        for (let i = 1; i < pts.length; i++) {
          const yaw = bearing(pts[i - 1], pts[i])
          worstGrade = Math.max(
            worstGrade,
            Math.abs(H(...pts[i]) - H(...pts[i - 1])) / distance(pts[i - 1], pts[i]),
          )
          worstCross = Math.max(
            worstCross,
            Math.abs(H(...left(pts[i], yaw, cat.gauge)) - H(...left(pts[i], yaw, -cat.gauge))) /
              (2 * cat.gauge),
          )
        }
      if (worstGrade > slopeLimit + 0.02 || worstCross > crossLimit) {
        ctx.log?.(`${run.name}: grade ${worstGrade.toFixed(2)} cross ${worstCross.toFixed(2)}`)
        continue
      }
      // Begin with the lane nearest the bay and finish where the lap began.
      const ordered =
        distance(home.p, lanes[0][0]) <= distance(home.p, lanes.at(-1)[0]) ? lanes : [...lanes].reverse()
      const points = [],
        work = [],
        spans = [],
        legLane = [-1]
      ordered.forEach((pts, k) => {
        const way = k % 2 === 0 ? pts : [...pts].reverse()
        const a = points.length
        way.forEach((p, i) => {
          if (points.length) {
            work.push(i > 0 ? 1 : 0)
            legLane.push(i > 0 ? k : -1)
          }
          points.push(p)
        })
        spans.push([a, points.length - 1])
      })
      // An odd count ends at the top: come back down the last lane with the
      // implements raised. Then close the lap across the lanes at the base.
      if (ordered.length % 2) {
        for (const p of ordered.at(-1).toReversed().slice(1)) {
          points.push(p)
          work.push(0)
          legLane.push(-1)
        }
      }
      if (distance(points.at(-1), ordered[0][0]) > 0.5) {
        points.push(ordered[0][0])
        work.push(0)
        legLane.push(-1)
      }
      const cycle = route(points, work)
      const start = ordered[0][0]
      const out = [home.p, start],
        back = ordered.map((pts) => [pts[0], home.p])
      if (!span(out) || back.some((b) => !span(b))) {
        ctx.log?.(`${run.name}: blocked link`)
        continue
      }
      const laneLines = ordered.map((pts) => prepare({ p: pts }))
      const topRow = rows[Math.min(i1, rows.length - 1)]
      const watch = watchSpots(rows, { i0, i1 }, home, cycle, free, zones, snow, H)
      if (!watch) {
        ctx.log?.(`${run.name}: no watch spot`)
        continue
      }
      valid.push({
        area: areaIndex,
        name: base.name,
        run: id,
        runName: run.name,
        diff: run.diff,
        flip,
        section: {
          from: rows[i0].u,
          apron: rows[Math.max(0, i0 - 4)].u,
          to: rows[Math.min(i1, rows.length - 1)].u,
          length: distance(rows[i0].p, topRow.p),
        },
        lanes: ordered.length,
        offsets: ordered.map((_, k) => (ordered === lanes ? offsets[k] : offsets[offsets.length - 1 - k])),
        spacing,
        bay: home,
        start,
        cycle,
        laneSpans: spans,
        legLane,
        laneLines,
        laneLen: laneLines.map((l) => l.len),
        cycleBase: ordered.map((pts) => pts[0]),
        anchors: [home.p, start, cycle.p[cycle.p.length >> 1], ordered[0].at(-1)],
        worstGrade,
        worstCross,
        watch,
      })
    }
  }
  // The best is the one whose bay is nearest the village, on gentler ground.
  const score = (v) => distance(v.bay.p, base.p) + v.diff * 80 + v.worstGrade * 250 - v.lanes * 20
  valid.sort((a, b) => score(a) - score(b))
  return valid[0] ?? null
}

// Two places to stand and watch. `night` looks down the work from past the
// top of the section. `day` looks across the piste at the parked machine.
// Both are on the surveyed piste snow, clear of lanes and park zones, and
// well outside the machine's corridor.
function watchSpots(rows, { i0, i1 }, home, cycle, free, zones, snow, H) {
  const stand = (p) =>
    !zones.some((z) => distance(z.p, p) < z.r) && free(p, 3) && snow.contains(p[0], p[1], 3)
  const spot = (p, look, clearance) => ({
    p,
    yaw: bearing(p, look),
    look,
    distance: distance(p, look),
    clearance,
    eye: H(...p),
  })
  // A night spot sits well clear of every metre the machine can drive,
  // and of the bay, so a visitor standing there never holds it up.
  const mid = rows[Math.min(rows.length - 1, Math.round((i0 + i1) / 2))].p
  let night = null
  let best = Infinity
  rows.forEach((row, i) => {
    for (const lat of [0, row.half - 3, -(row.half - 3)]) {
      const p = left(row.p, row.yaw, lat)
      const clearance = Math.min(routeClearance(cycle, p), distance(p, home.p))
      if (clearance < WATCH.min || clearance > WATCH.max) continue
      const miss = Math.abs(clearance - WATCH.ideal) + Math.abs(lat) * 0.1 + (i < i0 ? 6 : 0)
      if (miss < best && stand(p)) {
        best = miss
        night = spot(p, mid, clearance)
      }
    }
  })
  // By day the machine sleeps in its bay: stand across the piste from it.
  let day = null
  best = Infinity
  rows.forEach((row) => {
    for (const lat of [row.half - 3, -(row.half - 3), 0]) {
      const p = left(row.p, row.yaw, lat)
      const d = distance(p, home.p)
      if (d < 13 || d > 60 || Math.abs(d - 24) > best) continue
      if (stand(p)) {
        best = Math.abs(d - 24)
        day = spot(p, home.p, d)
      }
    }
  })
  if (!night && !day) return null
  const main = night ?? day
  return { night: main, day: day ?? main, p: main.p, yaw: main.yaw }
}
// Closest approach of a route's centre line to a point.
export function routeClearance(r, p) {
  let best = Infinity
  for (let i = 1; i < r.p.length; i++) {
    const [a, b] = [r.p[i - 1], r.p[i]]
    const u = b[0] - a[0],
      v = b[1] - a[1]
    const t = clamp(((p[0] - a[0]) * u + (p[1] - a[1]) * v) / (u * u + v * v || 1))
    best = Math.min(best, Math.hypot(p[0] - a[0] - t * u, p[1] - a[1] - t * v))
  }
  return best
}
const WATCH = { min: 18, ideal: 26, max: 70 }
// ---------------------------------------------------------------- the crew

// A crew is the machine's state with no mesh. The planner's routes drive a
// skid-steer model: the machine pivots on the spot, drives straight legs
// and keeps the distance of each track apart for the tread animation.
export function createCrew(plan) {
  return {
    plan,
    area: plan.area,
    state: 'parked', // parked, warm, drive, align, shutdown
    mode: 'cycle', // cycle or home
    x: plan.bay.p[0],
    z: plan.bay.p[1],
    yaw: plan.bay.yaw,
    speed: 0,
    odo: 0,
    odoL: 0,
    odoR: 0,
    turn: 0,
    timer: 0,
    route: null,
    leg: 1,
    shift: null,
    done: -1,
    yielding: false,
    held: 0,
    work: 0,
    engine: false,
    // Metres groomed on each lane, measured from its base end, as [lo, hi].
    cover: plan.laneLen.map(() => null),
    laps: 0,
  }
}

// Remaining metres on a route from the machine to its end.
function remaining(r, leg, x, z) {
  const n = Math.min(leg, r.p.length - 1)
  return Math.max(0, r.len - r.s[n]) + distance([x, z], r.p[n])
}

// Route home from wherever the machine is: down its lane to the base end,
// then across to the bay.
function homeRoute(crew) {
  const { plan } = crew
  const lane = laneAt(crew)
  const pts = [[crew.x, crew.z]]
  const baseEnd = plan.cycleBase[lane >= 0 ? lane : 0]
  if (distance(pts[0], baseEnd) > 2) pts.push(baseEnd)
  pts.push(plan.bay.p)
  return route(
    pts,
    pts.slice(1).map(() => 0),
  )
}

// Lane the machine is working, from the current leg of the lap.
function laneAt(crew) {
  if (crew.mode === 'cycle' && crew.route === crew.plan.cycle) {
    const k = crew.plan.legLane[crew.leg]
    if (k >= 0) return k
  }
  let best = -1,
    d = 9
  crew.plan.laneLines.forEach((line, k) => {
    const m = nearest(line, [crew.x, crew.z])
    if (m.d < d) {
      d = m.d
      best = k
    }
  })
  return best
}

// Given metres into the lap, where is the machine and what is it doing.
export function cyclePose(cycle, d) {
  const s = Math.min(Math.max(d, 0), cycle.len - 1e-6)
  let lo = 0,
    hi = cycle.s.length - 1
  while (hi - lo > 1) {
    const m = (lo + hi) >> 1
    if (cycle.s[m] <= s) lo = m
    else hi = m
  }
  const t = (s - cycle.s[lo]) / (cycle.s[hi] - cycle.s[lo] || 1)
  const p = [mix(cycle.p[lo][0], cycle.p[hi][0], t), mix(cycle.p[lo][1], cycle.p[hi][1], t)]
  return {
    p,
    yaw: bearing(cycle.p[lo], cycle.p[hi]),
    leg: hi,
    work: cycle.work[lo],
  }
}

// Cover is stored from each lane's base end. Lanes are driven in order,
// alternately up and down, so a lane driven down counts from its far end.
function toBase(plan, k, a, b) {
  const len = plan.laneLen[k]
  return k % 2 === 0 ? [a, b] : [len - b, len - a]
}

// Metres of each lane groomed once the machine is `d` metres into a lap.
export function coverBefore(plan, d) {
  const { cycle } = plan
  return plan.laneSpans.map(([a, b], k) => {
    const sa = cycle.s[a],
      sb = cycle.s[b]
    if (d <= sa + 0.5) return null
    return toBase(plan, k, 0, Math.min(d, sb) - sa)
  })
}
export const fullCover = (plan) => plan.laneLen.map((len) => [0, len])

function mark(crew) {
  if (crew.state !== 'drive' || crew.route !== crew.plan.cycle || crew.work < 0.5) return
  const { plan } = crew
  const k = plan.legLane[crew.leg]
  if (k < 0) return
  const [a] = plan.laneSpans[k]
  const into = Math.max(
    0,
    plan.cycle.s[crew.leg] - distance([crew.x, crew.z], plan.cycle.p[crew.leg]) - plan.cycle.s[a],
  )
  const [lo, hi] = toBase(plan, k, into, into)
  const c = crew.cover[k]
  crew.cover[k] = c ? [Math.min(c[0], lo), Math.max(c[1], hi)] : [lo, hi]
}

// Advance one machine by `dt` real seconds. `scale` is how freely it may
// move, 0 holds it. `grade(crew)` is the slope ahead, positive uphill.
export function stepCrew(crew, dt, scale = 1, grade = () => 0) {
  const x0 = crew.x,
    z0 = crew.z,
    yaw0 = crew.yaw
  crew.yielding = scale < 0.98 && (crew.state === 'drive' || crew.state === 'align')
  crew.held = crew.yielding && scale < 0.05 ? crew.held + dt : 0
  if (crew.state === 'warm') {
    crew.timer -= dt
    crew.speed = 0
    if (crew.timer <= 0) {
      crew.state = 'drive'
      crew.mode = 'cycle'
      crew.route = route([crew.plan.bay.p, crew.plan.start], [0])
      crew.leg = 1
    }
  } else if (crew.state === 'shutdown') {
    crew.timer -= dt
    crew.speed = 0
    if (crew.timer <= 0) {
      crew.state = 'parked'
      crew.engine = false
      crew.done = crew.shift?.token ?? crew.done
      crew.route = null
    }
  } else if (crew.state === 'align') {
    const err = wrap(crew.plan.bay.yaw - crew.yaw)
    crew.yaw += clamp(clamp(err * 2.5, -speeds.turn, speeds.turn) * scale * dt, -Math.abs(err), Math.abs(err))
    crew.speed = 0
    if (Math.abs(wrap(crew.plan.bay.yaw - crew.yaw)) < 0.02) {
      crew.yaw = crew.plan.bay.yaw
      crew.state = 'shutdown'
      crew.timer = 9
    }
  } else if (crew.state === 'drive') follow(crew, dt, scale, grade)
  crew.yaw = wrap(crew.yaw)
  // Each track's own metres. A pivot turns the two in opposite directions.
  const dyaw = wrap(crew.yaw - yaw0)
  const ds = Math.hypot(crew.x - x0, crew.z - z0)
  crew.turn = dt > 0 ? dyaw / dt : 0
  crew.odo += ds
  crew.odoL += ds - dyaw * cat.gauge
  crew.odoR += ds + dyaw * cat.gauge
  const target = crew.state === 'drive' && crew.route ? (crew.route.work[crew.leg - 1] ?? 0) : 0
  crew.work = clamp(crew.work + clamp(target - crew.work, -dt * 1.2, dt * 1.2))
  mark(crew)
  return crew
}

function follow(crew, dt, scale, grade) {
  const r = crew.route
  for (let guard = 0; guard < 4; guard++) {
    const target = r.p[crew.leg]
    const dx = target[0] - crew.x,
      dz = target[1] - crew.z
    const dist = Math.hypot(dx, dz)
    if (dist < 0.25) {
      // Reached the node. Go on to the next leg, or finish the route.
      if (crew.leg < r.p.length - 1) {
        crew.leg++
        continue
      }
      return arrive(crew)
    }
    const err = wrap(Math.atan2(dx, dz) - crew.yaw)
    crew.yaw += clamp(clamp(err * 3.2, -speeds.turn, speeds.turn) * scale * dt, -Math.abs(err), Math.abs(err))
    const working = r.work[crew.leg - 1] > 0
    let top = working ? speeds.work : speeds.transit
    if (grade(crew) > 0.06) top = Math.min(top, working ? speeds.uphill : speeds.work)
    // Slow for the corner at the end of this leg, but only close to it.
    top *= mix(1 - clamp(r.turn[crew.leg] / 2.2) * 0.8, 1, clamp((dist - 1.2) / 9))
    const aligned = clamp(1 - Math.abs(err) / 0.5) ** 2
    crew.speed += clamp(top * aligned * scale - crew.speed, -1.9 * dt, 0.85 * dt)
    crew.speed = Math.max(0, crew.speed)
    const move = Math.min(crew.speed * dt, dist)
    crew.x += Math.sin(crew.yaw) * move
    crew.z += Math.cos(crew.yaw) * move
    return
  }
}

function arrive(crew) {
  if (crew.mode === 'cycle') {
    // The lap ends where it began: carry on with the next.
    crew.laps++
    crew.route = crew.plan.cycle
    crew.leg = 1
    return
  }
  crew.speed = 0
  crew.state = 'align'
}

// Start a shift. `token` identifies the day and shift.
export function startShift(crew, shift, token) {
  crew.shift = {
    name: shift.name,
    id: shift.id,
    from: shift.from,
    to: shift.to,
    token,
  }
  crew.state = 'warm'
  crew.engine = true
  crew.timer = 12
  crew.mode = 'cycle'
  crew.cover = crew.plan.laneLen.map(() => null)
  crew.laps = 0
  return crew
}

// Order the machine home. It never turns round in a hurry.
export function sendHome(crew) {
  if (crew.state === 'warm') {
    crew.state = 'shutdown'
    crew.timer = 4
  } else if (crew.state === 'drive' && crew.mode === 'cycle') {
    crew.mode = 'home'
    crew.route = homeRoute(crew)
    crew.leg = 1
  }
}

// Seconds the machine needs to be back in its bay, with a margin.
export function homeSeconds(crew) {
  if (crew.state === 'parked' || crew.state === 'shutdown') return 0
  if (crew.state === 'warm') return crew.timer + 8
  if (crew.state === 'align') return 14
  const r = crew.mode === 'home' ? crew.route : homeRoute(crew)
  const metres = crew.mode === 'home' ? remaining(r, crew.leg, crew.x, crew.z) : r.len
  return metres / (speeds.transit * 0.75) + 30
}

// Put the machine where it would plausibly be `fraction` through its shift.
// The same fraction always gives the same place.
export function resume(crew, shift, token, fraction) {
  startShift(crew, shift, token)
  const { cycle } = crew.plan
  const d = cycle.len * (0.03 + 0.92 * fraction)
  const { p, yaw, leg } = cyclePose(cycle, d)
  crew.state = 'drive'
  crew.timer = 0
  crew.route = cycle
  crew.leg = leg
  crew.x = p[0]
  crew.z = p[1]
  crew.yaw = yaw
  crew.speed = speeds.work
  crew.work = 1
  crew.cover = coverBefore(crew.plan, d)
  return crew
}

// Back in the bay with the engine off. The groomed snow stays as it was.
export function park(crew, token = crew.done) {
  crew.state = 'parked'
  crew.engine = false
  crew.x = crew.plan.bay.p[0]
  crew.z = crew.plan.bay.p[1]
  crew.yaw = crew.plan.bay.yaw
  crew.speed = 0
  crew.work = 0
  crew.route = null
  crew.yielding = false
  crew.held = 0
  crew.done = token
  return crew
}

// How freely the machine may move with bodies about. Returns 1 free and 0
// stopped. Someone ahead in its corridor slows it long before the blade
// arrives. Anyone close to the hull, including behind it, holds it still:
// the tracks pivot and the tiller swings.
export function caution(crew, others) {
  if (!others?.length) return 1
  const fx = Math.sin(crew.yaw),
    fz = Math.cos(crew.yaw)
  let scale = 1
  for (const o of others) {
    const dx = o[0] - crew.x,
      dz = o[1] - crew.z
    const gap = Math.hypot(dx, dz)
    if (gap > range.yield) continue
    const ahead = dx * fx + dz * fz
    const side = dx * fz - dz * fx
    if (gap < 9.5) scale = 0
    // Blade tips reach 2.7 m. Allow room for a skier's drift.
    else if (ahead > 0 && Math.abs(side) < 4.4 + ahead * 0.07)
      scale = Math.min(scale, clamp((ahead - 12) / 22))
  }
  return scale
}

// ------------------------------------------------------------- the manager

const wrapHour = (h) => ((((h + 12) % 24) + 24) % 24) - 12
const token = (day, shift) => day * 4 + shift.id

// Everything the game needs. `view` supplies the scene and terrain, `atlas`
// the runs and bases, `world` the obstacle lists and the piste snow.
export function createPisteOperations(view, atlas, world, options = {}) {
  const H = (x, z) => view.terrain.height(x, z)
  const surface = (x, z) => (view.terrain.snowHeight ?? view.terrain.height)(x, z)
  atlas.runs.forEach((r) => !r.s && prepare(r))
  const free = (world.obstacleIndex ??= obstacleIndex(
    {
      buildings: world.buildings ?? [],
      footprints: world.footprints ?? [],
      laneBoxes: world.laneBoxes ?? [],
    },
    atlas,
  ))
  const snow = world.snow
  const zones = exclusionZones(atlas)
  const ctx = { H, free, snow, zones }
  const crews = new Array(atlas.areas.length).fill(null)
  const plans = []
  const lanterns = options.lamps ?? (() => 0)
  const rigs = []
  const swaths = new Map()
  const boxes = []
  const camFwd = new T.Vector3()
  const playerBuf = [0, 0]
  const hazardBuf = []
  let last = null,
    lastHour = null,
    lastDay = null,
    jumpHour = null,
    jumpDay = null,
    rate = 12,
    clockTime = 0,
    nearby = []
  const sinceJumpDt = []
  const gradeOf = (c) => (H(c.x + Math.sin(c.yaw) * 4, c.z + Math.cos(c.yaw) * 4) - H(c.x, c.z)) / 4

  // Plan bases lazily in exact deterministic order (level 0: 0..8, then level 1: 0..8)
  // so no two machines share a piste while avoiding 8 unneeded boot plans on frame 0.
  const taken = new Set(options.avoid ?? [])
  ctx.taken = taken
  const catchUpCrew = (crew) => {
    if (jumpHour === null) return
    resync(crew, jumpHour, jumpDay)
    for (let k = 0; k < sinceJumpDt.length; k++) {
      let left = sinceJumpDt[k]
      while (left > 1e-6) {
        const h = Math.min(left, 0.2)
        stepCrew(crew, h, 1, gradeOf)
        left -= h
      }
    }
  }
  const claim = (i, plan) => {
    taken.add(plan.run)
    plans[i] = plan
    crews[i] = createCrew(plan)
    crews[i].cover = fullCover(plan)
    catchUpCrew(crews[i])
  }
  let nextLevel = 0,
    nextArea = 0,
    allPlanned = false
  function stepPlanOne() {
    while (nextLevel < levels.length) {
      const i = nextArea++
      if (nextArea >= atlas.areas.length) {
        nextArea = 0
        nextLevel++
      }
      if (plans[i]) continue
      const level = nextArea === 0 ? nextLevel - 1 : nextLevel
      const plan = planArea(atlas, i, ctx, level)
      if (plan) {
        claim(i, plan)
        return i
      }
    }
    allPlanned = true
    return -1
  }
  function ensurePlanned(targetArea = -1) {
    if (allPlanned) return
    if (targetArea >= 0 && plans[targetArea]) return
    while (!allPlanned) {
      stepPlanOne()
      if (targetArea >= 0 && plans[targetArea]) return
    }
  }
  // Plan Sestriere (base 0) immediately at boot; distant bases stream incrementally.
  stepPlanOne()
  const crewOf = (i) => {
    if (i >= 0 && i < atlas.areas.length) ensurePlanned(i)
    return crews[i] ?? null
  }
  const all = () => {
    ensurePlanned(-1)
    return crews
  }

  // A stopped machine can still block a skier. Before leaving the bay,
  // check the local guest's whole return route, even beyond draw range.
  // The paths are fixed. Test each pair once, including the access track.
  const crossings = new WeakMap()
  function waitingForGuest(crew) {
    const points = world.traffic?.journeys?.activeRun(crew.area)
    if (!points) return false
    if (!crossings.has(points)) {
      const track = prepare({ p: [crew.plan.bay.p, ...crew.plan.cycle.p] })
      // Allow for the swinging blade and the spacing of the guest samples.
      const near = (p) => nearest(track, p).d < 8
      crossings.set(points, points.piste.some(near) || points.cafe.some(near))
    }
    return crossings.get(points)
  }

  // Settle one machine for the hour after the clock jumped or time passed.
  function resync(crew, hour, day) {
    const shift = shiftFor(crew.area, hour)
    if (!shift || waitingForGuest(crew)) {
      crew.cover = fullCover(crew.plan)
      return park(crew, crew.done)
    }
    const fraction = (hour - shift.from) / (shift.to - shift.from)
    const tk = token(day, shift)
    // A machine this close to the end of its shift has already gone home.
    if (hour + (150 * rate) / 3600 + 0.05 >= shift.to) {
      crew.cover = fullCover(crew.plan)
      return park(crew, tk)
    }
    return resume(crew, shift, tk, clamp(fraction))
  }

  function decide(crew, hour, day, far) {
    const shift = shiftFor(crew.area, hour)
    if (crew.state === 'parked') {
      if (shift && crew.done !== token(day, shift) && !waitingForGuest(crew))
        startShift(crew, shift, token(day, shift))
      return
    }
    // Finished by the clock: go home in time to park before the window ends.
    const due =
      !shift || (crew.shift.to - hour < 4 && hour + (homeSeconds(crew) * rate) / 3600 >= crew.shift.to)
    if (due) sendHome(crew)
    // The lifts are about to open. Nothing may still be on the snow. A machine
    // out of sight is stood down at once, one in sight finishes its drive.
    if (hour >= curfew && hour < CLOSE && far && crew.state !== 'parked') park(crew, crew.shift?.token)
  }

  function update(p, time, clock, mode, hazards = []) {
    const hour = clock.hour,
      day = clock.day
    let dt = last === null ? 0 : time - last
    last = time
    // Frames run on the player's real time. A long gap (a hidden tab, a
    // replay seek, a long sleep) is settled rather than simulated.
    const step = lastHour === null ? 0 : wrapHour(hour - lastHour)
    const jumped =
      lastHour === null || dt > 20 || Math.abs(step) > 0.4 || (day !== lastDay && Math.abs(step) > 0.05)
    if (!jumped && dt > 0) {
      const instant = (step * 3600) / dt
      if (instant >= 0 && instant < 400) rate = mix(rate, instant, clamp(dt / 4))
    }
    lastHour = hour
    lastDay = day
    clockTime = time
    // A clock that ran backwards (a replay seek) is not simulated.
    dt = jumped ? 0 : clamp(dt, 0, 20)
    if (jumped) {
      jumpHour = hour
      jumpDay = day
      sinceJumpDt.length = 0
    }
    playerBuf[0] = p[0]
    playerBuf[1] = p[1]
    const player = playerBuf
    const observer = mode === 'observer'
    if (!allPlanned) {
      // Immediately plan any village the player is approaching or fast-travelled to.
      for (let i = 0; i < atlas.areas.length; i++) {
        if (!plans[i] && distance(player, atlas.areas[i].p) < 1600) ensurePlanned(i)
      }
      if (!allPlanned) stepPlanOne()
    }
    nearby.length = 0
    for (let i = 0; i < atlas.areas.length; i++) {
      const crew = crews[i]
      if (!crew) continue
      const d = Math.hypot(player[0] - crew.x, player[1] - crew.z)
      if (jumped) resync(crew, hour, day)
      else decide(crew, hour, day, d > 260)
      // A viewing camera is not a person on the snow: it neither yields nor holds anything up.
      const close = (!observer && d < range.yield + 20) || hazards.length > 0
      // Sub-steps keep the follower stable at any frame rate.
      let left = dt
      let list = hazards
      if (close && crew.state !== 'parked' && !observer) {
        hazardBuf.length = 0
        hazardBuf.push(player)
        for (let hi = 0; hi < hazards.length; hi++) hazardBuf.push(hazards[hi])
        list = hazardBuf
      }
      while (left > 1e-6) {
        const h = Math.min(left, 0.2)
        const scale = close && crew.state !== 'parked' ? caution(crew, list) : 1
        stepCrew(crew, h, scale, gradeOf)
        left -= h
      }
      // A base's snow matters while any part of its work is within reach.
      let reach = d
      const anchors = crew.plan.anchors
      for (let ai = 0; ai < anchors.length; ai++) {
        const a = anchors[ai]
        const ad = Math.hypot(a[0] - player[0], a[1] - player[1])
        if (ad < reach) reach = ad
      }
      if (d < range.rig + 60 || reach < range.swath) nearby.push({ crew, d, reach })
    }
    if (!allPlanned && !jumped && dt > 0) sinceJumpDt.push(dt)
    else if (allPlanned && sinceJumpDt.length) sinceJumpDt.length = 0
    nearby.sort((a, b) => a.d - b.d)
    dress(nearby, player, hour, time, dt, observer)
    return nearby.length
  }

  // ---- drawing, only for the machines close enough to see
  function dress(near, player, hour, time, dt, observer = false) {
    const wanted = near.filter((n) => n.d < range.rig).slice(0, 2)
    // Release rigs that are no longer wanted.
    for (const rig of rigs) {
      const keep = wanted.find((w) => w.crew === rig.crew)
      if (!keep) {
        rig.crew = null
        rig.settled = false
        rig.culled = false
        rig.rig.detach()
      }
    }
    const cam = view.camera
    let useCull =
      !observer &&
      !world?.traffic?.observer &&
      cam &&
      (cam.position.x !== 0 || cam.position.y !== 0 || cam.position.z !== 0) &&
      Math.hypot(cam.position.x - player[0], cam.position.z - player[1]) < 40
    let cx = 0,
      cz = 0,
      fx = 0,
      fz = 0,
      behindThresh = -2
    if (useCull) {
      cam.getWorldDirection(camFwd)
      behindThresh = -(0.28 + Math.abs(camFwd.y) * 1.2)
      if (behindThresh <= -0.99) useCull = false
      else {
        cx = cam.position.x
        cz = cam.position.z
        fx = camFwd.x
        fz = camFwd.z
      }
    }
    for (const { crew, d } of wanted) {
      let slot = rigs.find((r) => r.crew === crew)
      if (!slot) {
        slot = rigs.find((r) => !r.crew)
        if (!slot && rigs.length < 2)
          rigs.push((slot = { rig: buildSnowcat(), crew: null, carry: 0, settled: false, culled: false }))
        if (!slot) continue
        slot.crew = crew
        slot.fresh = true
        slot.settled = false
        slot.culled = false
        slot.rig.attach(view.scene)
      }
      const lit = lampLevel(crew, hour)
      slot.rig.setShadows(d < range.shadow)
      const staticParked =
        !slot.fresh &&
        !slot.culled &&
        slot.settled &&
        !crew.engine &&
        crew.speed === 0 &&
        lit === 0 &&
        slot.lastX === crew.x &&
        slot.lastZ === crew.z &&
        slot.lastYaw === crew.yaw &&
        slot.lastWork === crew.work &&
        slot.lastOdoL === crew.odoL &&
        slot.lastOdoR === crew.odoR
      if (staticParked) {
        if (slot.rig.sprayActive) stepSpray(slot.rig, null, surface, dt)
        continue
      }
      // Off-screen moving machine beyond shadow/audio reach: kinematics keep
      // running continuously, rig snaps back on the exact frame it re-enters.
      if (!slot.fresh && useCull && d > 65 && (crew.x - cx) * fx + (crew.z - cz) * fz < d * behindThresh) {
        slot.culled = true
        if (slot.rig.sprayActive) stepSpray(slot.rig, null, surface, dt)
        continue
      }
      const snap = slot.fresh || slot.culled
      const state = {
        x: crew.x,
        z: crew.z,
        yaw: crew.yaw,
        odoL: crew.odoL,
        odoR: crew.odoR,
        work: crew.work,
        engine: crew.engine,
        lamps: lit,
        clock: time,
        snap,
      }
      slot.fresh = false
      slot.culled = false
      poseSnowcat(slot.rig, state, surface, Math.min(dt || 1 / 60, 0.1))
      if (d < 220) drapeLight(slot.rig, state, surface)
      else slot.rig.front.visible = slot.rig.back.visible = false
      slot.lastX = crew.x
      slot.lastZ = crew.z
      slot.lastYaw = crew.yaw
      slot.lastWork = crew.work
      slot.lastOdoL = crew.odoL
      slot.lastOdoR = crew.odoR
      slot.settled =
        !crew.engine &&
        crew.speed === 0 &&
        lit === 0 &&
        Math.abs(slot.rig.smooth.blade - crew.work) < 1e-4 &&
        Math.abs(slot.rig.smooth.tiller - crew.work) < 1e-4
      // Snow thrown behind the tiller while it works.
      if (crew.work > 0.7 && crew.speed > 0.4 && d < range.spray) {
        slot.carry += dt * 22
        while (slot.carry >= 1) {
          slot.carry -= 1
          const back = point([crew.x, crew.z], crew.yaw, cat.tiller.hingeZ - cat.tiller.arm - 0.7)
          slot.rig.spawn(back[0], surface(...back) + 0.1, back[1], crew.yaw, crew.speed)
        }
      }
      if (slot.rig.sprayActive) stepSpray(slot.rig, state, surface, dt)
    }
    // Ribbons of groomed snow for the bases near enough to matter.
    for (const { crew, reach } of near) if (reach < range.swath) swath(crew, hour)
    for (const [area, entry] of swaths)
      if (!near.some((n) => n.crew.area === area && n.reach < range.swath)) entry.group.visible = false
    // Solid boxes for the machines near enough to touch.
    boxes.length = 0
    for (const { crew, d } of near) if (d < 160) catBoxes(crew.x, crew.z, crew.yaw, boxes)
  }

  function lampLevel(crew, hour) {
    if (!crew.engine) return 0
    // After dark, before dawn, or any time the daylight meter says so.
    const dark = hour < 7.6 || hour > 16.4 ? 1 : 0
    return Math.max(dark, lanterns(hour, crew))
  }

  // Corduroy strips: one ribbon for each lane, revealed by draw range as
  // the machine passes. Built once, when a base first comes close.
  function swath(crew, hour) {
    const { plan } = crew
    let entry = swaths.get(plan.area)
    if (!entry) {
      entry = buildSwath(plan, surface)
      swaths.set(plan.area, entry)
      view.scene.add(entry.group)
    }
    entry.group.visible = true
    const wear = snowConditions(hour).wear
    // Corduroy is crisp at opening and wears away through the day.
    const strength = 0.62 * (1 - 0.94 * wear ** 0.85)
    entry.material.opacity = strength
    entry.group.visible = strength > 0.02
    plan.laneLen.forEach((len, k) => {
      const m = entry.lanes[k]
      const c = crew.cover[k]
      if (!c || c[1] - c[0] < 1) return void (m.visible = false)
      const first = Math.floor(c[0] / entry.step),
        count = Math.ceil(c[1] / entry.step) - first
      m.geometry.setDrawRange(first * 6 * entry.cols, Math.max(0, count) * 6 * entry.cols)
      m.visible = count > 0
    })
  }

  function resetAll(clock) {
    ensurePlanned(-1)
    for (const slot of rigs)
      if (slot.crew) {
        slot.crew = null
        slot.settled = false
        slot.culled = false
        slot.rig.detach()
      }
    for (const crew of crews) if (crew) park(crew, -1)
    last = lastHour = lastDay = jumpHour = jumpDay = null
    sinceJumpDt.length = 0
    if (clock) {
      for (const crew of crews) if (crew) resync(crew, clock.hour, clock.day)
    }
  }

  function status() {
    ensurePlanned(-1)
    const list = crews.map((crew, i) => {
      if (!crew) return { area: i, name: atlas.areas[i].name, planned: false }
      const { plan } = crew
      return {
        area: i,
        name: plan.name,
        planned: true,
        run: plan.runName,
        runIndex: plan.run,
        state: crew.state,
        mode: crew.mode,
        shift: crew.shift && crew.state !== 'parked' ? crew.shift.name : null,
        windows: shiftsOf(i).map((s) => ({
          name: s.name,
          from: s.from,
          to: s.to,
        })),
        position: [crew.x, crew.z],
        yaw: crew.yaw,
        speed: crew.speed,
        odometer: crew.odo,
        working: crew.work > 0.5,
        yielding: crew.yielding,
        engine: crew.engine,
        laps: crew.laps,
        lane: crew.state === 'drive' ? laneAt(crew) : -1,
        covered: crew.cover.map((c) => (c ? c[1] - c[0] : 0)),
        bay: plan.bay.p,
        bayYaw: plan.bay.yaw,
        lanes: plan.lanes,
        section: plan.section,
        watch: plan.watch,
        visible: rigs.some((r) => r.crew === crew),
      }
    })
    return {
      hour: lastHour,
      day: lastDay,
      rate,
      crews: list,
      rigs: {
        active: rigs.filter((r) => r.crew).length,
        built: rigs.length,
        max: 2,
      },
      swaths: [...swaths.values()].filter((s) => s.group.visible).length,
      boxes: boxes.length,
    }
  }

  return {
    update,
    status,
    // Recommended place to stand for each base: { p, yaw, look, ... }.
    watch: (area, when = 'night') => crewOf(area)?.plan.watch?.[when] ?? null,
    plan: (area) => crewOf(area)?.plan ?? null,
    crew: (area) => crewOf(area),
    boxes: () => boxes,
    reset: resetAll,
    dispose() {
      for (const r of rigs) r.rig.dispose()
      for (const s of swaths.values()) {
        s.group.removeFromParent()
        s.group.traverse((o) => o.geometry?.dispose())
        s.material.dispose()
      }
      rigs.length = 0
      swaths.clear()
    },
    get time() {
      return clockTime
    },
  }
}

// Build the corduroy ribbons for a plan. Every lane is `swath` wide and is
// sampled every `step` metres. Columns alternate in tone like a tiller's rows.
function buildSwath(plan, ground) {
  const step = 6,
    cols = 8
  const material = new T.MeshLambertMaterial({
    vertexColors: true,
    transparent: true,
    opacity: 0.5,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
  })
  const group = new T.Group()
  group.name = 'Groomed swaths'
  const lanes = plan.laneLines.map((line, k) => {
    // Lane k in the plan runs from the base end. Lines already do.
    const rows = Math.max(2, Math.ceil(line.len / step) + 1)
    const pos = [],
      col = [],
      nor = [],
      idx = []
    for (let r = 0; r < rows; r++) {
      const s = Math.min(line.len, r * step)
      const c = at(line, s)
      const yaw = bearing(at(line, Math.max(0, s - 2)), at(line, Math.min(line.len, s + 2)))
      for (let i = 0; i <= cols; i++) {
        const u = (i / cols - 0.5) * swath
        const p = left(c, yaw, u)
        pos.push(p[0], ground(p[0], p[1]) + 0.04, p[1])
        nor.push(0, 1, 0)
        // Alternate ribs, with a soft edge so the pass fades into the verge.
        const edge = 1 - clamp((Math.abs(i / cols - 0.5) * 2 - 0.62) / 0.38) * 0.35
        const rib = i % 2 ? 0.8 : 1
        col.push(0.9 * rib * edge, 0.94 * rib * edge, 1 * rib * edge)
      }
    }
    for (let r = 0; r < rows - 1; r++)
      for (let i = 0; i < cols; i++) {
        const a = r * (cols + 1) + i
        idx.push(a, a + cols + 1, a + 1, a + 1, a + cols + 1, a + cols + 2)
      }
    const g = new T.BufferGeometry()
    g.setAttribute('position', new T.Float32BufferAttribute(pos, 3))
    g.setAttribute('normal', new T.Float32BufferAttribute(nor, 3))
    g.setAttribute('color', new T.Float32BufferAttribute(col, 3))
    g.setIndex(idx)
    const m = new T.Mesh(g, material)
    m.frustumCulled = false
    m.receiveShadow = true
    m.castShadow = false
    m.visible = false
    group.add(m)
    return m
  })
  return { group, lanes, material, step, cols }
}
