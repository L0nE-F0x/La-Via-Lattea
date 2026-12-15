import * as T from 'three/webgpu'
import { Batch, clamp } from './geometry.js'
import { loadModel } from './resort-models.js'
import { loft } from './snowgear.js'

const liner = 0x141a26,
  earpiece = 0x252e3a
const skin = [0xd99b78, 0xe0a179, 0xeab582, 0xb8754d, 0xb57451, 0xe0a88d, 0x864b32, 0xebbe95]
const hair = [0x5a3826, 0x69391e, 0xbb7336, 0x392225, 0x322220, 0x71322b, 0x2b1d19, 0x956544]
const helmets = [0x384866, 0xe8f1f6, 0xf8e9da, 0x68b3ba, 0x19355e, 0x743458, 0x25464d, 0xebab31]
const wool = [0x273042, 0xf3dfba, 0xaa2e2d, 0x214750, 0x253754, 0xe3b272, 0xf3cea2, 0xa63128]
export const wearsHat = (kind, id) => kind === 'walk' && [2, 3, 5, 7].includes(id)
// Keep the silhouette and colours of the full outfit in the instanced
// batches. Coordinates are relative to the eye line.
const distant = new T.IcosahedronGeometry(1, 1)
export function distantHead(b, id, kind, y, z) {
  const hat = wearsHat(kind, id)
  const raised = kind === 'walk' || (kind === 'board' && id === 4)
  b.add(distant, hat ? hair[id] : earpiece, 0, y, z, 0.121, 0.137, 0.133)
  if (raised) b.add(distant, skin[id], 0, y - 0.031, z + 0.054, 0.105, 0.101, 0.08)
  b.add(distant, hat ? wool[id] : helmets[id], 0, y + 0.076, z - 0.011, 0.136, 0.103, 0.149)
  if (!hat) b.box(id % 2 ? 0x71afe9 : 0xffb12c, 0, y + (raised ? 0.097 : 0), z + 0.127, 0.208, 0.075, 0.06)
}
const oval = new T.SphereGeometry(1, 8, 5)

