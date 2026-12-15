import { person } from './people.js'
import { attachEquipment, kitPrint } from './equipment.js'
import { interiorShading } from './interior-shading.js'
import { loft } from './snowgear.js'
import * as T from 'three/webgpu'
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js'
import { Batch, clamp, label, mesh, random } from './geometry.js'
import { Craft, timber, stone, glow } from './craft.js'
import { slideBox } from './contacts.js'
import { deflect } from './motion.js'

const walnut = 0x653922,
  oak = 0xbc8150,
  spruce = 0x93552c,
  brass = 0xe0ac58,
  iron = 0x27272b
const cream = 0xfff1da,
  wine = 0x9d2428,
  fir = 0x16665a,
  ink = 0x14354e
const halfPi = Math.PI / 2

// A room lives in metres in its own scene. The outdoor simulation stays
// anchored at the threshold, including the map marker and any active pin.
export function moveInside({ p, boxes }, body, dt) {
  const [u, v] = p
  const x = u + body.vx * dt,
    z = v + body.vz * dt
  p[0] = clamp(x, -4.99, 4.99)
  p[1] = clamp(z, -3.34, 3.48)
  for (const box of boxes) slideBox(p, box, 0.305)
  deflect(body, p[0] - x, p[1] - z)
  return Math.hypot(p[0] - u, p[1] - v)
}

export function viewInside(room, view, heading, look, air, step, speed, time, hour) {
  const { camera, light, fire, hearth } = room
  if (camera.aspect !== view.camera.aspect) {
    camera.aspect = view.camera.aspect
    camera.updateProjectionMatrix()
  }
  const [x, z] = room.p
  const bob = air ? 0 : Math.sin(2 * step) * 0.018 * clamp(speed / 2)
  camera.position.set(x, 1.59 + air + bob, z)
  camera.rotation.set(look - 0.055, heading + Math.PI, 0, 'YXZ')
  const sun = clamp(Math.min(hour - 6, 19 - hour) / 2)
  room.daylight.opacity = sun
  room.sun.intensity = 0.28 + sun * 1.42
  light.intensity = 0.86 + sun * 0.58
  if (room.clerk) {
    const { root, pose } = room.clerk
    root.rotation.y = Math.PI - clamp(Math.atan2(x - root.position.x, root.position.z - z), -0.85, 0.85)
    pose(0.09 * Math.sin(time * 1.72), 0, 0, 0, 0, 0, time)
  }
  if (fire) {
    const flicker = Math.sin(time * 8.4) * 0.13 + Math.sin(time * 19.2) * 0.084
    for (let i = 0; i < fire.length; i++) {
      fire[i].scale.y = 1 + flicker * 0.36 + 0.145 * Math.sin(time * (5.2 + i) + i * 2.09)
      fire[i].position.x = 0.029 * Math.sin(6.1 * time + i * 1.7)
    }
    hearth.intensity = 6 + flicker * 5
  }
  view.drawInterior(room, hour)
}

function painted(w, h, paint) {
  const c = document.createElement('canvas')
  c.width = w
  c.height = h
  paint(c.getContext('2d'))
  const map = new T.CanvasTexture(c)
  map.colorSpace = T.SRGBColorSpace
  map.anisotropy = 4
  return map
}

// The panorama is painted once for the counter, in the same limited
// colours as the prints on the rider equipment.
function panorama(shop) {
  const rng = random(shop ? 13 : 38)
  return painted(768, 160, (g) => {
    function fill(color, points) {
      g.fillStyle = color
      g.beginPath()
      for (const [x, y] of points) g.lineTo(x, y)
      g.fill()
    }
    const sky = g.createLinearGradient(0, 0, 0, 132)
    sky.addColorStop(0, shop ? '#4b91a1' : '#a83c32')
    sky.addColorStop(1, shop ? '#e6efda' : '#ffc16a')
    g.fillStyle = sky
    g.fillRect(0, 0, 768, 160)
    g.fillStyle = '#ffdf8d'
    g.beginPath()
    g.arc(574, 55, 34, 0, 2 * Math.PI)
    g.fill()
    const range = [
      [-66, 27],
      [70, 65],
      [165, 14],
      [247, 51],
      [393, 76],
      [501, 57],
      [664, 23],
      [814, 53],
    ]
    for (const [x, y] of range) {
      fill(shop ? '#43718a' : '#864655', [
        [x - 184, 160],
        [x - 36, y + 28],
        [x - 23, y + 25],
        [x, y],
        [x + 44, y + 47],
        [x + 52, y + 46],
        [x + 199, 160],
      ])
      fill('#f6e3c4', [
        [x - 80, y + 64],
        [x - 36, y + 28],
        [x - 23, y + 25],
        [x, y],
        [x + 19, y + 21],
        [x + 1, y + 13],
        [x - 9, y + 44],
        [x - 14, y + 31],
        [x - 33, y + 44],
        [x - 30, y + 37],
      ])
    }
    for (const layer of [0, 1]) {
      const color = layer ? '#182d3b' : shop ? '#215460' : '#563b4d'
      for (let x = 0; x < 780; x += 3) {
        const h = 100 + 16 * Math.sin(x / 47 + layer) + layer * 33
        const t = h - rng() * (12 + layer * 18)
        fill(color, [
          [x - 5, h + 8],
          [x, t],
          [x + 5, h + 8],
          [x + 5, 160],
          [x - 5, 160],
        ])
      }
    }
  })
}

