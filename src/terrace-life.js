import { faceUV, grainTile, relief } from './surface-detail.js'
import * as T from 'three/webgpu'
import {
  attribute,
  cameraWorldMatrix,
  float,
  hash,
  mix as blend,
  modelWorldMatrixInverse,
  normalLocal,
  positionLocal,
  texture,
  time,
  uv,
  vec2,
  vec3,
  vec4,
} from 'three/tsl'
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js'
import { Batch, mesh, solid } from './geometry.js'
import { grain, sheet } from './craft.js'
import { organic } from './organic.js'
import { person } from './people.js'
import { releaseAfterUpload } from './texture-memory.js'

const iron = 0x25282e,
  steel = 0xaab2bb,
  white = 0xf7faff,
  cream = 0xf4ead6,
  wine = 0xa92a22

// A ski or board from a sidecut outline: steel edge, base, and a printed top
// sheet that curls up at the shovel. Stands on its tail along +y.
export function plank(length, waist, shovel, inks, pattern = 0) {
  const g = new Batch(),
    n = 22,
    c = new T.Color(),
    trim = new T.Color(0x7d858f)
  const tail = shovel * 0.86,
    tips = Math.min(0.24, length * 0.15)
  const rows = []
  for (let i = 0; i <= n; i++) {
    // Cluster rows near the two ends, where the outline turns.
    const t = 0.5 - 0.5 * Math.cos((Math.PI * i) / n),
      y = t * length
    const side = waist + ((t < 0.5 ? tail : shovel) - waist) * Math.abs(2 * t - 1) ** 1.8
    const nose = Math.min(1, (length - y) / (shovel * 1.5)),
      heel = Math.min(1, y / (shovel * 0.9))
    const half = side * Math.sqrt(1 - (1 - nose) ** 2 * 0.985) * Math.sqrt(1 - (1 - heel) ** 2 * 0.7)
    const z =
      0.095 * Math.max(0, (y - length + tips) / tips) ** 2 + 0.03 * Math.max(0, (0.07 - y) / 0.07) ** 2
    rows.push([y, half, z, t])
  }
  const thick = 0.011
  const put = (x, y, z, nx, ny, nz) => {
    g.p.push(x, y, z)
    g.n.push(nx, ny, nz)
    g.c.push(c.r, c.g, c.b)
    return g.p.length / 3 - 1
  }
  const band = (t, u) => {
    const k =
      pattern === 0
        ? Math.floor(t * 5 + u * 0.4)
        : pattern === 1
          ? Math.floor(t * 9 - Math.abs(u) * 1.4)
          : t > 0.58
            ? Math.abs(u) < 0.4
              ? 2
              : 1
            : t < 0.3
              ? 1
              : 0
    return inks[((k % inks.length) + inks.length) % inks.length]
  }
  for (let i = 0; i < n; i++) {
    const [y, h, z, t] = rows[i],
      [Y, H, Z, S] = rows[i + 1]
    const slope = -(Z - z) / (Y - y || 1)
    for (let j = 0; j < 4; j++) {
      const u = j / 2 - 1,
        v = (j + 1) / 2 - 1
      c.set(band((t + S) / 2, (u + v) / 2))
      const a = put(u * h, y, z + thick, 0, slope, 1),
        b = put(v * h, y, z + thick, 0, slope, 1),
        d = put(v * H, Y, Z + thick, 0, slope, 1),
        e = put(u * H, Y, Z + thick, 0, slope, 1)
      g.i.push(a, b, d, a, d, e)
    }
    c.set(0x1b1d22)
    const a = put(-h, y, z, 0, -slope, -1),
      b = put(h, y, z, 0, -slope, -1),
      d = put(H, Y, Z, 0, -slope, -1),
      e = put(-H, Y, Z, 0, -slope, -1)
    g.i.push(a, d, b, a, e, d)
    c.copy(trim)
    for (const s of [-1, 1]) {
      const p = put(s * h, y, z, s, 0, 0),
        q = put(s * h, y, z + thick, s, 0, 0),
        r = put(s * H, Y, Z + thick, s, 0, 0),
        w = put(s * H, Y, Z, s, 0, 0)
      if (s > 0) g.i.push(p, w, r, p, r, q)
      else g.i.push(p, r, w, p, q, r)
    }
  }
  return g
}
export function ski(length, inks, pattern) {
  const b = plank(length, 0.036, 0.057, inks, pattern)
  const mid = length * 0.47
  b.box(iron, 0, mid + 0.17, 0.034, 0.06, 0.1, 0.045).box(0x50565f, 0, mid + 0.205, 0.061, 0.074, 0.048, 0.03)
  b.box(iron, 0, mid - 0.17, 0.038, 0.058, 0.14, 0.052).box(
    0x50565f,
    0,
    mid - 0.205,
    0.074,
    0.068,
    0.062,
    0.034,
    0.3,
  )
  b.box(inks[1], 0, mid - 0.245, 0.083, 0.036, 0.045, 0.018, 0.3)
  for (const s of [-1, 1])
    b.line(steel, s * 0.047, mid - 0.1, 0.028, s * 0.052, mid - 0.02, -0.035, 0.004, 0.004, 4)
  return b.geom()
}
function snowboard(length, inks, pattern) {
  const b = plank(length, 0.118, 0.148, inks, pattern)
  for (const s of [-1, 1]) {
    const y = length * 0.5 + s * 0.27
    b.box(iron, 0, y, 0.026, 0.2, 0.12, 0.03).box(0x3a3e46, 0.075, y, 0.1, 0.03, 0.15, 0.17, 0, 0.25)
    b.box(0x2c3037, -0.03, y, 0.105, 0.13, 0.05, 0.02).box(0x2c3037, -0.075, y, 0.06, 0.05, 0.05, 0.08)
  }
  return b.geom()
}

