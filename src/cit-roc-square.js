import * as T from 'three/webgpu'
import { attribute, positionLocal, texture, time as clockNode, uv, vec3 } from 'three/tsl'
import { villageSurface } from './base-ground.js'
import { Craft, powder, sheet, stone, timber } from './craft.js'
import { darkness } from './daylight.js'
import { Batch, clamp, disposeGroup, group, mesh, solid } from './geometry.js'
import { guestScale, person } from './people.js'
import { distantHead } from './portraits.js'
import { partnerShopByKey } from './sestriere-shops.js'
import { bearing, distance, point } from './routes.js'
import { outfits, trousers, yokes } from './snowgear.js'
import { plank } from './terrace-life.js'
import { releaseAfterUpload } from './texture-memory.js'
import { builders, kinds } from './traffic-vehicles.js'

// The walk from the shop row down to the Cit Roc chair: a small car park on
// a stone terrace, a short flight of steps, the ski school's meeting place
// and a takeaway coffee kiosk. An original composition on the real terrain.
// The lettering is generic. None of it stands for an actual business.

// Local frames follow the engine's boxes: +u to the right, +v along the yaw.
const toWorld = ([x, z], yaw, u, v) => {
  const c = Math.cos(yaw),
    s = Math.sin(yaw)
  return [x + u * c + v * s, z - u * s + v * c]
}
const toLocal = ([x, z], yaw, X, Z) => {
  const c = Math.cos(yaw),
    s = Math.sin(yaw)
  return [c * (X - x) - s * (Z - z), s * (X - x) + c * (Z - z)]
}

// The uphill edge of the terrace follows a contour below the shops, so cars
// and people come on level and the steps take up the fall on the far side.
export const PAD = Object.freeze({
  p: Object.freeze([90, 382.5]),
  yaw: 0.9,
  w: 9.6,
  d: 6,
})
export const STEPS = Object.freeze({ u: 2.35, w: 3, tread: 0.36, rise: 0.15 })
export const KIOSK = Object.freeze({
  p: Object.freeze([103.5, 395.5]),
  yaw: -2.06,
  w: 3.3,
  d: 2.4,
})
const TEACHER = Object.freeze([86.9, 397.2])
const POST = Object.freeze([91.3, 390.3])
const ENTRY = -0.7 // the shop end of the terrace is open uphill of this
const BANK = 1.7,
  GRADE = 0.3 // a trodden snow bank eases the last few centimetres

