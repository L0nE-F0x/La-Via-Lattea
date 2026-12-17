import { grainTile, relief, equipment } from './surface-detail.js'
import { clad, wallUV, glassView } from './alpine-surface.js'
import * as T from 'three/webgpu'
import {
  attribute,
  bumpMap,
  float,
  hash,
  mix,
  normalWorldGeometry,
  positionLocal,
  positionView,
  positionWorld,
  texture,
  uniform,
  vec2,
  vec3,
} from 'three/tsl'
import { Batch, V, clamp, random } from './geometry.js'
import { darkness } from './daylight.js'

const ATLAS_SIZE = 1024

function smooth(a, b, v) {
  const x = clamp((v - a) / (b - a))
  return x * x * (3 - 2 * x)
}

// Match daylight.js winter solar elevation at 45°N so landmark lights respond
// consistently during live weather, golden hour, dusk, night and standalone tests.
export function solarElevation(hour = 9) {
  const phase = ((hour - 12.25) * Math.PI) / 12
  const x = -0.978 * Math.sin(phase)
  const z = 0.692 * Math.cos(phase)
  return (z - 0.147) / Math.hypot(x, z - 0.147, z + 0.147)
}

export function solarNightLevel(hour = 9) {
  const sy = solarElevation(hour)
  return 1 - smooth(-0.07, 0.14, sy)
}

export function solarGoldenWarmth(hour = 9) {
  const sy = solarElevation(hour)
  return (1 - smooth(0.05, 0.32, sy)) * 0.42
}

// Tile coordinates [x, y, w, h] inside the shared 1024x1024 signage atlas.
export const SIGN_TILES = (() => {
  const tiles = {}
  for (let i = 0; i < 9; i++) {
    const col = i % 2,
      row = Math.floor(i / 2)
    tiles[`sign_${i}`] = [col * 512 + 6, row * 104 + 6, 500, 92]
  }
  for (let i = 0; i < 9; i++) {
    const col = i % 3,
      row = Math.floor(i / 3)
    tiles[`menu_${i}`] = [col * 340 + 6, 524 + row * 90 + 6, 328, 78]
  }
  tiles.clock = [6, 800, 212, 212]
  tiles.obelisk = [228, 800, 252, 212]
  tiles.milestone = [492, 800, 252, 212]
  tiles.chalk_it = [756, 800, 260, 100]
  tiles.chalk_fr = [756, 912, 260, 100]
  return tiles
})()

// Batch with per-vertex fibre attributes matching src/craft.js shaders.
const extents = new WeakMap()
function geometryExtent(g) {
  if (!extents.has(g)) {
    g.computeBoundingBox()
    extents.set(g, g.boundingBox.getSize(V()).toArray())
  }
  return extents.get(g)
}
const _mat = new T.Matrix4(),
  _nm = new T.Matrix3(),
  _col = new T.Color(),
  _pt = V(),
  _nrm = V(),
  _pos = V(),
  _scl = V(),
  _idQ = new T.Quaternion()

