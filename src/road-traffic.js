import { clamp, mix, random } from './geometry.js'
import { smooth } from './lift-system.js'
import { tunnelDepth } from './road.js'
import { at, atInto, bearing, distance, point, prepare, wrap } from './routes.js'
import { kinds, trafficFleet } from './traffic-vehicles.js'

// Vehicles circulate on one closed ring: up the right-hand lane, round a
// turning circle in Montgenèvre, back down the other lane and round another
// in Sestriere. All distances are metres along the lane a vehicle really
// drives, so wheels, gaps and speeds agree on the inside of a hairpin.
const lane = 2.05,
  pavement = 4.3, // Usable half width, inside the tunnel kerbs.
  loopRadius = 5.6,
  approach = 24,
  // The circle in Sestriere sits short of the last pair of marker posts.
  head = 8,
  tick = 1 / 30,
  sight = 900,
  // The player's car and its place in game.js.
  car = { half: 1.035, front: 2.2, rear: 2.2 }
const paints = [0xe9edf0, 0x8f1d1b, 0x27496f, 0x9aa3aa, 0x23272c, 0x3f6b52, 0xd98a1f, 0x6f8fa6, 0xb9b1a0]
const village = [
  [0, 480],
  [9560, 11760],
  [20300, 21000],
]

export const turnCentres = (road) => [head, road.len]

