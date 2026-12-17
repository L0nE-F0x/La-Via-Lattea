import { faceUV, grainTile, relief } from './surface-detail.js'
import { kitPrint } from './equipment.js'
import { fitCrowdUnified } from './crowd-lod.js'
import * as T from 'three/webgpu'
import { attribute, cameraPosition, positionWorld } from 'three/tsl'
import { Batch, mix } from './geometry.js'
import { towPose, towTiming } from './lift-tow.js'
import { guestScale, person, createNearPartPool } from './people.js'
import { advanceGait } from './guest-gait.js'
import { outfits, trousers } from './snowgear.js'
import { crowdFabricColorNode, gradeCoat, gradePants } from './wardrobe.js'
import { equipWalker, packProxy, skiPair } from './travelling-gear.js'
import { distantHead } from './portraits.js'
import { unloadPose, unloadTime } from './unload.js'
import {
  isChair,
  slidesIn,
  alignGlide,
  approach,
  bootPosition,
  smooth,
  occupant,
  cabinPivot,
  cabinStand,
  leaveCabin,
  place,
  blendPose,
  queueAt,
  release,
} from './lift-system.js'

const walkingIn = (r) => r.l.tram || r.type === 'gondola'

// Seconds from the end of the ride until this lane is on its own feet.
export const exitTime = (r) => (slidesIn(r) ? unloadTime(r, -1) : 7.8)

// One passenger on their way off a carrier, up to that moment.
export function exitPose(r, end, lane, time, H) {
  const age = Math.min(time, exitTime(r))
  if (slidesIn(r)) return { q: unloadPose(r, end, lane, age, H), stand: 1 }
  if (r.type === 'gondola') {
    const { pose: q, stand, x } = leaveCabin(end, r, lane, age)
    q.y = mix(q.y, H(q.x, q.z) + 0.075, smooth(1.31, 3.71, x))
    return { q, stand }
  }
  const start = occupant(end, r, lane)
  const dt = Math.max(0, age - 0.85 * (lane + 1))
  const door = place(end, 1.58)
  door.yaw += Math.PI / 2
  const away = place(door, 0, Math.max(0, dt - 1.45) * 1.68)
  const q = blendPose(start, away, smooth(0.24, 1.45, dt))
  q.y = mix(q.y, H(q.x, q.z) + 0.075, smooth(0.56, 2.9, dt))
  return { q, stand: smooth(0, 0.68, dt) }
}

// Boots on the snow in the last frame of that motion.
export function landing(r, end, lane, H) {
  const { q } = exitPose(r, end, lane, Infinity, H)
  if (walkingIn(r)) return q
  const boots = bootPosition(q)
  // Keep the middle lane clear when a skier rejoins a trail
  // across the ramp, even for the next group off the lift.
  const stop = place(unloadPose(r, end, 0, unloadTime(r), H), -0.125, 1.17)
  boots.runout = [stop.x, stop.z]
  return boots
}

// Retain the same jacket, equipment and lane from the back of the queue
// all the way through unloading. Separate pools are purely a change in LOD.
function guest({ outfit, variant = 0 }, tram, skis, carrying) {
  if (carrying) {
    const g = person('walk', outfit, 'carry-ski', variant)
    equipWalker(g, 'ski', outfit, variant)
    return g
  }
  const g = person(tram ? 'walk' : 'seat', outfit, 'lift', variant)
  if (skis) skiPair(g.root, outfit, variant)
  return g
}
const COAT_PALETTE = outfits.map((hex) => gradeCoat(hex))
const PANTS_PALETTE = trousers.map((hex) => gradePants(hex))
const ACCENT_PALETTE = Array.from({ length: 8 }, (_, id) =>
  Array.from({ length: 3 }, (_, v) => new T.Color(kitPrint(id || 1, v)?.base ?? 0xdc3727)),
)
const neutralPantsColor = new T.Color(0.038, 0.038, 0.038)
const shellYokeColor = new T.Color(0.014, 0.031, 0.07)
const proxyOrb = new T.IcosahedronGeometry(1, 1)

