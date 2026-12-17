import { faceUV, grainTile, relief } from './surface-detail.js'
import { kitPrint } from './equipment.js'
import { fitCrowdUnified } from './crowd-lod.js'
import * as T from 'three/webgpu'
import { cameraPosition, positionWorld } from 'three/tsl'
import { Batch, V, clamp } from './geometry.js'
import { person, guestScale, createNearPartPool } from './people.js'
import { outfits, trousers } from './snowgear.js'
import { crowdFabricColorNode, gradeCoat, gradePants } from './wardrobe.js'
import { distantHead } from './portraits.js'
import { equipWalker, packProxy } from './travelling-gear.js'
import { distance, nearRoutes } from './routes.js'
import { demand } from './resort.js'
import { residents } from './residents.js'
import {
  obstacleIndex,
  afterLift,
  course,
  footing,
  sampleJourney,
  settle,
  tilt,
  touchdown,
} from './slope-traffic.js'
import { advanceCourse, applyImpact, delayJourney, publishBody } from './guest-contacts.js'
import { recoverGuest } from './guest-fall.js'
import { guestJourneys } from './guest-journey.js'

// Precomputed linear palette tables for zero-allocation per-instance tinting.
const COAT_PALETTE = outfits.map((hex) => gradeCoat(hex))
const PANTS_PALETTE = trousers.map((hex) => gradePants(hex))
const ACCENT_PALETTE = Array.from({ length: 8 }, (_, id) =>
  Array.from({ length: 3 }, (_, v) => new T.Color(kitPrint(id || 1, v)?.base ?? 0xdc3727)),
)
const neutralPantsColor = new T.Color(0.038, 0.038, 0.038)
const shellYokeColor = new T.Color(0.014, 0.031, 0.07)

// Unify distant people into <=5 pose-based InstancedMeshes shaded via
// per-instance coatColor/pantsColor/accentColor attributes.
const unifiedColor = crowdFabricColorNode()
const farMaterial = new T.MeshLambertNodeMaterial({ transparent: true })
farMaterial.colorNode = unifiedColor
relief(farMaterial, faceUV().mul(2.6), grainTile.weave, 0.54)
farMaterial.opacityNode = cameraPosition.distance(positionWorld).smoothstep(315, 410).oneMinus()
const walkerMaterial = new T.MeshLambertNodeMaterial({ transparent: true })
walkerMaterial.colorNode = unifiedColor
relief(walkerMaterial, faceUV().mul(2.6), grainTile.weave, 0.54)
walkerMaterial.opacityNode = cameraPosition.distance(positionWorld).smoothstep(99, 149).oneMinus()
const orb = new T.IcosahedronGeometry(1, 1)

