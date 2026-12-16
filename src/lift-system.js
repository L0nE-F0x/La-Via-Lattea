import { clamp, mix } from './geometry.js'
import { point, bearing, wrap } from './routes.js'
import { demand, OPEN } from './resort.js'

export const release = 8.4,
  gateV = -5.65,
  gap = 2.28,
  trackV = 1.5
const halfPi = Math.PI / 2
const mod = (n, m) => ((n % m) + m) % m
export function smooth(a, b, x) {
  const t = clamp((x - a) / (b - a))
  return t * t * (3 - 2 * t)
}
export const isChair = (type) => type === 'chair_lift' || type === 'six'
export const slidesIn = (r) => isChair(r.type) || !!r.l.surface

// Step response of a lightly damped hanging bench. Evaluating at trip
// time keeps the same motion through skips and changes of detail level.
function settle(t) {
  if (t <= 0) return 0
  if (t >= 11) return 1
  return 1 - Math.exp(-0.68 * t) * (Math.cos(1.7 * t) + 0.4 * Math.sin(1.7 * t))
}

// A carrier is identified by its departure index on the closed rope. A
// dispatch keeps its passengers through the approach, trip and unloading.
export function schedule(l, index) {
  const slow = l.surface ? 2 : 1.12
  const fast = l.carpet ? 2 : l.surface ? 3.4 : l.tram ? 8 : l.type === 'gondola' ? 6 : 5.35
  const pickup = l.surface || l.tram ? 0 : Math.min(trackV, l.len / 6)
  const path = l.len - 2 * pickup
  const lead = Math.min(path / 6, l.surface ? 0 : l.tram ? 1 : 3.3)
  const ramp = Math.min(path / 4, l.surface ? 0 : 10)
  const a = lead / slow,
    b = (2 * ramp) / (slow + fast)
  const trip = 2 * (a + b) + (path - 2 * (lead + ramp)) / fast
  const dwell = /gondola|mixed/.test(l.type) ? 5.6 : 0
  const turn = l.tram ? 15 : l.carpet ? 0 : 2 * dwell + (Math.PI * l.gauge + 2 * pickup) / slow
  const half = trip + turn
  const slots = l.tram ? 1 : Math.max(1, Math.floor(half / (l.type === 'gondola' ? 15 : 12)))
  const spacing = l.tram ? 2 * half : half / slots
  function along(t) {
    if (t <= a) return t * slow
    if (t < a + b) return lead + (t - a) * (slow + ((t - a) * (fast - slow)) / (2 * b))
    return lead + ramp + (t - a - b) * fast
  }
  function swing(t, roller) {
    // Equal and opposite acceleration pulses as the chair leaves its
    // guide and slows for the next one. Let the guide take out the sway.
    const remaining = trip - t
    if (t <= a || remaining <= 2.1) return 0
    const launch = settle(t - a) - settle(t - a - b)
    const brake = settle(a + b - remaining) - settle(a - remaining)
    const bump = roller < 4 ? 0.012 * Math.sin(roller * halfPi) * smooth(4, 0, roller) : 0
    return (0.043 * (launch - brake) + bump) * smooth(2.1, 3.8, remaining)
  }
  const range = (t) =>
    t < 0
      ? pickup
      : t < trip / 2
        ? pickup + along(t)
        : t <= trip
          ? l.len - pickup - along(trip - t)
          : l.len - pickup
  const offset = ((index % 7) * spacing) / 7
  const manifest = new Map()
  let firstDeparture = -Infinity,
    service = null,
    epoch = 0
  function reset(clock) {
    service = clock
    epoch++
    manifest.clear()
    firstDeparture = clock.open ? clock.now - (clock.hour - OPEN) * 3600 + release : Infinity
  }
  function close(now) {
    // Finish loading groups that have passed the reader. Cancel later
    // reservations, including those cached for rendering the queue.
    for (const [key, r] of manifest) if (r.at > now + release) manifest.delete(key)
  }
  // A reservation lasts until closing time or the next change of service.
  const holds = (r) => manifest.get(2 * r.seq + (r.dir < 0 ? 1 : 0)) === r
  const start = (seq, dir) => seq * spacing + (dir < 0 ? half : 0) - offset
  const number = (time, dir) => Math.floor((time + offset - (dir < 0 ? half : 0)) / spacing)
  const count = (hour, dir) =>
    l.tram || dir < 0 ? 1 : Math.max(1, Math.min(l.surface ? 3 : 5, demand(hour)))
  function departure(seq, dir, hour) {
    const key = 2 * seq + (dir < 0 ? 1 : 0)
    if (manifest.has(key)) return manifest.get(key)
    const serial = mod(seq, slots * 2)
    const type = l.citRoc ? 'six' : l.type === 'mixed_lift' ? (serial % 2 ? 'six' : 'gondola') : l.type
    const level = demand(hour)
    const seats = []
    const seed = Math.abs(37 * seq + index * 17 + (dir < 0 ? 3 : 0))
    const guests = l.surface ? dir > 0 && seq % 2 === 0 : dir > 0 || seed % 4 === 0
    if (level && guests && start(seq, dir) >= firstDeparture) {
      const size = level === 1 || l.surface ? 1 : 2
      for (let i = 0; i < size; i++) {
        const lane = [-1, 1][i]
        seats.push({ lane, outfit: 1 + ((seed + i * 3) % 7) })
      }
    }
    const r = { l, seq, dir, type, serial, at: start(seq, dir), seats }
    manifest.set(key, r)
    // Keep at least two complete rotations and both platform queues.
    if (manifest.size > slots * 10 + 50) manifest.delete(manifest.keys().next().value)
    return r
  }
  return {
    get clock() {
      return service
    },
    get epoch() {
      return epoch
    },
    reset,
    close,
    holds,
    slow,
    fast,
    dwell,
    pickup,
    trip,
    turn,
    half,
    slots,
    spacing,
    range,
    swing,
    number,
    start,
    departure,
    count,
    manifest,
  }
}

