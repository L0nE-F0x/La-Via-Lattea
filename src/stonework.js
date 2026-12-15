import * as T from 'three/webgpu'
import { V } from './geometry.js'

// Dry-laid rubble. Jittered courses become irregular cells, each cell is
// clipped away from its neighbours and from openings, then dressed into a
// low pillow with its own colour, tilt and depth.
const granite = [0xb9ab98, 0xa3978a, 0xc7b69b, 0x8f8982, 0xb39b7d, 0x9c9792, 0xd2c4ab, 0x857a6e]
const tone = new T.Color()

// Keep the part of a convex polygon where (p - a) · n >= 0.
function clip(poly, ax, ay, nx, ny) {
  const out = []
  for (let i = 0; i < poly.length; i++) {
    const p = poly[i],
      q = poly[(i + 1) % poly.length]
    const s = (p[0] - ax) * nx + (p[1] - ay) * ny,
      t = (q[0] - ax) * nx + (q[1] - ay) * ny
    if (s >= 0) out.push(p)
    if (s >= 0 !== t >= 0)
      out.push([p[0] + ((q[0] - p[0]) * s) / (s - t), p[1] + ((q[1] - p[1]) * s) / (s - t)])
  }
  return out
}
// Closest boundary point of a convex opening, or null from the inside.
function outside(poly, x, y) {
  let best = null,
    range = Infinity,
    inside = false
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [x0, y0] = poly[j],
      [x1, y1] = poly[i]
    if (y0 > y !== y1 > y && x < ((x1 - x0) * (y - y0)) / (y1 - y0) + x0) inside = !inside
    const dx = x1 - x0,
      dy = y1 - y0
    const t = Math.max(0, Math.min(1, ((x - x0) * dx + (y - y0) * dy) / (dx * dx + dy * dy)))
    const px = x0 + dx * t,
      py = y0 + dy * t,
      d = Math.hypot(x - px, y - py)
    if (d < range) {
      range = d
      best = [px, py, (x - px) / d, (y - py) / d]
    }
  }
  return inside ? null : best
}

export const rect = (x, y, w, h) => [
  [x - w / 2, y - h / 2],
  [x + w / 2, y - h / 2],
  [x + w / 2, y + h / 2],
  [x - w / 2, y + h / 2],
]
export function arch(x, y, w, h, grow = 0) {
  const r = w / 2 + grow,
    spring = y + h - w / 2,
    out = [
      [x - r, y],
      [x + r, y],
    ]
  for (let i = 0; i <= 12; i++) {
    const a = (i / 12) * Math.PI
    out.push([x + r * Math.cos(a), spring + r * Math.sin(a)])
  }
  return out
}

// A frame places wall coordinates (u, v, depth) in the owner's space.
export function wall(origin, across) {
  const u = V(...across).normalize(),
    v = V(0, 1, 0),
    n = u.clone().cross(v)
  const at = V()
  return {
    n,
    point: (x, y, z) =>
      at
        .set(...origin)
        .addScaledVector(u, x)
        .addScaledVector(v, y)
        .addScaledVector(n, z)
        .toArray(),
    normal: (x, y, z) =>
      V().addScaledVector(u, x).addScaledVector(v, y).addScaledVector(n, z).normalize().toArray(),
  }
}