function silhouette(kind, carry) {
  const b = new Batch()
  const zones = []
  const mark = (start, role, yZone = 0) => {
    const end = b.p.length / 3
    for (let i = start; i < end; i++) zones.push(role, yZone)
  }
  const walk = kind === 'walk',
    board = kind === 'board',
    h = walk ? 0.934 : 0.765
  const z = walk ? 0 : 0.135
  let s0 = b.p.length / 3
  b.add(
    orb,
    0xffffff,
    0,
    h + 0.286,
    z,
    0.239,
    0.37,
    0.231,
    new T.Quaternion().setFromAxisAngle(V(1, 0, 0), walk ? 0 : 0.279),
  )
  b.add(orb, shellYokeColor, 0, h + 0.402, z, 0.255, 0.1, 0.213)
  mark(s0, 0, 0)
  if (carry) {
    s0 = b.p.length / 3
    packProxy(b, carry, 0xffffff)
    mark(s0, 1, 0)
  }
  s0 = b.p.length / 3
  distantHead(b, 1, carry || kind, h + (walk ? 0.683 : 0.615), z * 1.82)
  mark(s0, 2, 0)
  if (board) {
    s0 = b.p.length / 3
    b.box(0xffffff, 0, 0.019, 0, 0.273, 0.061, 1.58)
    mark(s0, 1, 0)
  }
  for (const side of [-1, 1]) {
    const x = side * 0.128
    s0 = b.p.length / 3
    b.line(0xffffff, x * 1.5, h + 0.459, z, x * 2.73, h + 0.051, z + 0.132, 0.103, 0.079, 6)
    mark(s0, 0, 0)
    const kneeZ = board ? side * 0.216 : 0.122
    s0 = b.p.length / 3
    b.line(neutralPantsColor, x, h, 0, x, h * 0.52, kneeZ, 0.129, 0.102, 6)
    b.line(neutralPantsColor, x, h * 0.52, kneeZ, board ? 0 : x, 0.04, board ? side * 0.293 : 0, 0.108, 0.082, 6)
    mark(s0, 0, 1)
    if (kind === 'ski') {
      s0 = b.p.length / 3
      b.box(0xffffff, x, 0, 0, 0.113, 0.043, 1.596)
      mark(s0, 1, 0)
      s0 = b.p.length / 3
      b.line(0x435260, x * 2.73, h + 0.051, z + 0.132, x * 3, 0.041, -0.514, 0.016, 0.016, 4)
      mark(s0, 2, 0)
    }
  }
  const geometry = b.geom()
  geometry.setAttribute('partZone', new T.Float32BufferAttribute(zones, 2))
  return geometry
}