// Build the nose, eye sockets, smile creases and chin into the same surface.
// Only faces seen in conversation get the closely spaced rings.
function face(b, id, open, hat) {
  const tint = skin[id],
    locks = hair[id]
  const beard = [0, 1, 4, 6].includes(id)
  const braid = id === 5
  const blush = new T.Color(0xdb493d),
    shade = new T.Color(locks)
  const lip = new T.Color(tint).lerp(new T.Color(0x942a2b), beard ? 0.52 : 0.63)
  const base = new T.Color(),
    dark = 0x2a1b20
  const rings = [
    [-0.132, 0.004, 0.009, 0.066],
    [-0.125, 0.036, 0.046, 0.048],
    [-0.11, 0.059, 0.073, 0.026],
    [-0.088, 0.078, 0.093, 0.01],
    [-0.067, 0.088, 0.101, 0.004],
    [-0.04, 0.096, 0.108, 0.001],
    [-0.02, 0.098, 0.111, 0],
    [0, 0.098, 0.109, 0],
    [0.025, 0.101, 0.113, -0.001],
    [0.055, 0.1, 0.114, -0.005],
    [0.092, 0.087, 0.098, -0.01],
    [0.122, 0.032, 0.04, -0.016],
  ]
  const rows = []
  for (let i = 1; i < rings.length; i++) {
    const count = open && i < 10 ? 4 : 2
    for (let j = 0; j < count; j++) rows.push(rings[i - 1].map((v, k) => v + ((rings[i][k] - v) * j) / count))
  }
  rows.push(rings.at(-1))
  const n = open ? 64 : 30
  loft(b, tint, rows, n)
  const jaw = b.p.length
  for (let i = 0; i < jaw; i += 3) {
    const x = Math.abs(b.p[i]),
      y = b.p[i + 1],
      z = b.p[i + 2]
    b.p[i] *= 1 + clamp((-y - 0.03) / 0.068) * (beard ? 0.108 : -0.058)
    if (z < 0.016) continue
    const bump = (u, v, w, h) => Math.exp(-(((x - u) / w) ** 2 + ((y - v) / h) ** 2))
    const cheek = bump(0.056, -0.036, 0.029, 0.024),
      socket = bump(0.038, 0, 0.027, 0.014)
    const brow = bump(0.037, 0.018, 0.03, 0.011),
      temple = clamp((x - 0.067) / 0.03)
    const bridge = bump(0, -0.019, 0.013, 0.035),
      tip = bump(0, -0.042, 0.014, 0.011)
    const nostril = bump(0.014, -0.047, 0.009, 0.007),
      chin = bump(0, -0.106, 0.033, 0.016)
    const smile = bump(0.036 - (y + 0.067) * 0.62, -0.065, 0.004, 0.019)
    const mouth = bump(0, -0.075, 0.039, 0.018)
    b.p[i + 2] +=
      0.009 * cheek -
      0.004 * socket +
      0.005 * brow +
      0.017 * bridge +
      0.019 * tip +
      0.012 * nostril +
      0.008 * chin +
      0.008 * mouth -
      0.0018 * smile -
      0.003 * bump(0, -0.095, 0.018, 0.006)
    base.set(tint).lerp(blush, 0.38 * cheek + 0.28 * tip + 0.22 * nostril)
    base.multiplyScalar(
      (1 - 0.26 * temple - 0.25 * clamp((y - 0.017) / 0.027)) *
        (1 +
          0.06 * cheek -
          0.45 * socket -
          0.23 * smile -
          0.32 * bump(0, -0.055, 0.019, 0.005) -
          0.23 * bump(0.041, -0.012, 0.021, 0.006)),
    )
    if (beard) {
      const edge = clamp((-y - 0.085 + x * 0.61 + 0.002 * Math.cos(x * 620)) / 0.015)
      const stubble = clamp(
        edge + 0.89 * bump(0.012, -0.065, 0.02, 0.006) + 0.65 * bump(0, -0.094, 0.015, 0.007),
      )
      const grain = 0.95 + 0.05 * Math.sin(i * i * 1.37)
      base.lerp(shade, stubble * grain * (id === 1 ? 0.97 : 0.73))
    }
    base.toArray(b.c, i)
  }
  // The light must track the sculpted surface, including the sides of the bridge.
  const surface = b.geom()
  surface.computeVertexNormals()
  b.n = Array.from(surface.attributes.normal.array)
  b.add(oval, 0x232533, 0, -0.135, -0.011, 0.071, 0.069, 0.069)
  for (const s of [-1, 1]) {
    b.add(oval, 0x652f27, s * 0.011, -0.051, 0.122, 0.004, 0.0019, 0.002)
  }

  // Curved ribbons follow the cheeks. The inner lip opens around the
  // teeth, leaving both corners attached when the jaw drops.
  const mouth = b.p.length
  function band(columns, rows, vertex) {
    const p = [],
      c = [],
      idx = []
    for (let i = 0; i <= columns; i++)
      for (let j = 0; j < rows; j++) {
        const [x, y, z, t] = vertex(i / columns, j)
        p.push(x, y, z)
        base.set(t)
        c.push(base.r, base.g, base.b)
        const k = p.length / 3 - 1
        if (i && j) idx.push(k - rows - 1, k - 1, k, k - rows - 1, k, k - rows)
      }
    const g = new T.BufferGeometry()
    for (const [key, values] of Object.entries({ position: p, color: c }))
      g.setAttribute(key, new T.Float32BufferAttribute(values, 3))
    g.setIndex(idx)
    g.computeVertexNormals()
    b.add(g, 0xffffff)
  }
  band(18, 7, (f, j) => {
    const u = f * 2 - 1,
      a = 1 - u * u
    const y = -0.0715 - (open ? 0.006 : 0.004) * a + 0.001 * u
    const z = 0.115 - u * u * 0.01
    const height = [-0.009, -0.006, -0.0045, -0.0015, open ? 0.002 : 0, 0.004, 0.0055][j]
    const depth = [-0.003, 0.002, 0, 0.0004, 0.001, 0.002, -0.004][j]
    return [
      u * 0.033,
      y + a * height,
      z + a * depth,
      [lip, lip, 0x582626, 0x381c21, open ? 0xffead4 : dark, lip, lip][j],
    ]
  })
  const features = b.p.length
  if (open)
    for (const s of [-1, 1]) {
      const iris = [0x586976, 0x3b6968, 0x8f542a, 0x4a8595, 0x694831, 0x456454, 0x643722, 0x715635][id]
      const lid = new T.Color(tint).lerp(new T.Color(dark), 0.36)
      // Almond-shaped eyelids wrap around the eyeball, tapering into
      // the temple. Reverse the left strip to keep both normals outward.
      band(16, 7, (f, j) => {
        const u = (2 * f - 1) * s,
          a = 1 - u * u
        const x = 0.037 + u * 0.02,
          y = -0.003 + 0.0015 * u
        const z = 0.108 - u * 0.009 - u * u * 0.004
        return [
          s * x,
          y + a * [-0.01, -0.006, -0.004, 0, 0.004, 0.007, 0.011][j],
          z + a * [-0.003, 0.0004, 0, 0.001, 0, 0.0021, 0.0003][j],
          [tint, lid, 0xb48b78, 0xf3d8c4, 0xaf8e80, dark, lid][j],
        ]
      })
      b.add(oval, dark, s * 0.036, -0.003, 0.109, 0.0085, 0.0069, 0.0037)
      b.add(oval, iris, s * 0.036, -0.0036, 0.11, 0.007, 0.0057, 0.0035)
      b.add(oval, 0x141322, s * 0.036, -0.0029, 0.111, 0.0045, 0.0045, 0.0033)
      b.add(oval, 0xfffaf1, s * 0.036 - 0.002, 0.0001, 0.114, 0.0019, 0.0017, 0.001)
    }
  const brows = b.p.length
  if (open)
    for (const s of [-1, 1]) {
      const brow = new T.Color(locks).multiplyScalar(0.61)
      band(10, 3, (f, j) => {
        const t = s > 0 ? f : 1 - f
        const h = 0.019 + 0.005 * Math.sin(t * 3.9) + s * 0.0015 + (id % 3) * 0.001
        return [
          s * (0.016 + t * 0.052),
          h + (j - 1) * (0.004 - 0.0036 * t * t),
          0.116 - 0.01 * t - 0.021 * t * t + (j === 1 ? 0.001 : 0),
          j === 2 ? locks : brow,
        ]
      })
    }
  const end = b.p.length
  for (const s of [-1, 1]) {
    if (hat) {
      b.add(oval, tint, s * 0.098, -0.032, -0.004, 0.015, 0.034, 0.022)
      b.add(oval, lip, s * 0.108, -0.033, -0.003, 0.006, 0.017, 0.013)
      for (let k = 0; k < 3; k++)
        b.add(oval, locks, s * (0.086 + 0.008 * k), 0.012 - 0.011 * k, 0.052 - 0.028 * k, 0.018, 0.042, 0.03)
      const strand = new T.Color(locks).multiplyScalar(1.37)
      for (let k = 0; k < 4; k++) {
        const x = s * (0.072 + 0.007 * k)
        b.line(
          k % 2 ? strand : locks,
          x,
          0.044,
          0.098 - k * 0.006,
          x + s * 0.008,
          0.009 - k * 0.004,
          0.081 - k * 0.007,
          0.007,
          0.004,
          5,
        )
        b.line(
          k % 2 ? strand : locks,
          x + s * 0.008,
          0.009 - k * 0.004,
          0.081 - k * 0.007,
          x + s * 0.003,
          -0.028 - k * 0.006,
          0.067 - k * 0.009,
          0.004,
          0.001,
          5,
        )
      }
    } else {
      if (open) {
        // Dark hair escapes under the liner, above each temple.
        for (let i = 0; i < 7; i++) {
          const x = 0.067 + i * 0.004
          b.add(
            oval,
            i % 3 ? locks : shade.clone().multiplyScalar(1.5),
            s * x,
            0.033 - i * 0.005,
            0.073 - i * 0.009,
            0.01,
            0.025 + 0.005 * Math.sin(i * 2 + id),
            0.015,
          )
        }
      }
      b.add(oval, earpiece, 0.106 * s, -0.032, -0.005, 0.025, 0.063, 0.053)
      b.add(oval, liner, 0.117 * s, -0.034, -0.004, 0.017, 0.049, 0.041)
      b.line(liner, s * 0.106, -0.059, 0.016, s * 0.052, -0.121, 0.039, 0.008, 0.011, 6)
    }
    if (braid) {
      for (let i = 0; i < 7; i++)
        b.add(
          oval,
          locks,
          s * (0.083 + 0.012 * Math.sin(i * 1.7)),
          0.002 - i * 0.027,
          -0.087 - 0.012 * i,
          0.03 - i * 0.0012,
          0.04,
          0.039,
        )
      b.add(oval, liner, s * 0.071, -0.173, -0.159, 0.021, 0.009, 0.027)
    }
  }
  if (hat || braid) {
    b.ball(locks, 0, 0.001, -0.043, 0.104, 0.114, 0.09)
    for (let i = -3; i <= 3; i++)
      b.add(
        oval,
        locks,
        i * 0.026,
        -0.059 - 0.004 * Math.sin(i + id),
        -0.111 + 0.004 * i * i,
        0.027,
        0.049,
        0.019,
      )
  } else b.ball(earpiece, 0, -0.001, -0.061, 0.112, 0.126, 0.079)
  return { jaw, mouth, features, brows, end }
}

