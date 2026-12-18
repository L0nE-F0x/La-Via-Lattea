import { equipment } from './surface-detail.js'
import * as T from 'three/webgpu'
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js'
import { attribute, materialColor, normalWorldGeometry } from 'three/tsl'
import { Batch, group, mesh, random } from './geometry.js'
import { point } from './routes.js'
import { glassView } from './alpine-surface.js'
import { Craft, powder, sheet, stone } from './craft.js'
import { rubbleWall, wall } from './stonework.js'
import { icicle } from './facade.js'
import { darkness } from './daylight.js'
import { getGLTFLoader, peekModel } from './resort-models.js'
import { alpineKit } from './town-kits.js'

// All machine-floor details are in the cable frame. The four piers are
// fitted to the ground independently, keeping both carrier lanes open.
const larch = 0xba8150,
  pine = 0xcb925e,
  aged = 0x946240,
  oak = 0x70432c,
  end = 0x492f26
const ink = 0x1b2631,
  iron = 0x3e4b57,
  metal = 0x859098,
  silver = 0xc4cbd2,
  snow = 0xf7faff
const signs = new Map()
const MAX_SIGNS = 16
const signColorNode = materialColor.rgb.mul(darkness.mul(-0.22).add(1))
const templates = new Map()
const sides = [-1, 1]
const enamel = equipment('metal', 0.37, 0.23, 0.64, { side: T.FrontSide })
const bulbs = new T.MeshBasicNodeMaterial()
bulbs.colorNode = attribute('color', 'vec3').mul(darkness.mul(1.4).add(1.15))

// A snowline in the reflection at eye level. Looking up through the glazing,
// the roof beams and the lit drive room are visible behind the reflected sky.
function windows() {
  const m = new T.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, side: T.DoubleSide })
  const { sky, ray } = glassView()
  m.colorNode = sky
  const grazing = ray.dot(normalWorldGeometry).abs().oneMinus()
  m.opacityNode = grazing.pow(2).mul(0.47).add(0.36).mul(darkness.mul(-0.46).add(1))
  return m
}
const glass = windows()

function sign(l) {
  const cached = signs.get(l)
  if (cached) {
    // Refresh LRU position so nearby active stations stay resident.
    signs.delete(l)
    signs.set(l, cached)
    return cached.material
  }
  const canvas = document.createElement('canvas')
  canvas.width = 1024
  canvas.height = 172
  const c = canvas.getContext('2d')
  const paint = c.createLinearGradient(0, 0, 0, 172)
  const blue = l.tram || l.type === 'mixed_lift'
  paint.addColorStop(0, blue ? '#143952' : '#701c17')
  paint.addColorStop(0.32, blue ? '#246599' : '#b1271d')
  paint.addColorStop(1, blue ? '#174a78' : '#8e170e')
  c.fillStyle = paint
  c.fillRect(0, 0, 1024, 172)
  c.strokeStyle = '#fff1d3c0'
  c.lineWidth = 2
  c.strokeRect(10, 10, 1004, 152)
  c.fillStyle = '#fff9e6'
  // A small lift pictogram set apart from the name.
  c.save()
  c.translate(37, 29)
  c.strokeStyle = c.fillStyle
  c.lineWidth = 8
  c.lineJoin = 'round'
  c.lineCap = 'round'
  c.beginPath()
  c.moveTo(0, 27)
  c.lineTo(95, 7)
  c.moveTo(48, 18)
  c.lineTo(48, 47)
  if (l.type === 'chair_lift') {
    c.moveTo(9, 80)
    c.lineTo(9, 63)
    c.quadraticCurveTo(9, 47, 26, 47)
    c.lineTo(70, 47)
    c.quadraticCurveTo(87, 47, 87, 63)
    c.lineTo(87, 80)
    c.moveTo(5, 94)
    c.lineTo(91, 94)
  } else {
    c.roundRect(10, 47, 76, 56, 10)
    c.moveTo(10, 81)
    c.lineTo(86, 81)
    c.moveTo(48, 47)
    c.lineTo(48, 81)
  }
  c.stroke()
  c.restore()
  c.fillRect(163, 29, 2, 114)
  c.textAlign = 'center'
  c.textBaseline = 'middle'
  c.font = '700 114px "Barlow Condensed",sans-serif'
  c.fillText(l.name.toUpperCase(), 582, 81, 762)
  const map = new T.CanvasTexture(canvas)
  map.colorSpace = T.SRGBColorSpace
  map.anisotropy = 4
  const material = new T.MeshBasicNodeMaterial({ map })
  material.colorNode = signColorNode
  signs.set(l, { material, map })
  if (signs.size > MAX_SIGNS) {
    const oldest = signs.keys().next().value
    const evicted = signs.get(oldest)
    signs.delete(oldest)
    evicted.map.dispose()
    evicted.material.dispose()
  }
  return material
}

function pier() {
  const masonry = new Craft(1303)
  masonry.box(0x70675e, 0, 0.36, 0, 0.56, 1.96, 0.56)
  for (const s of sides) {
    for (const face of [wall([0, 0, s * 0.28], [s, 0, 0]), wall([s * 0.28, 0, 0], [0, 0, -s])])
      rubbleWall(masonry, face, [-0.28, 0.28], [-0.23, 1.32], { size: 0.283, depth: 0.034 })
  }
  masonry.box(0x81776b, 0, 1.35, 0, 0.665, 0.105, 0.665)
  masonry.box(0xc7baa5, 0, 1.41, 0, 0.621, 0.036, 0.621)
  return masonry
}

