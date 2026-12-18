import { elevations, quarterWalls } from './quarter.js'

// Attach colliders after lift loading geometry and stable save-game addresses
// have been resolved. Neither hiding a box nor promoting a model renumbers it.
export function districtPlan(towns, quarter, lines) {
  const replaces = new Set()
  const original = new Set()
  const blocks = []
  const rings = []
  const parts = []
  const kiosks = []
  for (const district of towns?.districts ?? []) {
    kiosks.push(...(district.kiosks ?? []))
    for (const i of district.hides) replaces.add(i)
    const shops = new Map()
    for (const [i, x, z] of district.shops ?? []) {
      if (!shops.has(i)) shops.set(i, [])
      shops.get(i).push([x, z])
    }
    // Reserve the same opening in the distant wall and the street joinery.
    for (const [, , i, x, z] of district.rooms ?? []) {
      if (!shops.has(i)) shops.set(i, [])
      shops.get(i).push([x, z])
    }
    for (const block of district.blocks) {
      block.area = district.area
      if (shops.has(block.i)) block.shops = shops.get(block.i)
      for (const p of block.rings) rings.push({ p })
      if (block.original !== undefined) original.add(block.original)
      else blocks.push(block)
    }
    for (const basin of district.baths ?? []) {
      rings.push({ p: basin.deck ?? basin.rim })
      const host = district.blocks.find((b) => b.i === basin.host)
      if (host) host.baths = district.baths
    }
    parts.push(...district.parts)
  }
  const sestriere = towns?.districts.some((d) => d.area === 0)
  const oldUnits = lines.buildings.filter((_, i) => !replaces.has(i))
  const reserved = sestriere ? lines.footprints.slice(quarterWalls(quarter).length) : lines.footprints
  const walls = []
  if (sestriere) walls.push(...quarterWalls(quarter.filter((_, i) => original.has(i))))
  for (const block of blocks) {
    for (const ring of block.rings) {
      for (const wall of elevations(ring)) if (wall[2] > 0.025) walls.push(wall)
    }
  }
  for (const district of towns?.districts ?? []) {
    walls.push(...(district.piers ?? []))
    for (const basin of district.baths ?? []) walls.push(...elevations(basin.deck ?? basin.rim))
  }
  walls.push(...kiosks)
  return {
    kiosks,
    original: sestriere ? original : null,
    replaces,
    oldUnits,
    blocks,
    fronts: blocks.flatMap((b) => [b, ...(b.wings ?? [])]),
    parts,
    supports: parts.filter((p) => p.support).map((p) => [p.x, p.z, 0, p.support]),
    walls,
    reserved,
    footprints: reserved.concat(walls),
    contacts: sestriere ? rings : rings.concat(quarter),
  }
}

// The reader faces out of its recess. A player beside or behind a wall
// should never be offered a sale through it.
export function atKiosk(kiosks, [x, z]) {
  return kiosks.some(([a, b, width, depth, yaw]) => {
    const dx = x - a,
      dz = z - b
    if (dx * dx + dz * dz > 16) return false
    const c = Math.cos(yaw),
      s = Math.sin(yaw)
    const u = c * dx - s * dz,
      v = s * dx + c * dz - depth / 2
    return Math.abs(u) < width / 2 + 1.24 && v > 0 && v < 2.86
  })
}

export function bounds(block) {
  let x0 = Infinity,
    x1 = -Infinity,
    z0 = Infinity,
    z1 = -Infinity
  for (const [x, z] of block.rings[0]) {
    x0 = Math.min(x, x0)
    z0 = Math.min(z, z0)
    x1 = Math.max(x, x1)
    z1 = Math.max(z, z1)
  }
  return {
    x: (x0 + x1) / 2,
    z: (z0 + z1) / 2,
    radius: Math.hypot(x1 - x0, z1 - z0) / 2,
  }
}

// A chalet on a sloping street has one continuous eave and one storey
// pitch. Window rows on the uphill side must not disappear into the bank.
export function bayLayout(block) {
  const h = (block.y - block.base) / block.n
  const pitch = Math.max(2.48, Math.min(3.66, h))
  const result = []
  const { style } = block
  const wide = [
    'olympic',
    'palace',
    'gran-roc',
    'grand',
    'nest',
    'principi',
    'cristallo',
    'modern',
    'hotel',
    'galleria',
    'portico',
  ].includes(style)
  const spacing = style === 'cristallo' ? 2.88 : style === 'garage' ? 3.74 : wide ? 3.34 : 3.59
  for (let r = 0; r < block.rings.length; r++) {
    const segment = elevations(block.rings[r])
    for (let j = 0; j < segment.length; j++) {
      const [x, z, length, , angle] = segment[j]
      if (length < 0.005) continue
      const count = Math.max(1, Math.round(length / spacing))
      const width = length / count
      const open = Number(block.walls[r][j])
      const above = block.above?.[r + '/' + j] ?? -Infinity
      result.push({
        x,
        z,
        angle,
        length,
        wide,
        pitch,
        count,
        width,
        open,
        above,
        ring: r,
        edge: j,
        door: block.door?.[0] === r && block.door[1] === j ? block.door[2] : -1,
      })
    }
  }
  return result
}

export function onFace(face, along, out = 0) {
  const c = Math.cos(face.angle),
    s = Math.sin(face.angle)
  return [face.x + along * c + out * s, face.z - along * s + out * c]
}

export function isShop(block, x, z) {
  return block.shops?.some(([u, v]) => (u - x) ** 2 + (v - z) ** 2 < 0.01)
}
