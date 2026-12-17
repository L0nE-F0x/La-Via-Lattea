import * as T from 'three/webgpu'
import { attribute, float, mix, normalWorldGeometry, uv, vec2, vec3 } from 'three/tsl'
import { darkness } from './daylight.js'
import { glassView } from './alpine-surface.js'
import { mesh } from './geometry.js'

// Panes share a draw. The curtains and the back of each room slide by
// different amounts as the viewing angle changes. The balustrades let
// the recessed windows show through their thinner, ice-edged glass.
export function arcadeGlass() {
  const vertices = [],
    uvs = [],
    rooms = [],
    shades = [],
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
      shades.push(Math.sin(u * 74.57 + y * 12.3 + x) * 0.5 + 0.5)
    }
    indices.push(k, k + 1, k + 2, k, k + 2, k + 3)
  }
  function finish(scene) {
    const g = new T.BufferGeometry()
    g.setAttribute('position', new T.Float32BufferAttribute(vertices, 3))
    g.setAttribute('uv', new T.Float32BufferAttribute(uvs, 2))
    g.setAttribute('room', new T.Float32BufferAttribute(rooms, 1))
    g.setAttribute('drape', new T.Float32BufferAttribute(shades, 1))
    g.setIndex(indices)
    g.computeVertexNormals()
    const m = new T.MeshBasicNodeMaterial({ transparent: true, depthWrite: true })
    const { eye, sky, fresnel } = glassView()
    const room = attribute('room', 'float'),
      seed = attribute('drape', 'float')
    const rail = room.lessThan(0)
    const q = uv()
    const side = eye.dot(normalWorldGeometry.cross(vec3(0, 1, 0)))
    const view = vec2(side, eye.y.negate()).div(normalWorldGeometry.dot(eye).abs().max(0.32))
    const drape = q.add(view.mul(0.064))
    const back = q.add(view.mul(0.29))
    const edge = q.min(q.oneMinus())
    const bevel = edge.x.min(edge.y).smoothstep(0, 0.037)
    const reveal = back.min(back.oneMinus())
    const wall = reveal.x.min(reveal.y).smoothstep(-0.09, 0.045)
    const fold = drape.x.mul(108).add(seed.mul(7))
    const silk = fold.sin().mul(0.16).add(fold.mul(0.46).cos().mul(0.1)).add(0.7)
    const width = seed.mul(0.266).add(0.05).add(drape.y.mul(3.14).sin().mul(0.047))
    const curtain = drape.x.min(drape.x.oneMinus()).sub(width).smoothstep(-0.012, 0.012).oneMinus()
    const warm = vec3(1, 0.5, 0.167).add(vec3(0, 0.19, 0.135).mul(seed))
    const light = room.max(0).mul(darkness.mul(1.09).add(0.045))
    const bulb = back.sub(vec2(seed.mul(0.32).add(0.37), 0.66))
    const glow = float(0.035).div(bulb.dot(bulb).add(0.031))
    const cord = bulb.x.abs().smoothstep(0.003, 0.007).oneMinus().mul(bulb.y.step(0.038))
    const shade = bulb.x
      .abs()
      .smoothstep(0.062, 0.068)
      .oneMinus()
      .mul(bulb.y.abs().smoothstep(0.042, 0.049).oneMinus())
    const falloff = back.y.smoothstep(0.05, 0.44).mul(0.62).add(0.38)
    const roomLight = glow
      .mul(1.05)
      .add(0.26)
      .mul(wall.mul(0.53).add(0.47))
      .mul(falloff)
      .mul(cord.max(shade).mul(-0.88).add(1))
    const lamp = warm.mul(light).mul(mix(roomLight, silk.mul(0.73), curtain))
    const bounce = vec3(0.028, 0.022, 0.019)
      .add(vec3(0.14, 0.102, 0.07).mul(silk).mul(curtain))
      .mul(darkness.mul(-0.88).add(1))
      .mul(wall.mul(0.68).add(0.32))
    const clear = sky.mul(fresnel.mul(0.53).add(0.38)).mul(seed.mul(0.22).add(0.81))
    const glass = clear.add(lamp).add(bounce).mul(bevel.mul(0.51).add(0.49))
    const rim = edge.y.smoothstep(0.0, 0.095).oneMinus()
    const frost = sky
      .mul(vec3(0.67, 0.75, 0.83))
      .add(vec3(0.094, 0.123, 0.146).mul(darkness.mul(-0.9).add(1)).mul(rim.add(0.42)))
    m.colorNode = rail.select(frost, glass)
    m.opacityNode = rail.select(fresnel.mul(0.25).add(rim.mul(0.21)).add(0.41), 1)
    const panes = mesh(g, m, scene)
    panes.name = 'Sestriere · Upper glazing'
    panes.castShadow = false
    return panes
  }
  return { add, finish }
}