function performers(scene, H, prefs, snow) {
  const actorPools = new Map(),
    farBatches = new Map(),
    nearParts = createNearPartPool(scene, 64),
    temp = new T.Object3D()
  const _footing = { pitch: 0, roll: 0 }

  function farPool(g, carry) {
    const poseKey = carry ? 'carry-' + carry : g.kind
    let far = farBatches.get(poseKey)
    if (!far) {
      const cap = 512
      const material = poseKey === 'walk' ? walkerMaterial : farMaterial
      const geom = silhouette(carry ? 'walk' : g.kind, carry)
      geom.setAttribute('coatColor', new T.InstancedBufferAttribute(new Float32Array(cap * 3), 3).setUsage(T.DynamicDrawUsage))
      geom.setAttribute('pantsColor', new T.InstancedBufferAttribute(new Float32Array(cap * 3), 3).setUsage(T.DynamicDrawUsage))
      geom.setAttribute('accentColor', new T.InstancedBufferAttribute(new Float32Array(cap * 3), 3).setUsage(T.DynamicDrawUsage))
      far = new T.InstancedMesh(geom, material, cap)
      far.instanceMatrix.setUsage(T.DynamicDrawUsage)
      far.count = 0
      far.visible = false
      fitCrowdUnified(far, carry ? 'walk' : g.kind, poseKey !== 'walk', carry, !carry && g.kind === 'ski')
      far.frustumCulled = false
      scene.add(far)
      farBatches.set(poseKey, far)
    }
    return far
  }

  function collection(g, carry) {
    const key = (carry ? 'carry-' + carry : g.kind) + g.outfit + ':' + (g.variant ?? 0)
    let group = actorPools.get(key)
    if (!group) {
      group = { models: [], used: 0 }
      actorPools.set(key, group)
    }
    return group
  }
  function add(group, g, carry) {
    const actor = person(carry ? 'walk' : g.kind, g.outfit, carry ? 'carry-' + carry : '', g.variant)
    if (carry) equipWalker(actor, carry, g.outfit, g.variant)
    actor.root.visible = false
    scene.add(actor.root)
    group.models.push(actor)
  }
  for (let outfit = 1; outfit <= 7; outfit++) {
    for (const kind of ['walk', 'ski', 'board']) {
      const g = { kind, outfit }
      add(collection(g), g)
    }
  }
  // Pre-warm the 3 base distant pose meshes so guests.glb bakes early.
  farPool({ kind: 'walk' }, null)
  farPool({ kind: 'ski' }, null)
  farPool({ kind: 'board' }, null)

  return function render(visitors, locals, t, camPos = null, camFwd = null) {
    for (const group of actorPools.values()) group.used = 0
    for (const far of farBatches.values()) far.count = 0
    nearParts.begin()
    // Hysteresis keeps neighbours from trading levels of detail each frame.
    visitors.sort((a, b) => a.priority - b.priority)
    const budget = prefs.quality === 'Performance' ? 11 : 18
    let used = 0,
      created = 0
    const behindThresh = camPos !== null && camFwd !== null ? -(0.28 + Math.abs(camFwd.y) * 1.2) : -2
    const cull = behindThresh > -0.99
    const cx = cull ? camPos.x : 0,
      cz = cull ? camPos.z : 0,
      fx = cull ? camFwd.x : 0,
      fz = cull ? camFwd.z : 0
    for (let vi = 0; vi < visitors.length; vi++) {
      const { g, q, d } = visitors[vi]
      const { x, z, yaw, speed, turn } = q
      const carry = q.walk && g.kind !== 'walk' ? g.kind : null
      const walk = g.kind === 'walk' || q.walk
      // A prone guest needs the articulated model until they stand up.
      const down = g.fall && !g.fall.upright
      const full = down || (d < (g.full ? 50 : 43) && (used < budget || d < 4.1))
      // Distant non-shadow-casting silhouettes strictly behind the camera need
      // no H()/tilt()/matrix work; analytical tracks stay frame-exact on turn.
      if (!full && !down && !g.journey && cull && d > 55) {
        if ((x - cx) * fx + (z - cz) * fz < d * behindThresh) {
          g.full = false
          continue
        }
      }
      const group = collection(g, carry),
        { models } = group
      if (full && group.used === models.length && (down || ((created < 1 || d < 4.1) && models.length < 4))) {
        add(group, g, carry)
        created++
      }
      g.full = full && group.used < models.length
      const actor = g.full ? models[group.used++] : null
      const node = actor ? actor.root : temp
      const { settle } = q
      let pitch = 0,
        roll = 0
      if (actor || !walk) {
        const slope = tilt(H, x, z, yaw)
        pitch = slope.pitch
        roll = slope.roll
        if (settle) {
          pitch += settle.pitch
          roll += settle.roll
        }
      }
      const skiing = !walk && g.kind === 'ski'
      // Read only at impact, before the next frame can reassign the pool slot.
      if (g.body) g.body.skiLegs = skiing ? actor?.limbs : null
      const phase = skiing ? q.step * 0.049 : t
      // Groomed pistes sit above the underlying terrain. Match the
      // player's contact height near the camera, including the handoff
      // from the chair ramp, without sampling snow for the distant crowd.
      const piste = d < 60 ? snow.groomedAt(x, z) * clamp((60 - d) / 10) : 0
      node.position.set(x, H(x, z) + footing(walk, skiing, piste, g.scale) + (settle?.y ?? 0), z)
      node.scale.setScalar(g.scale ?? 1)
      node.rotation.set(
        walk ? 0 : pitch,
        yaw,
        walk ? 0 : roll + (actor ? 0 : turn * (skiing ? 0.127 : 0.28)),
        'YXZ',
      )
      if (!actor) {
        const far = farPool(g, carry)
        guestScale(node, g.outfit, g.scale ?? 1)
        if (skiing) node.scale.y *= 1 + 0.032 * clamp(speed / 10) * Math.sin(phase * 2 + g.outfit)
        const slot = far.count
        if (slot < far.instanceMatrix.count) {
          node.updateMatrix()
          far.setMatrixAt(slot, node.matrix)
          const coat = COAT_PALETTE[g.outfit]
          const pants = PANTS_PALETTE[g.outfit]
          const accent = ACCENT_PALETTE[g.outfit][(g.variant ?? 0) % 3]
          far.geometry.attributes.coatColor.setXYZ(slot, coat.r, coat.g, coat.b)
          far.geometry.attributes.pantsColor.setXYZ(slot, pants.r, pants.g, pants.b)
          far.geometry.attributes.accentColor.setXYZ(slot, accent.r, accent.g, accent.b)
          far.count = slot + 1
        }
        continue
      }
      used++
      node.visible = true
      const pace = g.local && !g.fall ? g.pace : walk ? speed * 0.25 : clamp(speed / 12)
      _footing.pitch = pitch
      _footing.roll = roll
      actor.pose(
        turn,
        g.local ? g.step : walk ? q.step / (g.scale ?? 1) : phase,
        pace,
        0,
        0,
        Math.abs(turn) * 0.21,
        t + g.outfit,
        false,
        _footing,
      )
      actor.carry?.(q.carry)
      recoverGuest(actor, walk ? 'walk' : g.kind, g.fall, pitch, roll)
      nearParts.submit(actor)
      if (g.local && !down) locals.push({ ...actor, contact: g.contact, name: g.name, id: g.id })
    }
    nearParts.finish()
    for (const { used, models } of actorPools.values()) {
      for (let i = used; i < models.length; i++) models[i].root.visible = false
    }
    for (const far of farBatches.values()) {
      far.visible = far.count > 0
      if (far.visible) {
        const n = far.count
        far.instanceMatrix.clearUpdateRanges()
        far.instanceMatrix.addUpdateRange(0, n * 16)
        far.instanceMatrix.needsUpdate = true
        const attrs = far.geometry.attributes
        for (const name of ['coatColor', 'pantsColor', 'accentColor']) {
          const a = attrs[name]
          a.clearUpdateRanges()
          a.addUpdateRange(0, n * 3)
          a.needsUpdate = true
        }
      }
    }
  }
}