function supports(parent, l, node, H, x, y, detail, b) {
  const posts = detail ? new Craft() : b
  for (const s of sides)
    for (const j of sides) {
      const u = s * x,
        z = j * 3.5
      const p = point(point(node.p, node.yaw, z), node.yaw + Math.PI / 2, u)
      const low = H(...p) - node.ground
      posts.box(aged, u, (low + y + 0.83) / 2, z, 0.46, Math.max(0.1, y - low - 0.47), 0.46)
      if (!detail) {
        b.box(0x8f8275, u, low + 0.31, z, 0.6, 2.18, 0.6)
        b.line(aged, u, y - 1.35, z, u - s * 1.46, y + 0.37, z, 0.15, 0.15, 5)
        continue
      }
      if (!templates.has('pier')) {
        const g = pier().geom()
        g.userData.shared = true
        templates.set('pier', g)
      }
      mesh(templates.get('pier'), stone, parent, u, low, z).rotation.y = ((s + j * 2) * Math.PI) / 2
      b.box(ink, u, low + 1.46, z, 0.545, 0.07, 0.545)
      b.box(iron, u, low + 1.61, z, 0.48, 0.27, 0.481)
      for (const t of sides) {
        b.line(
          silver,
          u + t * 0.132,
          low + 1.61,
          z - 0.255,
          u + t * 0.132,
          low + 1.61,
          z + 0.255,
          0.031,
          0.031,
          6,
        )
        b.line(
          silver,
          u - 0.255,
          low + 1.6,
          z + t * 0.13,
          u + 0.255,
          low + 1.6,
          z + t * 0.13,
          0.031,
          0.031,
          6,
        )
      }
    }
  if (detail) posts.bake(parent)
}

function framing(wood, b, lamps, x) {
  for (const s of sides) {
    const u = s * x
    wood.box(aged, u, 0.35, 0, 0.52, 0.85, 10.58)
    wood.box(oak, u, 0.039, 0, 0.59, 0.19, 10.68)
    wood.box(larch, u, 0.728, 0, 0.66, 0.156, 10.69)
    for (const i of [-1, 0, 1]) {
      const c = i * 2.54
      b.box(ink, u + s * 0.275, 0.389, c, 0.043, 0.393, 1.694)
      for (let j = 0; j < 5; j++)
        b.box(iron, u + s * 0.315, 0.249 + j * 0.07, c, 0.06, 0.029, 1.583, 0, 0, -s * 0.38)
    }
    for (const j of sides) {
      const z = j * 3.5
      b.box(iron, u, 0.338, j * 5.051, 0.562, 0.647, 0.118)
      for (const h of [0.212, 0.53])
        b.line(silver, u + s * 0.275, h, j * 5.051, u + s * 0.305, h, j * 5.051, 0.037, 0.037, 6)
      // Through-bolted knee braces with straps against both faces of the post.
      wood.box(larch, u - s * 0.689, -0.51, z, 2.26, 0.327, 0.305, 0, 0, -s * 0.857)
      wood.box(aged, u, -0.51, z - j * 0.789, 0.3, 0.303, 2.39, j * 0.799)
      for (const h of [-1.282, -1.49]) {
        b.box(iron, u, h, z, 0.486, 0.118, 0.491)
        for (const k of sides) {
          b.line(metal, u + k * 0.155, h, z - 0.277, u + k * 0.155, h, z + 0.277, 0.026, 0.026, 6)
          b.line(metal, u - 0.274, h, z + k * 0.155, u + 0.274, h, z + k * 0.155, 0.026, 0.026, 6)
        }
      }
      // Lamp position matches the pooled lights in daylight.js.
      const a = s * (x - 0.45),
        c = j * 3.95
      b.box(iron, u, -0.305, c, 0.162, 0.66, 0.11)
      b.box(iron, (a + u) / 2, -0.334, c, 0.54, 0.07, 0.086)
      b.line(ink, a, -0.445, c, a, -0.327, c, 0.24, 0.116, 12)
      b.line(metal, a, -0.47, c, a, -0.444, c, 0.263, 0.263, 12)
      lamps.line(0xffd385, a, -0.665, c, a, -0.47, c, 0.123, 0.169, 12)
      b.line(ink, a, -0.692, c, a, -0.659, c, 0.15, 0.15, 12)
      for (let k = 0; k < 6; k++) {
        const dx = Math.sin(k * 1.047),
          dz = Math.cos(k * 1.047)
        b.line(
          iron,
          a + dx * 0.139,
          -0.663,
          c + dz * 0.139,
          a + dx * 0.179,
          -0.464,
          c + dz * 0.179,
          0.01,
          0.01,
          5,
        )
      }
    }
  }
}

