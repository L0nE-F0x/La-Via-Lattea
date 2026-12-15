import { doorGlass } from './door-glass.js'
import { treadDepth } from './base-ground.js'
import * as T from 'three/webgpu'
import { Batch, group, label, mesh, solid } from './geometry.js'

// Reuse joinery and lettering for the visible village. The illuminated
// brass lanterns are a common landmark at every accessible doorway.
export function storefronts(scene, doors) {
  const portal = group()
  const b = new Batch(),
    lights = new Batch()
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
    b.box(0x271a18, s * 1.24, 1.83, 0.34, 0.254, 0.56, 0.37)
    b.box(0x382416, s * 1.24, 2.11, 0.34, 0.37, 0.064, 0.43)
    b.box(0x915d38, s * 1.24, 1.58, 0.34, 0.35, 0.061, 0.426)
    b.box(0xf4f9ff, s * 1.24, 2.18, 0.34, 0.4, 0.083, 0.454)
    for (const k of [-1, 1]) b.box(0x6b4628, s * 1.24 + k * 0.101, 1.83, 0.576, 0.024, 0.441, 0.043)
    b.box(0x6b4628, s * 1.24, 1.821, 0.584, 0.218, 0.028, 0.031)
    lights.box(0xffdf92, s * 1.24, 1.83, 0.46, 0.21, 0.422, 0.25)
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
  const glow = new T.MeshBasicMaterial({ vertexColors: true })
  mesh(lights.geom(), glow, portal).castShadow = false
  const colors = { shop: '#194048', cafe: '#982d25', lodge: '#31273a' }
  const type = new T.PlaneGeometry(2.04, 0.391)
  const labels = new Map()
  const nearby = group(scene)
  return (x, z) => {
    nearby.clear()
    const visible = doors.filter(({ wall }) => Math.hypot(wall[0] - x, wall[1] - z) <= 240)
    for (const { wall, yaw, name, kind, h, steps } of visible) {
      const entry = portal.clone()
      mesh(variants[steps], solid, entry)
      entry.add(windows[kind].clone())
      if (!labels.has(name)) labels.set(name, label(name.toUpperCase(), colors[kind], '#fff2cb'))
      mesh(type, labels.get(name), entry, 0, 2.32, 0.535)
      entry.position.set(wall[0], h, wall[1])
      entry.rotation.y = yaw
      nearby.add(entry)
    }
    return visible
  }
}