export class CraftBatch extends Batch {
  f = []
  age = 0.35
  constructor(seed = 1) {
    super()
    this.rng = random(seed)
  }
  add(g, c, x = 0, y = 0, z = 0, w = 1, h = 1, d = 1, q = _idQ) {
    const { position, normal: facing, color: tint, uv } = g.attributes
    const offset = this.p.length / 3
    const size = [w, h, d]
    const reach = geometryExtent(g).map((e, i) => e * size[i])
    const along = reach.indexOf(Math.max(...reach)),
      a = (along + 1) % 3,
      b = (along + 2) % 3
    const round = g.type !== 'BoxGeometry' && uv
    const u = this.rng() * 37,
      v = this.rng() * 23
    const local = [0, 0, 0],
      face = [0, 0, 0]
    _col.set(c)
    _mat.compose(_pos.set(x, y, z), q, _scl.set(w, h, d))
    _nm.getNormalMatrix(_mat)
    for (let i = 0; i < position.count; i++) {
      _pt.fromBufferAttribute(position, i)
      _nrm.fromBufferAttribute(facing, i)
      _pt.toArray(local)
      _nrm.toArray(face)
      for (let j = 0; j < 3; j++) local[j] *= size[j]
      if (Math.abs(face[along]) > 0.8) this.f.push(local[a], local[b], 1, this.age)
      else if (round)
        this.f.push(local[along] + u, uv.getX(i) * Math.PI * Math.min(reach[a], reach[b]) + v, 0, this.age)
      else this.f.push(local[along] + u, (Math.abs(face[a]) > 0.5 ? local[b] : local[a]) + v, 0, this.age)
      _pt.applyMatrix4(_mat)
      _nrm.applyNormalMatrix(_nm)
      this.p.push(_pt.x, _pt.y, _pt.z)
      this.n.push(_nrm.x, _nrm.y, _nrm.z)
      this.c.push(
        _col.r * (tint?.getX(i) ?? 1),
        _col.g * (tint?.getY(i) ?? 1),
        _col.b * (tint?.getZ(i) ?? 1),
      )
    }
    const n = g.index ? g.index.count : position.count
    for (let i = 0; i < n; i++) this.i.push((g.index ? g.index.getX(i) : i) + offset)
    return this
  }
  vertex(p, n, c, f) {
    this.p.push(...p)
    this.n.push(...n)
    this.c.push(c.r, c.g, c.b)
    this.f.push(...f)
    return this.p.length / 3 - 1
  }
  geom() {
    const g = super.geom()
    g.setAttribute('fibre', new T.Float32BufferAttribute(this.f, 4))
    return g
  }
}

// Batch for selectively illuminated window panes and warm lanterns.
export class GlowBatch extends Batch {
  g = []
  addGlow(geom, dayColor, glowColor, x = 0, y = 0, z = 0, w = 1, h = 1, d = 1, q = _idQ) {
    const before = this.p.length / 3
    super.add(geom, dayColor, x, y, z, w, h, d, q)
    const after = this.p.length / 3
    _col.set(glowColor)
    for (let i = before; i < after; i++) this.g.push(_col.r, _col.g, _col.b)
    return this
  }
  boxGlow(dayColor, glowColor, x, y, z, w, h, d, rx = 0, ry = 0, rz = 0) {
    const before = this.p.length / 3
    super.box(dayColor, x, y, z, w, h, d, rx, ry, rz)
    const after = this.p.length / 3
    _col.set(glowColor)
    for (let i = before; i < after; i++) this.g.push(_col.r, _col.g, _col.b)
    return this
  }
  ballGlow(dayColor, glowColor, x, y, z, w, h, d, rx = 0, ry = 0, rz = 0) {
    const before = this.p.length / 3
    super.ball(dayColor, x, y, z, w, h, d, rx, ry, rz)
    const after = this.p.length / 3
    _col.set(glowColor)
    for (let i = before; i < after; i++) this.g.push(_col.r, _col.g, _col.b)
    return this
  }
  lineGlow(dayColor, glowColor, x, y, z, X, Y, Z, r, end = r, n = 8) {
    const before = this.p.length / 3
    super.line(dayColor, x, y, z, X, Y, Z, r, end, n)
    const after = this.p.length / 3
    _col.set(glowColor)
    for (let i = before; i < after; i++) this.g.push(_col.r, _col.g, _col.b)
    return this
  }
  geom() {
    const g = super.geom()
    g.setAttribute('glow', new T.Float32BufferAttribute(this.g, 3))
    return g
  }
}

