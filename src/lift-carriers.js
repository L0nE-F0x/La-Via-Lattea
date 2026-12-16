import { loadModel } from './resort-models.js'
import * as T from 'three/webgpu'
import {
  attribute,
  texture,
  vec2,
  positionLocal,
  normalWorld,
  positionWorld,
  cameraPosition,
  mix,
  vec3,
} from 'three/tsl'
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js'
import { assist, pivotY as hingeY, pivotZ as hingeZ } from './chair-pose.js'
import { towEye, towSleeve } from './lift-tow.js'
import { darkness } from './daylight.js'
import { Batch, group, mesh, random, V } from './geometry.js'

const steel = 0x93a3b4,
  silver = 0xd3deeb,
  graphite = 0x344256,
  ink = 0x15202d,
  vinyl = 0x202c41,
  tomato = 0xe8391d,
  gold = 0xffb11e,
  snow = 0xf5faff
const enamel = new T.MeshPhongMaterial({
  vertexColors: true,
  side: T.DoubleSide,
  shininess: 55,
  specular: 0x455567,
})

// A single shared finish for open carriers. Resolve the enamel, zinc and
// vinyl in the shader to avoid another draw per cushion or steel fitting.
function openFinish() {
  const material = new T.MeshStandardNodeMaterial({ side: T.DoubleSide })
  const albedo = attribute('color', 'vec3')
  const metal = albedo.b.min(albedo.g).smoothstep(0.11, 0.26)
  const paint = albedo.r.sub(albedo.b).smoothstep(0.18, 0.57)
  const pad = metal.max(paint).oneMinus()
  const data = new Uint8Array(64 * 64 * 4)
  const rng = random(9123)
  for (let i = 0; i < data.length; i += 4) {
    const value = 217 + 38 * rng()
    data.set([value, value, value, 255], i)
  }
  const surface = new T.DataTexture(data, 64, 64)
  surface.wrapS = surface.wrapT = T.RepeatWrapping
  surface.generateMipmaps = true
  surface.minFilter = T.LinearMipmapLinearFilter
  surface.magFilter = T.LinearFilter
  surface.anisotropy = 4
  surface.needsUpdate = true
  const uv = positionLocal.xy.add(positionLocal.zz.mul(vec2(0.39, 0.84))).mul(3.1)
  const grain = texture(surface, uv).x.sub(0.924)
  material.colorNode = albedo.mul(grain.mul(pad.mul(1.22).add(0.38)).add(1))
  material.metalnessNode = metal.mul(0.48)
  material.roughnessNode = metal.mul(0.29).add(paint.mul(0.4)).add(pad.mul(0.67)).add(grain)
  // Broad bands of snow and sky slide over polished tubes as they swing.
  const eye = cameraPosition.sub(positionWorld).normalize()
  const facing = normalWorld.dot(eye)
  const bounce = normalWorld.y.mul(2).mul(facing).sub(eye.y)
  const sky = mix(vec3(0.11, 0.16, 0.22), vec3(0.47, 0.65, 0.9), bounce.smoothstep(0.11, 0.26))
  const light = mix(vec3(0.91, 0.92, 1), sky, bounce.smoothstep(-0.31, -0.07))
  const fresnel = facing.abs().oneMinus().pow(3).mul(0.46).add(0.22)
  material.emissiveNode = light.mul(metal).mul(fresnel).mul(darkness.mul(-0.93).add(1))
  return material
}
const hardware = openFinish()

// Pale sky and snow in the glass at oblique angles, a view into the cabin
// head-on. Only the outer face contributes, so the passengers remain legible.
export function glazing() {
  const mat = new T.MeshBasicNodeMaterial({ transparent: true, depthWrite: false })
  const eye = cameraPosition.sub(positionWorld).normalize()
  const cos = normalWorld.dot(eye).abs()
  const reflection = normalWorld.y.mul(cos).mul(2).sub(eye.y)
  const tint = mix(
    vec3(0.034, 0.065, 0.128),
    vec3(0.39, 0.56, 0.84),
    reflection.abs().smoothstep(0.025, 0.56),
  )
  mat.colorNode = tint.mul(mix(0.68, 1, reflection.smoothstep(-0.2, 0.1)))
  mat.opacityNode = cos.oneMinus().pow(2.5).mul(0.52).add(0.31)
  return mat
}

