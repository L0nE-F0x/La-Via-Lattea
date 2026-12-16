import * as T from 'three/webgpu'
import { Batch, V, clamp, mix, random } from './geometry.js'

export const navy = 0x22364f,
  jet = 0x252b36,
  binding = 0x323a4b,
  steel = 0x98a7ba,
  warm = 0xffe6cb,
  saffron = 0xffaf13
export const outfits = [0xec4219, 0x018997, 0xffb315, 0xdb1935, 0x0c63d8, 0x71368e, 0x237169, 0xec6626]
export const trousers = [0x314465, 0x24556a, 0x264b5c, 0x4c4460, 0x2659a8, 0x593d58, 0x33505e, 0x3d5272]
export const yokes = [warm, 0x1f4f68, navy, warm, outfits[4], 0xb6496a, 0xcab38a, outfits[7]]
export const faceMaterial = new T.MeshStandardMaterial({
  vertexColors: true,
  side: T.DoubleSide,
  roughness: 0.78,
  metalness: 0,
})
export const textile = new T.MeshStandardMaterial({
  vertexColors: true,
  side: T.DoubleSide,
  map: weave(),
  roughness: 0.72,
  metalness: 0,
})
export const shell = new T.MeshStandardMaterial({
  vertexColors: true,
  side: T.DoubleSide,
  roughness: 0.42,
  metalness: 0.06,
})
export const lens = new T.MeshStandardMaterial({
  vertexColors: true,
  side: T.DoubleSide,
  roughness: 0.14,
  metalness: 0.18,
})
// A tile of spun fibres and wider warp threads. Oblique UV axes hide
// projection seams on rounded sleeves and folded cloth.
function weave() {
  const rng = random(247)
  const pixels = new Uint8Array(128 * 128 * 4)
  for (let j = 0; j < 128; j++)
    for (let i = 0; i < 128; i++) {
      const twill = (j + (i >> 1)) % 3 === 0
      const thread = j % 16 < 2 || i % 16 < 2
      const v = 206 + rng() * 46 - (thread ? 24 : 0) - (twill ? 22 : 0)
      pixels.set([v, v, v, 255], 4 * (i + j * 128))
    }
  const map = new T.DataTexture(pixels, 128, 128)
  map.wrapS = map.wrapT = T.RepeatWrapping
  map.generateMipmaps = true
  map.minFilter = T.LinearMipmapLinearFilter
  map.magFilter = T.LinearFilter
  map.needsUpdate = true
  return map
}

export function bake(b, owner, mat) {
  const mesh = b.bake(owner)
  if (mat) mesh.material = mat
  if (mat === textile) {
    const uv = []
    for (let i = 0; i < b.p.length; i += 3) {
      const x = b.p[i],
        y = b.p[i + 1],
        z = b.p[i + 2]
      uv.push(2.1 * x + 1.05 * z, 2.1 * y + 1.1 * z)
    }
    mesh.geometry.setAttribute('uv', new T.Float32BufferAttribute(uv, 2))
  }
  mesh.geometry.userData.shared = true
  return mesh
}