// One dressed block from a convex outline.
export function block(b, frame, outline, depth, hue, rng, bevel = 0.021) {
  // Knock off the corners, as a mason would.
  const ring = []
  for (let i = 0; i < outline.length; i++) {
    const p = outline[i],
      q = outline[(i + 1) % outline.length]
    const length = Math.hypot(q[0] - p[0], q[1] - p[1])
    if (length < 0.012) continue
    const k = Math.min(0.27, (0.012 + rng() * 0.024) / length)
    ring.push([p[0] + (q[0] - p[0]) * k, p[1] + (q[1] - p[1]) * k])
    ring.push([q[0] + (p[0] - q[0]) * k, q[1] + (p[1] - q[1]) * k])
  }
  if (ring.length < 5) return
  let cx = 0,
    cy = 0
  for (const [x, y] of ring) {
    cx += x / ring.length
    cy += y / ring.length
  }
  tone.set(hue).multiplyScalar(0.83 + rng() * 0.31)
  const u = rng() * 31,
    v = rng() * 29,
    lichen = rng() < 0.24 ? 0.4 + rng() * 0.6 : 0
  const tiltX = (rng() - 0.5) * 0.15,
    tiltY = (rng() - 0.5) * 0.15
  const height = (x, y) => depth + (x - cx) * tiltX + (y - cy) * tiltY
  const vertex = (x, y, z, n) =>
    b.vertex(frame.point(x, y, z), frame.normal(...n), tone, [x + u, y + v, 0, lichen])
  const center = vertex(cx, cy, depth * 1.13, [tiltX * -0.5, tiltY * -0.5, 1])
  const rows = ring.map(([x, y]) => {
    const dx = x - cx,
      dy = y - cy,
      r = Math.hypot(dx, dy) || 1
    const k = Math.max(0.35, 1 - bevel / r)
    return [
      vertex(x, y, -0.012, [dx / r, dy / r, 0.18]),
      vertex(cx + dx * k, cy + dy * k, height(x, y), [(dx / r) * 0.3, (dy / r) * 0.3, 1]),
    ]
  })
  rows.forEach(([outer, inner], i) => {
    const [nextOuter, nextInner] = rows[(i + 1) % rows.length]
    b.i.push(outer, nextOuter, inner, inner, nextOuter, nextInner, center, inner, nextInner)
  })
}

export function rubbleWall(
  b,
  frame,
  [x0, x1],
  [y0, y1],
  { holes = [], size = 0.36, depth = 0.052, hues = granite } = {},
) {
  const rng = b.rng
  const tall = size * 0.68,
    rows = Math.max(1, Math.round((y1 - y0) / tall)),
    h = (y1 - y0) / rows
  const cols = Math.max(1, Math.round((x1 - x0) / size)),
    w = (x1 - x0) / cols
  const site = []
  for (let j = -1; j <= rows; j++) {
    site[j] = []
    for (let i = -2; i <= cols + 1; i++)
      site[j][i] = [
        x0 + (i + 0.5 + (j % 2 ? 0.26 : -0.26) + (rng() - 0.5) * 0.92) * w,
        y0 + (j + 0.5 + (rng() - 0.5) * 0.86) * h,
      ]
  }
  for (let j = 0; j < rows; j++)
    for (let i = -1; i <= cols; i++) {
      const [x, y] = site[j][i]
      if (x < x0 || x > x1 || y < y0 || y > y1) continue
      let poly = rect(x, y, size * 4, size * 4)
      for (const [ax, ay, nx, ny] of [
        [x0, y0, 1, 0],
        [x1, y0, -1, 0],
        [x0, y0, 0, 1],
        [x0, y1, 0, -1],
      ])
        poly = clip(poly, ax, ay, nx, ny)
      for (let m = -1; m <= 1; m++)
        for (let k = -2; k <= 2; k++) {
          const other = site[j + m]?.[i + k]
          if (!other || (!m && !k)) continue
          const dx = x - other[0],
            dy = y - other[1],
            d = Math.hypot(dx, dy) || 1
          const joint = 0.5 - 0.0062 / d
          poly = clip(poly, x - dx * joint, y - dy * joint, dx / d, dy / d)
        }
      let buried = false
      for (const hole of holes) {
        const edge = outside(hole, x, y)
        if (!edge) buried = true
        else poly = clip(poly, ...edge)
      }
      if (buried || poly.length < 3) continue
      block(b, frame, poly, depth * (0.55 + rng() * 0.75), hues[Math.floor(rng() * hues.length)], rng)
    }
}