function padded(b, c, x, y, z, w, h, d, r = 0.035, rx = 0) {
  b.add(
    new RoundedBoxGeometry(w, h, d, 1, r),
    c,
    x,
    y,
    z,
    1,
    1,
    1,
    new T.Quaternion().setFromAxisAngle(V(1, 0, 0), rx),
  )
}
function tube(b, c, r, points) {
  const path = new T.CatmullRomCurve3(points.map((p) => V(...p)))
  b.add(new T.TubeGeometry(path, points.length * 3, r, 8, false), c)
}
function wheel(b, x, y, z, r) {
  for (const [w, col, k] of [
    [0.058, ink, 1],
    [0.067, steel, 0.76],
    [0.086, graphite, 0.36],
    [0.092, silver, 0.21],
  ])
    b.line(col, x - w, y, z, x + w, y, z, r * k, r * k, 14)
}
function grip(b) {
  // Rope centre at the local pitch pivot. The carriage rollers are
  // outboard so the inboard jaw can pass the return wheel.
  padded(b, graphite, 0.055, 3.465, 0, 0.21, 0.154, 0.69, 0.043)
  b.line(steel, 0.067, 3.568, -0.366, 0.067, 3.568, 0.366, 0.061)
  b.line(ink, 0.154, 3.63, -0.435, 0.154, 3.63, 0.435, 0.044)
  for (const s of [-1, 1]) {
    wheel(b, 0.173, 3.674, s * 0.383, 0.119)
    b.box(silver, 0.164, 3.556, s * 0.223, 0.093, 0.19, 0.149, s * 0.42)
    b.box(steel, 0.021, 3.556, s * 0.204, 0.122, 0.112, 0.16)
    b.line(graphite, -0.046, 3.46, s * 0.166, 0.203, 3.46, s * 0.166, 0.053)
    b.line(silver, 0.188, 3.46, s * 0.166, 0.221, 3.46, s * 0.166, 0.029, 0.029, 6)
    b.box(0xbfc5c3, 0.109, 3.629, s * 0.391, 0.067, 0.041, 0.26)
    b.box(ink, 0.114, 3.656, s * 0.493, 0.079, 0.028, 0.046)
  }
  // Spring pack with two bright end caps, pivot boss, and release lever.
  b.line(steel, 0.142, 3.512, 0, 0.313, 3.69, 0, 0.042)
  b.line(silver, 0.308, 3.69, 0, 0.403, 3.69, 0, 0.024)
  b.line(ink, 0.343, 3.69, 0, 0.397, 3.69, 0, 0.071)
  for (let i = 0; i <= 8; i++) {
    const z = (i - 4) * 0.026
    b.line(
      i === 0 || i === 8 ? gold : i % 2 ? graphite : steel,
      0.192,
      3.505,
      z - 0.011,
      0.192,
      3.505,
      z + 0.011,
      0.064,
    )
  }
  b.line(ink, -0.069, 3.396, 0, 0.111, 3.396, 0, 0.09)
  b.line(silver, -0.081, 3.396, 0, 0.125, 3.396, 0, 0.046, 0.046, 6)
}

// Channels in the pressed vinyl catch grazing light. Darker colours in
// each valley imply the contact shadow under the seam, even at low sun.
function insert(b, x) {
  const p = [],
    c = [],
    index = []
  const color = new T.Color(0x354862)
  const rows = [
    [0.581, 0, 0.36],
    [0.601, 0.011, 0.61],
    [0.67, 0.023, 1],
    [0.9, 0.017, 0.94],
    [1.016, 0.011, 0.92],
    [1.037, 0, 0.48],
  ]
  const samples = 20
  for (const [i, [y, bulge, shade]] of rows.entries()) {
    for (let j = 0; j <= samples; j++) {
      const f = Math.sin((j * Math.PI) / 5)
      const face = f * f
      const z = -0.187 - 0.128 * (y - 0.85) + bulge * (0.68 + 0.32 * face)
      const k = p.length / 3
      p.push(x + 0.449 * (j / samples - 0.5), y, z)
      const value = shade * (0.61 + 0.39 * Math.min(1, 3 * face))
      c.push(color.r * value, color.g * value, color.b * value)
      if (i && j) index.push(k - samples - 2, k - samples - 1, k, k - samples - 2, k, k - 1)
    }
  }
  const g = new T.BufferGeometry()
  g.setAttribute('position', new T.Float32BufferAttribute(p, 3))
  g.setAttribute('color', new T.Float32BufferAttribute(c, 3))
  g.setIndex(index)
  g.computeVertexNormals()
  b.add(g, 0xffffff)
  for (const s of [-1, 1]) {
    const seam = x + s * 0.219
    b.line(0x7c8ca3, seam, 0.605, -0.146, seam, 1.017, -0.199, 0.0035, 0.0035, 5)
    b.line(0x526783, seam, 0.539, -0.098, seam, 0.539, 0.218, 0.003, 0.003, 5)
    b.line(0x172332, x + s * 0.187, 0.464, 0.262, x + s * 0.187, 0.464, 0.276, 0.012, 0.012, 6)
  }
  b.box(0xaf3426, x, 1.082, -0.202, 0.518, 0.037, 0.016, -0.128)
  b.box(0xff5335, x, 1.087, -0.192, 0.51, 0.019, 0.008, -0.128)
  b.box(0x121a29, x, 0.452, 0.26, 0.462, 0.059, 0.018)
  b.box(0x586882, x, 0.447, 0.269, 0.297, 0.007, 0.007)
}