const quiver = [
  [1.72, [0xd9412b, 0x1c2430, 0xf1ede4], 2],
  [1.63, [0x1d6fb8, 0xf4c433, 0x14202f], 0],
  [1.78, [0x1b1f26, 0xe2572b, 0xd8dde3], 1],
  [1.58, [0xf0b428, 0x20252d, 0xfaf4e4], 2],
  [1.69, [0x1f8f83, 0xf3efe2, 0x12343b], 0],
  [1.61, [0xeff1ee, 0xc32f2c, 0x274a78], 1],
]
const lean = new T.Quaternion(),
  tilt = new T.Euler()
export function skiRack(wood, snow, misc, x, z, shift, rng) {
  // Two notched rails on a low trestle; skis rest against the upper rail.
  for (const s of [-1, 1]) {
    wood.box(0x8d5d36, x + s * 1.15, 0.5, z, 0.1, 1.0, 0.1)
    wood.box(0x7a4e2d, x + s * 1.15, 0.05, z + 0.02, 0.12, 0.1, 0.48)
    wood.box(0x7a4e2d, x + s * 1.15, 0.28, z + 0.12, 0.07, 0.5, 0.07, -0.55)
    snow.add(ball, white, x + s * 1.15, 1.005, z, 0.068, 0.035, 0.068)
  }
  wood.box(0xa87445, x, 0.93, z, 2.5, 0.1, 0.075).box(0x9a683c, x, 0.16, z + 0.2, 2.4, 0.07, 0.06)
  for (let i = 0; i < 13; i++)
    wood.line(
      0xc08d58,
      x - 1.05 + i * 0.175,
      0.95,
      z + 0.02,
      x - 1.05 + i * 0.175,
      0.97,
      z + 0.13,
      0.013,
      0.011,
      6,
    )
  const place = (g, px, back, side, turn = 0) => {
    tilt.set(-back, turn, side, 'YXZ')
    misc.add(g, 0xffffff, px, 0.012, z + 0.3, 1, 1, 1, lean.setFromEuler(tilt))
  }
  for (let i = 0; i < 5; i++) {
    const [length, inks, pattern] = quiver[(i + shift) % quiver.length],
      px = x - 0.93 + i * 0.35
    const g = ski(length, inks, pattern)
    for (const s of [-1, 1]) place(g, px + s * 0.062, 0.215 + rng() * 0.02, s * 0.012 + (rng() - 0.5) * 0.035)
  }
  place(
    snowboard(1.54, shift ? [0x23272f, 0xe0552c, 0xf3eee2] : [0x1f6f78, 0xf2c14b, 0xf4efe4], 1),
    x + 0.92,
    0.2,
    -0.03,
  )
  // Poles lean between the pairs.
  for (let i = 0; i < 4; i++) {
    const px = x - 0.75 + i * 0.35,
      h = 1.12 + rng() * 0.08,
      dz = h * 0.23
    misc.line(
      [0x2b2f36, 0xc9cfd6, 0x9b2b24, 0x2b2f36][i],
      px,
      0.02,
      z + 0.36,
      px + 0.02,
      h,
      z + 0.36 - dz,
      0.008,
      0.009,
      6,
    )
    misc.line(iron, px + 0.018, h - 0.02, z + 0.36 - dz, px + 0.021, h + 0.1, z + 0.34 - dz, 0.014, 0.017, 7)
    misc.line(iron, px, 0.07, z + 0.348, px, 0.078, z + 0.346, 0.042, 0.042, 9)
  }
}
const ball = new T.IcosahedronGeometry(1, 2)

