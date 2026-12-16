import * as T from 'three/webgpu'
import {
  attribute,
  cameraWorldMatrix,
  modelWorldMatrixInverse,
  uniform,
  varying,
  vec3,
  vec4,
} from 'three/tsl'
import { Batch, V, clamp, mix } from './geometry.js'
import { bake, binding, jet, loft, shell, steel, textile, warm } from './snowgear.js'

// Original lunch props in metres. Every item is modelled around the point
// where it is held, with +Y up at rest and towards the lips when eaten. A
// glove presses on the side facing X, its fingers pointing along +Z.
// t is half the thickness between palm and thumb, w half the width.
export const held = {
  sandwich: { t: 0.031, w: 0.043, top: 0.115, base: -0.046, bites: 3 },
  chocolate: { t: 0.0075, w: 0.036, top: 0.108, base: -0.054, bites: 3 },
  apple: { t: 0.037, w: 0.037, top: 0.048, base: -0.022, bites: 3, round: true },
  water: { t: 0.034, w: 0.034, top: 0.146, base: -0.088, bites: 0, round: true },
  tea: { t: 0.037, w: 0.037, top: 0.043, base: -0.04, bites: 0, round: true },
}
// Hold these low so the glove leaves the end to be bitten clear.
const raised = { sandwich: 0.022, chocolate: 0.016, apple: 0.012 }
// Where an item sits against the palm, in the glove's own frame.
export const palmAt = (s, { t }) => V(-s * (0.043 + t), -0.102, 0.008)

const cache = new Map()
function piece(key, material, build) {
  if (!cache.has(key)) cache.set(key, bake(build(new Batch()), null, material))
  return cache.get(key).clone()
}

// A box with soft edges, dense enough to take a bite out of.
function soft(b, color, x, y, z, w, h, d, r, q, n = 6) {
  const g = new T.BoxGeometry(w, h, d, ...(Array.isArray(n) ? n : [n, n, n]))
  const { position, normal } = g.attributes
  const p = V(),
    core = V(),
    half = V(w / 2, h / 2, d / 2)
  for (let i = 0; i < position.count; i++) {
    p.fromBufferAttribute(position, i)
    core.set(
      clamp(p.x, r - half.x, half.x - r),
      clamp(p.y, r - half.y, half.y - r),
      clamp(p.z, r - half.z, half.z - r),
    )
    p.sub(core)
    if (p.lengthSq() > 1e-12) p.normalize()
    else p.fromBufferAttribute(normal, i)
    normal.setXYZ(i, p.x, p.y, p.z)
    p.multiplyScalar(r).add(core)
    position.setXYZ(i, p.x, p.y, p.z)
  }
  return b.add(g, color, x, y, z, 1, 1, 1, q)
}

const shade = new T.Color()
function tint(b, start, paint) {
  for (let i = start; i < b.p.length; i += 3) {
    shade.setRGB(b.c[i], b.c[i + 1], b.c[i + 2])
    paint(shade, b.p[i], b.p[i + 1], b.p[i + 2])
    shade.toArray(b.c, i)
  }
}

// Push the surface down to the far side of each bite, leaving tooth marks.
function scoop(b, start, bites, crumb) {
  const flesh = new T.Color(crumb)
  for (const [x, y, z, r] of bites)
    for (let i = start; i < b.p.length; i += 3) {
      const u = b.p[i] - x,
        v = b.p[i + 1] - y,
        w = b.p[i + 2] - z
      const edge = r * (1 + 0.045 * Math.cos(7 * Math.atan2(w, u)))
      const flat = Math.hypot(u, w)
      if (flat >= edge) continue
      const low = -Math.sqrt(edge * edge - flat * flat)
      if (v <= low) continue
      b.p[i + 1] = y + low
      b.n[i] = -u / edge
      b.n[i + 1] = -low / edge
      b.n[i + 2] = -w / edge
      if (crumb !== undefined) flesh.toArray(b.c, i)
    }
}
// Successive mouthfuls move across the top, then into the middle.
const mouthful = (top, n) =>
  [
    [0, top + 0.012, -0.017, 0.036],
    [0, top + 0.007, 0.019, 0.036],
    [0, top - 0.013, -0.002, 0.038],
  ].slice(0, n)
// The highest point left for the next bite.
export const tipAfter = (food, n) => {
  const { top } = held[food]
  if (food === 'sandwich') return top - [0, 0.008, 0.027, 0.046][n]
  if (food === 'chocolate') return top - 0.025 * n
  return food === 'apple' ? top - [0, 0.015, 0.021, 0.028][n] : top
}

