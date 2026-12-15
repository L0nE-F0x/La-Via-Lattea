import * as T from 'three/webgpu'
import { Batch, solid, mix, clamp } from './geometry.js'
import { person } from './people.js'
import { outfits } from './snowgear.js'
import { isChair, approach, smooth, occupant, place, blendPose, queueAt, release } from './lift-system.js'

// Retain the same jacket, equipment and lane from the back of the queue
// all the way through unloading. Separate pools are purely a change in LOD.
function guest(outfit, tram, skis) {
  const g = person(tram ? 'walk' : 'seat', outfit, 'lift')
  if (skis) {
    const b = new Batch()
    for (const s of [-1, 1]) {
      const x = s * 0.163
      b.box(outfits[outfit], x, -0.019, 0.451, 0.108, 0.044, 1.569)
        .box(0x101929, x, -0.041, 0.45, 0.109, 0.008, 1.57)
        .box(outfits[outfit], x, 0.009, 1.301, 0.11, 0.042, 0.16, -0.445)
        .box(0x344256, x, 0.026, 0.676, 0.086, 0.082, 0.128)
        .box(0xffffff, x, 0.007, 1.04, 0.111, 0.008, 0.12)
    }
    b.bake(g.root)
  }
  return g
}
function proxy(tint, standing) {
  const b = new Batch(),
    h = standing ? 0.95 : 0.61,
    z = standing ? 0.41 : 0
  const orb = new T.IcosahedronGeometry(1, 1)
  b.add(orb, tint, 0, h + 0.27, z, 0.28, 0.43, 0.244)
    .add(orb, 0x26364b, 0, h + 0.716, z + 0.045, 0.17, 0.183, 0.17)
    .box(0xefa943, 0, h + 0.732, z + 0.194, 0.222, 0.07, 0.052)
  for (const s of [-1, 1]) {
    const x = s * 0.151
    b.line(tint, x * 1.3, h + 0.46, z, x * 1.9, h + 0.03, z + 0.18, 0.101, 0.078, 6)
    b.line(0x1a2c42, x, h, z, x, h * 0.54, 0.395, 0.122, 0.1, 6)
    b.line(0x1a2c42, x, h * 0.54, 0.395, x, 0.04, 0.451, 0.1, 0.09, 6)
    b.box(tint, x, 0.012, 0.46, 0.117, 0.046, 1.54)
  }
  return b.geom()
}

export function passengers(scene, H) {
  const pool = new Map(),
    temp = new T.Object3D()
  let observer
  function show(q, r, g, t, stand, scan = 0) {
    const d = Math.hypot(q.x - observer[0], q.z - observer[1])
    if (d > 400) return
    const { outfit } = g,
      skis = isChair(r.type) || r.l.surface
    if (d > 35 && !skis) return
    const far = d > 32
    const key = far ? 'proxy' + outfit + (stand > 0.5) : r.type + outfit
    if (!pool.has(key)) {
      const group = { near: [], used: 0 }
      if (far) {
        group.far = new T.InstancedMesh(proxy(outfits[outfit], stand > 0.5), solid, 128)
        group.far.frustumCulled = false
        group.far.count = 0
        scene.add(group.far)
      }
      pool.set(key, group)
    }
    const group = pool.get(key)
    if (far) {
      const batch = group.far
      if (batch.count >= batch.instanceMatrix.count) return
      temp.position.set(q.x, q.y, q.z)
      temp.rotation.y = q.yaw
      temp.updateMatrix()
      batch.setMatrixAt(batch.count++, temp.matrix)
      return
    }
    if (group.near.length <= group.used) {
      const actor = guest(outfit, r.l.tram, skis)
      scene.add(actor.root)
      group.near.push(actor)
    }
    const { root, pose } = group.near[group.used++]
    root.visible = true
    root.position.set(q.x, q.y, q.z)
    root.rotation.set(q.pitch ?? 0, q.yaw, 0, 'YXZ')
    pose(
      0,
      t * 2.8 + outfit,
      !skis && ((t < 0 && t > -release) || t > r.l.ops.trip) ? 0.3 : 0.07,
      0,
      0,
      0,
      t,
      true,
      undefined,
      false,
      stand,
      scan,
    )
  }
  function begin(p) {
    observer = p
    for (const group of pool.values()) {
      group.used = 0
      if (group.far) group.far.count = 0
    }
  }
  function lineUp(st, clock) {
    const { l, dir } = st,
      op = l.ops
    const { first, depth } = queueAt(st, clock.now, clock.hour)
    for (let n = op.number(clock.now, dir) + 1; n <= (clock.open ? first + depth : first - 1); n++) {
      const r = op.departure(n, dir, clock.hour),
        t = clock.now - r.at
      // Groups glide in from the approach before settling at the tail.
      const incoming = smooth(0, 1, (-t - release) / op.spacing - depth + 1)
      for (const g of r.seats) {
        const q = approach(st, r, g.lane, t, incoming * 26)
        if (isChair(r.type) && t < -4) {
          const sample = place(q, 0, 0.84)
          const [u, v] = st.local([sample.x, sample.z])
          const pitch = Math.atan2(q.y - st.height(u, v), 0.84)
          q.pitch = clamp(pitch, -0.23, 0.23) * smooth(-4, -5.6, t)
          q.y += 0.028 * smooth(-4, -5, t)
        }
        const scan = smooth(-1.22, -0.54, t + release) * (1 - smooth(0.02, 0.55, t + release))
        const stand = r.type === 'gondola' ? 1 - smooth(-1.25, -0.22, t - 0.8 * g.lane) : 1
        show(q, r, g, t, stand, scan)
      }
    }
  }
  function onBoard(r, q, t) {
    if (t >= r.l.ops.trip) return
    const stand = r.l.surface
      ? 1
      : isChair(r.type)
        ? 1 - smooth(0, 0.64, t) + smooth(-0.66, 0, t - r.l.ops.trip)
        : 0
    for (const g of r.seats) show(occupant(q, r, g.lane), r, g, t, stand)
  }
  function unload(r, end, t) {
    if (t < 0 || t > 15) return
    for (const g of r.seats) {
      const start = occupant(end, r, g.lane)
      const chair = isChair(r.type) || r.l.surface
      const dt = chair ? t : Math.max(0, t - 0.85 * (g.lane + 1))
      let q
      if (chair) {
        // Clear the slow bench before it turns around the bullwheel.
        const shift = smooth(0.12, 3.4, dt)
        q = place(start, shift * (4.45 + dt * 0.88), dt * 1.72)
        q.yaw += shift * 0.76
      } else {
        const door = place(end, r.l.tram ? 1.58 : 1.31)
        door.yaw += Math.PI / 2
        const away = place(door, 0, Math.max(0, dt - 1.45) * 1.68)
        q = blendPose(start, away, smooth(0.24, 1.45, dt))
      }
      q.y = mix(q.y, H(q.x, q.z) + 0.075, smooth(0.56, 2.9, dt))
      show(q, r, g, r.l.ops.trip + t, chair ? 1 : smooth(0, 0.68, dt))
    }
  }
  function finish() {
    for (const { near, used, far } of pool.values()) {
      if (far?.count) far.instanceMatrix.needsUpdate = true
      for (let i = used; i < near.length; i++) near[i].root.visible = false
    }
  }
  return { begin, lineUp, onBoard, unload, finish }
}