function driveRoom(wood, b, lamps, panes, x, ridge, slope) {
  const half = x - 0.23
  b.box(iron, 0, 0.616, 0, x * 2, 0.206, 9.09)
  b.box(ink, 0, 0.519, 0, x * 2 - 0.1, 0.062, 8.91)
  // The drive, belt guards and controller cabinets inside the glazed gable.
  b.box(ink, 0, 1.049, 0, 4.7, 0.68, 5.3)
  b.line(iron, 0, 1.367, -2.71, 0, 1.367, 2.71, 0.73, 0.73, 20)
  for (const s of sides) {
    b.line(metal, 0, 1.367, s * 2.69, 0, 1.367, s * 2.74, 0.614, 0.614, 20)
    b.line(iron, 0, 1.367, s * 2.64, 0, 1.367, s * 2.82, 0.37, 0.37, 20)
    b.box(0x814533, s * 1.629, 1.315, 0, 1.01, 0.633, 4.53)
    b.box(iron, s * half, 1.234, 0, 0.201, 0.814, 9.26)
    for (let i = -5; i <= 5; i++) {
      const z = 0.875 * i
      if (s > 0 && Math.abs(i) > 1) b.box(iron, 0, 0.414, z, 2 * x, 0.149, 0.149)
      b.box(iron, s * 3.23, 0.357, z, 0.11, 0.232, 0.716)
      b.box(metal, s * 3.23, 0.258, z, 0.225, 0.041, 0.779)
    }
    b.box(ink, s * (x - 0.65), 0.302, 0, 0.29, 0.416, 8.88)
    for (const j of sides) {
      b.box(iron, s * (x - 0.94), 0.248, j * 2, 0.28, 0.18, 2.34)
      lamps.box(0xffe3a6, s * (x - 0.94), 0.144, j * 2, 0.205, 0.043, 2.27)
    }
    for (const z of [-3.75, 0, 3.75]) {
      wood.box(oak, s * (x - 0.21), 1.56, z, 0.26, 1.7, 0.244)
      wood.box(
        aged,
        s * half * 0.5,
        ridge - 0.68 - half * 0.5 * slope,
        z,
        half * Math.hypot(1, slope),
        0.22,
        0.243,
        0,
        0,
        -s * Math.atan(slope),
      )
    }
    // Horizontal lights behind the panes, set back from the mullions.
    b.box(ink, 0, 1.89, s * 3.64, half * 1.62, 0.116, 0.12)
    for (const j of [-1, 0, 1])
      lamps.box(0xffc064, j * half * 0.51, 1.865, s * 3.72, half * 0.42, 0.068, 0.064)
    wood.box(aged, 0, 0.698, s * 4.597, 2 * x + 0.37, 0.803, 0.378)
    for (let k = 0; k < 5; k++)
      wood.box([oak, aged, larch, aged, pine][k], 0, 0.402 + k * 0.155, s * 4.8, 2 * x + 0.289, 0.146, 0.061)
    b.box(ink, 0, 0.281, s * 4.553, 2 * x + 0.49, 0.116, 0.625)
    b.box(iron, 0, 1.103, s * 4.628, 2 * x + 0.385, 0.083, 0.508)
    const top = (u) => ridge - 0.454 - Math.abs(u) * slope
    sheet(panes, 2, 1, (i, k) => [(i - 1) * half, k ? top((i - 1) * half) : 1.092, s * 4.468], snow)
    for (let i = -5; i <= 5; i++) {
      const u = (half * i) / 5,
        h = top(u) - 1.09
      b.box(ink, u, 1.09 + h * 0.5, s * 4.521, 0.076, h, 0.142)
      b.box(metal, u, 1.09 + h * 0.5, s * 4.594, 0.033, h, 0.026)
    }
    for (const k of [1.58, 2.29, 2.945]) {
      const reach = Math.min(half, (top(0) - k) / slope)
      if (reach > 0.2) b.box(iron, 0, k, s * 4.51, 2 * reach, 0.054, 0.078)
    }
    wood.box(larch, 0, 2.218, s * 4.64, 0.213, 2.396, 0.23)
    for (const j of sides) {
      const u = j * half * 0.733
      const height = top(u) - 1.02
      wood.box(aged, u, 1.06 + height * 0.5, s * 4.64, 0.212, height, 0.235)
      const lift = top(u - j * 0.98) - 1.14
      wood.box(
        larch,
        u - j * 0.49,
        1.14 + lift / 2,
        s * 4.636,
        Math.hypot(lift, 0.98) + 0.08,
        0.155,
        0.203,
        0,
        0,
        -j * Math.atan2(lift, 0.98),
      )
      b.box(iron, u, 1.223, s * 4.648, 0.235, 0.216, 0.266)
      // Fixed louvres at each end, more transparent bays through the middle.
      for (let k = 0; k < 6; k++) {
        const h = top(j * half) - 1.02 + 0.194 * k * slope
        wood.box(k % 2 ? aged : pine, j * (half - k * 0.194), 1.02 + h / 2, s * 4.649, 0.105, h, 0.26)
      }
    }
    sheet(panes, 1, 1, (i, j) => [s * (x + 0.115), i ? top(half) : 0.82, (j - 0.5) * 8.94], snow)
    for (let i = -5; i <= 5; i++) {
      const z = i * 0.89,
        h = top(half) - 0.76
      b.box(iron, s * (x + 0.176), 0.79 + h * 0.5, z, 0.155, h, 0.081)
      if (i % 2 === 0) wood.box(aged, s * (x + 0.274), 0.79 + h * 0.5, z, 0.221, h, 0.162)
    }
    b.box(iron, s * (x + 0.176), 1.22, 0, 0.117, 0.056, 9.019)
    // Steel sign hanger with a dark reveal, caps and bolt heads.
    b.box(ink, 0, 0.782, s * 4.907, 5.511, 1.006, 0.254)
    b.box(0xbcc1bc, 0, 0.782, s * 5.047, 5.412, 0.932, 0.051)
    b.box(iron, 0, 1.31, s * 4.966, 5.608, 0.079, 0.391)
    for (const j of sides) {
      b.box(ink, j * 2.688, 0.782, s * 5.074, 0.042, 0.943, 0.048)
      for (const h of [0.414, 1.155])
        b.line(silver, j * 2.675, h, s * 5.079, j * 2.675, h, s * 5.112, 0.028, 0.028, 6)
    }
    lamps.box(0xffd899, 0, 1.259, s * 5.126, 5.338, 0.036, 0.059)
  }
}

