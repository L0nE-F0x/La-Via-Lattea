import { clamp, mix } from './geometry.js'
import { occupant, place, seatOffset, smooth } from './lift-system.js'
import { fallLine, motion, rideStep } from './motion.js'
import { slideBox } from './contacts.js'

// Match the launch speed of a skier joining the independent piste traffic.
export const unloadSpeed = 2.26

const chairTime = (turn) => (turn ? 7 : 4.15)
const towTime = (l) => (l.carpet ? 2.2 : 0.83)
export function unloadTime(r, lane = 0) {
  // Tows carry one person per slot. Skiers peel off onto their own
  // continuous path while the rider needs room to stop and fasten up.
  if (r.l.surface) return lane ? towTime(r.l) : r.l.runout()
  return chairTime(sweep(r))
}

// Absolute snow height on the inbound side of the destination station.
// Keep the snow level under the bench, then blend into the actual slope.
const clearance = 0.09
export function unloadHeight(st, u, v) {
  const snow = st.ground(u, v)
  const deck = st.q.y - clearance
  return mix(Math.max(snow, deck), snow, smooth(0.6, -5.65, v))
}

// Travel along a straight, a circular arc, then its tangent. In the hall
// stay in the assigned seats' lanes until past the last pair of pillars.
function glide(start, distance, lead, radius, turn) {
  const length = Math.max(0, distance - lead)
  const arc = Math.min(length / radius, Math.abs(turn))
  const side = Math.sign(turn)
  const q = place(start, side * radius * (1 - Math.cos(arc)), distance - length + radius * Math.sin(arc))
  q.yaw += side * arc
  return place(q, 0, length - radius * arc)
}

function travel(ops, surface, age, duration = 0.65) {
  // Integrate a smooth change from belt, tow or bench speed to ski speed.
  const u = clamp(age / duration)
  const change = (surface ? ops.fast : ops.slow) - unloadSpeed
  return age * unloadSpeed + change * duration * (u - u ** 3 + u ** 4 / 2)
}

function chair(start, d, lane, turn, age) {
  if (!turn) return glide(start, d, 5.68, 4.5, lane * 0.58)
  // Concentric arcs keep each passenger in their own track. The skiers
  // fan out to either side, leaving room for the rider to stop between them.
  // A gentle push through the turn settles back to ski speed at handoff.
  return glide(start, d + 2.8 * smooth(0.6, 6.5, age), 5.68, 3.1 - lane * 1.24, turn + lane * 0.38)
}

// Preview the descent from the resting board, including the first
// gravity-driven turn. The actual game keeps full control of that turn.
function slideRoom(p, H, boxes) {
  const [x, z] = p
  const m = motion(fallLine(H, p).yaw)
  let distance = 0
  for (let i = 0; i < 120 && distance < 17; i++) {
    rideStep(m, 1 / 15, fallLine(H, p), 0, false, false)
    p[0] += m.vx / 15
    p[1] += m.vz / 15
    if (boxes.some((b) => slideBox(p, b, 1))) return distance
    distance = Math.hypot(p[0] - x, p[1] - z)
  }
  return Infinity
}

// Stay on the same tangent for a little longer if gravity would carry
// the board back through the end arch. Leave space for a short brake or
// for the full coast and never extend through a fixed object.
export function surfaceRunout(l, end, H, boxes) {
  const first = towTime(l)
  let best = first,
    room = -1
  for (let age = first; age <= 7; age += 0.5) {
    const q = path({ l }, end, 0, age)
    const p = (d) => {
      const { x, z } = place(q, -0.125, 0.172 + d)
      return [x, z]
    }
    if ([-0.8, 0, 0.7, 1.4].some((d) => boxes.some((b) => slideBox(p(d), b, 0.65)))) break
    const space = Math.min(slideRoom(p(0.4), H, boxes), slideRoom(p(1.15), H, boxes))
    if (space > room) {
      best = age
      room = space
    }
    if (space === Infinity) break
  }
  return best
}

// On some summits a straight departure would point the first downhill
// slide back into the turnaround or the opposite queue. Test the runout
// once per station in its own frame, including the loose boot's coast.
const sweeps = new WeakMap()
function sweep(r) {
  const st = r.l.stations[r.dir > 0 ? 1 : 0]
  if (sweeps.has(st)) return sweeps.get(st)
  const start = { x: -r.l.gauge - seatOffset(r, 0), z: r.l.ops.pickup, yaw: Math.PI }
  const boxes = st.blocks.map((b) => [...st.local(b), b[2], b[3], 0])
  let best = -1,
    heading = 0
  for (const angle of [0, Math.PI / 2, 1.04, 0.68, 2.1]) {
    const age = chairTime(angle)
    const q = chair(start, travel(r.l.ops, false, age), 0, angle, age)
    const { x, z } = place(q, -0.125, 0.172 + 1)
    const distance = slideRoom([x, z], st.ground, boxes)
    if (distance > best) {
      best = distance
      heading = angle
    }
    if (distance === Infinity) break
  }
  sweeps.set(st, heading)
  return heading
}

function path(r, end, lane, age) {
  const start = occupant(end, r, lane)
  const { surface, carpet, ops } = r.l
  // Slow the skiers earlier to keep their tips clear of the nursery fences.
  const d = travel(ops, surface, age, lane && surface && !carpet ? 0.28 : 0.65)
  if (!surface) return chair(start, d, lane, sweep(r), age)
  // Clear the end arch before peeling off the belt. Platter and bar
  // riders leave on the outside, away from the returning tow and post.
  // The skier behind takes a wider arc past the stopped snowboarder.
  if (carpet) return glide(start, d, 1.2, 3.35, lane ? -0.9 : 0.9)
  return lane ? glide(start, d, 0, 4.25, 0.46) : glide(start, d, 0, 1.45, 1.5)
}

export function unloadPose(r, end, lane, age, H) {
  const { x, z, yaw } = path(r, end, lane, Math.max(0, age))
  const st = !r.l.surface && r.l.stations[r.dir > 0 ? 1 : 0]
  const surface = (x, z) => (st ? unloadHeight(st, ...st.local([x, z])) : H(x, z))
  // Probe the length of the skis or board around the actual equipment
  // centre. The seat pivot is behind it, particularly on a pair of skis.
  const lateral = lane ? 0 : -0.125
  const forward = lane ? 0.47 : 0.172
  const sx = Math.sin(yaw)
  const sz = Math.cos(yaw)
  const height = (u, v) => surface(x + sz * u + sx * v, z - sx * u + sz * v)
  const reach = 0.72
  const back = height(lateral, forward - reach)
  const front = height(lateral, forward + reach)
  const pitch = Math.atan2(back - front, 2 * reach)
  const across = height(lateral + reach, forward) - height(lateral - reach, forward)
  const roll = Math.atan2(across * Math.cos(pitch), 2 * reach)
  const base = Math.max(height(lateral, forward), (back + front) / 2)
  const y = base + clearance + forward * Math.tan(pitch) - (lateral * across) / (2 * reach)
  // A covered belt is raised above the snow. Follow the terrain even
  // while taking up that small height difference at the end of the belt.
  const blend = smooth(0, 0.45, age)
  return {
    x,
    y: mix(st ? end.y : H(x, z) + end.y - H(end.x, end.z), y, blend),
    z,
    yaw,
    pitch: mix(st ? 0 : (end.pitch ?? pitch), pitch, blend),
    roll: roll * blend,
  }
}
