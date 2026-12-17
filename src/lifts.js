import { carrierAt, smooth, isChair } from './lift-system.js'
import { closure, barAngle } from './chair-pose.js'
import { passengers, guestTow } from './lift-people.js'
import { gate } from './gates.js'
import * as T from 'three/webgpu'
import { group, Batch, solid, disposeGroup } from './geometry.js'
import { distance, nearest } from './routes.js'
import { carriers, fitHanger, movingDoor } from './lift-carriers.js'
import { stations } from './lift-stations.js'

const metal = 0x677b94,
  dark = 0x243449
function distant(type) {
  const b = new Batch()
  if (type === 'chair_lift' || type === 'six') {
    const x = type === 'six' ? 1.88 : 1.564
    b.box(dark, 0, 0.45, -0.016, x * 2, 0.16, 0.587)
      .box(dark, 0, 0.844, -0.29, x * 2, 0.745, 0.155, -0.131)
      .box(0x9b3730, 0, 1.096, -0.193, x * 2, 0.06, 0.06)
      .box(metal, 0, 0.85, 0.55, x * 2, 0.087, 0.086)
      .box(metal, 0, 2.094, 0, x * 2, 0.131, 0.1)
      .box(metal, 0, 2.83, 0, 0.154, 1.44, 0.156)
    for (const s of [-1, 1]) b.box(metal, s * x, 1.251, 0, 0.102, 1.749, 0.102)
  } else if (type === 'gondola') {
    b.box(0x233d57, 0, 0.823, 0, 2.479, 1.841, 2.193)
      .box(0xafbdc9, 0, -0.075, 0, 2.531, 0.313, 2.22)
      .box(0xafbdc9, 0, 1.774, 0, 2.342, 0.246, 1.989)
      .box(metal, 0, 2.725, 0, 0.201, 1.665, 0.235)
    for (const s of [-1, 1])
      for (const z of [-1, 1]) b.box(metal, s * 1.197, 0.866, z * 1.063, 0.111, 1.743, 0.087)
  } else if (type === 'cable_car') {
    b.box(0xda2816, 0, 0.177, 0, 3.15, 0.991, 7.604)
      .box(dark, 0, 1.306, 0, 3.117, 1.46, 7.562)
      .box(0xda2816, 0, 2.173, 0, 3.153, 0.284, 7.651)
      .box(metal, 0, 5.341, 0, 0.87, 0.445, 5.197)
    for (const s of [-1, 1]) b.box(metal, 0, 3.766, s * 0.719, 0.427, 3.218, 0.43, -s * 0.283)
  } else {
    b.line(dark, 0, 3.65, 0, 0.25, 1.79, 0.9, 0.019, 0.019, 4)
    b.line(metal, 0.25, 1.79, 0.9, 0.496, 0.724, 0.271, 0.032, 0.032, 5)
    b.box(0xffb11e, 0, 3.46, 0, 0.22, 0.303, 0.37)
    if (type === 'platter') b.box(0xffb11e, 0.496, 0.724, 0.271, 0.339, 0.059, 0.318, 0.63, -0.37)
    else b.box(dark, 0.335, 0.724, 0.217, 0.703, 0.104, 0.106, 0, -0.37)
  }
  return b.geom()
}