// Build connected fabric rings. Tension lines spiral down the sleeves and trousers.
// Ring fields: height, half-width, depth, fore/aft offset, color, occlusion, lateral offset.
export function loft(b, color, rows, n = 24, fold = 0) {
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
        y + fold * d * (1.8 * Math.sin(2 * a + i * 0.267) + 1.8 * Math.sin(a * 3 - i * 0.34)),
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

export function board(b, print) {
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
    const top =
      z > 0.618
        ? (print?.highlight ?? saffron)
        : z > 0.56
          ? warm
          : z < -0.61
            ? (print?.accent ?? 0x014151)
            : (print?.base ?? 0x037984)
    for (const [u, y, c] of [
      [-w, h - 0.025, 0x152332],
      [-w, h - 0.009, steel],
      [-w * 0.98, h, top],
      [0, h, top],
      [w * 0.98, h, top],
      [w, h - 0.009, steel],
      [w, h - 0.025, 0x122035],
      [0, h - 0.025, z > 0.42 ? (print?.highlight ?? 0xfd8a00) : (print?.ink ?? 0x034355)],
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
  for (let i = 0; i < 3; i++)
    b.box(warm, 0, 0.037, -0.535 + i * 0.031, 0.177 - i * 0.039, 0.006, 0.016, 0, 0.21)
  // Printed ridge line on the running surface. Keep the steel edges clear.
  const peaks = [
    [-0.094, -0.41],
    [0.013, -0.174],
    [-0.039, -0.12],
    [0.083, 0.072],
    [-0.087, 0.316],
    [-0.036, 0.386],
  ]
  for (let i = 1; i < peaks.length; i++) {
    const [x, z] = peaks[i - 1],
      [u, v] = peaks[i]
    b.line(i === 4 ? saffron : 0x4dabaa, x, 0.012, z, u, 0.012, v, 0.006, 0.006, 5)
    b.line(0x186373, x + 0.024, 0.012, z - 0.041, u + 0.024, 0.012, v - 0.041, 0.004, 0.004, 5)
  }
}

export function passCard() {
  const card = new Batch()
  card.box(warm, 0.036, -0.115, 0.052, 0.004, 0.086, 0.055)
  card.box(navy, 0.039, -0.115, 0.045, 0.003, 0.086, 0.028)
  card.box(saffron, 0.039, -0.115, 0.072, 0.003, 0.086, 0.015)
  for (let i = 0; i < 3; i++)
    card.box(warm, 0.041, -0.095, 0.038 + i * 0.007, 0.002, 0.022 - i * 0.005, 0.003)
  return card
}

// In board space +Z is the saffron nose and +X the toe edge. The boot
// origins sit directly on the footbeds, also when only one foot is attached.
export const bindingSide = [
  { x: -0.038, y: 0.062, z: 0.298, yaw: -0.309 },
  { x: -0.038, y: 0.062, z: -0.298, yaw: 0.187 },
]
// Ratchet centre in the boot frame. The glove follows this same arc.
export function ratchet(toe, open) {
  return V(mix(0.054, 0.114, open), mix(toe ? 0.111 : 0.173, 0.082, open), toe ? 0.162 : 0.067)
}

// Opening just one strap gives the rider a morph target for each
// buckle. Keep the two halves of its arch even when folded out of the way.
export function highbacks(deck, locked = 0, detail = true, release, foot) {
  bindingSide.forEach(({ x, y, z, yaw }, i) => {
    const b = new Batch(),
      side = i ? 1 : -1
    b.box(binding, 0, -0.014, 0.041, 0.175, 0.026, 0.282)
    b.box(0x49556a, 0, -0.004, 0.044, 0.151, 0.008, 0.258)
    // The calf cup wraps around the heel with an open central slot.
    for (const s of [-1, 1]) {
      b.line(binding, s * 0.083, 0.009, 0.162, s * 0.083, 0.048, -0.091, 0.014)
      b.line(navy, s * 0.083, 0.049, -0.091, s * 0.05, 0.214, -0.127, 0.028, 0.035, 6)
      b.line(steel, s * 0.081, 0.061, -0.083, s * 0.098, 0.061, -0.083, 0.016, 0.016, 8)
      if (detail) b.line(0x647185, s * 0.073, 0.087, -0.117, s * 0.045, 0.196, -0.146, 0.007, 0.006, 5)
    }
    b.box(binding, 0, 0.202, -0.131, 0.142, 0.062, 0.033, -0.21)
    b.box(0x41526b, 0, 0.211, -0.151, 0.127, 0.021, 0.009, -0.21)
    // Two straps arc over the instep and the toe. The ratchet stays on
    // the outside of each boot when the board changes hands.
    for (const toe of [false, true]) {
      const hinged = i === foot && release === (toe ? 'toe' : 'ankle')
      const closed = i < locked && !hinged
      const { x: end, y: h, z } = ratchet(toe, closed ? 0 : 1)
      const tint = toe ? binding : 0x394458
      for (const s of [-1, 1]) {
        if (!closed) {
          // Splay the loose straps clear of the descending sole.
          const base = toe ? 0.135 : -0.048
          if (hinged) {
            b.line(tint, s * 0.086, 0.033, base, s * 0.102, 0.073, mix(base, z, 0.68), 0.016, 0.022, 6)
            b.line(tint, s * 0.102, 0.073, mix(base, z, 0.68), s * end, h, z, 0.022, 0.024, 6)
          } else b.line(tint, s * 0.086, 0.033, base, s * end, h, z, 0.016, 0.022, 6)
          continue
        }
        b.line(tint, s * 0.086, 0.033, toe ? 0.135 : -0.048, s * 0.065, h - 0.013, z, 0.016, 0.022, 6)
        b.line(tint, s * 0.065, h - 0.013, z, 0, h, z, 0.022, 0.024, 6)
      }
      if (detail) {
        b.box(steel, side * end, h + 0.007, z, 0.045, 0.016, 0.046, 0.46, 0, -side * 0.23)
        b.box(jet, side * end, h + 0.017, z, 0.025, 0.009, 0.023, 0.46, 0, -side * 0.23)
        b.box(saffron, side * end, h + 0.022, z, 0.006, 0.005, 0.018, 0.46)
      }
    }
    deck.add(
      b.geom(),
      0xffffff,
      x,
      y,
      z,
      1,
      1,
      1,
      new T.Quaternion().setFromAxisAngle(V(0, 1, 0), Math.PI / 2 + yaw),
    )
  })
}

function crease(b, panels, rows, length, sleeve) {
  for (let j = 0; j < panels; j++) {
    const a = (j * Math.PI * 2) / panels
    for (let i = 2; i < rows - 2; i++) {
      const k = (i * panels + j) * 3
      const y = b.p[k + 1],
        u = sleeve ? -y : (y + 0.089) / length
      const diagonal = 3.4 * Math.sin(a * 2 + u * 2.9) + 1.6 * Math.sin(a * 4 - u * 4)
      const tension = Math.cos(u * 31 + diagonal)
      const fold =
        0.47 * tension +
        0.35 * Math.cos(u * 48 - 2.7 * Math.sin(a * 3 + u * 2)) +
        0.18 * Math.sin(6 * a + u * 12)
      const pinch = sleeve ? clamp(1 - Math.abs(u - 0.79) * 1.17) : clamp(1 - Math.abs(u - 0.28) * 2.45)
      const bulge = (sleeve ? 0.011 : 0.017) * fold * pinch
      b.p[k] += Math.sin(a) * bulge
      b.p[k + 2] += Math.cos(a) * bulge
      for (let axis = 0; axis < 3; axis++) b.c[k + axis] *= 1 + (0.31 * fold - 0.08) * pinch
    }
  }
  const surface = b.geom()
  surface.computeVertexNormals()
  b.n = Array.from(surface.attributes.normal.array)
}

function hemMotion(points) {
  let previous = 0
  return (mesh, rise) => {
    if (previous === rise) return
    previous = rise
    const attr = mesh.geometry.attributes.position
    for (let i = 0; i < points.length; i += 3) attr.array[points[i]] = points[i + 1] - points[i + 2] * rise
    attr.needsUpdate = true
  }
}

// Bind the hero's jacket to both the shoulders and the pelvis. The two
// thighs gather the hem separately when a knee comes up in a stride or tuck.
// Cache rest positions once. Only the lower panels and their zips move.
export function drape(mesh, torso, hips, legs) {
  const attr = mesh.geometry.attributes.position
  const rest = []
  for (let i = 0; i < attr.array.length; i += 3) {
    const [x, y, z] = attr.array.subarray(i, i + 3)
    if (y >= 0.315) continue
    const f = clamp((0.315 - y) / 0.36)
    rest.push(i, x, y, z, f * f * (3 - 2 * f), clamp(0.5 + x * 3.7), clamp((z + 0.024) / 0.16))
  }
  const points = new Float32Array(rest)
  const normal = mesh.geometry.attributes.normal
  const normals = normal.array.slice()
  const p = V(),
    inverse = new T.Quaternion()
  const gather = ({ thigh, calf }) => {
    const knee = calf.position,
      hip = thigh.position
    const separation = Math.hypot(knee.z - hip.z, knee.x - hip.x)
    return clamp(0.204 + (0.162 * (knee.y - hip.y)) / Math.max(separation, 0.04), 0, 0.225)
  }
  return () => {
    const left = gather(legs[0]),
      right = gather(legs[1])
    inverse.copy(torso.quaternion).invert().multiply(hips.quaternion)
    for (let j = 0; j < points.length; j += 7) {
      const i = points[j],
        weight = points[j + 4]
      const raise = mix(left, right, points[j + 5]) * points[j + 6]
      p.fromArray(points, j + 1)
      p.y += raise
      p.z += raise * 0.23
      p.applyQuaternion(inverse)
      attr.array[i] = mix(points[j + 1], p.x, weight)
      attr.array[i + 1] = mix(points[j + 2], p.y, weight)
      attr.array[i + 2] = mix(points[j + 3], p.z, weight)
      p.fromArray(normals, i).applyQuaternion(inverse)
      normal.array[i] = mix(normals[i], p.x, weight)
      normal.array[i + 1] = mix(normals[i + 1], p.y, weight)
      normal.array[i + 2] = mix(normals[i + 2], p.z, weight)
    }
    normal.needsUpdate = attr.needsUpdate = true
  }
}

// The yoke, zipper, sloping pockets and low, collapsed hood are separate
// panels. The silhouette stays soft around the waist when the rider folds.
export function jacket(index, kind) {
  const b = new Batch(),
    coat = outfits[index],
    detail = !index || kind === 'walk'
  const yoke = yokes[index]
  const base = [
    [-0.089, 0.001, 0.001],
    [-0.086, 0.218, 0.181, -0.014, coat, 0.32],
    [-0.077, 0.23, 0.186, -0.012, coat, 0.71],
    [-0.061, 0.231, 0.185, -0.011],
    [-0.049, 0.227, 0.183, -0.009, coat, 0.75],
    [0.002, 0.235, 0.184, -0.005],
    [0.039, 0.212, 0.164, 0.002, coat, 0.59],
    [0.062, 0.231, 0.177, 0.002],
    [0.106, 0.213, 0.157, 0, coat, 0.67],
    [0.148, 0.211, 0.163, 0],
    [0.216, 0.193, 0.143, 0, coat, 0.76],
    [0.274, 0.211, 0.152, 0.005],
    [0.314, 0.218, 0.156, 0.007, coat, 0.69],
    [0.323, 0.219, 0.157, 0.007, yoke],
    [0.389, 0.225, 0.159, 0, yoke],
    [0.444, 0.213, 0.15, 0, yoke, 0.94],
    [0.48, 0.189, 0.135, 0.002, yoke, 0.8],
    [0.512, 0.14, 0.122, 0.008, coat, 0.61],
    [0.522, 0.005, 0.009],
  ]
  const panels = detail ? 52 : 16
  loft(b, coat, base, panels, 0.036)
  // Cloth drawn across the shoulder blades, compressed above each hip.
  // Sculpt the folds before stitching so the trims stay on the fabric.
  for (let i = 0; i < base.length; i++) {
    for (let j = 0; j < panels; j++) {
      const k = 3 * (i * panels + j)
      const x = b.p[k],
        z = b.p[k + 2]
      if (z > 0 && i < 10) b.p[k + 2] += z * (0.141 * clamp((10 - i) / 6))
      const back = clamp(-z / 0.112)
      const diagonal = i < 4 || i > 10 ? 0 : Math.sin(((i - 4) / 7) * Math.PI)
      b.p[k + 1] += x * diagonal * (0.17 + back * 0.19)
      if (i === 12 || i === 13) b.p[k + 1] -= (0.027 + 0.011 * Math.cos(x * 15)) * back
      const shadow = clamp(1 - 0.39 * clamp((Math.abs(x) - 0.127) * 12) - back * clamp((i - 13) * 0.19))
      for (let axis = 0; axis < 3; axis++) b.c[k + axis] *= shadow
    }
  }
  // Pinches radiate from the side seams across the small of the back.
  // Rebuild the normals after shaping so the folds catch the winter sun.
  if (detail) {
    crease(b, panels, base.length, 0.63, false)
  }
  // Stitch the zip to the actual seam of the folded shell.
  const seam = (i, theta = 0, n = panels, offset = 0) => {
    const x = ((theta + 1) * n) % n,
      a = Math.floor(x),
      f = x - a
    const j = offset + 3 * (i * n + a),
      k = offset + 3 * (i * n + ((a + 1) % n))
    return [0, 1, 2].map((c) => b.p[j + c] * (1 - f) + b.p[k + c] * f)
  }
  for (let i = 2; i < base.length - 3; i++)
    b.line(index === 4 ? warm : navy, ...seam(i), ...seam(i + 1), 0.006, 0.006, 6)
  const hoodStart = b.p.length,
    hoodPanels = detail ? 36 : 14
  loft(
    b,
    coat,
    [
      [0.349, 0.008, 0.01, -0.142],
      [0.361, 0.083, 0.051, -0.153, coat, 0.39],
      [0.382, 0.132, 0.081, -0.155, coat, 0.62],
      [0.402, 0.154, 0.091, -0.151],
      [0.433, 0.162, 0.074, -0.143, coat, 0.59],
      [0.462, 0.171, 0.094, -0.135],
      [0.499, 0.172, 0.101, -0.126, coat, 0.86],
      [0.533, 0.165, 0.119, -0.106],
      [0.554, 0.158, 0.089, -0.1, coat, 0.87],
      [0.546, 0.146, 0.074, -0.094, coat, 0.42],
      [0.483, 0.061, 0.038, -0.096, navy],
    ],
    hoodPanels,
    0.047,
  )
  if (detail) {
    const trim = new T.Color(coat).multiplyScalar(0.39)
    const edge = new T.Color(coat).lerp(new T.Color(warm), 0.12)
    const hood = (i, t) => seam(i, t, hoodPanels, hoodStart)
    for (let j = -8; j < 8; j++) {
      const t = 0.5 + j / panels
      b.line(trim, ...seam(12, t), ...seam(12, t + 1 / panels), 0.003, 0.003, 5)
      b.line(edge, ...hood(7, t), ...hood(7, t + 1 / panels), 0.0035, 0.0035, 5)
    }
    for (const s of [-1, 1]) {
      for (let i = 2; i < 8; i++) {
        const dart = (j) => hood(j, 0.5 + s * (0.04 + 0.005 * j))
        b.line(trim, ...dart(i), ...dart(i + 1), 0.002, 0.002, 5)
      }
      const side = (i) => seam(i, 0.5 + s * (0.164 - 0.002 * i))
      for (let i = 2; i < 12; i++) b.line(trim, ...side(i), ...side(i + 1), 0.0025, 0.0025, 5)
      b.line(steel, ...side(4), ...side(5), 0.004, 0.004, 5)
    }
  }
  loft(
    b,
    coat,
    [
      [0.426, 0.144, 0.134, 0.02, coat, 0.65],
      [0.493, 0.157, 0.145, 0.023],
      [0.516, 0.156, 0.146, 0.022, coat, 0.76],
      [0.557, 0.148, 0.137, 0.018],
      [0.566, 0.145, 0.134, 0.018],
      [0.567, 0.117, 0.109, 0.018, navy],
      [0.515, 0.103, 0.083, 0.018, navy],
    ],
    detail ? 28 : 12,
    0.026,
  )
  const zipper = index === 4 ? warm : navy
  if (index && detail) {
    // Woven piping along the yoke and the folded cuff of the storm collar.
    for (let i = -6; i < 6; i++) {
      b.line(index % 2 ? warm : navy, ...seam(13, i / 40), ...seam(13, (i + 1) / 40), 0.0035, 0.0035, 6)
    }
    for (const s of [-1, 1]) {
      b.line(navy, s * 0.136, 0.399, 0.126, s * 0.162, 0.439, 0.103, 0.004, 0.004, 6)
      b.line(warm, s * 0.136, 0.399, 0.129, s * 0.162, 0.439, 0.106, 0.0015, 0.0015, 5)
      b.box(steel, s * 0.117, 0.281, 0.142, 0.017, 0.027, 0.011, 0, s * 0.44)
    }
  }
  for (const s of [-1, 1]) {
    for (let i = 6; i < 10; i++) {
      const side = (k) => seam(k, s * (0.085 + 0.01 * (k - 6)))
      b.line(zipper, ...side(i), ...side(i + 1), 0.005, 0.005, 6)
    }
    if (index === 4) {
      for (const [j, c] of [0xe53230, warm, 0x168254].entries())
        b.box(c, s * 0.147, 0.333 + j * 0.015, 0.128, 0.109, 0.015, 0.012, 0, s * 0.51)
    }
  }
  b.line(zipper, ...seam(base.length - 3), 0, 0.476, 0.168, 0.006, 0.006, 6)
  b.line(zipper, 0, 0.476, 0.168, 0, 0.56, 0.157, 0.007, 0.007, 6)
  b.box(steel, 0.002, 0.498, 0.175, 0.009, 0.052, 0.009, 0.06)
  for (let i = 8; i < 12; i++) b.line(zipper, ...seam(i, 0.073), ...seam(i + 1, 0.073), 0.005, 0.005, 6)
  b.box(steel, ...seam(11, 0.073), 0.009, 0.031, 0.013)

  // In a seated or tucked pose, the front of a shell bunches above
  // the thighs. Bias the hem and its hardware toward the pelvis.
  if (index && (kind === 'board' || kind === 'seat')) {
    const seated = kind === 'seat'
    const hem = []
    for (let i = 0; i < b.p.length; i += 3) {
      const x = b.p[i],
        y = b.p[i + 1],
        z = b.p[i + 2]
      const f = clamp((0.27 - y) / 0.33)
      const front = clamp((z + 0.046 - (seated ? 0 : x * 0.56)) / 0.2)
      b.p[i] = x * (1 + 0.04 * f)
      b.p[i + 1] += f * (0.022 + (seated ? 0.184 : 0.128) * front)
      if (seated && f) hem.push(i + 1, b.p[i + 1], b.p[i + 1] - y)
      b.p[i + 2] = z * (1 + 0.04 * f * (2 * front - 1))
    }
    if (seated) b.fitHem = hemMotion(hem)
  }
  return b
}
export function boots(ski, detail) {
  const l = new Batch()
  loft(
    l,
    jet,
    [
      [0.001, 0.001],
      [0.003, 0.081, 0.171, 0.051, 0x435161],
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
  if (detail) {
    for (const side of [-1, 1]) {
      for (let i = 0; i < 7; i++) l.box(0x101621, side * 0.048, 0.016, i * 0.036 - 0.074, 0.04, 0.022, 0.019)
      l.line(0x4e5b68, side * 0.063, 0.061, 0.14, side * 0.067, 0.139, 0.069, 0.007)
      l.line(0x3d4657, side * 0.07, 0.07, 0.138, side * 0.075, 0.069, -0.039, 0.006)
    }
    for (let i = 0; i < 4; i++)
      l.line(
        0x4c5c69,
        -0.052,
        0.112 + i * 0.018,
        0.124 - i * 0.016,
        0.052,
        0.113 + i * 0.018,
        0.118 - i * 0.016,
        0.004,
      )
  }
  if (ski) l.box(navy, 0, 0.012, 0.221, 0.102, 0.055, 0.086).box(navy, 0, 0.025, -0.134, 0.103, 0.08, 0.074)
  return l
}
// Axis y runs from joint (0) to the next joint (-1). Fuller ends at
// elbows and knees conceal the articulation when the rider compresses.
export function limb(c, upper, arm, detail, s) {
  const b = new Batch(),
    r = arm ? (upper ? 0.089 : 0.079) : upper ? 0.111 : 0.105
  const profile = upper
    ? [
        [-1.24, 0.13],
        [-1.19, 0.6],
        [-1.11, 0.85],
        [-1, 1],
        [-0.92, 0.96],
        [-0.86, 1.04],
        [-0.77, 0.98],
        [-0.66, 1.01],
        [-0.45, 1.04],
        [-0.22, 1.12],
        [0, 1.07],
        [0.125, 0.92],
        [0.218, 0.64],
        [0.26, 0.13],
      ]
    : [
        [-1, 0.47],
        [-0.964, 0.99],
        [-0.93, 1.01],
        [-0.9, 1.02],
        [-0.835, 0.93],
        [-0.77, 1.08],
        [-0.691, 1.01],
        [-0.627, 1.07],
        [-0.557, 0.974],
        [-0.432, 1.063],
        [-0.315, 1.02],
        [-0.17, 1.062],
        [-0.083, 0.98],
        [0, 0.973],
        [0.117, 0.853],
        [0.195, 0.57],
        [0.224, 0.12],
      ]
  loft(
    b,
    c,
    profile.map(([y, w], j) => {
      const h = !upper && !arm ? y * 0.85 : y
      const shade = (j % 5 === 0 ? 0.73 : j % 3 === 1 ? 0.86 : 1) * (h < -0.925 && !upper ? 0.62 : 1)
      const taper = arm ? (upper ? 1.1 + 0.183 * y : 1.093 + 0.237 * y) : upper ? clamp(0.55 - y, 0.28, 1) : 1
      const radius = r * w * taper
      return [h, radius, radius * (upper && !arm ? 1.11 : 1.03), 0, c, shade]
    }),
    detail ? 28 : 10,
    detail ? (arm ? 0.051 : 0.063) : 0.045,
  )
  if (detail) crease(b, 28, profile.length, 1, true)
  if (!arm && upper) {
    const flap = detail ? 0x293957 : 0x334662
    b.box(c, s * 0.103, -0.514, 0.002, 0.028, 0.243, 0.145)
    b.box(flap, s * 0.121, -0.407, 0.004, 0.016, 0.085, 0.146)
    b.box(steel, s * 0.13, -0.429, 0.006, 0.005, 0.023, 0.017)
    if (detail) {
      b.box(0x18263f, s * 0.121, -0.458, 0.004, 0.011, 0.016, 0.137)
      b.line(0x455474, s * 0.117, -0.451, -0.066, s * 0.112, -0.611, -0.064, 0.003, 0.003, 5)
    }
  }
  if (arm && detail) {
    if (upper) {
      b.box(c, s * 0.088, -0.452, -0.004, 0.016, 0.286, 0.098)
      b.box(navy, s * 0.098, -0.417, -0.004, 0.009, 0.161, 0.059)
      for (let i = 0; i < 3; i++)
        b.box(warm, s * 0.104, -0.446 + i * 0.032, -0.003, 0.004, 0.014, 0.036 - 0.008 * i)
    } else {
      b.box(c, s * 0.061, -0.886, 0.01, 0.023, 0.112, 0.082)
      b.box(0x363950, s * 0.072, -0.9, 0.016, 0.011, 0.078, 0.051)
    }
  }
  return b
}
// The grip, shaft and basket use the wrist's local -Y axis. One rigid
// mesh is enough for the whole hand, including its trailing pole.
export const poleLength = 1.074
export function gloves(s, detail, ski, carrying) {
  const b = new Batch()
  b.line(binding, 0, 0.045, 0, 0, -0.05, 0.001, 0.069, 0.054)
  b.line(jet, 0, -0.024, 0, 0, -0.039, 0.001, 0.067, 0.065)
  b.ball(0x212632, 0, -0.091, 0.012, 0.043, detail ? 0.058 : 0.079, 0.057)
  if (carrying) {
    // Thumb is on the base, the fingertips curl onto the top sheet.
    b.line(jet, 0.026, -0.062, 0.046, 0.069, -0.108, 0.041, 0.025, 0.018, 7)
    b.ball(jet, 0.068, -0.114, 0.041, 0.017, 0.024, 0.017)
  } else b.ball(jet, -s * 0.036, -0.086, 0.054, 0.026, 0.063, 0.025, -0.72)
  if (detail)
    for (let j = 0; j < 4; j++) {
      const z = (j - 1.5) * 0.026 + 0.013
      const y = -0.171 + Math.abs(j - 2) * 0.008
      b.line(0x141b26, s * 0.007, -0.115, z, -s * 0.009, y + 0.023, z, 0.018, 0.016, 6)
      b.line(0x141b26, -s * 0.009, y + 0.023, z, -s * (carrying ? 0.014 : 0.029), y, z, 0.016, 0.014, 6)
      b.ball(0x364050, s * 0.034, -0.117, z, 0.012, 0.017, 0.015)
    }
  if (detail) {
    b.box(0x515a6b, 0.058 * s, -0.012, 0, 0.012, 0.019, 0.096)
    b.box(0xc8d0db, 0.066 * s, -0.011, 0.024, 0.01, 0.021, 0.023)
    b.box(0x28303e, 0.038 * s, -0.079, 0.012, 0.013, 0.038, 0.061)
  }
  if (ski) {
    b.line(binding, 0, -0.134, 0, 0, -0.219, 0, 0.017, 0.02, 7)
      .line(0xffac34, 0, -0.213, 0, 0, -0.241, 0, 0.014, 0.014, 7)
      .line(0x344760, 0, -0.239, 0, 0, -0.439, 0, 0.013, 0.011, 7)
      .line(steel, 0, -0.438, 0, 0, -1.024, 0, 0.011, 0.0075, 7)
      .line(jet, 0, -1.013, 0, 0, -1.034, 0, 0.018, 0.049, 9)
      .line(jet, 0, -1.034, 0, 0, -poleLength, 0, 0.009, 0.004, 6)
  }
  return b
}
