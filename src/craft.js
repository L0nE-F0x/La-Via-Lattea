import { grainTile, relief } from './surface-detail.js'
import { clad } from './alpine-surface.js'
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
  texture,
  vec2,
  vec3,
} from 'three/tsl'
import { Batch, V, mesh, random } from './geometry.js'

// Materials and a batch for things that are sawn, laid or stacked. Every
// piece carries its own grain direction, so posts, braces and planks are
// cut along their length and show growth rings on the sawn ends.
const small = matchMedia('(pointer:coarse)').matches
const grain = new T.TextureLoader().load('./grain.png')
grain.wrapS = grain.wrapT = T.RepeatWrapping
grain.anisotropy = 4
const noise = (uv) => texture(grain, uv)

const extents = new WeakMap()
function extent(g) {
  if (!extents.has(g)) {
    g.computeBoundingBox()
    extents.set(g, g.boundingBox.getSize(V()).toArray())
  }
  return extents.get(g)
}
const matrix = new T.Matrix4(),
  turn = new T.Matrix3(),
  color = new T.Color(),
  point = V(),
  normal = V(),
  place = V(),
  scale = V(),
  still = new T.Quaternion()

export class Craft extends Batch {
  f = []
  age = 0.3
  constructor(seed = 1) {
    super()
    this.rng = random(seed)
  }
  add(g, c, x = 0, y = 0, z = 0, w = 1, h = 1, d = 1, q = still) {
    const { position, normal: facing, color: tint, uv } = g.attributes
    const offset = this.p.length / 3,
      size = [w, h, d]
    const reach = extent(g).map((e, i) => e * size[i])
    const along = reach.indexOf(Math.max(...reach)),
      a = (along + 1) % 3,
      b = (along + 2) % 3
    const round = g.type !== 'BoxGeometry' && uv
    const u = this.rng() * 37,
      v = this.rng() * 23
    const local = [0, 0, 0],
      face = [0, 0, 0]
    color.set(c)
    matrix.compose(place.set(x, y, z), q, scale.set(w, h, d))
    turn.getNormalMatrix(matrix)
    for (let i = 0; i < position.count; i++) {
      point.fromBufferAttribute(position, i)
      normal.fromBufferAttribute(facing, i)
      point.toArray(local)
      normal.toArray(face)
      for (let j = 0; j < 3; j++) local[j] *= size[j]
      if (Math.abs(face[along]) > 0.8) this.f.push(local[a], local[b], 1, this.age)
      else if (round)
        this.f.push(local[along] + u, uv.getX(i) * Math.PI * Math.min(reach[a], reach[b]) + v, 0, this.age)
      else this.f.push(local[along] + u, (Math.abs(face[a]) > 0.5 ? local[b] : local[a]) + v, 0, this.age)
      point.applyMatrix4(matrix)
      normal.applyNormalMatrix(turn)
      this.p.push(point.x, point.y, point.z)
      this.n.push(normal.x, normal.y, normal.z)
      this.c.push(
        color.r * (tint?.getX(i) ?? 1),
        color.g * (tint?.getY(i) ?? 1),
        color.b * (tint?.getZ(i) ?? 1),
      )
    }
    const n = g.index ? g.index.count : position.count
    for (let i = 0; i < n; i++) this.i.push((g.index ? g.index.getX(i) : i) + offset)
    return this
  }
  // Hand-made surfaces supply their own vertices and surface coordinates.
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
  bake(owner, material = timber, shadow = true) {
    const m = mesh(this.geom(), material, owner)
    m.castShadow = shadow
    return m
  }
}

const fibre = attribute('fibre', 'vec4'),
  tint = attribute('color', 'vec3')

// Relief is given in metres. The bump node differences neighbouring pixels,
// so divide by their footprint to keep the same depth at any distance.
function lambert(colorNode, height, depth) {
  const m = new T.MeshLambertNodeMaterial({ side: T.DoubleSide })
  m.colorNode = colorNode
  if (!small) m.normalNode = bumpMap(height, float(depth).div(positionView.fwidth().length().max(0.0004)))
  return m
}

// Larch: long fibres, cathedral rings bent around knots, drying cracks and a
// silver skin that deepens with each piece's age.
function larch() {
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
  const base = mix(tint, vec3(tint.dot(vec3(0.37, 0.43, 0.2))).mul(vec3(1.16, 1.11, 1.06)), silver.mul(0.74))
  return clad(base.mul(mix(face, heart, fibre.z)), q.div(1.16), 0, 0.76)
}

// Split mountain stone. Strata, grit, iron staining and grey-green lichen.
function rubble() {
  const q = fibre.xy
  const strata = noise(q.mul(0.83)),
    grit = noise(q.mul(3.1)),
    stain = noise(q.mul(0.27))
  const lichen = stain.b.mul(0.62).add(grit.g.mul(0.5)).smoothstep(0.62, 0.79).mul(fibre.w)
  const shade = strata.r.mul(0.34).add(grit.r.mul(0.21)).add(grit.g.mul(0.46)).add(0.45)
  const warm = mix(vec3(0.93, 0.97, 1.05), vec3(1.13, 1.0, 0.83), stain.r.smoothstep(0.2, 0.75))
  return clad(mix(tint.mul(warm), vec3(0.39, 0.37, 0.2), lichen.mul(0.4)).mul(shade), q.div(0.79), 3, 0.92)
}

// Wind-packed snow with a cool fill on anything that faces away from the sky.
function drifts() {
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
    0.05,
  )
  return relief(m, q.div(1.1), grainTile.snow, 0.82)
}

export const timber = larch(),
  stone = rubble(),
  powder = drifts(),
  glow = new T.MeshBasicMaterial({ vertexColors: true })
export { grain, small }

// A curved sheet from a grid of points, with normals from its neighbours.
// Colour may be constant or a function of the grid cell.
export function sheet(b, n, m, at, hue, age = 0) {
  const rows = Array.from({ length: n + 1 }, (_, i) =>
    Array.from({ length: m + 1 }, (_, j) => V(...at(i, j))),
  )
  const start = b.p.length / 3,
    e1 = V(),
    e2 = V()
  for (let i = 0; i <= n; i++)
    for (let j = 0; j <= m; j++) {
      const p = rows[i][j]
      e1.subVectors(rows[Math.min(n, i + 1)][j], rows[Math.max(0, i - 1)][j])
      e2.subVectors(rows[i][Math.min(m, j + 1)], rows[i][Math.max(0, j - 1)])
      e1.cross(e2).normalize()
      color.set(typeof hue === 'function' ? hue(i, j) : hue)
      b.p.push(p.x, p.y, p.z)
      b.n.push(e1.x, e1.y, e1.z)
      b.c.push(color.r, color.g, color.b)
      b.f?.push(p.x + p.z, p.y + p.z, 0, age)
      if (i && j) {
        const k = start + i * (m + 1) + j
        b.i.push(k - m - 2, k - 1, k - m - 1, k - m - 1, k - 1, k)
      }
    }
}