// Geometry shared by the scene, the player's floor and the tests.
export function squarePlan(H, snow = null, steps = [1.5, 2]) {
  const drawn = steps.map((step) => villageSurface(H, snow ?? { pisteHeight: () => 0 }, step))
  const ground = (x, z) => Math.max(H(x, z), ...drawn.map((f) => f(x, z)))
  const at = (u, v) => toWorld(PAD.p, PAD.yaw, u, v)
  const U = PAD.w / 2,
    V = PAD.d / 2
  let level = -Infinity
  for (let i = 0; i <= 32; i++)
    for (let j = 0; j <= 20; j++)
      level = Math.max(level, ground(...at(U * (i / 16 - 1), V * (j / 10 - 1))) + 0.05)
  // Count the risers from the ground at the foot of the flight.
  let risers = 6,
    foot,
    reach
  for (let k = 0; k < 4; k++) {
    reach = V + (risers - 1) * STEPS.tread
    foot = Math.max(...[-1, 0, 1].map((k) => ground(...at(STEPS.u + (k * STEPS.w) / 2, reach + 0.2))))
    risers = Math.ceil((level - foot) / STEPS.rise)
  }
  const rise = (level - foot) / risers
  const slope = rise / STEPS.tread
  const line = (v) => Math.min(level, level - slope * (v - V) - rise * 0.25)
  // Snow lies against the open edges and tails off along the end wall.
  const bank = (u, v) => {
    if (Math.abs(u) <= U && v > -V) return -Infinity
    if (u < -U && v > -V) return -Infinity
    const d = Math.hypot(Math.max(0, Math.abs(u) - U), Math.max(0, -V - v), Math.max(0, v - ENTRY))
    return d < BANK ? level - GRADE * d : -Infinity
  }
  function raised(x, z) {
    const [u, v] = toLocal(PAD.p, PAD.yaw, x, z)
    if (Math.abs(u) <= U && Math.abs(v) <= V) return true
    return Math.abs(u - STEPS.u) <= STEPS.w / 2 && v > V && v < reach
  }
  function walk(x, z) {
    const h = H(x, z)
    if (Math.abs(x - PAD.p[0]) > 9 || Math.abs(z - PAD.p[1]) > 9) return h
    const [u, v] = toLocal(PAD.p, PAD.yaw, x, z)
    const flight = Math.abs(u - STEPS.u) <= STEPS.w / 2
    if (Math.abs(u) <= U && Math.abs(v) <= V) return Math.max(h, flight ? line(v) : level)
    if (flight && v > V) return Math.max(h, line(v))
    return Math.max(h, bank(u, v))
  }

  const place = (frame, u, v, w, d) => [...toWorld(frame.p, frame.yaw, u, v), w, d, frame.yaw]
  const left = STEPS.u - STEPS.w / 2,
    right = STEPS.u + STEPS.w / 2
  const cars = [
    { type: 'city', u: -3.6, v: -0.35, turn: Math.PI, paint: 0xa93a2c },
    { type: 'estate', u: -1.3, v: -0.2, turn: 0, paint: 0x3f6473 },
  ]
  const carBoxes = cars.map(({ type, u, v }) => {
    const k = kinds[type]
    return place(PAD, u, v, k.half * 2 + 0.1, k.front + k.rear)
  })
  const run = reach - V
  const rails = [
    place(PAD, (left - U) / 2 - 0.05, V - 0.12, left + U - 0.1, 0.26),
    place(PAD, (right + U) / 2 + 0.06, V - 0.12, U - right, 0.26),
    place(PAD, -U + 0.12, 0, 0.26, PAD.d),
    place(PAD, U - 0.12, (ENTRY + V) / 2, 0.26, V - ENTRY),
    place(PAD, left - 0.13, V + run / 2, 0.26, run + 0.2),
    place(PAD, right + 0.13, V + run / 2, 0.26, run + 0.2),
  ]

  // The teacher looks up at the steps. Learners stand on either side and
  // leave the middle open for the player.
  const landing = at(STEPS.u, reach + 0.9)
  const facing = bearing(TEACHER, landing)
  const school = { p: TEACHER, yaw: facing }
  const people = [
    {
      role: 'teacher',
      name: 'Silvia',
      outfit: 3,
      variant: 1,
      p: [...TEACHER],
      yaw: facing,
      scale: 1,
    },
    ...[
      [-1.15, 2.15, 1, 0, 1],
      [-2.0, 1.1, 6, 1, 0.74],
      [1.2, 2.2, 5, 2, 0.98],
      [2.05, 1.05, 2, 1, 0.78],
    ].map(([u, v, outfit, variant, scale], i) => {
      const p = toWorld(TEACHER, facing, u, v)
      const name = ['Anna', 'Nico', 'Dario', 'Bea'][i]
      return {
        role: 'learner',
        name,
        outfit,
        variant,
        p,
        yaw: bearing(p, TEACHER),
        scale,
      }
    }),
  ]
  const flags = [
    [-2.7, -1.5],
    [0, -2.3],
    [2.7, -1.5],
  ].map(([u, v]) => toWorld(TEACHER, facing, u, v))
  const rack = { p: toWorld(TEACHER, facing, -3.9, 1.2), yaw: facing + 1.25 }
  const table = toWorld(KIOSK.p, KIOSK.yaw, -2.9, 2.5)
  const kiosk = place(KIOSK, 0, 0, KIOSK.w + 0.1, KIOSK.d + 0.1)
  const shelf = place(KIOSK, 0, KIOSK.d / 2 + 0.18, 2.3, 0.4)
  const post = [...POST, 0.2, 0.2, 0]
  const props = [
    ...flags.map((p) => [...p, 0.22, 0.22, 0]),
    [...rack.p, 1.8, 0.42, rack.yaw],
    [...table, 0.62, 0.62, 0],
  ]
  const bodies = people.map(({ p, yaw, scale }) => [...p, 0.46 * scale, 0.4 * scale, yaw])
  const boxes = [...rails, ...carBoxes, kiosk, shelf, post, ...props, ...bodies]
  const platform = place(PAD, 0, 0, PAD.w, PAD.d)
  const flight = place(PAD, STEPS.u, V + run / 2, STEPS.w + 0.5, run)
  // Guests follow the terrain height. Send them round everything raised and
  // round the lesson as one group.
  const guestBoxes = [
    platform,
    flight,
    kiosk,
    shelf,
    post,
    ...props,
    [...toWorld(TEACHER, facing, 0, 0.2), 6, 5.4, facing],
  ]

  const look = (p, target) => ({ p, yaw: bearing(p, target) })
  const meet = toWorld(TEACHER, facing, 0, 3.1)
  const order = toWorld(KIOSK.p, KIOSK.yaw, 0, KIOSK.d / 2 + 1.25)
  const surf = partnerShopByKey('surf')
  const shops = [
    [160, 215],
    [130, 263],
    [98, 309],
    [80, 339],
    [81, 360],
    [93.09, 369.95],
  ]
  const spots = {
    shop: look(point(surf.wall, surf.edgeYaw, 1.95), shops[0]),
    parking: look(at(STEPS.u, -V + 0.7), landing),
    steps: look(landing, TEACHER),
    meeting: look(meet, TEACHER),
    coffee: look(order, KIOSK.p),
    lift: look([83.72, 427.86], [86, 447.1]),
  }
  // A clear line on foot, in order, from the shop door to the lift queue.
  const route = [
    spots.shop.p,
    ...shops,
    at(STEPS.u + 0.6, -V - 0.9),
    spots.parking.p,
    at(STEPS.u, V),
    landing,
    [91.2, 404.5],
    [90.6, 414],
    spots.lift.p,
  ]
  const corridor = (p, pad) => {
    for (let i = 1; i < route.length; i++) {
      const [x, z] = route[i - 1],
        dx = route[i][0] - x,
        dz = route[i][1] - z
      const t = clamp(((p[0] - x) * dx + (p[1] - z) * dz) / (dx * dx + dz * dz))
      if (Math.hypot(p[0] - x - t * dx, p[1] - z - t * dz) < pad) return true
    }
    return false
  }
  // Keep trees and boulders out of the square and its sightlines.
  function clear(x, z) {
    if (x < 72 || x > 172 || z < 190 || z > 430) return false
    const [u, v] = toLocal(PAD.p, PAD.yaw, x, z)
    if (Math.abs(u) < U + 3 && v > -V - 4 && v < reach + 3) return true
    return distance([x, z], [95, 394.5]) < 12.5 || corridor([x, z], 2.6)
  }
  return {
    level,
    foot,
    risers,
    rise,
    reach,
    run,
    ground,
    at,
    line,
    walk,
    raised,
    clear,
    bank,
    cars,
    people,
    flags,
    rack,
    table,
    landing,
    school,
    spots,
    route,
    boxes,
    guestBoxes,
    cameraBoxes: [...carBoxes, kiosk],
    rideBoxes: [platform, flight],
  }
}

const larch = 0x8a5a3a,
  dark = 0x4d3427,
  granite = 0xa39d95,
  snowWhite = 0xf4f8ff,
  iron = 0x2c3138,
  red = 0xb5382a,
  navy = 0x1d3a57,
  saffron = 0xe3a63b,
  cream = 0xf3ead8

