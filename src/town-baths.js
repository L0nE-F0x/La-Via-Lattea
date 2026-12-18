// The terrace is part of the solid model. Only build the water highlights
// and rising mist when the detailed pool hall is present. Both follow the
// clipped mortar edge, including the narrow pool under the upper return.
import * as T from 'three/webgpu'
import { positionLocal, time, vec3, mix, uniform } from 'three/tsl'
import { mesh } from './geometry.js'
import { vapour } from './terrace-life.js'

export function thermalBaths(owner, basins, compact, calm) {
  const { x, y, z } = owner.position
  const p = [],
    triangles = [],
    sources = []
  for (const { rim, surface } of basins) {
    const shape = rim.map(([u, v]) => new T.Vector2(u - x, v - z))
    const level = surface - y
    const start = p.length / 3
    const c = shape.reduce((q, v) => q.add(v), new T.Vector2()).multiplyScalar(1 / shape.length)
    for (const v of shape) {
      p.push(v.x, level + 0.012, v.y)
      for (let step = 1; step <= 3; step++) {
        const v0 = c.clone().lerp(v, step / 4)
        sources.push([
          v0.x,
          level + 0.12,
          v0.y,
          0.78,
          1.35 + step * 0.395,
          2.9,
          0.195,
          (compact ? 4 : 7) + step,
        ])
      }
    }
    for (const [i, j, k] of T.ShapeUtils.triangulateShape(shape, []))
      triangles.push(i + start, k + start, j + start)
  }
  const geometry = new T.BufferGeometry()
  geometry.setAttribute('position', new T.Float32BufferAttribute(p, 3))
  geometry.setIndex(triangles)
  geometry.computeVertexNormals()
  const flowing = uniform(1)
  const t = time.mul(flowing)
  const a = positionLocal.x.mul(3.8).add(t.mul(1.12))
  const b = positionLocal.z.mul(6.25).sub(t.mul(1.7))
  const ripple = a.add(b.mul(0.41).sin()).sin().mul(b.sin()).mul(0.5).add(0.5)
  const water = new T.MeshStandardNodeMaterial({ roughness: 0.235 })
  water.colorNode = mix(vec3(0.061, 0.408, 0.455), vec3(0.275, 0.7, 0.787), ripple)
  water.emissiveNode = vec3(0.027, 0.157, 0.191).mul(ripple.add(0.42))
  const surface = mesh(geometry, water, owner)
  surface.castShadow = false
  const fog = vapour(owner, sources)
  return {
    update() {
      const quiet = calm?.()
      flowing.value = quiet ? 0 : 1
      fog.visible = !quiet
    },
    release() {
      for (const m of [surface, fog]) {
        m.removeFromParent()
        m.geometry.dispose()
        m.material.dispose()
      }
    },
  }
}