function proxy(standing, skis, tram, carrying) {
  const b = new Batch(),
    zones = [],
    h = standing ? 0.95 : 0.61,
    upright = tram || carrying,
    z = standing && !upright ? 0.41 : 0
  const mark = (start, role, yZone = 0) => {
    const end = b.p.length / 3
    for (let i = start; i < end; i++) zones.push(role, yZone)
  }
  let s0 = b.p.length / 3
  b.add(proxyOrb, 0xffffff, 0, h + 0.25, z, 0.24, 0.36, 0.2)
  b.add(proxyOrb, shellYokeColor, 0, h + 0.4, z, 0.25, 0.1, 0.205)
  mark(s0, 0, 0)
  s0 = b.p.length / 3
  distantHead(b, 1, tram ? 'walk' : 'seat', h + 0.681, z + 0.05)
  mark(s0, 2, 0)
  for (const s of [-1, 1]) {
    const x = s * 0.151
    s0 = b.p.length / 3
    b.line(0xffffff, x * 1.3, h + 0.46, z, x * 1.9, h + 0.03, z + 0.18, 0.101, 0.078, 6)
    mark(s0, 0, 0)
    s0 = b.p.length / 3
    b.line(neutralPantsColor, x, h, z, x, h * 0.54, upright ? 0.09 : 0.395, 0.122, 0.1, 6)
    b.line(
      neutralPantsColor,
      x,
      h * 0.54,
      upright ? 0.09 : 0.395,
      x,
      0.04,
      upright ? 0 : 0.451,
      0.1,
      0.09,
      6,
    )
    mark(s0, 0, 1)
    if (skis) {
      s0 = b.p.length / 3
      b.box(0xffffff, x, 0.012, 0.46, 0.117, 0.046, 1.54)
      mark(s0, 1, 0)
    }
  }
  if (carrying) {
    s0 = b.p.length / 3
    packProxy(b, 'ski', 0xffffff)
    mark(s0, 1, 0)
  }
  const geometry = b.geom()
  geometry.setAttribute('partZone', new T.Float32BufferAttribute(zones, 2))
  return geometry
}

// Everyone is their own height on the snow. A chair is built for one size,
// so ease into it while sitting down, with the boots still on the skis.
const size = new T.Object3D(),
  seated = new T.Vector3(1, 1, 1)
function fit(node, outfit, stand) {
  guestScale(size, outfit)
  node.scale.copy(size.scale.lerp(seated, 1 - stand))
  node.translateZ(0.47 * (1 - size.scale.z))
}

export function guestTow(r, q, t) {
  if (!r.seats.length) return null
  guestScale(size, r.seats[0].outfit)
  return towPose(r, t, false, q.pitch, size.scale.clone())
}