function sandwich(b, bites) {
  const marks = mouthful(0.093, bites)
  for (const s of [-1, 1]) {
    const start = b.p.length
    soft(b, 0xc98743, s * 0.0175, 0.015, 0, 0.0215, 0.152, 0.078, 0.0104, undefined, [4, 16, 12])
    tint(b, start, (c, x, y, z) => {
      const crust = clamp((s * x - 0.0165) / 0.009)
      const bake = 0.86 + 0.14 * Math.sin(y * 71 + s) * Math.cos(z * 88 + 2 * s)
      const flour = clamp(Math.sin(y * 143 + z * 61) * Math.sin(z * 171 - y * 37) * 2 - 0.9) * crust
      c.lerp(shade2.set(0xf3dcae), 1 - crust).multiplyScalar(bake)
      c.lerp(shade2.set(0xfff0d8), 0.4 * flour)
    })
    scoop(b, start, marks, 0xf6e5c0)
  }
  // Ham folds out past the cheese. The salad stays ragged at the edge.
  for (const [color, x, width, length, wave] of [
    [0x6f9c35, -0.0062, 0.089, 0.15, 0.0026],
    [0xf2c657, -0.0016, 0.079, 0.15, 0.0007],
    [0xc9596a, 0.0028, 0.084, 0.151, 0.0021],
    [0xe08c8f, 0.0066, 0.081, 0.149, 0.0015],
  ]) {
    const start = b.p.length
    soft(b, color, x, 0.015, 0, 0.005, length, width, 0.0022, undefined, [1, 16, 12])
    for (let i = start; i < b.p.length; i += 3) {
      const y = b.p[i + 1],
        z = b.p[i + 2]
      const rim = clamp((Math.abs(z) - 0.031) / 0.01)
      b.p[i] += wave * rim * Math.sin(y * 190 + x * 900 + Math.sign(z))
      b.p[i + 2] += Math.sign(z) * wave * rim * Math.sin(y * 120 + x * 500)
      const k = 0.88 + 0.12 * Math.sin(y * 120 + z * 80)
      for (let a = 0; a < 3; a++) b.c[i + a] *= k
    }
    scoop(b, start, marks)
  }
  wrapper(b, 0xefe6d2, 0x2c7a72)
  return b
}
const shade2 = new T.Color()

// Waxed paper folded round the lower half, with a torn top edge.
function wrapper(b, paper, ink) {
  const rows = [
    [-0.068, 0.004, 0.006],
    [-0.067, 0.025, 0.038],
    [-0.06, 0.0285, 0.0415],
    [-0.04, 0.0298, 0.043],
    [-0.018, 0.0302, 0.0432, 0, ink],
    [-0.012, 0.0302, 0.0432, 0, ink],
    [0.004, 0.0306, 0.0436],
    [0.018, 0.0318, 0.0456],
    [0.0175, 0.0306, 0.0442],
  ]
  const n = 36,
    start = b.p.length
  const wrap = new Batch()
  loft(wrap, paper, rows, n)
  for (let i = 0; i < wrap.p.length; i += 3) {
    // Square off the loft so the paper follows the bread.
    const row = Math.floor(i / 3 / n),
      [, w, d] = rows[row]
    const a = ((i / 3) % n) * ((Math.PI * 2) / n)
    const u = Math.sin(a),
      v = Math.cos(a)
    const k = 1 / Math.pow(Math.abs(u) ** 5 + Math.abs(v) ** 5, 0.2)
    wrap.p[i] = u * k * w + 0.0004 * Math.sin(7 * a + row * 2)
    wrap.p[i + 2] = v * k * d + 0.0006 * Math.sin(5 * a - row)
    if (row > 6) wrap.p[i + 1] += 0.004 * Math.sin(3 * a + 1) + 0.0022 * Math.sin(8 * a)
  }
  const g = wrap.geom()
  g.computeVertexNormals()
  b.add(g, 0xffffff)
  return start
}