function words(t) {
  const chatter = clamp((2.57 - t) * 3) * clamp(t * 7)
  return {
    vowel: chatter * clamp(0.44 + 0.32 * Math.sin(23 * t) + 0.24 * Math.sin(14 * t)),
    blink: clamp(1.24 - Math.abs(((t + 1.85) % 3.73) - 3.24) / 0.096),
    emphasis: 0.005 * chatter * Math.sin(t * 5),
  }
}

// Keep heads independent of jackets. LOD state and expressions belong to
// the actor, texture and vertex data belong to the shared GLB.
const villagers = [
  ['nico', 'pietro', 'gioia', 'matteo', 'celine', 'noemie', 'kenji', 'mara'],
  ['nico', 'mara', 'pietro', 'gioia', 'matteo', 'celine', 'nico', 'noemie'],
]
const riders = ['alessio', 'pietro', 'lou', 'alessio', 'celine', 'lou', 'kenji', 'lou']

export function headStyle(id, active, variant = 0) {
  return active ? riders[id] : villagers[variant % 2][id]
}

export async function fittedHead(helmet, id, active, variant = 0) {
  const key = headStyle(id, active, variant)
  const scene = await loadModel(key)
  if (!scene) return
  const label = key[0].toUpperCase() + key.slice(1)
  const near = scene.getObjectByName(label).clone()
  const far = scene.getObjectByName(label + 'Distant').clone()
  const { Speak, Blink } = near.morphTargetDictionary
  const head = new T.LOD()
  for (const part of [near, far]) part.castShadow = part.receiveShadow = true
  head.addLevel(near, 0)
  head.addLevel(far, 12, 0.14)
  for (const child of helmet.children) child.geometry.dispose()
  helmet.clear()
  helmet.add(head)
  return (clock, speaking) => {
    const { vowel, blink } = words(clock)
    near.morphTargetInfluences[Speak] = speaking ? vowel : 0
    if (Blink !== undefined) near.morphTargetInfluences[Blink] = blink
  }
}