// Three reusable rooms. Each only allocates its scenery on first visit.
export function interiors() {
  const cache = new Map(),
    prints = new Map(),
    staff = new Map()
  function art(file) {
    if (!prints.has(file)) {
      const map = new T.TextureLoader().load('/art/' + file + '.webp')
      map.colorSpace = T.SRGBColorSpace
      prints.set(file, map)
    }
    return prints.get(file)
  }
  return (door, outside, height) => {
    if (!cache.has(door.kind)) cache.set(door.kind, furnish(door.kind, art))
    const room = cache.get(door.kind)
    const sign = room.nameboard.map
    const g = sign.image.getContext('2d')
    g.fillStyle = room.bg
    g.fillRect(0, 0, 512, 96)
    // Inlaid peaks leave a fixed centre for the variable length names.
    g.strokeStyle = '#dcb575'
    g.lineWidth = 3
    for (const x of [45, 467]) {
      g.beginPath()
      g.moveTo(x - 29, 62)
      g.lineTo(x - 12, 39)
      g.lineTo(x + 5, 62)
      g.moveTo(x - 3, 50)
      g.lineTo(x + 10, 30)
      g.lineTo(x + 30, 62)
      g.stroke()
    }
    g.fillStyle = '#ffefc4'
    g.fillText(door.name.toUpperCase(), 256, 46, 338)
    sign.needsUpdate = true
    if (door.kind !== 'lodge') {
      const shop = door.kind === 'shop'
      const seed = door.building ?? Math.round(Math.abs(outside[0] + outside[1]))
      const team = shop ? [1, 4, 6] : [2, 3, 5, 7]
      const id = team[(seed + (door.area ?? 0)) % team.length]
      if (!staff.has(id)) staff.set(id, person('walk', id))
      room.clerk?.root.removeFromParent()
      room.clerk = staff.get(id)
      room.clerk.root.position.set(shop ? 0.45 : 0.64, 0, 3.28)
      room.scene.add(room.clerk.root)
    }
    return { ...room, p: [0, -2.93], door, outside: [...outside], height }
  }
}