function chocolate(b, bites) {
  const base = -0.066,
    top = 0.092
  const rows = 6 - bites
  // Six rows of three squares, each with a bevelled face on both sides.
  const row = (top - base) / 6.3
  for (let j = 0; j < rows; j++) {
    const y = base + 0.006 + (j + 0.5) * row
    soft(b, 0x3b1a0f, 0, y, 0, 0.0066, row + 0.0006, 0.066, 0.0012, undefined, 2)
    for (let k = -1; k <= 1; k++)
      if (j < rows - 1 || !bites || k !== (bites % 3) - 1)
        soft(b, 0x572a18, 0, y, k * 0.0215, 0.0126, row - 0.0036, 0.0184, 0.0024, undefined, 3)
  }
  // Silver foil peeled back above a printed paper sleeve.
  const peel = new Batch(),
    n = 30,
    ring = [
      [-0.07, 0.002, 0.034, 0x195b50],
      [-0.0695, 0.0074, 0.0362, 0x195b50],
      [-0.032, 0.0077, 0.0366, 0x195b50],
      [-0.029, 0.0077, 0.0366, 0xd8a944],
      [-0.025, 0.0077, 0.0366, 0xd8a944],
      [-0.024, 0.0077, 0.0366, 0x195b50],
      [-0.002, 0.0078, 0.0367, 0x195b50],
      [-0.001, 0.0074, 0.0357, 0xcdd5de],
      [0.011, 0.0093, 0.0376, 0xe8edf3],
      [0.015, 0.0128, 0.0405, 0xaab4c2],
    ]
  loft(
    peel,
    0xffffff,
    ring.map(([y, w, d, c]) => [y, w, d, 0, c]),
    n,
  )
  for (let i = 0; i < peel.p.length; i += 3) {
    const r = Math.floor(i / 3 / n),
      a = ((i / 3) % n) * ((Math.PI * 2) / n)
    const u = Math.sin(a),
      v = Math.cos(a),
      k = 1 / Math.pow(Math.abs(u) ** 7 + Math.abs(v) ** 7, 1 / 7)
    peel.p[i] = u * k * ring[r][1]
    peel.p[i + 2] = v * k * ring[r][2]
    if (r > 7) {
      const crumple = Math.sin(a * 9 + r) + Math.sin(a * 14 - 2 * r)
      peel.p[i] += 0.0011 * crumple
      peel.p[i + 1] += 0.0028 * crumple
    }
  }
  const g = peel.geom()
  g.computeVertexNormals()
  return b.add(g, 0xffffff)
}

function apple(b, bites) {
  const r = 0.0372,
    g = new T.SphereGeometry(r, 40, 30)
  const { position } = g.attributes
  for (let i = 0; i < position.count; i++) {
    const x = position.getX(i),
      y = position.getY(i),
      z = position.getZ(i)
    const flat = Math.hypot(x, z) / r
    const dimple = Math.exp(-((flat / 0.29) ** 2)) * (y > 0 ? 0.0115 : 0.0065)
    const lobes = 1 + 0.018 * Math.cos(5 * Math.atan2(z, x)) * clamp(-y / r)
    position.setXYZ(
      i,
      x * lobes * (1 + 0.1 * (y / r)),
      y * 0.94 - Math.sign(y) * dimple,
      z * lobes * (1 + 0.1 * (y / r)),
    )
  }
  g.computeVertexNormals()
  // Lay the stem towards the thumb so the bitten cheek faces the lips.
  const q = new T.Quaternion().setFromUnitVectors(V(0, 1, 0), V(0.1, 0.55, -0.83).normalize())
  const start = b.p.length
  b.add(g, 0xb41d22, 0, 0, 0, 1, 1, 1, q)
  const stem = V(0, 1, 0).applyQuaternion(q),
    p = V()
  tint(b, start, (c, x, y, z) => {
    p.set(x, y, z)
    const up = p.dot(stem) / r
    const side = Math.atan2(x, y - z)
    const streak = 0.5 + 0.5 * Math.sin(side * 23 + 3 * Math.sin(side * 7))
    const blush = clamp(0.66 + 0.44 * Math.sin(side + 0.6) - 0.42 * Math.max(0, up) + 0.17 * streak)
    c.set(0xd9b23f).lerp(shade2.set(0xb3161f), blush)
    c.multiplyScalar(1 - 0.5 * clamp((up - 0.64) / 0.2) * clamp(1 - (p.length() / r - 0.5) * 1.4))
  })
  const marks = [
    [0.003, 0.05, -0.004, 0.028],
    [-0.015, 0.041, 0.013, 0.026],
    [0.017, 0.036, 0.011, 0.026],
  ].slice(0, bites)
  scoop(b, start, marks, 0xf7ecc0)
  const a = stem.clone().multiplyScalar(0.024),
    c = stem
      .clone()
      .multiplyScalar(0.046)
      .add(V(0.004, 0.002, 0))
  b.line(0x5a3a1c, a.x, a.y, a.z, c.x, c.y, c.z, 0.0016, 0.0021, 7)
  b.ball(0x4f8a2d, c.x + 0.011, c.y, c.z + 0.002, 0.013, 0.0016, 0.0058, 0, 0.3, 0.35)
  return b
}

