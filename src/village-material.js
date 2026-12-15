import * as T from 'three/webgpu'
import { attribute, positionWorld, texture, vec3 } from 'three/tsl'
import { random } from './geometry.js'
import { grain } from './craft.js'
import { darkness } from './daylight.js'

// Each strip is one storey high and wraps horizontally. The lights use
// the same UVs, so the same rooms are occupied at either drawing distance.
const stone = 0,
  plaster = 1,
  shutters = 2,
  wood = 3,
  hotel = 4,
  balcony = 5,
  attic = 6,
  basement = 7
export const rows = { stone, plaster, shutters, wood, hotel, balcony, attic, basement }

function facadeMap() {
  const create = (size) => {
    const canvas = document.createElement('canvas')
    canvas.width = canvas.height = size
    const c = canvas.getContext('2d')
    c.scale(size / 2048, size / 2048)
    return c
  }
  const c = create(2048),
    lights = create(1024)
  const rng = random(31953)
  function box(color, x, y, w, h, ctx = c) {
    ctx.fillStyle = color
    ctx.fillRect(x, y, w, h)
  }
  function fade(x, y, w, h, stops) {
    const g = c.createLinearGradient(x, y, x, y + h)
    for (const [t, color] of stops) g.addColorStop(t, color)
    box(g, x, y, w, h)
  }
  function masonry() {
    box('#756a5e', 0, 0, 256, 256)
    for (let j = 0; j < 11; j++) {
      const y = 23 * j - 3
      for (let x = -rng() * 48; x < 256;) {
        const w = 23 + Math.floor(rng() * 44)
        c.fillStyle = ['#b5a592', '#968e87', '#b8b3ac', '#c6beac', '#807971', '#aea08e'][
          Math.floor(rng() * 6)
        ]
        c.beginPath()
        c.roundRect(x, y, w - 1.5, 22, 2 + rng() * 4)
        c.fill()
        box('#fff9e04d', x + 3, y + 2, w - 7, 2)
        box('#4a443a56', x + 1, y + 18, w - 3, 4)
        x += w
      }
    }
  }
  function boards() {
    box('#473229', 0, 0, 256, 256)
    for (let j = 0; j < 13; j++) {
      const y = j * 20
      box(['#835331', '#a77248', '#915e3e', '#815135'][Math.floor(rng() * 4)], 0, y, 256, 18)
      for (let n = 0; n < 60; n++)
        box(rng() > 0.5 ? '#ffe9be27' : '#36231b26', rng() * 256 - 50, y + rng() * 19, rng() * 110, 1)
      box('#fadaad8c', 0, y + 17, 256, 1)
    }
  }
  function pane(row, index) {
    const shop = row === stone || row === hotel,
      tall = row === balcony || row === hotel
    const w = shop ? 164 : 108,
      h = tall ? 174 : 129
    const x = 128 - w / 2,
      y = shop ? 45 : 49
    const active = (index * 5 + row * 3) % 8 < (row === stone ? 6 : 4)
    const warm = active && rng() < 0.32
    box('#46362d59', x - 15, y - 13, w + 30, h + 36)
    box('#734932', x - 11, y - 10, w + 22, h + 22)
    box('#dcb88e', x - 8, y - 8, w + 16, h + 15)
    box('#251e1c', x - 6, y - 5, w + 12, h + 11)
    const dark = '#142437',
      gold = '#f7bc70'
    fade(x, y, w, h, [
      [0, warm ? '#5b3121' : dark],
      [0.4, warm ? gold : '#8195a7'],
      [0.61, warm ? '#de8237' : '#abb9be'],
      [1, warm ? '#522f29' : dark],
    ])
    // Mountain reflections, curtains and an occasional hanging lamp.
    c.fillStyle = warm ? '#4324206b' : '#273345d9'
    c.beginPath()
    c.moveTo(x, y + h)
    for (let i = 0; i <= w; i += 4)
      c.lineTo(x + i, y + h * (0.44 + 0.106 * Math.sin(i * 0.1 + index * 4) + rng() * 0.08))
    c.lineTo(x + w, y + h)
    c.fill()
    box('#edf4ff21', x, y + h * 0.62, w, h * 0.091)
    if (active) {
      box(index % 3 ? '#b28453' : '#885e3c', x, y, w, h, lights)
      const u = x + w * (0.22 + rng() * 0.57),
        v = y + h * 0.33
      const light = lights.createRadialGradient(u, v, 0, u, v, w * 0.47)
      light.addColorStop(0, '#fff7bc')
      light.addColorStop(0.18, '#ffbf54')
      light.addColorStop(1, '#da541d00')
      box(light, x, y, w, h, lights)
      box('#211a14', u - 1, y, 2, v - y - 5, lights)
      box('#583522', u - 10, v - 8, 20, 7, lights)
      box('#572c1c', x, y + h - 23, w, 22, lights)
      for (let i = 0; i < 4; i++) box('#512a1c', x + rng() * w, y + h - 20 - rng() * 17, 8, 15, lights)
    }
    if (rng() > 0.21) {
      for (const p of [x, x + w - 23]) {
        for (let k = 0; k < 4; k++) {
          box(k % 2 ? '#bca99488' : '#ddd2c4aa', p + 6 * k, y, 5, h)
          if (active) box(k % 2 ? '#85491a' : '#ffae64', p + 6 * k, y, 5, h, lights)
        }
      }
    }
    const muntin = (x, y, w, h) => {
      box('#34251e', x, y, w, h)
      box('#000', x, y, w, h, lights)
    }
    muntin(x, y + h * 0.294, w, 5)
    muntin(x + w * 0.5 - 3, y, 6, h)
    if (shop) for (const u of [0.25, 0.75]) muntin(x + w * u - 1, y, 4, h)
    if (row === shutters || row === wood || row === attic)
      for (const p of [x - 53, x + w + 12]) {
        const tint = row === wood ? '#623926' : row === attic ? '#324c4a' : '#6e3f29'
        box('#51302266', p + 3, y - 1, 45, h + 14)
        box(tint, p, y - 4, 40, h + 9)
        for (let j = 0; j < h; j += 7) {
          box('#ffe3b64f', p + 5, y + j, 30, 2)
          box('#281b128f', p + 5, y + j + 4, 30, 2)
        }
        for (const k of [y + 19, y + h - 21]) box('#362c28', p, k, 40, 5)
      }
    box('#756253', x - 16, y + h + 7, w + 32, 10)
    if (!tall) box('#edf6fd', x - 16, y + h + 6, w + 32, 5)
    if (row === stone) {
      box('#39281d', x - 19, y - 11, w + 38, 11)
      box('#ede7db', x - 19, y - 14, w + 38, 5)
    }
  }
  for (let j = 0; j < 8; j++)
    for (let i = 0; i < 8; i++) {
      for (const ctx of [c, lights]) {
        ctx.save()
        ctx.translate(i * 256, j * 256)
        ctx.beginPath()
        ctx.rect(0, 0, 256, 256)
        ctx.clip()
      }
      if (j === basement || j === stone) masonry()
      else if (j === wood || j === attic) boards()
      else box('#f6ebdb', 0, 0, 256, 256)
      if (j !== basement) pane(j, i)
      fade(0, 0, 256, 256, [
        [0, '#261c19a8'],
        [0.09, '#462f2148'],
        [0.34, '#45332400'],
        [0.79, '#eac09d00'],
        [1, '#3f2d223f'],
      ])
      c.restore()
      lights.restore()
    }
  function map(ctx, srgb) {
    const tex = new T.CanvasTexture(ctx.canvas)
    if (srgb) tex.colorSpace = T.SRGBColorSpace
    tex.wrapS = T.RepeatWrapping
    tex.anisotropy = 4
    return tex
  }
  return [map(c, true), map(lights, true)]
}

function walls() {
  const m = new T.MeshLambertNodeMaterial({ side: T.DoubleSide })
  const [paint, lights] = facadeMap()
  const uv = attribute('facade', 'vec2')
  const present = uv.y.greaterThanEqual(0)
  const albedo = present.select(texture(paint, uv).rgb, vec3(1))
  const dirt = texture(grain, positionWorld.xz.add(positionWorld.y.mul(0.71)).mul(0.42))
  const wear = dirt.r.mul(0.27).add(dirt.g.mul(0.236)).add(0.741)
  m.colorNode = albedo.mul(attribute('color', 'vec3')).mul(wear)
  m.emissiveNode = present.select(texture(lights, uv).rgb, vec3(0)).mul(darkness.mul(1.38).add(0.032))
  return m
}
export const lodgeMaterial = walls()
