import * as T from 'three/webgpu'
import { cameraPosition, positionWorld, normalWorld, texture, uv, vec3 } from 'three/tsl'
import { mesh, random } from './geometry.js'
import { darkness } from './daylight.js'

// Twelve bays share one canvas. The upper strip is the lit transom above
// the doors. The window frames, awning, rails and snow stay in the building.
function displays() {
  const c = document.createElement('canvas')
  c.width = 1536
  c.height = 1200
  const ink = c.getContext('2d')
  const rng = random(3849)
  const palette = ['#c94120', '#183e47', '#ebb744', '#e8e1cf', '#2f6b91', '#273142', '#b53537']
  const pick = () => palette[Math.floor(rng() * palette.length)]
  const rect = (fill, x, y, w, h, r = 0) => {
    ink.fillStyle = fill
    ink.beginPath()
    ink.roundRect(x, y, w, h, r)
    ink.fill()
  }
  const glow = (x, y, size) => {
    const g = ink.createRadialGradient(x, y, 0, x, y, size)
    g.addColorStop(0, '#ffe8bb')
    g.addColorStop(0.2, '#ffcd7d91')
    g.addColorStop(1, '#f69b4200')
    rect(g, x - size, y - size, 2 * size, 2 * size)
  }
  const plank = (x, y, w, h, col, lean) => {
    ink.save()
    ink.translate(x, y)
    ink.rotate(lean)
    rect('#120e11aa', -w * 0.5 + 5, -h + 3, w, h, w * 0.48)
    rect(col, -w * 0.5, -h, w, h, w * 0.48)
    rect('#ecf1f1aa', -w * 0.5 + 1, -h + 9, 2, h - 14)
    for (let i = 0; i < 3; i++) rect('#fffff7bc', -w * 0.5, -h + 35 + i * 6, w, i ? 2 : 5)
    rect('#1e2732', -w * 0.42, -h * 0.39, w * 0.84, 18, 3)
    rect('#1e2732', -w * 0.42, -h * 0.59, w * 0.84, 18, 3)
    for (const f of [0.39, 0.59]) {
      rect('#a7aeb6', -w * 0.35, -h * f + 8, w * 0.7, 7, 2)
      rect('#151a26', -w * 0.21, -h * f + 12, w * 0.42, 4)
    }
    ink.restore()
  }
  const jacket = (x, y, tint) => {
    ink.save()
    ink.translate(x, y)
    rect('#d09e70', -2, -13, 4, 18)
    rect('#1d1d26', -20, 1, 40, 27, 9)
    for (const s of [-1, 1]) {
      ink.save()
      ink.rotate(-s * 0.17)
      rect('#281d19', s * 36 - 10, 19, 25, 88, 11)
      rect(tint, s * 36 - 12, 12, 24, 90, 11)
      rect('#24232d', s * 36 - 10, 88, 19, 17, 3)
      rect('#fff4d8', s * 36 - 12, 42, 24, 6)
      ink.restore()
    }
    rect(tint, -32, 10, 64, 102, 12)
    rect('#f8e9d4', -32, 36, 64, 7)
    rect('#25192091', -32, 103, 64, 9, 4)
    rect('#221f26', -2, 7, 4, 103)
    for (const i of [-1, 1]) {
      rect('#1e2732', i * 22 - 2, 71, 4, 22)
      rect('#ffcf88a7', i * 22 + 1, 71, 2, 22)
    }
    rect(tint, -21, 0, 42, 16, 7)
    rect('#2d292d', -14, 0, 28, 9, 4)
    ink.restore()
  }
  const rack = (x) => {
    for (let j = 0; j < 3; j++) {
      const y = 137 + j * 57
      rect('#362820', x - 71, y + 6, 142, 7)
      rect('#bc896d', x - 71, y, 142, 6)
      for (const k of [-1, 1]) {
        const u = x + k * 33
        rect('#151827', u - 26, y - 37, 52, 36, [24, 24, 7, 7])
        rect(pick(), u - 26, y - 43, 52, 34, [22, 22, 4, 4])
        rect('#2c2731', u - 26, y - 29, 52, 12)
        rect('#181b27', u - 21, y - 32, 42, 22, 8)
        const lens = ink.createLinearGradient(0, y - 31, 0, y - 12)
        lens.addColorStop(0, '#ffdb83')
        lens.addColorStop(0.64, '#cc5034')
        lens.addColorStop(1, '#602438')
        rect(lens, u - 18, y - 30, 36, 17, 6)
        rect('#fff8e69e', u - 12, y - 29, 18, 2, 1)
      }
    }
  }
  const labels = ['NOLEGGIO SCI', 'SPORT · NEVE', 'SCI & TAVOLE']
  for (let i = 0; i < 12; i++) {
    ink.save()
    ink.translate((i % 3) * 512, Math.floor(i / 3) * 300)
    ink.beginPath()
    ink.rect(0, 0, 512, 300)
    ink.clip()
    const door = i < 3
    rect('#402920', 0, 0, 512, 300)
    for (let x = 0; x < 512; x += 16) rect(rng() > 0.5 ? '#845338' : '#74452c', x, 0, 15, 300)
    for (const y of [95, 146, 192, 235]) {
      for (let x = 0; x < 512; x += 36) {
        const h = 12 + rng() * 10
        rect(pick(), x, y - h, 32, h, 3)
        rect('#ffd89d8f', x + 5, y - h + 3, 14, 2)
      }
      rect('#2d1912', 0, y, 512, 12)
      rect('#ce8e55', 0, y, 512, 4)
    }
    rect('#1b11179e', 0, 0, 512, 300)
    for (let x = 34; x < 512; x += 115) glow(x, 68, 160)
    rect('#291f1f', 0, 241, 512, 59)
    rect('#b38366', 0, 240, 512, 6)
    if (door) {
      rect('#171415a8', 142, 55, 228, 245)
      rect('#d99657', 162, 128, 189, 5)
      rect('#1a1411', 170, 189, 175, 70)
      rect('#b27b46', 168, 186, 182, 7)
      glow(254, 121, 132)
      rect('#38251d', 252, 61, 5, 58)
      rect('#402d26', 229, 108, 53, 18, 5)
      rect('#ffe8bd', 231, 126, 49, 6)
      ink.save()
      ink.translate(256, 189)
      for (let j = 0; j < 6; j++) {
        ink.rotate(Math.PI / 3)
        rect('#f4ede7', -1.5, -27, 3, 27)
        for (const side of [-1, 1]) {
          ink.save()
          ink.translate(0, -12)
          ink.rotate(side * 0.8)
          rect('#f4ede7', -1, -10, 2, 11)
          ink.restore()
        }
      }
      ink.restore()
    }
    for (const s of [-1, 1]) {
      const x = 256 + s * 182
      const col = palette[(i + s + 4) % palette.length]
      if ((i + s + 2) % 4 === 0) rack(x)
      else if ((i + s + 2) % 3 === 0) jacket(x, 101, col)
      else if ((i + s) % 2) {
        plank(x - 22, 276, 39, 196, col, -0.09)
        plank(x + 30, 276, 43, 182, pick(), 0.035)
      } else {
        for (let j = 0; j < 3; j++) {
          const color = pick()
          for (const off of [-9, 9]) plank(x + 44 * (j - 1) + off, 276, 15, 188 + 9 * j, color, -0.055)
        }
      }
    }
    if (!door) {
      if (i % 2) {
        for (let j = 0; j < 3; j++) plank(190 + j * 67, 275, 48, 201, pick(), -0.045)
      } else {
        rect('#b69882', 150, 85, 220, 6)
        jacket(207, 101, palette[i % palette.length])
        jacket(305, 101, palette[(i + 3) % palette.length])
      }
    }
    // Reflected snowfields, firs and seams of light on the plate glass.
    const sky = ink.createLinearGradient(0, 48, 0, 300)
    sky.addColorStop(0, '#90b5dc95')
    sky.addColorStop(0.45, '#cedbf927')
    sky.addColorStop(0.48, '#63769a55')
    sky.addColorStop(0.86, '#a3cae723')
    sky.addColorStop(1, '#252334c4')
    rect(sky, 0, 0, 512, 300)
    for (let j = 0; j < 88; j++) {
      const x = rng() * 512
      const y = 189 + 8 * Math.sin(x * 0.03)
      ink.beginPath()
      ink.moveTo(x - 10, y)
      ink.lineTo(x, y - 18 - rng() * 68)
      ink.lineTo(x + 11, y)
      ink.fillStyle = '#18283326'
      ink.fill()
    }
    ink.save()
    ink.transform(1, 0, -0.45, 1, 0, 0)
    for (const x of [112, 120, 461]) rect('#e6f3ff28', x, 0, x === 112 ? 4 : 22, 300)
    ink.restore()
    rect(['#34291e', '#193939', '#59262a'][i % 3], 0, 0, 512, 58)
    if (door) {
      ink.font = '700 39px "Barlow Condensed", sans-serif'
      ink.textAlign = 'center'
      ink.fillStyle = '#ffe1a0'
      ink.fillText(labels[i], 256, 44, 450)
    } else {
      for (let x = 48; x < 512; x += 138) {
        glow(x, 52, 82)
        rect('#fff1c5', x - 17, 40, 34, 5, 3)
      }
    }
    ink.restore()
  }
  const atlas = new T.CanvasTexture(c)
  atlas.colorSpace = T.SRGBColorSpace
  atlas.anisotropy = 4
  return atlas
}