function ringOf(b, rows, n = 30) {
  loft(
    b,
    0xffffff,
    rows.map(([y, r, c, ao = 1]) => [y, r, r, 0, c, ao]),
    n,
  )
  return b
}
function water(b) {
  const blue = 0x1b7f9e
  ringOf(b, [
    [-0.089, 0.002, jet],
    [-0.088, 0.029, jet],
    [-0.083, 0.0328, jet],
    [-0.078, 0.0335, blue],
    [-0.03, 0.0335, blue],
    [-0.026, 0.0322, blue, 0.7],
    [-0.02, 0.0322, blue, 0.7],
    [-0.016, 0.0335, blue],
    [0.052, 0.0335, blue],
    [0.054, 0.0337, warm],
    [0.063, 0.0337, warm],
    [0.065, 0.0335, blue],
    [0.083, 0.032, blue],
    [0.1, 0.0225, blue],
    [0.106, 0.0205, jet, 0.8],
    [0.126, 0.0205, 0x2c3544],
    [0.129, 0.0165, 0x2c3544],
    [0.13, 0.0095, 0x2c3544],
    [0.142, 0.0082, 0xdfe7ef],
    [0.146, 0.0063, 0xdfe7ef],
    [0.1455, 0.0022, jet],
  ])
  // An embossed ridge line below the cream band.
  const ridge = [-0.9, 0.012, -0.55, 0.033, -0.36, 0.021, 0, 0.047, 0.3, 0.022, 0.52, 0.031, 0.9, 0.01]
  for (let i = 2; i < ridge.length; i += 2) {
    const at = (a, y) => [0.0336 * Math.sin(a), y, 0.0336 * Math.cos(a)]
    b.line(warm, ...at(ridge[i - 2], ridge[i - 1]), ...at(ridge[i], ridge[i + 1]), 0.0011, 0.0011, 5)
  }
  return b
}

// The flask lid doubles as a cup. The tea stays level in the shader-free
// version: its surface is recessed far enough to hide at a small tilt.
function cup(b) {
  return ringOf(b, [
    [-0.04, 0.002, jet],
    [-0.0395, 0.028, jet],
    [-0.035, 0.0308, steel],
    [-0.027, 0.0324, steel],
    [-0.025, 0.0334, 0xbe3a26],
    [0.016, 0.0362, 0xbe3a26],
    [0.018, 0.0358, 0xc8d3df],
    [0.041, 0.0372, 0xc8d3df],
    [0.043, 0.0366, 0xeef3f8],
    [0.042, 0.0346, 0xeef3f8],
    [0.026, 0.0332, 0x8f9baa, 0.8],
    [0.024, 0.033, 0x7a3410],
    [0.0242, 0.031, 0x9c4a17],
    [0.0242, 0.002, 0xa9541b],
  ])
}

export function food(kind, bites = 0) {
  const n = Math.min(bites, held[kind].bites)
  const build = { sandwich, chocolate, apple, water, tea: cup }[kind]
  return piece(kind + n, kind === 'sandwich' ? crumb : shell, (b) => {
    build(b, n)
    if (raised[kind]) for (let i = 1; i < b.p.length; i += 3) b.p[i] += raised[kind]
    return b
  })
}
// Bread keeps the fine weave's grain without its sheen.
const crumb = new T.MeshStandardMaterial({
  vertexColors: true,
  side: T.DoubleSide,
  roughness: 0.83,
  metalness: 0,
})