// Batched quad geometry sharing the single 1024x1024 village signage atlas.
export class SignBatch {
  p = []
  n = []
  uv = []
  lit = []
  i = []
  quad(tileKey, center, right, up, litFactor = 0.8) {
    const tile = SIGN_TILES[tileKey]
    if (!tile) return this
    const [tx, ty, tw, th] = tile
    const [cx, cy, cz] = center
    const normal = V(...right).cross(V(...up)).normalize()
    const base = this.p.length / 3
    const corners = [
      [-1, -1, 0, 1],
      [1, -1, 1, 1],
      [1, 1, 1, 0],
      [-1, 1, 0, 0],
    ]
    for (const [a, b, u, v] of corners) {
      this.p.push(
        cx + right[0] * a + up[0] * b,
        cy + right[1] * a + up[1] * b,
        cz + right[2] * a + up[2] * b,
      )
      this.n.push(normal.x, normal.y, normal.z)
      this.uv.push((tx + u * tw) / ATLAS_SIZE, 1 - (ty + v * th) / ATLAS_SIZE)
      this.lit.push(litFactor)
    }
    this.i.push(base, base + 1, base + 2, base, base + 2, base + 3)
    return this
  }
  // Convenience: place a sign in local landmark coordinates rotated by yawY around Y.
  panel(tileKey, x, y, z, w, h, yawY = 0, litFactor = 0.85, tiltX = 0) {
    const q = new T.Quaternion().setFromEuler(new T.Euler(tiltX, yawY, 0, 'YXZ'))
    const r = V(w / 2, 0, 0).applyQuaternion(q)
    const u = V(0, h / 2, 0).applyQuaternion(q)
    return this.quad(tileKey, [x, y, z], [r.x, r.y, r.z], [u.x, u.y, u.z], litFactor)
  }
  geom() {
    const g = new T.BufferGeometry()
    g.setAttribute('position', new T.Float32BufferAttribute(this.p, 3))
    g.setAttribute('normal', new T.Float32BufferAttribute(this.n, 3))
    g.setAttribute('uv', new T.Float32BufferAttribute(this.uv, 2))
    g.setAttribute('lit', new T.Float32BufferAttribute(this.lit, 1))
    g.setIndex(this.i)
    return g
  }
}

