import { clamp } from './geometry.js'

export const playerRadius = 0.42

// Sweep in the obstacle's frame. Trunk and rock entries include the rider
// margin. Guest radii are just their own bodies and move during this tick.
export function sweepContact(from, to, trees, bodies, air = 0, dt = 0, startTime = 0) {
  const x = from[0],
    z = from[1]
  const stepX = to[0] - x,
    stepZ = to[1] - z
  let first = null
  function circle(cx, cz, radius, kind, body, moveX, moveZ) {
    const dx = x - cx,
      dz = z - cz
    const vx = stepX - moveX,
      vz = stepZ - moveZ
    if (Math.abs(dx) > radius + Math.abs(vx) || Math.abs(dz) > radius + Math.abs(vz)) return
    const closing = -(dx * vx + dz * vz)
    if (closing <= 0) return // Already separating, stationary, or sliding out.

    // Use the perpendicular distance to the line to reject tangencies.
    // The rationalised entry root stays accurate right next to the surface.
    const speed2 = vx * vx + vz * vz
    const discriminant = speed2 * radius * radius - (dx * vz - dz * vx) ** 2
    if (discriminant <= speed2 * 1e-11) return
    const gap = dx * dx + dz * dz - radius * radius
    const t = Math.max(0, gap / (closing + Math.sqrt(discriminant)))
    if (t > 1 || (first && first.t <= t)) return
    const u = dx + t * vx,
      v = dz + t * vz
    const length = Math.hypot(u, v)
    const nx = u / length,
      nz = v / length
    first = { t, nx, nz, x: cx + t * moveX + nx * radius, z: cz + t * moveZ + nz * radius, kind, body }
  }
  for (const tree of trees) {
    if (air >= (tree[4] ?? Infinity)) continue
    circle(tree[0], tree[1], tree[2], tree[3] ?? 'tree', null, 0, 0)
  }
  for (const body of bodies) {
    if (body.radius <= 0 || air >= (body.height ?? 1.8)) continue
    // Rendered positions may span several physics ticks. Only extrapolate
    // through this frame, never across a pause or a fast travel.
    const age = clamp(startTime - (body.time ?? startTime), 0, 0.12)
    const vx = body.vx ?? 0,
      vz = body.vz ?? 0
    circle(body.x + age * vx, body.z + age * vz, body.radius + playerRadius, 'guest', body, vx * dt, vz * dt)
  }
  return first
}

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
export function avoid(p, boxes, trees, objects, air = 0) {
  let depth = 0
  for (const item of objects) depth = Math.max(depth, slideBox(p, item))
  for (const box of boxes) depth = Math.max(depth, slideBox(p, box))
  for (const tree of trees) {
    if (air >= (tree[4] ?? Infinity)) continue
    depth = Math.max(depth, slideTree(p, tree))
  }
  return clamp(depth, 0, 1)
}

// Clip the camera boom against building walls, even when both the avatar
// and the desired camera point are outside a narrow, rotated wall.
export function clearRange(p, angle, range, boxes, trees, shoulder = 0) {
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
  if (!trees) return limit
  const sin = Math.sin(angle),
    cos = Math.cos(angle)
  for (const [x, z, radius, kind, height] of trees) {
    if (kind === 'rock' || height < 1.25) continue
    const dx = p[0] - x,
      dz = p[1] - z
    const along = dx * sin + dz * cos
    const core = radius - playerRadius + 0.18
    if (along <= 0 || along > limit + core) continue
    // The chase camera shifts sideways over its first three metres. Start
    // easing in beside the trunk before the lens actually crosses the bark.
    const side = Math.abs(dx * cos - dz * sin - shoulder * clamp(along / 3))
    const feather = Math.min(0.55, 0.26 * along)
    if (side >= core + feather) continue
    const entry = Math.max(0, along - Math.sqrt(Math.max(0, core * core - side * side)))
    const f = clamp((side - core) / feather)
    limit = Math.min(limit, entry + (range - entry) * f * f * (3 - 2 * f))
  }
  return limit
}