export function crowd({ scene, terrain, trunks, camera }, a, prefs, world) {
  const H = terrain.height
  const free = (world.obstacleIndex ??= obstacleIndex(world, a))
  const runIndex = new Map(a.runs.map((r, i) => [r, i]))
  const pedestrians = residents(a, world, H, free)
  const render = performers(scene, H, prefs, world.snow)
  const incoming = [],
    after = []
  const roster = new Map(),
    locals = [],
    bodies = [],
    visitors = []
  const forward = V()
  let observer,
    now,
    previous,
    center = [Infinity, Infinity],
    active = [],
    tracks = [],
    pendingRuns = []
  let teacher = Infinity
  function observed([x, z]) {
    const dx = x - camera.position.x,
      dz = z - camera.position.z
    const d = Math.hypot(dx, dz)
    return d < 38 || (d < 419 && dx * forward.x + dz * forward.z > -d * 0.22)
  }
  function emit(g, q) {
    if (g.fall) applyImpact(g, q, now)
    const d = Math.hypot(observer[0] - q.x, observer[1] - q.z)
    if (g.kind !== 'walk') {
      const current = !q.walk && (!g.fall || g.fall.upright) && d <= 18 && q.speed > 0.55 ? [q.x, q.z] : null
      if (g.lastTrack && current && distance(g.lastTrack, current) < 2.45)
        terrain.shade.tracks.skier(g.lastTrack, current, q.yaw, g.kind === 'ski')
      g.lastTrack = current
    }
    if (d > (g.kind === 'walk' ? 151 : 412)) return
    if (d <= 22) bodies.push(publishBody(g, q, now, previous))
    if (g.teacher && (!g.fall || g.fall.upright)) teacher = Math.min(teacher, d)
    visitors.push({ g, q, d, priority: d * (g.full ? 0.77 : 1) })
  }
  // A deliberate change of hour cuts to a different crowd. A skier
  // midway through a morning run must not block the night crew.
  world.traffic.restartService = () => {
    incoming.length = after.length = bodies.length = 0
    roster.clear()
    pendingRuns.length = 0
    center = [Infinity, Infinity]
  }
  world.traffic.camera = camera
  // One guest per village who can be followed all day. The lift draws them
  // in the line and on the chair, this crowd everywhere else.
  const journeys = (world.traffic.journeys = guestJourneys(a, world, { terrain, free, observed }))
  world.traffic.arrival = (guest, q, skis, age, carried) => {
    incoming.push({ guest, q, skis, age, carried })
  }

  function update(p, yaw, mode, t, speed, open, hour) {
    teacher = Infinity
    previous = now
    now = t
    observer = p
    camera.getWorldDirection(forward)
    visitors.length = locals.length = bodies.length = 0
    if (world.counter.visible) locals.push(...world.counter.userData.guests)
    if (distance(p, center) > 55) {
      center = [p[0], p[1]]
      active = []
      pendingRuns = []
      for (const { line, d } of nearRoutes(a.runs, p, 510)) {
        if (line.len < 120) continue
        if (roster.has(line)) active.push(roster.get(line))
        else if (d < 150) {
          const built = course(line, runIndex.get(line), H, free)
          roster.set(line, built)
          active.push(built)
        } else pendingRuns.push(line)
      }
      tracks = active.flatMap((item) => item.tracks)
    }
    if (pendingRuns.length) {
      const deadline = performance.now() + 1.5
      while (pendingRuns.length) {
        const line = pendingRuns.shift()
        let built = roster.get(line)
        if (!built) {
          built = course(line, runIndex.get(line), H, free)
          roster.set(line, built)
        }
        active.push(built)
        for (let k = 0; k < built.tracks.length; k++) tracks.push(built.tracks[k])
        if (performance.now() >= deadline) break
      }
    }
    const level = open ? demand(hour) : 0
    for (const run of active) for (const entry of run.roster) advanceCourse(entry, t, level, observed, emit)
    for (const { guest, q, skis, age, carried } of incoming) {
      const seed = guest.outfit + Math.trunc(t * 7)
      const track = afterLift(q, skis && !carried, seed, tracks, H, free)
      after.push({
        track,
        ramp: touchdown(q, skis, H, world.snow),
        started: t - age,
        seed,
        leaving: carried,
        kind: skis ? 'ski' : 'walk',
        outfit: guest.outfit,
      })
    }
    incoming.length = 0
    for (let i = after.length - 1; i >= 0; i--) {
      const g = after[i]
      if (g.fall) delayJourney(g, t)
      const age = t - g.started
      const pose = sampleJourney(g.track, age)
      if (!g.fall && age > g.track.duration + 7) {
        if (!observed(g.track.path.at(-1).p)) {
          after.splice(i, 1)
          continue
        }
        // A busy terminus can stay in view for an entire ride. After a
        // pause, continue from the same spot instead of stacking arrivals.
        g.track = afterLift(
          { ...pose, y: H(pose.x, pose.z) },
          g.kind === 'ski' && !g.leaving,
          ++g.seed,
          tracks,
          H,
          free,
          true,
        )
        g.started = t
        g.ramp = null
      }
      pose.settle = settle(g.ramp, age)
      emit(g, pose)
    }
    pedestrians(p, t, yaw, speed, mode === 'ride', trunks, emit)
    journeys.walk(t, p, mode === 'walk', emit)
    world.traffic.observer = mode === 'observer'
    const camTracks =
      mode !== 'observer' &&
      camera.position.lengthSq() > 0 &&
      Math.hypot(camera.position.x - p[0], camera.position.z - p[1]) < 40
    render(visitors, locals, t, camTracks ? camera.position : null, camTracks ? forward : null)
    return teacher
  }
  // The actors are pooled. Redraw the live assignments before the first
  // physics step after replay, including the original ski transforms.
  return {
    update,
    locals,
    bodies,
    visitors,
    playback(samples, t) {
      journeys.playback(t)
      render(samples, [], t, null, null)
    },
    restore: () => render(visitors, [], now, null, null),
  }
}
