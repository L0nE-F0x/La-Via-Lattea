import { glassView } from './alpine-surface.js'
import * as T from 'three/webgpu'
import {
  attribute,
  cameraPosition,
  float,
  hash,
  mix,
  modelWorldMatrixInverse,
  positionLocal,
  step,
  texture,
  vec2,
  vec3,
  vec4,
} from 'three/tsl'
import { Batch, mesh, random } from './geometry.js'
import { Craft, glow, grain, powder, sheet, stone, timber } from './craft.js'
import { arch, archStones, mortar, quoins, rect, rubbleWall, wall } from './stonework.js'
import { releaseAfterUpload } from './texture-memory.js'

// The baita's street face, in the hut frame. The front wall stays behind
// z = -3.06 and everything bolted to it stays behind z = -2.82, inside the
// strip a walker cannot reach.
const oak = 0xb57a45,
  larch = 0xa1683a,
  aged = 0x7d5433,
  dark = 0x5a3a24,
  iron = 0x24262b,
  white = 0xf7faff,
  ice = 0xbfdcf5,
  amber = 0xffc36a
const WALL = -3.2,
  FLOOR = 2.97

// Paint two warm rooms: a bar with bottles and a table beside the stove.
function interior() {
  const c = document.createElement('canvas')
  const paint = () => {
    c.width = 1024
    c.height = 448
    const ctx = c.getContext('2d'),
      rng = random(912)
  const fill = (color, x, y, w, h) => {
    ctx.fillStyle = color
    ctx.fillRect(x, y, w, h)
  }
  for (let i = 0; i < 64; i++) fill(['#85532c', '#93603a', '#7a4a27', '#8d5731'][i % 4], i * 16, 0, 15, 448)
  fill('#54301a', 0, 310, 1024, 10)
  for (const y of [112, 176, 240]) {
    fill('#4b2a17', 26, y, 460, 9)
    for (let x = 34; x < 474; x += 11 + rng() * 9) {
      const h = 22 + rng() * 27
      const tone = ['#3d6a3a', '#b8742a', '#8f2f22', '#d9b56a', '#44606b', '#e9ddc4'][Math.floor(rng() * 6)]
      fill(tone, x, y - h, 8, h)
      fill(tone, x + 2, y - h - 8, 4, 9)
      fill('#fff3c455', x + 1, y - h + 3, 2, h - 8)
    }
  }
  fill('#6b3f21', 0, 300, 500, 148)
  fill('#b8834d', 0, 294, 500, 11)
  // Stove, framed pictures and a chalkboard in the second room.
  fill('#26272c', 588, 190, 112, 190)
  fill('#1b1c20', 630, 0, 26, 190)
  const fire = ctx.createRadialGradient(644, 292, 4, 644, 292, 52)
  fire.addColorStop(0, '#fff0a8')
  fire.addColorStop(0.45, '#ff9a2e')
  fire.addColorStop(1, '#a52f0a')
  ctx.fillStyle = fire
  ctx.fillRect(604, 250, 80, 72)
  fill('#f1e3c4', 752, 96, 74, 56)
  fill('#5d7f9c', 758, 102, 62, 30)
  fill('#e8eef4', 758, 124, 62, 22)
  fill('#2c322e', 872, 82, 112, 92)
  ctx.strokeStyle = '#d7d6c5'
  ctx.lineWidth = 3
  for (let i = 0; i < 5; i++) {
    ctx.beginPath()
    ctx.moveTo(886, 100 + i * 14)
    ctx.lineTo(930 + rng() * 42, 100 + i * 14)
    ctx.stroke()
  }
  // Guests at the bar and around the table.
  for (const [x, y, coat, hair] of [
    [92, 262, '#8d3324', '#33231b'],
    [176, 254, '#31506f', '#6d4a2a'],
    [372, 258, '#c08a35', '#2b211d'],
    [766, 286, '#a53d2b', '#48301f'],
    [852, 280, '#3b6256', '#221b18'],
    [946, 288, '#d9a440', '#7a5330'],
  ]) {
    ctx.fillStyle = coat
    ctx.beginPath()
    ctx.roundRect(x - 31, y + 17, 62, 150, 23)
    ctx.fill()
    ctx.fillStyle = '#d39a73'
    ctx.beginPath()
    ctx.ellipse(x, y, 15, 19, 0, 0, 7)
    ctx.fill()
    ctx.fillStyle = hair
    ctx.beginPath()
    ctx.ellipse(x, y - 7, 17, 15, 0, 0, 7)
    ctx.fill()
  }
  fill('#9b6436', 716, 350, 280, 14)
  }
  paint()
  const map = new T.CanvasTexture(c)
  map.colorSpace = T.SRGBColorSpace
  map.generateMipmaps = false
  map.minFilter = T.LinearFilter
  return releaseAfterUpload(map, (tex) => {
    paint()
    tex.needsUpdate = true
  })
}