function chair(b, seats, bar) {
  const width = seats * 0.62
  const x = width / 2 + 0.027
  b.box(ink, 0, 0.374, -0.039, width + 0.046, 0.092, 0.628)
  b.box(graphite, 0, 0.788, -0.337, width, 0.81, 0.098, -0.128)
  b.line(steel, -x, 0.364, 0.27, x, 0.364, 0.27, 0.042)
  for (let i = 0; i < seats; i++) {
    const u = (i - (seats - 1) * 0.5) * 0.62
    padded(b, vinyl, u, 0.468, -0.016, 0.601, 0.143, 0.561, 0.052)
    padded(b, vinyl, u, 0.85, -0.262, 0.593, 0.633, 0.145, 0.061, -0.128)
    padded(b, ink, u, 1.133, -0.301, 0.587, 0.15, 0.166, 0.05, -0.128)
    insert(b, u)
    // Stitched vinyl bolsters. These flank the existing seat centre
    // instead of raising the cushion into the passenger.
    for (const side of [-1, 1]) {
      const edge = u + side * 0.258
      b.line(0x34465a, edge, 0.578, -0.148, edge, 1.041, -0.205, 0.034)
      b.line(0x415267, edge, 0.522, -0.119, edge, 0.522, 0.204, 0.019)
      b.box(steel, edge, 0.82, -0.397, 0.035, 0.677, 0.038, -0.128)
    }
    // Double end collars on the padded rail and two exposed ferrules.
    for (const side of [-1, 1]) {
      const collar = u + side * 0.265
      bar.line(0x29384c, collar - 0.013, 0.849, 0.547, collar + 0.013, 0.849, 0.547, 0.053)
      bar.line(gold, collar - 0.004, 0.849, 0.547, collar + 0.004, 0.849, 0.547, 0.054)
    }
    bar.line(ink, u - 0.268, 0.849, 0.547, u + 0.268, 0.849, 0.547, 0.049)
    for (const s of [-1, 1]) bar.line(tomato, u + s * 0.251, 0.849, 0.547, u + s * 0.246, 0.849, 0.547, 0.05)
  }
  // The bright centre loop follows the same hinge arc as the rail.
  const pull = assist.x + (seats % 2 === 0 ? 0.31 : 0)
  tube(bar, steel, 0.015, [
    [pull - 0.104, 0.849, 0.547],
    [pull - 0.102, 0.898, 0.393],
    [pull - 0.071, assist.y, assist.z],
    [pull + 0.071, assist.y, assist.z],
    [pull + 0.102, 0.898, 0.393],
    [pull + 0.104, 0.849, 0.547],
  ])
  bar.line(gold, pull - 0.079, assist.y, assist.z, pull + 0.079, assist.y, assist.z, 0.022)
  for (const side of [-1, 1]) {
    const x = pull + side * 0.069
    bar.line(ink, x - 0.006, assist.y, assist.z, x + 0.006, assist.y, assist.z, 0.023)
  }
  bar.line(steel, -x, 0.849, 0.547, x, 0.849, 0.547, 0.034)
  tube(b, steel, 0.051, [
    [-x, 0.36, 0],
    [-x, 1.75, 0],
    [-x + 0.12, 1.998, 0],
    [-x + 0.41, 2.109, 0],
    [x - 0.41, 2.109, 0],
    [x - 0.12, 1.998, 0],
    [x, 1.75, 0],
    [x, 0.36, 0],
  ])
  for (const s of [-1, 1]) {
    // Rearward pivot clears the rider's helmet throughout the swing.
    b.line(graphite, s * x, hingeY, 0, s * x, hingeY, hingeZ, 0.057)
    b.line(ink, s * (x - 0.044), hingeY, hingeZ, s * (x + 0.064), hingeY, hingeZ, 0.078)
    b.line(steel, s * (x + 0.064), hingeY, hingeZ, s * (x + 0.085), hingeY, hingeZ, 0.037)
    tube(bar, silver, 0.036, [
      [s * x, hingeY, hingeZ],
      [s * x, 0.906, 0.146],
      [s * x, 0.849, 0.41],
      [s * x * 0.98, 0.849, 0.52],
      [s * x * 0.9, 0.849, 0.547],
    ])
    b.line(steel, s * x, 0.35, 0.25, s * x, 0.35, -0.295, 0.033)
      .line(steel, s * x, 0.35, -0.295, s * x, 0.919, -0.389, 0.033)
      .line(steel, s * x, 0.919, -0.389, s * x, 0.97, 0, 0.033)
    b.line(graphite, s * 0.298, 2.109, 0, s * 0.426, 2.109, 0, 0.098)
    b.line(silver, s * 0.366, 2.109, -0.119, s * 0.366, 2.109, 0.119, 0.033)
  }
  b.box(steel, 0, 2.174, 0, 1.063, 0.14, 0.163)
  for (const s of [-1, 1]) {
    b.line(silver, s * 0.692, 2.109, 0, -0.159, 2.395, 0, 0.045, 0.085, 8)
    b.box(silver, s * 0.461, 2.169, 0, 0.112, 0.153, 0.193)
    for (const z of [-0.106, 0.106])
      b.line(graphite, s * 0.461, 2.17, z, s * 0.461, 2.17, z * 1.12, 0.033, 0.033, 6)
  }
  tube(b, steel, 0.074, [
    [0.34, 2.204, 0],
    [0.074, 2.253, 0],
    [-0.173, 2.407, 0],
    [-0.258, 2.64, 0],
    [-0.184, 2.96, 0],
    [0, 3.406, 0],
  ])
  b.line(graphite, -0.215, 2.96, -0.065, -0.035, 3.379, -0.065, 0.012)
  b.line(steel, -0.034, 3.327, -0.035, 0, 3.398, -0.035, 0.089)
  for (const [x, y] of [
    [-0.163, 2.39],
    [-0.258, 2.64],
    [-0.091, 3.2],
  ])
    b.line(graphite, x, y, -0.086, x, y, 0.086, 0.032)
}