// Deform only the face vertices while speaking. The game already pauses
// the rest of the crowd during a conversation. Idle actors cost no uploads.
export function expression(geometry, zones) {
  const { jaw, mouth, features, brows, end } = zones
  const pos = geometry.attributes.position
  const rest = pos.array.slice(0, end)
  let active = false
  return (clock, speaking) => {
    if (!active && !speaking) return
    const t = speaking ? clock : 0
    const { vowel, blink, emphasis } = words(t)
    if (!active && !vowel && !blink && !emphasis) return
    active = !!(vowel || blink || emphasis)
    for (let i = 0; i < jaw; i += 3)
      pos.array[i + 1] = rest[i + 1] - 0.004 * vowel * clamp((-rest[i + 1] - 0.06) / 0.054)
    for (let i = mouth; i < features; i += 3) {
      const y = rest[i + 1]
      pos.array[i + 1] = y - 0.008 * vowel * clamp((-y - 0.076) / 0.006)
      pos.array[i] = rest[i] * (1 - vowel * 0.061)
    }
    for (let i = features; i < brows; i += 3) pos.array[i + 1] = rest[i + 1] - (rest[i + 1] + 0.006) * blink
    for (let i = brows; i < end; i += 3) pos.array[i + 1] = rest[i + 1] + emphasis
    pos.clearUpdateRanges()
    pos.addUpdateRange(0, end)
    pos.needsUpdate = true
  }
}

