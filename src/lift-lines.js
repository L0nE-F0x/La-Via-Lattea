import { quarterWalls } from './quarter.js'
import { mix, clamp } from './geometry.js'
import { bearing, distance, point, prepare, at, atInto, wrap } from './routes.js'
import { slideBox } from './contacts.js'
import { schedule, platformFor } from './lift-system.js'
import { surfaceRunout } from './unload.js'
import { fallLine, motion, rideStep } from './motion.js'
import { groomedSnow, deepSnow } from './snow-surface.js'
import { surveyedLifts } from './surveyed-lifts.js'

const halfPi = Math.PI / 2
const _carpetP = [0, 0]
const transverse = (q, dir) => point(q.p, q.yaw + halfPi, dir)

function cabinLimit(l, H, p, r) {
  const [w, d, clear] = l.tram
    ? [1.58, 3.81, 0.34]
    : l.type === 'chair_lift'
      ? [l.citRoc ? 1.95 : 1.58, 0.34, 0.04]
      : [1.31, 1.07, 0.39]
  let level = -Infinity
  for (const u of [-w, w])
    for (const v of [-d, d]) {
      const corner = point(point(p, r + halfPi, l.gauge + u), r, v)
      level = Math.max(level, H(...corner) + clear)
    }
  return level
}

// Test the cabin footprint, including the back of the turnaround. The two
// sides of a terminal can sit at different heights on a cross slope.
function platform(l, H, p, yaw, summit) {
  let level = H(...p) + 0.5
  for (let i = 0; i <= (l.tram ? 0 : 8); i++) {
    const r = yaw + (summit ? 0 : Math.PI) - (i * Math.PI) / 8
    level = Math.max(level, cabinLimit(l, H, p, r))
  }
  return level
}

// The terminal guide carries the grip level over both platforms. Through
// the last bank of tyres, progressively take up the gradient of the span.
// Measure rise and sag on this same curve when solving terrain clearance.
const flat = 3.4
const transition = 4
function riseDistance(d) {
  const z = Math.max(0, d - flat)
  return z < transition ? (z * z) / (2 * transition) : z - transition / 2
}
function spanFraction(a, b, d, surface) {
  const span = b.s - a.s
  if (surface || (!a.end && !b.end) || span < 2 * (flat + transition)) return d / span
  if (a.end) return riseDistance(d) / riseDistance(span)
  return 1 - riseDistance(span - d) / riseDistance(span)
}

// Include each change of direction in the mapped route, even on an otherwise
// long straight ropeway. Passenger motion and the drawn rope share these knots.
function profile(l, H) {
  const gap = l.tram ? 246 : l.surface ? 48 : 92
  const poles = []
  for (let i = 1; i < l.s.length; i++) {
    const a = l.s[i - 1],
      b = l.s[i],
      n = Math.ceil((b - a) / gap)
    for (let j = 0; j < n; j++) poles.push(mix(a, b, j / n))
  }
  poles.push(l.len)
  const nodes = poles.map((s, i) => {
    const p = at(l, s)
    const yaw = bearing(at(l, s - 4), at(l, s + 4))
    const end = !i || i === poles.length - 1
    const ground = H(...p)
    const limit = Math.max(...[-1, 1].map((dir) => H(...point(p, yaw + halfPi, dir * l.gauge))))
    const rise = end ? 0.5 : l.tram ? 29 : l.surface ? 0.88 : 9
    let deck = Math.max(ground, limit) + rise
    if (end && !l.surface) deck = Math.max(deck, platform(l, H, p, yaw, s > 0))
    return { p, yaw, ground, end, s, h: deck + l.drop }
  })
  const sag = (span, f) => (l.surface ? 0.005 : 0.011) * span * 4 * f * (1 - f)
  // Raise supports where a convex roll would otherwise meet the cabin.
  // Keep both stations low, and allow the rope to run out over a hollow.
  for (let i = 1; i < nodes.length; i++) {
    const a = nodes[i - 1],
      b = nodes[i],
      span = b.s - a.s
    const terminal = !l.surface && (a.end || b.end)
    const step = terminal ? 1 : 2
    for (let j = step; j < span; j += step) {
      const f = spanFraction(a, b, j, l.surface),
        s = a.s + j,
        p = at(l, s)
      const r = mix(a.yaw, a.yaw + wrap(b.yaw - a.yaw), f) + halfPi
      const ground = Math.max(H(...point(p, r, -l.gauge)), H(...point(p, r, l.gauge)))
      const clear = l.surface ? -0.2 : Math.min(4.2, 0.2 + 0.086 * Math.min(s, l.len - s))
      if (terminal) {
        const cabin = Math.max(
          cabinLimit(l, H, p, r - halfPi),
          cabinLimit(l, H, p, r + halfPi),
          ground + Math.min(0.32, clear),
        )
        const gap = cabin + l.drop + sag(span, f) - mix(a.h, b.h, f)
        if (gap > 0) {
          a.h += (gap * (1 - f)) / ((1 - f) ** 2 + f ** 2)
          b.h += (gap * f) / ((1 - f) ** 2 + f ** 2)
        }
      }
      const diff = ground + l.drop + clear + sag(span, f) - mix(a.h, b.h, f)
      if (diff <= 0) continue
      const wa = a.end ? 0 : 1 - f,
        wb = b.end ? 0 : f
      const bump = diff / Math.max(0.06, wa ** 2 + wb ** 2)
      a.h += bump * wa
      b.h += bump * wb
    }
  }
  l.poles = nodes
  const knots = []
  for (let i = 1; i < nodes.length; i++) {
    const a = nodes[i - 1],
      b = nodes[i],
      span = b.s - a.s
    const offset = !l.surface && span >= 2 * (flat + transition) ? flat + transition : 0
    const start = a.end ? offset : 0
    const end = b.end ? span - offset : span
    const n = Math.ceil((end - start) / (l.tram ? 12 : 8))
    function knot(d) {
      const f = spanFraction(a, b, d, l.surface)
      const s = a.s + d
      const yaw = bearing(at(l, s - 4), at(l, s + 4))
      knots.push({ p: at(l, s), yaw, s, h: mix(a.h, b.h, f) - sag(span, f) })
    }
    knots.push(a)
    if (start) for (let j = 0; j <= transition; j++) knot(flat + j)
    for (let j = 1; j < n; j++) knot(mix(start, end, j / n))
    if (end < span) for (let j = transition; j >= 0; j--) knot(span - flat - j)
  }
  knots.push(nodes.at(-1))
  // Precompute transverse unit * gauge offsets on every knot so per-frame
  // cable() lookups need zero trig calls and zero array allocations.
  for (let i = 0; i < knots.length; i++) {
    const k = knots[i]
    const r = k.yaw + halfPi
    k.tx = Math.sin(r) * l.gauge
    k.tz = Math.cos(r) * l.gauge
  }
  l.rope = knots
}