export function carrierAt(r, t, cable) {
  const { l, dir } = r,
    op = l.ops
  const s = op.range(t)
  if (t <= op.trip || l.tram || l.carpet) {
    const along = dir > 0 ? s : l.len - s
    const q = cable(l, along, dir)
    q.s = along
    if (isChair(r.type)) {
      // Rotate the whole suspended assembly around the rope. Keep its
      // pitch separate from the pitch of the grip over the sheaves.
      q.swing = op.swing(t, q.roller)
      if (q.swing) {
        const shift = -l.drop * Math.sin(q.swing)
        q.x += shift * Math.sin(q.yaw)
        q.z += shift * Math.cos(q.yaw)
        q.y += l.drop * (1 - Math.cos(q.swing))
      }
    }
    return q
  }
  const dwell = r.type === 'six' ? 0 : op.dwell
  if (t <= op.trip + dwell) return cable(l, dir > 0 ? l.len - op.pickup : op.pickup, dir)
  if (t >= op.half - dwell) return cable(l, dir > 0 ? l.len - op.pickup : op.pickup, -dir)
  const d = ((t - op.trip - dwell) * op.slow * (op.turn - 2 * op.dwell)) / (op.turn - 2 * dwell)
  if (d < op.pickup) return cable(l, dir > 0 ? l.len - op.pickup + d : op.pickup - d, dir)
  if (d > op.pickup + Math.PI * l.gauge) {
    const back = d - op.pickup - Math.PI * l.gauge
    return cable(l, dir > 0 ? l.len - back : back, -dir)
  }
  const node = dir > 0 ? l.poles.at(-1) : l.poles[0]
  const yaw = node.yaw + (dir < 0 ? Math.PI : 0) - (d - op.pickup) / l.gauge
  const [x, z] = point(node.p, yaw + halfPi, l.gauge)
  // On a surface tow the stick extends to follow the snow. Blend
  // between the two snow heights across the return pulley as well.
  const y = l.surface
    ? mix(cable(l, node.s, dir).y, cable(l, node.s, -dir).y, d / (Math.PI * l.gauge))
    : node.h - l.drop
  return { x, z, y, h: node.h, yaw }
}