function paintSignAtlas(ctx, places) {
  ctx.setTransform(1, 0, 0, 1, 0, 0)
  ctx.fillStyle = '#1b2430'
  ctx.fillRect(0, 0, ATLAS_SIZE, ATLAS_SIZE)
  ctx.textBaseline = 'middle'

  // 1. Nine regional main village signs
  for (const place of places) {
    const [x, y, w, h] = SIGN_TILES[`sign_${place.area}`]
    ctx.save()
    ctx.setTransform(1, 0, 0, 1, x, y)
    ctx.fillStyle = place.signBg
    ctx.fillRect(0, 0, w, h)
    // Subtle weathered gradient across plaque
    const grad = ctx.createLinearGradient(0, 0, 0, h)
    grad.addColorStop(0, '#ffffff18')
    grad.addColorStop(0.55, '#00000000')
    grad.addColorStop(1, '#00000028')
    ctx.fillStyle = grad
    ctx.fillRect(0, 0, w, h)
    // Regional border & accent motif
    ctx.strokeStyle = place.signBorder
    ctx.lineWidth = 4
    ctx.strokeRect(5, 5, w - 10, h - 10)
    if (place.style === 'sansicario') {
      // Bold 1970s modernist orange left bar
      ctx.fillStyle = place.signAccent
      ctx.fillRect(10, 10, 26, h - 20)
    } else if (place.style === 'montgenevre') {
      // Classic French cobalt-enamel mountain crest & tricolour ribbon dots
      ctx.fillStyle = '#f4ead4'
      ctx.beginPath()
      ctx.moveTo(22, 64)
      ctx.lineTo(44, 28)
      ctx.lineTo(60, 48)
      ctx.lineTo(72, 34)
      ctx.lineTo(90, 64)
      ctx.closePath()
      ctx.fill()
      ctx.fillStyle = '#1f5ea8'
      ctx.fillRect(w - 58, 16, 12, 60)
      ctx.fillStyle = '#f8f4ea'
      ctx.fillRect(w - 46, 16, 12, 60)
      ctx.fillStyle = '#c4342d'
      ctx.fillRect(w - 34, 16, 12, 60)
    } else if (place.style === 'claviere') {
      // Frontier IT/FR striped corner badges
      for (const [bx, cols] of [
        [14, ['#257a44', '#f8f4e8', '#c83428']],
        [w - 44, ['#1e4c8a', '#f8f4e8', '#c83428']],
      ]) {
        cols.forEach((col, k) => {
          ctx.fillStyle = col
          ctx.fillRect(bx + k * 10, 18, 10, 56)
        })
      }
    } else {
      // Diamond / chevron Piedmontese emblems on both sides
      ctx.fillStyle = place.signAccent
      for (const cx of [32, w - 32]) {
        ctx.save()
        ctx.translate(cx, h / 2)
        ctx.rotate(Math.PI / 4)
        ctx.fillRect(-10, -10, 20, 20)
        ctx.restore()
      }
    }
    ctx.fillStyle = place.signFg
    ctx.textAlign = 'center'
    ctx.font =
      place.style === 'sansicario'
        ? '400 44px "Anton",sans-serif'
        : '700 46px "Barlow Condensed",sans-serif'
    ctx.fillText(place.name.toUpperCase(), w / 2, 37, w - 124)
    ctx.fillStyle = place.style === 'sestriere' ? '#9e3c28' : place.signBorder
    ctx.font = '700 22px "Barlow Condensed",sans-serif'
    const sub = `${place.areaName.toUpperCase()} · ${place.elevation} M`
    ctx.fillText(sub, w / 2, 72, w - 130)
    ctx.restore()
  }

  // 2. Nine local-language outdoor café counter boards
  for (const place of places) {
    const [x, y, w, h] = SIGN_TILES[`menu_${place.area}`]
    ctx.save()
    ctx.setTransform(1, 0, 0, 1, x, y)
    ctx.fillStyle = place.menuBg
    ctx.fillRect(0, 0, w, h)
    ctx.strokeStyle = place.menuAccent
    ctx.lineWidth = 3
    ctx.strokeRect(4, 4, w - 8, h - 8)
    ctx.fillStyle = '#fff5df'
    ctx.textAlign = 'center'
    ctx.font = '700 32px "Barlow Condensed",sans-serif'
    ctx.fillText(place.cafe.toUpperCase(), w / 2, 27, w - 24)
    ctx.fillStyle = place.menuAccent
    ctx.font = '700 18px "Barlow Condensed",sans-serif'
    ctx.fillText(place.menuLine, w / 2, 57, w - 22)
    ctx.restore()
  }

  // 3. Resort clock dial
  {
    const [x, y, w, h] = SIGN_TILES.clock
    ctx.save()
    ctx.setTransform(1, 0, 0, 1, x + w / 2, y + h / 2)
    const r = w * 0.48
    const g = ctx.createRadialGradient(0, 0, 6, 0, 0, r)
    g.addColorStop(0, '#fff9eb')
    g.addColorStop(0.76, '#f2e3c5')
    g.addColorStop(1, '#cbb38a')
    ctx.fillStyle = g
    ctx.beginPath()
    ctx.arc(0, 0, r, 0, Math.PI * 2)
    ctx.fill()
    ctx.strokeStyle = '#3d3025'
    ctx.lineWidth = 5
    ctx.stroke()
    ctx.lineWidth = 2
    ctx.beginPath()
    ctx.arc(0, 0, r * 0.86, 0, Math.PI * 2)
    ctx.stroke()
    const numerals = ['XII', 'I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X', 'XI']
    ctx.fillStyle = '#241b15'
    ctx.textAlign = 'center'
    ctx.font = '700 20px "Barlow Condensed",sans-serif'
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2 - Math.PI / 2
      ctx.strokeStyle = '#2b221b'
      ctx.lineWidth = i % 3 === 0 ? 4 : 2
      ctx.beginPath()
      ctx.moveTo(Math.cos(a) * r * 0.87, Math.sin(a) * r * 0.87)
      ctx.lineTo(Math.cos(a) * r * 0.96, Math.sin(a) * r * 0.96)
      ctx.stroke()
      ctx.fillText(numerals[i], Math.cos(a) * r * 0.68, Math.sin(a) * r * 0.68 + 1)
    }
    ctx.fillStyle = '#8e4028'
    ctx.beginPath()
    ctx.arc(0, 0, 7, 0, Math.PI * 2)
    ctx.fill()
    ctx.restore()
  }

  // 4. Carved Montgenèvre Pass Obelisk plaque
  {
    const [x, y, w, h] = SIGN_TILES.obelisk
    ctx.save()
    ctx.setTransform(1, 0, 0, 1, x, y)
    ctx.fillStyle = '#dad1c0'
    ctx.fillRect(0, 0, w, h)
    ctx.strokeStyle = '#6c6253'
    ctx.lineWidth = 5
    ctx.strokeRect(8, 8, w - 16, h - 16)
    ctx.strokeStyle = '#8b7f6e'
    ctx.lineWidth = 2
    ctx.strokeRect(16, 16, w - 32, h - 32)
    ctx.fillStyle = '#2b2722'
    ctx.textAlign = 'center'
    ctx.font = '700 27px "Barlow Condensed",sans-serif'
    ctx.fillText('COL DE MONTGENÈVRE', w / 2, 54, w - 44)
    ctx.font = '700 42px "Barlow Condensed",sans-serif'
    ctx.fillStyle = '#1b3f66'
    ctx.fillText('1845 M', w / 2, 102, w - 44)
    ctx.fillStyle = '#3c342b'
    ctx.font = '700 22px "Barlow Condensed",sans-serif'
    ctx.fillText('HAUTES-ALPES · FRANCE', w / 2, 144, w - 44)
    ctx.font = '700 18px "Barlow Condensed",sans-serif'
    ctx.fillStyle = '#6c5a46'
    ctx.fillText('VOIE ALPINE · VIA LATTEA', w / 2, 176, w - 44)
    ctx.restore()
  }

  // 5. Claviere Frontier Milestone plaque
  {
    const [x, y, w, h] = SIGN_TILES.milestone
    ctx.save()
    ctx.setTransform(1, 0, 0, 1, x, y)
    ctx.fillStyle = '#d3cdc2'
    ctx.fillRect(0, 0, w, h)
    ctx.strokeStyle = '#4e4b45'
    ctx.lineWidth = 5
    ctx.strokeRect(8, 8, w - 16, h - 16)
    ctx.fillStyle = '#214738'
    ctx.fillRect(16, 16, w - 32, 34)
    ctx.fillStyle = '#fff6e4'
    ctx.textAlign = 'center'
    ctx.font = '700 24px "Barlow Condensed",sans-serif'
    ctx.fillText('CONFINE · FRONTIÈRE', w / 2, 34, w - 40)
    ctx.fillStyle = '#252320'
    ctx.font = '700 38px "Barlow Condensed",sans-serif'
    ctx.fillText('CLAVIERE', w / 2, 92, w - 40)
    ctx.font = '700 32px "Barlow Condensed",sans-serif'
    ctx.fillStyle = '#9e3326'
    ctx.fillText('1748 M', w / 2, 136, w - 40)
    ctx.fillStyle = '#3a3834'
    ctx.font = '700 20px "Barlow Condensed",sans-serif'
    ctx.fillText('ITALIA  ←  ·  →  FRANCE', w / 2, 176, w - 40)
    ctx.restore()
  }

  // 6. Standing café chalkboard tiles (IT and FR)
  for (const [key, title, line1, line2] of [
    ['chalk_it', 'OGGI AL BANCO', 'Espresso · Cappuccino', 'Bombardino · Vin Brûlé'],
    ['chalk_fr', 'AU COMPTOIR', 'Café · Chocolat Chaud', 'Vin Chaud · Crêpes'],
  ]) {
    const [x, y, w, h] = SIGN_TILES[key]
    ctx.save()
    ctx.setTransform(1, 0, 0, 1, x, y)
    ctx.fillStyle = '#212a27'
    ctx.fillRect(0, 0, w, h)
    ctx.strokeStyle = '#d9cfb6'
    ctx.lineWidth = 2
    ctx.strokeRect(6, 6, w - 12, h - 12)
    ctx.textAlign = 'center'
    ctx.fillStyle = '#f2c878'
    ctx.font = '700 22px "Barlow Condensed",sans-serif'
    ctx.fillText(title, w / 2, 24, w - 20)
    ctx.fillStyle = '#eef1e6'
    ctx.font = '600 18px "Barlow Condensed",sans-serif'
    ctx.fillText(line1, w / 2, 54, w - 20)
    ctx.fillText(line2, w / 2, 78, w - 20)
    ctx.restore()
  }
}