export function passengers(scene, H, traffic = {}) {
  const material = new T.MeshLambertNodeMaterial({ transparent: true })
  material.colorNode = crowdFabricColorNode()
  relief(material, faceUV().mul(2.6), grainTile.weave, 0.54)
  material.opacityNode = attribute('visibility', 'float').mul(
    cameraPosition.distance(positionWorld).smoothstep(315, 400).oneMinus(),
  )
  const pool = new Map(),
    farBatches = new Map(),
    nearParts = createNearPartPool(scene, 48),
    temp = new T.Object3D()
  let observer
  const platform = (traffic.platform = [])
  const gait = new WeakMap()
  // Passengers who have been on screen keep their place. The named guests
  // in guest-journey.js may only reserve one that nobody has seen taken.
  const shown = (traffic.shown = new WeakSet())
  // Where each named guest was drawn in the last frame.
  const actors = (traffic.aboard = new Map())

  function farPool(standing, skis, tram, carrying) {
    const poseKey = tram ? 'walk' : carrying ? 'carry-ski' : (standing ? 'stand' : 'seat') + (skis ? '-ski' : '')
    let batch = farBatches.get(poseKey)
    if (!batch) {
      const cap = 512
      const geom = proxy(standing, skis, tram, carrying)
      geom.setAttribute('visibility', new T.InstancedBufferAttribute(new Float32Array(cap), 1).setUsage(T.DynamicDrawUsage))
      geom.setAttribute('coatColor', new T.InstancedBufferAttribute(new Float32Array(cap * 3), 3).setUsage(T.DynamicDrawUsage))
      geom.setAttribute('pantsColor', new T.InstancedBufferAttribute(new Float32Array(cap * 3), 3).setUsage(T.DynamicDrawUsage))
      geom.setAttribute('accentColor', new T.InstancedBufferAttribute(new Float32Array(cap * 3), 3).setUsage(T.DynamicDrawUsage))
      batch = new T.InstancedMesh(geom, material, cap)
      batch.instanceMatrix.setUsage(T.DynamicDrawUsage)
      fitCrowdUnified(
        batch,
        tram || carrying ? 'walk' : standing ? 'stand' : 'seat',
        true,
        carrying ? 'ski' : null,
        skis,
      )
      batch.frustumCulled = false
      batch.count = 0
      batch.visible = false
      scene?.add(batch)
      farBatches.set(poseKey, batch)
    }
    return batch
  }

  function show(q, r, g, t, stand, scan = 0, visibility = 1, carry) {
    if (!visibility) return
    const d = Math.hypot(q.x - observer[0], q.z - observer[1])
    if (d > 400) return
    shown.add(g)
    const { outfit, variant = 0 } = g,
      carrying = carry !== undefined,
      skis = !carrying && slidesIn(r)
    // At closing, match the departing walker to the standing boots.
    if (carrying && slidesIn(r)) q = place(q, 0, 0.47)
    // Cover the short stretch between the fence and the independent
    // piste traffic. Never block the snow underneath a passing chair.
    if (d < 10 && stand > 0.5 && (t < 0 || t >= r.l.ops.trip) && visibility > 0.5) {
      const boots = carrying || walkingIn(r) ? q : bootPosition(q)
      if (Math.abs(boots.y - H(boots.x, boots.z)) < 1.25)
        platform.push([boots.x, boots.z, skis ? 0.85 : 0.75])
    }
    // The distant cabins have opaque windows. Keep pedestrians visible
    // outside them, including the walk to and from each platform.
    if (d > 48 && !skis && t >= 0 && t < r.l.ops.trip) return
    const far = d > 32 || visibility < 1
    if (far) {
      const batch = farPool(stand > 0.5, skis, r.l.tram, carrying)
      const slot = batch.count
      if (slot >= batch.instanceMatrix.count) return
      temp.position.set(q.x, q.y, q.z)
      temp.rotation.set(q.pitch ?? 0, q.yaw, q.roll ?? 0, 'YXZ')
      if (r.type === 'gondola') cabinPivot(temp, stand > 0.5 ? 1 : 0)
      if (r.l.tram || carrying) guestScale(temp, outfit)
      else fit(temp, outfit, stand)
      temp.updateMatrix()
      if (g.journey) actors.set(g.journey, { batch, slot })
      const attrs = batch.geometry.attributes
      attrs.visibility.setX(slot, visibility)
      const coat = COAT_PALETTE[outfit]
      const pants = PANTS_PALETTE[outfit]
      const accent = ACCENT_PALETTE[outfit][variant % 3]
      attrs.coatColor.setXYZ(slot, coat.r, coat.g, coat.b)
      attrs.pantsColor.setXYZ(slot, pants.r, pants.g, pants.b)
      attrs.accentColor.setXYZ(slot, accent.r, accent.g, accent.b)
      batch.setMatrixAt(slot, temp.matrix)
      batch.count = slot + 1
      return
    }
    const key = r.type + outfit + (carrying ? '-pack' : '') + (variant ? ':' + variant : '')
    let group = pool.get(key)
    if (!group) {
      group = { near: [], used: 0 }
      pool.set(key, group)
    }
    if (group.near.length <= group.used) {
      const actor = guest(g, r.l.tram, skis, carrying)
      scene?.add(actor.root)
      group.near.push(actor)
    }
    const actor = group.near[group.used++]
    const { root, pose } = actor
    if (g.journey) actors.set(g.journey, { root })
    let phase = t * 2.8 + outfit,
      pace = 0
    // The queue advances in short bursts. Measure actual progress per
    // guest, so boots come to rest when a row waits for its turn.
    if (stand > 0 && (t < 0 || t >= r.l.ops.trip)) {
      let stride = gait.get(g)
      if (!stride || t < stride.t || t - stride.t >= 0.5) {
        stride = { step: stride?.step ?? outfit, pace: 0 }
        gait.set(g, stride)
      } else {
        advanceGait(stride, Math.hypot(q.x - stride.x, q.z - stride.z), t - stride.t, skis)
      }
      stride.x = q.x
      stride.z = q.z
      stride.t = t
      phase = stride.step
      pace = stride.pace
    }
    actor.carry?.(carry)
    root.visible = true
    root.position.set(q.x, q.y, q.z)
    root.rotation.set(carrying ? 0 : (q.pitch ?? 0), q.yaw, carrying ? 0 : (q.roll ?? 0), 'YXZ')
    if (r.type === 'gondola') cabinPivot(root, stand)
    if (!r.l.tram && !carrying) fit(root, outfit, stand)
    pose(
      0,
      phase,
      pace,
      0,
      0,
      0,
      t,
      true,
      carrying ? { pitch: q.pitch ?? 0, roll: 0 } : undefined,
      false,
      stand,
      scan,
      skis,
      0,
      0,
      1,
      !carrying && isChair(r.type)
        ? { chair: { t, exitAge: t - r.l.ops.trip, lane: g.lane } }
        : !carrying && r.l.surface && !r.l.carpet
          ? towTiming(r, t)
          : null,
    )
    if (r.type === 'gondola' && stand < 1) {
      // Both outside seats look to their left across the aisle. Let
      // each guest glance out of the windows on their own rhythm.
      const glance = smooth(0.21, 0.85, Math.sin(t * 0.62 + outfit * 2.83))
      actor.helmet.parent.rotation.y += (1 - stand) * mix(-0.41, 0.28, glance)
    }
    nearParts.submit(actor)
  }
  function begin(p) {
    observer = p
    // Settle who is on the lift before anyone is drawn this frame.
    traffic.journeys?.ride()
    actors.clear()
    platform.length = 0
    nearParts.begin()
    for (const group of pool.values()) group.used = 0
    for (const batch of farBatches.values()) batch.count = 0
  }
  const arrivals = new WeakMap(),
    waiting = new WeakMap(),
    landed = new WeakSet()
  // At closing time groups behind the reader turn and leave by the
  // entrance. Those already through still board their assigned carrier.
  function disperse(st, now) {
    const line = waiting.get(st)
    if (!line) return
    if (line.closed === undefined) {
      if (now <= line.time || now - line.time > 3) {
        waiting.delete(st)
        return
      }
      line.closed = now
      line.rows = line.rows.filter(({ r }) => r.at > now + release)
    }
    const age = now - line.closed
    let done = true
    for (const { r, g, start, visibility } of line.rows) {
      if (landed.has(g)) continue
      const skis = isChair(r.type) || r.l.surface
      const [, v] = st.local([start.x, start.z])
      const duration = 1.15 + Math.max(0, 19.5 + v) / 1.48
      const q = place(start, 0, -Math.max(0, Math.min(age, duration) - 1.15) * 1.48)
      q.yaw += Math.PI * smooth(0, 1.15, age)
      q.y = H(q.x, q.z) + 0.09
      if (age >= duration) {
        landed.add(g)
        traffic.arrival?.(g, walkingIn(r) ? q : place(q, 0, 0.47), skis, age - duration, skis)
      } else {
        show(q, r, g, r.l.ops.trip + age, 1, 0, visibility, skis ? 1 : undefined)
        done = false
      }
    }
    if (done) waiting.delete(st)
  }
  function lineUp(st, clock) {
    const { l, dir } = st,
      op = l.ops
    const { first, depth } = queueAt(st, clock.now, clock.hour)
    const rows = [],
      previous = waiting.get(st)
    const last = clock.open
      ? Math.max(first + depth, previous?.time <= clock.now ? previous.last : -Infinity)
      : first - 1
    if (clock.open) waiting.set(st, { rows, time: clock.now, last })
    else disperse(st, clock.now)
    for (let n = op.number(clock.now, dir) + 1; n <= last; n++) {
      const r = op.departure(n, dir, clock.hour),
        t = clock.now - r.at
      // Demand may change while a group is waiting. Preserve its original
      // arrival time so it will never slide backwards to a new queue tail.
      if (!arrivals.has(r)) arrivals.set(r, depth)
      const incoming = smooth(0, 1, (-t - release) / op.spacing - arrivals.get(r) + 1)
      for (const g of r.seats) {
        // A named guest walks in from the street and is never faded in.
        if (g.journey && !g.boarded) continue
        let q = approach(st, r, g.lane, t, g.journey ? 0 : incoming * 15)
        if (slidesIn(r)) alignGlide(st, q, t)
        if (g.journey) q = g.enter(q, clock.now)
        const scan = smooth(-1.22, -0.54, t + release) * (1 - smooth(0.02, 0.55, t + release))
        const stand = r.type === 'gondola' ? cabinStand(t, g.lane) : 1
        const visibility = g.journey ? 1 : smooth(1, 0.83, incoming)
        if (clock.open && t < -release && visibility > 0 && !g.journey)
          rows.push({ start: q, r, g, visibility })
        show(q, r, g, t, stand, scan, visibility, g.carry)
      }
    }
  }
  function onBoard(r, q, t) {
    if (t >= r.l.ops.trip) return
    const stand =
      r.l.surface || r.l.tram
        ? 1
        : isChair(r.type)
          ? 1 - smooth(0, 0.64, t) + smooth(-0.66, 0, t - r.l.ops.trip)
          : 0
    // Both passengers and equipment follow the suspended seat. Preserve
    // the terrain angle on a belt and keep enclosed cabin floors level.
    if (!r.l.surface) q = { ...q, pitch: q.swing ?? 0 }
    for (const g of r.seats) {
      if (g.journey && !g.boarded) continue
      const pose = r.l.carpet ? unloadPose(r, q, g.lane, 0, H) : occupant(q, r, g.lane)
      show(pose, r, g, t, stand, 0, 1, g.carry)
    }
  }
  function unload(r, end, t) {
    if (t < 0) return
    const last = exitTime(r)
    for (const g of r.seats) {
      if (landed.has(g) || (g.journey && !g.boarded)) continue
      if (traffic.arrival && t >= last) {
        // A named guest has already left the carrier in ride().
        landed.add(g)
        traffic.arrival(g, landing(r, end, g.lane, H), slidesIn(r), t - last)
        continue
      }
      const { q, stand } = exitPose(r, end, g.lane, t, H)
      show(q, r, g, r.l.ops.trip + t, stand, 0, 1, g.carry)
    }
  }
  // A replay redraws the lifts as they stood when it was opened. Take a
  // named guest off their chair while the tape has them on the piste.
  traffic.conceal = (journey) => {
    const actor = actors.get(journey)
    if (!actor) return false
    if (actor.root) actor.root.visible = false
    else {
      const vis = actor.batch.geometry.attributes.visibility
      vis.setX(actor.slot, 0)
      vis.clearUpdateRanges()
      vis.addUpdateRange(actor.slot, 1)
      vis.needsUpdate = true
    }
    return true
  }
  function finish() {
    nearParts.finish()
    for (const { near, used } of pool.values()) {
      for (let i = used; i < near.length; i++) near[i].root.visible = false
    }
    for (const far of farBatches.values()) {
      far.visible = far.count > 0
      if (far.visible) {
        const n = far.count
        far.instanceMatrix.clearUpdateRanges()
        far.instanceMatrix.addUpdateRange(0, n * 16)
        far.instanceMatrix.needsUpdate = true
        const attrs = far.geometry.attributes
        attrs.visibility.clearUpdateRanges()
        attrs.visibility.addUpdateRange(0, n)
        attrs.visibility.needsUpdate = true
        for (const name of ['coatColor', 'pantsColor', 'accentColor']) {
          const a = attrs[name]
          a.clearUpdateRanges()
          a.addUpdateRange(0, n * 3)
          a.needsUpdate = true
        }
      }
    }
  }
  return { begin, lineUp, onBoard, unload, finish }
}