// One atlas holds every word in the square. Tiles are [x, y, w, h] in 1024ths.
const tiles = {
  flag0: [0, 0, 200, 640],
  flag1: [208, 0, 200, 640],
  flag2: [416, 0, 200, 640],
  menu: [624, 0, 400, 520],
  fascia: [0, 648, 1024, 112],
  arm0: [0, 768, 620, 78],
  arm1: [0, 852, 620, 78],
  arm2: [0, 936, 620, 78],
  meet: [632, 528, 388, 112],
  park: [636, 768, 180, 180],
}
function lettering() {
  const c = document.createElement('canvas')
  const paint = () => {
    c.width = c.height = 1024
    const g = c.getContext('2d')
  const rect = (fill, x, y, w, h) => {
    g.fillStyle = fill
    g.fillRect(x, y, w, h)
  }
  const write = (text, x, y, size, fill, width, weight = 700) => {
    g.fillStyle = fill
    g.font = `${weight} ${size}px "Barlow Condensed",sans-serif`
    g.fillText(text, x, y, width)
  }
  const shape = (fill, points) => {
    g.fillStyle = fill
    g.beginPath()
    points.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y)))
    g.fill()
  }
  g.textAlign = 'center'
  g.textBaseline = 'middle'
  const colours = [
    ['#b5382a', '#f3ead8'],
    ['#1d3a57', '#f3ead8'],
    ['#e3a63b', '#1d3a57'],
  ]
  for (const [i, [ground, ink]] of colours.entries()) {
    const [x, y, w, h] = tiles['flag' + i]
    rect(ground, x, y, w, h)
    rect(ink, x, y + h - 74, w, 10)
    // A ridge with the sun, a pair of skis or a star above it.
    shape(ink, [
      [x + 22, y + 190],
      [x + 84, y + 92],
      [x + 112, y + 136],
      [x + 132, y + 108],
      [x + 180, y + 190],
    ])
    if (i === 0) {
      g.beginPath()
      g.arc(x + 146, y + 66, 19, 0, Math.PI * 2)
      g.fill()
    } else if (i === 1) {
      for (const s of [-1, 1])
        shape(ink, [
          [x + 100 + s * 42, y + 26],
          [x + 100 + s * 54, y + 32],
          [x + 100 - s * 24, y + 92],
          [x + 100 - s * 32, y + 86],
        ])
    } else
      shape(
        ink,
        Array.from({ length: 10 }, (_, k) => {
          const r = k % 2 ? 11 : 27,
            a = (k * Math.PI) / 5 - Math.PI / 2
          return [x + 100 + r * Math.cos(a), y + 54 + r * Math.sin(a)]
        }),
      )
    g.save()
    g.translate(x + w / 2, y + 384)
    g.rotate(-Math.PI / 2)
    write('SCUOLA SCI', 0, 4, 106, ink, 340)
    g.restore()
  }
  {
    const [x, y, w, h] = tiles.menu
    rect('#2a211c', x, y, w, h)
    rect('#e3a63b', x + 24, y + 104, w - 48, 5)
    write('DA ASPORTO', x + w / 2, y + 62, 62, '#f3ead8', w - 50)
    for (const [i, [name, note]] of [
      ['ESPRESSO', 'short and strong'],
      ['CAPPUCCINO', 'with mountain milk'],
      ['CIOCCOLATA', 'thick hot chocolate'],
      ['TÈ CALDO', 'lemon and honey'],
    ].entries()) {
      write(name, x + w / 2, y + 156 + i * 92, 50, '#f3ead8', w - 60)
      write(note, x + w / 2, y + 194 + i * 92, 26, '#d7b98a', w - 60, 500)
    }
  }
  {
    const [x, y, w, h] = tiles.fascia
    rect('#7c2b21', x, y, w, h)
    rect('#e9cf9f', x + 10, y + 10, w - 20, 4)
    rect('#e9cf9f', x + 10, y + h - 14, w - 20, 4)
    write('CAFFÈ · DA ASPORTO', x + w / 2, y + h / 2 + 3, 78, '#f8eed9', w - 120)
  }
  for (const [i, [text, note]] of [
    ['PIAZZA DEL COLLE', 'Bar · Village'],
    ['CIT ROC', 'Seggiovia · Chairlift'],
    ['NEGOZI', 'Shops · Parking'],
  ].entries()) {
    const [x, y, w, h] = tiles['arm' + i]
    rect('#f3ead8', x, y, w, h)
    rect(i === 1 ? '#b5382a' : '#1d3a57', x, y, 22, h)
    g.textAlign = 'left'
    write(text, x + 40, y + h / 2 + 2, 52, '#1d2f42', 350)
    write(note, x + 404, y + h / 2 + 3, 32, '#5b5148', 204, 600)
    g.textAlign = 'center'
  }
  {
    const [x, y, w, h] = tiles.meet
    rect('#1d3a57', x, y, w, h)
    write('RITROVO LEZIONI', x + w / 2, y + 42, 50, '#f3ead8', w - 34)
    write('Lesson meeting point', x + w / 2, y + 84, 29, '#e3b96a', w - 34, 500)
  }
  {
    const [x, y, w, h] = tiles.park
    rect('#235f9c', x, y, w, h)
    write('P', x + w / 2, y + h / 2 + 8, 158, '#ffffff', w)
  }
  }
  paint()
  const map = new T.CanvasTexture(c)
  map.colorSpace = T.SRGBColorSpace
  map.anisotropy = 4
  return releaseAfterUpload(map, (tex) => {
    paint()
    tex.needsUpdate = true
  })
}

// Printed faces with their own sway. Rigid signs have none.
class Print {
  p = []
  n = []
  uv = []
  s = []
  i = []
  // `at(a, b)` maps 0..1 across and 0..1 up to a point in the square.
  add(tile, at, normal, columns = 1, rows = 1, sway = () => 0) {
    const [x, y, w, h] = tiles[tile]
    const start = this.p.length / 3
    for (let j = 0; j <= rows; j++)
      for (let k = 0; k <= columns; k++) {
        const a = k / columns,
          b = j / rows
        this.p.push(...at(a, b))
        this.n.push(...normal)
        this.uv.push((x + 1 + a * (w - 2)) / 1024, 1 - (y + h - 1 - b * (h - 2)) / 1024)
        this.s.push(sway(a, b))
      }
    const across = columns + 1
    for (let j = 0; j < rows; j++)
      for (let k = 0; k < columns; k++) {
        const o = start + j * across + k
        this.i.push(o, o + 1, o + across, o + 1, o + across + 1, o + across)
      }
  }
  geometry() {
    const g = new T.BufferGeometry()
    g.setIndex(this.i)
    g.setAttribute('position', new T.Float32BufferAttribute(this.p, 3))
    g.setAttribute('normal', new T.Float32BufferAttribute(this.n, 3))
    g.setAttribute('uv', new T.Float32BufferAttribute(this.uv, 2))
    g.setAttribute('sway', new T.Float32BufferAttribute(this.s, 1))
    return g
  }
}