// Knitted blanket: one colour per stitch, folded over a rail along z.
export function blanket(b, x, y, z, width, drop, seed = 0) {
  const rows = 44,
    cols = 30,
    red = 0xa8251f,
    oat = 0xefe4cf,
    pine = 0x2f4a3c
  const motif = [
    '..#..#..',
    '.##..##.',
    '########',
    '.##..##.',
    '..#..#..',
    '........',
    '#.#.#.#.',
    '.#.#.#.#',
  ]
  sheet(
    b,
    rows,
    cols,
    (i, j) => {
      const t = (i / rows) * 2 - 1,
        a = Math.abs(t) * drop,
        s = Math.sign(t)
      const bend = 0.135
      const wave =
        Math.sin(j * 0.8 + seed) * 0.013 * Math.min(1, a / 0.15) + Math.sin(j * 0.31 + i * 0.1) * 0.011
      const over = Math.min(a, bend)
      return [
        x + s * (over + wave + Math.max(0, a - bend) * 0.07),
        y - Math.max(0, a - bend * 0.9),
        z + (j / cols - 0.5) * width * (1 - Math.abs(t) * 0.03),
      ]
    },
    (i, j) => {
      const r = i % 22
      if (r < 2 || (r > 10 && r < 13)) return pine
      if (r >= 2 && r < 10) return motif[r - 2][j % 8] === '#' ? oat : red
      return (i + j) % 2 && r % 3 === 0 ? red : oat
    },
  )
  for (const s of [-1, 1])
    for (let j = 0; j < 24; j++) {
      const pz = z + (j / 23 - 0.5) * width * 0.97,
        px = x + s * (0.135 + (drop - 0.135) * 0.07)
      b.line(
        j % 2 ? oat : red,
        px,
        y - drop + 0.135,
        pz,
        px + s * 0.008,
        y - drop + 0.06,
        pz + Math.sin(j * 3) * 0.008,
        0.006,
        0.004,
        4,
      )
    }
}

export function helmet(b, x, y, z, turn, shell, lens) {
  const q = new T.Quaternion().setFromAxisAngle(new T.Vector3(0, 1, 0), turn)
  const at = (g, c, u, v, w, ...s) => {
    const p = new T.Vector3(u, v, w).applyQuaternion(q)
    b.add(g, c, x + p.x, y + p.y, z + p.z, ...s, q)
  }
  at(dome, shell, 0, 0.045, 0, 0.125, 0.135, 0.145)
  at(hoop, iron, 0, 0.05, 0, 0.128, 0.15, 0.148)
  at(visor, iron, 0, 0.083, 0.094, 0.104, 0.052, 0.062)
  at(visor, lens, 0, 0.083, 0.104, 0.09, 0.041, 0.062)
  for (const s of [-1, 1]) at(dome, iron, s * 0.106, 0.015, 0.005, 0.028, 0.05, 0.046)
  for (let i = -1; i <= 1; i++)
    at(dome, 0x15171b, i * 0.045, 0.165 - Math.abs(i) * 0.008, 0.045, 0.011, 0.009, 0.035)
}
const dome = new T.SphereGeometry(1, 18, 10, 0, Math.PI * 2, 0, Math.PI * 0.62),
  hoop = new T.CylinderGeometry(1.015, 1.015, 0.28, 18, 1, true),
  visor = new T.SphereGeometry(1, 16, 10)