function skiRack(b) {
  for (let j = 0; j < 4; j++) {
    const u = j * 0.136 - 0.22
    const c = j < 2 ? tomato : gold
    b.box(c, 1.552, 0.899, u, 0.041, 1.58, 0.103, 0, 0, -0.101)
      .box(c, 1.615, 1.758, u, 0.037, 0.154, 0.114, 0, 0, 0.328)
      .ball(c, 1.59, 1.826, u, 0.019, 0.057, 0.057, 0, 0, 0.328)
      .box(ink, 1.55, 0.659, u, 0.055, 0.173, 0.076, 0, 0, -0.1)
      .box(graphite, 1.608, 1.109, u, 0.071, 0.124, 0.065, 0, 0, -0.1)
      .box(snow, 1.639, 1.252, u, 0.013, 0.066, 0.104, 0, 0, -0.101)
  }
  b.box(steel, 1.422, 0.135, 0, 0.296, 0.174, 0.74)
  for (const s of [-1, 1]) b.line(steel, 1.24, 0.51, s * 0.33, 1.608, 0.51, s * 0.33, 0.022)
  b.line(silver, 1.608, 0.51, -0.33, 1.608, 0.51, 0.33, 0.025)
}

// Rounded octagonal cabin with bowed panels. The trim follows the same
// horizontal sections as the glass, so it stays attached around the corners.
function gondola(b, g, doors) {
  const rim = [
    [1, -0.58],
    [0.94, -0.81],
    [0.8, -0.957],
    [0.59, -1],
    [-0.59, -1],
    [-0.8, -0.957],
    [-0.94, -0.81],
    [-1, -0.58],
    [-1, 0.58],
    [-0.94, 0.81],
    [-0.8, 0.957],
    [-0.59, 1],
    [0.59, 1],
    [0.8, 0.957],
    [0.94, 0.81],
    [1, 0.58],
  ]
  const levels = [
    [-0.248, 0.819],
    [-0.193, 0.859],
    [0.054, 0.946],
    [0.125, 0.951],
    [0.507, 0.992],
    [0.858, 1],
    [1.307, 0.971],
    [1.556, 0.91],
    [1.861, 0.859],
    [1.94, 0.822],
  ]
  const pos = [],
    idx = []
  for (let i = 0; i < levels.length; i++) {
    const [y, r] = levels[i]
    for (let j = 0; j < rim.length; j++) {
      const [x, z] = rim[j]
      const p = [x * 1.353 * r, y, z * 1.18 * r]
      pos.push(...p)
      if (!i || (j === 15 && i >= 3)) continue
      const a = (i - 1) * rim.length + j,
        n = (i - 1) * rim.length + ((j + 1) % rim.length)
      idx.push(a, n, a + rim.length, n, n + rim.length, a + rim.length)
      const prev = pos.slice(a * 3, a * 3 + 3)
      const [u, v] = rim[(j + 1) % rim.length]
      const next = [u * 1.353 * r, y, v * 1.18 * r]
      if ([0, 3, 4, 7, 8, 11, 12, 15].includes(j)) b.line(silver, ...prev, ...p, 0.058)
      if ([1, 3, 8, 9].includes(i)) b.line(i === 1 || i === 9 ? silver : ink, ...p, ...next, 0.028)
    }
  }
  const glass = new T.BufferGeometry()
  glass.setAttribute('position', new T.Float32BufferAttribute(pos, 3))
  glass.setIndex(idx)
  glass.computeVertexNormals()
  g.add(glass, silver)
  padded(b, steel, 0, -0.129, 0, 2.476, 0.314, 2.024, 0.151)
  padded(b, ink, 0, -0.012, 0, 2.412, 0.072, 1.942)
  padded(b, graphite, 0, 1.927, 0, 2.265, 0.149, 1.902, 0.072)
  padded(b, silver, 0, 2.01, 0, 2.21, 0.083, 1.831)
  // Two transverse benches leave a straight aisle from the side door.
  // Recess the ends of the backrests inside the bowed corner windows.
  for (const s of [-1, 1]) {
    padded(b, ink, 0, 0.427, s * 0.754, 1.936, 0.112, 0.468)
    padded(b, ink, 0, 0.741, s * 0.996, 1.916, 0.61, 0.091, 0.044, s * 0.062)
    for (const lane of [-1, 0, 1]) {
      const x = lane * 0.64
      padded(b, vinyl, x, 0.485, s * 0.742, 0.633, 0.077, 0.453)
      padded(b, graphite, x, 0.757, s * 0.946, 0.626, 0.469, 0.069, 0.033, s * 0.062)
      b.box(gold, x, 0.927, s * 0.92, 0.532, 0.013, 0.012)
    }
    for (const x of [-0.717, 0.717]) {
      b.box(steel, x, 0.204, s * 0.804, 0.088, 0.362, 0.086)
      b.box(graphite, x, 0.048, s * 0.804, 0.167, 0.043, 0.224)
    }
  }
  b.box(graphite, 1.257, 0.017, 0, 0.261, 0.068, 1.321)
  b.box(gold, 1.349, 0.052, 0, 0.047, 0.007, 1.305)
  for (const s of [-1, 1]) {
    b.line(steel, -1.04, 0.65, s * 0.961, 1.04, 0.65, s * 0.961, 0.021)
    for (let k = 0; k < 3; k++) b.box(ink, 0.671, -0.084 - k * 0.031, s * 1.012, 0.342, 0.015, 0.022)
    // Bowed leaves follow the shell curvature and slide clear of the sill.
    const frame = new Batch(),
      window = new Batch()
    for (let i = 3; i <= 8; i++) {
      const [a, r] = levels[i - 1],
        [y, t] = levels[i]
      const x = 1.353 * r,
        u = 1.353 * t
      const z = s * 0.6844 * r,
        v = s * 0.6844 * t
      frame.line(graphite, x, a, s * 0.023, u, y, s * 0.023, 0.024)
      frame.line(steel, x, a, z, u, y, v, 0.022)
      const j = window.p.length / 3
      window.p.push(x, a, 0, x, a, z, u, y, v, u, y, 0)
      for (let k = 0; k < 4; k++) {
        window.n.push(1, (x - u) / (y - a), 0)
        window.c.push(1, 1, 1)
      }
      if (s < 0) window.i.push(j, j + 1, j + 2, j, j + 2, j + 3)
      else window.i.push(j, j + 2, j + 1, j, j + 3, j + 2)
      if (i === 3 || i === 8) frame.line(ink, u, y, 0, u, y, v, 0.034)
      if (i === 5) frame.line(silver, u, y, 0, u, y, v, 0.014)
    }
    frame.line(gold, 1.308, 0.816, s * 0.148, 1.269, 1.21, s * 0.148, 0.021)
    doors.push({ frame, window, slide: s * 0.667 })
  }
  const rack = new Batch()
  skiRack(rack)
  b.add(rack.geom(), 0xffffff, 0, 0, 0, 1, 1, 1, new T.Quaternion().setFromAxisAngle(V(0, 1, 0), Math.PI))
  b.box(graphite, 0, 1.973, 0, 0.31, 0.116, 1.34)
  tube(b, steel, 0.101, [
    [0, 1.999, 0.406],
    [0, 2.086, 0.08],
    [0, 2.249, -0.21],
    [0, 2.481, -0.347],
    [0, 2.865, -0.306],
    [0, 3.436, 0],
  ])
  // Curved cheek plates reinforce the gondola neck. Bolts sit through
  // both webs, with a wide foot bolted to the roof saddle.
  for (const s of [-1, 1]) {
    const x = s * 0.102
    b.box(graphite, x, 2.048, 0.063, 0.083, 0.103, 0.839)
    for (const z of [-0.234, 0.294]) b.line(silver, x, 2.082, z, x, 2.146, z, 0.036, 0.036, 6)
    tube(b, 0x8293a7, 0.024, [
      [x, 2.081, 0.302],
      [x, 2.277, -0.171],
      [x, 2.582, -0.289],
      [x, 2.928, -0.256],
      [x, 3.368, -0.037],
    ])
    for (let i = 0; i < 4; i++) b.box(ink, s * 0.723, 2.063, i * 0.113 - 0.19, 0.319, 0.022, 0.051)
    for (let j = 0; j < 3; j++) b.box(ink, s * 0.726, -0.151 + j * 0.041, 1.016, 0.34, 0.019, 0.015)
  }
  for (const [y, z] of [
    [2.073, 0.108],
    [2.411, -0.311],
    [2.85, -0.311],
    [3.268, -0.08],
  ])
    b.line(graphite, -0.123, y, z, 0.123, y, z, 0.037)
}