// A continuous cornice, curved across both eaves and the rake edges. The
// windward border hangs just below the flashing with thin icicles on it.
function winterRoof(wood, b, pack, x, ridge, slope) {
  const rng = random(508)
  const reach = x + 1.26,
    angle = Math.atan(slope)
  const narrow = Math.hypot(1, slope)
  const at = (u) => ridge - slope * Math.abs(u)
  wood.box(oak, 0, ridge - 0.499, 0, 0.4, 0.432, 11.94)
  for (const s of sides) {
    b.box(ink, (s * reach) / 2, at(reach / 2), 0, reach * narrow, 0.093, 11.67, 0, 0, -s * angle)
    wood.box(end, (s * reach) / 2, at(reach / 2) - 0.137, 0, reach * narrow, 0.201, 11.582, 0, 0, -s * angle)
    for (let i = 0; i < 21; i++) {
      const u = (reach * (i + 0.5)) / 21
      wood.box(
        i % 3 ? aged : larch,
        s * u,
        at(u) - 0.248,
        0,
        (reach * narrow) / 21 - 0.012,
        0.068,
        11.567,
        0,
        0,
        -s * angle,
      )
    }
    for (let i = -6; i <= 6; i++)
      wood.box(
        aged,
        (s * reach) / 2,
        at(reach / 2) - 0.376,
        0.888 * i,
        reach * narrow - 0.08,
        0.219,
        0.168,
        0,
        0,
        -s * angle,
      )
    for (const j of sides) {
      wood.box(
        aged,
        (s * reach) / 2,
        at(reach / 2) - 0.24,
        j * 5.747,
        reach * narrow,
        0.389,
        0.194,
        0,
        0,
        -s * angle,
      )
      wood.box(
        pine,
        (s * reach) / 2,
        at(reach / 2) - 0.14,
        j * 5.838,
        reach * narrow,
        0.147,
        0.104,
        0,
        0,
        -s * angle,
      )
      wood.box(
        oak,
        (s * reach) / 2,
        at(reach / 2) - 0.377,
        j * 5.851,
        reach * narrow,
        0.064,
        0.046,
        0,
        0,
        -s * angle,
      )
      b.box(
        iron,
        (s * reach) / 2,
        at(reach / 2) - 0.017,
        j * 5.872,
        reach * narrow,
        0.093,
        0.071,
        0,
        0,
        -s * angle,
      )
      for (let i = 0; i < 32; i++)
        if (rng() > 0.61) {
          const u = (reach * (i + rng())) / 32
          icicle(pack, s * u, at(u) - 0.032, j * 5.949, 0.089 + rng() ** 3 * 0.316, 0.011 + rng() * 0.014)
        }
    }
    wood.box(larch, s * x, at(x) - 0.504, 0, 0.375, 0.39, 11.95)
    wood.box(larch, s * x * 0.539, at(x * 0.539) - 0.539, 0, 0.262, 0.265, 11.94)
    wood.box(oak, s * (reach - 0.063), at(reach) - 0.15, 0, 0.116, 0.319, 11.65)
    b.line(
      iron,
      s * (reach + 0.016),
      at(reach) - 0.16,
      -5.799,
      s * (reach + 0.016),
      at(reach) - 0.16,
      5.799,
      0.094,
    )
    for (let k = -5; k <= 5; k++) {
      b.box(ink, s * reach, at(reach) - 0.159, k, 0.27, 0.245, 0.054)
      const u = s * (reach - 0.545)
      b.line(iron, u, at(u) + 0.015, k, u, at(u) + 0.648, k, 0.036, 0.036, 6)
    }
    for (const h of [0.487, 0.645]) {
      const u = s * (reach - 0.545)
      b.line(metal, u, at(u) + h, -5.31, u, at(u) + h, 5.31, 0.032, 0.032, 7)
    }
    for (let i = -43; i < 44; i++)
      if (rng() > 0.64)
        icicle(
          pack,
          s * (reach + 0.075),
          at(reach) - 0.156,
          i * 0.132,
          0.116 + rng() ** 2 * 0.434,
          0.011 + rng() * 0.017,
        )
  }
  const ax = (i, n, width) => {
    const d = Math.min(i, n - i)
    const sign = i < n / 2 ? -1 : 1
    return d < 2 ? sign * (width + [0.105, 0.167][d]) : ((i * 2 - n) / (n - 4)) * width
  }
  sheet(
    pack,
    52,
    46,
    (i, j) => {
      const u = ax(i, 52, reach),
        z = ax(j, 46, 5.831)
      const edge = Math.min(i, j, 52 - i, 46 - j)
      const lip = [-0.062, 0.102, 0.241, 0.303][Math.min(edge, 3)]
      const gust = 0.054 * Math.sin(u * 2.61 - z * 0.74) + 0.03 * Math.cos(u * 0.53 + z * 3.4) + rng() * 0.039
      const drift = 0.119 * Math.sin(z * 1.56 + u * 0.085) ** 2 * Math.sin(u * 0.66) ** 2
      return [u + gust * 0.33, at(u) + lip + gust + drift * Math.min(edge * 0.4, 1), z + gust * 0.3]
    },
    snow,
  )
}