export const thermos = () =>
  piece('thermos', shell, (b) => {
    ringOf(b, [
      [0, 0.002, jet],
      [0.001, 0.036, jet],
      [0.012, 0.0385, jet],
      [0.014, 0.0378, steel],
      [0.05, 0.038, 0xc8d3df],
      [0.052, 0.0386, 0xbe3a26],
      [0.168, 0.0386, 0xbe3a26],
      [0.17, 0.038, 0xc8d3df],
      [0.198, 0.0375, 0xc8d3df],
      [0.214, 0.0298, 0xaab7c6],
      [0.218, 0.0268, steel, 0.7],
      [0.222, 0.0254, 0x2b3341],
      [0.243, 0.0246, 0x2b3341],
      [0.247, 0.0205, 0x39445a],
      [0.2475, 0.002, 0x39445a],
    ])
    b.box(0xbe3a26, 0, 0.251, 0, 0.018, 0.007, 0.032)
    for (const [i, h] of [0.028, 0.051, 0.037].entries())
      b.line(
        warm,
        -0.013 + i * 0.013,
        0.084,
        0.037,
        -0.007 + i * 0.013,
        0.084 + h * 0.62,
        0.0375,
        0.0016,
        0.0005,
        5,
      )
    // A strap handle on two collars.
    b.line(jet, 0, 0.061, -0.037, 0, 0.071, -0.066, 0.006, 0.006, 8)
    b.line(jet, 0, 0.071, -0.066, 0, 0.15, -0.066, 0.006, 0.006, 8)
    b.line(jet, 0, 0.15, -0.066, 0, 0.16, -0.037, 0.006, 0.006, 8)
    return b
  })

// A travel cloth with a woven check and a short fringe. The plane itself
// is laid on the snow by the scene.
export const clothSize = [0.6, 0.44]
export const cloth = () =>
  piece('cloth', textile, (b) => {
    const [w, d] = clothSize,
      n = 15,
      m = 11
    const cream = new T.Color(0xf6ead3),
      red = new T.Color(0xb72f2b)
    for (const top of [1, 0]) {
      for (let i = 0; i < n; i++)
        for (let j = 0; j < m; j++) {
          const stripe = (i % 2) + (j % 2)
          const rim = !i || !j || i === n - 1 || j === m - 1
          const c = rim ? red : cream.clone().lerp(red, stripe * 0.43)
          if (!top) c.multiplyScalar(0.5)
          const k = b.p.length / 3
          for (const [u, v] of [
            [0, 0],
            [1, 0],
            [1, 1],
            [0, 1],
          ]) {
            const x = ((i + u) / n - 0.5) * w,
              z = ((j + v) / m - 0.5) * d
            b.p.push(x, top * 0.006, z)
            b.n.push(0, top ? 1 : -1, 0)
            b.c.push(c.r, c.g, c.b)
          }
          b.i.push(k, k + 2, k + 1, k, k + 3, k + 2)
        }
    }
    for (let j = 0; j < 34; j++) {
      const z = (j / 33 - 0.5) * (d - 0.01)
      for (const s of [-1, 1])
        b.line(
          0xe9d9bb,
          (s * w) / 2,
          0.004,
          z,
          s * (w / 2 + 0.019),
          0.003,
          z + 0.003 * Math.sin(j * 5),
          0.0022,
          0.0014,
          5,
        )
    }
    return b
  })

// What else came out of the bag: half a panino still wrapped, a tin of
// clementine segments, a folded napkin and the flask's stopper ring.
export const extras = () =>
  piece('extras', crumb, (b) => {
    const tin = new Batch()
    const n = 32
    const rows = [
      [0, 0.002, 0x2b4d63],
      [0.001, 0.052, 0x2b4d63],
      [0.034, 0.0555, 0x386781],
      [0.036, 0.057, 0xb9c7d4],
      [0.035, 0.054, 0xb9c7d4],
      [0.008, 0.051, 0x96a5b5],
      [0.0075, 0.002, 0x96a5b5],
    ]
    loft(
      tin,
      0xffffff,
      rows.map(([y, r, c]) => [y, r, r * 0.78, 0, c]),
      n,
    )
    b.add(tin.geom(), 0xffffff, -0.18, 0.006, 0.09)
    for (let i = 0; i < 7; i++) {
      const a = i * 0.9
      b.ball(
        i % 3 ? 0xf08a1d : 0xf7a23a,
        -0.18 + 0.027 * Math.cos(a),
        0.026,
        0.09 + 0.02 * Math.sin(a),
        0.017,
        0.0095,
        0.0085,
        0.2,
        a,
        0.1,
      )
    }
    const peel = (x, z, r) => b.ball(0xe77716, x, 0.011, z, 0.019, 0.0035, 0.013, 0.16, r, 0.2)
    peel(-0.09, 0.16, 0.4)
    peel(-0.104, 0.137, 1.7)
    soft(
      b,
      0xf5f1e6,
      0.02,
      0.0095,
      0.13,
      0.1,
      0.006,
      0.075,
      0.0028,
      new T.Quaternion().setFromAxisAngle(V(0, 1, 0), 0.24),
      3,
    )
    b.line(0x2c7a72, -0.017, 0.0132, 0.169, 0.079, 0.0132, 0.145, 0.0012, 0.0012, 5)
    return b
  })