// Lay out the ring, then measure it at one-metre intervals.
export function trafficRing(road) {
  if (!road.s) prepare(road)
  const raw = []
  // Where the plain lanes begin and end, as distances along the road.
  const first = head + approach,
    final = road.len - approach
  // O(1) advancing cursor along road.s replaces ~294k binary searches at boot.
  const rs = road.s,
    rp = road.p,
    rLast = rs.length - 1
  const curA = { i: 0 },
    curB = { i: 0 },
    curC = { i: 0 }
  const ptA = [0, 0],
    ptB = [0, 0],
    ptC = [0, 0]
  function atCursor(d, cur, out) {
    if (d <= 0) {
      out[0] = rp[0][0]
      out[1] = rp[0][1]
      return out
    }
    if (d >= road.len) {
      out[0] = rp[rLast][0]
      out[1] = rp[rLast][1]
      return out
    }
    let i = cur.i
    while (i + 1 < rLast && rs[i + 1] < d) i++
    while (i > 0 && rs[i] > d) i--
    cur.i = i
    const t = (d - rs[i]) / (rs[i + 1] - rs[i])
    const a = rp[i],
      b = rp[i + 1]
    out[0] = a[0] + (b[0] - a[0]) * t
    out[1] = a[1] + (b[1] - a[1]) * t
    return out
  }
  const heading = (s) => bearing(atCursor(s - 4, curA, ptA), atCursor(s + 4, curB, ptB))
  const bend = (s) => wrap(heading(s + 4) - heading(s - 4)) / 8
  function along(dir) {
    const count = Math.floor(final - first) + 1
    const px = new Float64Array(count),
      pz = new Float64Array(count),
      ps = new Float32Array(count)
    for (let i = 0; i < count; i++) {
      const s = dir > 0 ? first + i : final - i
      const yaw = heading(s) + (dir > 0 ? 0 : Math.PI)
      // Use more of the lane's width on the inside of the tightest hairpins.
      // A positive bend turns left, away from the right-hand kerb.
      const b = bend(s) * dir
      const inside = smooth(0.04, 0.12, -b),
        outside = smooth(0.04, 0.12, b)
      const c = atCursor(s, curC, ptC)
      const offset = lane - 1.55 * inside + 0.45 * outside
      const angle = yaw - Math.PI / 2
      px[i] = c[0] + Math.sin(angle) * offset
      pz[i] = c[1] + Math.cos(angle) * offset
      ps[i] = s
    }
    // Take the survey's corners out of the steering.
    const out = new Array(count)
    for (let i = 0; i < count; i++) {
      let x = 0,
        z = 0,
        total = 0
      const reach = Math.min(6, i, count - 1 - i)
      for (let j = -reach; j <= reach; j++) {
        const w = reach + 1 - Math.abs(j)
        x += px[i + j] * w
        z += pz[i + j] * w
        total += w
      }
      out[i] = [x / total, z / total, ps[i], dir]
    }
    return out
  }
  // Swing right, go round the end of the road and settle into the far lane.
  function turn(end, dir) {
    const centre = at(road, end)
    const tail = at(road, end - dir * approach)
    const facing = bearing(tail, centre)
    const put = (across, ahead, s, side) => {
      const p = point(point(centre, facing, ahead), facing - Math.PI / 2, across)
      raw.push([...p, clamp(s, 0, road.len), side])
    }
    const swing = (side) => {
      for (let i = 1; i < approach; i++) {
        const k = side > 0 ? i / approach : 1 - i / approach
        const s = end - dir * approach * (1 - k)
        // Leave the mapped lane without a step in position.
        const p = point(
          at(road, s),
          heading(clamp(s, 4, road.len - 4)) + (dir > 0 ? 0 : Math.PI) - Math.PI / 2,
          side * lane,
        )
        const dx = p[0] - centre[0],
          dz = p[1] - centre[1]
        const ahead = dx * Math.sin(facing) + dz * Math.cos(facing)
        const across = -dx * Math.cos(facing) + dz * Math.sin(facing)
        put(
          mix(across, side * loopRadius, smooth(0, 1, k)),
          mix(ahead, -approach * (1 - k), k),
          s,
          side > 0 ? dir : -dir,
        )
      }
    }
    swing(1)
    for (let a = 0; a <= 18; a++) {
      const r = (a * Math.PI) / 18
      put(loopRadius * Math.cos(r), loopRadius * Math.sin(r), end, 0)
    }
    swing(-1)
  }
  raw.push(...along(1))
  turn(road.len, 1)
  raw.push(...along(-1))
  turn(head, -1)
  const lengths = [0]
  for (let i = 1; i <= raw.length; i++)
    lengths.push(lengths[i - 1] + distance(raw[i - 1], raw[i % raw.length]))
  const len = lengths.at(-1),
    n = Math.round(len),
    step = len / n
  const x = new Float64Array(n),
    z = new Float64Array(n),
    s = new Float32Array(n),
    side = new Int8Array(n)
  for (let i = 0, j = 0; i < n; i++) {
    while (lengths[j + 1] <= i * step) j++
    const a = raw[j],
      b = raw[(j + 1) % raw.length],
      t = (i * step - lengths[j]) / (lengths[j + 1] - lengths[j])
    x[i] = mix(a[0], b[0], t)
    z[i] = mix(a[1], b[1], t)
    s[i] = mix(a[2], b[2], t)
    side[i] = a[3] === b[3] ? a[3] : 0
  }
  const index = (q) => ((Math.floor(q / step) % n) + n) % n
  const ring = {
    first,
    final,
    len,
    n,
    step,
    x,
    z,
    s,
    side,
    index,
    // Signed metres from a to b, the short way round.
    ahead: (a, b) => {
      const d = (((b - a) % len) + len) % len
      return d > len / 2 ? d - len : d
    },
    wrap: (q) => ((q % len) + len) % len,
    place(q, out = [0, 0]) {
      const u = (((q % len) + len) % len) / step,
        i = Math.floor(u) % n,
        j = (i + 1) % n,
        t = u - Math.floor(u)
      out[0] = mix(x[i], x[j], t)
      out[1] = mix(z[i], z[j], t)
      return out
    },
    station: (q) => {
      const u = ring.wrap(q) / step,
        i = Math.floor(u) % n
      return mix(s[i], s[(i + 1) % n], u - Math.floor(u))
    },
  }
  // Look up a lane position from a distance along the centre line.
  const lookup = {
    1: new Float64Array(Math.ceil(road.len) + 1),
    '-1': new Float64Array(Math.ceil(road.len) + 1),
  }
  for (const dir of [1, -1]) {
    const table = lookup[dir]
    table.fill(NaN)
    for (let i = 0; i < n; i++) if (side[i] === dir) table[Math.round(s[i])] = i * step
    // Compressed inside lanes skip the odd metre.
    for (let i = 1; i < table.length; i++) if (Number.isNaN(table[i])) table[i] = table[i - 1]
    for (let i = table.length - 2; i >= 0; i--) if (Number.isNaN(table[i])) table[i] = table[i + 1]
  }
  ring.find = (dir, station) => lookup[dir][clamp(Math.round(station), 0, Math.floor(road.len))]
  // Everything a driver can see coming: bends, village limits and tunnels.
  ring.limits = (grip) => {
    const v = new Float32Array(n)
    for (let i = 0; i < n; i++) {
      const prev = (i - 5 + n) % n,
        next = (i + 5) % n
      const b1 = Math.atan2(x[next] - x[i], z[next] - z[i])
      const b0 = Math.atan2(x[i] - x[prev], z[i] - z[prev])
      const k = Math.abs(wrap(b1 - b0)) / 5
      const si = s[i]
      const inVillage =
        (si >= 0 && si <= 480) || (si >= 9560 && si <= 11760) || (si >= 20300 && si <= 21000)
      const limit = side[i] === 0 ? 4.5 : inVillage ? 13.2 : 19.4
      v[i] = Math.min(limit, Math.sqrt(grip / Math.max(k, 1e-4)))
    }
    // Begin braking before the bend rather than in it.
    const decel = 2 * 1.5 * step
    for (let i = 2 * n; i-- > 0;) {
      const next = v[(i + 1) % n]
      const idx = i % n
      const cap = Math.sqrt(next * next + decel)
      if (cap < v[idx]) v[idx] = cap
    }
    return v
  }
  // Two vehicles can't share the tightest hairpins. Keep the stretch of road
  // each one covers, so a driver can wait on the straight before it.
  ring.hairpins = []
  for (let u = first; u < final; u++) {
    if (Math.abs(bend(u)) < 0.085) continue
    const zone = ring.hairpins.at(-1)
    if (zone && u - zone[1] < 26) zone[1] = u + 10
    else ring.hairpins.push([u - 10, u + 10])
  }
  const cell = (u) => Math.floor(u / 8)
  const bins = new Map()
  let minX = Infinity,
    maxX = -Infinity,
    minZ = Infinity,
    maxZ = -Infinity
  for (let i = 0; i < n; i++) {
    const xi = x[i],
      zi = z[i]
    if (xi < minX) minX = xi
    if (xi > maxX) maxX = xi
    if (zi < minZ) minZ = zi
    if (zi > maxZ) maxZ = zi
    const key = cell(xi) + cell(zi) * 8192
    let list = bins.get(key)
    if (!list) {
      list = []
      bins.set(key, list)
    }
    list.push(i)
  }
  ring.minX = minX
  ring.maxX = maxX
  ring.minZ = minZ
  ring.maxZ = maxZ
  // Every stretch of lane within reach of a point, one hit per pass.
  const emptyHits = []
  ring.near = (px, pz, reach) => {
    if (px < minX - reach || px > maxX + reach || pz < minZ - reach || pz > maxZ + reach) return emptyHits
    let hits = null
    const a0 = cell(px - reach),
      a1 = cell(px + reach),
      b0 = cell(pz - reach),
      b1 = cell(pz + reach)
    for (let a = a0; a <= a1; a++)
      for (let b = b0; b <= b1; b++) {
        const list = bins.get(a + b * 8192)
        if (!list) continue
        for (let k = 0; k < list.length; k++) {
          const i = list[k]
          const d = Math.hypot(x[i] - px, z[i] - pz)
          if (d > reach) continue
          const q = i * step
          if (!hits) hits = []
          let same = null
          const mergeSpan = 2 * reach + 3
          for (let hi = 0; hi < hits.length; hi++) {
            if (Math.abs(ring.ahead(hits[hi].q, q)) < mergeSpan) {
              same = hits[hi]
              break
            }
          }
          if (!same) hits.push({ q, d })
          else if (d < same.d) {
            same.q = q
            same.d = d
          }
        }
      }
    return hits ?? emptyHits
  }
  return ring
}