function hall(x) {
  const hall = group()
  const wood = new Craft(74),
    pack = new Craft(9),
    b = new Batch(),
    lamps = new Batch(),
    panes = new Batch()
  const ridge = 3.847,
    slope = 1.469 / x
  framing(wood, b, lamps, x)
  driveRoom(wood, b, lamps, panes, x, ridge, slope)
  winterRoof(wood, b, pack, x, ridge, slope)
  wood.bake(hall)
  pack.bake(hall, powder)
  mesh(b.geom(), enamel, hall)
  mesh(lamps.geom(), bulbs, hall).castShadow = false
  mesh(panes.geom(), glass, hall).castShadow = false
  hall.traverse((m) => {
    if (m.geometry) m.geometry.userData.shared = true
  })
  return hall
}

function bullwheel(radius) {
  const b = new Batch(),
    count = 48
  const ring = (r, y, h, w, tint) => {
    for (let i = 0; i < count; i++) {
      const a = (i / count) * Math.PI * 2
      b.box(tint, Math.sin(a) * r, y, Math.cos(a) * r, r * 2 * Math.tan(Math.PI / count) + 0.01, h, w, 0, a)
    }
  }
  ring(radius - 0.188, 0.027, 0.23, 0.294, ink)
  ring(radius - 0.21, -0.074, 0.077, 0.234, 0xaf492a)
  ring(radius - 0.32, -0.112, 0.041, 0.04, silver)
  b.line(iron, 0, -0.217, 0, 0, 0.297, 0, 0.562, 0.631, 24)
  b.line(0xc75227, 0, -0.246, 0, 0, -0.21, 0, 0.576, 0.576, 24)
  b.line(metal, 0, -0.308, 0, 0, -0.241, 0, 0.245, 0.254, 24)
  for (let i = 0; i < 12; i++) {
    const a = (i * Math.PI) / 6,
      s = Math.sin(a),
      c = Math.cos(a),
      r = radius * 0.545
    b.box(iron, s * r, 0.014, c * r, 0.093, 0.237, radius - 0.72, 0, a)
    b.box(metal, s * r, -0.106, c * r, 0.163, 0.043, radius - 0.72, 0, a)
    // Spoke gussets, bolt heads, and scuffed inspection marks make
    // rotation legible to a rider directly underneath the wheel.
    const outer = radius - 0.431
    b.box(0x697a87, s * outer, -0.136, c * outer, 0.33, 0.051, 0.313, 0, a)
    b.line(silver, s * outer, -0.198, c * outer, s * outer, -0.138, c * outer, 0.049, 0.049, 6)
    if (i % 3 === 0)
      b.box(0xe9dfb6, s * (radius - 0.216), -0.128, c * (radius - 0.216), 0.247, 0.03, 0.164, 0, a)
    b.line(ink, s * 0.462, -0.269, c * 0.462, s * 0.462, -0.238, c * 0.462, 0.042, 0.042, 6)
  }
  const g = b.geom()
  g.userData.shared = true
  return g
}

function distant(b, x, y) {
  const slope = 1.469 / x,
    half = x + 1.26
  b.box(aged, 0, y + 0.749, 0, 2 * x + 0.67, 0.745, 9.48)
  b.box(0x324658, 0, y + 1.659, 0, 2 * x + 0.222, 1.118, 8.98)
  b.box(0x324658, 0, y + 2.439, 0, 1.33 * x, 0.755, 8.98)
  b.box(oak, 0, y + 2.979, 0, 0.765 * x, 0.451, 8.98)
  for (const s of sides) {
    for (const [h, c] of [
      [-0.235, aged],
      [0.17, snow],
    ])
      b.box(
        c,
        (s * half) / 2,
        y + 3.847 + h - (slope * half) / 2,
        0,
        half * Math.hypot(1, slope),
        0.427,
        11.68,
        0,
        0,
        -s * Math.atan(slope),
      )
    b.box(0xa92d19, 0, y + 0.782, s * 4.927, 5.428, 0.967, 0.464)
  }
}

// Positive distance runs out of the station, towards the line. Read the
// actual rope knots here so the guide follows changes of pitch at the lip.
function guideHeight(l, node, z) {
  const dir = node.s ? -1 : 1
  let top = -Infinity
  for (let i = node.s ? l.rope.length - 1 : 0; l.rope[i + dir]; i += dir) {
    const a = l.rope[i],
      b = l.rope[i + dir]
    const start = (a.s - node.s) * dir,
      end = (b.s - node.s) * dir
    // The grip tilts over half a metre either side of a knot. Clear both
    // tangents through that interval, including the offset of the rollers.
    if (start > z + 0.51) break
    if (end < z - 0.51) continue
    const slope = (b.h - a.h) / (end - start)
    const tilt = 0.243 * (Math.hypot(1, slope) - 1)
    top = Math.max(top, a.h - node.h + (z - start) * slope + tilt)
  }
  return top
}

function arc(b, tint, radius, y, dir, width) {
  const key = 'arc' + [radius, dir, width].join('/')
  if (!templates.has(key)) {
    const torus = new T.TorusGeometry(radius, width, 6, radius < 2 ? 20 : 32, Math.PI)
    templates.set(key, torus.rotateX((-dir * Math.PI) / 2))
  }
  b.add(templates.get(key), tint, 0, y)
}

export function returnRope(b, radius, y, dir) {
  arc(b, 0x233146, radius, y, dir, 0.038)
}