function tram(b, g, truck, doors) {
  padded(b, 0xbc1911, 0, -0.103, 0, 3.125, 0.232, 7.58, 0.092)
  b.box(graphite, 0, 0.015, 0, 3.108, 0.02, 7.5)
  // A reversible tram has a loading aperture on each side. Neither the
  // glazing nor the inner handrail runs across the opening.
  function wall(x, z, w, d) {
    padded(b, tomato, x, 0.327, z, w, 0.744, d, 0.06)
    b.box(ink, x, 0.715, z, w, 0.086, d)
    g.box(steel, x, 1.421, z, w < d ? 0.028 : w, 1.368, w < d ? d : 0.028)
  }
  padded(b, tomato, 0, 2.196, 0, 3.156, 0.291, 7.667, 0.135)
  padded(b, ink, 0, 2.044, 0, 3.147, 0.095, 7.617)
  for (const s of [-1, 1]) {
    b.box(gold, s * 1.553, 0.024, 0, 0.068, 0.017, 1.805)
    b.box(graphite, s * 1.596, 2.108, 0, 0.173, 0.123, 3.6)
    b.box(silver, s * 1.687, 2.104, 0, 0.014, 0.044, 3.526)
    for (const end of [-1, 1]) {
      wall(s * 1.513, end * 2.352, 0.122, 2.878)
      b.box(steel, s * 1.46, 0.96, end * 2.286, 0.033, 0.042, 2.742)
      b.line(gold, s * 1.407, 0.057, end * 0.949, s * 1.407, 2.049, end * 0.949, 0.022)
    }
    wall(0, s * 3.744, 3.074, 0.12)
    const frame = new Batch(),
      window = new Batch()
    padded(frame, tomato, 1.539, 0.36, s * 0.454, 0.088, 0.677, 0.891)
    frame.box(ink, 1.54, 0.715, s * 0.454, 0.092, 0.086, 0.891)
    for (const z of [0.024, 0.879]) frame.box(ink, 1.55, 1.032, s * z, 0.073, 1.973, 0.044)
    frame.box(steel, 1.474, 0.96, s * 0.454, 0.033, 0.042, 0.888)
    frame.box(silver, 1.556, 1.91, s * 0.454, 0.031, 0.023, 0.692)
    frame.box(0xcd2018, 1.586, 0.354, s * 0.455, 0.009, 0.544, 0.761)
    frame.line(silver, 1.598, 0.454, s * 0.14, 1.598, 0.621, s * 0.14, 0.023)
    frame.box(ink, 1.55, 1.981, s * 0.454, 0.105, 0.077, 0.906)
    frame.box(steel, 1.614, 1.984, s * 0.454, 0.123, 0.048, 0.074)
    window.box(steel, 1.539, 1.384, s * 0.454, 0.026, 1.293, 0.891)
    doors.push({ frame, window, slide: s * 0.916 })
    for (let j = -4; j <= 4; j++) {
      if (j === 0) continue
      b.box(ink, s * 1.55, 1.416, j * 0.913, 0.061, 1.313, 0.073)
      b.box(0x9b1a15, s * 1.576, 0.349, j * 0.913, 0.012, 0.621, 0.018)
      b.box(silver, s * 1.46, 1.91, j * 0.909, 0.031, 0.023, 0.692)
    }
    b.box(graphite, 0, 0.96, s * 3.696, 2.96, 0.039, 0.043)
    for (let i = -2; i <= 2; i++) b.box(ink, i * 0.709, 1.416, s * 3.75, 0.056, 1.325, 0.058)
    for (const j of [-1, 1]) {
      b.box(0x8c1513, s * 1.203, 0.324, j * 3.805, 0.338, 0.454, 0.033)
      for (let i = 0; i < 7; i++) b.box(ink, s * 1.203, 0.164 + i * 0.055, j * 3.826, 0.307, 0.022, 0.014)
    }
    b.box(0xc61911, 0, 2.397, s * 2.26, 1.751, 0.151, 0.583)
    b.box(ink, 0, 2.416, s * 2.549, 1.53, 0.083, 0.018)
    b.box(graphite, s * 0.441, 2.428, 0, 0.264, 0.169, 3.488)
    b.line(steel, s * 0.441, 2.453, -1.277, s * 0.441, 5.266, -0.492, 0.232, 0.181, 6)
    b.line(steel, s * 0.441, 2.453, 1.277, s * 0.441, 5.266, 0.492, 0.232, 0.181, 6)
    b.box(steel, s * 0.441, 2.866, 0, 0.34, 0.32, 2.43)
    b.box(steel, s * 0.441, 4.842, 0, 0.34, 0.32, 1.32)
    b.line(steel, s * 0.67, 2.52, -1.287, s * 0.67, 5.09, -0.56, 0.025)
    // The access ladder is fixed to the hanger. The two bogies
    // above it pitch with the track while the cabin stays vertical.
    const x = s * 0.64
    b.line(graphite, x, 2.51, 0.786, x, 5.044, 0.242, 0.027)
    b.line(graphite, x, 2.51, 1.287, x, 5.044, 0.743, 0.027)
    for (let j = 0; j < 10; j++) {
      const y = 2.61 + j * 0.258,
        z = 0.763 - 0.055 * j
      b.line(silver, x, y, z, x, y, z + 0.504, 0.018)
    }
    for (const side of [-1, 1]) {
      b.box(graphite, s * 0.446, 2.55, side * 1.209, 0.55, 0.125, 0.596)
      for (const z of [1.03, 1.36]) b.line(silver, x, 2.58, z * side, x, 2.662, z * side, 0.049, 0.049, 6)
      for (let i = 0; i < 5; i++) {
        const h = 2.897 + i * 0.483,
          z = 1.146 - i * 0.136
        b.line(graphite, s * 0.594, h, side * z, s * 0.674, h, side * z, 0.045, 0.045, 6)
      }
      truck.box(0x554f4d, s * 0.44, 5.374, side * 1.56, 0.113, 0.142, 1.883)
      truck.line(steel, s * 0.558, 5.532, side * 0.618, s * 0.558, 5.532, side * 2.51, 0.037)
      truck.line(graphite, s * 0.512, 5.311, side * 1.602, s * 0.512, 5.547, side * 1.602, 0.084)
    }
    truck.box(graphite, s * 0.333, 5.228, 0, 0.241, 0.215, 5.074)
    for (const side of [-1, 1]) {
      truck.box(steel, s * 0.333, 5.48, side * 1.571, 0.087, 0.361, 1.712)
      for (let i = 0; i < 4; i++) {
        const z = side * (2.203 - 0.431 * i)
        wheel(truck, s * 0.333, 5.665, z, 0.214)
        truck.line(steel, s * 0.433, 5.666, z, s * 0.514, 5.666, z, 0.043, 0.043, 6)
        truck.line(graphite, s * 0.478, 5.666, z, s * 0.478, 5.36, z + side * (i % 2 ? 0.146 : -0.146), 0.043)
      }
    }
  }
  truck.box(steel, 0, 5.23, 0, 1.316, 0.321, 1.974)
  truck.line(graphite, -0.714, 5.185, 0, 0.714, 5.185, 0, 0.197)
  truck.line(steel, -0.743, 5.185, 0, 0.743, 5.185, 0, 0.111, 0.111, 8)
  for (const s of [-1, 1]) {
    truck.line(steel, s * 0.628, 5.836, -0.619, s * 0.628, 5.836, 0.619, 0.019)
    for (const z of [-0.619, 0, 0.619]) truck.line(steel, s * 0.628, 5.33, z, s * 0.628, 5.836, z, 0.023)
  }
}

