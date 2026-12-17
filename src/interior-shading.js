import * as T from 'three/webgpu'
import { attribute, texture } from 'three/tsl'

// Preserve Craft's grain direction, tint and bump relief. A roughness
// field catches grazing light in the varnish between the darker pores.
export function finishMaterial(surface, grain, roughness) {
  const material = new T.MeshStandardNodeMaterial({ side: surface.side })
  material.colorNode = surface.colorNode
  material.normalNode = surface.normalNode
  const pores = texture(grain, attribute('fibre', 'vec4').xy.mul(0.72)).r
  material.roughnessNode = pores.oneMinus().sub(0.5).mul(0.3).add(roughness).clamp()
  if (surface.roughnessNode)
    material.roughnessNode = material.roughnessNode.mul(0.76).add(surface.roughnessNode.mul(0.24))
  return material
}

// Feathered contact patches share a single draw on all surfaces in a room,
// from the floor to the cups. No light maps or shadow passes.
export function interiorShading(scene) {
  const positions = [],
    colors = [],
    indices = []
  function patch(x, y, z, width, depth, spread, opacity, shape = 'box') {
    const round = shape === 'round'
    const count = round ? 16 : 4
    const first = positions.length / 3
    for (const t of [0, 0.33, 1]) {
      for (let i = 0; i < count; i++) {
        const a = (i * 2 * Math.PI) / count
        const u = (width / 2 + t * spread) * (round ? Math.cos(a) : i < 2 ? 1 : -1)
        const v = (depth / 2 + t * spread) * (round ? Math.sin(a) : i === 0 || i === 3 ? -1 : 1)
        const k = positions.length / 3
        if (shape === 'wall') positions.push(x + u, y + v, z)
        else positions.push(x + u - (shape === 'sun' ? v * 0.39 : 0), y, z + v)
        colors.push(1, 1, 1, opacity * (1 - t) ** 2)
        if (t === 0) {
          if (i >= 2) indices.push(first, k - 1, k)
        } else {
          const next = i === count - 1 ? k - i : k + 1
          indices.push(k - count, next - count, k, k, next - count, next)
        }
      }
    }
  }
  function bake(color, order) {
    const geometry = new T.BufferGeometry()
    geometry.setAttribute('position', new T.Float32BufferAttribute(positions, 3))
    geometry.setAttribute('color', new T.Float32BufferAttribute(colors, 4))
    geometry.setIndex(indices)
    const material = new T.MeshBasicMaterial({
      color,
      vertexColors: true,
      transparent: true,
      depthWrite: false,
      side: T.DoubleSide,
      forceSinglePass: true,
    })
    const batch = new T.Mesh(geometry, material)
    batch.renderOrder = order
    scene.add(batch)
    positions.length = colors.length = indices.length = 0
    return material
  }

  // Light through the two panes of the entrance door. The pool fades with
  // exterior daylight and lies below every contact patch.
  for (const s of [-1, 1]) patch(s * 0.35 - 0.96, 0.012, -1.13, 0.52, 1.8, 0.145, 0.13, 'sun')
  const daylight = bake(0xffe9bd, 0)
  return { patch, daylight, finish: () => bake(0x190f20, 1) }
}
