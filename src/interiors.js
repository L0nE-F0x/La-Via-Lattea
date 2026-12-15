import { person } from './people.js'
import { attachEquipment } from './equipment.js'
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
  p[1] = clamp(z, -3.58, 3.58)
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
  light.intensity = 1.04 + sun * 0.73
  if (room.clerk) {
    const { root, pose } = room.clerk
    root.rotation.y = Math.PI - clamp(Math.atan2(x - root.position.x, root.position.z - z), -0.85, 0.85)
    pose(0.09 * Math.sin(time * 1.72), 0, 0, 0, 0, 0, time)
  }
  if (fire) {
    const flicker = Math.sin(time * 8.4) * 0.13 + Math.sin(time * 19.2) * 0.084
    fire.scale.y = 1 + flicker
    hearth.intensity = 4.6 + flicker * 5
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
    g.fillStyle = '#ffefc4'
    g.fillText(door.name.toUpperCase(), 256, 46, 475)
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
  const light = new T.HemisphereLight(0xffefe0, 0xd6a087, 1.7)
  scene.add(light)
  const sun = new T.DirectionalLight(0xffedce, 1.25)
  sun.position.set(4, 3, 1)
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
  const penumbra = new T.MeshBasicMaterial({
    transparent: true,
    depthWrite: false,
    map: painted(128, 128, (g) => {
      const fade = g.createRadialGradient(64, 64, 0, 64, 64, 64)
      fade.addColorStop(0, '#160900c9')
      fade.addColorStop(0.62, '#16090080')
      fade.addColorStop(1, '#16090000')
      g.fillStyle = fade
      g.fillRect(0, 0, 128, 128)
    }),
  })
  function obstacle(x, z, w, d) {
    boxes.push([x, z, w, d, 0])
    plane(penumbra, x, 0.019, z, w * 1.53 + 0.54, d * 1.53 + 0.54, 0, -halfPi)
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
  wood.box(walnut, 0, 2.864, 3.574, 4.74, 1.024, 0.202)
  b.box(brass, 0, 2.864, 3.447, 4.546, 0.913, 0.076)
  plane(nameboard, 0, 2.864, 3.406, 4.467, 0.842, Math.PI)

  for (const x of [-3.35, 0, 3.35]) {
    const z = x === 0 ? -0.53 : -1.19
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
  })
  plane(new T.MeshLambertMaterial({ map: rug }), 0, 0.009, -0.63, 4.064, 2.727, 0, -halfPi)
  let fire, hearth
  function stool(x, z) {
    obstacle(x, z, 0.415, 0.415)
    for (const i of [-1, 1])
      for (const j of [-1, 1])
        wood.line(walnut, x + i * 0.165, 0, z + j * 0.165, x + i * 0.133, 0.48, z + j * 0.133, 0.032, 0.027)
    wood.line(oak, x, 0.426, z, x, 0.49, z, 0.229, 0.236, 22)
    b.line(accent, x, 0.484, z, x, 0.546, z, 0.216, 0.201, 22)
  }
  function cup(x, y, z) {
    b.line(cream, x, y, z, x, y + 0.015, z, 0.094, 0.101, 20)
    b.line(cream, x, y + 0.012, z, x, y + 0.117, z, 0.041, 0.061, 20)
    b.line(0x482415, x, y + 0.116, z, x, y + 0.119, z, 0.05, 0.05, 20)
    b.add(new T.TorusGeometry(0.034, 0.008, 6, 12), cream, x + 0.059, y + 0.068, z)
  }
  function table(x, z) {
    obstacle(x, z, 0.975, 0.975)
    b.line(iron, x, 0.01, z, x, 0.061, z, 0.302, 0.27, 20)
    b.line(iron, x, 0.061, z, x, 0.76, z, 0.057)
    wood.line(oak, x, 0.736, z, x, 0.826, z, 0.52, 0.515, 36)
    cup(x - 0.205, 0.826, z + 0.16)
    cup(x + 0.2, 0.826, z - 0.161)
    b.line(accent, x, 0.826, z, x, 1.01, z, 0.074, 0.057)
    b.ball(fir, x, 1.069, z, 0.128, 0.126, 0.116)
    for (let i = 0; i < 6; i++)
      b.ball(i % 2 ? cream : brass, x + 0.09 * Math.sin(i), 1.156, z + 0.08 * Math.cos(i), 0.041, 0.036, 0.04)
  }
  const cushion = (color, x, y, z, w, h, d) => {
    b.add(new RoundedBoxGeometry(w, h, d, 3, 0.089), color, x, y, z)
  }
  if (lodge) {
    // Deep hearth, stacked split logs and hand-laid stone chimney.
    obstacle(0, 3.34, 3.87, 1.37)
    rock.box(0x504239, 0, 1.21, 3.63, 3.34, 2.42, 0.55)
    for (let j = 0; j < 7; j++)
      for (let i = -2; i <= 2; i++) {
        rock.box(j % 2 ? 0xab9680 : 0x9d8c76, i * 0.641, 0.177 + j * 0.335, 3.395, 0.631, 0.321, 0.451)
      }
    b.box(0x24180f, 0, 0.951, 3.065, 2.097, 1.49, 0.26)
    wood.box(walnut, 0, 1.795, 3.098, 3.922, 0.237, 0.73)
    rock.box(0x847468, 0, 0.164, 3.116, 3.864, 0.324, 0.956)
    for (let i = -3; i <= 3; i++) wood.line(walnut, i * 0.225, 0.431, 2.835, i * 0.21, 0.451, 3.394, 0.104)
    const blaze = new Batch()
    for (let i = -7; i <= 7; i++) {
      const h = 0.29 + rng() * 0.46
      const f = i * 0.109
      blaze.ball(0xf83d15, f, h * 0.4, 0, 0.123, h * 0.573, 0.071, 0, 0, Math.sin(i * 2) * 0.21)
      blaze.line(0xff7314, f, h * 0.334, -0.04, f + 0.124 * Math.sin(i), h + 0.062, 0.031, 0.126, 0.006)
      blaze.ball(0xffad20, f, h * 0.314, -0.068, 0.086, h * 0.394, 0.042, 0, 0, 0.21)
      blaze.line(0xffea75, f, 0.007, -0.105, f + 0.069, h * 0.46, -0.107, 0.061, 0.007)
      blaze.ball(0xffac1b, f, h + 0.24 * rng(), 0.131, 0.011, 0.029, 0.015)
    }
    fire = mesh(blaze.geom(), glow, scene, 0, 0.502, 2.891)
    hearth = lamp(0, 0.767, 2.51, 5, 0xff752a)
    for (const s of [-1, 1]) {
      const x = 3.6 * s
      obstacle(x, 3.462, 1.775, 0.716)
      wood.box(walnut, x, 1.542, 3.721, 1.846, 3.09, 0.324)
      for (let j = 0; j < 6; j++) {
        const y = 0.244 + j * 0.49
        wood.box(oak, x, y, 3.502, 1.807, 0.087, 0.52)
        for (let k = 0; k < 12; k++) {
          const h = 0.26 + rng() * 0.153
          b.box(
            [wine, ink, oak, fir, cream][Math.floor(rng() * 5)],
            x + (k - 5.5) * 0.13,
            y + h / 2 + 0.049,
            3.404,
            0.122,
            h,
            0.251,
          )
          b.box(brass, x + (k - 5.5) * 0.13, y + 0.114, 3.274, 0.121, 0.021, 0.015)
        }
      }
      obstacle(s * 3.24, -0.17, 1.17, 2.816)
      cushion(walnut, s * 3.24, 0.209, -0.17, 1.116, 0.344, 2.756)
      cushion(accent, s * 3.24, 0.468, -0.17, 1.143, 0.228, 2.694)
      cushion(accent, s * 3.731, 0.771, -0.17, 0.248, 0.91, 2.808)
      for (const j of [-1, 1]) {
        cushion(accent, s * 3.205, 0.68, -0.17 + j * 1.31, 1.14, 0.436, 0.204)
        cushion(j === 1 ? cream : wine, s * 3.49, 0.827, -0.17 + j * 0.91, 0.25, 0.482, 0.454)
      }
      table(s * 1.79, -0.21)
    }
  } else {
    obstacle(0, 2.51, 4.645, 0.99)
    // The serving area is reserved for the attendant.
    boxes.push([0, 3.477, 4.55, 0.998, 0])
    wood.box(walnut, 0, 0.546, 2.51, 4.546, 1.091, 0.848)
    for (let i = -13; i <= 13; i++)
      wood.box(i % 2 ? oak : spruce, i * 0.167, 0.531, 2.065, 0.159, 0.896, 0.075)
    wood.box(oak, 0, 1.104, 2.51, 4.683, 0.136, 1.039)
    b.box(brass, 0, 1.023, 2.02, 4.621, 0.045, 0.064)
    b.box(iron, 1.608, 1.325, 2.363, 0.512, 0.297, 0.25)
    b.box(0x2a5459, 1.608, 1.34, 2.229, 0.462, 0.212, 0.032)
    plane(label(shop ? 'DAY PASS   €65' : 'ESPRESSO   €2', bg), 0, 0.632, 2.014, 2.245, 0.414, Math.PI)
    if (shop) {
      const palette = [0xebb14b, 0xd93229, 0x25847d, 0x245474, cream, 0xfb7743]
      for (const side of [-1, 1]) {
        const x = side * 3.812
        obstacle(x, 3.31, 2.186, 0.761)
        wood.box(walnut, x, 0.209, 3.311, 2.312, 0.345, 0.655)
        for (let j = 0; j < 6; j++) {
          const u = x + (j - 2.5) * 0.355
          const c = palette[(j + (side > 0 ? 1 : 0)) % 6]
          const h = 1.53 + rng() * 0.33
          for (const s of [-1, 1]) {
            const X = u + s * 0.071
            if (j % 3 === 0) {
              const blade = new Batch().box(c, 0, 0, 0, 0.116, 0.041, 1.668).bake(scene, X, 1.143, 3.265)
              blade.rotation.x = -halfPi - 0.075
              attachEquipment(blade, 'ski')
            } else {
              b.box(c, X, 0.269 + h / 2, 3.265, 0.125, h, 0.047, -0.09)
              b.ball(c, X, 0.274 + h, 3.181, 0.062, 0.094, 0.044)
              b.box(ink, X, h + 0.132, 3.17, 0.126, 0.074, 0.031)
            }
            b.box(iron, X, 1.01, 3.208, 0.126, 0.34, 0.079)
            b.box(cream, X, 1.1, 3.146, 0.094, 0.11, 0.093)
          }
        }
        obstacle(side * 3.959, -0.537, 1.151, 3.421)
        wood.box(walnut, side * 3.959, 0.239, -0.537, 0.899, 0.444, 3.325)
        for (const d of [-1, 1]) {
          const X = side * (3.96 + d * 0.319)
          for (let j = 0; j < 7; j++) {
            const z = -1.89 + j * 0.453
            const c = palette[(j + 3 + (d > 0 ? 1 : 0)) % 6]
            const h = 1.45 + rng() * 0.21
            if (j % 3 === 0) {
              const deck = new Batch().box(c, 0, 0, 0, 0.31, 0.047, 1.67).bake(scene, X, 1.185, z)
              deck.rotation.set(-halfPi, -d * halfPi, 0, 'YXZ')
              attachEquipment(deck, j === 3 ? 'freestyle' : 'snowboard')
            } else b.box(c, X, 0.411 + h / 2, z, 0.056, h, 0.302)
            for (const t of [-1, 1]) {
              if (j % 3) b.ball(c, X, 0.411 + (t === 1 ? h : 0), z, 0.029, 0.161, 0.151)
              b.box(iron, X + d * 0.061, 0.411 + h / 2 + t * 0.273, z, 0.136, 0.197, 0.268)
              b.box(cream, X + d * 0.136, 0.411 + h / 2 + t * 0.273, z, 0.037, 0.083, 0.277)
            }
            if (j % 3) b.box(ink, X + d * 0.03, 0.417 + h / 2, z, 0.012, 0.205, 0.302)
          }
        }
      }
      for (let i = 0; i < 4; i++) {
        const x = -1.87 + i * 0.483
        b.ball(palette[i], x, 1.295, 2.287, 0.171, 0.153, 0.169)
        b.box(iron, x, 1.296, 2.149, 0.286, 0.096, 0.087)
        b.box(0x80d4e2, x, 1.305, 2.094, 0.255, 0.075, 0.027)
      }
    } else {
      for (const x of [-3.576, 3.576]) {
        for (const z of [-1.658, 1.248]) {
          table(x, z)
          stool(x - 0.818, z)
          stool(x + 0.818, z)
        }
        wood.box(walnut, x, 1.991, 3.787, 1.527, 1.916, 0.175)
        for (let j = 0; j < 3; j++) {
          const y = 1.177 + 0.558 * j
          wood.box(oak, x, y, 3.616, 1.573, 0.062, 0.44)
          for (let i = -3; i <= 3; i++) {
            const u = x + i * 0.195
            b.line(fir, u, y + 0.031, 3.556, u, y + 0.334, 3.556, 0.066, 0.059)
            b.line(fir, u, y + 0.334, 3.556, u, y + 0.402, 3.556, 0.061, 0.026)
            b.line(brass, u, y + 0.402, 3.556, u, y + 0.456, 3.556, 0.025)
            b.line(i % 2 ? cream : wine, u, y + 0.08, 3.556, u, y + 0.24, 3.556, 0.068, 0.066)
          }
        }
      }
      for (let i = 0; i < 4; i++) cup(-0.76 + i * 0.288, 1.173, 2.26)
      cushion(wine, -1.598, 1.467, 2.551, 0.947, 0.584, 0.59)
      b.box(iron, -1.598, 1.388, 2.25, 0.801, 0.352, 0.155)
      for (const x of [-1.798, -1.433]) {
        b.line(brass, x, 1.552, 2.144, x, 1.388, 2.144, 0.048)
        cup(x, 1.176, 2.129)
      }
    }
  }
  wood.bake(scene, timber, false)
  rock.bake(scene, stone, false)
  b.bake(scene)
  mesh(lamps.geom(), glow, scene)
  return { scene, camera, windows, light, fire, hearth, boxes, nameboard, bg }
}