const bag = new RoundedBoxGeometry(1, 1, 1, 3, 0.24)
export function backpack(b, x, y, z, turn, main, flash) {
  const q = new T.Quaternion().setFromEuler(new T.Euler(-0.16, turn, 0.05, 'YXZ'))
  const at = (g, c, u, v, w, ...s) => {
    const p = new T.Vector3(u, v, w).applyQuaternion(q)
    b.add(g, c, x + p.x, y + p.y, z + p.z, ...s, q)
  }
  at(bag, main, 0, 0.24, 0, 0.31, 0.46, 0.2)
  at(bag, flash, 0, 0.2, 0.1, 0.25, 0.27, 0.11)
  at(bag, 0x34383f, 0, 0.45, 0.01, 0.29, 0.13, 0.21)
  for (const s of [-1, 1]) {
    at(bag, 0x3a3f47, s * 0.165, 0.15, 0.01, 0.07, 0.2, 0.13)
    at(box, 0x23262c, s * 0.085, 0.34, 0.111, 0.018, 0.32, 0.012)
    at(box, steel, s * 0.085, 0.31, 0.158, 0.027, 0.02, 0.006)
  }
  at(box, 0x23262c, 0, 0.275, 0.157, 0.21, 0.01, 0.006)
  at(hoop, 0x23262c, 0, 0.53, -0.03, 0.04, 0.05, 0.02)
}
const box = new T.BoxGeometry()

// Split logs stacked with the sawn faces out.
export function logs(wood, snow, x0, x1, z, rows, rng) {
  const r = 0.072
  for (let j = 0; j < rows; j++)
    for (let x = x0 + r + (j % 2) * r; x < x1 - r; x += r * 2) {
      const k = r * (0.84 + rng() * 0.2),
        long = 0.31 + rng() * 0.05
      wood.line(
        [0xb98a58, 0xa8784a, 0xc79a68][Math.floor(rng() * 3)],
        x,
        0.035 + r + j * r * 1.76,
        z - long / 2,
        x + (rng() - 0.5) * 0.02,
        0.035 + r + j * r * 1.76,
        z + long / 2,
        k,
        k * 0.96,
        11,
      )
    }
  for (const x of [x0 - 0.02, x1 + 0.02])
    wood.box(0x7a4e2d, x, (rows * r * 1.76) / 2 + 0.06, z, 0.055, rows * r * 1.76 + 0.2, 0.3)
  wood.box(0x7a4e2d, (x0 + x1) / 2, 0.018, z, x1 - x0, 0.035, 0.28)
}