// The bed joint behind the stones, cut around the same openings.
export function mortar(b, frame, outline, holes, hue = 0x9a8f80) {
  const shape = new T.Shape(outline.map(([x, y]) => new T.Vector2(x, y)))
  for (const hole of holes) shape.holes.push(new T.Path(hole.map(([x, y]) => new T.Vector2(x, y))))
  const g = new T.ShapeGeometry(shape),
    p = g.attributes.position,
    offset = b.p.length / 3
  tone.set(hue)
  for (let i = 0; i < p.count; i++)
    b.vertex(frame.point(p.getX(i), p.getY(i), 0), frame.normal(0, 0, 1), tone, [p.getX(i), p.getY(i), 0, 0])
  for (const i of g.index.array) b.i.push(i + offset)
}

// Wedge-shaped voussoirs around a semicircular opening, with its inner face.
export function archStones(b, frame, x, y, w, h, deep) {
  const r = w / 2,
    spring = y + h - r,
    n = 13,
    rng = b.rng
  const ray = (a, k) => [x + Math.cos(a) * k, spring + Math.sin(a) * k]
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI + 0.012,
      c = ((i + 1) / n) * Math.PI - 0.012
    const key = i === (n - 1) / 2,
      outer = r + (key ? 0.37 : 0.27 + rng() * 0.055)
    block(
      b,
      frame,
      [ray(a, r), ray(a, outer), ray(c, outer), ray(c, r)],
      key ? 0.105 : 0.067 + rng() * 0.019,
      granite[i % 7],
      rng,
      0.03,
    )
  }
  const jamb = 5,
    rise = (spring - y) / jamb
  for (const s of [-1, 1])
    for (let j = 0; j < jamb; j++) {
      const wide = j % 2 ? 0.22 : 0.34
      block(
        b,
        frame,
        rect(x + s * (r + wide / 2), y + (j + 0.5) * rise, wide - 0.012, rise - 0.014),
        0.061 + rng() * 0.021,
        granite[(j + 3) % 7],
        rng,
        0.03,
      )
    }
  // Reveal: follow the same outline back into the wall.
  const path = [[x + r, y], ...Array.from({ length: 13 }, (_, i) => ray((i / 12) * Math.PI, r)), [x - r, y]]
  tone.set(0x8e8375)
  let last
  for (const [i, [u, v]] of path.entries()) {
    const n = i === 0 ? [-1, 0, 0] : i === path.length - 1 ? [1, 0, 0] : [(x - u) / r, (spring - v) / r, 0]
    const pair = [0.05, -deep].map((z) =>
      b.vertex(frame.point(u, v, z), frame.normal(...n), tone, [z, i * 0.17, 0, 0]),
    )
    if (last) b.i.push(last[0], pair[0], last[1], last[1], pair[0], pair[1])
    last = pair
  }
}

// Long and short work up an outside corner.
export function quoins(b, x, z, y0, y1, sx, sz, size = 0.31) {
  const n = Math.round((y1 - y0) / size),
    h = (y1 - y0) / n,
    rng = b.rng
  for (let j = 0; j < n; j++) {
    const a = j % 2 ? 0.29 : 0.48,
      c = j % 2 ? 0.48 : 0.29,
      hue = granite[Math.floor(rng() * 7)],
      grow = 0.052 + rng() * 0.022
    for (const [frame, wide] of [
      [wall([x, 0, z + sz * grow], [sz, 0, 0]), a],
      [wall([x + sx * grow, 0, z], [0, 0, -sx]), c],
    ]) {
      // Both faces share one corner; point each outline away from it.
      const s = frame.n.z ? -sx * sz : sz * sx
      const from = s * -grow,
        to = s * wide
      block(
        b,
        frame,
        rect((from + to) / 2, y0 + (j + 0.5) * h, Math.abs(to - from), h - 0.016),
        0.012,
        hue,
        rng,
        0.019,
      )
    }
  }
}
export { granite }