// Separation of two upright boxes, [x, z, yaw, half width, front, rear].
// Negative when they overlap.
export function clearance(a, b) {
  let gap = -Infinity
  const corners = ([x, z, yaw, w, f, r]) =>
    [
      [-w, f],
      [w, f],
      [w, -r],
      [-w, -r],
    ].map(([u, v]) => point(point([x, z], yaw, v), yaw + Math.PI / 2, u))
  const A = corners(a),
    B = corners(b)
  for (const yaw of [a[2], a[2] + Math.PI / 2, b[2], b[2] + Math.PI / 2]) {
    const u = Math.sin(yaw),
      v = Math.cos(yaw)
    const p = A.map((c) => c[0] * u + c[1] * v),
      q = B.map((c) => c[0] * u + c[1] * v)
    gap = Math.max(gap, Math.min(...q) - Math.max(...p), Math.min(...p) - Math.max(...q))
  }
  return gap
}

// The drivers. No scene, camera or wall clock, so the tests run the real
// traffic on the real road.
export function trafficModel(road, { seed = 3516, count = 112 } = {}) {
  const ring = trafficRing(road)
  const limits = { light: ring.limits(2.6), heavy: ring.limits(1.75) }
  const rng = random(seed)
  const mixOfTypes = [
    'bus',
    'city',
    'estate',
    'city',
    'van',
    'estate',
    'city',
    'bus',
    'estate',
    'city',
    'van',
    'estate',
  ]
  const cars = Array.from({ length: count }, (_, id) => {
    const type = mixOfTypes[id % mixOfTypes.length],
      kind = kinds[type]
    return {
      id,
      type,
      kind,
      tint:
        type === 'bus'
          ? 0xf1f4f6
          : type === 'van'
            ? [0xe9edf0, 0x27496f, 0xd98a1f][id % 3]
            : paints[(id * 5) % paints.length],
      heavy: type === 'bus' || type === 'van',
      pace: type === 'bus' ? 0.88 : 0.9 + 0.17 * rng(),
      // Seconds behind the vehicle in front, and comfortable acceleration.
      headway: 1.5 + rng() * 0.6,
      pull: type === 'bus' ? 0.9 : type === 'van' ? 1.15 : 1.6,
      invBrake: 1 / (2 * Math.sqrt((type === 'bus' ? 0.9 : type === 'van' ? 1.15 : 1.6) * 2)),
      active: false,
      q: 0,
      v: 0,
      a: 0,
      shift: 0,
      lastQ: 0,
      lastV: 0,
      lastShift: 0,
      flash: 0,
    }
  })
  // Active vehicles in ring order. Nobody overtakes, so the order holds.
  const order = []
  let hazards = [],
    player = null,
    feed = 0,
    sweep = 0,
    now = 0

  const limitAt = (c, q) => limits[c.heavy ? 'heavy' : 'light'][ring.index(q)] * c.pace
  const sideAt = (q) => ring.side[ring.index(q)]
  function enter(c, q, v = limitAt(c, q)) {
    Object.assign(c, { active: true, q, v, a: 0, shift: 0, lastQ: q, lastV: v, lastShift: 0, flash: 0 })
    let i = order.findIndex((o) => o.q > q)
    if (i < 0) i = order.length
    order.splice(i, 0, c)
  }
  function leave(c) {
    c.active = false
    order.splice(order.indexOf(c), 1)
  }
  // Bumper to bumper, from the back of the vehicle ahead.
  const gapTo = (c, o) => ring.wrap(o.q - c.q) - o.kind.rear - c.kind.front

  // A fresh distribution behind a cut: on arrival, or as a drive begins.
  function seedTraffic({ drive = null, quiet = 1 } = {}) {
    while (order.length) leave(order[order.length - 1])
    hazards = []
    player = drive
    const pool = [...cars]
    const space = () => (235 + 290 * rng()) * quiet
    if (drive) {
      const dir = -drive.dir
      // The first meeting comes early, then at the pace of the open road.
      const end = ring.find(dir, dir > 0 ? ring.final : ring.first)
      const start = ring.find(dir, dir > 0 ? ring.first : ring.final)
      for (
        let q = ring.find(dir, clamp(drive.s + drive.dir * 235, 0, road.len));
        q > start && pool.length > 8;
        q -= space()
      )
        if (q < end) enter(pool.shift(), q)
      feed = 0
    } else {
      const gap = ring.len / count
      let q = rng() * gap
      while (q < ring.len - gap * 0.5 && pool.length) {
        enter(pool.shift(), q)
        q += gap * quiet * (0.6 + 0.8 * rng())
      }
    }
  }

  const ahead = (s) => (s - player.s) * player.dir
  function encroaching(c) {
    // Room between the two flanks if this driver hugs the right-hand edge.
    return pavement - 2 * c.kind.half - (player.offset + car.half)
  }
  function obey(c, gap, speed, stand, squeeze) {
    const want = stand + Math.max(0, c.v * c.headway + c.v * (c.v - speed) * c.invBrake)
    const ratio = want / Math.max(gap, 0.15)
    return ratio > squeeze ? ratio : squeeze
  }
  function step(dt) {
    now += dt
    const n = order.length
    const follow = player && ring.find(player.dir, player.s)
    for (let i = 0; i < n; i++) {
      const c = order[i],
        o = order[(i + 1) % n]
      c.lastQ = c.q
      c.lastV = c.v
      c.lastShift = c.shift
      const side = sideAt(c.q)
      let desired = Math.min(limitAt(c, c.q), limitAt(c, c.q + 0.35 * c.v)),
        shift = 0
      c.flash = Math.max(0, c.flash - dt)
      // Hang back from slower traffic instead of collecting behind a bus for
      // the whole pass. A queue opens out again along the next straight.
      if (n > 1) desired *= clamp(0.84 + gapTo(c, o) / 1100, 0.84, 1)
      // Intelligent Driver Model: close smoothly on whatever is in front.
      let squeeze = 0
      if (n > 1) squeeze = obey(c, gapTo(c, o), o.v, 2.4, squeeze)
      if (player) {
        if (side === player.dir || side === 0) {
          // Stay out of the player's boot and clear of the chase camera.
          const gap = ring.ahead(c.q, follow) - car.rear - c.kind.front
          // Close up at the start of the road, where room to queue is short.
          const origin = player.dir > 0 ? head : road.len
          const stand = Math.abs(player.s - origin) < 40 ? 6 : 15
          if (gap > -8 && gap < 160) squeeze = obey(c, gap, player.speed, stand, squeeze)
        }
        if (side === -player.dir) {
          const here = ring.s[ring.index(c.q)]
          const reach = ahead(here)
          if (reach > -20 && reach < 320)
            for (const [a, b] of ring.hairpins) {
              // Measured from this driver towards the player.
              const line = (here - (player.dir > 0 ? b : a)) * player.dir - c.kind.front
              if (line < -0.5 || line > 80) continue
              const entry = player.dir > 0 ? a - player.s : player.s - b
              if (entry < -(b - a) - car.rear) continue
              // Allow for the player speeding up on the way there.
              const needed = (line + b - a + c.kind.front + c.kind.rear) / 3 + 1.5
              const pace = player.speed < 2 ? player.speed : Math.max(16, player.speed * 1.2)
              if (entry < Math.max(6, pace * needed)) squeeze = obey(c, line + 0.5, 0, 0.8, squeeze)
            }
          const closing = Math.max(4, c.v + player.speed)
          const spare = encroaching(c)
          // Any encroachment past the dashes gets room, braking and a flash.
          if (player.offset > -0.75 && reach > -6 && reach / closing < 5.5) {
            shift = 1
            desired = Math.min(desired, spare > 0.5 ? 10 : 3.5)
            if (spare < 0.5 && !c.flash && reach > 12) c.flash = 1.1
            // No way through beside the player. Wait for the lane to clear.
            const gap = reach - c.kind.front - car.front
            if (spare < 0.5 && gap > -1) squeeze = obey(c, gap, 0, 8, squeeze)
          }
        }
      }
      for (let hi = 0; hi < hazards.length; hi++) {
        const h = hazards[hi]
        const gap = ring.ahead(c.q, h.q) - c.kind.front
        if (gap > 70 || gap < -c.kind.front - c.kind.rear - 0.6) continue
        // Someone already beside the doors. Wait for them to step clear, but
        // never lock up in the middle of a fall line.
        if (gap <= 0.4) desired = c.v < 0.8 ? 0 : Math.min(desired, 2)
        else squeeze = obey(c, gap, 0, 3.2, squeeze)
      }
      const free = desired > 0.05 ? (c.v / desired) ** 4 : c.v > 0 ? 8 : 1
      let a = c.pull * (1 - Math.min(free, 5) - squeeze * squeeze)
      if (c.v > desired) a = Math.min(a, (desired - c.v) / 0.55)
      a = clamp(a, -7.5, c.pull)
      // Pedals take a moment to travel.
      c.a = mix(c.a, a, 1 - Math.exp(-dt * (a < c.a ? 14 : 5)))
      c.v = Math.max(0, c.v + c.a * dt)
      if (c.v === 0) c.a = Math.max(0, c.a)
      const room = pavement - c.kind.half - lane
      const most = 1.5 * dt * clamp(c.v / 4, 0.12, 1)
      c.shift += clamp(shift * room - c.shift, -most * 0.6, most)
    }
    for (const c of order) c.q += c.v * dt
    // The first vehicles over the seam keep the array in ring order.
    while (order.length && order[order.length - 1].q >= ring.len) {
      const c = order.pop()
      c.q -= ring.len
      c.lastQ -= ring.len
      order.unshift(c)
    }
    if (player) supply(dt)
  }

  // During a drive the player's own lane stays empty ahead. Vehicles enter
  // at the far turning circle while it is still out of sight and retire once
  // they are well behind. Arrivals are left a clear run into the village.
  let hidden = () => true,
    unwatched = () => false
  function supply(dt) {
    feed -= dt
    sweep -= dt
    if (sweep > 0) return
    sweep = 0.5
    for (const c of [...order]) {
      const back = -ahead(ring.s[ring.index(c.q)])
      // A stopped player must not hold up the turning circle, and with it
      // everybody in the other lane. Let a follower go while nobody looks.
      const turned = back > 0 && (back > 70 || sideAt(c.q) !== -player.dir)
      if ((back > 420 && hidden(c.q)) || (turned && unwatched(c.q))) leave(c)
    }
    if (feed > 0) return
    const dir = -player.dir
    const far = player.dir > 0 ? road.len : 0
    if (Math.abs(far - player.s) < Math.max(260, 14 * player.speed)) return
    const q = ring.find(dir, dir > 0 ? ring.first : ring.final)
    const spare = cars.find((c) => !c.active)
    const clear = !order.some((c) => {
      const d = ring.ahead(q, c.q)
      return d > -60 && d < 220
    })
    if (!spare || !clear || !hidden(q)) return
    enter(spare, q)
    feed = 14 + 14 * rng()
  }
  return {
    ring,
    cars,
    order,
    seed: seedTraffic,
    step,
    limitAt,
    get time() {
      return now
    },
    observe(drive, people, unseen, behind) {
      player = drive
      hidden = unseen ?? hidden
      unwatched = behind ?? unwatched
      hazards.length = 0
      const pad = 45
      for (let pi = 0; pi < people.length; pi++) {
        const b = people[pi]
        const x = b.x ?? b[0],
          z = b.z ?? b[1]
        if (x < ring.minX - pad || x > ring.maxX + pad || z < ring.minZ - pad || z > ring.maxZ + pad) continue
        const vx = b.vx ?? 0,
          vz = b.vz ?? 0
        // Read a walker or rider two seconds ahead, so a driver can brake
        // before they step off the verge.
        for (let ti = 0; ti < 4; ti++) {
          if (ti && !vx && !vz) break
          const t = ti * 0.7
          const hits = ring.near(x + vx * t, z + vz * t, 2.1)
          for (let hi = 0; hi < hits.length; hi++) hazards.push(hits[hi])
        }
      }
    },
  }
}