// A golden retriever asleep by the bench. Breathing and the tail run on the GPU.
export function dog(owner, x, z, turn) {
  const gold = 0xd9a561,
    pale = 0xefd2a0,
    deep = 0xb67a3c
  const part = (a, b, ra, rb, c = gold) => ({ a, b, ra, rb, c })
  const body = organic(
    [
      part([-0.22, 0.13, 0.01], [0.1, 0.15, 0], 0.118, 0.138),
      part([0.1, 0.145, 0], [0.23, 0.16, 0], 0.138, 0.116, pale),
      part([-0.3, 0.115, 0.07], [-0.15, 0.085, 0.17], 0.112, 0.062),
      part([-0.31, 0.1, -0.07], [-0.2, 0.07, -0.14], 0.098, 0.058),
      part([-0.16, 0.034, 0.2], [-0.02, 0.028, 0.2], 0.036, 0.03, pale),
      part([0.22, 0.19, 0], [0.34, 0.175, 0.03], 0.1, 0.086),
      part([0.37, 0.15, 0.035], [0.405, 0.152, 0.04], 0.091, 0.083),
      part([0.44, 0.115, 0.047], [0.502, 0.098, 0.055], 0.053, 0.044, pale),
      part([0.375, 0.2, 0.108], [0.4, 0.085, 0.137], 0.033, 0.037, deep),
      part([0.365, 0.2, -0.042], [0.385, 0.08, -0.072], 0.033, 0.037, deep),
      part([0.15, 0.07, 0.12], [0.46, 0.032, 0.14], 0.05, 0.034, pale),
      part([0.15, 0.07, -0.1], [0.43, 0.032, -0.07], 0.05, 0.034, pale),
      part([-0.37, 0.09, 0], [-0.52, 0.05, 0.09], 0.055, 0.056),
      part([-0.52, 0.05, 0.09], [-0.48, 0.04, 0.33], 0.058, 0.024, pale),
    ],
    {
      cell: 0.0165,
      blend: 0.012,
      rough: (u, v, w) =>
        0.0034 * Math.sin(u * 88 + Math.sin(v * 61) * 2) * Math.sin(w * 74 + u * 31) * (u > 0.42 ? 0.15 : 1),
    },
  )
  const b = new Batch().add(body, 0xffffff)
  b.ball(0x1d1512, 0.546, 0.117, 0.06, 0.017, 0.016, 0.023)
  for (const s of [-1, 1])
    b.line(0x2c1a10, 0.452, 0.186, 0.046 + s * 0.047, 0.474, 0.172, 0.05 + s * 0.047, 0.006, 0.006, 5)
  b.add(
    new T.TorusGeometry(0.1, 0.009, 6, 22),
    0xb02a22,
    0.272,
    0.182,
    0.013,
    1,
    1,
    1,
    new T.Quaternion().setFromEuler(new T.Euler(0, 1.38, 0.2)),
  )
  const coat = new T.MeshLambertNodeMaterial({ side: T.FrontSide })
  const p = positionLocal
  const fur = texture(grain, vec2(p.x.mul(2.3).add(p.y.mul(0.8)), p.z.add(p.y).mul(7.3)))
  coat.colorNode = attribute('color', 'vec3').mul(fur.r.mul(0.5).add(fur.g.mul(0.5)).add(0.5))
  const breath = time
    .mul(1.55)
    .sin()
    .mul(0.0042)
    .mul(p.x.add(0.06).abs().smoothstep(0.31, 0.05))
    .mul(p.y.smoothstep(0.03, 0.15))
  const wag = time
    .mul(7)
    .sin()
    .mul(time.mul(0.37).sin().smoothstep(0.72, 0.97))
    .mul(p.x.smoothstep(-0.42, -0.56))
    .mul(0.028)
  coat.positionNode = p.add(normalLocal.mul(breath)).add(vec3(0, 0, wag))
  const m = mesh(b.geom(), coat, owner, x, 0.004, z)
  m.rotation.y = turn
  return m
}

// Sitting companions baked into one draw. They breathe and turn slightly as
// they talk, driven by a phase stored on each vertex.
export function company(owner, seats) {
  const b = new Batch(),
    phase = [],
    inner = new T.Matrix4(),
    facing = new T.Matrix3(),
    v = new T.Vector3(),
    white = new T.Color(1, 1, 1)
  seats.forEach(({ outfit, at, turn, size = 1, moment = 2.1, lift = 0.4 }, n) => {
    const { root, pose } = person('seat', outfit, 'sample')
    root.position.set(...at)
    root.rotation.y = turn
    root.scale.setScalar(size)
    pose(0, moment, 0.41, lift)
    root.updateMatrixWorld(true)
    root.traverseVisible((m) => {
      if (!m.isMesh) return
      const { position, normal, color } = m.geometry.attributes,
        offset = b.p.length / 3,
        base = m.material.vertexColors || color ? white : m.material.color || white
      inner.copy(m.matrixWorld)
      facing.getNormalMatrix(inner)
      for (let i = 0; i < position.count; i++) {
        v.fromBufferAttribute(position, i).applyMatrix4(inner)
        b.p.push(v.x, v.y, v.z)
        phase.push(n * 2.17 + 0.4, Math.max(0, (v.y - at[1]) / size - 0.62), at[0], at[2])
        v.fromBufferAttribute(normal, i).applyMatrix3(facing).normalize()
        b.n.push(v.x, v.y, v.z)
        b.c.push(
          base.r * (color?.getX(i) ?? 1),
          base.g * (color?.getY(i) ?? 1),
          base.b * (color?.getZ(i) ?? 1),
        )
      }
      const index = m.geometry.index
      for (let i = 0; i < (index?.count ?? position.count); i++)
        b.i.push((index ? index.getX(i) : i) + offset)
      m.geometry.dispose()
    })
  })
  const g = b.geom()
  g.setAttribute('seat', new T.Float32BufferAttribute(phase, 4))
  const m = new T.MeshLambertNodeMaterial({ side: T.FrontSide, vertexColors: true })
  relief(m, faceUV().mul(2.6), grainTile.weave, 0.64)
  const seat = attribute('seat', 'vec4'),
    t = time.add(seat.x.mul(3.1))
  const twist = t
    .mul(0.83)
    .sin()
    .mul(0.5)
    .add(t.mul(0.37).sin().mul(0.5))
    .mul(0.16)
    .mul(seat.y.smoothstep(0.02, 0.42))
  const arm = positionLocal.xz.sub(seat.zw)
  const c = twist.cos(),
    s = twist.sin()
  const turned = vec2(arm.x.mul(c).add(arm.y.mul(s)), arm.y.mul(c).sub(arm.x.mul(s)))
  const nod = t.mul(1.71).sin().mul(0.006).mul(seat.y)
  m.positionNode = vec3(turned.x.add(seat.z), positionLocal.y.add(nod), turned.y.add(seat.w))
  return mesh(g, m, owner)
}