function furnish(kind, art) {
  const shop = kind === 'shop',
    lodge = kind === 'lodge'
  const bg = shop ? '#17474d' : lodge ? '#372438' : '#8d2924'
  const accent = shop ? fir : lodge ? ink : wine
  const scene = new T.Scene()
  const camera = new T.PerspectiveCamera(66, 1, 0.045, 42)
  const light = new T.HemisphereLight(0xddeaff, 0xd89f86, 1.44)
  scene.add(light)
  const sun = new T.DirectionalLight(0xfff1da, 1.7)
  sun.position.set(4, 3, -2.5)
  scene.add(sun)
  const wood = new Craft(5),
    rock = new Craft(20),
    b = new Batch(),
    lamps = new Batch()
  const rng = random(lodge ? 344 : shop ? 263 : 987)
  const boxes = []
  const plane = (m, x, y, z, w, h, yaw = 0, rx = 0) => {
    const obj = mesh(new T.PlaneGeometry(w, h), m, scene, x, y, z)
    obj.rotation.set(rx, yaw, 0, 'YXZ')
    obj.castShadow = false
    return obj
  }
  const { patch, daylight, finish } = interiorShading(scene)
  function obstacle(x, z, w, d, solid = true) {
    boxes.push([x, z, w, d, 0])
    if (solid) {
      patch(x, 0.014, z, w * 0.97, d * 0.94, 0.27, 0.57)
      patch(x - 0.085, 0.014, z, w, d, 0.64, 0.26)
    } else patch(x - 0.08, 0.014, z, w * 0.54, d * 0.54, 0.49, 0.32, 'round')
  }
  function lamp(x, y, z, power, color = 0xffc17c) {
    const source = new T.PointLight(color, power, 8, 2)
    source.position.set(x, y, z)
    scene.add(source)
    return source
  }
  // Continuous tongue-and-groove floor, dovetailed rafters and wainscot.
  wood.age = 0.12
  wood.box(walnut, 0, -0.11, 0, 11, 0.18, 8.2)
  for (let i = 0; i < 44; i++) {
    const x = (i - 21.5) * 0.25
    for (let z = -4; z < 4;) {
      const length = Math.min(4 - z, (z === -4 ? 0.64 : 2.5) + rng() * 2.26)
      wood.box(
        [0xad7549, 0xa96b3d, 0xb67c4c, 0xb07954][i % 4],
        x,
        -0.04,
        z + length / 2,
        0.248,
        0.08,
        length - 0.005,
      )
      z += length
    }
  }
  wood.box(oak, 0, 3.95, 0, 11, 0.13, 8.2)
  for (let x = -5; x <= 5; x += 2) wood.box(walnut, x, 3.7, 0, 0.275, 0.392, 8.17)
  for (let z = -3.84; z <= 3.9; z += 1.92) wood.box(spruce, 0, 3.47, z, 11, 0.285, 0.235)
  for (const s of [-1, 1]) {
    patch(0, 0.006, s * 3.94, 11, 0.32, 0.39, 0.51)
    patch(s * 5.46, 0.006, 0, 0.34, 8, 0.39, 0.51)
    rock.box(cream, 0, 2, s * 4.096, 11, 4, 0.2)
    rock.box(cream, s * 5.596, 2, 0, 0.2, 4, 8.22)
    for (let j = 0; j < 44; j++)
      wood.box(j % 2 ? spruce : 0xa96638, (j - 21.5) * 0.25, 0.54, s * 3.95, 0.246, 1.08, 0.113)
    wood.box(walnut, 0, 1.071, s * 3.908, 11, 0.119, 0.183)
    wood.box(walnut, 0, 0.095, s * 3.89, 11, 0.177, 0.22)
    for (let j = 0; j < 32; j++)
      wood.box(j % 2 ? spruce : 0xb67442, s * 5.445, 0.54, (j - 15.5) * 0.25, 0.113, 1.08, 0.246)
    wood.box(walnut, s * 5.398, 1.071, 0, 0.183, 0.119, 8.1)
    wood.box(walnut, s * 5.398, 0.095, 0, 0.22, 0.177, 8.1)
    for (const z of [-3.82, 0, 3.82]) {
      wood.box(walnut, s * 5.312, 1.94, z, 0.295, 3.88, 0.295)
      wood.box(spruce, s * 4.88, 3.04, z, 0.211, 1.41, 0.212, 0, 0, s * 0.782)
      b.line(iron, s * 5.33, 2.741, z - 0.125, s * 5.33, 2.741, z + 0.125, 0.059)
    }
    wood.box(walnut, s * 2.716, 1.92, 3.875, 0.209, 3.84, 0.259)
  }
  const windows = new T.MeshBasicMaterial({ color: 0xf5faff })
  // The left and right panes each frame part of the local street panorama.
  function glass(x, y, z, w, h, yaw, start, span) {
    const uv = plane(windows, x, y, z, w, h, yaw).geometry.getAttribute('uv')
    for (let i = 0; i < uv.count; i++) uv.setXY(i, start + span * uv.getX(i), 1 - uv.getY(i))
  }
  for (const s of [-1, 1]) {
    for (const z of [-1.94, 1.94]) {
      glass(s * 5.385, 2.14, z, 3.1, 1.88, -s * halfPi, (s < 0 ? 0 : 0.45) + (s * z < 0 ? 0.1 : 0), 0.45)
      for (const t of [-1, 1]) {
        wood.box(walnut, s * 5.333, 2.14, z + 1.539 * t, 0.159, 2.046, 0.118)
        wood.box(walnut, s * 5.333, 2.14 + 0.944 * t, z, 0.159, 0.117, 3.232)
        wood.box(oak, s * 5.325, 2.14, z + 0.49 * t, 0.091, 1.79, 0.069)
      }
      wood.box(oak, s * 5.319, 2.562, z, 0.096, 0.086, 2.99)
      wood.box(spruce, s * 5.252, 1.179, z, 0.397, 0.1, 3.36)
    }
    // Framed ski prints either side of the exit.
    wood.box(walnut, s * 3.21, 2.117, -3.938, 2.78, 1.6, 0.102)
    plane(new T.MeshBasicMaterial({ map: art(s === 1 ? '02' : '04') }), s * 3.21, 2.117, -3.881, 2.66, 1.486)
  }
  wood.box(walnut, 0, 1.316, -3.892, 2.16, 2.685, 0.29)
  for (let i = -3; i <= 3; i++) wood.box(oak, i * 0.252, 1.138, -3.704, 0.246, 2.283, 0.088)
  b.box(iron, 0, 1.52, -3.635, 1.421, 1.268, 0.058)
  glass(0, 1.52, -3.599, 1.33, 1.19, 0, 0.31, 0.38)
  wood.box(walnut, 0, 1.52, -3.578, 0.087, 1.24, 0.069)
  b.line(brass, 0.746, 1.01, -3.556, 0.746, 1.51, -3.556, 0.028)
  plane(label('EXIT', '#174438', '#fff7cc'), 0, 2.49, -3.726, 1.258, 0.227)
  const nameboard = label('', bg)
  patch(0, 2.78, 3.985, 4.74, 1.024, 0.38, 0.49, 'wall')
  for (const x of [-2.04, 2.04]) wood.box(walnut, x, 2.853, 3.813, 0.142, 0.71, 0.364)
  wood.box(walnut, 0, 2.864, 3.574, 4.74, 1.024, 0.202)
  b.box(brass, 0, 2.864, 3.447, 4.546, 0.913, 0.076)
  plane(nameboard, 0, 2.864, 3.406, 4.467, 0.842, Math.PI)

  for (const x of [-3.35, 0, 3.35]) {
    const z = x === 0 ? -0.22 : -1.19
    b.line(iron, x, 2.966, z, x, 3.89, z, 0.021)
    b.line(brass, x, 2.829, z, x, 3.023, z, 0.078)
    b.line(accent, x, 2.608, z, x, 2.923, z, 0.39, 0.093, 28)
    b.line(brass, x, 2.606, z, x, 2.634, z, 0.394, 0.38, 28)
    lamps.ball(0xffe2ae, x, 2.605, z, 0.367, 0.067, 0.367)
    lamp(x, 2.45, z, x === 0 ? 11 : 8)
  }
  const rug = painted(768, 512, (g) => {
    g.fillStyle = bg
    g.fillRect(0, 0, 768, 512)
    g.strokeStyle = '#e7cca5'
    for (const d of [8, 16, 50, 61]) {
      g.lineWidth = d === 50 ? 6 : 3
      g.strokeRect(d, d, 768 - 2 * d, 512 - 2 * d)
    }
    function diamond(x, y, r) {
      g.lineWidth = Math.max(2, r / 8)
      g.beginPath()
      g.moveTo(x - r, y)
      g.lineTo(x, y + r)
      g.lineTo(x + r, y)
      g.lineTo(x, y - r)
      g.closePath()
      g.stroke()
    }
    for (let i = 0; i < 22; i++) for (const y of [32, 480]) diamond(48 + 32 * i, y, 10)
    for (let i = 0; i < 14; i++) for (const x of [32, 736]) diamond(x, 48 + 32 * i, 10)
    for (let j = 0; j < 3; j++)
      for (let i = 0; i < 5; i++) {
        const x = 144 + i * 120,
          y = 136 + j * 120
        diamond(x, y, 52)
        diamond(x, y, 25)
        diamond(x, y, 13)
      }
    const yarn = random(20)
    for (let i = 0; i < 512; i++) {
      g.fillStyle = i % 2 ? '#230e1933' : '#f8e7c51b'
      g.fillRect(0, i, 768, yarn())
    }
  })
  patch(0, 0.005, -0.63, 4.05, 2.72, 0.055, 0.46)
  plane(new T.MeshLambertMaterial({ map: rug }), 0, 0.009, -0.63, 4.064, 2.727, 0, -halfPi)
  let fire, hearth
  function stool(x, z) {
    obstacle(x, z, 0.46, 0.46, false)
    for (const i of [-1, 1])
      for (const j of [-1, 1]) {
        patch(x + i * 0.165, 0.004, z + j * 0.165, 0.057, 0.057, 0.089, 0.8, 'round')
        wood.line(walnut, x + i * 0.165, 0, z + j * 0.165, x + i * 0.133, 0.48, z + j * 0.133, 0.032, 0.027)
      }
    b.add(new T.TorusGeometry(0.204, 0.012, 5, 16).rotateX(halfPi), brass, x, 0.17, z)
    wood.line(oak, x, 0.426, z, x, 0.49, z, 0.229, 0.236, 22)
    b.line(brass, x, 0.48, z, x, 0.494, z, 0.237, 0.237, 22)
    b.line(accent, x, 0.484, z, x, 0.546, z, 0.216, 0.201, 22)
  }
  function cup(x, y, z) {
    patch(x, y + 0.002, z, 0.188, 0.188, 0.054, 0.59, 'round')
    b.line(cream, x, y, z, x, y + 0.015, z, 0.094, 0.101, 20)
    b.line(cream, x, y + 0.012, z, x, y + 0.117, z, 0.041, 0.061, 20)
    b.line(accent, x, y + 0.091, z, x, y + 0.1, z, 0.057, 0.059, 20)
    b.line(0xd1904c, x, y + 0.116, z, x, y + 0.118, z, 0.055, 0.055, 20)
    b.line(0x5c2b18, x, y + 0.117, z, x, y + 0.119, z, 0.046, 0.046, 20)
    b.add(new T.TorusGeometry(0.034, 0.008, 6, 12), cream, x + 0.059, y + 0.068, z)
  }
  function table(x, z) {
    obstacle(x, z, 1.04, 1.04, false)
    patch(x, 0.014, z, 0.59, 0.59, 0.18, 0.68, 'round')
    b.line(iron, x, lodge ? 0.009 : 0, z, x, 0.061, z, 0.302, 0.27, 20)
    b.line(brass, x, 0.059, z, x, 0.101, z, 0.125, 0.079, 20)
    b.line(iron, x, 0.061, z, x, 0.76, z, 0.057)
    b.line(brass, x, 0.68, z, x, 0.746, z, 0.067, 0.168, 20)
    wood.line(oak, x, 0.736, z, x, 0.826, z, 0.52, 0.515, 36)
    b.line(walnut, x, 0.75, z, x, 0.766, z, 0.521, 0.521, 36)
    cup(x - 0.205, 0.826, z + 0.16)
    cup(x + 0.2, 0.826, z - 0.161)
    patch(x, 0.829, z, 0.145, 0.145, 0.092, 0.62, 'round')
    b.line(accent, x, 0.826, z, x, 1.01, z, 0.074, 0.057)
    b.line(brass, x, 0.986, z, x, 1.014, z, 0.064)
    const flower = new T.IcosahedronGeometry(1)
    for (let i = 0; i < 9; i++) {
      const a = i * 2.4,
        h = 1.231 - i * 0.017
      const u = x + Math.sin(a) * (0.038 + i * 0.014),
        v = z + Math.cos(a) * (0.038 + i * 0.014)
      b.line(fir, x, 0.964, z, u, h, v, 0.008, 0.005, 5)
      b.add(flower, i % 3 === 1 ? 0xffb948 : cream, u, h, v, 0.041, 0.032, 0.04)
      b.add(flower, i % 2 ? 0x559e62 : fir, u, h - 0.058, v, 0.042, 0.06, 0.041)
    }
  }
  const cushion = (color, x, y, z, w, h, d, tilt = 0) => {
    b.add(new RoundedBoxGeometry(w, h, d, 2, 0.089).rotateZ(tilt), color, x, y, z)
  }
  if (lodge) {
    // Deep hearth, stacked split logs and hand-laid stone chimney.
    obstacle(0, 3, 3.87, 1.98)
    rock.box(0x251b18, 0, 1.16, 3.79, 3.34, 2.32, 0.37)
    rock.box(0x584437, 0, 0.087, 3, 3.87, 0.174, 1.98)
    for (let i = -2; i <= 2; i++) {
      rock.box(i % 2 ? 0x84756c : 0x786c64, i * 0.768, 0.237, 3, 0.758, 0.152, 1.969)
      rock.box(0x9d8c76, i * 0.662, 2.086, 3.381, 0.649, 0.367, 0.577)
    }
    wood.box(walnut, 0, 1.795, 3.098, 3.922, 0.237, 0.73)
    for (const s of [-1, 1]) {
      rock.box(0x433731, s * 1.356, 0.99, 3.418, 0.629, 1.375, 0.755)
      for (let i = 0; i < 4; i++)
        rock.box(i % 2 ? 0xab9680 : 0x93806f, s * 1.356, 0.483 + i * 0.341, 3.309, 0.648, 0.327, 0.58)
      wood.box(walnut, s * 1.36, 1.551, 2.94, 0.245, 0.351, 0.189, 0.51)
      b.line(iron, s * 0.84, 0.312, 2.755, s * 0.84, 0.83, 2.755, 0.039)
      b.ball(brass, s * 0.84, 0.848, 2.755, 0.061, 0.061, 0.061)
    }
    b.line(iron, -0.84, 0.472, 2.755, 0.84, 0.472, 2.755, 0.026)
    b.box(0x301c16, 0, 0.336, 3.174, 1.978, 0.062, 0.782)
    for (let i = -3; i <= 3; i++) {
      wood.line(0x341b16, i * 0.244, 0.472, 2.823 + 0.09 * rng(), i * 0.221, 0.484, 3.483, 0.123)
      wood.line(0x48231b, i * 0.244 - 0.124, 0.492, 2.97, i * 0.244 + 0.18, 0.618, 3.245, 0.068)
    }
    // Interleaved tongues rise independently, their tips curled towards the flue.
    fire = [0, 1, 2].map((group) => {
      const blaze = new Batch()
      for (let i = 0; i < 11; i++) {
        const x = (i - 5) * 0.146 + rng() * 0.075 - 0.038
        const z = rng() * 0.123 + group * 0.132
        const h = (0.19 + rng() * 0.393 + group * 0.165) * (1 - 0.39 * Math.abs(x))
        const bend = 0.27 * (rng() - 0.5)
        loft(
          blaze,
          0xffd047,
          [
            [0, 0.063, 0.045, z, 0xff7012, 1, x],
            [h * 0.23, 0.115, 0.088, z, 0xfff398, 1, x + bend * 0.5],
            [h * 0.47, 0.089, 0.068, z + 0.026, 0xffbc26, 1, x + bend * 0.75],
            [h * 0.67, 0.053, 0.054, z + 0.046, 0xff8112, 1, x],
            [h * 0.79, 0.03, 0.036, z + 0.061, 0xff5612, 1, x - bend * 0.5],
            [h, 0.002, 0.002, z + 0.104, 0xed3d14, 1, x - bend * 0.32],
          ],
          7,
        )
        if (i % 2) blaze.ball(0xffad26, x, h + rng() * 0.34, z, 0.006, 0.015, 0.006)
      }
      return mesh(blaze.geom(), glow, scene, 0, 0.545, 2.954)
    })
    hearth = lamp(0, 0.856, 2.776, 6, 0xff752a)
    for (const s of [-1, 1]) {
      const x = 3.6 * s
      obstacle(x, 3.549, 1.846, 0.652)
      wood.box(walnut, x, 1.542, 3.721, 1.846, 3.09, 0.324)
      wood.box(walnut, x, 0.108, 3.554, 1.838, 0.216, 0.587)
      wood.box(walnut, x, 3.163, 3.53, 1.856, 0.092, 0.601)
      for (const edge of [-0.86, 0.86]) wood.box(walnut, x + edge, 1.579, 3.553, 0.097, 3.158, 0.644)
      for (let j = 0; j < 6; j++) {
        const y = 0.244 + j * 0.49
        wood.box(oak, x, y, 3.502, 1.807, 0.087, 0.52)
        for (let k = 0; k < 12; k++) {
          const h = 0.26 + rng() * 0.132
          b.box(
            [wine, ink, oak, fir, cream][Math.floor(rng() * 5)],
            x + (k - 5.5) * 0.13,
            y + h / 2 + 0.0435,
            3.404,
            0.122,
            h,
            0.251,
          )
          b.box(brass, x + (k - 5.5) * 0.13, y + h * 0.69, 3.274, 0.088, 0.029, 0.015)
        }
      }
      obstacle(s * 3.24, -0.17, 1.22, 2.824)
      wood.box(walnut, s * 3.24, 0.06, -0.17, 0.99, 0.12, 2.631)
      cushion(walnut, s * 3.24, 0.209, -0.17, 1.116, 0.344, 2.756)
      cushion(accent, s * 3.731, 0.771, -0.17, 0.248, 0.91, 2.808)
      for (const j of [-1, 1]) {
        cushion(accent, s * 3.24, 0.468, -0.17 + j * 0.61, 1.143, 0.228, 1.222)
        cushion(accent, s * 3.205, 0.68, -0.17 + j * 1.31, 1.14, 0.436, 0.204)
        cushion(j === 1 ? cream : wine, s * 3.45, 0.799, -0.17 + j * 0.91, 0.25, 0.482, 0.454, -s * 0.31)
        patch(s * 3.392, 0.586, -0.17 + j * 0.91, 0.196, 0.405, 0.13, 0.61)
      }
      table(s * 1.707, -0.21)
    }
  } else {
    wood.box(walnut, 0, 1.716, 3.93, 4.68, 1.043, 0.152)
    plane(new T.MeshLambertMaterial({ map: panorama(shop) }), 0, 1.716, 3.847, 4.55, 0.929, Math.PI)
    patch(0, 1.675, 3.984, 4.69, 1.054, 0.134, 0.64, 'wall')
    obstacle(0, 2.51, 4.683, 1.039)
    // The serving area is reserved for the attendant.
    boxes.push([0, 3.477, 4.55, 0.998, 0])
    wood.box(walnut, 0, 0.546, 2.51, 4.546, 1.091, 0.848)
    for (let i = -13; i <= 13; i++)
      wood.box(i % 2 ? oak : spruce, i * 0.167, 0.531, 2.065, 0.159, 0.896, 0.075)
    wood.box(oak, 0, 1.104, 2.51, 4.683, 0.136, 1.039)
    wood.box(walnut, 0, 0.12, 2.5, 4.58, 0.153, 0.988)
    for (const s of [-1, 1]) {
      wood.box(walnut, 2.203 * s, 0.546, 2.04, 0.143, 0.978, 0.155)
      for (const x of [1.48, 1.95]) wood.box(walnut, x * s, 0.567, 2.02, 0.047, 0.86, 0.055)
    }
    b.box(brass, 0, 0.195, 2.002, 4.53, 0.022, 0.038)
    b.box(brass, 0, 1.023, 2.02, 4.621, 0.045, 0.064)
    patch(1.608, 1.175, 2.363, 0.362, 0.286, 0.114, 0.65)
    b.box(iron, 1.608, 1.193, 2.363, 0.362, 0.042, 0.286)
    b.box(iron, 1.608, 1.237, 2.363, 0.113, 0.11, 0.12)
    b.box(iron, 1.608, 1.395, 2.363, 0.512, 0.297, 0.098, 0.16)
    b.box(0x2a5459, 1.608, 1.397, 2.31, 0.462, 0.212, 0.021, 0.16)
    for (let j = 0; j < 3; j++)
      lamps.box(
        j === 2 ? 0x8bdbc2 : 0xf9d291,
        1.645 - j * 0.034,
        1.451 - j * 0.048,
        2.3 - j * 0.008,
        0.288 - j * 0.068,
        0.015,
        0.01,
        0.16,
      )
    wood.box(walnut, 0, 0.601, 2.013, 2.47, 0.584, 0.099)
    b.box(brass, 0, 0.601, 1.96, 2.316, 0.468, 0.029)
    plane(label(shop ? 'DAY PASS   €65' : 'ESPRESSO   €2', bg), 0, 0.601, 1.938, 2.245, 0.414, Math.PI)
    if (shop) {
      const palette = [0xebb14b, 0xd93229, 0x25847d, 0x245474, cream, 0xfb7743]
      const tip = new T.SphereGeometry(1, 16, 6, 0, Math.PI * 2, 0, halfPi)
      for (const side of [-1, 1]) {
        const x = side * 3.812
        obstacle(x, 3.311, 2.312, 0.701)
        wood.box(walnut, x, 0.19, 3.311, 2.312, 0.38, 0.701)
        wood.box(oak, x, 0.38, 3.311, 2.312, 0.095, 0.716)
        for (const edge of [-1, 1]) {
          wood.box(spruce, x + edge * 1.091, 1.061, 3.43, 0.092, 1.395, 0.123)
          b.box(iron, x + edge * 1.091, 0.567, 3.43, 0.105, 0.284, 0.137)
        }
        wood.box(walnut, x, 1.622, 3.325, 2.226, 0.117, 0.155)
        for (let j = 0; j < 6; j++) {
          const u = x + (j - 2.5) * 0.355
          const c = palette[(j + (side > 0 ? 1 : 0)) % 6]
          const h = 1.53 + rng() * 0.33
          patch(u, 0.431, 3.315, 0.282, 0.07, 0.098, 0.62)
          for (const s of [-1, 1]) {
            const X = u + s * 0.071
            if (j % 3 === 0) {
              const blade = new Batch().box(c, 0, 0, 0, 0.116, 0.041, 1.668).bake(scene, X, 1.143, 3.265)
              blade.rotation.x = -halfPi - 0.075
              attachEquipment(blade, 'ski', kitPrint((side > 0 ? 1 : 2) + j))
            } else {
              b.box(c, X, 0.269 + h / 2, 3.265, 0.125, h, 0.047, -0.09)
              b.ball(c, X, 0.274 + h, 3.181, 0.062, 0.094, 0.044)
              b.box(ink, X, h + 0.132, 3.182, 0.126, 0.074, 0.031, -0.09)
              b.box(cream, X, h + 0.073, 3.187, 0.125, 0.021, 0.031, -0.09)
              b.box(ink, X, 0.601, 3.306, 0.126, 0.12, 0.048, -0.09)
            }
            b.box(iron, X, 1.01, 3.222, 0.093, 0.362, 0.089)
            for (const k of [-1, 1]) {
              b.box(ink, X, 1.01 + k * 0.137, 3.158, 0.12, 0.114, 0.097)
              b.box(cream, X, 1.01 + k * 0.124, 3.119, 0.084, 0.063, 0.048)
            }
          }
        }
        obstacle(side * 3.96, -0.537, 1.01, 3.325)
        wood.box(walnut, side * 3.96, 0.218, -0.537, 0.94, 0.436, 3.325)
        wood.box(oak, side * 3.96, 0.443, -0.537, 1.01, 0.082, 3.325)
        wood.box(walnut, side * 3.96, 1.54, -0.537, 0.595, 0.125, 3.122)
        for (const z of [-2.09, 1.016]) wood.box(spruce, side * 3.96, 1.036, z, 0.145, 1.184, 0.131)
        for (const d of [-1, 1]) {
          // d is the binding direction in room space on both racks.
          const X = side * 3.96 + d * 0.319
          for (let j = 0; j < 7; j++) {
            const z = -1.89 + j * 0.453
            const c = palette[(j + 3 + (d > 0 ? 1 : 0)) % 6]
            const h = 1.45 + rng() * 0.21
            patch(X, 0.489, z, 0.066, 0.313, 0.099, 0.62)
            if (j % 3 === 0) {
              const deck = new Batch().box(c, 0, 0, 0, 0.31, 0.047, 1.67).bake(scene, X, 1.185, z)
              deck.rotation.set(-halfPi, -d * halfPi, 0, 'YXZ')
              attachEquipment(
                deck,
                j === 3 ? 'freestyle' : 'snowboard',
                j === 0 ? null : kitPrint(j + (side > 0 ? 0 : 1)),
              )
            } else b.box(c, X, 0.411 + h / 2, z, 0.056, h, 0.302)
            for (const t of [-1, 1]) {
              const y = 0.411 + h / 2 + t * 0.273
              b.box(iron, X + d * 0.036, y, z, 0.06, 0.143, 0.278)
              b.box(ink, X + d * 0.107, y, z + t * 0.114, 0.176, 0.144, 0.043)
              for (const k of [-1, 1]) {
                b.box(iron, X + d * 0.081, y + k * 0.057, z, 0.091, 0.031, 0.224)
                b.box(cream, X + d * 0.118, y, z + k * 0.056, 0.024, 0.16, 0.046)
              }
            }
            if (j % 3) {
              b.add(tip, c, X, 0.411 + h, z, 0.028, 0.161, 0.151)
              b.box(ink, X + d * 0.03, 0.417 + h / 2, z, 0.012, 0.205, 0.302)
              for (let i = 0; i < 3; i++)
                b.box(
                  i === 0 ? ink : cream,
                  X + d * 0.033,
                  h + 0.15 + i * 0.064,
                  z,
                  0.013,
                  i === 0 ? 0.073 : 0.023,
                  0.294,
                  0.331,
                )
            }
          }
        }
      }
      for (let i = 0; i < 4; i++) {
        const x = -1.87 + i * 0.483
        patch(x, 1.175, 2.287, 0.286, 0.316, 0.102, 0.62, 'round')
        b.line(iron, x, 1.172, 2.287, x, 1.274, 2.287, 0.131, 0.123, 16)
        b.ball(palette[i], x, 1.328, 2.287, 0.171, 0.151, 0.184)
        for (const s of [-1, 1]) {
          b.ball(iron, x + 0.124 * s, 1.24, 2.296, 0.043, 0.064, 0.069)
          b.ball(iron, x + 0.061 * s, 1.467, 2.287, 0.011, 0.009, 0.042)
        }
        b.line(iron, x, 1.28, 2.287, x, 1.335, 2.287, 0.176, 0.176, 20)
        b.ball(iron, x, 1.312, 2.143, 0.153, 0.076, 0.077)
        b.ball(i % 2 ? 0x70bfd5 : 0xe79441, x, 1.313, 2.122, 0.138, 0.058, 0.066)
        b.ball(cream, x + 0.045, 1.342, 2.066, 0.043, 0.006, 0.009)
      }
    } else {
      for (const x of [-3.576, 3.576]) {
        for (const z of [-1.658, 1.248]) {
          table(x, z)
          stool(x - 0.818, z)
          stool(x + 0.818, z)
        }
        obstacle(x, 3.668, 1.648, 0.562)
        wood.box(walnut, x, 1.48, 3.823, 1.627, 2.96, 0.282)
        wood.box(spruce, x, 0.58, 3.683, 1.562, 1.16, 0.504)
        wood.box(oak, x, 2.927, 3.659, 1.693, 0.107, 0.581)
        for (const s of [-1, 1]) {
          wood.box(walnut, x + s * 0.767, 1.445, 3.648, 0.091, 2.89, 0.511)
          wood.box(walnut, x + s * 0.352, 0.597, 3.44, 0.67, 0.998, 0.065)
          b.ball(brass, x + s * 0.097, 0.66, 3.396, 0.032, 0.032, 0.028)
        }
        for (let j = 0; j < 3; j++) {
          const y = 1.177 + 0.558 * j
          wood.box(oak, x, y, 3.616, 1.573, 0.062, 0.44)
          for (let i = -3; i <= 3; i++) {
            const u = x + i * 0.195
            const tint = j === 1 ? 0x562f22 : fir
            const shoulder = y + (j === 1 ? 0.248 : 0.311)
            patch(u, y + 0.034, 3.556, 0.12, 0.12, 0.053, 0.62, 'round')
            b.line(tint, u, y + 0.031, 3.556, u, shoulder, 3.556, 0.066, 0.059)
            b.line(tint, u, shoulder, 3.556, u, shoulder + 0.058, 3.556, 0.061, 0.026)
            b.line(tint, u, shoulder + 0.056, 3.556, u, shoulder + 0.125, 3.556, 0.026)
            b.line(brass, u, shoulder + 0.111, 3.556, u, shoulder + 0.155, 3.556, 0.031)
            b.line(i % 2 ? cream : wine, u, y + 0.08, 3.556, u, y + 0.229, 3.556, 0.068, 0.066)
            b.box(i % 2 ? wine : brass, u, y + 0.162, 3.488, 0.046, 0.046, 0.014, 0, 0, 0.785)
          }
        }
      }
      patch(-0.445, 1.175, 2.354, 1.081, 0.314, 0.069, 0.69)
      wood.box(walnut, -0.445, 1.191, 2.354, 1.081, 0.038, 0.314)
      for (let i = 0; i < 4; i++) cup(-0.82 + i * 0.25, 1.21, 2.354)
      patch(-1.598, 1.175, 2.452, 0.908, 0.744, 0.111, 0.59)
      cushion(wine, -1.598, 1.464, 2.551, 0.947, 0.584, 0.59)
      b.box(iron, -1.598, 1.388, 2.25, 0.801, 0.352, 0.155)
      b.box(iron, -1.598, 1.204, 2.203, 0.895, 0.064, 0.415)
      b.box(brass, -1.598, 1.218, 1.998, 0.89, 0.022, 0.027)
      b.box(wine, -1.598, 1.631, 2.293, 0.911, 0.179, 0.419)
      b.line(brass, -1.598, 1.635, 2.095, -1.598, 1.635, 2.054, 0.075, 0.075, 18)
      b.line(cream, -1.598, 1.635, 2.054, -1.598, 1.635, 2.049, 0.057, 0.057, 18)
      b.line(iron, -1.598, 1.615, 2.044, -1.574, 1.669, 2.044, 0.006)
      for (const s of [-1, 1]) {
        const x = -1.598 + s * 0.204
        b.line(brass, x, 1.552, 2.139, x, 1.424, 2.139, 0.068, 0.046)
        b.line(iron, x, 1.463, 2.139, x + s * 0.179, 1.448, 2.114, 0.022)
        for (let i = -1; i <= 1; i++)
          lamps.ball(i === 1 ? 0x7ce8ac : cream, x + i * 0.057, 1.631, 2.079, 0.015, 0.015, 0.012)
        cup(x, 1.236, 2.103)
      }
    }
  }
  wood.bake(scene, timber, false)
  rock.bake(scene, stone, false)
  b.bake(scene)
  mesh(lamps.geom(), glow, scene)
  finish()
  return { scene, camera, windows, light, sun, daylight, fire, hearth, boxes, nameboard, bg }
}
