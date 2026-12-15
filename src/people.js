import * as T from 'three/webgpu'
import { Batch, group, V, clamp } from './geometry.js'

const navy = 0x162538,
  jet = 0x141821,
  binding = 0x222734,
  steel = 0x98a7ba,
  warm = 0xffe6cb,
  saffron = 0xffaf13
const outfits = [0xf03a0c, 0x018997, 0xffb315, 0xdb1935, 0x0c63d8, 0x71368e, 0x237169, 0xec6626]
const textile = new T.MeshPhongMaterial({
  vertexColors: true,
  side: T.DoubleSide,
  shininess: 14,
  specular: 0x252334,
})
const shell = new T.MeshPhongMaterial({
  vertexColors: true,
  side: T.DoubleSide,
  shininess: 34,
  specular: 0x5e6882,
})
const lens = new T.MeshPhongMaterial({ vertexColors: true, side: T.DoubleSide, shininess: 48, specular: 0xe5cebc })
const down = V(0, -1, 0),
  delta = V()
function bake(b, owner, mat) {
  const mesh = b.bake(owner)
  if (mat) mesh.material = mat
  mesh.geometry.userData.shared = true
  return mesh
}

// Build connected fabric rings. Tension lines spiral down the sleeves and trousers.
// Ring fields: height, half-width, depth, fore/aft offset, color, occlusion, lateral offset.
function loft(b, color, rows, n = 24, fold = 0) {
  const p = [],
    idx = [],
    c = [],
    shade = new T.Color()
  rows.forEach(([y, w, d = w, z = 0, tint = color, ao = 1, x = 0], i) => {
    shade.set(tint)
    for (let j = 0; j < n; j++) {
      const a = (j / n) * Math.PI * 2,
        k = i * n + j,
        m = i * n + ((j + 1) % n)
      const f =
        Math.sin(6 * a + i * 0.77) * 0.56 +
        Math.cos(3 * a - i * 1.49) +
        0.45 * Math.cos(9 * a - i * 0.5) +
        0.23 * Math.sin(15 * a + i * 0.75)
      const swell = 1 + fold * f
      p.push(
        x + Math.sin(a) * w * swell,
        y + fold * d * (1.85 * Math.sin(2 * a + i * 0.45) + 1.2 * Math.sin(a * 3 - i * 0.81)),
        z + Math.cos(a) * d * swell,
      )
      const factor = ao * (1 + fold * 3.12 * f) * (0.96 + 0.04 * Math.cos(a + 0.1))
      c.push(shade.r * factor, shade.g * factor, shade.b * factor)
      if (i) idx.push(k - n, m - n, k, m - n, m, k)
    }
  })
  const g = new T.BufferGeometry()
  g.setAttribute('position', new T.Float32BufferAttribute(p, 3))
  g.setAttribute('color', new T.Float32BufferAttribute(c, 3))
  g.setIndex(idx)
  g.computeVertexNormals()
  b.add(g, 0xffffff)
}