// Shared compacted-snow & contact-shadow multiply decal sheet (512x512).
// Left half: architectural plinth shadow & snow edge; right half: front cafe apron boot scuffs.
function createGroundDecalTexture() {
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = 512
  const ctx = canvas.getContext('2d')
  const rng = random(41907)
  ctx.fillStyle = '#ffffff'
  ctx.fillRect(0, 0, 512, 512)

  function radial(x, y, rx, ry, alpha, ink = '#1a2b4b') {
    ctx.save()
    ctx.translate(x, y)
    ctx.scale(rx, ry)
    ctx.globalAlpha = alpha
    const g = ctx.createRadialGradient(0, 0, 0, 0, 0, 1)
    g.addColorStop(0, ink)
    g.addColorStop(0.55, ink + 'aa')
    g.addColorStop(1, ink + '00')
    ctx.fillStyle = g
    ctx.fillRect(-1, -1, 2, 2)
    ctx.restore()
  }

  // Central building shadow apron + warm footpath towards front (+V = bottom of canvas)
  radial(256, 200, 178, 128, 0.62, '#132242')
  radial(256, 336, 134, 96, 0.28, '#3d4c68')
  radial(256, 360, 78, 62, 0.24, '#4e484a')

  // Scuffed compacted-snow boot paths fanning out in front of the outdoor cafe counter
  for (let p = 0; p < 7; p++) {
    const startX = 212 + p * 15 + (rng() - 0.5) * 10
    const endX = 96 + p * 54 + (rng() - 0.5) * 26
    const startY = 304,
      endY = 468
    const steps = 15
    for (let s = 0; s <= steps; s++) {
      const t = s / steps
      const bx = startX + (endX - startX) * t + (s % 2 ? 4 : -4)
      const by = startY + (endY - startY) * t
      ctx.save()
      ctx.translate(bx, by)
      ctx.rotate(Math.atan2(endX - startX, endY - startY) + (rng() - 0.5) * 0.4)
      ctx.globalAlpha = (1 - t * 0.72) * (0.28 + rng() * 0.24)
      ctx.fillStyle = '#3c4f72'
      ctx.beginPath()
      ctx.roundRect(-4, -7, 8, 11, 3)
      ctx.fill()
      ctx.restore()
    }
  }
  // Fine winter grit and snow-rim speckles around the apron
  for (let i = 0; i < 420; i++) {
    const u = 110 + rng() * 292
    const v = 260 + rng() * 196
    const d = Math.hypot((u - 256) / 145, (v - 348) / 96)
    if (d > 1) continue
    ctx.fillStyle = rng() < 0.45 ? '#35486c28' : '#5c4b3e24'
    ctx.fillRect(u, v, 2 + rng() * 3, 1.5 + rng() * 2.5)
  }

  const map = new T.CanvasTexture(canvas)
  map.colorSpace = T.SRGBColorSpace
  map.anisotropy = 4
  return map
}