// The rigid pole and the draw line move independently. The drum, clamp and
// weight stay full size when tall spans pay out several metres more line.
function tow(b, truck, platter, jbar) {
  truck.line(graphite, 0, 0, -0.216, 0, 0, 0.216, 0.058)
  truck.line(steel, 0, -0.036, 0, 0, -0.138, 0, 0.047)
  truck.line(graphite, 0, -0.277, 0, 0, -0.431, 0, 0.052)
  for (const z of [-0.147, 0.147]) {
    truck.line(silver, 0, 0, z - 0.021, 0, 0, z + 0.021, 0.065)
    truck.line(ink, 0.054, 0, z, 0.078, 0, z, 0.019, 0.019, 6)
  }
  if (platter) {
    // Injection moulded saddle. A dished upper face, rolled lip and
    // radial webs are particularly visible in the loading shot from below.
    const dish = new Batch()
    const section = [
      [0, -0.048],
      [0.046, -0.048],
      [0.065, -0.032],
      [0.152, -0.026],
      [0.168, -0.034],
      [0.181, -0.019],
      [0.18, 0.001],
      [0.17, 0.008],
      [0.099, -0.002],
      [0.054, 0.006],
      [0.037, 0.031],
      [0, 0.031],
    ]
    dish.add(
      new T.LatheGeometry(
        section.map(([x, y]) => new T.Vector2(x, y)),
        32,
      ),
      gold,
    )
    dish.line(ink, 0, -0.063, 0, 0, -0.047, 0, 0.034, 0.042)
    dish.line(silver, 0, -0.071, 0, 0, -0.061, 0, 0.021, 0.021, 6)
    for (let i = 0; i < 10; i++) {
      const a = (i * Math.PI) / 5
      dish.box(0xea8615, 0.106 * Math.sin(a), -0.034, 0.106 * Math.cos(a), 0.008, 0.02, 0.114, -0.081, a)
    }
    // The leading lip clears the thighs as the rear lip takes weight.
    b.add(dish.geom(), 0xffffff, 0, 0, 0, 1, 1, 1, new T.Quaternion().setFromAxisAngle(V(1, 0, 0), 0.63))
  } else {
    const start = jbar ? 0.006 : 0.231
    b.line(steel, -0.543, 0, 0, start, 0, 0, 0.029)
    b.line(ink, -0.531, 0, 0, -0.046, 0, 0, 0.056)
    if (!jbar) b.line(ink, 0.035, 0, 0, start, 0, 0, 0.056)
    for (const x of [-0.544, -0.076]) b.line(tomato, x, 0, 0, x + 0.024, 0, 0, 0.057)
  }
  const [lower, upper] = towSleeve
  tube(b, silver, 0.023, [[0, 0, 0], [0, 0.021, 0.125], [0, 0.08, 0.267], lower.toArray()])
  b.line(steel, ...upper.toArray(), ...towEye.toArray(), 0.022)
  b.line(ink, ...lower.toArray(), ...upper.toArray(), 0.028)
  const rib = (color, f, width, r) => {
    const a = lower.clone().lerp(upper, f)
    const z = lower.clone().lerp(upper, f + width)
    b.line(color, ...a.toArray(), ...z.toArray(), r)
  }
  for (let i = 0; i <= 14; i++) rib(0x303943, i / 15, 0.018, 0.0295)
  for (const f of [0, 0.952]) rib(tomato, f, 0.048, 0.034)
  for (const f of [0.06, 0.922]) rib(gold, f, 0.015, 0.031)
  const end = upper.clone().lerp(towEye, 0.76)
  b.line(gold, ...end.toArray(), ...towEye.toArray(), 0.037)
  b.line(graphite, -0.04, towEye.y, towEye.z, 0.04, towEye.y, towEye.z, 0.041)
  b.line(silver, -0.045, towEye.y, towEye.z, 0.045, towEye.y, towEye.z, 0.018, 0.018, 6)
}