// The person behind the counter stands; only the upper body is drawn.
export function server(owner, [x, y, z], outfit = 6) {
  const guest = person('seat', outfit)
  guest.root.position.set(x, y, z)
  owner.add(guest.root)
  guest.pose(0, 0, 0.4, 0)
  guest.root.updateMatrixWorld(true)
  const bounds = new T.Box3(),
    middle = new T.Vector3()
  guest.root.traverse((m) => {
    if (m.isMesh && guest.root.worldToLocal(bounds.setFromObject(m).getCenter(middle)).y < 0.7)
      m.visible = false
  })
  return guest
}

let puffTexture = null
function sharedPuffTexture() {
  if (puffTexture) return puffTexture
  const c = document.createElement('canvas')
  const paintPuff = () => {
    c.width = c.height = 64
    const ctx = c.getContext('2d'),
      fade = ctx.createRadialGradient(32, 32, 0, 32, 32, 32)
    fade.addColorStop(0, '#fff')
    fade.addColorStop(0.45, '#ffffff70')
    fade.addColorStop(1, '#fff0')
    ctx.fillStyle = fade
    ctx.fillRect(0, 0, 64, 64)
  }
  paintPuff()
  puffTexture = releaseAfterUpload(new T.CanvasTexture(c), () => {
    paintPuff()
    puffTexture.needsUpdate = true
  })
  return puffTexture
}

// Steam and chimney smoke: soft quads that rise, spread and fade on the GPU.
// Each source is [x, y, z, radius, rise, size, strength, count].
export function vapour(owner, sources) {
  const p = [],
    corner = [],
    puff = [],
    style = [],
    index = []
  for (const [x, y, z, radius, rise, size, strength, count] of sources)
    for (let i = 0; i < count; i++) {
      const k = p.length / 3
      for (const [u, v] of [
        [0, 0],
        [1, 0],
        [1, 1],
        [0, 1],
      ]) {
        p.push(x, y, z)
        corner.push(u, v)
        puff.push(i / count, radius, rise, size)
        style.push(strength)
      }
      index.push(k, k + 1, k + 2, k, k + 2, k + 3)
    }
  const g = new T.BufferGeometry()
  g.setAttribute('position', new T.Float32BufferAttribute(p, 3))
  g.setAttribute('uv', new T.Float32BufferAttribute(corner, 2))
  g.setAttribute('puff', new T.Float32BufferAttribute(puff, 4))
  g.setAttribute('strength', new T.Float32BufferAttribute(style, 1))
  g.setIndex(index)
  const data = attribute('puff', 'vec4')
  const speed = float(0.34).div(data.z.sqrt().add(0.28))
  const turn = time.mul(speed).add(data.x),
    age = turn.fract(),
    seed = hash(data.x.mul(911).add(turn.floor().mul(13)))
  const sway = age.mul(5.3).add(seed.mul(6.28)).sin()
  const drift = vec3(
    sway.mul(data.y).mul(age.mul(1.4).add(0.35)).add(age.mul(age).mul(data.z).mul(0.21)),
    age.mul(data.z),
    seed.sub(0.5).mul(data.y).mul(2).add(age.mul(data.z).mul(0.06)),
  )
  const span = data.w.mul(age.mul(1.9).add(0.5))
  const flat = uv().sub(0.5).mul(span)
  const side = modelWorldMatrixInverse.mul(vec4(cameraWorldMatrix.element(0).xyz, 0)).xyz,
    rise = modelWorldMatrixInverse.mul(vec4(cameraWorldMatrix.element(1).xyz, 0)).xyz
  const m = new T.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, side: T.DoubleSide })
  m.positionNode = positionLocal.add(drift).add(side.mul(flat.x)).add(rise.mul(flat.y))
  m.colorNode = vec3(0.95, 0.95, 0.97)
  m.opacityNode = texture(sharedPuffTexture())
    .a.mul(age.smoothstep(0, 0.16))
    .mul(float(1).sub(age).pow(1.4))
    .mul(attribute('strength', 'float'))
  const cloud = mesh(g, m, owner)
  cloud.castShadow = cloud.receiveShadow = false
  cloud.frustumCulled = false
  return cloud
}