// One additional draw for all the shop glazing. The Fresnel reflection
// strengthens at grazing angles and recedes when the lights come on.
export function shopfronts() {
  const positions = [],
    indices = [],
    coords = []
  function add(x, y, z, angle, u, w, tile) {
    const k = positions.length / 3,
      a = Math.cos(angle),
      s = Math.sin(angle)
    for (const [i, j] of [
      [0, 0],
      [1, 0],
      [1, 1],
      [0, 1],
    ]) {
      const off = u + (i - 0.5) * w
      positions.push(x + off * a + s * 0.238, y + 0.3 + j * 2.06, z - off * s + a * 0.238)
      coords.push(
        ((tile % 3) + 0.008 + i * 0.984) / 3,
        1 - (Math.floor(tile / 3) + 0.012 + (1 - j) * 0.976) / 4,
      )
    }
    indices.push(k, k + 1, k + 2, k, k + 2, k + 3)
  }
  function finish(scene) {
    const geom = new T.BufferGeometry()
    geom.setAttribute('position', new T.Float32BufferAttribute(positions, 3))
    geom.setAttribute('uv', new T.Float32BufferAttribute(coords, 2))
    geom.setIndex(indices)
    geom.computeVertexNormals()
    const mat = new T.MeshBasicNodeMaterial()
    const eye = cameraPosition.sub(positionWorld).normalize()
    const angle = normalWorld.dot(eye).clamp()
    const reflected = eye.negate().reflect(normalWorld)
    const horizon = reflected.x.mul(17).sin().mul(0.07).add(reflected.z.mul(41).cos().mul(0.04))
    const sky = reflected.y
      .sub(horizon)
      .smoothstep(0.015, 0.095)
      .mul(0.12)
      .add(angle.oneMinus().pow(3))
      .mul(darkness.oneMinus())
    mat.colorNode = texture(displays(), uv())
      .rgb.mul(darkness.mul(0.1).add(0.78))
      .add(vec3(0.17, 0.24, 0.35).mul(sky))
    const windows = mesh(geom, mat, scene)
    windows.castShadow = windows.receiveShadow = false
    return windows
  }
  return { add, finish }
}