function beanie(b, id) {
  const c = wool[id],
    start = b.p.length
  loft(
    b,
    c,
    [
      [0.026, 0.092, 0.11, 0, c, 0.45],
      [0.029, 0.122, 0.137],
      [0.037, 0.128, 0.14],
      [0.066, 0.125, 0.14],
      [0.076, 0.121, 0.136, 0, c, 0.75],
      [0.078, 0.112, 0.128, 0, c, 0.53],
      [0.088, 0.115, 0.132],
      [0.12, 0.104, 0.117, -0.011],
      [0.149, 0.088, 0.09, -0.023],
      [0.159, 0.061, 0.061, -0.036],
      [0.168, 0.009, 0.011, -0.049],
    ],
    24,
    0.022,
  )
  for (let i = 0; i < 28; i++) {
    const a = (i * Math.PI) / 14,
      x = 0.125 * Math.sin(a),
      z = 0.139 * Math.cos(a)
    b.line(c, x, 0.037, z, x, 0.067, z, 0.0035, 0.003, 5)
  }
  // Roll the wool down around the back of the skull.
  for (let i = start; i < b.p.length; i += 3) {
    const z = b.p[i + 2],
      y = b.p[i + 1]
    if (y > 0.014) b.p[i + 1] += 0.02 * clamp((z - 0.048) / 0.071)
    if (y > 0.014)
      b.p[i + 1] -= Math.max(0, 0.061 - z) * Math.min(0.64, (y - 0.014) * 47) * Math.max(0, 1 - y * 6)
  }
  b.box(0xe3b68a, 0.028, 0.069, 0.138, 0.041, 0.029, 0.006, 0, 0.19)
  b.box(0x8b5234, 0.029, 0.069, 0.142, 0.024, 0.01, 0.002, 0, 0.19)
  if (id === 2 || id === 5) b.ball(c, 0, 0.19, -0.056, 0.047, 0.042, 0.046)
}

// A curved single lens inset in a continuous rim. Baked sunrise and dark
// mountain reflections keep it readable even without a reflection probe.
function goggles(b, id, raised) {
  const gold = id % 2 === 0,
    rows = [
      [-0.055, 0.81, liner],
      [-0.048, 0.96, liner],
      [-0.038, 0.96, gold ? 0x923b02 : 0x194178],
      [-0.017, 1, gold ? 0xf47d09 : 0x3878bf],
      [-0.007, 1, gold ? 0x884308 : 0x2e4264],
      [-0.003, 1, gold ? 0xffac12 : 0x96cce3],
      [0.021, 1, gold ? 0xffdf7a : 0xd3ebff],
      [0.034, 0.96, gold ? 0xf28604 : 0x806cb0],
      [0.04, 0.94, liner],
      [0.049, 0.83, liner],
    ]
  const n = 24
  for (let i = 0; i < rows.length; i++) {
    const [y, width, tint] = rows[i]
    for (let j = 0; j <= n; j++) {
      const u = (j / n) * 2 - 1,
        x = u * width
      const notch = Math.max(0, 1 - Math.abs(u) * 3.8) * Math.max(0, -y) * 0.55
      const ridge = i === 4 || i === 5 ? 0.003 * Math.sin(18 * u) + 0.003 * Math.sin(11 * u) : 0
      const k = b.p.length / 3,
        rim = i === 0 || i === 9 || !j || j === n
      b.p.push(
        0.123 * x,
        y + notch + ridge + (raised ? 0.113 : 0) - x * x * (y > 0 ? 0.013 : -0.006),
        0.163 - 0.074 * x * x - 3.1 * y * y + (raised ? 0.014 - y * 0.47 : 0) - (rim ? 0.015 : 0),
      )
      b.n.push(x * 0.75, y * 4, 0.98 - 0.5 * x * x)
      const color = new T.Color(rim ? liner : tint).multiplyScalar(1.07 - 0.43 * x * x)
      b.c.push(color.r, color.g, color.b)
      if (i && j) b.i.push(k - n - 2, k - n - 1, k, k - n - 2, k, k - 1)
    }
  }
}