export function liftScene(scene, a, H, ribbon, cable, traffic) {
  const infrastructure = group(scene)
  const equipment = carriers(),
    people = passengers(scene, H, traffic),
    gates = []
  const terminals = stations(infrastructure, H, ribbon)
  const stock = new Map()
  const temp = new T.Object3D()
  const camFwd = new T.Vector3()
  const gripBuf = {}
  const cableInto = cable.into
  let center = [Infinity, Infinity],
    routes = []
  function pool(type) {
    const key = type
    if (!stock.has(key)) {
      const far = new T.InstancedMesh(distant(type), solid, 256)
      far.instanceMatrix.setUsage(T.DynamicDrawUsage)
      far.frustumCulled = false
      far.count = 0
      far.visible = false
      scene.add(far)
      far.updateMatrix()
      far.updateMatrixWorld(true)
      far.matrixAutoUpdate = false
      stock.set(key, {
        far,
        template: null,
        nearParts: null,
        nearCap: 0,
        used: 0,
        nearBounds: new T.Box3(),
      })
    }
    return stock.get(key)
  }
  function createNearInst(part, cap) {
    const inst = new T.InstancedMesh(part.geometry, part.material, cap)
    inst.instanceMatrix.setUsage(T.DynamicDrawUsage)
    inst.castShadow = part.castShadow
    inst.receiveShadow = part.receiveShadow
    inst.frustumCulled = true
    inst.boundingBox = new T.Box3()
    inst.boundingSphere = new T.Sphere()
    inst.count = 0
    inst.visible = false
    scene.add(inst)
    inst.updateMatrix()
    inst.updateMatrixWorld(true)
    inst.matrixAutoUpdate = false
    return inst
  }
  function ensureNear(set, type, needed) {
    if (!set.template) {
      const template = equipment.passing(type)
      const cap = Math.max(32, needed)
      const parts = []
      template.traverse((obj) => {
        if (obj.isMesh) parts.push({ part: obj, inst: createNearInst(obj, cap) })
      })
      set.template = template
      set.nearParts = parts
      set.nearCap = cap
      return
    }
    if (needed <= set.nearCap) return
    let newCap = set.nearCap
    while (newCap < needed) newCap *= 2
    const copyLen = (set.used - 1) * 16
    for (let i = 0; i < set.nearParts.length; i++) {
      const entry = set.nearParts[i]
      const old = entry.inst
      const next = createNearInst(entry.part, newCap)
      if (copyLen > 0) next.instanceMatrix.array.set(old.instanceMatrix.array.subarray(0, copyLen))
      scene.remove(old)
      old.dispose()
      entry.inst = next
    }
    set.nearCap = newCap
  }
  function position(r, q, d, t) {
    const { type, l } = r
    if (d > 700) return
    const set = pool(type)
    temp.position.set(q.x, q.y, q.z)
    temp.rotation.set(q.swing ?? 0, q.yaw, 0, 'YXZ')
    temp.scale.y = l.surface ? (q.h - q.y) / l.drop : 1
    if (d < 48) {
      const slot = set.used++
      ensureNear(set, type, set.used)
      const actor = set.template
      actor.position.copy(temp.position)
      actor.rotation.copy(temp.rotation)
      if (l.surface) {
        const rider = traffic.tow
        const tow =
          rider && rider.r.l === l && rider.r.seq === r.seq && rider.r.dir === r.dir
            ? rider
            : guestTow(r, q, t)
        // The pull line leads the skier. Follow the actual cable on
        // inclines, then shorten that lead going into the return wheel.
        const grip = tow?.tension
          ? cableInto
            ? cableInto(l, q.s + r.dir * 1.43 * tow.tension, r.dir, gripBuf)
            : cable(l, q.s + r.dir * 1.43 * tow.tension, r.dir)
          : q
        fitHanger(actor, l, q, tow, grip)
      } else fitHanger(actor, l, q)
      if (isChair(type)) {
        actor.children[2].rotation.x = barAngle(closure(t, t - l.ops.trip))
      } else if (type === 'gondola' || l.tram) {
        const door = smooth(-0.12, 0.59, t - l.ops.trip) * (1 - smooth(3.76, 4.89, t - l.ops.trip))
        const boarding = smooth(-5.45, -4.55, t - l.ops.half) * (1 - smooth(-0.79, -0.04, t - l.ops.half))
        movingDoor(actor, Math.max(door, boarding), l.tram && boarding > 0 ? -1 : 1)
      }
      actor.updateMatrixWorld(true)
      const pad = l.tram ? 9 : l.surface ? 6 : 5
      const b = set.nearBounds
      if (q.x - pad < b.min.x) b.min.x = q.x - pad
      if (q.x + pad > b.max.x) b.max.x = q.x + pad
      const yBot = q.y - pad
      const yTop = (q.h > q.y ? q.h : q.y) + pad
      if (yBot < b.min.y) b.min.y = yBot
      if (yTop > b.max.y) b.max.y = yTop
      if (q.z - pad < b.min.z) b.min.z = q.z - pad
      if (q.z + pad > b.max.z) b.max.z = q.z + pad
      const parts = set.nearParts
      for (let pi = 0; pi < parts.length; pi++) {
        const entry = parts[pi]
        const part = entry.part
        const inst = entry.inst
        if (inst.geometry !== part.geometry) inst.geometry = part.geometry
        if (inst.material !== part.material) inst.material = part.material
        inst.setMatrixAt(slot, part.matrixWorld)
      }
    } else if (set.far.count < set.far.instanceMatrix.count) {
      temp.updateMatrix()
      set.far.setMatrixAt(set.far.count++, temp.matrix)
    }
  }
  return function update(p, clock, queue) {
    const now = clock.now
    if (terminals.changed || distance(p, center) > 130) {
      center = [p[0], p[1]]
      disposeGroup(infrastructure)
      terminals.clear()
      gates.length = 0
      const b = new Batch()
      routes = a.lifts.filter((l) => {
        const bounds = l.bounds
        if (bounds && (p[0] < bounds[0] - 830 || p[0] > bounds[1] + 830 || p[1] < bounds[2] - 830 || p[1] > bounds[3] + 830))
          return false
        return nearest(l, p).d < 830
      })
      for (const l of routes) {
        terminals.build(l, p, b)
        for (const st of l.stations) if (distance(p, st.center) < 245) gates.push(gate(infrastructure, st))
      }
      if (b.i.length) b.bake(infrastructure)
    }
    for (const set of stock.values()) {
      set.far.count = 0
      set.used = 0
      set.nearBounds.makeEmpty()
    }
    const cam = traffic.camera
    const useCull =
      cam &&
      !traffic.observer &&
      cam.position.lengthSq() > 0 &&
      Math.hypot(cam.position.x - p[0], cam.position.z - p[1]) < 40
    let cx = 0,
      cy = 0,
      cz = 0,
      fx = 0,
      fy = 0,
      fz = 0
    if (useCull) {
      cam.getWorldDirection(camFwd)
      cx = cam.position.x
      cy = cam.position.y
      cz = cam.position.z
      fx = camFwd.x
      fy = camFwd.y
      fz = camFwd.z
    }
    people.begin(p)
    const px = p[0],
      pz = p[1]
    for (let li = 0; li < routes.length; li++) {
      const l = routes[li]
      const op = l.ops
      for (let di = 0; di < 2; di++) {
        const dir = di === 0 ? 1 : -1
        const latest = op.number(now, dir)
        // At the other end, this same carrier is the next departure
        // on the opposite side. Each half-open interval draws it once.
        for (let i = 0; i < op.slots; i++) {
          const r = op.departure(latest - i, dir, clock.hour)
          const t = now - r.at
          if (t >= op.half) continue
          const q = carrierAt(r, t, cable)
          const d = Math.hypot(px - q.x, pz - q.z)
          let behind = false
          if (useCull && d > 55) {
            const dx = q.x - cx,
              dy = q.y - cy,
              dz = q.z - cz
            behind = dx * fx + dy * fy + dz * fz < -0.28 * Math.hypot(dx, dy, dz)
          }
          if (!l.carpet && !behind) position(r, q, d, t)
          if (r.seats.length && d <= 400) {
            if (!behind) people.onBoard(r, q, t)
            else {
              for (let si = 0; si < r.seats.length; si++) {
                if (r.seats[si].journey) {
                  people.onBoard(r, q, t)
                  break
                }
              }
            }
          }
        }
        const st = l.stations[dir > 0 ? 0 : 1]
        if (distance(p, dir === 1 ? l.p[0] : l.p[l.p.length - 1]) > 455) continue
        if (st) people.lineUp(st, clock)
        const last = op.number(now - op.trip, -dir)
        // Cover the entire discharge interval, even on short, frequent tows.
        for (let j = 0; j <= Math.ceil(8 / op.spacing); j++) {
          const r = op.departure(last - j, -dir, clock.hour)
          if (r.seats.length) people.unload(r, carrierAt(r, op.trip, cable), now - r.at - op.trip)
        }
      }
    }
    people.finish()
    terminals.move(now)
    for (const animate of gates) animate(clock, queue)
    for (const set of stock.values()) {
      const { far, nearParts, used, nearBounds } = set
      far.visible = far.count > 0
      if (far.visible) {
        far.instanceMatrix.clearUpdateRanges()
        far.instanceMatrix.addUpdateRange(0, far.count * 16)
        far.instanceMatrix.needsUpdate = true
      }
      if (nearParts) {
        for (let pi = 0; pi < nearParts.length; pi++) {
          const inst = nearParts[pi].inst
          inst.count = used
          inst.visible = used > 0
          if (used > 0) {
            inst.boundingBox.copy(nearBounds)
            inst.boundingBox.getBoundingSphere(inst.boundingSphere)
            inst.instanceMatrix.clearUpdateRanges()
            inst.instanceMatrix.addUpdateRange(0, used * 16)
            inst.instanceMatrix.needsUpdate = true
          }
        }
      }
    }
  }
}
