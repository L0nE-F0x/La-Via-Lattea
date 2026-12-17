import * as T from 'three/webgpu'
import { attribute, cameraPosition, mix, normalWorld, positionWorld, uv, vec3 } from 'three/tsl'
import { darkness } from './daylight.js'
import { mesh } from './geometry.js'

// One draw for the upper windows and wind screens. Distant ridge and sky
// colours respond to the reflected view vector. The rails have a lighter
// backing to suggest frosted glass without a sorted transparency pass.
export function arcadeGlass() {
  const vertices = [],
    uvs = [],
    rooms = [],
    indices = []
  function add(x, z, yaw, u, y, d, w, h, light) {
    const c = Math.cos(yaw),
      s = Math.sin(yaw),
      k = rooms.length
    for (const [a, b] of [
      [0, 0],
      [1, 0],
      [1, 1],
      [0, 1],
    ]) {
      const t = u + w * (a - 0.5)
      vertices.push(x + c * t + s * d, y + (b - 0.5) * h, z - s * t + c * d)
      uvs.push(a, b)
      rooms.push(light)
    }
    indices.push(k, k + 1, k + 2, k, k + 2, k + 3)
  }
  function finish(scene) {
    const g = new T.BufferGeometry()
    g.setAttribute('position', new T.Float32BufferAttribute(vertices, 3))
    g.setAttribute('uv', new T.Float32BufferAttribute(uvs, 2))
    g.setAttribute('room', new T.Float32BufferAttribute(rooms, 1))
    g.setIndex(indices)
    g.computeVertexNormals()
    const m = new T.MeshBasicNodeMaterial()
    const ray = positionWorld.sub(cameraPosition).normalize()
    const r = ray.reflect(normalWorld)
    const edge = r.x.mul(17).sin().mul(0.052).add(r.z.mul(26).sin().mul(0.029)).add(0.17)
    const a = r.y.sub(edge)
    const sky = mix(vec3(0.026, 0.044, 0.057), vec3(0.59, 0.72, 0.88), a.smoothstep(-0.016, 0.013))
    const room = attribute('room', 'float')
    const frost = room.lessThan(0)
    const angle = normalWorld.dot(ray.negate()).clamp().oneMinus()
    const tint = uv().y.smoothstep(0.08, 0.77).mul(0.45).add(0.43)
    const glare = sky.mul(angle.pow(3).mul(0.61).add(frost.select(0.53, 0.22)))
    const blind = uv().x.mul(69).sin().mul(0.13).add(0.75)
    const light = room.max(0).mul(darkness.mul(1.2).add(0.035)).mul(blind)
    const inside = frost.select(vec3(0.112, 0.148, 0.16), vec3(0.021, 0.023, 0.026))
    m.colorNode = inside
      .add(glare)
      .mul(tint)
      .mul(darkness.mul(-0.86).add(1))
      .add(vec3(1, 0.55, 0.202).mul(light).mul(tint))
    const panes = mesh(g, m, scene)
    panes.name = 'Sestriere · Upper glazing'
    panes.castShadow = false
    return panes
  }
  return { add, finish }
}