// Trace each view ray into a furnished box behind the pane, so the lit room
// shifts behind the frame as you walk past. The glass adds a sky reflection.
function panes() {
  const eye = modelWorldMatrixInverse.mul(vec4(cameraPosition, 1)).xyz
  const ray = positionLocal.sub(eye).normalize(),
    room = attribute('room', 'vec4')
  const p = vec3(positionLocal.x.sub(room.x), positionLocal.y.sub(room.w), 0)
  const inv = vec3(1).div(ray.abs().max(0.0001))
  const half = float(1.55),
    tall = float(2.64),
    deep = float(2.3)
  const tx = half.sub(p.x.mul(ray.x.sign())).mul(inv.x),
    ty = mix(p.y, tall.sub(p.y), step(0, ray.y)).mul(inv.y),
    tz = deep.mul(inv.z)
  const t = tx.min(ty).min(tz)
  const hit = p.add(ray.mul(t))
  const back = step(tz, tx.min(ty)),
    level = step(ty, tx)
  const picture = texture(
    interior(),
    vec2(hit.x.div(6.2).add(0.25).add(room.y.mul(0.5)), hit.y.div(2.64)),
  ).rgb
  const boards = texture(
    grain,
    vec2(
      hit.z.mul(0.3),
      hit.x
        .mul(level)
        .add(hit.y.mul(float(1).sub(level)))
        .mul(1.9),
    ),
  )
  const panel = vec3(0.21, 0.094, 0.036).mul(boards.r.mul(0.8).add(0.55))
  const lamp = vec3(0.22, 2.02, -1.05)
  const away = hit.sub(lamp)
  const light = float(1.9).div(away.dot(away).mul(0.92).add(1)).add(0.24)
  const near = lamp.sub(p),
    miss = near.cross(ray).length()
  const bulb = miss.smoothstep(0.1, 0.045).mul(2.4).add(miss.mul(-5.2).exp().mul(0.42))
  const lit = mix(panel, picture, back)
    .mul(light)
    .mul(vec3(1.18, 0.94, 0.66))
    .add(vec3(1, 0.67, 0.3).mul(bulb))
  const facing = ray.z.abs()
  const mirror = float(1).sub(facing).pow(3).mul(0.64).add(0.085).mul(room.z)
  const outdoors = glassView().sky
  const m = new T.MeshBasicNodeMaterial({ side: T.DoubleSide })
  m.colorNode = mix(lit, outdoors, mirror)
  return m
}

function halo() {
  const c = document.createElement('canvas')
  const paint = () => {
    c.width = c.height = 128
    const ctx = c.getContext('2d'),
      g = ctx.createRadialGradient(64, 64, 0, 64, 64, 64)
    g.addColorStop(0, '#ffb65eb0')
    g.addColorStop(0.35, '#ff9c3e42')
    g.addColorStop(1, '#ff8a2000')
    ctx.fillStyle = g
    ctx.fillRect(0, 0, 128, 128)
  }
  paint()
  const map = new T.CanvasTexture(c)
  map.colorSpace = T.SRGBColorSpace
  releaseAfterUpload(map, (tex) => {
    paint()
    tex.needsUpdate = true
  })
  return new T.MeshBasicMaterial({ map, transparent: true, depthWrite: false, blending: T.AdditiveBlending })
}

// A sprig of fir: a bent stem with flattened needles on both sides.
const needle = new T.BufferGeometry()
needle.setAttribute(
  'position',
  new T.Float32BufferAttribute([-0.5, 0, 0, 0.5, 0, 0, 0.32, 0.62, 0.06, -0.32, 0.62, 0.06, 0, 1, 0.16], 3),
)
needle.setAttribute(
  'normal',
  new T.Float32BufferAttribute([0, 0.4, 0.9, 0, 0.4, 0.9, 0, 0.4, 0.9, 0, 0.4, 0.9, 0, 0.4, 0.9], 3),
)
needle.setIndex([0, 1, 2, 0, 2, 3, 3, 2, 4])
const up = new T.Vector3(0, 1, 0),
  aim = new T.Vector3(),
  spin = new T.Quaternion()
export function evergreen(b, x, y, z, r, h, rng, { berries = 14, snow = 6, sprigs = 24 } = {}) {
  const greens = [0x2f5a3d, 0x23482f, 0x46724a, 0x1d3d2c]
  for (let i = 0; i < sprigs; i++) {
    const a = i * 2.4 + rng() * 0.5,
      lift = (i + 0.5) / sprigs
    const reach = r * (1.05 - lift * 0.62) * (0.75 + rng() * 0.4),
      tipY = y + h * (0.16 + lift * 0.86)
    const X = x + Math.sin(a) * reach,
      Z = z + Math.cos(a) * reach
    b.line(0x57402a, x, y + h * lift * 0.55, z, X, tipY, Z, 0.006, 0.003, 4)
    for (let j = 0; j < 15; j++) {
      const t = 0.22 + (j / 15) * 0.8,
        s = j % 3
      aim
        .set(Math.sin(a) * 0.55, 0.34, Math.cos(a) * 0.55)
        .add({ x: Math.cos(a) * (s - 1) * 1.1, y: (rng() - 0.35) * 0.6, z: -Math.sin(a) * (s - 1) * 1.1 })
      spin.setFromUnitVectors(up, aim.normalize())
      const w = 0.016 + rng() * 0.007
      b.add(
        needle,
        greens[Math.floor(rng() * 4)],
        x + (X - x) * t,
        y + h * lift * 0.55 + (tipY - y - h * lift * 0.55) * t,
        z + (Z - z) * t,
        w,
        0.052 + rng() * 0.033,
        w,
        spin,
      )
    }
  }
  for (let i = 0; i < berries; i++) {
    const a = rng() * 6.28,
      t = rng(),
      k = r * (0.95 - t * 0.55)
    const s = 0.011 + rng() * 0.007
    b.add(
      bead,
      rng() < 0.8 ? 0xc3231d : 0xe2552a,
      x + Math.sin(a) * k,
      y + h * (0.25 + t * 0.72),
      z + Math.cos(a) * k,
      s,
      s,
      s,
    )
  }
  for (let i = 0; i < snow; i++) {
    const a = rng() * 6.28,
      t = 0.25 + rng() * 0.7,
      k = r * (0.8 - t * 0.5)
    b.add(
      bead,
      white,
      x + Math.sin(a) * k,
      y + h * (0.3 + t * 0.7),
      z + Math.cos(a) * k,
      r * 0.19,
      r * 0.09,
      r * 0.17,
    )
  }
}
const bead = new T.IcosahedronGeometry(1, 1)