// Sit both axles on the lane and all four tyres on the asphalt.
const _vpA = [0, 0],
  _vpB = [0, 0],
  _vpM = [0, 0]
export function vehiclePose(ring, road, kind, q, shift = 0) {
  const half = kind.wheelbase * 0.5
  ring.place(q + half - 0.8, _vpA)
  ring.place(q + half + 0.8, _vpB)
  const frontYaw = Math.atan2(_vpB[0] - _vpA[0], _vpB[1] - _vpA[1])
  ring.place(q + half, _vpM)
  const fAng = frontYaw - Math.PI / 2
  const fx = _vpM[0] + Math.sin(fAng) * shift,
    fz = _vpM[1] + Math.cos(fAng) * shift
  ring.place(q - half - 0.8, _vpA)
  ring.place(q - half + 0.8, _vpB)
  const rearYaw = Math.atan2(_vpB[0] - _vpA[0], _vpB[1] - _vpA[1])
  ring.place(q - half, _vpM)
  const rAng = rearYaw - Math.PI / 2
  const rx = _vpM[0] + Math.sin(rAng) * shift,
    rz = _vpM[1] + Math.cos(rAng) * shift
  const yaw = Math.atan2(fx - rx, fz - rz)
  const px = (fx + rx) * 0.5,
    pz = (fz + rz) * 0.5
  const sy = Math.sin(yaw),
    cy = Math.cos(yaw)
  // Front left, front right, rear left, rear right. +X is the driver's left.
  // point(p, yaw, v) = [px + sy*v, pz + cy*v]; point(..., yaw+pi/2, u) adds [cy*u, -sy*u].
  const hx = sy * half,
    hz = cy * half
  const tx = cy * kind.track,
    tz = -sy * kind.track
  const fl = road.asphalt(px + hx + tx, pz + hz + tz)
  const fr = road.asphalt(px + hx - tx, pz + hz - tz)
  const rl = road.asphalt(px - hx + tx, pz - hz + tz)
  const rr = road.asphalt(px - hx - tx, pz - hz - tz)
  const s = ring.station(q)
  return {
    p: [px, pz],
    y: (fl + fr + rl + rr) * 0.25 + 0.014,
    yaw,
    pitch: -Math.atan((fl + fr - rl - rr) / (2 * kind.wheelbase)),
    roll: Math.atan((fl + rl - fr - rr) / (4 * kind.track)),
    steer: clamp(wrap(frontYaw - yaw), -0.62, 0.62),
    ground: [fl, fr, rl, rr],
    s,
    side: ring.side[ring.index(q)],
    cover: smooth(-18, 4, tunnelDepth(s)),
  }
}

