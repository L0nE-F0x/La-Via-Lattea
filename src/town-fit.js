import { bayLayout, bounds, isShop, onFace } from './town-massing.js'
import { instanceLayer, placement } from './town-kits.js'
import { rows } from './village-material.js'

// Shared measurements for the painted facade at ski distance and solid
// casements at walking distance. Row zero is the lowest occupied floor.
export function wallRow(block, side, level, H) {
  const { style } = block
  const { x, z, pitch, open, length, wide } = side
  const bottom = block.y + pitch * (level - block.n)
  const blank = !open || length < 2 || bottom + pitch * 0.5 < H(x, z) || bottom + 0.2 < side.above
  const stone = style === 'masonry' || style === 'chapel'
  if (style === 'garage' || style === 'terrace') return rows.basement
  if (blank) return stone ? rows.basement : undefined
  if (style === 'orologio') return rows.plaster
  if (style === 'meleze') return level === 0 ? rows.stone : level > 1 ? rows.wood : rows.shutters
  if (style === 'plan') return level && wide ? rows.wood : rows.shutters
  if (style === 'cabin') return block.i % 3 === 1 ? rows.attic : rows.wood
  if (stone || (!level && !wide)) return rows.stone
  if (style === 'timber' || style === 'loggia') return rows.wood
  if (style === 'savoy') return rows.shutters
  return wide ? rows.hotel : rows.plaster
}

const guard = {
  grand: 'RailChestnut',
  nest: 'RailAqua',
  principi: 'RailIron',
  'gran-roc': 'RailSmoke',
  palace: 'RailIvory',
  cristallo: 'RailSmoke',
  olympic: 'RailAqua',
  timber: 'RailChestnut',
  loggia: 'RailChestnut',
  savoy: 'RailIron',
  plan: 'RailChestnut',
  meleze: 'RailChestnut',
}
function gallery(block, side) {
  if (side.open < 2 || side.length < 3.05 || block.n < 2) return
  const { i, style } = block
  if (guard[style]) return guard[style]
  if (['garage', 'chapel', 'olympic-core', 'orologio', 'portico', 'galleria'].includes(style)) return
  const street = Math.cos(side.angle) > 0.04
  if (!street && !side.wide && i % 4) return
  if (!side.wide && i % 7 === 0) return
  if (style === 'masonry') return 'RailChestnut'
  if (side.wide && side.length > 7) return ['RailIron', 'RailIvory', 'RailRender', 'RailSmoke'][i % 4]
  return i % 3 ? 'RailIron' : 'RailChestnut'
}

function roofTrim(block, side, add, timber) {
  if (!side.open) return
  const { x, z, angle, length, open } = side
  const c = Math.cos(angle),
    s = Math.sin(angle)
  const depth = open === 2 ? 1 : 0.34
  // Roof triangles already split along hips and ridges. Project just the
  // corresponding perimeter vertices onto the wall, including flat ends.
  const stops = []
  for (const [u, v, h] of block.roof[0]) {
    const along = (u - x) * c - (v - z) * s
    if (Math.abs((u - x) * s + (v - z) * c) < 0.004 && Math.abs(along) < length / 2 + 0.005)
      stops.push([along, h])
  }
  stops.sort((a, b) => a[0] - b[0])
  for (let j = 1; j < stops.length; j++) {
    const [a, ha] = stops[j - 1],
      [b, hb] = stops[j]
    const len = Math.hypot(b - a, hb - ha)
    if (len < 0.08) continue
    const parts = timber ? Math.max(1, Math.round(len / 3.6)) : Math.ceil(len / 12)
    const slope = Math.atan2(hb - ha, b - a)
    for (let k = 0; k < parts; k++) {
      const t = (k + 0.5) / parts
      const [X, Z] = onFace(side, a + (b - a) * t)
      add(
        195,
        placement(
          timber ? 'Rafter' : 'Cornice',
          X,
          block.y + 0.17 + ha + (hb - ha) * t,
          Z,
          angle,
          len / parts / 3,
          1,
          depth,
          slope,
        ),
      )
    }
  }
}