// Contact shade and trodden powder over the deck. The canvas only stores
// coverage (snow in red, shade in green); the shader breaks it up with grain,
// and the same quad keeps furniture grounded when shadow maps are off.
export function ground(owner, width, depth, contacts, cover) {
  const k = 48,
    c = document.createElement('canvas'),
    W = width * k,
    D = depth * k
  const paintGround = () => {
    c.width = W
    c.height = D
    const ctx = c.getContext('2d', { willReadFrequently: true })
    ctx.fillStyle = '#000'
    ctx.fillRect(0, 0, W, D)
    ctx.globalCompositeOperation = 'lighter'
    for (const [x, z, w, d, alpha] of contacts) {
      ctx.setTransform(w * k, 0, 0, d * k, W / 2 + x * k, D / 2 + z * k)
      const g = ctx.createRadialGradient(0, 0, 0, 0, 0, 1)
      const level = (a) => `rgb(0 ${Math.round(255 * alpha * a)} 0)`
      g.addColorStop(0, level(1))
      g.addColorStop(0.4, level(0.74))
      g.addColorStop(0.75, level(0.2))
      g.addColorStop(1, level(0))
      ctx.fillStyle = g
      ctx.fillRect(-1, -1, 2, 2)
    }
    const image = ctx.getImageData(0, 0, W, D)
    for (let j = 0, n = 0; j < D; j++)
      for (let i = 0; i < W; i++, n += 4) image.data[n] = 255 * cover(i / k - width / 2, j / k - depth / 2)
    ctx.putImageData(image, 0, 0)
  }
  paintGround()
  const map = releaseAfterUpload(new T.CanvasTexture(c), () => {
    paintGround()
    map.needsUpdate = true
  })
  const p = positionLocal.xz
  const level = texture(map, vec2(p.x.div(width).add(0.5), float(0.5).sub(p.y.div(depth))))
  const flake = texture(grain, p.div(1.9))
    .b.mul(0.5)
    .add(texture(grain, p.yx.div(0.71)).g.mul(0.5))
  const crust = texture(grain, p.div(0.43)).r.mul(0.16)
  const snow = level.r.sub(flake.sub(0.16).add(crust)).smoothstep(-0.03, 0.09)
  const damp = level.r.sub(flake.sub(0.3)).smoothstep(0, 0.25).mul(0.3)
  const m = new T.MeshLambertNodeMaterial({ transparent: true, depthWrite: false })
  m.colorNode = blend(vec3(0.035, 0.022, 0.022), vec3(0.93, 0.95, 1), snow)
  m.opacityNode = snow.mul(level.g.mul(-0.55).add(0.96)).max(level.g.mul(0.74)).max(damp)
  const film = mesh(new T.PlaneGeometry(width, depth).rotateX(-Math.PI / 2), m, owner, 0, 0.009, 0)
  film.castShadow = false
  film.renderOrder = 1
  return film
}

