import { relief, grainTile } from './surface-detail.js'
import * as T from 'three/webgpu'
import { attribute, uniform, vec2, vec3 } from 'three/tsl'
import { terminal, returnRope, stationPart } from './lift-hall.js'
import { loadModel, peekModel } from './resort-models.js'
import { group, Batch, mesh, V } from './geometry.js'
import { bearing, point, at, distance } from './routes.js'
import { glazing } from './lift-carriers.js'

const steel = 0x8e9fac,
  silver = 0xdce2f2,
  iron = 0x415367,
  dark = 0x233146,
  yellow = 0xffb324,
  red = 0xe33213,
  snow = 0xf8faff
const yawQ = (yaw) => new T.Quaternion().setFromAxisAngle(V(0, 1, 0), yaw)

// Roll the vinyl around the concrete footing as well as the column. Keep
// straps, return seam, buckles and marker tape in the station's static batch.
function pylonPad(b, light, detail) {
  const radius = light ? 0.329 : 0.554
  const colour = light ? yellow : red
  b.line(0x68717b, 0, -1.16, 0, 0, 0.34, 0, radius * 0.91)
  if (!detail) {
    b.line(colour, 0, -0.19, 0, 0, 1.82, 0, radius)
    return
  }
  const rows = [
    [0, -0.21],
    [radius - 0.02, -0.18],
    [radius, 0.25],
    [radius - 0.008, 0.314],
    [radius, 0.44],
    [radius - 0.013, 1.12],
    [radius, 1.35],
    [radius - 0.005, 1.52],
    [radius, 1.66],
    [radius - 0.009, 1.78],
    [radius - 0.041, 1.808],
    [radius * 0.6, 1.805],
  ]
  b.add(
    new T.LatheGeometry(
      rows.map(([x, y]) => new T.Vector2(x, y)),
      16,
    ),
    colour,
  )
  b.line(steel, 0, 1.796, 0, 0, 1.825, 0, radius * 0.73)
  b.box(light ? 0xda7612 : 0x982619, 0, 0.88, radius, 0.041, 1.78, 0.017)
  for (const h of [0.3, 1.52]) {
    b.line(dark, 0, h - 0.024, 0, 0, h + 0.024, 0, radius + 0.006, radius + 0.006, 16)
    b.box(iron, 0, h, radius + 0.018, 0.093, 0.084, 0.029)
    b.box(silver, 0, h, radius + 0.035, 0.068, 0.053, 0.01)
    b.box(dark, 0, h, radius + 0.046, 0.024, 0.034, 0.014)
  }
  b.line(snow, 0, 1.377, 0, 0, 1.418, 0, radius + 0.002, radius + 0.002, 16)
}

