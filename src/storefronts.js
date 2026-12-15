import * as T from 'three/webgpu'
import { Batch, group, label, mesh } from './geometry.js'

// Reuse joinery and lettering for the visible village. The illuminated
// brass lanterns are a common landmark at every accessible doorway.
export function storefronts(scene, doors) {
  const portal = group()
  const b = new Batch()
  b.box(0x271a18, 0, 1.15, 0.255, 2.12, 2.84, 0.28)
  b.box(0x77432b, 0, 1.07, 0.407, 1.77, 2.22, 0.04)
  for (const s of [-1, 1]) {
    b.box(0x573523, s * 0.937, 1.07, 0.45, 0.127, 2.18, 0.14)
    b.box(0x352a25, s * 0.46, 1.36, 0.44, 0.743, 1.38, 0.058)
    b.box(0x394659, s * 0.46, 1.36, 0.477, 0.677, 1.31, 0.021)
    b.box(0xdeab57, s * 0.118, 1.01, 0.531, 0.039, 0.409, 0.085)
    b.box(0x602b1b, s * 0.47, 0.34, 0.44, 0.69, 0.431, 0.058)
    b.box(0x271a18, s * 1.24, 1.83, 0.34, 0.254, 0.56, 0.37)
    b.box(0x382416, s * 1.24, 2.11, 0.34, 0.37, 0.064, 0.43)
    b.box(0x915d38, s * 1.24, 1.58, 0.34, 0.35, 0.061, 0.426)
    b.box(0xf4f9ff, s * 1.24, 2.18, 0.34, 0.4, 0.083, 0.454)
  }
  b.box(0xb28145, 0, 2.32, 0.468, 2.098, 0.444, 0.128)
  b.bake(portal)
  const glow = new T.MeshBasicMaterial({ color: 0xffdf92 })
  const globe = new T.BoxGeometry(0.21, 0.385, 0.25)
  for (const s of [-1, 1]) mesh(globe, glow, portal, s * 1.24, 1.83, 0.46)
  const colors = { shop: '#194048', cafe: '#982d25', lodge: '#31273a' }
  const type = new T.PlaneGeometry(2.04, 0.391)
  const labels = new Map()
  const nearby = group(scene)
  return (x, z) => {
    nearby.clear()
    for (const { wall, yaw, name, kind, h } of doors) {
      if (Math.hypot(wall[0] - x, wall[1] - z) > 240) continue
      const entry = portal.clone()
      if (!labels.has(name)) labels.set(name, label(name.toUpperCase(), colors[kind], '#fff2cb'))
      mesh(type, labels.get(name), entry, 0, 2.32, 0.535)
      entry.position.set(wall[0], h, wall[1])
      entry.rotation.y = yaw
      nearby.add(entry)
    }
  }
}
