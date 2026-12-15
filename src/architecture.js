import * as T from 'three/webgpu'
import { Batch, V, mesh, random, group, label } from './geometry.js'
import { person } from './people.js'
import { texture, positionLocal, vec2, attribute } from 'three/tsl'
// Split boards into long fibres, growth rings and worn patches at metre scale.
// Sample local space so the same chalet can be rotated onto any hillside.
function timberMaterial() {
  const grain = new T.TextureLoader().load('./grain.png')
  grain.wrapS = grain.wrapT = T.RepeatWrapping
  const p = positionLocal
  const board = vec2(p.x, p.y.add(p.z))
  const mottling = texture(grain, board.div(4.4))
  const fibres = texture(grain, board.mul(vec2(0.085, 1.34)).add(mottling.b.mul(0.026)))
  const rings = board.y.mul(164).add(mottling.b.mul(21)).add(fibres.r.mul(1.5)).sin()
  const light = fibres.r
    .mul(0.56)
    .add(fibres.g.mul(0.51))
    .add(mottling.g.mul(0.46))
    .add(rings.mul(0.073))
    .add(0.22)
  const mat = new T.MeshLambertNodeMaterial({ side: T.DoubleSide })
  mat.colorNode = attribute('color', 'vec3').mul(light)
  return mat
}
const lumber = timberMaterial()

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
function facades() {
  const c = document.createElement('canvas')
  c.width = c.height = 512
  const ctx = c.getContext('2d'),
    rng = random(15)
  function rect(x, y, w, h, color) {
    ctx.fillStyle = color
    ctx.fillRect(x, y, w, h)
  }
  rect(0, 0, 512, 512, '#eeeeed')
  for (let a = 0; a < 4; a++)
    for (let j = 0; j < 4; j++) {
      const x = a * 128,
        y = j * 128
      rect(x, y, 128, 19, '#c4b9ab')
      rect(x + 20, y + 17, 89, 85, '#a89780')
      rect(x + 25, y + 20, 79, 85, '#2e3343')
      rect(x + 30, y + 25, 68, 78, rng() < 0.17 ? '#ffc570' : rng() < 0.5 ? '#576776' : '#434953')
      rect(x + 31, y + 26, 65, 23, '#dbe4e938')
      rect(x + 63, y + 23, 5, 74, '#2a2e36')
      rect(x, y + 74, 128, 4, '#464349')
      for (let k = 0; k < 128; k += 10) rect(x + k, y + 77, 4, 28, '#5a4b40')
      rect(x, y + 102, 128, 13, '#645749')
      rect(x, y + 100, 128, 5, '#fff')
      rect(x, y + 115, 128, 15, '#a89b91')
    }
  const t = new T.CanvasTexture(c)
  t.colorSpace = T.SRGBColorSpace
  t.wrapS = t.wrapT = T.RepeatWrapping
  return new T.MeshLambertMaterial({ map: t, vertexColors: true, side: T.DoubleSide })
}
const walls = facades()
export function village() {
  const b = new Batch(),
    uv = [],
    roof = new Batch(),
    cube = new T.BoxGeometry()
  return {
    add(x, z, h, w, d, r, f, i) {
      const floors = f + 2
      b.add(
        cube,
        [0xf9e4cf, 0xe9d9c8, 0xd89765, 0xeedbb7, 0xa9826a, 0xefe5df, 0xb5a190][i % 7],
        x,
        h + 1.55 * (f - 2),
        z,
        w,
        floors * 3.1,
        d,
        new T.Quaternion().setFromAxisAngle(V(0, 1, 0), r),
      )
      for (let j = 0; j < 24; j++)
        uv.push(
          (cube.attributes.uv.getX(j) * Math.max(1, Math.round((j < 8 ? d : w) / 3.65))) / 4,
          (cube.attributes.uv.getY(j) * floors) / 4,
        )
      const y = h + f * 3.1
      roof.box(wood, x, y, z, w + 1, 0.68, d + 1, 0, r)
      if (f >= 5) roof.box(snow, x, y + 0.51, z, w + 1.14, 0.51, d + 1.14, 0, r)
      else
        for (const s of [-1, 1]) {
          const off = d * 0.255 * s
          roof.box(
            snow,
            x + off * Math.sin(r),
            y + 0.44 + d * 0.058,
            z + off * Math.cos(r),
            w + 1.25,
            0.44,
            d * 0.55 + 0.45,
            s * 0.19,
            r,
          )
        }
      roof.box(wood, x + w * 0.14, y + 1, z, 0.91, 2.78, 1, 0, r)
    },
    finish(parent) {
      if (!b.i.length) return
      const g = b.geom()
      g.setAttribute('uv', new T.Float32BufferAttribute(uv, 2))
      mesh(g, walls, parent).castShadow = false
      roof.bake(parent).castShadow = false
    },
  }
}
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
function rack(b, x, z) {
  b.box(wood, x, 0.87, z, 2.5, 0.123, 0.1)
  for (let s of [-1, 1]) b.box(wood, x + 1.12 * s, 0.47, z, 0.124, 1.04, 0.23)
  for (let j = 0; j < 5; j++)
    for (let s of [-1, 1]) {
      const px = x - 1 + j * 0.43 + s * 0.071,
        h = 1.44 + rng() * 0.32,
        c = [0x136fb2, 0xff4f1b, 0x239986, 0xfbb727, 0xa72d2e][j]
      b.box(c, px, h / 2, z + 0.17, 0.114, h, 0.051, -0.18, 0, 0.06)
      b.ball(c, px - 0.04, h - 0.017, z + 0.017, 0.057, 0.081, 0.034)
      b.box(iron, px, 0.6, z + 0.264, 0.104, 0.264, 0.094, -0.18)
      b.box(snow, px - 0.029, h - 0.202, z + 0.077, 0.116, 0.073, 0.031, -0.18)
    }
}
function garland(b, y, z, w) {
  for (let i = 0; i < w * 13; i++) {
    const x = i / 13 - w / 2
    b.ball(i % 2 ? 0x1b4838 : 0x30553a, x, y + rng() * 0.06, z, 0.119, 0.1, 0.084, 0.23, 0, Math.cos(i))
    if (i % 3 === 0) b.ball(i % 6 ? 0xf45723 : 0xffc546, x, y - 0.05, z + 0.066, 0.052, 0.064, 0.056)
  }
}
export function ticketDetails(counter) {
  const b = new Batch()
  for (let j = 0; j < 13; j++) plank(b, 0, 1.02 - j * 0.122, 1.406, 4, 0.114, 0.05, j % 3 ? 0xa26131 : beam)
  for (let s of [-1, 1]) {
    b.box(wood, s * 1.47, 1.55, 1.38, 0.121, 1.76, 0.16)
    b.box(0x2e5076, s * 1.73, 1.59, 1.39, 0.32, 0.99, 0.089)
    b.box(0xf9efe5, s * 1.13, 1.6, 1.4, 0.52, 0.73, 0.047)
    for (let i = 0; i < 6; i++)
      b.box(i % 3 ? 0x1b3652 : 0xe4401b, s * 1.13, 1.87 - i * 0.104, 1.43, 0.42, 0.051, 0.012)
    b.box(0xece7dd, s * 1.71, 1.24, 1.64, 0.4, 0.054, 0.22)
  }
  b.box(0x28282e, 0.53, 1.23, 1.51, 0.31, 0.21, 0.22).box(0x91e0d8, 0.53, 1.256, 1.634, 0.216, 0.117, 0.02)
  garland(b, 1.954, 1.84, 3.95)
  rack(b, -3.74, 0.86)
  for (const s of [-1, 1]) {
    const x = s * 2.56
    b.line(iron, x, -0.86, 2.2, x, 4.51, 2.2, 0.035)
    for (let j = 0; j < 13; j++) {
      const y = j * 0.247
      b.box(
        s === 1 ? 0xff501c : 0x154d7f,
        x + s * 0.295,
        1.31 + y,
        2.2 + 0.054 * Math.cos(j * 0.41),
        0.56,
        0.26,
        0.044,
      )
    }
    for (let j = 0; j < 3; j++)
      b.box(snow, x + s * 0.295, 2.65 + j * 0.34, 2.23, 0.49, 0.18, 0.054, 0, 0, -s * 0.35)
  }
  b.bake(counter).material = lumber
}
export function terrace(hut) {
  const b = new Batch(),
    guests = []
  b.box(wood, 0, -1.95, 0, 14, 3.81, 8)
  for (let j = -16; j <= 16; j++) b.box(j % 3 ? beam : 0x985d34, 0, -0.045, j * 0.241, 14, 0.087, 0.232)
  for (let j = 0; j < 18; j++) plank(b, 0, j * 0.18, -3.49, 12, 0.172, 0.18, j % 3 ? 0x834524 : 0x975a33)
  for (let j = 0; j < 6; j++)
    for (let k = 0; k < 20; k++) {
      const shade = [0x927967, 0x73665c, 0xa58b76, 0x948775][Math.floor(rng() * 4)]
      b.box(shade, k * 0.59 - 5.81 + 0.16 * (j % 2), 0.081 + j * 0.155, -3.34, 0.568, 0.139, 0.24 + rng() * 0.12)
    }

  for (let i = -2; i <= 2; i++) {
    const x = i * 2.46
    b.box(wood, x, 1.81, -3.28, 1.96, 1.96, 0.25)
    mesh(new T.PlaneGeometry(1.71, 1.55), glazing(i), hut, x, 1.866, -3.079).castShadow = false
    for (let j = -1.5; j <= 1.5; j++) {
      b.box(wood, x + j * 0.563, 1.866, -3.035, 0.049, 1.585, 0.081)
      b.box(beam, x, 1.866 + j * 0.511, -3.03, 1.734, 0.044, 0.083)
    }
    for (const s of [-1, 1]) {
      b.box(wood, x + s * 1.004, 1.866, -3.06, 0.202, 1.591, 0.09)
      b.box(iron, x + s * 1.003, 2.41, -3.001, 0.192, 0.053, 0.021)
      b.box(iron, x + s * 1.003, 1.32, -3.001, 0.192, 0.053, 0.021)
    }
    if (i % 2 === 0) {
      for (const s of [-1, 1]) {
        for (let n = 0; n < 5; n++) {
          b.box(
            n % 2 ? 0xce654e : 0xab3426,
            x + s * (0.805 - 0.035 * n),
            1.863,
            -2.968,
            0.042,
            1.46,
            0.045,
            0,
            s * 0.13,
            n * 0.012 * s,
          )
        }
      }
    }
    b.box(wood, x, 0.99, -3.07, 2.26, 0.103, 0.48)
    b.box(snow, x, 1.06, -2.99, 2.16, 0.09, 0.29)
  }
  for (let j = -4; j <= 4; j++) b.box(wood, j * 1.41, 3.14, -2.83, 0.125, 0.183, 1.75)
  garland(b, 2.85, -2.98, 10.8)
  rack(b, -2.12, -2.15)
  rack(b, 2.54, -2.15)
  for (let i = 0; i < 7; i++) b.box(wood, -6.68, 0.4, -3.5 + i * 1.14, 0.176, 1.15, 0.176)
  b.box(wood, -6.68, 0.98, 0, 0.24, 0.16, 7.9).box(snow, -6.68, 1.08, 0, 0.25, 0.09, 7.9)
  for (const x of [-4, 0, 4]) {
    for (let j = -2; j <= 2; j++) {
      const z = j * 0.212
      b.box(j % 2 ? 0xc88a53 : 0xb67441, x, 0.76, z, 2.3, 0.105, 0.207)
      for (let k = 0; k < 24; k++)
        b.box(
          k % 3 ? 0x905024 : 0xe1a569,
          x + rng() * 1.54 - 0.77,
          0.813,
          z + rng() * 0.174 - 0.087,
          0.05 + rng() * 0.55,
          0.001,
          0.003,
        )
    }
    for (const s of [-1, 1]) {
      b.box(beam, x, 0.444, s * 0.854, 2.42, 0.11, 0.39)
      for (const j of [-1, 1])
        b.box(wood, x + j * 0.81, 0.22, s * 0.854, 0.14, 0.47, 0.26).box(
          wood,
          x + j * 0.88,
          0.37,
          s * 0.332,
          0.14,
          0.71,
          0.13,
        )
    }
    if (x) b.line(iron, x, 0.816, 0, x, 0.896, 0, 0.18, 0.23, 28)
    if (x) b.line(iron, x + 0.19, 0.874, 0, x + 0.47, 0.919, 0, 0.028)
    b.line(snow, x - 0.366, 0.815, 0.176, x - 0.366, 0.995, 0.176, 0.067, 0.079, 20)
    b.line(wood, x - 0.366, 0.995, 0.176, x - 0.366, 1, 0.176, 0.068)
    b.add(new T.TorusGeometry(0.055, 0.014, 6, 14), snow, x - 0.44, 0.91, 0.176)
    b.box(0x9f2319, x + 0.75, 0.819, 0.198, 0.34, 0.01, 0.51)
    for (let j = -3; j <= 3; j++) {
      b.box(0xfae8cb, x + 0.75, 0.825, 0.198 + j * 0.07, 0.34, 0.002, 0.019)
      b.box(0xfae8cb, x + 0.75 + j * 0.048, 0.826, 0.198, 0.011, 0.002, 0.51)
    }
    b.line(iron, x + 0.75, 0.835, 0.12, x + 0.75, 0.835, 0.41, 0.012)
    if (x) {
      for (const k of [-1, 1]) {
        const guest = person('seat', x < 0 ? (k < 0 ? 2 : 3) : k < 0 ? 5 : 4)
        guest.root.position.set(x + 0.39 * k, 0, -0.86 * k)
        guest.root.rotation.y = k < 0 ? Math.PI - 0.35 : -0.35
        guests.push(guest)
        hut.add(guest.root)
      }
      b.ball(0xd88f2a, x, 0.91, 0, 0.21, 0.056, 0.21)
    }
  }
  for (let i = 0; i < 39; i++) {
    const x = (rng() - 0.5) * 11
    b.ball(snow, x, 2.925, -2.935, 0.104 + rng() * 0.134, 0.061 + rng() * 0.049, 0.121)
  }
  b.bake(hut).material = lumber
  const pan = new Batch()
    .line(iron, 0, 0.816, 0, 0, 0.896, 0, 0.18, 0.23, 28)
    .line(iron, 0.19, 0.874, 0, 0.47, 0.919, 0, 0.028)
    .bake(hut)
  const food = new Batch()
  for (let j = 0; j < 80; j++) {
    const r = rng() * 0.169
    food.ball(
      [0xffce54, 0xe87b1c, 0x8e3d1a, 0xfbcb64, 0x61832a][j % 5],
      Math.cos(j) * r,
      rng() * 0.034,
      Math.sin(j) * r,
      0.041,
      0.029,
      0.038,
    )
  }
  const dish = food.bake(hut, 0, 0.905, 0)
  const pasta = new Batch(),
    sandwich = new Batch(),
    chocolate = new Batch()
  for (let k = 0; k < 23; k++) {
    pasta.add(
      new T.TorusGeometry(0.07 + rng() * 0.035, 0.007, 4, 16),
      k % 4 === 0 ? 0xba4b16 : 0xffc34c,
      (rng() - 0.5) * 0.117,
      rng() * 0.038,
      (rng() - 0.5) * 0.11,
      1,
      0.96,
      1,
      new T.Quaternion().setFromEuler(new T.Euler(1.49 + rng() * 0.42, 0.3, rng() * 3)),
    )
  }
  for (let k = 0; k < 2; k++) {
    sandwich.box(0xcd7836, 0, 0.036 * k, 0, 0.25, 0.031, 0.202, 0, 0.15)
    sandwich.box(0xffdb7b, 0, 0.036 * k + 0.013, 0, 0.242, 0.012, 0.196, 0, 0.15)
  }
  sandwich.box(0xe18b79, 0, 0.027, 0, 0.251, 0.015, 0.187, 0, 0.1)
  chocolate.line(0x99331c, 0, 0.816, 0, 0, 1.021, 0, 0.084, 0.101, 28)
  chocolate.line(0xfaf4e1, 0, 1.014, 0, 0, 1.031, 0, 0.101, 0.101, 28)
  chocolate.line(wood, 0, 1.031, 0, 0, 1.036, 0, 0.094, 0.094, 28)
  chocolate.add(new T.TorusGeometry(0.078, 0.021, 8, 20), 0x99331c, 0.098, 0.935, 0)
  for (let j = 0; j < 3; j++)
    chocolate.ball(snow, rng() * 0.065 - 0.04, 1.037, rng() * 0.068 - 0.04, 0.021, 0.016, 0.021)
  const dishes = [dish, pasta.bake(hut, 0, 0.905, 0), sandwich.bake(hut, 0, 0.904, 0), chocolate.bake(hut)]
  const steam = new T.InstancedMesh(
    new T.IcosahedronGeometry(0.027, 1),
    new T.MeshBasicMaterial({ color: 0xfff8ed, opacity: 0.051, transparent: true, depthWrite: false }),
    54,
  )
  hut.add(steam)
  const m = new T.Matrix4()
  return (time, bites, item) => {
    guests.forEach((guest, i) =>
      guest.pose(0, time * 2 + i * 18, 0.41, Math.max(0, Math.sin(time * 1.28 + i * 2.37)) ** 4),
    )
    pan.visible = item !== 3
    dishes.forEach((m, i) => {
      m.visible = i === item && bites > 0
      if (i !== 3) m.scale.setScalar(0.22 + 0.26 * bites)
    })
    for (let i = 0; i < 54; i++) {
      const f = (time * 0.68 + i / 54) % 1
      steam.setMatrixAt(
        i,
        m
          .makeScale(1 + f, 1.47, 1 + f)
          .setPosition(
            -0.366 + Math.sin(f * 9) * 0.021 + Math.sin(i) * 0.023,
            1 + f * 0.34,
            0.176 + Math.cos(i) * 0.019,
          ),
      )
    }
    steam.instanceMatrix.needsUpdate = true
  }
}
