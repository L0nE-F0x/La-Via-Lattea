import * as T from 'three/webgpu'
import { Batch, V, mesh, random, group, label, clamp } from './geometry.js'
import { person } from './people.js'
import { Craft } from './craft.js'
export { terrace } from './baita.js'
export { village } from './lodges.js'

function glazing(panel) {
  const c = document.createElement('canvas')
  c.width = 768
  c.height = 640
  const ctx = c.getContext('2d')
  const reflection = ctx.createLinearGradient(0, 0, 0, 640)
  for (const [offset, color] of [
    [0, '#1a2531'],
    [0.37, '#6f879c'],
    [0.57, '#bfbcb7'],
    [0.58, '#3c4453'],
    [1, '#181e26'],
  ])
    reflection.addColorStop(offset, color)
  ctx.fillStyle = reflection
  ctx.fillRect(0, 0, 768, 640)
  ctx.beginPath()
  ctx.moveTo(0, 640)
  for (let i = 0; i <= 768; i += 4)
    ctx.lineTo(i, 257 + 60 * Math.sin(i * 0.009 + panel) + 44 * Math.cos(i * 0.024 + panel * 3) + rng() * 24)
  ctx.lineTo(768, 640)
  ctx.fillStyle = '#1e2733'
  ctx.fill()
  for (let i = 0; i < 70; i++) {
    const x = rng() * 768,
      h = rng() * 200 + 93
    ctx.fillStyle = '#111e26ba'
    ctx.beginPath()
    ctx.moveTo(x, 519 - h)
    ctx.lineTo(x - 26, 519)
    ctx.lineTo(x + 26, 519)
    ctx.fill()
  }
  for (let i = 0; i < 3; i++) {
    if (panel % 2 && i === 2) continue
    const x = i * 246 + 137,
      y = 126 + rng() * 168
    const glow = ctx.createRadialGradient(x, y, 6, x, y, 201)
    glow.addColorStop(0, '#fff7bf')
    glow.addColorStop(0.123, '#ffb543ed')
    glow.addColorStop(1, '#ee621100')
    ctx.fillStyle = glow
    ctx.fillRect(x - 201, y - 201, 402, 402)
    ctx.fillStyle = '#513323'
    ctx.fillRect(x - 3, 0, 6, y - 13)
    ctx.fillRect(x - 23, y - 18, 46, 9)
    for (let j = 0; j < 14; j++) {
      ctx.fillStyle = rng() > 0.5 ? '#703422' : '#826134'
      ctx.fillRect(x + j * 14 - 91, 519 - rng() * 46, 10, 43)
    }
  }
  const map = new T.CanvasTexture(c)
  map.colorSpace = T.SRGBColorSpace
  return new T.MeshBasicMaterial({ map })
}
const wood = 0x543323,
  beam = 0x78492a,
  snow = 0xfffbef,
  iron = 0x252830