// Flat on its back panel, the pack makes a seat 17 cm above the snow.
// Both lid and base show past the rider's hips.
export const packSize = { width: 0.56, depth: 0.31, height: 0.165 }
const dyes = [0x24506b, 0x8d3a2b, 0x2b3f66, 0x1f6660, 0x9a5c22, 0x2d6b4a, 0x7a3560, 0x30506e]
export const pack = (dye = 0) =>
  piece('pack' + dye, textile, (b) => {
    const { width, depth, height } = packSize
    const c = dyes[dye % dyes.length]
    const dark = new T.Color(c).multiplyScalar(0.55)
    const start = b.p.length
    soft(b, c, -0.03, height / 2 - 0.002, 0, width - 0.11, height - 0.004, depth, 0.052, undefined, 14)
    soft(b, dark, 0.212, height / 2 + 0.004, 0, 0.125, height - 0.03, depth - 0.02, 0.049, undefined, 12)
    soft(b, dark, -0.06, 0.052, 0.137, 0.24, 0.08, 0.06, 0.027, undefined, 8)
    for (const s of [-1, 1])
      soft(b, 0x1d2634, -0.05, height - 0.007, s * 0.085, 0.36, 0.017, 0.057, 0.008, undefined, [12, 2, 4])
    for (let i = start; i < b.p.length; i += 3) {
      const [x, y, z] = [b.p[i], b.p[i + 1], b.p[i + 2]]
      // Press a hollow under the sitter and bulge the load out below it.
      const under = Math.exp(-((x / 0.17) ** 2))
      b.p[i + 1] -= 0.017 * under * clamp(y / height)
      b.p[i + 2] += Math.sign(z) * 0.011 * under * clamp(1 - Math.abs(y / height - 0.42) * 2)
      const crease = 0.9 + 0.1 * Math.sin(38 * x + 9 * Math.sin(y * 30 + z * 11))
      for (let k = 0; k < 3; k++) b.c[i + k] *= crease
    }
    // Compression straps, buckles and a warm zip pull on each face.
    for (const x of [-0.185, 0.115])
      for (const s of [-1, 1]) {
        const z = s * (depth / 2 + 0.006)
        b.box(jet, x, height * 0.47, z, 0.021, height * 0.67, 0.006)
        b.box(binding, x, height * 0.56, z + s * 0.005, 0.033, 0.026, 0.008)
        b.box(0x596579, x, height * 0.56, z + s * 0.01, 0.018, 0.014, 0.004)
      }
    b.line(0x111824, 0.149, 0.026, 0.139, 0.149, 0.142, 0.139, 0.0035, 0.0035, 6)
    b.line(0xffaf13, 0.15, 0.132, 0.143, 0.153, 0.102, 0.153, 0.0034, 0.0026, 6)
    b.line(0x111824, -0.168, 0.076, 0.1685, 0.052, 0.076, 0.1685, 0.0028, 0.0028, 6)
    b.line(0xffaf13, 0.048, 0.076, 0.17, 0.052, 0.049, 0.174, 0.003, 0.0024, 6)
    // Shoulder straps lie folded along the back panel, the haul loop at the lid.
    for (const s of [-1, 1]) {
      b.line(jet, -0.23, height - 0.004, s * 0.085, -0.284, 0.094, s * 0.1, 0.009, 0.007, 7)
    }
    b.line(jet, 0.262, 0.118, -0.034, 0.297, 0.112, -0.02, 0.0055, 0.0055, 7)
    b.line(jet, 0.297, 0.112, -0.02, 0.297, 0.112, 0.02, 0.0055, 0.0055, 7)
    b.line(jet, 0.297, 0.112, 0.02, 0.262, 0.118, 0.034, 0.0055, 0.0055, 7)
    return b
  })

// Accordion foam. The fold lines run across the thighs.
export const padSize = [0.44, 0.33, 0.016]
export const pad = () =>
  piece('pad', textile, (b) => {
    const [w, d, h] = padSize
    const g = new T.BoxGeometry(w, h, d, 44, 1, 48)
    const { position } = g.attributes
    for (let i = 0; i < position.count; i++) {
      const x = position.getX(i),
        z = position.getZ(i)
      const cell = Math.cos((x / 0.0275) * Math.PI) * 0.5 + Math.cos((z / 0.0275) * Math.PI) * 0.5
      const press = 0.017 * Math.exp(-((x / 0.17) ** 2))
      position.setY(i, position.getY(i) + 0.0035 * cell - press)
    }
    g.computeVertexNormals()
    const start = b.p.length
    b.add(g, 0xe8a51f)
    tint(b, start, (c, x, y) => {
      if (y < -0.004 - 0.017 * Math.exp(-((x / 0.17) ** 2))) c.set(0x4a5463)
    })
    return b
  })