export function liftLines(a, H) {
  const footprints = quarterWalls(a.quarter ?? [])
  const clearing = new Set()
  const cell = (x, z) => Math.floor(x / 4) + 8192 * Math.floor(z / 4)
  function clear(p, radius) {
    const center = cell(...p)
    for (let i = -radius; i <= radius; i++)
      for (let j = -radius; j <= radius; j++) clearing.add(center + i + j * 8192)
  }
  for (const l of a.lifts) {
    prepare(l)
    l.surface = /drag|bar|platter|rope|magic/.test(l.type)
    l.carpet = l.type === 'magic_carpet'
    l.citRoc = l.name === 'Cit Roc' && l.type === 'chair_lift'
    l.tram = l.type === 'cable_car'
    // Horizontal half-spacing and vertical height of the grip above the boots.
    l.gauge = l.carpet || l.tram ? 0 : l.surface ? 1.28 : 2.55
    l.drop = l.tram ? 5.45 : l.surface ? 3.65 : 3.55
    for (let s = 0; s < l.len; s += 3.5) clear(at(l, s), l.surface ? 1 : 2)
    clear(l.p[0], 5)
    clear(l.p.at(-1), 5)
    if (l.carpet) {
      const p = at(l, l.len / 2),
        yaw = bearing(l.p[0], l.p.at(-1))
      for (const side of [-1, 1]) footprints.push([...point(p, yaw + halfPi, side * 1.25), 0.21, l.len, yaw])
      continue
    }
    profile(l, H)
    const designs = surveyedLifts.get(l.id)
    for (const node of l.poles) {
      const { p, end, yaw } = node
      if (end && designs) node.design = designs[node.s ? 1 : 0]
      if (end && !l.surface) {
        if (l.citRoc || node.design) {
          footprints.push([...point(p, yaw, node.s ? -3.8 : 3.8), 0.9, 1.6, yaw])
          continue
        }
        // Permanent posts. The boarding lane has its own controlled entry.
        for (const side of [-1, 1])
          for (const d of [-3.5, 3.5])
            footprints.push([
              ...point(transverse(node, side * (l.tram ? 3.4 : 5.05)), yaw, d),
              0.56,
              0.56,
              yaw,
            ])
        continue
      }
      const w = l.surface ? 0.75 : l.tram ? 2.55 : 1.24
      // A tram runs down the centre of the line. Offset its lattice towers
      // so the suspended body passes beside them.
      node.offset = l.tram ? 3.45 : 0
      node.base = transverse(node, node.offset)
      node.ground = H(...node.base)
      footprints.push([...node.base, w, w, yaw])
    }
  }
  const stations = []
  a.lifts.forEach((l, i) => {
    l.ops = schedule(l, i)
    l.stations = [platformFor(l, 1, H, cable)]
    if (!l.surface) l.stations.push(platformFor(l, -1, H, cable))
    stations.push(...l.stations)
  })
  const lanes = stations.flatMap((st) => st.blocks)
  function liftClear(x, z) {
    return clearing.has(cell(x, z))
  }
  // A mapped terminal can also have a building footprint. The station model
  // replaces these houses, including their collision boxes.
  const endpoints = a.lifts.flatMap((l) => [l.p[0], l.p.at(-1)])
  // A house mapped across a groomed run reads as a hut dropped into the
  // piste. Index only nearby trail segments when checking the footprints.
  const paths = new Map()
  const key = (x, z) => Math.floor(x / 64) + 1024 * Math.floor(z / 64)
  for (const r of a.runs)
    for (let i = 1; i < r.p.length; i++) {
      const [x, z] = r.p[i - 1],
        [X, Z] = r.p[i],
        dx = X - x,
        dz = Z - z
      const start = r.widths?.[i - 1] ?? r.width,
        end = r.widths?.[i] ?? r.width
      const pad = Math.max(start, end) / 2 + 16
      for (let u = Math.min(x, X) - pad; u <= Math.max(x, X) + pad + 64; u += 64)
        for (let v = Math.min(z, Z) - pad; v <= Math.max(z, Z) + pad + 64; v += 64) {
          const k = key(u, v)
          if (!paths.has(k)) paths.set(k, [])
          paths.get(k).push({ x, z, dx, dz, start, end })
        }
    }
  const onPiste = ([u, v, w, d]) =>
    (paths.get(key(u, v)) || []).some(({ x, z, dx, dz, start, end }) => {
      const t = clamp(((u - x) * dx + (v - z) * dz) / (dx * dx + dz * dz || 1))
      return (
        Math.hypot(u - x - t * dx, v - z - t * dz) <
        mix(start, end, t) * 0.5 + 0.35 * Math.min(32, Math.hypot(w, d))
      )
    })
  const buildings = a.houses.filter(
    (box) =>
      !onPiste(box) &&
      !stations.some(
        (st) =>
          distance(st.lane, box) < 10 + Math.hypot(box[2], box[3]) / 2 && slideBox([...st.lane], box, 7),
      ) &&
      !endpoints.some(
        (p) => distance(p, box) < 13 + 0.5 * Math.hypot(box[2], box[3]) && slideBox(p.slice(), box, 12),
      ),
  )
  // Plan on first use. Nursery slopes can have several adjacent belts,
  // tow posts and fences, including at the end without a return station.
  for (const l of a.lifts)
    if (l.surface) {
      let duration
      l.runout = () => {
        if (duration !== undefined) return duration
        const center = l.p.at(-1)
        const near = footprints
          .concat(lanes, buildings)
          .filter((b) => distance(center, b) < 37 + Math.hypot(b[2], b[3]) / 2)
        return (duration = surfaceRunout(l, cable(l, l.len), H, near))
      }
    }
  function start(r, s) {
    // Trail centerlines often run through the terminal on the map. Spawn
    // below the fences with room for the board to pick up speed downhill.
    const origin = at(r, s)
    const near = lanes
      .concat(footprints, buildings)
      .filter((b) => distance(b, origin) < 95 + Math.hypot(b[2], b[3]) / 2)
    for (let d = s; d < Math.min(s + 72, r.len - 3); d += 2) {
      const p = at(r, d),
        yaw = fallLine(H, p).yaw
      const safe = (q) => !near.some((box) => slideBox([...q], box, 1.65))
      if (!safe(p)) continue
      let clear = true
      for (let i = 2; i <= 10 && clear; i += 2) clear = safe(point(p, yaw, i)) && safe(at(r, d + i))
      if (clear) return d
    }
    return s
  }
  const exits = new WeakMap()
  function landing(l, summit = true) {
    // Reuse the same safe spot for disembarking, NPCs and nearby prompts.
    let pair = exits.get(l)
    if (!pair) {
      pair = []
      exits.set(l, pair)
    }
    const end = summit ? 1 : 0
    pair[end] ??= findExit(l, summit)
    return pair[end].slice()
  }
  function findExit(l, summit) {
    const center = summit ? l.p.at(-1) : l.p[0]
    const yaw = summit ? bearing(at(l, l.len - 4), center) : bearing(at(l, 4), center)
    const cafe = summit && a.huts?.find((h) => distance(h.p, center) <= 40)
    const near = footprints
      .concat(buildings, lanes)
      .filter((b) => distance(b, center) < 43 + Math.hypot(b[2], b[3]) / 2)
    // Gentle hollows can redirect a board back towards the maze or a post.
    // Preview the first few seconds of an unassisted slide on both surfaces.
    // The extra clearance covers the coarser integration used in the search.
    let best = -1,
      exit = point(center, yaw, 11)
    const blocked = (p) => near.some((box) => slideBox([...p], box, 1.35))
    // A nearby terrace faces the exit up to its uphill rotation limit.
    // Prefer the same side of the station as its front steps.
    function directWalk(p) {
      const uphill = fallLine(H, cafe.p, 5).yaw + Math.PI
      if (Math.abs(wrap(bearing(cafe.p, p) - uphill)) > 0.91) return false
      const heading = bearing(p, cafe.p),
        length = distance(p, cafe.p)
      for (let d = 0.5; d < length; d += 0.5) if (blocked(point(p, heading, d))) return false
      return true
    }
    function runout(start, heading, snow) {
      const p = start.slice()
      const rider = motion(heading)
      const dt = 1 / 24
      for (let i = 0; i < 8 / dt; i++) {
        rideStep(rider, dt, fallLine(H, p), 0, false, false, snow)
        p[0] += rider.vx * dt
        p[1] += rider.vz * dt
        if (blocked(p)) return -1
        if (distance(p, start) >= 17) return 17
      }
      return distance(p, start)
    }
    const sides = l.surface ? [3.2, -3.2, 5, -5, 0] : [7.3, -7.3, 9, -9, 0, 11.5, -11.5]
    for (const u of sides)
      for (const v of [2, 5, 8, -2, -8, -5]) {
        if ((u === 0 && v < 8) || Math.hypot(u, v) >= 13) continue
        const p = point(point(center, yaw + halfPi, u), yaw, v)
        if (blocked(p)) continue
        if (!summit) return p
        const slope = fallLine(H, p)
        const firm = runout(p, slope.yaw, groomedSnow)
        const clear = firm < 0 ? 0 : Math.max(0, Math.min(firm, runout(p, slope.yaw, deepSnow)))
        const score = clear + (cafe && clear > 1 && directWalk(p) ? 17 : 0)
        if (score > best) {
          best = score
          exit = p
        }
        if (score === (cafe ? 34 : 17)) return p
      }
    return exit
  }
  function cableInto(l, distanceAlong, dir = 1, out = {}) {
    const s = clamp(distanceAlong, 0, l.len)
    if (l.carpet) {
      atInto(l, s, _carpetP)
      const x = _carpetP[0],
        z = _carpetP[1]
      out.x = x
      out.z = z
      out.y = H(x, z) + 0.275
      out.yaw = bearing(l.p[0], l.p[l.p.length - 1])
      return out
    }
    const nodes = l.rope
    let i = 0,
      j = nodes.length - 1
    while (j > i + 1) {
      const mid = (i + j) >> 1
      if (nodes[mid].s < s) i = mid
      else j = mid
    }
    const a = nodes[i],
      b = nodes[j],
      f = (s - a.s) / (b.s - a.s)
    const ax = a.p[0] + a.tx * dir,
      az = a.p[1] + a.tz * dir
    const bx = b.p[0] + b.tx * dir,
      bz = b.p[1] + b.tz * dir
    const x = ax + (bx - ax) * f,
      z = az + (bz - az) * f,
      h = a.h + (b.h - a.h) * f
    const yaw = a.yaw + wrap(b.yaw - a.yaw) * f + (dir < 0 ? Math.PI : 0)
    // A grip spans both inclines as its wheels cross a support. Blend
    // their slopes over the wheelbase, keeping the pivot on the rope.
    const reach = l.tram ? 1.98 : 0.51
    const lead = Math.min(reach, (b.s - a.s) / 2)
    let grade = (b.h - a.h) / (b.s - a.s)
    if (!l.surface) {
      if (i && s - a.s < lead) {
        const prev = nodes[i - 1]
        grade = mix(grade, (a.h - prev.h) / (a.s - prev.s), 0.5 * (1 - (s - a.s) / lead))
      } else if (j + 1 < nodes.length && b.s - s < lead) {
        const next = nodes[j + 1]
        grade = mix(grade, (next.h - b.h) / (next.s - b.s), 0.5 * (1 - (b.s - s) / lead))
      }
    }
    const pitch = -Math.atan(dir * grade)
    const pole = dir > 0 ? a : b
    const roller = pole.end === false ? dir * (s - pole.s) : Infinity
    out.x = x
    out.z = z
    out.y = l.surface ? H(x, z) + 0.11 : h - l.drop
    out.h = h
    out.yaw = yaw
    out.pitch = pitch
    out.roller = roller
    return out
  }
  function cable(l, distanceAlong, dir = 1) {
    return cableInto(l, distanceAlong, dir, {})
  }
  cable.into = cableInto
  return { stations, lanes, start, footprints, liftClear, buildings, landing, cable }
}
