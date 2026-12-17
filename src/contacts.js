import { clamp } from './math.js'

export const playerRadius = 0.42

// Static walls use a 33 cm margin and resolve to the nearer face.
// A fast step must not cross their mid-plane before that test runs.
export const contactSteps = (speed, dt) => Math.max(1, Math.ceil((speed * dt) / 0.30))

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
  const dx = point[0] - x,
    dz = point[1] - z
  const reach = (width + depth) * 0.5 + margin * 1.42
  if (dx > reach || dx < -reach || dz > reach || dz < -reach) return 0
  const c = Math.cos(rotation),
    s = Math.sin(rotation)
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
export function slideTree(point, [x, z, radius], extra = 0) {
  radius += extra
  const dx = point[0] - x,
    dz = point[1] - z
  const d2 = dx * dx + dz * dz
  if (d2 >= radius * radius) return 0
  const d = Math.sqrt(d2)
  point[0] = x + radius * (d ? dx / d : 1)
  point[1] = z + radius * (d ? dz / d : 0)
  return radius - d
}
export function avoid(p, boxes, trees, objects, air = 0, extra = 0) {
  let depth = 0
  for (const item of objects) depth = Math.max(depth, slideBox(p, item, 0.33 + extra))
  for (const box of boxes) depth = Math.max(depth, slideBox(p, box, 0.33 + extra))
  for (const tree of trees) {
    if (air >= (tree[4] ?? Infinity)) continue
    depth = Math.max(depth, slideTree(p, tree, extra))
  }
  return clamp(depth, 0, 1)
}

const lens = 0.19,
  cornerBand = 0.24,
  trunkBand = 0.45

// Taper the extra room for a near miss towards the rider. Otherwise a wall
// just beside the rider could pull the camera all the way in.
function graze(along, gap, width, reach) {
  const band = Math.min(width, 0.24 * along)
  if (gap >= band) return reach
  const f = gap / band
  return along + (reach - along) * f * f * (3 - 2 * f)
}

// Beside a long wall, gap / closing can collapse in a few degrees of orbit.
// Follow its tangent near parallel to limit the change in range per radian.
// Fade it out where the face runs out before the tangent would meet it.
function grazeFace(gap, span, closing, reach) {
  if (gap >= 0.6 || span <= 0) return reach
  const rate = reach / 0.52
  const touch = Math.sqrt(gap * rate)
  if (closing * rate >= touch || span <= touch) return reach
  const tangent = 2 * touch - closing * rate
  const weight = clamp((span - touch) / 0.5) * clamp((0.6 - gap) / 0.3)
  return reach + (tangent - reach) * weight
}

// Sweep the whole sight line to the offset lens. Work in metres along its
// horizontal projection, then convert back to distance behind the rider.
export function clearRange(
  p,
  angle,
  range,
  boxes,
  trees,
  shoulder = 0,
  baseY = 1.5,
  endY = baseY,
  height,
  feather = true,
) {
  if (range <= 0) return 0
  const sin = Math.sin(angle),
    cos = Math.cos(angle)
  const length = Math.sqrt(range * range + shoulder * shoulder)
  const vx = (-sin * range - cos * shoulder) / length,
    vz = (-cos * range + sin * shoulder) / length
  const lead = feather ? 0.16 : 0,
    reach = length + lead
  let limit = reach
  for (const box of boxes) {
    const x = box[0] - p[0],
      z = box[1] - p[1]
    const a = box[2] / 2 + lens,
      b = box[3] / 2 + lens
    if (Math.max(Math.abs(x), Math.abs(z)) > reach + a + b + cornerBand) continue
    const c = Math.cos(box[4]),
      s = Math.sin(box[4])
    const u = c * x - s * z,
      v = s * x + c * z
    const gapU = Math.abs(u) - a,
      gapV = Math.abs(v) - b
    // Some large station barriers contain the focus on an open apron.
    if (gapU < 0 && gapV < 0) continue
    const du = c * vx - s * vz || 1e-12,
      dv = s * vx + c * vz || 1e-12
    if (feather) {
      if (gapU > 0) limit = Math.min(limit, grazeFace(gapU, -gapV, Math.sign(u) * du, reach))
      if (gapV > 0) limit = Math.min(limit, grazeFace(gapV, -gapU, Math.sign(v) * dv, reach))
    }
    const t0 = (u - a) / du,
      t1 = (u + a) / du,
      t2 = (v - b) / dv,
      t3 = (v + b) / dv
    const enter = Math.max(Math.min(t0, t1), Math.min(t2, t3))
    const leave = Math.min(Math.max(t0, t1), Math.max(t2, t3))
    if (enter <= leave && leave > 0) limit = Math.min(limit, Math.max(0, enter))
    else if (feather) {
      // A ray skimming a rotated corner can become a direct hit next frame.
      for (let i = -1; i <= 1; i += 2)
        for (let j = -1; j <= 1; j += 2) {
          const X = u + i * a,
            Z = v + j * b
          const along = X * du + Z * dv
          if (along > 0 && along < limit)
            limit = Math.min(limit, graze(along, Math.abs(X * dv - Z * du), cornerBand, reach))
        }
    }
  }

  const count = trees?.length ?? 0
  for (let i = 0; i < count; i++) {
    const tree = trees[i]
    const X = tree[0],
      Z = tree[1]
    const x = X - p[0],
      z = Z - p[1]
    const core = tree[2] - playerRadius + lens
    const along = x * vx + z * vz
    if (along + core <= 0 || along - core >= limit) continue
    const side = Math.abs(x * vz - z * vx)
    const gap = side - core
    if (gap > (feather ? trunkBand : 0)) continue
    const half = Math.sqrt(Math.max(0, core * core - side * side))
    let enter = Math.max(0, along - half)
    const leave = Math.min(reach, along + half)
    if (enter >= limit || leave < enter) continue

    if (Number.isFinite(tree[4])) {
      let top = (height ? height(X, Z) : 0) + tree[4] + lens
      let grade = (endY - baseY) / length
      if (height && tree[3] === 'rock') {
        // Match the snow plane used to tilt the rock in woods.js. Its
        // recorded rise is vertical, and the lens needs normal clearance.
        const gx = (height(X + 1, Z) - height(X - 1, Z)) / 2,
          gz = (height(X, Z + 1) - height(X, Z - 1)) / 2
        top += lens * (Math.sqrt(1 + gx * gx + gz * gz) - 1) - gx * x - gz * z
        grade -= gx * vx + gz * vz
      }
      // Check both ends of the chord. Ease over a cap within 15 cm and
      // solve the exact crossing when the line descends into the rock.
      const above = baseY + grade * enter - top
      if (above > 0) {
        const beyond = baseY + grade * leave - top
        if (feather) limit = Math.min(limit, graze(enter, Math.max(gap, above * 3), trunkBand, reach))
        if (beyond > 0) {
          if (feather && beyond < above) limit = Math.min(limit, graze(leave, beyond * 3, trunkBand, reach))
          continue
        }
        enter = (top - baseY) / grade
      }
    }
    limit = Math.min(limit, gap > 0 ? graze(enter, gap, trunkBand, reach) : enter)
  }
  // Smooth the first few centimetres of a hit approaching the lens.
  if (lead && limit > length - lead) limit = length - (reach - limit) ** 2 / (4 * lead)
  return limit >= length ? range : Math.max(0, (range * limit) / length)
}