export function board(b) {
  // A continuous sidecut with a rounded, upturned shovel on either end.
  const p = [],
    idx = [],
    colors = [],
    shade = new T.Color(),
    n = 52
  for (let i = 0; i <= n; i++) {
    const z = 0.846 * Math.sin((i / n - 0.5) * Math.PI),
      f = Math.abs(z / 0.846)
    const w = (0.132 + 0.027 * f * f) * Math.sqrt(Math.max(0, 1 - Math.max(0, (f - 0.84) / 0.16) ** 2))
    const h = 0.036 + 0.109 * Math.max(0, (f - 0.71) / 0.29) ** 2
    const top = z > 0.618 ? saffron : z > 0.56 ? warm : z < -0.61 ? 0x014151 : 0x037984
    for (const [u, y, c] of [
      [-w, h - 0.025, 0x152332],
      [-w, h - 0.009, steel],
      [-w * 0.98, h, top],
      [0, h, top],
      [w * 0.98, h, top],
      [w, h - 0.009, steel],
      [w, h - 0.025, 0x122035],
      [0, h - 0.025, z > 0.42 ? 0xfd8a00 : 0x034355],
    ]) {
      const j = p.length / 3
      p.push(u, y, z)
      shade.set(c)
      colors.push(shade.r, shade.g, shade.b)
      const next = j % 8 === 7 ? j - 7 : j + 1
      if (i) idx.push(j - 8, j, next, next, next - 8, j - 8)
    }
  }
  const g = new T.BufferGeometry()
  g.setAttribute('position', new T.Float32BufferAttribute(p, 3))
  g.setAttribute('color', new T.Float32BufferAttribute(colors, 3))
  g.setIndex(idx)
  g.computeVertexNormals()
  b.add(g, 0xffffff)
  for (let i = 0; i < 3; i++) b.box(warm, 0, 0.037, -0.535 + i * 0.031, 0.177 - i * 0.039, 0.006, 0.016, 0, 0.21)
}
function jacket(coat, detail, teacher) {
  const b = new Batch(),
    yoke = teacher ? saffron : warm
  loft(
    b,
    coat,
    [
      [-0.085, 0.002, 0.002],
      [-0.079, 0.235, 0.205, -0.018, coat, 0.46],
      [-0.067, 0.253, 0.229, -0.008, coat, 0.7],
      [-0.052, 0.255, 0.231, 0, coat, 0.94],
      [-0.026, 0.259, 0.217],
      [-0.012, 0.251, 0.215, 0, coat, 0.75],
      [0.005, 0.257, 0.22],
      [0.023, 0.24, 0.205],
      [0.045, 0.236, 0.196, 0, coat, 0.6],
      [0.064, 0.239, 0.195],
      [0.093, 0.247, 0.192],
      [0.118, 0.223, 0.175, 0, coat, 0.61],
      [0.157, 0.23, 0.178],
      [0.187, 0.217, 0.16],
      [0.244, 0.208, 0.166],
      [0.262, 0.204, 0.153, 0, coat, 0.83],
      [0.29, 0.229, 0.168],
      [0.34, 0.237, 0.17, 0, coat, 0.92],
      [0.35, 0.236, 0.171, 0, yoke],
      [0.429, 0.225, 0.168, 0, yoke],
      [0.472, 0.209, 0.149, 0, yoke, 0.85],
      [0.491, 0.175, 0.138, 0, coat, 0.86],
      [0.55, 0.142, 0.113, 0, coat, 0.65],
      [0.563, 0.015],
    ],
    detail ? 48 : 12,
    detail ? 0.051 : 0.021,
  )
  // Padded hood and rolled storm collar.
  loft(
    b,
    coat,
    [
      [0.424, 0.005, 0.005, -0.16],
      [0.436, 0.139, 0.077, -0.16, coat, 0.51],
      [0.449, 0.173, 0.084, -0.155],
      [0.476, 0.177, 0.09, -0.148],
      [0.488, 0.175, 0.09, -0.151, coat, 0.62],
      [0.517, 0.197, 0.114, -0.146],
      [0.569, 0.194, 0.108, -0.132],
      [0.592, 0.184, 0.112, -0.142],
      [0.612, 0.138, 0.08, -0.138, coat, 0.73],
      [0.582, 0.087, 0.047, -0.111, 0x8e250f],
      [0.545, 0.024, 0.008, -0.11, jet],
    ],
    detail ? 32 : 12,
    0.042,
  )
  loft(
    b,
    coat,
    [
      [0.48, 0.18, 0.146, 0.028],
      [0.55, 0.173, 0.148, 0.033],
      [0.577, 0.167, 0.141, 0.033, coat, 0.61],
      [0.601, 0.163, 0.139, 0.031],
      [0.61, 0.101, 0.11, 0.031, jet],
    ],
    detail ? 24 : 12,
    0.024,
  )
  if (detail) {
    for (const s of [-1, 1]) {
      b.line(0x8c2c11, s * 0.139, 0.09, 0.132, s * 0.19, 0.218, 0.085, 0.006)
      b.line(0xff6519, s * 0.139, 0.09, 0.129, s * 0.19, 0.218, 0.082, 0.009)
      b.line(navy, s * 0.14, 0.091, 0.135, s * 0.137, 0.053, 0.145, 0.006)
      b.line(0x9c3010, s * 0.17, 0.323, -0.11, s * 0.202, 0.222, -0.046, 0.003)
    }
    b.line(0x96310e, 0, 0.026, 0.181, 0, 0.564, 0.179, 0.007)
    b.box(navy, 0, 0.5, 0.188, 0.014, 0.045, 0.012)
    b.box(0x222832, 0.151, -0.028, -0.183, 0.043, 0.03, 0.014, 0, -0.59)
    b.box(warm, 0.155, -0.027, -0.192, 0.021, 0.007, 0.01, 0, -0.59)
  }
  if (teacher) b.box(warm, 0, 0.294, -0.17, 0.29, 0.081, 0.016)
  return b
}
function helmet(neck, index, detail) {
  const b = new Batch(),
    c = index === 2 ? 0x9b2446 : index % 2 ? 0xffeddc : 0x253653,
    glasses = new Batch()
  b.ball(jet, 0, 0, 0.004, 0.123, 0.145, 0.123)
  b.ball(0xb57144, 0, -0.024, 0.058, 0.102, 0.115, 0.106)
  if (index % 3 === 0) b.ball(navy, 0, -0.083, 0.086, 0.121, 0.078, 0.088)
  else {
    const tone = index % 2 ? 0xdf9c74 : 0xc88666
    b.ball(tone, 0, -0.071, 0.085, 0.107, 0.079, 0.088)
    b.ball(tone, 0, -0.069, 0.168, 0.023, 0.027, 0.016)
    for (let j = -1; j <= 1; j++)
      b.ball(0x7b382b, j * 0.018, -0.102 + Math.abs(j) * 0.004, 0.162, 0.014, 0.006, 0.006)
    b.ball(index === 1 ? 0x255766 : navy, 0, -0.161, 0.024, 0.119, 0.043, 0.108)
  }
  b.ball(0x131825, 0, 0.036, 0, 0.147, 0.131, 0.162)
  loft(
    b,
    c,
    [
      [-0.013, 0.149, 0.158],
      [0.028, 0.153, 0.166],
      [0.048, 0.154, 0.171],
      [0.086, 0.145, 0.159],
      [0.126, 0.12, 0.137],
      [0.154, 0.084, 0.097],
      [0.171, 0.043, 0.051],
      [0.177, 0.001, 0.001],
    ],
    detail ? 32 : 12,
  )
  loft(
    b,
    jet,
    [
      [-0.019, 0.15, 0.161],
      [0.018, 0.155, 0.171],
      [0.033, 0.154, 0.172],
    ],
    detail ? 32 : 12,
  )
  b.ball(c, 0, 0.047, 0.127, 0.146, 0.024, 0.074)
  b.ball(jet, 0, -0.009, 0.112, 0.151, 0.078, 0.084)
  loft(
    glasses,
    saffron,
    [
      [-0.07, 0.073, 0.036, 0.14, 0x7d2a06],
      [-0.055, 0.126, 0.053, 0.14, 0xec5a04],
      [-0.016, 0.144, 0.067, 0.132, 0xffb009],
      [-0.003, 0.145, 0.068, 0.131, 0xff7200],
      [0.012, 0.14, 0.066, 0.131, 0xffc46c],
      [0.046, 0.115, 0.048, 0.14, 0xff8d08],
      [0.054, 0.078, 0.026, 0.13, 0x953405],
    ],
    detail ? 32 : 12,
  )
  for (const s of [-1, 1]) {
    b.ball(binding, s * 0.12, -0.037, -0.02, 0.032, 0.077, 0.061)
    if (detail) {
      b.box(0x748099, s * 0.137, -0.005, -0.074, 0.021, 0.039, 0.032, 0, s * 0.39)
      b.box(0x434d5d, 0.154 * s, 0.003, 0.021, 0.01, 0.017, 0.048)
      b.ball(0x0b111e, s * 0.077, 0.131, 0.068, 0.012, 0.009, 0.031, -0.338, 0, -s * 0.53)
      b.ball(0x101623, s * 0.036, 0.165, -0.026, 0.011, 0.007, 0.034)
      b.ball(0x101623, s * 0.087, 0.111, -0.071, 0.011, 0.007, 0.032, 0.55, 0, -s * 0.59)
      b.box(0xd9e1ea, s * 0.027, 0.004, -0.17, 0.006, 0.021, 0.005, 0, 0, 0.31)
      glasses.ball(warm, s * 0.106, 0.014, 0.17, 0.006, 0.018, 0.005, 0, 0, -0.12)
    }
  }
  if (detail) {
    bake(glasses, neck, lens)
    bake(b, neck, shell)
  } else {
    if (index % 2)
      for (let j = 0; j < glasses.c.length; j += 3) {
        glasses.c[j] *= 0.056
        glasses.c[j + 1] = 0.27 + glasses.c[j + 1] * 0.61
        glasses.c[j + 2] = 0.61
      }
    b.add(glasses.geom(), 0xffffff)
    bake(b, neck)
  }
}
function boots(riding, ski, s, detail) {
  const l = new Batch()
  loft(
    l,
    jet,
    [
      [0.011, 0.001],
      [0.012, 0.081, 0.171, 0.051, 0x435161],
      [0.036, 0.086, 0.172, 0.051, 0x212733],
      [0.049, 0.084, 0.169, 0.051, steel],
      [0.06, 0.082, 0.166, 0.051],
      [0.094, 0.083, 0.16, 0.04],
      [0.13, 0.084, 0.119, 0.018],
      [0.181, 0.088, 0.103, -0.008],
      [0.24, 0.093, 0.098, -0.007],
      [0.255, 0.027],
    ],
    detail ? 22 : 10,
  )
  if (riding) {
    l.box(0x151d2b, 0, 0.015, 0.022, 0.185, 0.028, 0.295)
    l.box(0x202632, 0, 0.135, -0.123, 0.158, 0.23, 0.034, -0.21)
    l.box(0x4e5863, 0, 0.228, -0.149, 0.146, 0.059, 0.022, -0.21)
    for (const a of [-1, 1]) {
      l.line(0x171e29, a * 0.083, 0.025, 0.152, a * 0.083, 0.066, -0.105, 0.017)
      l.line(binding, a * 0.082, 0.134, -0.089, a * 0.072, 0.169, 0.064, 0.031)
      if (detail) {
        l.line(steel, 0.076 * a, 0.105, 0.158, 0.076 * a, 0.052, 0.12, 0.012)
        l.line(steel, 0.033 * a, 0.042, -0.099, 0.04 * a, 0.149, -0.146, 0.009)
        l.line(steel, 0.076 * a, 0.107, -0.092, 0.096 * a, 0.107, -0.092, 0.019)
      }
    }
    l.box(0x475564, 0, 0.159, 0.072, 0.17, 0.029, 0.057, 0.56)
    l.box(binding, 0, 0.11, 0.147, 0.148, 0.033, 0.041, 0.34)
    l.box(steel, s * 0.046, 0.181, 0.079, 0.044, 0.013, 0.047, 0.53)
  }
  if (ski)
    l.box(s === 1 ? saffron : 0xfb4c19, 0, -0.002, 0, 0.093, 0.04, 1.53).box(
      navy,
      0,
      0.031,
      0.806,
      0.094,
      0.039,
      0.14,
      -0.4,
    )
  return l
}
// Limb meshes run from y=0 to -1 so cuffs always meet animated wrists and ankles.
function limb(c, upper, arm, detail, accent) {
  const b = new Batch(),
    r = arm ? 0.087 : 0.115
  const profile = upper
    ? [
        [-1.17, 0.28],
        [-1.08, 0.79],
        [-1, 0.98],
        [-0.87, 1],
        [-0.77, 0.94],
        [-0.69, 1.09],
        [-0.58, 1.03],
        [-0.34, 1.12],
        [-0.24, 1.15],
        [0, 1.13],
        [0.13, 0.98],
        [0.23, 0.63],
        [0.28, 0.13],
      ]
    : [
        [-1.06, 0.39],
        [-1.02, 1],
        [-0.94, 1.03],
        [-0.89, 0.96],
        [-0.79, 1.09],
        [-0.7, 0.97],
        [-0.62, 1.05],
        [-0.54, 0.92],
        [-0.45, 1.03],
        [-0.25, 1.08],
        [-0.18, 1],
        [-0.1, 1.06],
        [0, 1],
        [0.13, 0.76],
        [0.22, 0.31],
      ]
  loft(
    b,
    c,
    profile.map(([y, w], j) => {
      const strip = arm && upper && y > -0.24 && y < 0.14
      const tint = strip ? accent : arm && !upper && y < -0.93 ? 0x992e14 : c
      const k = w * r * (arm && !upper ? 0.85 : 1) * (upper && !arm ? clamp(1 - 1.65 * (y + 0.14), 0.32, 1) : 1)
      return [y, k, k * 1.06, 0, tint, j % 4 === 0 ? 0.64 : j % 4 === 1 ? 0.85 : 1]
    }),
    detail ? 28 : 9,
    detail ? 0.063 : 0.023,
  )
  if (detail && !arm && upper) {
    b.box(0x28364e, 0, -0.426, -0.124, 0.161, 0.314, 0.031, 0.017)
    b.box(0x35455e, 0, -0.321, -0.145, 0.162, 0.096, 0.017)
    b.box(0x7a8090, 0, -0.351, -0.153, 0.019, 0.03, 0.005)
  }
  return b
}
function gloves(s, detail, ski) {
  const b = new Batch()
  b.line(binding, 0, 0.045, 0, 0, -0.05, 0.001, 0.069, 0.054)
  b.line(jet, 0, -0.024, 0, 0, -0.039, 0.001, 0.067, 0.065)
  b.ball(0x212632, 0, -0.091, 0.012, 0.041, 0.079, 0.063)
  b.ball(jet, -s * 0.036, -0.086, 0.054, 0.026, 0.063, 0.025, -0.72)
  if (detail)
    for (let j = 0; j < 4; j++) {
      const z = (j - 1.5) * 0.026 + 0.013
      b.line(0x141b26, s * 0.007, -0.115, z, -s * 0.012, -0.185 + Math.abs(j - 2) * 0.009, z, 0.018, 0.014, 6)
      b.ball(0x364050, s * 0.034, -0.117, z, 0.012, 0.017, 0.015)
    }
  if (ski)
    b.line(steel, 0, -0.11, 0.017, 0.04 * s, -0.838, -0.61, 0.011).ball(
      jet,
      0.04 * s,
      -0.806,
      -0.59,
      0.055,
      0.012,
      0.055,
    )
  return b
}
function connect(m, a, b) {
  m.position.copy(a)
  const u = delta.subVectors(b, a)
  m.scale.y = u.length()
  m.quaternion.setFromUnitVectors(down, u.normalize())
}