function tyre() {
  if (!templates.has('tyre')) {
    const b = new Batch()
    b.line(ink, -0.09, 0, 0, 0.09, 0, 0, 0.222, 0.222, 12)
    b.line(metal, -0.101, 0, 0, 0.101, 0, 0, 0.146, 0.146, 10)
    b.line(iron, -0.114, 0, 0, 0.114, 0, 0, 0.096, 0.096, 8)
    b.line(silver, -0.153, 0, 0, 0.153, 0, 0, 0.048, 0.048, 6)
    templates.set('tyre', b.geom())
  }
  return templates.get('tyre')
}

// Keep the bullwheel on the rope datum. The overhead guide lies just
// above the grip rollers, turning with them around the outside of the rim.
function transfer(b, l, node, y, dir, ceiling) {
  const guide = l.gauge + 0.19
  b.line(metal, 0, y + 0.17, 0, 0, ceiling, 0, 0.295)
  b.line(iron, 0, ceiling - 0.235, 0, 0, ceiling + 0.01, 0, 0.54)
  b.line(silver, 0, ceiling - 0.27, 0, 0, ceiling - 0.226, 0, 0.463)
  arc(b, metal, guide, y + 0.303, dir, 0.047)
  arc(b, iron, guide, y + 0.392, dir, 0.067)
  for (let i = 0; i <= 6; i++) {
    const a = (i * Math.PI) / 6
    const x = guide * Math.cos(a),
      z = -dir * guide * Math.sin(a)
    b.box(iron, x, (y + 0.39 + ceiling) / 2, z, 0.124, ceiling - y - 0.39, 0.152, 0, dir * a)
    b.box(0xd47e26, x, y + 0.414, z, 0.176, 0.108, 0.235, 0, dir * a)
  }

  // Tyres over the outboard release levers. The running surface, axle
  // carriers and rails all bend through the same vertical transition.
  const count = l.citRoc || node.design ? 11 : 8,
    spacing = 0.54
  const heights = Array.from({ length: count + 1 }, (_, i) => y + guideHeight(l, node, i * spacing))
  for (const s of sides) {
    const axle = s * (l.gauge + 0.39),
      beam = s * (l.gauge + 0.55)
    for (let i = 0; i < count; i++) {
      const z = (i + 0.5) * spacing
      const lo = heights[i],
        hi = heights[i + 1]
      const pitch = -dir * Math.atan2(hi - lo, spacing)
      const length = Math.hypot(hi - lo, spacing)
      const center = (lo + hi) / 2
      b.box(metal, s * guide, center + 0.304, dir * z, 0.1, 0.096, length, pitch)
      b.box(iron, beam, center + 0.461, dir * z, 0.096, 0.148, length, pitch)
      b.add(tyre(), 0xffffff, axle, center + 0.46, dir * z)
      if (i % 3 !== 0) continue
      b.box(iron, beam, (center + 0.46 + ceiling) / 2, dir * z, 0.099, ceiling - center - 0.46, 0.139)
      b.box(0xe19432, beam, center + 0.463, dir * z, 0.128, 0.167, 0.221, pitch)
      b.line(silver, beam, center + 0.46, dir * z, beam + s * 0.091, center + 0.46, dir * z, 0.044, 0.044, 6)
      b.box(iron, s * guide, (center + 0.34 + ceiling) / 2, dir * z, 0.084, ceiling - center - 0.34, 0.097)
    }
  }
}

// The terminal at Cit Roc has a curved silver shell and one central
// support. Both ends use the same cable-space model, facing outwards.
let canopy
export async function loadCitRoc() {
  const loader = await getGLTFLoader()
  const { scene } = await loader.loadAsync('./cit-roc.glb')
  const parts = ['Canopy', 'CanopyDistant'].map((name) => scene.getObjectByName(name))
  const shell = equipment('metal', 0.36, 0.26, 0.68)
  for (const part of parts) {
    part.material = shell
    part.geometry.userData.shared = true
    part.castShadow = part.receiveShadow = true
  }
  canopy = parts
}

function column(b, ground, deck) {
  // Keep the protective wrap tight to the central pier between the two
  // aprons. Its top is measured from the loading line on the uphill side.
  const top = deck + 1.39
  const pad = (tint, y, h, width, r) =>
    b.add(new RoundedBoxGeometry(width, h, width + 0.7, 1, r), tint, 0, y, 3.8)
  pad(0xbb3826, (ground + top) / 2, top - ground + 0.12, 0.95, 0.067)
  pad(0x85251d, top + 0.039, 0.086, 0.957, 0.042)
  pad(0xf1e5c8, top - 0.315, 0.087, 0.958, 0.04)
  for (const h of [top - 0.14, top - 0.99]) {
    pad(ink, h, 0.084, 0.961, 0.039)
    for (const s of sides) {
      const z = 3.8 + s * 0.837
      b.box(metal, -0.236, h, z, 0.128, 0.105, 0.021)
      b.box(iron, -0.236, h, z + s * 0.012, 0.088, 0.06, 0.01)
      b.box(silver, -0.236, h, z + s * 0.019, 0.018, 0.078, 0.013)
    }
  }
  b.box(iron, 0, 0.4, 3.8, 0.912, 0.046, 1.631)
  for (const s of sides) {
    b.box(0xc3ccd2, s * 0.444, (top + 0.54) / 2, 3.8, 0.03, 0.54 - top, 1.49)
    for (const z of [3.13, 4.47]) {
      b.box(metal, s * 0.462, (top + 0.47) / 2, z, 0.021, 0.47 - top, 0.051)
      for (const h of [top + 0.26, 0.24]) b.line(iron, s * 0.462, h, z, s * 0.483, h, z, 0.023, 0.023, 6)
    }
    for (const u of [-0.315, 0.315]) {
      b.box(0x922319, u, (ground + top) / 2, 3.8 + s * 0.825, 0.01, top - ground, 0.006)
      b.box(0xda503b, u + 0.01, (ground + top) / 2, 3.8 + s * 0.825, 0.009, top - ground, 0.004)
    }
    // Recessed access panels with a folded edge, louvres and a latch.
    const z = 3.8 + s * 0.804
    b.box(iron, 0, top + 0.796, z, 0.65, 1.143, 0.014)
    b.box(0xb6bec6, 0, top + 0.796, z + s * 0.009, 0.608, 1.105, 0.012)
    b.box(ink, s * 0.217, top + 0.726, z + s * 0.019, 0.057, 0.143, 0.012)
    b.box(metal, s * 0.215, top + 0.746, z + s * 0.027, 0.031, 0.085, 0.017)
    for (let i = 0; i < 5; i++)
      b.box(iron, 0, top + 1.059 + i * 0.041, z + s * 0.018, 0.392, 0.02, 0.02, -s * 0.5)
  }
}