const historyRate = 5,
  historyLength = 47 * historyRate

// createRoadTraffic(view, atlas, world) adds the vehicles to view.scene.
// Call update once per rendered frame with the player's [x, z], game time in
// real seconds, the resort clock, the mode and, behind the wheel,
// { s, dir, offset, speed, yaw }. See reports/road.md for the game hooks.
export function createRoadTraffic(view, atlas, world, options = {}) {
  const { road } = world
  const model = trafficModel(road, options)
  const { ring, cars, order } = model
  const fleet = trafficFleet(view.scene, road, turnCentres(road), { ...options, grain: view.terrain.grain })
  const height = view.terrain.height
  // O(1) circular ring buffer for instant-replay history (zero .shift() overhead).
  const historySlots = Array.from({ length: historyLength }, () => ({
    time: 0,
    count: 0,
    state: new Float32Array(cars.length * 6),
  }))
  let histHead = 0,
    histLen = 0
  const livePool = Array.from({ length: cars.length }, () => ({
    c: null,
    q: 0,
    shift: 0,
    v: 0,
    a: 0,
    flash: 0,
  }))
  const liveRows = []
  const seesBuf = [0, 0]
  const showPlaceBuf = [0, 0]
  const obsPeopleBuf = []
  const selfHazard = { x: 0, z: 0, vx: 0, vz: 0 }
  const keepRightBuf = [0, 0]
  let last = null,
    spare = 0,
    driving = false,
    playback = false,
    drive = null,
    focus = [0, 0],
    walker = null
  let encounters = [],
    visible = [],
    closest = Infinity
  const separations = new Map()

  // A ridge hides a vehicle as surely as a kilometre does.
  function sees(p, q) {
    const a = ring.place(q, seesBuf)
    const d = Math.hypot(p[0] - a[0], p[1] - a[1])
    if (d > sight) return false
    const s = ring.station(q)
    if (tunnelDepth(s) > 40 && !(drive && tunnelDepth(drive.s) > -60)) return false
    if (d < 120) return true
    const eye = (drive ? road.asphalt(p[0], p[1]) : height(p[0], p[1])) + 5,
      top = road.asphalt(a[0], a[1]) + 3.5
    for (let i = 1; i < 18; i++) {
      const t = i / 18
      if (height(mix(p[0], a[0], t), mix(p[1], a[1], t)) > mix(eye, top, t) + 3) return false
    }
    return true
  }
  // More than 78 degrees off the lens axis, wider than any screen shows.
  const place = [0, 0]
  function behindCamera(q) {
    const { camera } = view
    if (!camera) return false
    const [x, z] = ring.place(q, place)
    const { x: i, y: j, z: k, w } = camera.quaternion
    const fx = -2 * (i * k + w * j),
      fz = -(1 - 2 * (i * i + j * j))
    const dx = x - camera.position.x,
      dz = z - camera.position.z
    const d = Math.hypot(dx, dz)
    return d > 5 && dx * fx + dz * fz < 0.2 * d * Math.hypot(fx, fz)
  }
  function begin(next, hour = 12) {
    const quiet = hour < 6 || hour >= 22 ? 1.9 : hour < 7.5 || hour >= 19.5 ? 1.35 : 1
    model.seed({ drive: next, quiet })
    histHead = 0
    histLen = 0
    spare = 0
    encounters = []
    closest = Infinity
    separations.clear()
  }
  function record(rows, time) {
    if (histLen) {
      const latest = historySlots[(histHead + histLen - 1) % historyLength]
      if (time - latest.time < 1 / historyRate) return
    }
    const writeIdx = histLen < historyLength ? (histHead + histLen++) % historyLength : histHead
    if (histLen === historyLength && writeIdx === histHead) histHead = (histHead + 1) % historyLength
    const slot = historySlots[writeIdx]
    slot.time = time
    slot.count = rows.length
    const state = slot.state
    for (let i = 0; i < rows.length; i++) {
      const r = rows[i]
      const o = i * 6
      state[o] = r.c.id
      state[o + 1] = r.q
      state[o + 2] = r.shift
      state[o + 3] = r.v
      state[o + 4] = r.a
      state[o + 5] = r.flash
    }
  }
  // Show a recorded moment without moving the live traffic.
  function recorded(time) {
    if (!histLen) return []
    let idx = 0
    for (let k = histLen - 1; k >= 0; k--) {
      if (historySlots[(histHead + k) % historyLength].time <= time) {
        idx = k
        break
      }
    }
    const a = historySlots[(histHead + idx) % historyLength]
    const b = idx + 1 < histLen ? historySlots[(histHead + idx + 1) % historyLength] : null
    const t = b ? clamp((time - a.time) / (b.time - a.time)) : 0
    const next = new Map()
    if (b) for (let k = 0, len = b.count * 6; k < len; k += 6) next.set(b.state[k], k)
    const rows = []
    for (let k = 0, len = a.count * 6; k < len; k += 6) {
      const c = cars[a.state[k]],
        j = next.get(c.id)
      const value = (n) => (j === undefined ? a.state[k + n] : mix(a.state[k + n], b.state[j + n], t))
      const q =
        j === undefined ? a.state[k + 1] : a.state[k + 1] + ring.ahead(a.state[k + 1], b.state[j + 1]) * t
      rows.push({ c, q, shift: value(2), v: value(3), a: value(4), flash: value(5) })
    }
    return rows
  }
  function live(stepDt = tick) {
    const t = spare / stepDt
    liveRows.length = order.length
    for (let i = 0; i < order.length; i++) {
      const c = order[i]
      const row = livePool[i]
      row.c = c
      row.q = mix(c.lastQ, c.q, t)
      row.shift = mix(c.lastShift, c.shift, t)
      row.v = mix(c.lastV, c.v, t)
      row.a = c.a
      row.flash = c.flash
      liveRows[i] = row
    }
    return liveRows
  }
  const playerBox = () => [focus[0], focus[1], drive.yaw, car.half, car.front, car.rear]
  function show(rows, p, time, observer = false) {
    visible.length = 0
    fleet.begin(time)
    const px = p[0],
      pz = p[1]
    if (
      px < ring.minX - sight ||
      px > ring.maxX + sight ||
      pz < ring.minZ - sight ||
      pz > ring.maxZ + sight
    ) {
      fleet.finish()
      return
    }
    const cam = !playback && !observer ? view.camera : null
    let useCull =
      cam &&
      (cam.position.x !== 0 || cam.position.y !== 0 || cam.position.z !== 0) &&
      Math.hypot(cam.position.x - px, cam.position.z - pz) < 40
    let cx = 0,
      cz = 0,
      fx = 0,
      fz = 0,
      behindThresh = -2
    if (useCull) {
      const { x: i, y: j, z: k, w } = cam.quaternion
      fx = -2 * (i * k + w * j)
      const fy = -2 * (j * k - w * i)
      fz = -(1 - 2 * (i * i + j * j))
      behindThresh = -(0.28 + Math.abs(fy) * 1.2)
      if (behindThresh <= -0.99) useCull = false
      else {
        cx = cam.position.x
        cz = cam.position.z
      }
    }
    for (let ri = 0; ri < rows.length; ri++) {
      const row = rows[ri]
      const { c, q, shift } = row
      ring.place(q, showPlaceBuf)
      const d = Math.hypot(showPlaceBuf[0] - px, showPlaceBuf[1] - pz)
      if (d > sight) continue
      // Frustum-cull distant vehicles (>65 m) strictly behind the active lens.
      if (useCull && d > 65 && (showPlaceBuf[0] - cx) * fx + (showPlaceBuf[1] - cz) * fz < d * behindThresh) continue
      const s = ring.station(q)
      // The mountain hides everything deep inside either bore.
      if (tunnelDepth(s) > 60 && d > 60 && !(drive && tunnelDepth(drive.s) > -120)) continue
      const pose = vehiclePose(ring, road, c.kind, q, shift)
      const braking = row.v < 0.25 ? 1 : smooth(0.4, 1.3, -row.a)
      const blink = pose.side === 0 ? 1 : 0
      const entry = {
        id: c.id,
        type: c.type,
        d,
        q,
        v: row.v,
        braking,
        flash: row.flash,
        pose,
        kind: c.kind,
        tint: c.tint,
        blink,
      }
      visible.push(entry)
      fleet.put(entry, time)
    }
    fleet.finish()
    visible.sort((a, b) => a.d - b.d)
  }
  function meet(time) {
    if (!drive) return
    const me = playerBox()
    for (const e of visible) {
      if (e.pose.side !== -drive.dir) continue
      const separation = (e.pose.s - drive.s) * drive.dir
      const before = separations.get(e.id)
      separations.set(e.id, separation)
      if (e.d < 14) {
        e.clearance = clearance(me, [...e.pose.p, e.pose.yaw, e.kind.half, e.kind.front, e.kind.rear])
        closest = Math.min(closest, e.clearance)
      }
      if (before > 0 && separation <= 0)
        encounters.push({
          id: e.id,
          type: e.type,
          time,
          s: drive.s,
          closing: e.v + drive.speed,
          clearance: e.clearance ?? null,
        })
    }
    if (encounters.length > 200) encounters.shift()
  }
  function update(p, time, clock, mode, next = null, people = []) {
    focus = [...p]
    const wheel = mode === 'drive' && next ? { ...next } : null
    if (last !== null && time < last - 1e-4) {
      // An instant replay is winding through the last 45 seconds.
      playback = true
      drive = null
      show(recorded(time), p, time)
      return
    }
    const elapsed = last === null ? 0 : time - last
    const cut = last === null || !!wheel !== driving || (wheel && drive && wheel.dir !== drive.dir)
    // Restarting the drive puts the player back near the start of the road.
    const jump = wheel && drive && Math.abs(wheel.s - drive.s) > 60 + wheel.speed * elapsed * 2
    playback = false
    driving = !!wheel
    drive = wheel
    if (cut || jump) begin(wheel, clock?.hour)
    obsPeopleBuf.length = 0
    if (!wheel && mode !== 'inside' && mode !== 'lift') {
      const moved = walker && elapsed > 0 && distance(p, walker) < 3 ? 1 / elapsed : 0
      selfHazard.x = p[0]
      selfHazard.z = p[1]
      selfHazard.vx = moved && (p[0] - walker[0]) * moved
      selfHazard.vz = moved && (p[1] - walker[1]) * moved
      obsPeopleBuf.push(selfHazard)
    }
    for (let pi = 0; pi < people.length; pi++) obsPeopleBuf.push(people[pi])
    if (wheel) walker = null
    else {
      if (!walker) walker = [p[0], p[1]]
      else {
        walker[0] = p[0]
        walker[1] = p[1]
      }
    }
    // Cabins and chairs pass over the road. Only boots and boards stop it.
    model.observe(wheel, obsPeopleBuf, (q) => !sees(p, q), behindCamera)
    // A suspended tab resumes where it stopped. When skiing >1.2 km from SP23,
    // step the off-screen road at 10 Hz with exact dt to preserve continuous flow.
    const farFromRoad =
      !wheel &&
      (p[0] < ring.minX - 1200 ||
        p[0] > ring.maxX + 1200 ||
        p[1] < ring.minZ - 1200 ||
        p[1] > ring.maxZ + 1200)
    const stepDt = farFromRoad ? 0.1 : tick
    spare += clamp(elapsed, 0, 0.5)
    last = time
    while (spare >= stepDt) {
      model.step(stepDt)
      spare -= stepDt
    }
    const rows = live(stepDt)
    record(rows, time)
    show(rows, p, time, mode === 'observer' || !!world?.traffic?.observer)
    meet(time)
  }

  // Ease the player back across the dashes ahead of an oncoming vehicle.
  // Called inside the drive step with the steered offset. Returns it
  // untouched on an empty road and anywhere in the right-hand lane.
  let held = Infinity
  function keepRight(offset, dt, now = drive) {
    let result = offset
    if (now && !playback) {
      // Holding the wheel over must not win against the correction.
      const from = Math.abs(offset - held) < 0.3 ? Math.min(offset, held) : offset
      for (const c of order) {
        const i = ring.index(c.q)
        if (ring.side[i] !== -now.dir) continue
        const reach = (ring.s[i] - now.s) * now.dir
        if (reach < -(c.kind.rear + car.rear + 1)) continue
        if (reach > Math.max(26, 2.6 * (now.speed + c.v))) continue
        // Both bodies cut across the lane where the road doubles back.
        const tight = ring.hairpins.some(([a, b]) => ring.s[i] > a && ring.s[i] < b) ? 1.25 : 0.5
        // Its line may swing towards the middle before the two cars meet.
        let allowed = Infinity
        for (let k = 0; k <= 4; k++) {
          const j = (i + Math.round((clamp(reach, 0, 48) * k) / 4)) % ring.n
          atInto(road, ring.s[j], keepRightBuf)
          const across = Math.hypot(ring.x[j] - keepRightBuf[0], ring.z[j] - keepRightBuf[1]) + c.shift
          allowed = Math.min(allowed, across - c.kind.half - car.half - tight)
        }
        if (offset <= allowed) continue
        // Finish moving over a few metres before the bumpers draw level. The
        // correction follows the distance covered, never a car at rest.
        const room = Math.max(1.5, reach - c.kind.front - car.front - 3)
        const needed = ((from - allowed) * (now.speed + c.v)) / room
        const rate = Math.min(Math.max(0.6 * Math.min(now.speed, 9), needed), 1.1 * now.speed)
        result = Math.min(result, Math.max(Math.min(allowed, from), from - rate * dt))
      }
    }
    return (held = result)
  }

  // Footprints for a walker's or rider's contacts, as [x, z, w, d, yaw].
  function boxes(p = focus, reach = 30) {
    if (playback) return []
    return visible
      .filter((e) => distance(e.pose.p, p) < reach)
      .map(({ kind, pose }) => {
        const middle = (kind.front - kind.rear) / 2
        const [x, z] = point(pose.p, pose.yaw, middle)
        return [x, z, 2 * kind.half, kind.front + kind.rear, pose.yaw]
      })
  }

  function status() {
    const describe = (e) => ({
      id: e.id,
      type: e.type,
      p: [...e.pose.p],
      y: e.pose.y,
      s: e.pose.s,
      lane: e.pose.side,
      yaw: e.pose.yaw,
      speed: e.v,
      distance: e.d,
      braking: e.braking,
      tunnel: e.pose.cover,
      flash: e.flash > 0,
    })
    const coming =
      drive && visible.filter((e) => e.pose.side === -drive.dir && (e.pose.s - drive.s) * drive.dir > 0)
    const next = coming?.sort((a, b) => (a.pose.s - b.pose.s) * drive.dir)[0]
    return {
      mode: playback ? 'replay' : driving ? 'drive' : 'ambient',
      active: order.length,
      pool: cars.length,
      visible: visible.length,
      vehicles: visible.slice(0, 24).map(describe),
      next: next && {
        ...describe(next),
        ahead: (next.pose.s - drive.s) * drive.dir,
        seconds: ((next.pose.s - drive.s) * drive.dir) / Math.max(1, next.v + drive.speed),
      },
      encounters: encounters.map((e) => ({ ...e })),
      closest: Number.isFinite(closest) ? closest : null,
      draws: fleet.draws(),
    }
  }
  return {
    update,
    status,
    boxes,
    keepRight,
    model,
    dispose: fleet.dispose,
  }
}