function createSteamTexture() {
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = 64
  const ctx = canvas.getContext('2d')
  const g = ctx.createRadialGradient(32, 32, 2, 32, 32, 30)
  g.addColorStop(0, '#fffaf2cc')
  g.addColorStop(0.45, '#eef4ff66')
  g.addColorStop(1, '#ffffff00')
  ctx.fillStyle = g
  ctx.fillRect(0, 0, 64, 64)
  const map = new T.CanvasTexture(canvas)
  map.colorSpace = T.SRGBColorSpace
  return map
}

export function createLandmarkMaterials(places) {
  const coarse = typeof matchMedia === 'function' ? matchMedia('(pointer:coarse)').matches : false
  const grain = new T.TextureLoader().load('./grain.png')
  grain.wrapS = grain.wrapT = T.RepeatWrapping
  grain.anisotropy = 4
  const noise = (uv) => texture(grain, uv)

  const fibre = attribute('fibre', 'vec4')
  const tint = attribute('color', 'vec3')
  const nightUniform = uniform(0)
  const lanternUniform = uniform(0.32)

  function lambert(colorNode, heightNode, depth) {
    const m = new T.MeshLambertNodeMaterial({ side: T.DoubleSide })
    m.colorNode = colorNode
    if (!coarse && heightNode) {
      m.normalNode = bumpMap(heightNode, float(depth).div(positionView.fwidth().length().max(0.0004)))
    }
    return m
  }

  // 1. Weathered Alpine larch timber (matches craft.js larch)
  const timber = (() => {
    const q = fibre.xy
    const sway = noise(q.mul(vec2(0.31, 0.83))).b
    const strand = noise(q.mul(vec2(0.1, 1.46)).add(sway.mul(0.04)))
    const cell = q.div(vec2(1.13, 0.41)),
      id = cell.floor()
    const spot = vec2(hash(id.x.add(id.y.mul(57)).add(401)), hash(id.x.mul(13).add(id.y).add(977)))
      .mul(0.6)
      .add(0.2)
    const knot = cell.fract().sub(spot).mul(vec2(0.62, 0.41)).length()
    const eye = float(1).sub(knot.smoothstep(0.009, 0.021))
    const bend = float(0.00062).div(knot.add(0.021))
    const ring = q.y.add(bend).mul(146).add(sway.mul(17)).sin()
    const crack = noise(q.mul(vec2(0.065, 2.3)).add(vec2(0.37, 0))).r.smoothstep(0.235, 0.1)
    const sawn = fibre.xy.add(sway.sub(0.5).mul(0.02)).length()
    const heart = sawn
      .mul(520)
      .sin()
      .mul(0.13)
      .add(0.82)
      .sub(noise(q.mul(1.7)).r.smoothstep(0.3, 0.1).mul(0.4))
    const face = strand.r
      .mul(0.43)
      .add(strand.g.mul(0.48))
      .add(sway.mul(0.23))
      .add(ring.mul(0.062))
      .add(0.39)
      .mul(crack.mul(-0.46).add(1))
      .mul(eye.mul(-0.5).add(1))
    const silver = noise(q.mul(vec2(0.19, 0.47)).add(0.21))
      .b.add(strand.r.mul(0.33))
      .smoothstep(0.31, 0.85)
      .mul(fibre.w)
    const base = mix(
      tint,
      vec3(tint.dot(vec3(0.37, 0.43, 0.2))).mul(vec3(1.16, 1.11, 1.06)),
      silver.mul(0.74),
    )
    return clad(base.mul(mix(face, heart, fibre.z)), q.div(1.16), 0, 0.76)
  })()

  // 2. Mountain stone / gneiss / lauze slate (matches craft.js rubble)
  const stone = (() => {
    const q = fibre.xy
    const strata = noise(q.mul(0.83)),
      grit = noise(q.mul(3.1)),
      stain = noise(q.mul(0.27))
    const lichen = stain.b.mul(0.62).add(grit.g.mul(0.5)).smoothstep(0.62, 0.79).mul(fibre.w)
    const shade = strata.r.mul(0.34).add(grit.r.mul(0.21)).add(grit.g.mul(0.46)).add(0.45)
    const warm = mix(vec3(0.93, 0.97, 1.05), vec3(1.13, 1.0, 0.83), stain.r.smoothstep(0.2, 0.75))
    return clad(mix(tint.mul(warm), vec3(0.39, 0.37, 0.2), lichen.mul(0.4)).mul(shade), q.div(0.79), 3, 0.92)
  })()

  // 3. Wind-packed roof/drift snow (matches craft.js drifts)
  const powder = (() => {
    const p = positionLocal
    const q = p.xz.add(vec2(p.y.mul(0.83), p.y.mul(0.47)))
    const pack = noise(q.mul(0.47)),
      crust = noise(q.mul(2.3))
    const sky = normalWorldGeometry.y.smoothstep(-0.45, 0.75)
    const m = lambert(
      tint
        .mul(mix(vec3(0.73, 0.81, 0.98), vec3(1), sky))
        .mul(crust.g.sub(0.5).mul(0.21).add(pack.g.sub(0.5).mul(0.23)).add(0.985)),
      noise(q.mul(0.47)).b.add(noise(q.mul(2.3)).g.mul(0.16)),
      0.045,
    )
    return relief(m, q.div(1.1), grainTile.snow, 0.82)
  })()

  // 4. Aged Piedmontese stucco, limestone & architectural concrete
  const stucco = (() => {
    const wp = positionWorld.xz.add(positionWorld.y.mul(0.68))
    const broad = noise(wp.mul(0.19))
    const fine = noise(wp.mul(1.45))
    const wear = broad.r.mul(0.18).add(fine.g.mul(0.16)).add(0.83)
    return clad(tint.mul(wear), wallUV().div(1.8), 3, 0.86)
  })()

  // 5. Forged iron, bronze, copper patina, enamel & awning fabric
  const metal = (() => {
    const wp = positionWorld.xz.add(positionWorld.y.mul(0.93))
    const grainSample = noise(wp.mul(1.8))
    const wear = grainSample.r.mul(0.14).add(grainSample.b.mul(0.1)).add(0.88)
    const m = equipment('metal', 0.46, 0.24, 0.85)
    m.colorNode = m.colorNode.mul(wear)
    return m
  })()

  // 6. Recessed glazed windows with selective per-pane warm night glow
  const windows = (() => {
    const m = new T.MeshLambertNodeMaterial({ side: T.DoubleSide })
    const glowAttr = attribute('glow', 'vec3')
    const glint = noise(positionWorld.xz.add(positionWorld.y.mul(1.3)).mul(0.9))
      .b.mul(0.16)
      .add(0.92)
    m.colorNode = tint.mul(glint)
    const { sky, fresnel } = glassView()
    m.emissiveNode = glowAttr.mul(nightUniform.mul(1.42).add(0.14)).add(sky.mul(fresnel.mul(0.54).add(0.34)))
    return m
  })()

  // 7. Warm lanterns, bistro string bulbs & backlit glass transoms
  const lanterns = (() => {
    const m = new T.MeshBasicNodeMaterial({ side: T.DoubleSide })
    const glowAttr = attribute('glow', 'vec3')
    m.colorNode = mix(tint, glowAttr, nightUniform.mul(0.75).add(0.25)).mul(lanternUniform)
    return m
  })()

  // 8. Shared 1024x1024 signage, menu, clock & plaque atlas
  const signCanvas = document.createElement('canvas')
  signCanvas.width = signCanvas.height = ATLAS_SIZE
  const signCtx = signCanvas.getContext('2d')
  const signTex = new T.CanvasTexture(signCanvas)
  signTex.colorSpace = T.SRGBColorSpace
  signTex.anisotropy = 4
  const redrawSigns = () => {
    paintSignAtlas(signCtx, places)
    signTex.needsUpdate = true
  }
  redrawSigns()
  if (typeof document !== 'undefined' && document.fonts?.check) {
    const fonts = ['400 44px "Anton"', '700 46px "Barlow Condensed"']
    if (fonts.some((f) => !document.fonts.check(f))) {
      Promise.allSettled(fonts.map((f) => document.fonts.load(f))).then(redrawSigns)
    }
  }
  const signs = new T.MeshLambertNodeMaterial({ map: signTex, side: T.DoubleSide })
  signs.emissiveNode = texture(signTex).rgb.mul(attribute('lit', 'float')).mul(nightUniform.mul(0.48).add(0.04))

  // 9. Daytime ground contact shadow & compacted-snow apron decal (pure 1.0 multiply so white edges vanish seamlessly)
  const decalTex = createGroundDecalTexture()
  const groundDecal = new T.MeshBasicMaterial({
    map: decalTex,
    transparent: true,
    depthWrite: false,
    color: new T.Color(1, 1, 1),
    blending: T.MultiplyBlending,
    premultipliedAlpha: true,
  })

  // 10. Nighttime warm amber lantern snow-spill pools (additive)
  const snowSpill = new T.MeshBasicMaterial({
    vertexColors: true,
    transparent: true,
    depthWrite: false,
    fog: false,
    opacity: 0,
    blending: T.AdditiveBlending,
  })

  // 11. Subtle café espresso / woodsmoke steam puff material
  const steamTex = createSteamTexture()
  const steam = new T.MeshBasicMaterial({
    map: steamTex,
    transparent: true,
    depthWrite: false,
    opacity: 0.42,
    side: T.DoubleSide,
  })

  function updateLighting(hour) {
    const h = Number.isFinite(hour) ? hour : 9
    const night = Math.max(darkness.value, solarNightLevel(h))
    const warm = Math.max(night, solarGoldenWarmth(h))
    nightUniform.value = clamp(warm, 0, 1)
    lanternUniform.value = clamp(0.42 + warm * 1.05, 0.42, 1.52)
    snowSpill.opacity = clamp(night * 0.34 + solarGoldenWarmth(h) * 0.12, 0, 0.36)
    return { night, warm }
  }

  function dispose() {
    for (const tex of [grain, signTex, decalTex, steamTex]) tex.dispose?.()
    for (const mat of [timber, stone, powder, stucco, metal, windows, lanterns, signs, groundDecal, snowSpill, steam]) {
      mat.dispose?.()
    }
  }

  return {
    timber,
    stone,
    powder,
    stucco,
    metal,
    windows,
    lanterns,
    signs,
    groundDecal,
    snowSpill,
    steam,
    nightUniform,
    lanternUniform,
    updateLighting,
    dispose,
  }
}
