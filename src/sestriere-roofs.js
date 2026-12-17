import * as T from 'three/webgpu'
import { elevations } from './quarter.js'

// BDTRE supplies wall footprints but no roof forms here. Only infer a
// longitudinal ridge for compact housing. Courtyards, shop platforms,
// complex wings and landmark silhouettes use their own roof treatments.
export function ridgeOf(building) {
  if (!building.survey || building.site || !['residence', 'hotel'].includes(building.use)) return
  const ring = building.p
  const [x, z, , , r] = elevations(ring).reduce((a, b) => (a[2] > b[2] ? a : b))
  const c = Math.cos(r),
    s = Math.sin(r)
  const project = ([X, Z]) => s * (X - x) + c * (Z - z)
  const u = ring.map(([X, Z]) => c * (X - x) - s * (Z - z)),
    v = ring.map(project)
  const l = Math.max(...u) - Math.min(...u),
    d = Math.max(...v) - Math.min(...v)
  const area =
    ring.reduce((a, [X, Z], i) => {
      const [xx, zz] = ring[(i + 1) % ring.length]
      return a + Z * xx - X * zz
    }, 0) / 2
  if (l < 6 || d < 5 || area < 0.61 * l * d) return
  const offset = (Math.max(...v) + Math.min(...v)) / 2
  const across = (p) => project(p) - offset
  // Reduce pitch over the deepest blocks to avoid excessively high attics.
  const pitch = Math.min(0.42, 9 / d)
  const rise = (p) => Math.max(0, d / 2 - Math.abs(across(p))) * pitch
  return { across, rise, r, pitch }
}

function half(points, side, across) {
  const out = []
  let previous = points.at(-1),
    a = side * across(previous)
  for (const p of points) {
    const b = side * across(p)
    if (a * b < 0) {
      const t = a / (a - b)
      out.push([previous[0] + t * (p[0] - previous[0]), previous[1] + t * (p[1] - previous[1])])
    }
    if (b >= 0) out.push(p)
    previous = p
    a = b
  }
  return out
}

// Cut each triangle at the ridge before lifting it. This preserves the
// surveyed corners, even on a concave footprint or at a change of width.
export function alpineRoof(b, ring, roof, ridge) {
  const { across, rise } = ridge
  const p = [],
    c = []
  const vertex = (q, h, col) => {
    p.push(q[0], roof + h, q[1])
    c.push(col.r, col.g, col.b)
  }
  const snow = new T.Color(0xf5f9ff),
    fascia = new T.Color(0x493128),
    timber = new T.Color(0x87513a)
  const y = (q) => rise(q) + 0.56
  const triangles = T.ShapeUtils.triangulateShape(
    ring.map(([x, z]) => new T.Vector2(x, z)),
    [],
  )
  for (const side of [-1, 1]) {
    for (const tri of triangles) {
      const poly = half(
        tri.map((i) => ring[i]),
        side,
        across,
      )
      for (let i = 1; i < poly.length - 1; i++)
        for (const q of [poly[0], poly[i + 1], poly[i]]) vertex(q, y(q), snow)
    }
  }
  for (let i = 0; i < ring.length; i++) {
    const a = ring[i],
      b = ring[(i + 1) % ring.length]
    const u = across(a),
      v = across(b)
    const points = [a]
    if (u * v < 0) {
      const t = u / (u - v)
      points.push([a[0] + t * (b[0] - a[0]), a[1] + t * (b[1] - a[1])])
    }
    points.push(b)
    for (let j = 1; j < points.length; j++) {
      const l = points[j - 1],
        r = points[j]
      const strip = (bottom, top, col) => {
        vertex(l, bottom(l), col)
        vertex(r, bottom(r), col)
        vertex(l, top(l), col)
        vertex(r, bottom(r), col)
        vertex(r, top(r), col)
        vertex(l, top(l), col)
      }
      strip(
        () => 0,
        (q) => rise(q) + 0.1,
        timber,
      )
      strip(
        (q) => rise(q) + 0.1,
        (q) => y(q) - 0.22,
        fascia,
      )
      strip((q) => y(q) - 0.22, y, snow)
    }
  }
  const g = new T.BufferGeometry()
  g.setAttribute('position', new T.Float32BufferAttribute(p, 3))
  g.setAttribute('color', new T.Float32BufferAttribute(c, 3))
  g.computeVertexNormals()
  b.add(g, 0xffffff)
  g.dispose()
}