export function portrait(id, hat, raised) {
  const b = new Batch()
  const zones = face(b, id, hat || raised, hat)
  if (hat) {
    zones.capStart = b.p.length / 3
    beanie(b, id)
    return { b, zones }
  }
  const c = helmets[id],
    start = b.p.length
  loft(
    b,
    c,
    [
      [-0.014, 0.082, 0.094, -0.026, liner],
      [0.019, 0.12, 0.136, -0.009, liner],
      [0.031, 0.126, 0.14, -0.005, liner],
      [0.04, 0.131, 0.144, -0.005, liner],
      [0.044, 0.132, 0.145, -0.006],
      [0.062, 0.131, 0.148, -0.005],
      [0.096, 0.121, 0.139, -0.007, c, 1.08],
      [0.127, 0.101, 0.119, -0.008, c, 1.14],
      [0.149, 0.072, 0.092, -0.009, c, 1.21],
      [0.166, 0.045, 0.06, -0.009, c, 1.24],
      [0.171, 0.002, 0.002, -0.01, c, 1.27],
    ],
    raised || !id ? 32 : 16,
  )
  // Sweep the front rim above the brows when goggles are parked.
  if (raised)
    for (let i = start; i < b.p.length; i += 3) {
      const y = b.p[i + 1],
        z = b.p[i + 2]
      b.p[i + 1] += clamp((z - 0.04) / 0.066) * clamp((0.09 - y) / 0.075) * 0.055
    }
  if (raised) {
    for (const s of [-1, 1]) {
      for (let j = 0; j < 3; j++)
        b.ball(
          0x182232,
          s * (0.042 + 0.023 * j),
          0.149 - j * 0.013,
          -0.028,
          0.006,
          0.007,
          0.028,
          0.04,
          0,
          -s * 0.43,
        )
    }
  }
  if (!raised) b.ball(c, 0, 0.052, 0.106, 0.12, 0.014, 0.064)
  const y = raised ? 0.096 : 0.007
  loft(
    b,
    liner,
    [
      [y - 0.019, 0.132, 0.149, -0.006],
      [y + 0.019, 0.133, 0.149, -0.006],
    ],
    24,
  )
  for (const s of [-1, 1]) {
    b.box(earpiece, 0.133 * s, y, 0.004, 0.006, 0.024, 0.055)
    b.box(0x758599, 0.129 * s, y, -0.046, 0.011, 0.029, 0.014, 0, 0.25 * s)
    b.box(0xf4eadd, 0.133 * s, y, 0.004, 0.006, 0.005, 0.029)
    if (!id) {
      b.ball(0x0b111e, s * 0.067, 0.128, 0.065, 0.008, 0.004, 0.019, -0.365, 0, -s * 0.436)
      b.ball(0x101623, s * 0.037, 0.162, -0.025, 0.009, 0.004, 0.025, 0.096, 0, -s * 0.22)
      b.ball(0x101623, s * 0.086, 0.115, -0.065, 0.009, 0.004, 0.024, 0.42, 0, -s * 0.58)
      b.ball(0x101623, s * 0.038, 0.124, -0.117, 0.017, 0.005, 0.009, 0.54, 0, s * 0.17)
      b.box(0xcfd9e8, s * 0.035, y, -0.151, 0.005, 0.018, 0.003, 0, -0.2 * s, 0.34)
      b.box(0x41546b, s * 0.022, y, -0.155, 0.004, 0.037, 0.005)
    }
  }
  if (!id) {
    b.box(earpiece, 0, 0.021, -0.156, 0.027, 0.069, 0.011)
    b.ball(0x728099, 0, 0.046, -0.162, 0.007, 0.007, 0.003)
    b.box(0x485268, 0, -0.01, -0.155, 0.035, 0.011, 0.01)
  }
  const glass = new Batch()
  goggles(glass, id, raised)
  if (!raised && !id) {
    for (let i = 0; i < 2; i++)
      glass.line(
        0xffedc8,
        -0.068 + i * 0.011,
        0.019,
        0.141 + i * 0.006,
        -0.08 + i * 0.011,
        0.001,
        0.133 + i * 0.008,
        0.0018,
        0.001,
        5,
      )
  }
  if (raised) {
    for (let i = 0; i < 3; i++)
      glass.line(
        0xf2ebd8,
        0.063 + 0.008 * i,
        0.129,
        0.147 - 0.006 * i,
        0.049 + 0.008 * i,
        0.112,
        0.164 - 0.006 * i,
        0.0028,
        0.0017,
        6,
      )
  } else if (id) b.add(glass.geom(), 0xffffff)
  return { b, zones, glass: id && !raised ? null : glass }
}