export function icicle(b, x, y, z, length, r = 0.016) {
  b.line(ice, x, y, z, x, y - length * 0.45, z, r, r * 0.62, 5)
  b.line(0xe3f1ff, x, y - length * 0.45, z, x, y - length, z, r * 0.62, 0.001, 5)
}

// The lodge shell comes with generic windows, shutters and a balcony on its
// front. Drop the triangles that stand proud of that wall below the eaves;
// this module rebuilds them in the same places.
function clearFront(hut) {
  for (const shell of hut.children) {
    const index = shell.geometry?.index,
      p = shell.geometry?.attributes.position
    if (!index) continue
    const { x: dx, y: dy, z: dz } = shell.position
    const proud = (i) =>
      p.getZ(i) + dz > -3.575 &&
      p.getY(i) + dy < 5.52 &&
      p.getY(i) + dy > -0.45 &&
      Math.abs(p.getX(i) + dx) < 6.3
    const keep = []
    for (let i = 0; i < index.count; i += 3) {
      const tri = [index.getX(i), index.getX(i + 1), index.getX(i + 2)]
      if (!tri.every(proud)) keep.push(...tri)
    }
    shell.geometry.setIndex(keep)
  }
}

export function facade(hut) {
  clearFront(hut)
  const wood = new Craft(11),
    rock = new Craft(23),
    snow = new Craft(5),
    misc = new Batch(),
    lit = new Batch(),
    rng = random(340)
  const shutters = []
  const pane = { p: [], room: [], i: [] },
    halos = { p: [], uv: [], i: [] }
  function glass(x, y, w, h, z, room, kind, reflect = 1, base = 0) {
    const k = pane.p.length / 3
    for (const [u, v] of rect(x, y, w, h)) {
      pane.p.push(u, v, z)
      pane.room.push(room, kind, reflect, base)
    }
    pane.i.push(k, k + 1, k + 2, k, k + 2, k + 3)
  }
  function shine(x, y, z, r) {
    const k = halos.p.length / 3
    halos.p.push(x - r, y - r, z, x + r, y - r, z, x + r, y + r, z, x - r, y + r, z)
    halos.uv.push(0, 0, 1, 0, 1, 1, 0, 1)
    halos.i.push(k, k + 1, k + 2, k, k + 2, k + 3)
  }

  const door = { x: -4.65, w: 1.3, h: 2.32 },
    hatch = { x: 0.3, y: 1.74, w: 2.1, h: 1.34 }
  const windows = [
    { x: -2.1, y: 1.73, w: 1.05, h: 1.28, room: -2.1, kind: 1 },
    { x: 2.6, y: 1.73, w: 1.05, h: 1.28, room: 2.75, kind: 0 },
    { x: 4.85, y: 1.73, w: 1.2, h: 1.28, room: 4.75, kind: 1 },
  ]
  const front = wall([0, 0, WALL], [1, 0, 0])
  const holes = [
    arch(door.x, -0.2, door.w, door.h + 0.2),
    ...[hatch, ...windows].map((o) => rect(o.x, o.y, o.w, o.h)),
  ]
  mortar(rock, front, rect(0, 1.42, 12.16, 3.24), holes)
  // Stones stop short of the arch ring, the frames and the lintels.
  rubbleWall(rock, front, [-5.72, 5.72], [-0.15, FLOOR], {
    holes: [
      arch(door.x, -0.2, door.w, door.h + 0.2, 0.3),
      rect(door.x, 0.7, door.w + 0.5, 1.9),
      rect(hatch.x, hatch.y + 0.1, hatch.w + 0.2, hatch.h + 0.38),
      ...windows.map((o) => rect(o.x, o.y + 0.08, o.w + 0.16, o.h + 0.34)),
    ],
  })
  archStones(rock, front, door.x, 0, door.w, door.h, 0.32)

  // Planked double door, arched to fit, with glazed upper panels.
  const plank = new T.Color()
  for (let i = 0; i < 10; i++) {
    const w = door.w / 10,
      x0 = door.x - door.w / 2 + i * w,
      r = door.w / 2
    const top = (x) => door.h - r + Math.sqrt(Math.max(0, r * r - (x - door.x) ** 2))
    plank.set([0x8e5a31, 0x9c6538, 0x7f4f2a][i % 3])
    const k = wood.p.length / 3,
      u = rng() * 30,
      v = rng() * 20
    for (const [x, y] of [
      [x0 + 0.004, 0],
      [x0 + w - 0.004, 0],
      [x0 + w - 0.004, top(x0 + w - 0.004)],
      [x0 + 0.004, top(x0 + 0.004)],
    ])
      wood.vertex([x, y, -3.46], [0, 0, 1], plank, [y + u, x + v, 0, 0.2])
    wood.i.push(k, k + 1, k + 2, k, k + 2, k + 3)
  }
  for (const s of [-1, 1]) {
    const x = door.x + s * 0.325
    glass(x, 1.5, 0.38, 0.62, -3.44, door.x, 0, 0.5)
    for (const k of [-1, 1]) {
      wood.box(dark, x + k * 0.2, 1.5, -3.43, 0.05, 0.72, 0.045)
      wood.box(dark, x, 1.5 + k * 0.335, -3.43, 0.45, 0.05, 0.045)
      misc.box(iron, x + s * 0.03, 0.6 + (k + 1) * 0.64, -3.425, 0.53, 0.045, 0.014)
    }
    wood.box(dark, x, 1.5, -3.43, 0.022, 0.62, 0.03).box(dark, x, 1.5, -3.43, 0.38, 0.022, 0.03)
    wood.box(aged, x, 0.16, -3.43, 0.59, 0.2, 0.03)
    misc.line(iron, door.x + s * 0.07, 1.0, -3.4, door.x + s * 0.07, 1.18, -3.4, 0.013, 0.013, 6)
  }
  wood.box(dark, door.x, 1.0, -3.44, 0.03, 2.2, 0.04)
  rock.box(0xa79a88, door.x, 0.025, -3.2, door.w + 0.1, 0.06, 0.5)

  for (const o of windows) {
    glass(o.x, o.y, o.w, o.h, -3.36, o.room, o.kind)
    const L = o.w / 2,
      H = o.h / 2
    for (const s of [-1, 1]) {
      wood.box(larch, o.x + s * (L - 0.005), o.y, -3.2, 0.1, o.h + 0.06, 0.31)
      wood.box(oak, o.x + s * (L - 0.075), o.y, -3.32, 0.06, o.h, 0.07)
      wood.box(oak, o.x + s * (L * 0.5 - 0.02), o.y, -3.33, 0.03, o.h, 0.04)
    }
    wood.box(oak, o.x, o.y, -3.315, 0.07, o.h, 0.07)
    for (const t of [-0.62, 0.02, 0.95])
      wood.box(oak, o.x, o.y + H * t, -3.32, o.w, t > 0.5 ? 0.07 : 0.032, 0.05)
    // Hewn lintel and a stone sill under a shelf of snow.
    wood.box(aged, o.x, o.y + H + 0.1, -3.13, o.w + 0.42, 0.21, 0.19)
    rock.box(0xb3a592, o.x, o.y - H - 0.035, -3.1, o.w + 0.24, 0.085, 0.36)
    // Plank shutters folded back against the wall on strap hinges.
    const start = wood.c.length
    for (const s of [-1, 1]) {
      const w = 0.49,
        x = o.x + s * (L + 0.06 + w / 2)
      for (let i = 0; i < 4; i++)
        wood.box(
          [oak, 0xa86d3b, 0xbd8550, 0xa97242][(i + (s > 0 ? 1 : 0)) % 4],
          x + ((i - 1.5) * w) / 4,
          o.y + (rng() - 0.5) * 0.008,
          -3.085,
          w / 4 - 0.007,
          o.h + 0.06,
          0.035,
        )
      for (const k of [-1, 1]) {
        wood.box(larch, x, o.y + k * 0.43, -3.056, w - 0.03, 0.1, 0.026)
        misc.box(iron, x - s * 0.05, o.y + k * 0.43, -3.04, w - 0.13, 0.034, 0.01)
        misc.box(iron, x - s * (w / 2 + 0.005), o.y + k * 0.43, -3.05, 0.05, 0.085, 0.03)
        for (const t of [-0.14, 0.02, 0.13])
          misc.add(bead, 0x3b3e45, x + t, o.y + k * 0.43, -3.034, 0.011, 0.011, 0.006)
      }
      wood.box(larch, x, o.y, -3.058, 0.085, 0.83, 0.022, 0, 0, s * 0.44)
    }
    shutters.push([start, wood.c.length])
    // Window box with fir, berries and a dusting of powder.
    wood.box(aged, o.x, o.y - H + 0.055, -2.99, o.w * 0.86, 0.15, 0.17)
    for (let i = -1; i <= 1; i++)
      evergreen(misc, o.x + i * o.w * 0.27, o.y - H + 0.1, -2.99, 0.15, 0.21, rng, {
        sprigs: 13,
        berries: 9,
        snow: 4,
      })
  }
  lump(snow, -2.1, 1.06, -2.94, 1.22, 0.045, 0.13, 3)

  // Serving hatch: counter, shelves of crockery, coffee machine and awning.
  {
    const { x, y, w, h } = hatch,
      L = x - w / 2,
      R = x + w / 2,
      counter = y - h / 2
    wood.box(0x5f3d24, x, y, -3.565, w + 0.1, h + 0.1, 0.02)
    for (let i = 0; i < 14; i++)
      wood.box(
        i % 2 ? 0x8a5a33 : 0x7b4e2b,
        L + (i + 0.5) * (w / 14),
        y,
        -3.55,
        w / 14 - 0.006,
        h + 0.08,
        0.018,
      )
    lit.box(0xffd9a0, x - 0.62, counter + h - 0.035, -3.4, 0.5, 0.012, 0.05)
    lit.box(0xffd9a0, x + 0.62, counter + h - 0.035, -3.4, 0.5, 0.012, 0.05)
    const pots = [0xe8dcc4, 0xb34228, 0xd8a044, 0xf2efe6, 0x8a9a6d, 0x9c5a32]
    for (const [row, dy] of [0.42, 0.74, 1.04].entries()) {
      wood.box(oak, x, counter + dy, -3.47, w - 0.04, 0.026, 0.16)
      for (let i = 0; i < 15; i++) {
        const px = L + 0.1 + i * 0.137,
          r = 0.03 + rng() * 0.019,
          tall = 0.07 + rng() * (row === 1 ? 0.12 : 0.07)
        if (rng() < 0.12) continue
        const hue = pots[Math.floor(rng() * 6)]
        misc.line(
          hue,
          px,
          counter + dy + 0.013,
          -3.46,
          px,
          counter + dy + 0.013 + tall,
          -3.46,
          r,
          r * (0.8 + rng() * 0.3),
          9,
        )
        misc.line(
          rng() < 0.5 ? 0x8a5a33 : 0xc9c4ba,
          px,
          counter + dy + 0.013 + tall,
          -3.46,
          px,
          counter + dy + 0.03 + tall,
          -3.46,
          r * 0.88,
          r * 0.88,
          9,
        )
      }
    }
    for (const s of [-1, 1]) wood.box(larch, x + (s * w) / 2, y + 0.03, -3.2, 0.14, h + 0.24, 0.4)
    wood.box(aged, x, counter + h + 0.1, -3.14, w + 0.36, 0.22, 0.24)
    // Masonry plinth and a thick worn plank to lean on.
    const face = wall([0, 0, -2.955], [1, 0, 0])
    mortar(rock, face, rect(x, 0.5, w + 0.1, 1.02), [])
    rubbleWall(rock, face, [L - 0.05, R + 0.05], [0, 1.01], { size: 0.33, depth: 0.045 })
    for (const s of [-1, 1]) {
      const side = wall([x + s * (w / 2 + 0.05), 0, -3.08], [0, 0, -s])
      mortar(rock, side, rect(0, 0.5, 0.25, 1.02), [])
      rubbleWall(rock, side, [-0.12, 0.12], [0, 1.01], { size: 0.26, depth: 0.04 })
    }
    wood.box(oak, x, counter - 0.035, -3.2, w + 0.26, 0.07, 0.68)
    wood.box(0x9a6638, x, counter - 0.035, -2.852, w + 0.26, 0.074, 0.024)
    // Coffee machine with a steam wand, cups and a warm drip tray.
    const m = R - 0.39,
      c = counter
    misc
      .box(0xb9bec6, m, c + 0.23, -3.28, 0.52, 0.23, 0.3)
      .box(0x7b1f19, m, c + 0.375, -3.28, 0.55, 0.07, 0.33)
    misc
      .box(0x2a2d33, m, c + 0.05, -3.27, 0.54, 0.09, 0.32)
      .box(0xd5dae1, m, c + 0.1, -3.13, 0.46, 0.014, 0.1)
    for (const s of [-1, 1]) {
      misc.line(0x8d939c, m + s * 0.13, c + 0.16, -3.12, m + s * 0.13, c + 0.21, -3.12, 0.032, 0.032, 9)
      misc.line(0x2b2220, m + s * 0.13, c + 0.175, -3.11, m + s * 0.13, c + 0.168, -3.0, 0.013, 0.011, 6)
      misc.line(white, m + s * 0.13, c + 0.107, -3.12, m + s * 0.13, c + 0.15, -3.12, 0.026, 0.033, 10)
      for (let i = 0; i < 3; i++)
        misc.line(
          white,
          m + s * 0.13 + i * 0.045 - 0.05,
          c + 0.41,
          -3.3,
          m + s * 0.13 + i * 0.045 - 0.05,
          c + 0.46,
          -3.3,
          0.023,
          0.03,
          8,
        )
    }
    lit
      .box(0xff5a2a, m - 0.19, c + 0.29, -3.126, 0.022, 0.016, 0.006)
      .box(0x9be07a, m - 0.15, c + 0.29, -3.126, 0.022, 0.016, 0.006)
    // Bread, bowls and a small menu board.
    for (let i = 0; i < 5; i++)
      misc.ball(
        [0xc8873c, 0xb87230, 0xd99a4e][i % 3],
        L + 0.2 + (i % 3) * 0.115,
        c + 0.055 + (i > 2 ? 0.066 : 0),
        -3.08 + (i % 2) * 0.06,
        0.077,
        0.048,
        0.052,
        0,
        i,
      )
    misc.line(0x8e5d31, L + 0.31, c, -3.06, L + 0.31, c + 0.05, -3.06, 0.2, 0.225, 18)
    for (let i = 0; i < 4; i++)
      misc.line(
        i % 2 ? 0xe9dcc3 : 0xb5432b,
        x + 0.23,
        c + i * 0.017,
        -3.02,
        x + 0.23,
        c + 0.028 + i * 0.017,
        -3.02,
        0.055,
        0.088,
        16,
      )
    wood.box(dark, L + 0.67, c + 0.12, -2.99, 0.27, 0.22, 0.018, -0.19)
    misc.box(0x26302c, L + 0.67, c + 0.121, -2.979, 0.235, 0.185, 0.012, -0.19)
    for (let i = 0; i < 4; i++)
      misc.box(
        0xe9e3cf,
        L + 0.645 + rng() * 0.03,
        c + 0.175 - i * 0.034,
        -2.984 + i * 0.006,
        0.1 + rng() * 0.07,
        0.008,
        0.004,
        -0.19,
      )

    // Short shingled awning carried on two braces.
    const span = w + 0.34,
      tilt = 0.41
    for (let j = 0; j < 4; j++)
      for (let i = 0; i < 15; i++)
        wood.box(
          [0x6d4a30, 0x7e5a3c, 0x5f4029, 0x8a6747][Math.floor(rng() * 4)],
          x - span / 2 + (i + 0.5) * (span / 15),
          2.795 - j * 0.044,
          -3.1 + j * 0.092,
          span / 15 - 0.008,
          0.024,
          0.125,
          tilt + (rng() - 0.5) * 0.06,
        )
    wood.box(larch, x, 2.6, -2.865, span, 0.085, 0.07)
    for (const s of [-1, 1]) {
      const px = x + s * (w / 2 + 0.06)
      wood.line(larch, px, 2.16, -3.11, px, 2.57, -2.88, 0.034, 0.034, 6)
      wood.box(larch, px, 2.65, -3.0, 0.07, 0.07, 0.34)
    }
    lump(snow, x, 2.735, -2.985, span + 0.05, 0.135, 0.36, 9, tilt)
    for (let i = 0; i < 17; i++)
      if (rng() < 0.62)
        icicle(snow, x - span / 2 + 0.06 + i * 0.145, 2.63, -2.83, 0.06 + rng() ** 2 * 0.21, 0.012)
    shine(x, 2.25, -2.99, 0.95)
  }

  // Round joists under the balcony, with the sawn ends showing.
  for (let j = -4; j <= 4; j++)
    wood.line(j % 2 ? larch : oak, j * 1.41, 2.9, -3.3, j * 1.41, 2.9, -2.34, 0.088, 0.083, 14)
  for (const s of [-1, 1]) {
    wood.box(aged, s * 5.86, 2.79, -2.6, 0.2, 0.2, 0.9)
    wood.box(larch, s * 5.86, 2.42, -2.83, 0.15, 0.82, 0.14, 0.66)
  }
  for (let i = 0; i < 74; i++) {
    const x = -5.95 + i * 0.163 + rng() * 0.07
    if (rng() < 0.6)
      icicle(snow, x, 3.0, -2.475 + rng() * 0.02, 0.05 + rng() ** 3 * 0.36, 0.011 + rng() * 0.008)
  }
  // Festoon lights swagged from joist to joist.
  for (let j = -4; j < 4; j++)
    for (let i = 0; i < 6; i++) {
      const t = i / 6,
        x = (j + t) * 1.41,
        sag = (a) => 2.8 - 0.56 * a * (1 - a)
      misc.line(iron, x, sag(t), -2.39, x + 0.235, sag(t + 1 / 6), -2.39, 0.005, 0.005, 4)
      if (i % 2) {
        misc.line(iron, x, sag(t), -2.39, x, sag(t) - 0.035, -2.39, 0.011, 0.011, 6)
        lit.ball(i === 3 ? 0xffd58c : 0xffbb5c, x, sag(t) - 0.062, -2.39, 0.026, 0.034, 0.026)
      }
    }

  for (const x of [-5.74, -3.46]) lantern(x, 2.02)
  function lantern(x, y) {
    const z = -2.95
    misc.box(iron, x, y + 0.11, -3.09, 0.075, 0.24, 0.022)
    misc
      .line(iron, x, y + 0.2, -3.09, x, y + 0.23, z, 0.011, 0.011, 6)
      .line(iron, x, y + 0.23, z, x, y + 0.17, z, 0.008, 0.008, 5)
    misc
      .line(iron, x, y + 0.1, z, x, y + 0.18, z, 0.105, 0.022, 4)
      .line(iron, x, y - 0.15, z, x, y - 0.125, z, 0.05, 0.072, 4)
    lit.line(amber, x, y - 0.12, z, x, y + 0.1, z, 0.056, 0.083, 4)
    for (let i = 0; i < 4; i++) {
      const a = (i * Math.PI) / 2
      misc.line(
        iron,
        x + Math.sin(a) * 0.06,
        y - 0.125,
        z + Math.cos(a) * 0.06,
        x + Math.sin(a) * 0.09,
        y + 0.1,
        z + Math.cos(a) * 0.09,
        0.008,
        0.008,
        4,
      )
    }
    snow.add(bead, white, x, y + 0.155, z, 0.085, 0.042, 0.085)
    shine(x, y, -3.02, 0.62)
  }

  // Stone carries on around the ground floor, leaving the mapped windows.
  for (const s of [-1, 1]) {
    const side = wall([s * 6.045, 0, -7.58], [0, 0, -s])
    const gaps = [-2, 2].map((z) => rect(z, 1.4, 2.78, 2.02))
    mortar(rock, side, rect(0, 0.6, 8, 4.9), gaps)
    rubbleWall(rock, side, [-3.72, 3.72], [-1.2, 3.02], { holes: gaps, size: 0.42 })
    quoins(rock, s * 6.02, WALL, -0.02, FLOOR, s, 1)
    quoins(rock, s * 6.02, -11.6, -1.2, 3, s, -1)
  }
  const rear = wall([0, 0, -11.64], [-1, 0, 0]),
    gaps = [-4, 0, 4].map((x) => rect(x, 1.4, 2.78, 2.02))
  mortar(rock, rear, rect(0, 0.6, 12, 4.9), gaps)
  rubbleWall(rock, rear, [-5.72, 5.72], [-1.2, 3.02], { holes: gaps, size: 0.46 })

  // Vertical larch boards on the upper floor and gables.
  const ridge = 7.41,
    pitch = 0.2876
  wood.age = 0.55
  for (const s of [-1, 1])
    for (let i = 0; i < 52; i++) {
      const w = 12 / 52,
        x = -6 + (i + 0.5) * w,
        top = ridge - Math.abs(x) * pitch
      const z = -7.58 + s * 4.075
      const hue = [0x9a683d, 0x8c5d36, 0xa87648, 0x80532f, 0x936542][Math.floor(rng() * 5)]
      // Boards above and below each window opening, full height elsewhere.
      const bay = [-4, 0, 4].some((c) => Math.abs(x - c) < 1.42)
      for (const [y0, y1] of bay
        ? [
            [3.1, 3.64],
            [5.46, top],
          ]
        : [[3.1, top]])
        wood.box(hue, x, (y0 + y1) / 2, z + (i % 2) * 0.012 * s, w - 0.012, y1 - y0, 0.03)
    }
  for (const s of [-1, 1])
    for (let i = 0; i < 30; i++) {
      const z = -11.5 + (i + 0.5) * (7.84 / 30),
        bay = [-9.58, -5.58].some((c) => Math.abs(z - c) < 1.42)
      const hue = [0x9a683d, 0x8c5d36, 0xa87648, 0x80532f][Math.floor(rng() * 4)]
      for (const [y0, y1] of bay
        ? [
            [3.02, 3.64],
            [5.46, 5.78],
          ]
        : [[3.02, 5.78]])
        wood.box(hue, s * (6.06 + (i % 2) * 0.012), (y0 + y1) / 2, z, 0.03, y1 - y0, 7.84 / 30 - 0.012)
    }
  wood.age = 0.3
  for (const s of [-1, 1]) wood.box(aged, s * 6.04, 3.06, -7.58, 0.14, 0.2, 8.3)

  // The balcony: turned-edge balusters, a broad handrail and a carved fascia
  // where the shell had plain blanks, with snow along the rail.
  wood.box(0x84573a, 0, 3.1, -3.03, 12.2, 0.21, 1.15)
  wood.box(larch, 0, 3.1, -2.452, 12.26, 0.235, 0.05).box(aged, 0, 3.0, -2.44, 12.28, 0.035, 0.09)
  for (let i = 0; i < 49; i++) {
    const x = -6 + i * 0.25
    wood.box(
      [oak, 0xa86d3b, 0xb27743][i % 3],
      x,
      3.62,
      -2.43,
      i % 2 ? 0.165 : 0.1,
      0.86,
      i % 2 ? 0.145 : 0.04,
    )
  }
  wood.box(0x8f5f39, 0, 4.06, -2.43, 12.3, 0.1, 0.23).box(aged, 0, 3.25, -2.43, 12.2, 0.07, 0.16)
  for (let i = 0; i < 6; i++) lump(snow, -5.1 + i * 2.04, 4.1, -2.43, 2.1, 0.13 + rng() * 0.05, 0.27, i * 7)
  for (const x of [-4, 0, 4]) {
    glass(x, 4.54, 1.6, 1.58, -3.39, x, x ? 1 : 0, 1.6, 3.1)
    wood.box(oak, x, 4.54, -3.37, 0.08, 1.6, 0.06).box(oak, x, 4.86, -3.37, 1.6, 0.05, 0.05)
    wood.box(aged, x, 5.4, -3.39, 1.98, 0.15, 0.13).box(aged, x, 3.68, -3.36, 1.98, 0.09, 0.2)
    for (const s of [-1, 1]) {
      wood.box(oak, x + s * 0.83, 4.54, -3.39, 0.12, 1.7, 0.1)
      const start = wood.c.length
      for (let i = 0; i < 3; i++)
        wood.box([0xa86d3b, oak, 0xbd8550][i], x + s * (1.03 + i * 0.13), 4.54, -3.385, 0.122, 1.86, 0.05)
      for (const k of [-1, 1]) wood.box(larch, x + s * 1.16, 4.54 + k * 0.6, -3.35, 0.39, 0.1, 0.03)
      shutters.push([start, wood.c.length])
    }
  }

  // Purlins and verge boards under the eaves.
  for (const x of [-5.45, -2.75, 0, 2.75, 5.45])
    wood.line(
      larch,
      x,
      ridge - 0.17 - Math.abs(x) * pitch,
      -3.62,
      x,
      ridge - 0.17 - Math.abs(x) * pitch,
      -2.7,
      0.135,
      0.13,
      16,
    )
  const slope = Math.atan(pitch)
  for (const s of [-1, 1]) {
    wood.box(aged, s * 3.2, ridge - 3.2 * pitch + 0.13, -2.74, 6.98, 0.34, 0.06, 0, 0, -s * slope)
    for (let i = 0; i < 24; i++) {
      const u = 0.3 + i * 0.278 + rng() * 0.08
      if (rng() < 0.7) icicle(snow, s * u, ridge - u * pitch + 0.02, -2.7, 0.07 + rng() ** 2 * 0.4, 0.015)
    }
    for (let i = 0; i < 34; i++)
      if (rng() < 0.7)
        icicle(snow, s * 6.68, 5.6, -12.2 + i * 0.278 + rng() * 0.08, 0.1 + rng() ** 2 * 0.5, 0.017)
  }
  roof(snow, rng)

  // Stone stack over the lodge's plain flue.
  const flue = { x: 3.36, z: -9.9, r: 0.5 }
  for (const [x, z, n] of [
    [0, 1, [1, 0, 0]],
    [0, -1, [-1, 0, 0]],
    [1, 0, [0, 0, -1]],
    [-1, 0, [0, 0, 1]],
  ]) {
    const face = wall([flue.x + x * flue.r, 0, flue.z + z * flue.r], n)
    mortar(rock, face, rect(0, 7.2, flue.r * 2, 2.6), [])
    rubbleWall(rock, face, [-flue.r - 0.03, flue.r + 0.03], [6, 8.42], { size: 0.3, depth: 0.05 })
  }
  rock.box(0x8d8578, flue.x, 8.47, flue.z, 1.24, 0.1, 1.24)
  for (const sx of [-1, 1])
    for (const sz of [-1, 1])
      rock.box(0x8d8578, flue.x + sx * 0.42, 8.62, flue.z + sz * 0.42, 0.18, 0.22, 0.18)
  rock.box(0x777066, flue.x, 8.77, flue.z, 1.36, 0.09, 1.36)
  lump(snow, flue.x, 8.81, flue.z, 1.42, 0.24, 1.42, 31)

  // The same chalet mesh moves between restaurants. Keep the original
  // differences between boards when matching the paint to each nameboard.
  const paint = wood.bake(hut, timber).geometry.getAttribute('color')
  const tones = shutters.map(([start, end]) => {
    const weights = new Float32Array((end - start) / 3)
    for (let i = 0; i < weights.length; i++) weights[i] = 0.55 + paint.array[start + i * 3] * 1.62
    return { start, weights }
  })
  hut.userData.paintShutters = (color) => {
    const dye = new T.Color(color)
    for (const { start, weights } of tones) {
      for (let i = 0; i < weights.length; i++) {
        const w = weights[i]
        paint.setXYZ(start / 3 + i, w * dye.r, w * dye.g, w * dye.b)
      }
      paint.addUpdateRange(start, weights.length * 3)
    }
    paint.needsUpdate = true
  }
  rock.bake(hut, stone)
  snow.bake(hut, powder)
  misc.bake(hut)
  lit.bake(hut).material = glow
  const g = new T.BufferGeometry()
  g.setAttribute('position', new T.Float32BufferAttribute(pane.p, 3))
  g.setAttribute('room', new T.Float32BufferAttribute(pane.room, 4))
  g.setIndex(pane.i)
  mesh(g, panes(), hut).castShadow = false
  const h = new T.BufferGeometry()
  h.setAttribute('position', new T.Float32BufferAttribute(halos.p, 3))
  h.setAttribute('uv', new T.Float32BufferAttribute(halos.uv, 2))
  h.setIndex(halos.i)
  const shineMesh = mesh(h, halo(), hut)
  shineMesh.castShadow = shineMesh.receiveShadow = false
  return {
    flue: [flue.x, 8.8, flue.z],
    steam: [hatch.x + 0.5, 1.3, -3.1],
    clerk: [hatch.x - 0.22, 0.43, -3.32],
  }
}

