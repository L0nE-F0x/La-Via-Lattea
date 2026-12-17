import * as T from 'three/webgpu'
import { Batch, V, mesh, random, group, label } from './geometry.js'
import { person } from './people.js'
import { rackSki } from './skipass-rack.js'
import { Craft, stone, powder } from './craft.js'
import { officeWindows, furnish, staffWindow } from './skipass-office.js'
import { releaseAfterUpload } from './texture-memory.js'
export { terrace } from './baita.js'
export { village } from './lodges.js'

const wood = 0x543323,
  beam = 0x78492a,
  snow = 0xfffbef,
  iron = 0x252830

export function ticketDetails(counter) {
  const b = new Craft(621),
    masonry = new Craft(225),
    caps = new Batch(),
    trim = new Batch(),
    bulbs = new Batch(),
    rng = random(621)
  const clerk = person('walk', 4)
  const serve = staffWindow(clerk)
  counter.add(clerk.root)

  // Leave the standing area behind the sill open, down to floor level.
  b.box(wood, 0, -0.45, 0, 4, 1.09, 2.8)
  b.box(wood, 0, 0.53, 1.23, 4, 0.98, 0.34)
  b.box(wood, 0, 1.41, -1.26, 4, 2.75, 0.25)
  // Deep eaves, exposed rafters and the snow cornice on the gable.
  for (let j = 0; j < 7; j++) {
    const y = 2.61 + j * 0.119
    b.box(j % 2 ? beam : 0x94512b, 0, y, 1.32, 4.05 - j * 0.55, 0.119, 0.2)
    b.box(beam, 0, y, -1.26, 4.05 - j * 0.55, 0.123, 0.24)
  }
  for (const s of [-1, 1]) {
    // The side windows have full reveals through the logwork.
    const xWall = 1.92 * s
    b.box(wood, xWall, 0.6, 0, 0.16, 1.12, 2.8)
    b.box(wood, xWall, 2.45, 0, 0.16, 0.61, 2.8)
    for (const k of [-1, 1]) b.box(wood, xWall, 1.65, k * 1.11, 0.16, 1, 0.58)
    for (let j = 0; j < 16; j++) {
      const tint = j % 3 ? beam : 0x965734,
        y = 0.49 + j * 0.14
      if (j < 5 || j > 11) b.box(tint, 2 * s, y, 0, 0.083, 0.132, 2.87)
      else for (const k of [-1, 1]) b.box(tint, 2 * s, y, k * 1.13, 0.083, 0.132, 0.61)
    }
    b.box(wood, 1.23 * s, 2.99, 0, 2.74, 0.17, 4.01, 0, 0, -s * 0.36)
    b.box(0xa66535, 1.23 * s, 2.99, 2.05, 2.74, 0.17, 0.13, 0, 0, -s * 0.36)
    caps.box(snow, 1.23 * s, 3.19, 0, 2.78, 0.234, 4.24, 0, 0, -s * 0.36)
    for (let i = 0; i < 18; i++) {
      const u = 0.147 * i
      caps.ball(snow, s * u, 3.665 - u * 0.375, 2.082, 0.285, 0.117 + 0.049 * rng(), 0.145, 0, 0, -s * 0.36)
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
    // Iron wall lanterns with luminous glass.
    const x = 1.89 * s
    trim.box(iron, x, 1.731, 1.686, 0.07, 0.094, 0.36)
    trim.add(new T.CylinderGeometry(0.048, 0.194, 0.112, 4).rotateY(Math.PI / 4), iron, x, 1.75, 1.816)
    trim.add(new T.CylinderGeometry(0.153, 0.063, 0.06, 4).rotateY(Math.PI / 4), iron, x, 1.39, 1.816)
    bulbs.box(0xffc465, x, 1.557, 1.816, 0.183, 0.278, 0.183)
    for (const k of [-1, 1])
      for (const j of [-1, 1]) trim.box(iron, x + 0.092 * k, 1.557, 1.816 + 0.092 * j, 0.019, 0.279, 0.019)
  }
  for (let i = 0; i < 5; i++)
    b.box(i % 2 ? 0xba7540 : 0x96512c, 0, 0.47 + i * 0.122, 1.404, 3.59, 0.117, 0.054)
  for (let row = 0; row < 5; row++)
    for (let i = 0; i < 11; i++)
      masonry.box(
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
  officeWindows(counter, trim)
  furnish(b, trim, bulbs)
  // Spruce tips fan down over the light string below the enamel.
  const bulb = new T.SphereGeometry(1, 8, 6)
  trim.line(0x27342d, -1.72, 2.113, 1.868, 1.72, 2.113, 1.868, 0.035)
  for (let i = -16; i <= 16; i++) {
    const x = i * 0.102
    for (let j = -1; j <= 1; j++)
      trim.line(
        j ? 0x194332 : 0x2f5a41,
        x,
        2.147,
        1.857,
        x + j * 0.091 + rng() * 0.052,
        2.005 + rng() * 0.072,
        1.925 + rng() * 0.054,
        0.051,
        0.006,
        5,
      )
    if (i % 2 === 0) {
      trim.box(iron, x, 2.088, 1.956, 0.031, 0.098, 0.033)
      bulbs.add(bulb, 0xffd676, x, 2.04, 1.956, 0.027, 0.035, 0.027)
    }
  }
  b.bake(counter)
  masonry.bake(counter, stone)
  mesh(caps.geom(), powder, counter)
  trim.bake(counter)
  const lights = bulbs.bake(counter)
  lights.material = new T.MeshBasicMaterial({ vertexColors: true })
  lights.castShadow = false

  // Painted enamel insert. The border and mountain mark stay legible at a distance.
  function enamel(fr) {
    const c = document.createElement('canvas')
    const paint = () => {
      c.width = 1024
      c.height = 160
      const ctx = c.getContext('2d')
      const paintGrad = ctx.createLinearGradient(0, 0, 0, 160)
      paintGrad.addColorStop(0, fr ? '#1d5786' : '#b82f18')
      paintGrad.addColorStop(0.6, fr ? '#184468' : '#a51e0f')
      paintGrad.addColorStop(1, fr ? '#0f293e' : '#731916')
      ctx.fillStyle = paintGrad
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
    }
    paint()
    const map = new T.CanvasTexture(c)
    map.colorSpace = T.SRGBColorSpace
    releaseAfterUpload(map, (tex) => {
      paint()
      tex.needsUpdate = true
    })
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
    gear.line(0xbcb09c, s * 1.19, 0.866, 0.104, s * 1.19, 0.866, 0.125, 0.024, 0.024, 6)
    gear.ball(snow, s * 1.19, 1.023, 0, 0.128, 0.064, 0.165)
    gear.box(iron, s * 1.19, 0.687, 0, 0.156, 0.087, 0.224)
  }
  // Keep the tails on the snow and the shovels clear of adjacent pairs.
  for (const [i, h] of [1.73, 1.55, 1.81, 1.41, 1.64].entries()) {
    for (const s of [-1, 1]) {
      const lean = [-0.042, 0.025, -0.016, 0.041, 0.034][i] + s * 0.016
      gear.add(
        rackSki(i, h, s),
        0xffffff,
        (i - 2) * 0.417 + s * 0.069,
        -0.018,
        0.297,
        1,
        1,
        1,
        new T.Quaternion().setFromEuler(new T.Euler(-0.207, 0, -lean)),
      )
    }
  }
  gear.bake(skis)
  const visitors = [person('walk', 1, 'ticket'), person('walk', 2)]
  visitors.forEach(({ root }, i) => {
    counter.add(root)
    root.position.set(4.48 + 1.14 * i, 0, 2.514 + i * 0.631)
    root.rotation.y = i ? -1.935 : 1.016
    root.scale.setScalar(i ? 0.974 : 1)
  })
  const obstacles = []
  counter.userData.guests = []
  counter.userData.obstacles = obstacles
  return {
    obstacles,
    skis,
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
        const { x: a, z: b } = root.position
        const u = Math.sin(root.rotation.y) * 0.5,
          v = Math.cos(root.rotation.y) * 0.5
        visitors[i].footing = {
          pitch: Math.atan(ground(a - u, b - v) - ground(a + u, b + v)),
          roll: Math.atan(ground(a + v, b - u) - ground(a - v, b + u)),
        }
        const [x, z] = obstacles.at(-1)
        return {
          root,
          pose: visitors[i].pose,
          id: 7 + i,
          name: fr ? ['Luc', 'Élodie'][i] : ['Pietro', 'Gioia'][i],
          contact: [x, z, 0.54],
        }
      })
    },
    animate(time) {
      serve(time)
      visitors.forEach((visitor, i) =>
        visitor.pose(
          0.114 * Math.sin(time * 1.67 + i * 2),
          0,
          0,
          0,
          0,
          0,
          time + i * 2,
          false,
          visitor.footing,
        ),
      )
    },
  }
}