export function platformFor(l, dir, H, cable) {
  const top = dir < 0,
    node = top ? l.poles?.at(-1) : l.poles?.[0]
  const center = top ? l.p.at(-1) : l.p[0]
  const yaw = (node?.yaw ?? bearing(l.p[0], l.p.at(-1))) + (top ? Math.PI : 0)
  const c = Math.cos(yaw),
    s = Math.sin(yaw)
  const world = (x, z) => [center[0] + x * c + z * s, center[1] - x * s + z * c]
  const local = ([X, Z]) => [
    (X - center[0]) * c - (Z - center[1]) * s,
    (X - center[0]) * s + (Z - center[1]) * c,
  ]
  const box = (x, z, w, d) => [...world(x, z), w, d, yaw]
  const rail = l.surface ? 4.6 : l.tram ? 6.2 : 7.65
  const q = cable(l, top ? l.len - l.ops.pickup : l.ops.pickup, dir)
  const ground = (u, v) => H(...world(u, v))
  // On a cross slope the far end of the reader can be several metres
  // below the seat. Start the climb back in the fenced queue, and let
  // snow above the loading deck carry the rider down to the level lane.
  const foot = Math.min(ground(rail - 1.9, -4), ground(rail + 1.9, -4))
  const rampStart = -clamp(5.8 * (q.y - foot), 4.55, 16.3)
  const height = (u, v) => {
    const snow = ground(u, v) + 0.09
    if (l.surface) return snow
    return mix(snow, Math.max(snow, q.y), smooth(rampStart, 0.2, v))
  }
  const header = Math.max(height(rail - 2, gateV), height(rail + 2, gateV), height(rail, -2.4) - 0.69) + 2.44
  const gate = world(rail, gateV)
  const entrance = world(rail, -17.8)
  const lane = world(rail, -11)
  const blocks = []
  // Ski traffic cannot enter the turnaround from the side, or cross a
  // low moving cable. The fenced lane takes over only after scanning.
  if (!l.surface) {
    const w = l.tram ? 3.7 : 5.34
    blocks.push(box(0, 0.3, w * 2, 10.8))
    for (const k of l.tram ? [1] : [-1, 1]) {
      let v = 5.7
      for (; v < Math.min(58, l.len / 2); v += 1) {
        const sample = cable(l, top ? l.len - v : v, dir * k)
        if (sample.y - H(sample.x, sample.z) > 2.4) break
      }
      if (v > 5.7) blocks.push(box(k * l.gauge, (v + 5.7) / 2, l.tram ? 3.9 : 3.95, v - 5.7))
    }
  }
  const apron = box(rail, -0.89, 4.12, 8.25)
  blocks.push(apron, box(rail, -10.67, 4.17, 11.38))
  return {
    apron,
    ground,
    l,
    dir,
    yaw,
    world,
    local,
    box,
    center,
    rail,
    header,
    rampStart,
    gate,
    entrance,
    lane,
    height,
    q,
    blocks,
  }
}

export function queueAt(st, now, hour) {
  const { l, dir } = st,
    op = l.ops
  const first = op.number(now + release, dir) + 1
  const depth = op.count(hour, dir)
  // Allow time to shuffle up from the entrance, tap the card and
  // clear the gate. Single-person tows interleave unoccupied slots.
  let last = Math.max(first + depth - 1, op.number(now + release + 9.2, dir) + 1)
  if (l.surface && last % 2 === 0) last++
  const at = op.start(last, dir)
  return { first, depth, last, at, tail: st.world(st.rail, gateV - gap * (depth - 1) - 1.95), wait: at - now }
}
export function queueDistance(st, p) {
  const [x, z] = st.local(p)
  return Math.hypot(x - st.rail, z - clamp(z, -18, gateV - 0.3))
}
export function waitPosition(st, remaining) {
  const period = st.l.ops.spacing
  const ahead = Math.max(0, remaining - release) / period
  return gateV - gap * (Math.floor(ahead) + smooth(period - 2.35, period, mod(ahead, 1) * period))
}
export function place(q, x, z = 0) {
  const [X, Z] = point(point([q.x, q.z], q.yaw + halfPi, x), q.yaw, z)
  return { ...q, x: X, z: Z }
}
export function seatOffset(r, lane) {
  if (r.type === 'gondola') return lane * 0.64
  if (r.l.surface) return 0
  if (r.type === 'six') return [-0.93, 0.31, 1.55][lane + 1]
  if (isChair(r.type)) return lane * 1.24
  if (r.l.tram) return [-0.94, 0, 0.94][lane + 1]
  return lane * 0.61
}
// Board from the right. The first guest takes the far seat looking back
// down the line. The rider and last guest face forward on the other bench.
export function occupant(q, r, lane) {
  if (r.type === 'gondola') {
    const back = lane < 0
    const pose = place(q, seatOffset(r, lane), back ? 0.754 : -0.754)
    return { ...pose, yaw: q.yaw + (back ? Math.PI : 0), y: q.y + 0.025 }
  }
  if (r.l.tram) {
    const pose = place(q, lane * 0.94, lane * 1.4)
    return { ...pose, yaw: q.yaw - lane * 1.25, y: q.y + 0.025 }
  }
  return place(q, seatOffset(r, lane))
}

// Standing ski boots are 47 cm ahead of the chair pivot. Rotate that
// offset with the ramp so collision and piste traffic meet the actual skis.
export function bootPosition(q) {
  const pitch = q.pitch ?? 0
  const feet = place(q, 0, 0.47 * Math.cos(pitch))
  feet.y -= 0.47 * Math.sin(pitch)
  return feet
}

// The walking rig is centred at the feet. The seated rig is centred at
// the cushion, with both boots 47 cm ahead. Keep those boots planted
// through the rig change and the final bend at the knees.
export function cabinPivot(root, stand) {
  if (stand) root.translateZ(-0.47 * stand)
}