function flues(block, add) {
  const cabin = block.style === 'cabin'
  if (cabin && block.i % 4) return
  const size = cabin ? 0.61 : 1
  // A triangle's incentre gives a chimney clear of all three edges. Use
  // the same barycentric weights for height on the pitched snow plane.
  const [v, tri] = block.roof
  let best = 0,
    flue
  for (let t = 0; t < tri.length; t += 3) {
    const a = v[tri[t]],
      b = v[tri[t + 1]],
      c = v[tri[t + 2]]
    const u = Math.hypot(b[0] - c[0], b[1] - c[1])
    const w = Math.hypot(a[0] - b[0], a[1] - b[1])
    const l = Math.hypot(c[0] - a[0], c[1] - a[1])
    const p = u + w + l
    const radius = Math.abs((b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0])) / p
    if (radius < 0.87 || radius <= best) continue
    best = radius
    const f = (i) => (a[i] * u + b[i] * l + c[i] * w) / p
    flue = placement(
      'Flue',
      f(0),
      block.y + f(2) + 0.075,
      f(1),
      Math.atan2(a[1] - b[1], b[0] - a[0]),
      size,
      size,
      size,
    )
  }
  if (flue) add(232, flue)
}

function windowShape(row, side, block) {
  const long = row === rows.hotel || row === rows.stone
  const high = row === rows.hotel || row === rows.balcony
  const height = high ? 174 : 129
  const width = ((long ? 164 : 108) * side.width) / 256
  const center = ((0.987 - ((long ? 45 : 49) + height / 2) / 256) / 0.974) * side.pitch
  const shutter =
    row === rows.shutters ||
    (row === rows.plaster && block.i % 4 === 0) ||
    (row === rows.wood && !(block.i % 3))
  const name = long ? 'Ribbon' : shutter ? (block.i % 3 ? 'Chestnut' : 'PineGreen') : 'Casement'
  return {
    name,
    center,
    w: width / 1.5,
    h: ((height / 256 / 0.974) * side.pitch) / 1.5,
  }
}