// A soft pillow of snow over a ledge, optionally tipped about x.
export function lump(b, x, y, z, w, h, d, seed = 1, tip = 0) {
  const n = Math.max(6, Math.min(26, Math.round(w / 0.13))),
    m = 8
  const edge = (t) => Math.sqrt(1 - (1 - Math.min(1, t)) ** 2)
  const soft = (t) => 0.5 - 0.5 * Math.cos(Math.PI * t)
  sheet(
    b,
    m,
    n,
    (j, i) => {
      const u = soft(i / n),
        v = soft(j / m)
      const px = (u - 0.5) * w,
        wave = 0.8 + 0.2 * Math.sin(px * 5.1 + seed) + 0.13 * Math.sin(px * 12.7 + seed * 3)
      const lift =
        h *
        wave *
        edge((Math.min(u, 1 - u) * w) / Math.max(0.06, h)) *
        edge((Math.min(v, 1 - v) * d) / Math.max(0.05, h))
      const pz =
        (v - 0.5) *
        d *
        (0.93 + 0.09 * Math.sin(px * 7.3 + seed * 2)) *
        (1 - Math.abs(2 * u - 1) ** (3 + w / d) * (w > d ? 0.5 : 0.2))
      const end = 1 - (Math.abs(2 * v - 1) ** 3 * Math.min(0.5 * w, 0.4 * d)) / w
      return [x + px * end, y + lift - pz * Math.sin(tip), z + pz * Math.cos(tip)]
    },
    white,
  )
}

