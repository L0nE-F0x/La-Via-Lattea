import { point } from './routes.js'
import { attribute } from 'three/tsl'
import { clad, wallUV } from './alpine-surface.js'
import { fittings } from './village-dressing.js'
import { doorGlass } from './door-glass.js'
import { treadDepth } from './base-ground.js'
import * as T from 'three/webgpu'
import { Batch, group } from './geometry.js'
import { signBatch } from './town-motor.js'

// Reuse joinery and lettering for the visible village. The illuminated
// brass lanterns are a common landmark at every accessible doorway.
export function storefronts(scene, doors) {
  const b = new Batch()
  const windows = doorGlass()
  b.box(0x271a18, 0, 1.15, 0.255, 2.12, 2.84, 0.28)
  b.box(0x77432b, 0, 1.07, 0.407, 1.77, 2.22, 0.04)
  for (const s of [-1, 1]) {
    b.box(0x573523, s * 0.937, 1.07, 0.45, 0.127, 2.18, 0.14)
    b.box(0x352a25, s * 0.46, 1.36, 0.44, 0.743, 1.38, 0.058)
    b.box(0x553220, s * 0.46, 1.73, 0.493, 0.701, 0.041, 0.054)
    b.box(0xba864a, s * 0.46, 0.684, 0.489, 0.721, 0.042, 0.059)
    for (const y of [0.813, 1.214]) b.box(0x865633, s * 0.118, y, 0.511, 0.075, 0.065, 0.116)
    b.box(0xdeab57, s * 0.118, 1.01, 0.531, 0.039, 0.409, 0.085)
    b.box(0x502c1e, s * 0.443, 0.29, 0.456, 0.886, 0.77, 0.084)
    b.box(0x824327, s * 0.443, 0.34, 0.502, 0.693, 0.434, 0.032)
    b.box(0xa47241, s * 0.443, 0.092, 0.505, 0.87, 0.048, 0.021)
    b.box(0x271a18, s * 1.24, 1.61, 0.268, 0.14, 0.27, 0.311)
    b.box(0x875434, s * 1.24, 1.551, 0.412, 0.332, 0.066, 0.53)
  }
  b.box(0xb28145, 0, 2.32, 0.468, 2.098, 0.444, 0.128)
  // Reuse four versions of the same joinery. Granite treads descend
  // into the hillside, with a pale lip along the exposed edge.
  const frame = b.geom()
  const variants = [0, 1, 2, 3].map((count) => {
    if (!count) return frame
    const entry = new Batch().add(frame, 0xffffff)
    for (let i = 1; i <= count; i++) {
      const z = treadDepth(i)
      const y = 0.025 - (i - 1) * 0.178
      const width = 2.23 + i * 0.04
      entry.box(0x605650, 0, y - 0.535, z - 0.325, width, 0.993, 0.6)
      entry.box(0x998b7b, 0, y - 0.032, z - 0.159, width + 0.036, 0.064, 0.318)
      entry.box(0xcfc2ab, 0, y - 0.012, z, width + 0.032, 0.022, 0.004)
    }
    return entry.geom()
  })
  const trim = clad(attribute('color', 'vec3'), wallUV().div(1.25), 0, 0.71)
  const decor = fittings(scene)
  for (const { wall, yaw, h } of doors) {
    for (const s of [-1, 1]) {
      const [x, z] = point(point(wall, yaw, 0.494), yaw + Math.PI / 2, s * 1.24)
      decor.add('lanterna', x, h + 1.584, z, yaw)
    }
  }
  const colors = { shop: '#194048', cafe: '#982d25', lodge: '#31273a' }
  const nearby = group(scene)
  nearby.updateMatrix()
  nearby.updateMatrixWorld(true)
  nearby.matrixAutoUpdate = false
  const cap = Math.max(1, doors.length)
  const variantMeshes = variants.map((geo) => {
    const m = new T.InstancedMesh(geo, trim, cap)
    m.count = 0
    m.visible = false
    m.castShadow = m.receiveShadow = true
    nearby.add(m)
    m.updateMatrix()
    m.updateMatrixWorld(true)
    m.matrixAutoUpdate = false
    return m
  })
  const windowMeshes = {}
  for (const kind of ['shop', 'cafe', 'lodge']) {
    const src = windows[kind]
    const m = new T.InstancedMesh(src.geometry, src.material, cap)
    m.count = 0
    m.visible = false
    m.castShadow = m.receiveShadow = false
    nearby.add(m)
    m.updateMatrix()
    m.updateMatrixWorld(true)
    m.matrixAutoUpdate = false
    windowMeshes[kind] = m
  }
  const obj = new T.Object3D()
  let signMesh = null
  let lastSig = null
  function finishInstanced(m) {
    m.visible = m.count > 0
    if (!m.count) return
    m.instanceMatrix.clearUpdateRanges()
    m.instanceMatrix.addUpdateRange(0, m.count * 16)
    m.instanceMatrix.needsUpdate = true
    m.computeBoundingSphere()
  }
  function display(x, z) {
    const visible = doors.filter(({ wall }) => Math.hypot(wall[0] - x, wall[1] - z) <= 240)
    const sig = visible.map((d) => d.building + ':' + d.wall[0]).join('|')
    if (sig === lastSig) return visible
    lastSig = sig
    for (const m of variantMeshes) m.count = 0
    for (const kind of ['shop', 'cafe', 'lodge']) windowMeshes[kind].count = 0
    const plates = []
    for (const { wall, yaw, name, kind, h, steps, partner } of visible) {
      obj.position.set(wall[0], h, wall[1])
      obj.rotation.set(0, yaw, 0)
      obj.scale.set(1, 1, 1)
      obj.updateMatrix()
      const vm = variantMeshes[steps]
      vm.setMatrixAt(vm.count++, obj.matrix)
      const wm = windowMeshes[kind]
      wm.setMatrixAt(wm.count++, obj.matrix)
      plates.push({
        text: partner === 'surf' ? 'NOLEGGIO' : name.toUpperCase(),
        bg: colors[kind],
        fg: '#fff2cb',
        x: wall[0] + Math.sin(yaw) * 0.535,
        y: h + 2.32,
        z: wall[1] + Math.cos(yaw) * 0.535,
        w: 2.04,
        h: 0.391,
        yaw,
      })
    }
    for (const m of variantMeshes) finishInstanced(m)
    for (const kind of ['shop', 'cafe', 'lodge']) finishInstanced(windowMeshes[kind])
    if (signMesh) {
      signMesh.removeFromParent()
      signMesh.geometry.dispose()
      signMesh.material.map?.dispose()
      signMesh.material.dispose()
      signMesh = null
    }
    signMesh = signBatch(nearby, plates, T.FrontSide)
    return visible
  }
  display.focus = decor.focus
  return display
}