// Tableware, all in metres at table height y.
export const ware = {
  mug(b, x, y, z, turn = 0, filled = true) {
    b.line(0x8d1b15, x, y, z, x, y + 0.012, z, 0.088, 0.093, 24)
    b.line(wine, x, y + 0.012, z, x, y + 0.115, z, 0.05, 0.058, 22)
    b.add(
      ring,
      wine,
      x + Math.cos(turn) * 0.062,
      y + 0.064,
      z - Math.sin(turn) * 0.062,
      1,
      1,
      1,
      new T.Quaternion().setFromAxisAngle(new T.Vector3(0, 1, 0), turn),
    )
    b.line(cream, x, y + 0.115, z, x, y + 0.118, z, 0.0585, 0.057, 22)
    if (!filled) return
    for (let i = 0; i < 7; i++) {
      const a = i * 2.4,
        r = i ? 0.03 : 0
      b.ball(
        0xfffaf0,
        x + Math.cos(a) * r,
        y + 0.122 + (i ? 0 : 0.015),
        z + Math.sin(a) * r,
        0.027,
        0.019,
        0.027,
      )
    }
    for (let i = 0; i < 7; i++)
      b.box(
        0x4a2412,
        x + Math.cos(i * 2.1) * 0.028,
        y + 0.143 - i * 0.0012,
        z + Math.sin(i * 2.1) * 0.028,
        0.016,
        0.004,
        0.006,
        0.2,
        i,
        0.3,
      )
  },
  glass(b, x, y, z, drink) {
    b.line(0xdfe8ee, x, y, z, x, y + 0.014, z, 0.031, 0.033, 14)
    b.line(drink, x, y + 0.014, z, x, y + 0.112, z, 0.032, 0.037, 14)
    b.line(0xfff6e0, x, y + 0.112, z, x, y + 0.134, z, 0.037, 0.038, 14)
  },
  bowl(b, x, y, z, food, rng) {
    b.line(0x9d5a34, x, y, z, x, y + 0.052, z, 0.055, 0.108, 22)
    b.line(0x7d4224, x, y + 0.05, z, x, y + 0.056, z, 0.108, 0.111, 22)
    b.line(food[0], x, y + 0.052, z, x, y + 0.06, z, 0.101, 0.094, 18)
    for (let i = 0; i < 13; i++) {
      const a = rng() * 6.28,
        r = rng() * 0.075
      b.ball(
        food[1 + (i % (food.length - 1))],
        x + Math.cos(a) * r,
        y + 0.066 + rng() * 0.014,
        z + Math.sin(a) * r,
        0.02,
        0.012,
        0.016,
        rng(),
        a,
      )
    }
    b.line(steel, x + 0.1, y + 0.058, z + 0.02, x + 0.2, y + 0.092, z + 0.05, 0.004, 0.006, 5)
  },
  skillet(b, x, y, z) {
    b.line(iron, x, y, z, x, y + 0.06, z, 0.17, 0.215, 30)
    b.line(0x17191d, x, y + 0.051, z, x, y + 0.0615, z, 0.199, 0.203, 30)
    b.box(iron, x + 0.335, y + 0.052, z, 0.27, 0.02, 0.042, 0, 0, 0.09)
    b.ball(iron, x + 0.47, y + 0.065, z, 0.032, 0.011, 0.028)
    b.ball(iron, x - 0.222, y + 0.053, z, 0.027, 0.009, 0.035)
  },
  // Polenta with mushroom ragù, shaved cheese and parsley.
  polenta(b, x, y, z, rng) {
    for (let i = 0; i < 11; i++) {
      const a = i * 2.4,
        r = 0.04 * Math.sqrt(i)
      b.ball(
        i % 2 ? 0xf7c73f : 0xfbd35c,
        x + Math.cos(a) * r,
        y + 0.012,
        z + Math.sin(a) * r,
        0.062,
        0.031 - r * 0.09,
        0.062,
      )
    }
    for (let i = 0; i < 19; i++) {
      const a = rng() * 6.28,
        r = 0.1 * Math.sqrt(rng())
      b.ball(
        [0x6d3a1c, 0x85502b, 0x57290f][i % 3],
        x + Math.cos(a) * r,
        y + 0.043 - r * 0.1,
        z + Math.sin(a) * r,
        0.03,
        0.013,
        0.021,
        rng() * 0.6,
        a,
      )
    }
    for (let i = 0; i < 26; i++) {
      const a = rng() * 6.28,
        r = 0.095 * Math.sqrt(rng())
      b.box(
        i % 3 ? 0xfff6dc : 0x4d8a35,
        x + Math.cos(a) * r,
        y + 0.061 - r * 0.12,
        z + Math.sin(a) * r,
        i % 3 ? 0.032 : 0.014,
        0.004,
        i % 3 ? 0.006 : 0.011,
        0,
        a,
        rng() * 0.4,
      )
    }
  },
}
const ring = new T.TorusGeometry(0.034, 0.0095, 8, 18)
export { solid }