const rng = random(87)
function plank(b, x, y, z, w, h, d, col = beam) {
  b.box(col, x, y, z, w, h, d)
  for (let i = 0; i < 6; i++)
    b.box(
      i % 2 ? 0x522e18 : 0xc28448,
      x + rng() * w * 0.5 - w * 0.25,
      y + h * (rng() - 0.5) * 0.85,
      z + d * 0.5,
      w * rng() * 0.46,
      0.002 + rng() * 0.005,
      0.003,
    )
}
export function ticketDetails(counter) {
  const b = new Craft(621),
    trim = new Batch(),
    bulbs = new Batch(),
    rng = random(621)
  const clerk = person('walk', 4)
  clerk.root.position.set(0, 0.095, 0.963)
  counter.add(clerk.root)

  // Deep eaves, exposed rafters and the snow cornice on the gable.
  b.box(wood, 0, 0.02, 0, 4, 2, 2.8).box(wood, 0, 1.82, -1.26, 4, 1.93, 0.25)
  for (let j = 0; j < 7; j++) {
    const y = 2.61 + j * 0.119
    plank(b, 0, y, 1.32, 4.05 - j * 0.55, 0.119, 0.2, j % 2 ? beam : 0x94512b)
    b.box(beam, 0, y, -1.26, 4.05 - j * 0.55, 0.123, 0.24)
  }
  for (const s of [-1, 1]) {
    b.box(wood, 1.92 * s, 1.81, 0, 0.16, 1.89, 2.8)
    for (let j = 0; j < 16; j++) b.box(j % 3 ? beam : 0x965734, 2 * s, 0.49 + j * 0.14, 0, 0.083, 0.132, 2.87)
    b.box(wood, 1.23 * s, 2.99, 0, 2.74, 0.17, 4.01, 0, 0, -s * 0.36)
    b.box(0xa66535, 1.23 * s, 2.99, 2.05, 2.74, 0.17, 0.13, 0, 0, -s * 0.36)
    trim.box(snow, 1.23 * s, 3.19, 0, 2.78, 0.234, 4.24, 0, 0, -s * 0.36)
    for (let i = 0; i < 18; i++) {
      const u = 0.147 * i
      trim.ball(snow, s * u, 3.665 - u * 0.375, 2.082, 0.285, 0.117 + 0.049 * rng(), 0.145, 0, 0, -s * 0.36)
      if (rng() < 0.46)
        trim.line(
          0xc2e0ff,
          s * u,
          3.62 - u * 0.375,
          2.16,
          s * u,
          3.47 - u * 0.375 - rng() * 0.24,
          2.16,
          0.029,
          0.002,
          6,
        )
    }
    for (let j = 0; j < 4; j++) b.box(wood, s * (0.32 + j * 0.62), 3.14 - j * 0.233, 0, 0.145, 0.19, 4.33)
    b.box(beam, s * 1.89, 1.19, 1.436, 0.26, 2.87, 0.26)
    b.box(beam, s * 1.89, 2.36, 1.74, 0.173, 0.87, 0.17, -0.72)
    b.box(wood, s * 1.92, 1.72, -1.34, 0.22, 2.05, 0.22)
    for (const y of [0.58, 1.93, 2.42]) {
      trim.box(iron, s * 1.89, y, 1.436, 0.27, 0.084, 0.27)
      trim.ball(0x9f815d, s * 1.89, y, 1.579, 0.023, 0.023, 0.012)
    }
    // Windows set behind the frame, with snow settled on the projecting sills.
    for (const side of [false, true]) {
      const frame = group(counter, s * (side ? 2.049 : 1.239), 1.65, side ? 0 : 1.319)
      if (side) frame.rotation.y = (s * Math.PI) / 2
      const w = side ? 1.66 : 0.991
      mesh(new T.PlaneGeometry(w, 1.03), glazing(side ? 1 : 2), frame).castShadow = false
      const bars = new Batch()
      for (const k of [-1, 1]) {
        bars.box(wood, (k * w) / 2, 0, 0.032, 0.093, 1.12, 0.11)
        bars.box(wood, 0, k * 0.534, 0.032, w + 0.141, 0.098, 0.145)
      }
      bars.box(beam, 0, 0, 0.035, 0.053, 1.06, 0.07)
      bars.box(beam, 0, 0.148, 0.035, w, 0.056, 0.07)
      bars.box(beam, 0, -0.56, 0.117, w + 0.164, 0.099, 0.321)
      bars.box(snow, 0, -0.479, 0.171, w + 0.089, 0.085, 0.204)
      bars.bake(frame)
    }
    // Iron wall lanterns with luminous glass.
    const x = 1.89 * s
    trim.box(iron, x, 1.731, 1.686, 0.07, 0.094, 0.36)
    trim.line(iron, x, 1.688, 1.816, x, 1.802, 1.816, 0.203, 0.037, 4)
    trim.line(iron, x, 1.37, 1.816, x, 1.427, 1.816, 0.063, 0.153, 4)
    bulbs.box(0xffc465, x, 1.554, 1.816, 0.183, 0.279, 0.183)
    for (const k of [-1, 1]) trim.box(iron, x + 0.092 * k, 1.557, 1.923, 0.016, 0.287, 0.019)
    trim.ball(snow, s * 1.86, -0.062, 1.52, 0.649, 0.247, 0.41)
  }
  for (let i = 0; i < 5; i++)
    plank(b, 0, 0.47 + i * 0.122, 1.404, 3.59, 0.117, 0.054, i % 2 ? 0xba7540 : 0x96512c)
  for (let row = 0; row < 5; row++)
    for (let i = 0; i < 11; i++)
      trim.box(
        [0x988677, 0x786b61, 0x9b9184, 0x71635a][Math.floor(rng() * 4)],
        -1.85 + i * 0.36 + 0.115 * (row % 2),
        0.325 - row * 0.168,
        1.415,
        0.351,
        0.158,
        0.122 + rng() * 0.051,
      )
  b.box(wood, 0, 1.035, 1.355, 3.59, 0.119, 0.76).box(0xb57d50, 0, 1.117, 1.355, 3.59, 0.047, 0.79)
  b.box(wood, 0, 2.399, 1.547, 3.99, 0.635, 0.57)
  trim.box(iron, 0.466, 1.247, 1.467, 0.303, 0.212, 0.221)
  bulbs.box(0x91e0d8, 0.466, 1.262, 1.582, 0.216, 0.117, 0.02)
  trim.line(snow, -0.464, 1.144, 1.501, -0.464, 1.305, 1.501, 0.061, 0.073, 16)
  trim.line(0x713526, -0.464, 1.305, 1.501, -0.464, 1.311, 1.501, 0.063)
  trim.add(new T.TorusGeometry(0.05, 0.012, 6, 12), snow, -0.535, 1.215, 1.501)
  for (let i = -16; i <= 16; i++) {
    const x = i * 0.102
    trim.ball(i % 2 ? 0x1f4833 : 0x356047, x, 2.106 + rng() * 0.05, 1.891, 0.132, 0.085, 0.081)
    if (i % 2 === 0) bulbs.ball(0xffcf66, x, 2.062, 1.964, 0.029, 0.034, 0.029)
  }
  b.bake(counter)
  trim.bake(counter)
  const lights = bulbs.bake(counter)
  lights.material = new T.MeshBasicMaterial({ vertexColors: true })
  lights.castShadow = false

  // Painted enamel insert. The border and mountain mark stay legible at a distance.
  function enamel(fr) {
    const c = document.createElement('canvas')
    c.width = 1024
    c.height = 160
    const ctx = c.getContext('2d')
    const paint = ctx.createLinearGradient(0, 0, 0, 160)
    paint.addColorStop(0, fr ? '#1d5786' : '#b82f18')
    paint.addColorStop(0.6, fr ? '#184468' : '#a51e0f')
    paint.addColorStop(1, fr ? '#0f293e' : '#731916')
    ctx.fillStyle = paint
    ctx.fillRect(0, 0, 1024, 160)
    ctx.strokeStyle = ctx.fillStyle = '#fff3d6'
    ctx.lineWidth = 4
    ctx.strokeRect(10, 10, 1004, 140)
    for (const s of [-1, 1]) {
      ctx.save()
      ctx.translate(512 + s * 372, 74)
      ctx.beginPath()
      ctx.moveTo(-78, 42)
      ctx.lineTo(-16, -39)
      ctx.lineTo(14, 1)
      ctx.lineTo(33, -21)
      ctx.lineTo(80, 42)
      ctx.closePath()
      ctx.fill()
      ctx.restore()
    }
    ctx.font = '700 137px "Barlow Condensed", sans-serif'
    ctx.textAlign = 'center'
    ctx.fillText(fr ? 'FORFAITS' : 'SKIPASS', 512, 128, 526)
    const map = new T.CanvasTexture(c)
    map.colorSpace = T.SRGBColorSpace
    return new T.MeshBasicMaterial({ map })
  }
  const itSign = enamel(false),
    frSign = enamel(true)
  const sign = mesh(new T.PlaneGeometry(3.36, 0.524), itSign, counter, 0, 2.42, 1.836)
  sign.castShadow = false
  const tariff = mesh(
    new T.PlaneGeometry(1.53, 0.291),
    label('DAY PASS   €65', '#162c37', '#ffefc7'),
    counter,
    0,
    0.694,
    1.45,
  )
  tariff.castShadow = false

  const skis = group(counter, -4.67, 0, 0.867),
    gear = new Batch()
  gear.box(beam, 0, 0.866, 0, 2.58, 0.152, 0.171)
  gear.box(snow, 0, 0.963, 0, 2.58, 0.074, 0.174)
  for (const s of [-1, 1]) {
    gear.box(wood, s * 1.19, 0.433, 0, 0.139, 1.17, 0.218)
    gear.ball(snow, s * 1.19, 1.023, 0, 0.128, 0.064, 0.165)
    gear.box(iron, s * 1.19, 0.687, 0, 0.156, 0.087, 0.224)
  }
  // Bindings, steel edges and curved shovels all follow each pair's lean.
  for (const [i, color] of [0x1659a2, 0xec4424, 0x167b79, 0xffbb21, 0xa52531].entries()) {
    const h = [1.73, 1.55, 1.81, 1.41, 1.64][i]
    for (const s of [-1, 1]) {
      const ski = new Batch()
      ski.box(iron, 0, h / 2, 0, 0.111, h, 0.033)
      ski.box(color, 0, h / 2, 0.019, 0.098, h, 0.016)
      ski.box(color, 0, h + 0.05, 0.031, 0.121, 0.141, 0.035, 0.41)
      ski.ball(color, 0, h + 0.116, 0.059, 0.061, 0.057, 0.021, 0.41)
      for (const y of [0.486, 0.783]) {
        ski.box(iron, 0, y, 0.074, 0.097, 0.144, 0.104)
        ski.box(0x8c959e, 0, y, 0.129, 0.064, 0.063, 0.02)
      }
      for (let j = 0; j < 3; j++)
        ski.box(snow, 0, h - 0.145 - 0.049 * j, 0.03, 0.099, 0.027, 0.009, 0, 0, 0.41)
      const lean = (i - 2) * 0.045 + s * 0.031
      gear.add(
        ski.geom(),
        0xffffff,
        (i - 2) * 0.417 + s * 0.079,
        0,
        0.297,
        1,
        1,
        1,
        new T.Quaternion().setFromEuler(new T.Euler(-0.207, 0, -lean)),
      )
    }
  }
  gear.ball(snow, 0, -0.028, 0.25, 1.39, 0.121, 0.395)
  gear.bake(skis)
  const visitors = [person('walk', 1, 'ticket'), person('walk', 2)]
  visitors.forEach(({ root }, i) => {
    counter.add(root)
    root.position.set(4.48 + 1.14 * i, 0, 2.514 + i * 0.631)
    root.rotation.y = i ? -1.935 : 1.016
    root.scale.setScalar(i ? 0.974 : 1)
  })
  // A single terrain-conforming decal for soft contact shadows, including on low quality.
  const shade = document.createElement('canvas')
  shade.width = shade.height = 1024
  const ctx = shade.getContext('2d')
  ctx.translate(512, 512)
  ctx.scale(64, 64)
  function contact(x, z, w, d, alpha) {
    ctx.save()
    ctx.translate(x, z)
    ctx.scale(w, d)
    ctx.globalAlpha = alpha
    const ink = ctx.createRadialGradient(0, 0, 0, 0, 0, 1)
    ink.addColorStop(0, '#091734')
    ink.addColorStop(1, '#09173400')
    ctx.fillStyle = ink
    ctx.fillRect(-1, -1, 2, 2)
    ctx.restore()
  }
  for (let i = -5; i <= 5; i++) contact(i * 0.398, 1.44, 0.83, 0.72, 0.29)
  for (const s of [-1, 1]) contact(s * 1.928, 0, 0.79, 2.43, 0.55)
  contact(skis.position.x, skis.position.z + 0.2, 1.88, 0.72, 0.55)
  for (const { root } of visitors) {
    const { x, z } = root.position
    contact(x, z, 0.66, 0.59, 0.53)
    for (const s of [-1, 1]) contact(x, z + s * 0.108, 0.254, 0.173, 0.57)
  }
  // Compressed powder, shallow boot treads and their raised sunlit edges.
  for (const [start, end] of [
    [-0.5, 3],
    [-0.4, -4.8],
    [0.5, 5.2],
    [1.4, 1.7],
    [-1.3, -1.5],
    [-4, -6],
  ]) {
    const direction = Math.atan2(end - start, 5.6)
    for (let i = 0; i < 17; i++) {
      const side = i % 2 ? 1 : -1
      const z = 1.83 + i * (0.415 + rng() * 0.025)
      const x = start + ((end - start) * (z - 1.83)) / 5.6 + side * 0.13 + rng() * 0.12
      const opacity = (0.11 + rng() * 0.12) * clamp((7.9 - z) / 1.72)
      ctx.save()
      ctx.translate(x, z)
      ctx.rotate(-direction + (rng() - 0.5) * 0.26 + side * 0.092)
      ctx.globalAlpha = opacity
      ctx.fillStyle = '#354766'
      ctx.beginPath()
      ctx.roundRect(-0.07, -0.154, 0.14, 0.31, 0.057)
      ctx.fill()
      ctx.fillStyle = '#33405f'
      ctx.fillRect(-0.055, -0.12, 0.102, 0.24)
      ctx.fillStyle = '#ffffff'
      ctx.fillRect(-0.081, -0.118, 0.022, 0.241)
      ctx.globalAlpha *= 0.36
      for (let k = 0; k < 6; k++) ctx.fillRect(-0.064, -0.11 + k * 0.044, 0.083, 0.018)
      ctx.restore()
    }
  }
  const decal = new T.PlaneGeometry(16, 16, 32, 32).rotateX(-Math.PI / 2)
  const material = new T.MeshBasicMaterial({
    map: new T.CanvasTexture(shade),
    transparent: true,
    depthWrite: false,
  })
  material.map.colorSpace = T.SRGBColorSpace
  mesh(decal, material, counter).castShadow = false
  const obstacles = []
  counter.userData.guests = []
  return {
    obstacles,
    place(fr, ground) {
      sign.material = fr ? frSign : itSign
      obstacles.length = 0
      function settle(obj, width, depth, dz = 0) {
        const { x, z } = obj.position
        obj.position.y = ground(x, z + dz)
        const q = counter.localToWorld(V(x, 0, z + dz))
        obstacles.push([q.x, q.z, width, depth, counter.rotation.y])
      }
      settle(skis, 2.48, 0.5, 0.27)
      const { x, z } = skis.position
      skis.rotation.z = Math.atan((ground(x + 1, z) - ground(x - 1, z)) / 2)
      counter.userData.guests = visitors.map(({ root }, i) => {
        settle(root, 0.4, 0.4)
        const [x, z] = obstacles.at(-1)
        return {
          root,
          pose: visitors[i].pose,
          id: 7 + i,
          name: fr ? ['Luc', 'Élodie'][i] : ['Pietro', 'Gioia'][i],
          contact: [x, z, 0.54],
        }
      })
      const pos = decal.getAttribute('position')
      for (let i = 0; i < pos.count; i++) pos.setY(i, ground(pos.getX(i), pos.getZ(i)) + 0.026)
      pos.needsUpdate = true
    },
    animate(time) {
      clerk.pose(0.14 * Math.sin(time * 1.12), time * 3, 0.094)
      visitors.forEach((visitor, i) =>
        visitor.pose(0.114 * Math.sin(time * 1.67 + i * 2), time * 3 + i * 5, 0.083),
      )
    },
  }
}