// The parked cars use the bodies of the road traffic, baked with their
// wheels into a single static draw.
function parkedCars(cars, spot, detail) {
  const b = new Batch(),
    q = new T.Quaternion(),
    up = new T.Vector3(0, 1, 0)
  const cover = [0xffffff, 0xffffff, 0x18242d, 0xaab2b9, 0xe9eef0, 0x8e1f1b, 0xc97a21]
  const finish = (g, paint) => {
    const { coat } = g.attributes,
      out = new Float32Array(coat.count * 3),
      c = new T.Color()
    for (let i = 0; i < coat.count; i++) {
      const kind = Math.round(coat.getW(i))
      if (kind === 2) c.set(cover[2])
      else if (kind > 3) c.set(cover[kind] ?? navy)
      else {
        c.setRGB(coat.getX(i), coat.getY(i), coat.getZ(i))
        if (kind === 1) c.multiply(paint)
      }
      c.toArray(out, i * 3)
    }
    g.setAttribute('color', new T.BufferAttribute(out, 3))
    return g
  }
  for (const { type, u, v, turn, paint } of cars) {
    const k = kinds[type],
      yaw = PAD.yaw + turn,
      colour = new T.Color(paint)
    const [x, y, z] = spot(u, 0, v)
    q.setFromAxisAngle(up, yaw)
    const body = finish(builders[type](detail), colour)
    b.add(body, 0xffffff, x, y, z, 1, 1, 1, q)
    body.dispose()
    for (const side of [-1, 1])
      for (const axle of [-0.5, 0.5]) {
        const [X, Z] = toWorld([x, z], yaw, side * k.track, axle * k.wheelbase)
        const wheel = finish(builders.wheel(detail), colour)
        wheel.computeBoundingBox()
        const size = k.radius / wheel.boundingBox.max.y
        q.setFromAxisAngle(up, yaw + (side < 0 ? Math.PI : 0))
        b.add(wheel, 0xffffff, X, y + k.radius, Z, size, size, size, q)
        wheel.dispose()
        q.setFromAxisAngle(up, yaw)
      }
    // Last night's snow is still on the roof.
    b.box(snowWhite, x, y + k.height + 0.015, z, k.half * 1.35, 0.07, k.wheelbase * 0.52, 0, yaw)
  }
  return b.geom()
}

// The same people from across the village: clothing, stance and portrait
// colours match the articulated figures that replace them up close.
const ball = new T.IcosahedronGeometry(1, 1)
function gathering(people, stand) {
  const b = new Batch(),
    node = new T.Object3D()
  for (const guest of people) {
    const one = new Batch(),
      { outfit } = guest,
      h = 0.934
    one.add(ball, outfits[outfit], 0, h + 0.286, 0, 0.239, 0.37, 0.231)
    one.add(ball, yokes[outfit], 0, h + 0.402, 0, 0.255, 0.1, 0.213)
    distantHead(one, outfit, 'walk', h + 0.683, 0)
    for (const side of [-1, 1]) {
      const x = side * 0.128
      one.line(outfits[outfit], x * 1.5, h + 0.459, 0, x * 2.6, h - 0.02, 0.09, 0.09, 0.07, 6)
      one.line(trousers[outfit], x, h, 0, x, h * 0.52, 0.02, 0.129, 0.102, 6)
      one.line(trousers[outfit], x, h * 0.52, 0.02, x, 0.04, 0, 0.108, 0.082, 6)
      one.ball(iron, x, 0.06, 0.06, 0.07, 0.07, 0.15)
    }
    const body = one.geom()
    stand(node, guest)
    guestScale(node, outfit, guest.scale)
    b.add(body, 0xffffff, ...node.position, ...node.scale, node.quaternion)
    body.dispose()
  }
  return b.geom()
}