function citRoc(parent, l, node, detail, H, y) {
  const model = group(parent, 0, y, 0)
  model.rotation.y = node.s ? Math.PI : 0
  const b = new Batch()
  const ground = H(...point(node.p, node.yaw, node.s ? -3.8 : 3.8)) - node.h
  b.box(0xb2ada8, 0, (ground + 0.39) / 2, 3.8, 0.87, 1.39 - ground, 1.6)
  b.box(iron, 0, 0.84, 3.8, 1.04, 0.49, 1.94)
  if (canopy) model.add(canopy[detail ? 0 : 1].clone())
  else {
    // Preserve the taper behind the nameplate on an interrupted download.
    const layer = (tint, base, top, low, high) =>
      b.add(new T.CylinderGeometry(top, base, high - low, 24), tint, 0, (low + high) / 2, 2.05, 1, 1, 1.44)
    layer(silver, 4.37, 4.73, 1.04, 1.9)
    layer(0xc8331d, 4.73, 4.75, 1.9, 2.04)
    layer(ink, 4.75, 3.4, 2.04, 3.82)
    layer(snow, 3.4, 3.23, 3.82, 3.96)
  }
  returnRope(b, l.gauge, 0, 1)
  if (!detail) {
    b.bake(model)
    return
  }
  column(b, ground, l.stations[node.s ? 1 : 0].q.y - node.h)
  transfer(b, l, node, 0, 1, 1.055)
  const lamps = new Batch()
  for (const s of sides) {
    b.box(iron, s * 1.22, 0.92, 2.07, 0.18, 0.32, 10.48)
    b.box(metal, s * 1.22, 0.763, 2.07, 0.31, 0.055, 10.5)
    // The light rails follow the narrowing underside of the canopy.
    for (let j = 0; j < 6; j++) {
      const z = j * 1.39 - 1.49
      const rim = 4.23 * Math.sqrt(1 - ((z - 2.05) / 6.28) ** 2)
      const lamp = (rim + 3.08) / 2,
        span = rim - 3.15
      b.box(metal, s * lamp, 0.926, z, span, 0.24, 0.138)
      b.box(ink, s * lamp, 0.789, z, span + 0.05, 0.045, 0.197)
      lamps.box(0xffebbd, s * lamp, 0.76, z, span - 0.08, 0.025, 0.101)
    }
    // A narrow access ladder and roof-edge service rail.
    const z = 2.12 + 0.29 * s
    const rungs = [
      [4.79, 2.02],
      [4.6, 2.65],
      [4.23, 3.32],
      [3.52, 3.96],
      [3.42, 4.21],
    ]
    for (let i = 1; i < rungs.length; i++) {
      const [x, h] = rungs[i - 1],
        [u, v] = rungs[i]
      b.line(silver, x, h, z, u, v, z, 0.027)
      if (s === 1)
        for (const t of [0, 0.5])
          b.line(
            silver,
            x + (u - x) * t,
            h + (v - h) * t,
            1.83,
            x + (u - x) * t,
            h + (v - h) * t,
            2.41,
            0.022,
          )
    }
    b.line(metal, s * 2.72, 4.28, -0.41, s * 2.72, 4.28, 4.49, 0.024)
    for (let j = 0; j <= 4; j++)
      b.line(metal, s * 2.72, 3.9, j * 1.225 - 0.41, s * 2.72, 4.28, j * 1.225 - 0.41, 0.022)
  }
  // Taper the plate with the sloping skirt. The canopy flares by 20 cm
  // between these two seams and otherwise cuts through the top edge.
  const trim = new T.CylinderGeometry(4.78, 4.585, 0.648, 24, 1, true, Math.PI - 0.398, 0.796)
  const plaque = new T.CylinderGeometry(4.791, 4.602, 0.592, 24, 1, true, Math.PI - 0.388, 0.776)
  b.add(trim, ink, 0, 1.53, 2.05, 1, 1, 1.445)
  plaque.scale(1, 1, 1.445)
  b.bake(model)
  mesh(lamps.geom(), bulbs, model).castShadow = false
  mesh(plaque, sign(l), model, 0, 1.53, 2.05).castShadow = false
}

