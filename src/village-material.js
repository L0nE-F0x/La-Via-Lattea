import { grainTile, relief } from './surface-detail.js'
import * as T from 'three/webgpu'
import { attribute, mix, texture, vec2, vec3 } from 'three/tsl'
import { finish, glassView, wallUV } from './alpine-surface.js'
import { random } from './geometry.js'
import { grain } from './craft.js'
import { darkness } from './daylight.js'
import { releaseAfterUpload } from './texture-memory.js'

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
    lights = create(1024),
    regions = create(1024)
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
  function pane(row, index) {
    const shop = row === stone || row === hotel,
      tall = row === balcony || row === hotel
    const w = shop ? 164 : 108,
      h = tall ? 174 : 129
    const x = 128 - w / 2,
      y = shop ? 45 : 49
    box('#000', x - 14, y - 13, w + 28, h + 30, regions)
    box('#00ff00', x, y, w, h, regions)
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
      box('#000', x, y, w, h, regions)
    }
    muntin(x, y + h * 0.294, w, 5)
    muntin(x + w * 0.5 - 3, y, 6, h)
    if (shop) for (const u of [0.25, 0.75]) muntin(x + w * u - 1, y, 4, h)
    if (row === shutters || row === wood || row === attic)
      for (const p of [x - 53, x + w + 12]) {
        const tint = row === wood ? '#623926' : row === attic ? '#324c4a' : '#6e3f29'
        box('#51302266', p + 3, y - 1, 45, h + 14)
        box('#000', p, y - 4, 40, h + 9, regions)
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
      for (const ctx of [c, lights, regions]) {
        ctx.save()
        ctx.translate(i * 256, j * 256)
        ctx.beginPath()
        ctx.rect(0, 0, 256, 256)
        ctx.clip()
      }
      box('#ff0000', 0, 0, 256, 256, regions)
      if (j === basement || j === stone) box('#baad9c', 0, 0, 256, 256)
      else if (j === wood || j === attic) box('#9e6843', 0, 0, 256, 256)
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
      regions.restore()
    }
  function apply(tex, ctx) {
    tex.image = ctx.canvas
    tex.needsUpdate = true
  }
  return [c, lights, regions, apply]
}

const facadePaint = new T.Texture(),
  facadeLights = new T.Texture(),
  facadeMasks = new T.Texture()
facadePaint.colorSpace = T.SRGBColorSpace
facadeLights.colorSpace = T.SRGBColorSpace
for (const tex of [facadePaint, facadeLights, facadeMasks]) {
  tex.wrapS = T.RepeatWrapping
  tex.anisotropy = 4
}

let facadePrepared = false
let facadeRepainting = null

function paintFacadeTextures() {
  if (facadeRepainting) return facadeRepainting
  const [c, lights, regions, apply] = facadeMap()
  apply(facadePaint, c)
  apply(facadeLights, lights)
  apply(facadeMasks, regions)
  facadeRepainting = Promise.resolve()
  queueMicrotask(() => {
    facadeRepainting = null
  })
  return facadeRepainting
}

export function prepareVillageFacades() {
  if (facadePrepared) return
  facadePrepared = true
  if (typeof document === 'undefined') return
  for (const tex of [facadePaint, facadeLights, facadeMasks]) {
    releaseAfterUpload(tex, paintFacadeTextures)
  }
  paintFacadeTextures()
}

function walls() {
  const m = new T.MeshStandardNodeMaterial({ side: T.FrontSide })
  const [paint, lights, masks] = [facadePaint, facadeLights, facadeMasks]
  const uv = attribute('facade', 'vec2'),
    tint = attribute('color', 'vec3')
  const present = uv.y.greaterThanEqual(0)
  const mask = present.select(texture(masks, uv).rg, vec2(1, 0))
  const row = uv.y.oneMinus().mul(8).floor()
  const stoneRow = row.equal(stone).or(row.equal(basement))
  const woodRow = row.equal(wood).or(row.equal(attic))
  const cut = attribute('cut', 'vec4')
  const beam = cut.w.greaterThan(0.001)
  const honey = tint.r.greaterThan(tint.b.mul(1.46)).and(tint.g.lessThan(0.36))
  const kind = present.select(
    stoneRow.select(2, woodRow.select(1, 3)),
    honey.select(beam.and(cut.w.lessThan(0.54)).select(0, 1), 3),
  )
  const seed = cut.z.mul(7.44).add(cut.w.mul(19.52)).fract()
  const size = kind.equal(0).select(1.38, kind.equal(2).select(2.42, 2.15))
  const q = beam.select(cut.xy.add(seed), wallUV()).div(size)
  const snow = tint.b.greaterThan(0.78).and(present.not())
  const amount = mask.r.mul(snow.select(0.13, honey.select(0.7, 0.52)))
  const stonework = finish(q, kind, amount)
  // A small, worn arris picks up the sun at the edge of the joinery.
  const delta = cut.zw.sub(cut.xy).min(cut.xy)
  const rim = delta.x
    .min(delta.y)
    .smoothstep(0.001, 0.012)
    .oneMinus()
    .mul(beam.and(honey).select(0.34, 0))
    .mul(q.fwidth().length().smoothstep(0.002, 0.029).oneMinus())
  const weather = texture(grain, wallUV().mul(0.094)).g
  const patina = weather.mul(0.37).add(0.79)
  const albedo = present.select(texture(paint, uv).rgb, vec3(1)).mul(tint)
  const { sky, fresnel } = glassView()
  const lit = texture(lights, uv).rgb
  const glow = present.select(lit, vec3(0)).mul(darkness.mul(1.58).add(0.037))
  const cutGlass = uv.y.equal(-2)
  const panes = cutGlass.select(1, mask.g)
  const lamp = uv.y.equal(-3).or(cutGlass).select(uv.x, 0)
  const bulbs = vec3(1, 0.555, 0.205).mul(lamp).mul(darkness.mul(1.35).add(0.03))
  const woodTone = present
    .not()
    .and(honey)
    .select(vec3(0.78, 0.78, 0.86).mul(seed.mul(0.36).add(0.84)), vec3(1))
  m.colorNode = albedo.mul(stonework.albedo).mul(woodTone).mul(patina.add(rim)).mul(panes.mul(-0.77).add(1))
  m.emissiveNode = glow.add(bulbs).add(sky.mul(panes).mul(fresnel.mul(0.39).add(0.26)))
  m.normalNode = stonework.normal
  m.roughnessNode = mix(stonework.rough, 0.19, panes)
  // Keep glazing smooth, and align the second scale of grain to each cut.
  const timber = kind.lessThan(2)
  const tile = snow.select(grainTile.snow, timber.select(grainTile.timber, grainTile.rock))
  const grainUV = q.mul(timber.select(vec2(1.46, 2.65), vec2(1.37)))
  const depth = snow.select(0.76, timber.select(0.74, stoneRow.select(0.87, 0.36)))
  return relief(m, grainUV, tile, depth.mul(mask.r).mul(panes.oneMinus()))
}
export const lodgeMaterial = walls()