export function createCitRocSquare(view, atlas, world = null, { near = 36 } = {}) {
  const { scene, terrain } = view
  const plan = squarePlan(terrain.height, world?.snow)
  const { level, foot, risers, rise, run, ground, at } = plan
  const U = PAD.w / 2,
    V = PAD.d / 2
  const origin = [95, foot, 390]
  const root = group(scene, ...origin)
  root.name = 'CitRocSquare'
  const wood = new Craft(417),
    rock = new Craft(93),
    snow = new Craft(61),
    trim = new Batch(),
    lamps = new Batch(),
    print = new Print()
  wood.age = 0.35
  const rel = ([x, z], y) => [x - origin[0], y - origin[1], z - origin[2]]
  // Draw boxes in a yawed frame with their height measured from `base`.
  const frame = (p, yaw, base) => {
    const spot = (u, y, v) => rel(toWorld(p, yaw, u, v), base + y)
    return {
      spot,
      box: (b, c, u, y, v, w, h, d, rx = 0, rz = 0) => b.box(c, ...spot(u, y, v), w, h, d, rx, yaw, rz),
      line: (b, c, from, to, r, n = 8) => b.line(c, ...spot(...from), ...spot(...to), r, r, n),
      // A printed face looking along the frame's +v, or -v when turned.
      face(tile, u, y, v, w, h, turn = 1) {
        const n = [Math.sin(yaw) * turn, 0, Math.cos(yaw) * turn]
        print.add(tile, (a, b) => spot(u + turn * (a - 0.5) * w, y + (b - 0.5) * h, v), n)
      },
    }
  }

  // --- Terrace, retaining walls and steps
  const pad = frame(PAD.p, PAD.yaw, level)
  const left = STEPS.u - STEPS.w / 2,
    right = STEPS.u + STEPS.w / 2
  const low = Math.min(...[-U, 0, U].flatMap((u) => [-V, 0, V].map((v) => ground(...at(u, v))))) - level - 0.4
  pad.box(rock, 0x6f6a66, 0, low / 2 - 0.03, 0, PAD.w - 0.16, -low - 0.06, PAD.d - 0.16)
  // Swept tarmac under the cars, slabs where people walk.
  const bays = left - 0.35
  pad.box(rock, 0x4b4d52, (bays - U) / 2, -0.04, 0, bays + U, 0.08, PAD.d)
  for (const u of [-U + 0.12, -2.45, bays - 0.12]) pad.box(trim, 0xe6e8e6, u, 0.004, -0.2, 0.09, 0.012, 4.9)
  for (let i = 0; i < 8; i++) {
    const depth = PAD.d / 8
    let u = bays
    for (let k = 0; u < U - 0.01; k++) {
      let w = k || i % 2 ? 1.15 + 0.35 * rock.rng() : 0.7
      if (U - u - w < 0.55) w = U - u
      const tone = [0xa7a097, 0x98938c, 0xb3aba0, 0x8f8b86][Math.floor(rock.rng() * 4)]
      pad.box(rock, tone, u + w / 2, -0.06, -V + (i + 0.5) * depth, w - 0.025, 0.12, depth - 0.025)
      u += w
    }
  }
  // Coursed stone along each exposed side, following the ground below.
  function masonry(a, b, along) {
    const len = b - a
    for (let k = 0, s = 0; s < len - 0.01; k++) {
      let w = 0.48 + 0.34 * rock.rng()
      if (len - s - w < 0.3) w = len - s
      const [u, v] = along(a + s + w / 2)
      const fall = level - ground(...at(u, v)) + 0.22
      const n = Math.max(1, Math.round(fall / 0.27))
      for (let j = 0; j < n; j++) {
        const h = fall / n,
          out = 0.03 * rock.rng()
        const side = Math.abs(u) > U - 0.2
        const tone = [granite, 0x8c8780, 0xb2a898, 0x99918a, 0x7f7b78][Math.floor(rock.rng() * 5)]
        pad.box(
          rock,
          tone,
          u + (side ? Math.sign(u) * out : 0),
          -0.08 - (j + 0.5) * h,
          v + (side ? 0 : out),
          side ? 0.3 : w - 0.02,
          h - 0.018,
          side ? w - 0.02 : 0.3,
        )
      }
      s += w
    }
  }
  // A coping, posts and two larch rails. The player cannot step off here.
  function parapet(a, b, along, turned) {
    const len = b - a,
      [u, v] = along((a + b) / 2)
    const size = (l, h, d) => (turned ? [d, h, l] : [l, h, d])
    pad.box(rock, 0xb4ada3, u, 0.05, v, ...size(len, 0.14, 0.36))
    pad.box(snow, snowWhite, u, 0.14, v, ...size(len - 0.05, 0.07, 0.29))
    const n = Math.max(1, Math.round(len / 1.7))
    for (let i = 0; i <= n; i++) {
      const [x, z] = along(a + 0.08 + ((len - 0.16) * i) / n)
      pad.box(wood, dark, x, 0.57, z, 0.11, 1, 0.11)
      pad.box(snow, snowWhite, x, 1.085, z, 0.135, 0.05, 0.135)
    }
    pad.box(wood, larch, u, 0.98, v, ...size(len, 0.07, 0.15))
    pad.box(wood, larch, u, 0.58, v, ...size(len, 0.1, 0.05))
  }
  const front = (u) => [u, V - 0.12],
    far = (v) => [-U + 0.12, v],
    shop = (v) => [U - 0.12, v]
  masonry(-U, left, front)
  masonry(right, U, front)
  masonry(-V, V - 0.28, far)
  masonry(-V, V - 0.28, shop)
  parapet(-U, left, front, false)
  parapet(right, U, front, false)
  parapet(-V, V - 0.3, far, true)
  parapet(ENTRY, V - 0.3, shop, true)

  for (let i = 1; i < risers; i++) {
    const top = -i * rise,
      v = V + (i - 0.5) * STEPS.tread
    const bed = foot - level - 0.45
    pad.box(rock, 0x7d7872, STEPS.u, (top - 0.07 + bed) / 2, v, STEPS.w, top - 0.07 - bed, STEPS.tread)
    pad.box(
      rock,
      i % 2 ? 0xb1a99e : 0xa39c93,
      STEPS.u,
      top - 0.035,
      v + 0.012,
      STEPS.w,
      0.07,
      STEPS.tread + 0.024,
    )
    // Pale nosing so each edge reads against the snow.
    pad.box(trim, saffron, STEPS.u, top + 0.003, v + STEPS.tread / 2 - 0.035, STEPS.w - 0.16, 0.008, 0.04)
  }
  for (const side of [-1, 1]) {
    const u = STEPS.u + side * (STEPS.w / 2 + 0.13)
    const bed = foot - level - 0.45
    const n = 3
    for (let k = 0; k < n; k++) {
      const top = -((k * run) / n) * (rise / STEPS.tread) + 0.1,
        v = V + ((k + 0.5) * run) / n
      pad.box(rock, granite, u, (top + bed) / 2, v, 0.27, top - bed, run / n)
      pad.box(snow, snowWhite, u, top + 0.035, v, 0.24, 0.07, run / n - 0.03)
    }
    const drop = (rise / STEPS.tread) * run
    const a = [u, 0.98, V - 0.1],
      b = [u, 0.98 - drop, V + run + 0.06]
    pad.line(trim, iron, a, b, 0.026)
    for (const [x, y, z] of [a, [u, 0.98 - drop / 2, V + run / 2 - 0.02], b])
      pad.line(trim, iron, [x, y, z], [x, y - 1.05, z], 0.021)
  }
  // Trodden snow eases the open edges down on to the hillside.
  function easing(path, outward) {
    const first = snow.n.length,
      faces = snow.i.length
    sheet(
      snow,
      path.length - 1,
      5,
      (i, j) => {
        const d = (j / 5) * BANK,
          [u, v] = path[i],
          [a, b] = outward(i)
        const p = at(u + a * d, v + b * d)
        const h = Math.max(level - GRADE * d, ground(...p) + 0.018)
        return rel(p, j === 5 ? Math.min(h, ground(...p) - 0.06) : h - 0.004)
      },
      snowWhite,
    )
    // The sheets turn both ways and close to a point at each corner. Face
    // every triangle and every normal towards the sky.
    const { n, p, i: index } = snow
    for (let i = first; i < n.length; i += 3) {
      if (Math.hypot(n[i], n[i + 1], n[i + 2]) < 0.5) n.splice(i, 3, 0, 1, 0)
      else if (n[i + 1] < 0) for (let k = 0; k < 3; k++) n[i + k] *= -1
    }
    for (let i = faces; i < index.length; i += 3) {
      const [a, b, c] = index.slice(i, i + 3).map((k) => k * 3)
      const up = (p[b + 2] - p[a + 2]) * (p[c] - p[a]) - (p[b] - p[a]) * (p[c + 2] - p[a + 2])
      if (up < 0) [index[i + 1], index[i + 2]] = [index[i + 2], index[i + 1]]
    }
  }
  easing(
    Array.from({ length: 13 }, (_, i) => [U - (i / 12) * PAD.w, -V]),
    () => [0, -1],
  )
  easing(
    Array.from({ length: 5 }, (_, i) => [U, ENTRY - 0.1 - (i / 4) * (ENTRY - 0.1 + V)]),
    () => [1, 0],
  )
  easing(
    Array.from({ length: 5 }, () => [U, -V]),
    (i) => [Math.cos((i * Math.PI) / 8), -Math.sin((i * Math.PI) / 8)],
  )

  easing(
    Array.from({ length: 5 }, () => [U, ENTRY - 0.1]),
    (i) => [Math.cos((i * Math.PI) / 8), Math.sin((i * Math.PI) / 8)],
  )
  easing(
    Array.from({ length: 5 }, () => [-U, -V]),
    (i) => [-Math.sin((i * Math.PI) / 8), -Math.cos((i * Math.PI) / 8)],
  )

  pad.line(trim, iron, [-U + 0.12, 0.3, -V + 0.12], [-U + 0.12, 2.35, -V + 0.12], 0.03)
  for (const turn of [-1, 1]) pad.face('park', -U + 0.12, 2.12, -V + 0.12 + turn * 0.036, 0.5, 0.5, turn)
  const cars = [true, false].map((detail) => mesh(parkedCars(plan.cars, pad.spot, detail), solid, root))
  cars[0].name = 'Parked cars'
  cars[1].name = 'Parked cars distant'

  // --- Coffee kiosk
  const corners = [-1, 1].flatMap((i) =>
    [-1, 1].map((j) => ground(...toWorld(KIOSK.p, KIOSK.yaw, (i * KIOSK.w) / 2, (j * KIOSK.d) / 2))),
  )
  const floor = Math.max(...corners) + 0.08
  const hut = frame(KIOSK.p, KIOSK.yaw, floor)
  const w = KIOSK.w,
    d = KIOSK.d
  hut.box(rock, 0x8d8780, 0, -0.17, 0, w + 0.1, 0.5, d + 0.1)
  const hatch = 2.3
  for (let j = 0; j < 17; j++) {
    const y = 0.16 + j * 0.162,
      tone = [larch, 0x7d5034, 0x94633f][Math.floor(wood.rng() * 3)]
    const open = y > 1 && y < 2.12
    hut.box(wood, tone, 0, y, -d / 2 + 0.04, w, 0.166, 0.07)
    for (const s of [-1, 1]) hut.box(wood, tone, s * (w / 2 - 0.04), y, 0, 0.07, 0.166, d)
    if (!open) hut.box(wood, tone, 0, y, d / 2 - 0.04, w, 0.166, 0.07)
    else
      for (const s of [-1, 1])
        hut.box(wood, tone, (s * (w + hatch)) / 4, y, d / 2 - 0.04, (w - hatch) / 2, 0.166, 0.07)
  }
  for (const i of [-1, 1])
    for (const j of [-1, 1]) hut.box(wood, dark, (i * w) / 2, 1.4, (j * d) / 2, 0.14, 2.8, 0.14)
  hut.box(wood, 0xa87349, 0, 1.0, d / 2 + 0.14, hatch + 0.12, 0.07, 0.46)
  for (const s of [-1, 1]) hut.box(wood, dark, s * 0.85, 0.82, d / 2 + 0.16, 0.08, 0.3, 0.3)
  // Counter equipment, kept low enough to see who is serving.
  hut.box(trim, 0x9aa3ab, 0.68, 1.22, d / 2 - 0.34, 0.62, 0.36, 0.4)
  hut.box(trim, red, 0.68, 1.43, d / 2 - 0.34, 0.66, 0.06, 0.44)
  for (const u of [0.52, 0.84]) hut.line(trim, iron, [u, 1.16, d / 2 - 0.12], [u, 1.16, d / 2 - 0.02], 0.02)
  for (let i = 0; i < 5; i++)
    hut.line(
      trim,
      i % 2 ? cream : red,
      [-0.95 + i * 0.1, 1.04, d / 2 + 0.1],
      [-0.95 + i * 0.1, 1.14, d / 2 + 0.1],
      0.036,
      10,
    )
  hut.box(wood, dark, 0, 1.72, -d / 2 + 0.2, 2.6, 0.04, 0.24)
  for (let i = 0; i < 9; i++)
    hut.line(
      trim,
      [cream, saffron, 0x5c7f78, red][i % 4],
      [-1.1 + i * 0.27, 1.75, -d / 2 + 0.2],
      [-1.1 + i * 0.27, 1.92, -d / 2 + 0.2],
      0.055,
      10,
    )
  hut.box(lamps, 0xffc980, 0, 2.2, -0.1, 2.5, 0.03, 0.09)
  // Gable roof with the eaves over the hatch, under last night's snow.
  const tilt = 0.42,
    half = d / 2 + 0.62,
    slant = half / Math.cos(tilt)
  for (const s of [-1, 1]) {
    const y = 3.32 - (Math.tan(tilt) * half) / 2,
      v = (s * half) / 2
    hut.box(wood, dark, 0, y, v, w + 0.7, 0.09, slant, s * tilt)
    hut.box(snow, snowWhite, 0, y + 0.17, v, w + 0.62, 0.24, slant - 0.06, s * tilt)
    for (const u of [-w / 2 - 0.36, w / 2 + 0.36])
      hut.box(wood, larch, u, y - 0.03, v, 0.05, 0.2, slant, s * tilt)
  }
  for (const u of [-w / 2 + 0.04, w / 2 - 0.04])
    for (let j = 0; j < 4; j++) hut.box(wood, larch, u, 2.85 + j * 0.11, 0, 0.07, 0.114, d - 0.36 - j * 0.5)
  hut.line(trim, iron, [1.1, 2.9, -0.5], [1.1, 3.8, -0.5], 0.075, 10)
  hut.box(wood, dark, 0, 2.34, d / 2 + 0.05, 2.86, 0.35, 0.05)
  hut.face('fascia', 0, 2.34, d / 2 + 0.079, 2.8, 0.306)
  hut.face('menu', -1.36, 1.5, d / 2 + 0.016, 0.39, 0.507)
  for (const s of [-1, 1]) {
    hut.line(trim, iron, [s * 1.47, 2.1, d / 2 + 0.02], [s * 1.47, 2.1, d / 2 + 0.2], 0.014)
    hut.box(lamps, 0xffc372, s * 1.47, 1.94, d / 2 + 0.2, 0.11, 0.18, 0.11)
    hut.box(trim, iron, s * 1.47, 2.05, d / 2 + 0.2, 0.16, 0.035, 0.16)
  }
  {
    const h = ground(...plan.table),
      stand = frame(plan.table, KIOSK.yaw, h)
    stand.line(wood, larch, [0, -0.2, 0], [0, 0.98, 0], 0.24, 14)
    stand.line(trim, iron, [0, 0.2, 0], [0, 0.24, 0], 0.252, 14)
    stand.line(trim, iron, [0, 0.74, 0], [0, 0.78, 0], 0.252, 14)
    stand.line(wood, 0xa87349, [0, 0.98, 0], [0, 1.03, 0], 0.31, 16)
    stand.line(trim, cream, [0.1, 1.03, 0.06], [0.1, 1.13, 0.06], 0.035, 10)
  }

  // --- Ski school, its flags and rack
  for (const [i, p] of plan.flags.entries()) {
    const h = ground(...p),
      yaw = plan.school.yaw,
      mast = frame(p, yaw, h)
    mast.line(trim, 0xd7dde2, [0, -0.3, 0], [0, 3.5, 0], 0.024)
    mast.line(trim, 0xd7dde2, [0, 3.5, 0], [0.72, 3.62, 0], 0.016)
    snow.ball(snowWhite, ...mast.spot(0, 0.02, 0), 0.34, 0.14, 0.3)
    for (const turn of [-1, 1]) {
      const n = [Math.sin(yaw) * turn, 0, Math.cos(yaw) * turn]
      print.add(
        'flag' + i,
        (a, b) => {
          const u = 0.03 + (turn > 0 ? a : 1 - a) * 0.7
          return mast.spot(u, 0.98 + b * (2.5 + 0.1 * u), turn * 0.006)
        },
        n,
        6,
        8,
        (a, b) => (turn > 0 ? a : 1 - a) * (1 - 0.75 * b),
      )
    }
  }
  {
    const { p, yaw } = plan.rack,
      rack = frame(p, yaw, ground(...p))
    for (const s of [-1, 1]) {
      rack.line(wood, dark, [s * 0.85, -0.2, -0.17], [s * 0.85, 1.02, 0], 0.04)
      rack.line(wood, dark, [s * 0.85, -0.2, 0.2], [s * 0.85, 1.02, 0], 0.04)
    }
    rack.line(wood, larch, [-0.9, 0.96, 0], [0.9, 0.96, 0], 0.045)
    const q = new T.Quaternion()
    for (const [i, inks] of [
      [red, cream, navy],
      [navy, saffron, cream],
      [0x2f7f76, cream, red],
      [saffron, navy, red],
    ].entries())
      for (const s of [-1, 1]) {
        const ski = plank(i % 2 ? 1.34 : 1.6, 0.034, 0.052, inks, i % 3).geom()
        q.setFromEuler(new T.Euler(-0.16, yaw, 0, 'YXZ'))
        trim.add(ski, 0xffffff, ...rack.spot(-0.6 + i * 0.4 + s * 0.06, 0.0, 0.23), 1, 1, 1, q)
        ski.dispose()
      }
    rack.box(wood, dark, 0, 1.36, 0, 0.07, 0.8, 0.07)
    rack.box(wood, dark, 0, 1.94, 0, 1.36, 0.42, 0.04)
    for (const turn of [-1, 1]) rack.face('meet', 0, 1.94, turn * 0.024, 1.3, 0.37, turn)
  }

  // --- Fingerpost
  {
    const post = frame(POST, 0, ground(...POST))
    post.box(wood, dark, 0, 1.2, 0, 0.14, 2.8, 0.14)
    post.box(snow, snowWhite, 0, 2.65, 0, 0.2, 0.11, 0.2)
    const signs = [
      [32.5, 400],
      [86, 447.1],
      [93.1, 370],
    ]
    for (const [i, target] of signs.entries()) {
      // Each arm points along its own +u. Both sides carry the words.
      const yaw = bearing(POST, target) - Math.PI / 2
      const arm = frame(POST, yaw, ground(...POST))
      const y = 2.42 - i * 0.22
      arm.box(wood, larch, 0.62, y, 0, 1.36, 0.18, 0.045)
      arm.box(wood, larch, 1.3, y, 0, 0.125, 0.125, 0.044, 0, Math.PI / 4)
      for (const turn of [-1, 1]) arm.face('arm' + i, 0.63, y, turn * 0.026, 1.28, 0.161, turn)
    }
  }

  // Grit on the path people use. It lies on the snow without raising it.
  const path = new Batch()
  {
    const points = [plan.landing, plan.spots.meeting.p, plan.route.at(-3), plan.route.at(-2)]
    const branches = [points, [plan.landing, plan.spots.coffee.p]]
    const grit = new T.TetrahedronGeometry(1, 0),
      { rng } = rock
    for (const branch of branches)
      for (let i = 1; i < branch.length; i++) {
        const a = branch[i - 1],
          b = branch[i],
          yaw = bearing(a, b),
          n = Math.round(distance(a, b) * 55)
        for (let k = 0; k < n; k++) {
          const p = toWorld(a, yaw, (rng() + rng() - 1) * 1.15, rng() * distance(a, b))
          const s = 0.006 + 0.012 * rng()
          path.add(
            grit,
            [0x716a62, 0x8d8377, 0x5c5852][k % 3],
            ...rel(p, ground(...p) + 0.004),
            s,
            s * 0.4,
            s,
          )
        }
      }
    grit.dispose()
  }

  const bake = (name, b, material, shadow = true) => {
    const m = mesh(b.geom(), material, root)
    m.castShadow = shadow
    m.name = name
    return m
  }
  bake('Square timber', wood, timber)
  bake('Square stone', rock, stone)
  bake('Square snow', snow, powder, false)
  bake('Square fittings', trim, solid)
  const grit = bake('Square grit', path, solid, false)
  const light = new T.MeshBasicNodeMaterial({ vertexColors: true })
  light.colorNode = attribute('color', 'vec3').mul(darkness.mul(0.85).add(0.55))
  bake('Square lamps', lamps, light, false)

  const atlasMap = lettering()
  const cloth = new T.MeshLambertNodeMaterial({
    map: atlasMap,
    side: T.FrontSide,
  })
  const wave = positionLocal.x.mul(2.3).add(positionLocal.y.mul(1.7)).add(clockNode.mul(3.1))
  const flutter = wave.sin().add(clockNode.mul(1.3).sin().mul(0.6)).mul(attribute('sway', 'float')).mul(0.085)
  const across = [Math.sin(plan.school.yaw), Math.cos(plan.school.yaw)]
  cloth.positionNode = positionLocal.add(vec3(flutter.mul(across[0]), 0, flutter.mul(across[1])))
  // Painted boards stay just legible under the lanterns.
  cloth.emissiveNode = texture(atlasMap, uv()).rgb.mul(darkness.mul(0.2))
  const signs = mesh(print.geometry(), cloth, root)
  signs.name = 'Square signs'
  signs.castShadow = false

  // --- People
  const barista = {
    role: 'barista',
    name: 'Irma',
    outfit: 4,
    variant: 0,
    p: toWorld(KIOSK.p, KIOSK.yaw, -0.25, 0.05),
    yaw: KIOSK.yaw,
    scale: 1,
  }
  const cast = [...plan.people, barista]
  const stand = (node, { p, yaw, scale, role }) => {
    const h = role === 'barista' ? floor + 0.08 : terrain.height(...p) + 0.02
    node.position.set(...rel(p, h))
    node.rotation.y = yaw
    node.scale.setScalar(scale)
  }
  const distant = mesh(gathering(cast, stand), solid, root)
  distant.name = 'Square people'
  const actors = []
  const school = plan.people.map(({ p, name, role }, id) => ({
    id,
    name,
    role,
    contact: [...p, 0.5],
  }))
  let close = false,
    listening = false,
    greeted = -Infinity

  function update(p, time = 0) {
    const d = p
      ? distance(
          p,
          origin.filter((_, i) => i !== 1),
        )
      : 0
    root.visible = d < 430
    if (!root.visible) return
    grit.visible = d < 60
    cars[0].visible = d < 55
    cars[1].visible = !cars[0].visible
    // Articulated figures take over nearby. Build one per frame and swap
    // only when the whole group is ready, with some slack at the boundary.
    const wanted = d < near + (close ? 5 : 0)
    if (wanted && actors.length < cast.length) {
      const guest = cast[actors.length]
      const actor = person('walk', guest.outfit, '', guest.variant)
      stand(actor.root, guest)
      actor.root.visible = false
      root.add(actor.root)
      actors.push(actor)
    }
    close = wanted && actors.length === cast.length
    distant.visible = !close && d < 190
    // The teacher waves once as the player joins the group.
    const beside = !!p && distance(p, TEACHER) < (listening ? 10 : 7)
    if (beside && !listening && (time - greeted > 25 || time < greeted)) greeted = time
    listening = beside
    for (const [i, actor] of actors.entries()) {
      actor.root.visible = close
      if (!close) continue
      const teacher = i === 0 && Number.isFinite(greeted)
      const clock = teacher ? time - greeted : time + i * 1.7
      const sway = 0.09 * Math.sin(time * 0.9 + i * 2.1)
      actor.pose(sway, 0, 0, 0, 0, 0, clock, false, undefined, teacher && clock < 3.4)
    }
  }
  function interaction(p) {
    if (distance(p, plan.spots.coffee.p) < 1.6) return 'coffee'
    if (distance(p, plan.spots.meeting.p) < 1.9) return 'lesson'
    return null
  }
  return {
    boxes: plan.boxes,
    cameraBoxes: plan.cameraBoxes,
    guestBoxes: plan.guestBoxes,
    rideBoxes: plan.rideBoxes,
    walk: plan.walk,
    raised: plan.raised,
    clear: plan.clear,
    spots: plan.spots,
    route: plan.route,
    people: school,
    interaction,
    update,
    plan,
    group: root,
    dispose() {
      for (const actor of actors) actor.root.removeFromParent()
      disposeGroup(root)
      root.removeFromParent()
      atlasMap.dispose()
      cloth.dispose()
      light.dispose()
    },
  }
}