export function equip(block, H, ground, doors) {
  const result = []
  const add = (limit, p, face) => result.push({ limit, p, face })
  const cabin = block.style === 'cabin'
  const timber = cabin || ['timber', 'loggia', 'savoy', 'masonry', 'plan', 'meleze'].includes(block.style)
  const garage = block.style === 'garage'
  let access
  const faces = bayLayout(block)
  const reserved = doors.filter(({ wall: [x, z] }) =>
    faces.some((s) => Math.hypot(x - s.x, z - s.z) < s.length / 2 + 2.2),
  )
  const free = (x, z) => reserved.every(({ wall: [u, v] }) => (u - x) ** 2 + (v - z) ** 2 > 2.85 ** 2)
  for (const side of faces) {
    const { length, open, count, width, angle, pitch } = side
    if (!open || length < 2) continue
    const face = [Math.sin(angle), Math.cos(angle)]
    const depth = open === 2 ? 1 : 0.43
    roofTrim(block, side, add, timber)
    if (cabin && length > 2.5 && open === 2) {
      // Recess the last notch just inside the corner. Each side owns
      // one end only, even on the small pitches with a return wall.
      const [x, z] = onFace(side, 0.19 - length / 2)
      const h = block.y - H(x, z)
      if (h > 1.64) add(87, placement('Notches', x, block.y - 0.1, z, angle, 1, (h + 0.1) / 3), face)
    }
    if (block.style === 'terrace') {
      if (open === 2 && !Number.isFinite(side.above)) {
        for (let j = 0; j < count; j++) {
          const [x, z] = onFace(side, (j + 0.5) * width - length / 2, -0.15)
          add(138, placement('Parapetto', x, block.y + 0.12, z, angle, width / 3), face)
        }
      }
      continue
    }
    const rail = gallery(block, side)
    const street = !Number.isFinite(side.above)
    const arch = street && ['galleria', 'portico'].includes(block.style) && width > 2.24 && side.open === 2
    const podium = block.y - pitch * block.n
    const layouts = Array.from({ length: block.n }, (_, k) => wallRow(block, side, k, H))
    for (let j = 0; j < count; j++) {
      const u = (j + 0.5) * width - length / 2
      const [x, z] = onFace(side, u)
      const y = H(x, z)
      const shop = isShop(block, x, z)
      const unoccupied = !shop && free(x, z)
      // In a retaining wall the street may be a whole floor below the
      // building's main datum. Add high grille openings where exposed.
      if (street && !garage && !block.upper && unoccupied && width >= 2.38 && podium - y > 3.28)
        add(108, placement('Cantina', x, podium - 1.05, z, angle, Math.min(1, width / 3), 1, depth), face)
      if (
        street &&
        (garage || side.door === j) &&
        !arch &&
        !block.upper &&
        unoccupied &&
        width >= (garage ? 2.9 : 2.42) &&
        !reserved.length &&
        open === 2
      ) {
        const left = ground(...onFace(side, u - 1, 0.19)),
          right = ground(...onFace(side, u + 1, 0.19))
        const grade = Math.abs(left - right)
        const sill = (left + right) / 2
        if (garage) {
          if (grade < 0.28 && block.y - sill >= 2.48)
            add(104, placement('Garage', x, sill - 0.046, z, angle, Math.min(1, width / 3)), face)
        } else if (grade < 0.18 && block.y - sill >= (cabin ? 2.57 : 2.91)) {
          const door = cabin ? 'CabinDoor' : block.i % 4 ? 'LarchDoor' : 'GreenDoor'
          access = placement(door, x, sill, z, angle, cabin ? Math.min(1.09, width / 3.1) : 1)
        }
      }
      if (garage) continue
      if (arch && block.y - y >= 2.15 && (!shop || block.y - pitch - y >= 2.88)) {
        add(188, placement('Arcata', x, block.y - pitch, z, angle, width / 3.2, pitch / 3.12), face)
      }
      for (let k = 0; k < block.n; k++) {
        if (arch && k === block.n - 1) continue
        const row = layouts[k]
        if (row === undefined || row === rows.basement) continue
        const floor = block.y - pitch * (block.n - k)
        if (floor + pitch * 0.22 < y || (!unoccupied && floor < y + 3.07)) continue
        const { name, center, w, h } = windowShape(row, side, block)
        add(72, placement(name, x, floor + center, z, angle, w, h, depth), face)
        if (!k || !rail || floor < y + 2.88 || floor < side.above) continue
        // A chestnut bracket drops 81 cm below its balcony. Do not put
        // the joists through the nameboard or an awning on the floor below.
        if (shop && floor < y + (rail === 'RailChestnut' ? 3.99 : 3.34)) continue
        // No supports or undersides through an uphill footpath.
        if (
          floor - Math.max(H(...onFace(side, u - width * 0.46, 1)), H(...onFace(side, u + width * 0.46, 1))) <
          2.76
        )
          continue
        add(153, placement(rail, x, floor, z, angle, width / 3, rail === 'RailAqua' ? pitch / 3.04 : 1), face)
      }
    }
  }
  if (access) {
    // Replace the lowest window trim at this entrance.
    for (let i = result.length - 1; i >= 0; i--) {
      const p = result[i].p
      if (p.x === access.x && p.z === access.z && p.matrix[13] < access.matrix[13] + 2.95) result.splice(i, 1)
    }
    add(93, access)
  }
  if (!garage && !['olympic', 'chapel', 'terrace'].includes(block.style)) flues(block, add)
  return result
}

export function joinery(scene, plan, H, ground, doors, compact) {
  const layer = instanceLayer(scene)
  const cells = plan.fronts
    .filter((b) => !b.art && !b.annex)
    .map((block) => ({
      block,
      ...bounds(block),
      items: null,
    }))
  let px = Infinity,
    pz = Infinity
  const scale = compact ? 0.68 : 1
  function detail(x, z) {
    if ((px - x) ** 2 + (pz - z) ** 2 < 7.2 ** 2) return
    px = x
    pz = z
    layer.start()
    for (const cell of cells) {
      const dx = Math.abs(cell.x - x),
        dz = Math.abs(cell.z - z)
      const range = scale * 236 + cell.radius
      if (Math.max(dx, dz) > range || dx * dx + dz * dz > range * range) {
        if (cell.items && Math.max(dx, dz) > range + 95) cell.items = null
        continue
      }
      cell.items ??= equip(cell.block, H, ground, doors)
      for (const { limit, p, face } of cell.items) {
        const u = x - p.x,
          v = z - p.z
        if (u * u + v * v > limit * limit * scale * scale) continue
        if (face && u * face[0] + v * face[1] < -11) continue
        layer.show(p, 'joinery', undefined, limit > 90)
      }
    }
    layer.finish()
  }
  return { detail, inspect: layer.inspect }
}