// The helmet rests crown down on the snow. One colour per rider.
const shells = [0x2b313d, 0xd9dde2, 0x2a7f86, 0xe9e4da]
export const helmet = (rider = 0) =>
  piece('helmet' + rider, shell, (b) => {
    const c = shells[rider % shells.length]
    loft(
      b,
      c,
      [
        [0.002, 0.002],
        [0.006, 0.044, 0.056],
        [0.024, 0.08, 0.1],
        [0.053, 0.108, 0.129],
        [0.092, 0.124, 0.145],
        [0.128, 0.131, 0.151],
        [0.149, 0.13, 0.15],
        [0.153, 0.124, 0.144, 0, 0x141a25],
        [0.146, 0.112, 0.131, 0, 0x222b3a],
        [0.098, 0.103, 0.121, 0, 0x2e394b],
        [0.05, 0.077, 0.092, 0, 0x263041, 0.75],
        [0.034, 0.002, 0.002, 0, 0x1b2330, 0.65],
      ],
      34,
    )
    for (const s of [-1, 1]) {
      for (let i = 0; i < 3; i++)
        b.ball(
          0x10151f,
          s * (0.052 + 0.017 * i),
          0.029 + 0.02 * i,
          -0.035,
          0.0095,
          0.005,
          0.026,
          0,
          0,
          s * 0.8,
        )
      b.ball(0x222b3a, s * 0.12, 0.172, -0.01, 0.014, 0.043, 0.037)
      b.line(jet, s * 0.118, 0.199, 0.004, s * 0.051, 0.163, 0.11, 0.006, 0.005, 6)
    }
    b.line(jet, -0.051, 0.163, 0.11, 0.051, 0.163, 0.11, 0.005, 0.005, 6)
    b.box(0xffaf13, 0, 0.163, 0.113, 0.028, 0.013, 0.01)
    // Goggles stay buckled round the outside, lens facing the valley.
    loft(
      b,
      0x1b2433,
      [
        [0.093, 0.1265, 0.1475],
        [0.095, 0.1305, 0.1515],
        [0.124, 0.1345, 0.1545],
        [0.126, 0.1315, 0.1515],
      ],
      34,
    )
    const rim = [],
      bright = [0x9c3b06, 0xf08a12, 0xffc443, 0xffe29a]
    for (let i = -6; i <= 6; i++) rim.push((i / 6) * 0.82)
    for (let i = 1; i < rim.length; i++) {
      const a = (rim[i - 1] + rim[i]) / 2,
        edge = Math.abs(i - 6.5) > 5
      for (let j = 0; j < 4; j++)
        b.box(
          edge ? jet : bright[j],
          0.137 * Math.sin(a),
          0.081 + 0.0155 * j,
          0.163 * Math.cos(a) + 0.002,
          0.0255,
          0.0158,
          0.012,
          0,
          a,
        )
      for (const y of [0.0705, 0.1385])
        b.box(jet, 0.136 * Math.sin(a), y, 0.161 * Math.cos(a), 0.027, 0.0085, 0.019, 0, a)
    }
    return b
  })