// These shells use the rope axle as the datum. Both ends face towards
// the line. Only the pedestal stretches down to the ground in front of
// the return, between the two moving tracks.
export function stationPart(parent, name, detail, y = 0, z = 0) {
  const part = peekModel('towns/stazioni.vlm')?.getObjectByName(name + (detail ? '' : 'Far'))
  if (!part?.geometry) return null
  const item = mesh(part.geometry, alpineKit, parent, 0, y, z)
  item.name = part.name
  return item
}

function drive(parent, l, node, H, detail, rope) {
  const model = group(parent, 0, rope, 0)
  model.rotation.y = node.s ? Math.PI : 0
  const b = new Batch()
  const ground = H(...point(node.p, node.yaw, node.s ? -3.8 : 3.8)) - node.h
  const support = stationPart(model, 'Pilone', detail, 0, 3.8)
  if (support) {
    support.scale.y = (0.84 - ground) / 4.84
    support.position.y = 0.84 * (1 - support.scale.y)
  } else b.box(metal, 0, (ground + 0.38) / 2, 3.8, 0.9, 1.38 - ground, 1.6)
  const gondola = node.design === 'Fraiteve'
  // Keep each nameplate in front of its own rounded or bevelled nose.
  const z = { Fraiteve: -5.626, Trebials: -4.636, Nuova: -5.751 }[node.design] ?? -3.47
  const ceiling = gondola ? 1.066 : 1.29
  if (!stationPart(model, node.design, detail)) {
    // Keep the same single pier, running gear, sign and collision layout
    // if the stream is interrupted or the kit is absent from a local cache.
    b.box(iron, 0, 0.98, 3.8, 1.7, 0.36, 1.68)
    b.box(gondola ? silver : 0x356451, 0, ceiling + 0.29, 5 + z, 7.5, 0.58, 9.94)
  }
  returnRope(b, l.gauge, 0, 1)
  if (detail) {
    const face = mesh(new T.PlaneGeometry(4.44, 0.748), sign(l), model, 0, gondola ? 1.68 : 1.33, z)
    face.rotation.y = Math.PI
    face.castShadow = false
    transfer(b, l, node, 0, 1, ceiling)
  }
  b.bake(model)
  if (detail) return rotor(parent, l.gauge, rope)
}

export function terminal(parent, b, l, node, H, detail) {
  const rope = node.h - node.ground
  if (node.design) return drive(parent, l, node, H, detail, rope)
  if (l.citRoc) {
    citRoc(parent, l, node, detail, H, rope)
    if (detail) return rotor(parent, l.gauge, rope)
    return
  }
  // The sign sits just outside the machine floor. Keep its lower edge
  // and the beams above the uphill grip even on steep departures.
  const rise = Math.max(0, guideHeight(l, node, 5.25))
  const y = rope + (l.tram ? Math.max(1.18, rise + 0.55) : Math.max(0.45, rise + 0.3))
  const x = l.tram ? 3.4 : 5.05
  supports(parent, l, node, H, x, y, detail, b)
  if (!detail) return distant(b, x, y)
  // The timber frame, roof and drive room are shared between lifts.
  if (!templates.has(x)) templates.set(x, hall(x))
  const roof = templates.get(x).clone()
  roof.position.y = y
  parent.add(roof)
  for (const s of sides) {
    const face = mesh(new T.PlaneGeometry(5.31, 0.894), sign(l), parent, 0, y + 0.782, s * 5.081)
    face.rotation.y = s < 0 ? Math.PI : 0
    face.castShadow = false
  }
  if (node.s) {
    const top = y + 5.947
    b.line(iron, 0, y + 3.719, -2, 0, top, -2, 0.042)
    for (let j = 0; j < 6; j++)
      b.line(
        j % 2 ? snow : 0xe33213,
        j * 0.341,
        top - 0.051 - j * 0.059,
        -2,
        (j + 1) * 0.341,
        top - 0.11 - j * 0.059,
        -2,
        0.298 - j * 0.032,
        0.266 - j * 0.032,
      )
  }
  const dir = node.s ? -1 : 1
  if (l.tram) {
    // Both tram ropes end in sockets behind the parked bogies.
    const far = -dir * 4.21
    b.box(iron, 0, y + 0.268, far, 1.765, 0.46, 0.563)
    b.box(metal, 0, rope - 0.21, far, 1.407, 0.083, 0.518)
    for (const s of sides) {
      const u = s * 0.333
      b.box(iron, u, (y + rope) / 2, far, 0.399, y - rope + 0.4, 0.318)
      b.line(metal, u, rope + 0.33, far, u, y + 0.456, far + dir * 1.41, 0.084)
      b.line(ink, u, rope, 0, u, rope, far, 0.057)
      b.line(metal, u, rope, far + dir * 0.54, u, rope, far - dir * 0.34, 0.103, 0.194, 12)
      b.line(0xd58d26, u, rope, far + dir * 0.39, u, rope, far + dir * 0.3, 0.146, 0.146, 12)
      b.line(ink, u, rope, far - dir * 0.33, u, rope, far - dir * 0.44, 0.124, 0.124, 6)
    }
    return
  }
  returnRope(b, l.gauge, rope, dir)
  transfer(b, l, node, rope, dir, y + 0.5)
  return rotor(parent, l.gauge, rope)
}

function rotor(parent, radius, y) {
  const key = 'wheel' + radius
  if (!templates.has(key)) templates.set(key, bullwheel(radius))
  return mesh(templates.get(key), enamel, parent, 0, y, 0)
}