export function cabinStand(t, lane) {
  return lane < 0
    ? 1 - smooth(-2.29, -1.44, t)
    : lane > 0
      ? 1 - smooth(-0.88, -0.08, t)
      : 1 - smooth(-1.35, -0.23, t)
}

function cabinAisle(q, r, lane, walk, turn, stand) {
  const seat = occupant(q, r, lane)
  const target = place(seat, 0, 0.47 * stand)
  // Step sideways into the row only after reaching the seat's column.
  return blendPose(walk, target, turn)
}

export function leaveCabin(q, r, lane, age) {
  // Let the guest by the door clear the aisle first.
  const t = age - (lane < 0 ? 0.79 : 0)
  const stand = smooth(0.07, 0.76, t)
  const stride = Math.max(0, t - 0.83)
  const x = seatOffset(r, lane) + 1.68 * stride
  const along = place(q, x)
  along.yaw += halfPi
  along.y += 0.025
  return { pose: cabinAisle(q, r, lane, along, 1 - smooth(0.65, 1.11, t), stand), stand, x }
}

export function blendPose(a, b, f) {
  return {
    x: mix(a.x, b.x, f),
    y: mix(a.y, b.y, f),
    z: mix(a.z, b.z, f),
    yaw: a.yaw + wrap(b.yaw - a.yaw) * f,
  }
}
// Sample the snow in the direction of the skis, including the curved
// approach. The boarding apron flattens out at the carrier floor.
export function alignGlide(st, q, t) {
  const blend = smooth(-2, -3.3, t)
  if (!blend) return q
  const height = (x, z) => {
    const probe = place(q, x, z)
    return st.height(...st.local([probe.x, probe.z]))
  }
  const back = height(0, -0.52)
  const front = height(0, 1.19)
  const pitch = Math.atan2(back - front, 1.71)
  const roll = Math.atan2(height(0.33, 0.34) - height(-0.33, 0.34), 0.66)
  q.pitch = clamp(pitch, -0.54, 0.54) * blend
  q.roll = clamp(roll, -0.38, 0.38) * blend
  // At the foot of the ramp the tips touch first. Lift the middle
  // only as far as the rigid board needs to bridge the hollow.
  q.y += Math.max(0, mix(back, front, 0.52 / 1.71) - q.y) * blend
  return q
}
// A group shuffles forwards one row at a time. The gate releases them
// after the previous carrier clears. They follow a curved path to the
// line, face uphill, and flex as the next bench meets the backs of the legs.
export function approach(st, r, lane, t, extra = 0) {
  const u0 = st.rail + lane * 1.23
  // Mixed terminals share one reader between the standing chair rig
  // (feet 47 cm ahead of its pivot) and the player walking to a cabin.
  const cabinOffset = r.type === 'gondola' && (lane || st.l.type === 'mixed_lift') ? 0.47 : 0
  const z0 = waitPosition(st, -t) - extra + cabinOffset
  const walk = smooth(-release, -4.95, t)
  const cabin = r.l.tram || r.type === 'gondola'
  const across = smooth(-6.4, cabin ? -4 : -2.54, t)
  const u = mix(u0, st.l.gauge + (cabin ? 2.08 + 0.65 * (lane + 1) : seatOffset(r, lane)), across)
  // Stagger the outer lanes through the bend. Ski tips and the rider's
  // loose boot need room side by side before lining up at the bench.
  const stagger = isChair(r.type) ? 0.34 * lane * Math.sin(Math.PI * across) : 0
  const v = mix(mix(z0, -0.35, walk), st.l.ops.pickup, across) + stagger
  const [x, z] = st.world(u, v)
  const turn = -(cabin ? halfPi : 1.18) * smooth(-6.45, -4.69, t) * (cabin ? 1 : 1 - smooth(-4.06, -2.72, t))
  const q = { x, z, y: st.height(u, v), yaw: st.yaw + turn }
  if (!cabin) return blendPose(q, occupant(st.q, r, lane), smooth(-2, -1, t))
  if (r.type === 'gondola') {
    const start = -4.01 + 0.78 * lane
    if (t <= start) return q
    const end = lane < 0 ? -2.42 : lane > 0 ? -0.96 : -1.56
    const aisle = place(st.q, seatOffset(r, lane))
    aisle.yaw -= halfPi
    aisle.y += 0.025
    const crossing = blendPose(q, aisle, smooth(start, end, t))
    return cabinAisle(st.q, r, lane, crossing, smooth(end - 0.46, end + 0.18, t), cabinStand(t, lane))
  }
  const door = place(st.q, 1.58)
  door.yaw -= halfPi
  const dt = t - 0.83 * lane
  return blendPose(
    blendPose(q, door, smooth(-4, -2.92, dt)),
    occupant(st.q, r, lane),
    smooth(-2.92, -1.1, dt),
  )
}