function support(b, l, node, detail) {
  const y = node.h - node.ground,
    light = l.surface
  const half = l.gauge
  // Use the incoming and outgoing rope segments independently. The
  // sheaves touch the underside even at a change of incline.
  const i = l.rope.indexOf(node)
  const axle = (z, radius) => {
    const next = l.rope[i + Math.sign(z)]
    const slope = next && z ? (next.h - node.h) / (next.s - node.s) : 0
    return y + z * slope - radius * Math.hypot(1, slope)
  }
  if (l.tram) {
    for (const i of [-1, 1])
      for (const j of [-1, 1]) {
        b.line(steel, i * 1.16, -1, j * 1.16, i * 0.96, y + 0.25, j * 0.96, 0.115)
        const n = Math.ceil(y / 4)
        for (let k = 0; k < n; k++) {
          const u = 1.16 - (0.2 * k) / n,
            v = 1.16 - (0.2 * (k + 1)) / n
          b.line(iron, i * u, (k * y) / n, j * u, -i * v, ((k + 1) * y) / n, j * v, 0.052)
          b.line(iron, i * u, (k * y) / n, j * u, i * v, ((k + 1) * y) / n, -j * v, 0.052)
        }
      }
    b.box(iron, 0, y + 0.28, 0, 2.4, 0.234, 2.3)
    for (const side of [-1, 1]) {
      b.line(steel, -0.95, y - 1, side * 0.95, -1.43, y + 1.24, side * 0.95, 0.16)
      b.line(iron, 0.95, y + 0.31, side * 0.95, -1.43, y + 1.24, side * 0.95, 0.11)
      b.box(steel, -node.offset * 0.5, y + 1.24, side * 0.95, node.offset + 1.61, 0.231, 0.193)
      const post = -node.offset + 0.82 * side
      b.box(steel, post, y + 1.24, 0, 0.18, 0.212, 2.084)
      b.box(iron, post, y + 0.54, 0, 0.14, 1.45, 0.31)
      b.box(steel, post - side * 0.09, y - 0.15, 0, 0.33, 0.16, 0.214)
      const x = -node.offset + 0.64 * side
      for (const z of [-0.91, 0.91]) b.line(steel, x, y - 0.15, 0, x, axle(z, 0.15), z, 0.092, 0.092, 6)
    }
    return
  }
  const size = light ? 0.57 : 1
  const towEnd = light && node.end
  const cross = y + (towEnd ? 0.405 : light ? 0.137 : 0.69)
  b.line(steel, 0, -0.45, 0, 0, cross + 0.263, 0, 0.392 * size, 0.253 * size, 10)
  b.box(iron, 0, cross, 0, 2 * half + 0.38, 0.258, 0.42)
  pylonPad(b, light, detail)
  if (detail) {
    b.line(iron, 0, y - 1.791, 0, 0, y - 1.661, 0, 0.343 * size)
    const top = towEnd ? y - 0.38 : y + 1
    for (const k of [-1, 1]) b.line(iron, k * 0.187, 1.77, -0.45, k * 0.187, top, -0.45, 0.025)
    for (let j = 1.91; j <= top; j += 0.345) b.box(steel, 0, j, -0.45, 0.421, 0.034, 0.037)
    for (const h of [1.83, y - 0.56]) b.box(iron, 0, h, -0.27, 0.414, 0.044, 0.39)
    if (!towEnd) for (const k of [0.43, 0.89]) b.box(steel, 0, cross + k, 0, 2 * half, 0.042, 0.046)
  }
  if (towEnd) {
    // Leave a slot between the lower guard and the cap for the return
    // rope and its tow clamps. Terminate the ladder below the guard.
    b.line(iron, 0, y - 0.08, 0, 0, y + 0.245, 0, half - 0.114, half - 0.114, 24)
    b.line(red, 0, y + 0.232, 0, 0, y + 0.6, 0, half + 0.28, half + 0.28, 24)
    b.line(snow, 0, y + 0.58, 0, 0, y + 0.72, 0, half + 0.295, half + 0.295, 24)
    if (!detail) return
    returnRope(b, half, y, node.s ? -1 : 1)
    b.line(dark, 0, y - 0.107, 0, 0, y - 0.07, 0, half - 0.11, half - 0.11, 24)
    b.line(steel, 0, y - 0.267, 0, 0, y - 0.098, 0, 0.253, 0.375, 12)
    for (let j = 0; j < 8; j++) {
      const angle = (j * Math.PI) / 4
      const x = Math.sin(angle),
        z = Math.cos(angle)
      b.box(steel, x * 0.695, y - 0.132, z * 0.695, 0.071, 0.081, 0.859, 0, angle)
      b.line(silver, x, y - 0.19, z, x, y - 0.161, z, 0.046, 0.046, 6)
    }
    return
  }
  for (const side of [-1, 1]) {
    const x = side * half
    const rail = x - side * 0.191
    for (const z of light ? [-0.72, 0.72] : [-1.16, 1.16])
      b.line(iron, rail, axle(0, 0.238), 0, rail, axle(z, 0.238), z, 0.078, 0.078, 6)
    b.line(iron, 0, y - 1.002, 0, x * 0.81, cross - 0.07, 0, 0.072)
    b.box(steel, rail, (cross + y - 0.238) / 2, 0, 0.14, cross - y + 0.238, 0.382)
    if (!detail) continue
    b.line(steel, x, cross, 0, x, cross + 0.92, 0, 0.042)
    for (const j of light ? [-1, 0, 1] : [-2, -1, 0, 1, 2]) {
      const z = j * 0.461,
        h = axle(z, 0.245)
      b.line(dark, x - 0.108, h, z, x + 0.108, h, z, 0.207)
      b.line(steel, x - 0.129, h, z, x + 0.129, h, z, 0.154)
      b.line(iron, x - 0.149, h, z, x + 0.149, h, z, 0.057)
    }
  }
}

function freezeStatic(root, skip = null) {
  root.updateMatrixWorld(true)
  root.traverse((obj) => {
    if (obj !== skip) obj.matrixAutoUpdate = false
  })
}