function towHardware(root, truck) {
  const reel = new Batch()
  padded(reel, gold, 0, 0, 0, 0.183, 0.32, 0.4, 0.068)
  reel.line(ink, -0.101, 0, 0, 0.101, 0, 0, 0.14, 0.14, 20)
  reel.line(0x465468, -0.109, 0, 0, 0.109, 0, 0, 0.106, 0.106, 16)
  reel.line(silver, -0.115, 0, 0, 0.115, 0, 0, 0.042, 0.042, 6)
  for (let i = 0; i < 5; i++) {
    const y = 0.077 * Math.cos((i * 2 * Math.PI) / 5),
      z = 0.077 * Math.sin((i * 2 * Math.PI) / 5)
    reel.line(steel, -0.113, y, z, 0.113, y, z, 0.009, 0.009, 6)
  }
  const housing = mesh(reel.geom(), hardware, truck, 0, -0.23, 0)
  housing.name = 'TowReel'
  housing.geometry.userData.shared = true
  const cord = new Batch().line(ink, 0, 0, 0, 0, 1, 0, 0.012, 0.012, 7)
  const line = mesh(cord.geom(), enamel, root)
  line.geometry.userData.shared = true
  line.name = 'TowLine'
}

const offside = V(0.496, 0.724, 0.271),
  up = V(0, 1, 0)
