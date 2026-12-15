import { clamp } from './geometry.js'
// Project a board or walker back to the edge of a solid footprint. The
// distance along the face remains free, so a wall can be followed naturally.
export function slideBox(point, [x, z, width, depth, rotation], margin = 0.33) {
  const c = Math.cos(rotation),
    s = Math.sin(rotation)
  const dx = point[0] - x,
    dz = point[1] - z
  const u = c * dx - s * dz,
    v = s * dx + c * dz
  const a = width * 0.5 + margin - Math.abs(u),
    b = depth * 0.5 + margin - Math.abs(v)
  if (a < 0 || b < 0) return 0
  const du = a < b ? (u < 0 ? -a : a) : 0,
    dv = a >= b ? (v < 0 ? -b : b) : 0
  point[0] += du * c + dv * s
  point[1] += -du * s + dv * c
  return Math.min(a, b)
}
export function slideTree(point, [x, z, radius]) {
  const dx = point[0] - x,
    dz = point[1] - z
  const d = Math.hypot(dx, dz)
  if (d >= radius) return 0
  point[0] = x + radius * (d ? dx / d : 1)
  point[1] = z + radius * (d ? dz / d : 0)
  return radius - d
}
export function avoid(p, boxes, trees, objects) {
  let depth = 0
  for (const item of objects) depth = Math.max(depth, slideBox(p, item))
  for (const box of boxes) depth = Math.max(depth, slideBox(p, box))
  for (const tree of trees) depth = Math.max(depth, slideTree(p, tree))
  return clamp(depth, 0, 1)
}

// Clip the camera boom against building walls, even when both the avatar
// and the desired camera point are outside a narrow, rotated wall.
export function clearRange(p, angle, range, boxes) {
  let limit = range
  for (const [x, z, w, d, r] of boxes) {
    const dx = p[0] - x,
      dz = p[1] - z
    if (Math.abs(dx) + Math.abs(dz) > 2 * range + w + d + 1) continue
    const c = Math.cos(r),
      s = Math.sin(r)
    const u = c * dx - s * dz,
      v = s * dx + c * dz
    const a = w / 2 + 0.16,
      b = d / 2 + 0.16
    if (Math.abs(u) < a && Math.abs(v) < b) continue
    const du = -Math.sin(angle - r) || 1e-10,
      dv = -Math.cos(angle - r) || 1e-10
    const t0 = (-a - u) / du,
      t1 = (a - u) / du,
      t2 = (-b - v) / dv,
      t3 = (b - v) / dv
    const enter = Math.max(Math.min(t0, t1), Math.min(t2, t3))
    if (enter > 0 && enter < limit && enter < Math.min(Math.max(t0, t1), Math.max(t2, t3))) limit = enter
  }
  return limit
}