export function person(kind = 'board', index = 0) {
  const riding = kind === 'board',
    walking = kind === 'walk',
    sit = kind === 'seat',
    ski = kind === 'ski',
    detail = index === 0
  const root = group(),
    stance = group(root),
    torso = group(stance),
    neck = group(torso, 0, 0.72, 0.041)
  const coat = outfits[index % outfits.length],
    pants = index && index % 3 === 0 ? 0x435772 : 0x2b3852
  const material = detail ? textile : undefined
  const limbs = []
  bake(jacket(coat, detail, index === 4), torso, material)
  helmet(neck, index, detail)
  for (const s of [-1, 1]) {
    const piece = (b) => bake(b, stance, material)
    limbs.push({
      s,
      shoe: piece(boots(riding, ski, s, detail)),
      hand: piece(gloves(s, detail, ski)),
      thigh: piece(limb(pants, true, false, detail)),
      calf: piece(limb(pants, false, false, detail)),
      upper: piece(limb(coat, true, true, detail, index === 4 ? saffron : warm)),
      fore: piece(limb(coat, false, true, detail)),
    })
  }
  let utensil
  if (sit && detail) {
    const f = new Batch()
    f.line(steel, 0, 0, -0.054, 0, 0, 0.168, 0.011, 0.006)
    f.box(0xd7e2ef, 0, 0, 0.182, 0.032, 0.009, 0.037)
    for (const i of [-1, 0, 1]) f.line(steel, i * 0.013, 0, 0.19, i * 0.013, 0.005, 0.237, 0.003)
    f.ball(0xdf983e, 0, 0.01, 0.215, 0.023, 0.019, 0.021)
    utensil = bake(f, stance, shell)
  }
  let carry, deckMesh
  if (riding || (walking && detail)) {
    const deck = new Batch()
    board(deck)
    if (walking) {
      for (const s of [-1, 1]) {
        deck.box(binding, 0, 0.055, s * 0.29, 0.194, 0.048, 0.148)
        deck.box(navy, 0.105, 0.117, s * 0.29, 0.042, 0.18, 0.14, 0, 0, -0.29)
        deck.line(steel, -0.057, 0.084, s * 0.37, -0.057, 0.084, s * 0.207, 0.021)
      }
      carry = bake(deck, stance, shell)
    } else deckMesh = bake(deck, root, detail ? shell : undefined)
  }
  const hips = bake(new Batch().ball(pants, 0, 0, 0, 0.197, 0.128, 0.142), stance, material)
  function pose(turn = 0, t = 0, pace = 0, grab = 0) {
    const edge = clamp(turn * 1.65, -1, 1),
      flex = Math.abs(edge),
      holding = Math.abs(grab)
    const gait = walking ? Math.sin(t) * pace : 0
    const sway = Math.sin(t * 0.73) * pace
    stance.rotation.y = riding ? 1.57 : 0
    // Slip angle keeps the board readable in chase view even while traversing.
    if (riding) deckMesh.rotation.y = -0.855 + edge * 0.124
    if (riding) stance.rotation.y += -0.855 + edge * 0.124
    const h = riding
      ? 0.628 - 0.067 * flex - 0.119 * holding + sway * 0.036
      : sit
        ? 0.56
        : ski
          ? 0.82
          : 0.947 + Math.sin(t * 2) * pace * 0.022
    const x = riding ? 0.016 + edge * 0.062 : gait * 0.027,
      z = riding ? -0.199 - 0.051 * flex - 0.039 * holding : sit ? -0.056 : ski ? -0.079 : 0
    hips.position.set(x, h - 0.064, z + 0.018)
    torso.position.set(x, h, z)
    torso.rotation.set(
      riding ? 0.497 + flex * 0.188 + holding * 0.469 : ski ? 0.322 : sit ? 0.17 : 0.073,
      riding ? -0.605 + edge * 0.192 + grab * 0.42 : gait * 0.15,
      riding ? -0.315 + edge * 0.261 + grab * 0.161 : turn * 0.153,
      'YXZ',
    )
    neck.rotation.set(
      -torso.rotation.x * 0.72,
      riding ? -1.023 - edge * 0.117 : Math.cos(t * 0.17) * 0.18,
      -torso.rotation.z * 0.56,
    )
    if (sit && index) {
      neck.rotation.y = Math.sin(t * 0.29) * 0.62
      neck.rotation.x += 0.083 * Math.cos(t * 0.76)
      torso.rotation.y = 0.21 * Math.sin(t * 0.375 + index)
      torso.rotation.x += 0.096 * Math.sin(t * 0.25 + index)
    }
    for (const l of limbs) {
      const { s, shoe, hand, thigh, calf, upper, fore } = l
      const stride = gait * s
      const foot = V(
        (riding ? 0.296 : sit ? 0.167 : 0.132) * s,
        (riding ? 0.038 : 0.005) + (walking ? Math.max(0, -Math.cos(t) * s) * pace * 0.075 : 0),
        sit ? 0.451 : walking ? stride * 0.297 : 0,
      )
      const knee = V(
        (riding ? 0.304 : 0.153) * s,
        foot.y + (sit ? 0.528 : riding ? 0.414 - flex * 0.018 - holding * 0.066 : 0.486),
        sit ? 0.4 : riding ? 0.193 + flex * 0.045 + holding * 0.035 : ski ? 0.181 : stride * 0.153 + 0.07,
      )
      const hip = V(x + s * 0.102, h - (sit ? 0.065 : riding ? 0.023 : 0), z)
      const ankle = foot.clone().add(V(0, 0.207, 0))
      shoe.position.copy(foot)
      shoe.rotation.y = riding ? 0.271 * s : 0.052 * s
      connect(thigh, hip, knee)
      connect(calf, knee, ankle)
      const anchor = V(s * 0.226, 0.432, 0)
        .applyQuaternion(torso.quaternion)
        .add(torso.position)
      const elbow = anchor.clone(),
        wrist = anchor.clone()
      if (riding) {
        const low = clamp(0.721 + s * (edge * 0.276 + 0.133))
        elbow.add(V(s * (0.331 - 0.098 * low), -0.085 - 0.181 * low, 0.006 + 0.018 * s))
        wrist.add(V(s * (0.592 - 0.132 * low), -0.202 - 0.32 * low, 0.065 + 0.044 * s))
        if (grab === s) {
          wrist.set(s * 0.06, 0.182, grab > 0 ? 0.14 : -0.14)
          elbow.lerpVectors(anchor, wrist, 0.47).add(V(s * 0.106, 0.015, 0.091))
        }
      } else if (sit) {
        elbow.add(V(s * 0.094, -0.303, 0.034))
        wrist.add(V(s * 0.012, -0.304, 0.357))
        if (index && s === (index % 2 ? 1 : -1)) {
          elbow.add(V(0.048 * s * grab, 0.074 * grab, 0.044 * grab))
          wrist.add(V(-0.109 * s * grab, 0.522 * grab, -0.165 * grab))
        }
        if (utensil && s < 0) {
          const bite = clamp(grab)
          utensil.visible = bite > 0.0001
          if (utensil.visible) {
            elbow.set(-0.333 - 0.05 * bite, 0.792 + 0.061 * bite, 0.235 - 0.068 * bite)
            wrist.set(-0.159 + 0.049 * bite, 0.867 + 0.194 * bite, 0.455 - 0.081 * bite)
            utensil.position.copy(wrist).add(V(0.007, -0.009 + bite * 0.04, 0.076))
            const destination = V(0.012, 0.851 + bite * 0.291, 0.791 - bite * 0.544)
            utensil.quaternion.setFromUnitVectors(V(0, 0, 1), destination.sub(utensil.position).normalize())
            neck.rotation.x += 0.19 * bite
          }
        }
      } else if (ski) {
        elbow.add(V(s * 0.165, -0.276, -0.044))
        wrist.add(V(s * 0.191, -0.412, 0.239))
      } else {
        elbow.add(V(s * 0.079, -0.303, -stride * 0.124 - 0.038))
        wrist.add(V(s * 0.094, -0.591, -stride * 0.259 + 0.041))
        if (carry && s < 0) {
          wrist.set(-0.342, 0.863, 0.002)
          carry.position.set(-0.362, 0.701, 0.002)
          carry.rotation.set(-0.22, -0.29, 1.57)
        }
      }
      connect(upper, anchor, elbow)
      connect(fore, elbow, wrist)
      hand.position.copy(wrist)
      hand.rotation.set(
        sit ? -1.323 - (s < 0 ? 0.72 * grab : 0) : riding ? -0.425 : -0.128,
        0,
        riding ? s * 0.34 : 0.062 * s,
      )
    }
  }
  pose()
  return { root, pose }
}

// The left boot remains clipped in on a chairlift, with the tail hanging down.
export function liftBoard() {
  const b = new Batch()
  board(b)
  b.box(binding, 0, 0.059, -0.298, 0.197, 0.039, 0.17)
  b.box(binding, -0.113, 0.154, -0.298, 0.044, 0.19, 0.153, 0, 0, -0.29)
  b.line(steel, -0.061, 0.102, -0.37, -0.057, 0.106, -0.217, 0.022)
  b.box(binding, 0, 0.059, 0.298, 0.197, 0.039, 0.17)
  b.box(binding, -0.113, 0.154, 0.298, 0.044, 0.19, 0.153, 0, 0, -0.29)
  const m = bake(b, null, shell)
  m.rotation.set(0.25, -1.55, 0.086, 'YXZ')
  m.position.set(0.462, 0.036, 0.435)
  return m
}