function fitTow(root, q, tow, grip) {
  const [frame, truck, cord] = root.children
  const pole = frame.children[0]
  const fit = tow?.fit ?? 0
  const scale = tow?.scale
  const slope = (tow?.pitch ?? 0) * fit
  frame.rotation.x = slope
  frame.scale.set(1, 1, 1)
  frame.position.set(0, -(tow?.drop ?? 0), 0)
  if (scale) {
    frame.scale.lerp(scale, fit)
    // passengers.fit pivots around the soles, 47 cm forward.
    frame.translateZ(0.47 * (1 - frame.scale.z))
  }
  pole.position.copy(tow?.origin ?? offside)
  pole.rotation.y = tow?.yaw ?? -0.37
  truck.position.set(grip.x - q.x, grip.h - q.y, grip.z - q.z).applyAxisAngle(up, -q.yaw)
  truck.rotation.x = grip.pitch ?? 0
  cord.position.set(0, -0.422, 0).applyQuaternion(truck.quaternion).add(truck.position)
  const tip = towEye
    .clone()
    .applyQuaternion(pole.quaternion)
    .add(pole.position)
    .multiply(frame.scale)
    .applyQuaternion(frame.quaternion)
    .add(frame.position)
    .sub(cord.position)
  cord.scale.y = tip.length()
  cord.quaternion.setFromUnitVectors(up, tip.normalize())
}

export function fitHanger(root, l, q, tow, grip = q) {
  if (l.surface) return fitTow(root, q, tow, grip)
  root.children[1].rotation.x = (q.pitch ?? 0) - (q.swing ?? 0)
}

const armLength = 0.16

// A short arm first swings the leaf clear of the body, then its upper pin
// rides along the track. Mirror the whole assembly on the return platform.
function tramHinge(leaf, end) {
  const b = new Batch()
  b.box(steel, 0, 0, (end * armLength) / 2, 0.052, 0.045, armLength)
  b.line(ink, 0, -0.037, 0, 0, 0.03, 0, 0.032)
  b.line(ink, 0, -0.03, end * armLength, 0, 0.062, end * armLength, 0.032)
  mesh(b.geom(), enamel, leaf, 1.64, 2.02, end * 0.454).geometry.userData.shared = true
  leaf.userData.side = 1
  const mirror = leaf.clone()
  mirror.rotation.y = Math.PI
  mirror.userData.side = -1
  leaf.parent.add(mirror)
}

export function movingDoor(root, fraction, side = 1) {
  const f = Math.max(0, Math.min(1, fraction))
  for (const leaf of root.children) {
    const { slide, side: face } = leaf.userData
    if (!slide) continue
    if (!face) {
      leaf.position.x = 0.114 * Math.min(1, f * 5)
      leaf.position.z = slide * Math.max(0, (f - 0.13) / 0.87)
      continue
    }
    const travel = face === side ? f : 0
    const end = Math.sign(slide),
      angle = (Math.min(1, travel * 4) * Math.PI) / 2
    const glide = (Math.abs(slide) - armLength) * Math.max(0, (travel - 0.25) / 0.75)
    leaf.children[2].rotation.y = -end * angle
    leaf.position.x = face * armLength * Math.sin(angle)
    leaf.position.z = face * end * (armLength * (1 - Math.cos(angle)) + glide)
  }
}

export function carriers() {
  const windows = glazing()
  const models = new Map()
  function model(type) {
    if (models.has(type)) return models.get(type)
    const body = new Batch(),
      truck = new Batch(),
      glass = new Batch(),
      doors = [],
      bar = new Batch(),
      root = group()
    if (type === 'cable_car') tram(body, glass, truck, doors)
    else if (type === 'gondola') gondola(body, glass, doors)
    else if (type === 'chair_lift' || type === 'six') chair(body, type === 'six' ? 6 : 5, bar)
    else tow(body, truck, type === 'platter', type === 'j-bar')
    if (!truck.i.length) grip(truck)
    const pivot = type === 'cable_car' ? 5.45 : ['gondola', 'chair_lift', 'six'].includes(type) ? 3.55 : 0
    const finish = !pivot || bar.i.length ? hardware : enamel
    const item = mesh(body.geom(), finish, pivot ? root : group(root))
    item.geometry.userData.shared = true
    if (!pivot) item.name = 'TowStick'
    const gear = truck.geom().translate(0, -pivot, 0)
    const hanger = mesh(gear, finish, root, 0, pivot, 0)
    hanger.geometry.userData.shared = true
    if (!pivot) towHardware(root, hanger)
    if (bar.i.length) {
      const rail = bar.geom().translate(0, -hingeY, -hingeZ)
      mesh(rail, hardware, root, 0, hingeY, hingeZ).geometry.userData.shared = true
    }
    if (glass.i.length) {
      const pane = mesh(glass.geom(), windows, root)
      pane.geometry.userData.shared = true
      pane.castShadow = false
    }
    for (const { frame, window, slide } of doors) {
      const leaf = group(root)
      leaf.userData.slide = slide
      mesh(frame.geom(), enamel, leaf).geometry.userData.shared = true
      const pane = mesh(window.geom(), windows, leaf)
      pane.geometry.userData.shared = true
      pane.castShadow = false
      if (type === 'cable_car') tramHinge(leaf, Math.sign(slide))
    }
    models.set(type, root)
    return root
  }
  function passing(type) {
    const carrier = model(type).clone()
    const reel = carrier.getObjectByName('TowReel')
    if (reel && typeof window !== 'undefined') {
      loadModel('tow-reel').then((file) => {
        const part = file?.getObjectByProperty('isMesh', true)
        if (!part) return
        reel.geometry = part.geometry
        reel.material = part.material
      })
    }
    return carrier
  }
  return { passing }
}