// Half a metre of settled snow on each slope, rolling over eaves and verges.
function roof(b, rng) {
  const a = rng() * 9
  const L = 7.18,
    W = 10.04,
    n = 22,
    m = 40,
    angle = 0.28
  const round = (d, r) => Math.sqrt(1 - (1 - Math.min(1, d / r)) ** 2)
  for (const s of [-1, 1])
    sheet(
      b,
      n,
      m,
      (i, k) => {
        const u = L * Math.sin(((i / n) * Math.PI) / 2),
          j = s > 0 ? m - k : k,
          v = W * (0.5 - 0.5 * Math.cos((Math.PI * j) / m))
        const depth =
          0.5 +
          0.07 * Math.sin(v * 1.3 + a) +
          0.05 * Math.sin(u * 2.1 * s + v * 0.7) +
          0.045 * Math.sin(v * 3.9 + u * s * 1.1 + a * 2) -
          0.13 * Math.exp(-u * 2.5)
        const e = round(L - u, 0.42) * round(Math.min(v, W - v), 0.4)
        const t = depth * e - 0.09 * (1 - e) + 0.26
        const out = (1 - e) * 0.045 * Math.sin(v * 6 + u * 5)
        return [
          s * (u * Math.cos(angle) + (t + out) * Math.sin(angle)),
          7.56 - u * Math.sin(angle) + t * Math.cos(angle),
          -12.6 + v,
        ]
      },
      white,
    )
}