// The riding gloves have open fingers. Close them round a given item:
// four fingers over its far edge, the thumb over the near one.
export const grip = (s, kind) =>
  piece('grip' + s + kind, textile, (b) => {
    const { t, w, round } = held[kind]
    const at = palmAt(s, held[kind])
    b.line(binding, 0, 0.045, 0, 0, -0.05, 0.001, 0.069, 0.054)
    b.line(jet, 0, -0.024, 0, 0, -0.039, 0.001, 0.067, 0.065)
    b.ball(0x212632, 0, -0.091, 0.012, 0.043, 0.056, 0.057)
    b.box(0x515a6b, 0.058 * s, -0.012, 0, 0.012, 0.019, 0.096)
    b.box(0xc8d0db, 0.066 * s, -0.011, 0.024, 0.01, 0.021, 0.023)
    b.box(0x28303e, 0.038 * s, -0.079, 0.012, 0.013, 0.038, 0.061)
    const r = 0.0155
    // Coordinates round the item: out from the palm, then along the fingers.
    const point = (out, along) => [at.x - s * out, at.y - along]
    const path = round
      ? [38, 74, 110, 146].map((a) => {
          const k = (a * Math.PI) / 180
          return point(-Math.cos(k) * (t + r), Math.sin(k) * (w + r))
        })
      : [
          point(-t - r * 0.9, w * 0.34),
          point(-t - r * 0.8, w * 0.92),
          point(-t * 0.35, w + r),
          point(t * 0.75 + 0.004, w + r * 0.72),
        ]
    for (let j = 0; j < 4; j++) {
      const z = (j - 1.5) * 0.026 + 0.011
      const start = [s * 0.008, -0.106]
      const bones = [start, ...path]
      const count = j === 0 ? bones.length - 1 : bones.length
      for (let i = 1; i < count; i++) {
        const taper = mix(0.018, 0.0135, i / 4)
        b.line(i % 2 ? 0x141b26 : 0x1a2230, ...bones[i - 1], z, ...bones[i], z, taper, taper * 0.95, 7)
        b.ball(0x141b26, ...bones[i], z, taper, taper, taper)
      }
      b.ball(0x364050, s * 0.032, -0.113, z, 0.012, 0.016, 0.014)
    }
    const near = round
      ? [-62, -104, -138].map((a) => {
          const k = (a * Math.PI) / 180
          return point(-Math.cos(k) * (t + r + 0.002), Math.sin(k) * (w + r + 0.002))
        })
      : [point(-t * 0.6, -w - r), point(t + 0.006, -w - r * 0.7), point(t + r, -w * 0.28)]
    const thumb = [[-s * 0.012, -0.05, 0.036], ...near.map(([x, y], i) => [x, y, 0.047 + 0.004 * i])]
    for (let i = 1; i < thumb.length; i++) {
      b.line(jet, ...thumb[i - 1], ...thumb[i], 0.0195 - 0.0015 * i, 0.0185 - 0.0015 * i, 8)
      b.ball(jet, ...thumb[i], 0.0185 - 0.0015 * i, 0.0185 - 0.0015 * i, 0.0185 - 0.0015 * i)
    }
    return b
  })

// Wisps off the hot tea. Soft quads rise and fade on the GPU against the
// game's own clock, so a paused lunch holds still.
export function wisps(count = 7) {
  const p = [],
    puff = [],
    index = [],
    corner = []
  for (let i = 0; i < count; i++) {
    for (const [u, v] of [
      [-1, -1],
      [1, -1],
      [1, 1],
      [-1, 1],
    ]) {
      p.push(0, 0, 0)
      corner.push(u, v)
      puff.push(i / count, (i * 0.618) % 1)
    }
    const k = i * 4
    index.push(k, k + 1, k + 2, k, k + 2, k + 3)
  }
  const g = new T.BufferGeometry()
  g.setAttribute('position', new T.Float32BufferAttribute(p, 3))
  g.setAttribute('corner', new T.Float32BufferAttribute(corner, 2))
  g.setAttribute('puff', new T.Float32BufferAttribute(puff, 2))
  g.setIndex(index)
  const clock = uniform(0)
  const flat = attribute('corner', 'vec2'),
    data = attribute('puff', 'vec2')
  const age = clock.mul(0.29).add(data.x).fract()
  const sway = age.mul(5.1).add(data.y.mul(6.28)).add(clock.mul(0.7)).sin()
  const size = age.mul(0.03).add(0.011)
  const across = modelWorldMatrixInverse.mul(vec4(cameraWorldMatrix.element(0).xyz, 0)).xyz,
    rise = modelWorldMatrixInverse.mul(vec4(cameraWorldMatrix.element(1).xyz, 0)).xyz
  const m = new T.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, side: T.DoubleSide })
  m.positionNode = vec3(sway.mul(age.mul(0.028).add(0.006)), age.mul(0.21), data.y.sub(0.5).mul(0.03))
    .add(across.mul(flat.x.mul(size)))
    .add(rise.mul(flat.y.mul(size).mul(1.5)))
  m.colorNode = vec3(0.96, 0.97, 1)
  const soft = varying(flat).length().smoothstep(0, 1).oneMinus()
  m.opacityNode = soft.mul(soft).mul(age.smoothstep(0, 0.14)).mul(age.oneMinus()).mul(0.42)
  const cloud = new T.Mesh(g, m)
  cloud.name = 'PicnicSteam'
  cloud.frustumCulled = false
  cloud.userData.clock = clock
  return cloud
}