function carpet(parent, l, H, ribbon, belt, glass) {
  const strip = ribbon(l, 2.53, belt, H, 1.375, 0.224)
  parent.add(strip)
  freezeStatic(strip)
  const yaw = bearing(l.p[0], l.p.at(-1))
  const [x, z] = l.p[0],
    base = H(x, z)
  const b = new Batch(),
    positions = [],
    indices = []
  const n = Math.ceil(l.len / 3.51)
  const arc = [[-1.25, 0.627]]
  for (let j = 0; j <= 12; j++)
    arc.push([-1.25 * Math.cos((j * Math.PI) / 12), 1.61 + 1.25 * Math.sin((j * Math.PI) / 12)])
  arc.push([1.25, 0.627])
  let last
  for (let i = 0; i <= n; i++) {
    const s = (l.len * i) / n,
      h = H(...at(l, s)) - base
    let prev
    for (let j = 0; j < arc.length; j++) {
      const q = [arc[j][0], arc[j][1] + h, s],
        k = positions.length / 3
      positions.push(...q)
      if (prev)
        b.line(
          i === 0 || i === n ? silver : steel,
          ...prev,
          ...q,
          i === 0 || i === n ? 0.069 : 0.043,
          undefined,
          6,
        )
      if (i && j) indices.push(k - arc.length - 1, k - 1, k, k - arc.length - 1, k, k - arc.length)
      prev = q
    }
    if (last)
      for (const x of [-1.25, 1.25]) {
        b.line(0x165bb6, x, last.h + 0.369, last.s, x, h + 0.369, s, 0.283, 0.283, 6)
        b.line(snow, x, last.h + 0.628, last.s, x, h + 0.628, s, 0.071, 0.071, 6)
      }
    last = { h, s }
  }
  const g = new T.BufferGeometry()
  g.setAttribute('position', new T.Float32BufferAttribute(positions, 3))
  g.setIndex(indices)
  g.computeVertexNormals()
  const tunnel = group(parent, x, base, z)
  tunnel.rotation.y = yaw
  mesh(g, glass, tunnel).castShadow = false
  b.bake(tunnel)
  freezeStatic(tunnel)
}
export function stations(parent, H, ribbon) {
  let requested = false
  let changed = false
  const glass = glazing(),
    belt = new T.MeshLambertNodeMaterial({ side: T.FrontSide })
  const offset = uniform(0)
  const wheels = []
  const run = attribute('trailS', 'float').sub(offset)
  const tread = run.mul(59).sin().smoothstep(-0.88, -0.61)
  belt.colorNode = vec3(0.034, 0.047, 0.061).mul(tread.mul(0.61).add(0.39))
  relief(belt, vec2(attribute('stripe', 'float'), run).div(0.48), grainTile.weave, 0.7)
  function build(l, p, b) {
    if (l.carpet) return carpet(parent, l, H, ribbon, belt, glass)
    for (const node of l.poles) {
      const d = distance(p, node.p)
      if (d > 890) continue
      if (node.design && !requested && !peekModel('towns/stazioni.vlm')) {
        requested = true
        loadModel('towns/stazioni.vlm').then((kit) => {
          changed = !!kit
        })
      }
      const detail = d < 270
      const part = new Batch()
      if (node.end && !l.surface) {
        const station = group(parent, node.p[0], node.ground, node.p[1])
        station.rotation.y = node.yaw
        const rotor = terminal(station, part, l, node, H, detail)
        if (rotor) wheels.push({ rotor, l })
        if (part.i.length) part.bake(station)
        freezeStatic(station, rotor)
      } else {
        support(part, l, node, detail)
        b.add(part.geom(), 0xffffff, node.base[0], node.ground, node.base[1], 1, 1, 1, yawQ(node.yaw))
        if (node.design) {
          const hood = stationPart(parent, node.design, detail)
          if (hood) {
            hood.position.set(node.base[0], node.h, node.base[1])
            hood.rotation.y = node.yaw + (node.s ? Math.PI : 0)
            freezeStatic(hood)
          }
        }
      }
    }
    for (let i = 1; i < l.rope.length; i++) {
      const a = l.rope[i - 1],
        c = l.rope[i]
      if (distance(p, a.p) > 875) continue
      for (const sign of [-1, 1]) {
        const v = sign * (l.tram ? 0.333 : l.gauge)
        const [x, z] = point(a.p, a.yaw + Math.PI / 2, v),
          [X, Z] = point(c.p, c.yaw + Math.PI / 2, v)
        b.line(dark, x, a.h, z, X, c.h, Z, l.tram ? 0.057 : 0.038, undefined, 5)
      }
    }
  }
  return {
    build,
    get changed() {
      return changed
    },
    clear() {
      changed = false
      wheels.length = 0
    },
    move(time) {
      offset.value = time * 2
      for (const { rotor, l } of wheels) rotor.rotation.y = -(time * l.ops.fast) / l.gauge
    },
  }
}
