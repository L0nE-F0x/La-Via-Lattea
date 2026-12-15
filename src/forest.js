import { clamp, random } from './geometry.js'

// A persistent stand is sampled in world space. Cache only tiles touching
// the current view, never a history of all the places the player has been.
const spacing = 4.5,
  cells = 24,
  side = spacing * cells
const key = (x, z) => x + z * 65536
const seed = (x, z) => Math.imul(x, 7049383) ^ Math.imul(z, 85115771)
const around = (land, x, z, r, value) =>
  land(x + r, z) === value || land(x - r, z) === value || land(x, z - r) === value || land(x, z + r) === value

// The 5 m survey mask marks buildings, roads and lift lines with 2.
export function nearStructure(land, x, z) {
  return around(land, x, z, 4, 2)
}

function stand(tx, tz, { land, height, forestClear }) {
  const trees = []
  const rocks = []
  for (let i = tx * cells; i < (tx + 1) * cells; i++) {
    for (let j = tz * cells; j < (tz + 1) * cells; j++) {
      const id = seed(i, j),
        rng = random(id)
      // Jittered centres guarantee a little breathing room between trunks.
      const x = Math.fround((i + 0.14 + 0.72 * rng()) * spacing)
      const z = Math.fround((j + 0.14 + 0.72 * rng()) * spacing)
      const mask = land(x, z)
      if (mask > 1 || nearStructure(land, x, z)) continue
      const edge = mask === 0 && around(land, x, z, 10, 3)
      // Within the mapped timber boundary vary age in groves. Open
      // meadows get small copses along the edges rather than a uniform fill.
      const grove = Math.sin(0.045 * x + 0.018 * z) * Math.sin(0.028 * z - 0.025 * x)
      const limit =
        mask === 1
          ? 0.91 + 0.08 * grove
          : edge
            ? 0.33 + 0.16 * grove
            : 0.022 + 0.24 * Math.max(0, grove - 0.42)
      const pick = rng()
      if ((pick > limit && rng() > 0.25) || forestClear?.(x, z)) continue
      const h = height(x, z)
      if (pick <= limit && h < 2240 + 118 * rng()) {
        const maturity = 0.68 + grove * 0.18
        const scale =
          (rng() < maturity ? 0.87 + 0.66 * rng() : 0.32 + 0.53 * rng()) * clamp((2420 - h) / 210, 0.42, 1)
        // Dither the horizon in depth. Large crowns survive a little
        // farther, with no abrupt circular boundary on a distant hillside.
        const distance = 0.25 + 0.66 * rng() + 0.09 * clamp(scale - 0.36)
        trees.push(x, z, h, scale, distance)
      } else if (rng() < (edge ? 0.66 : h > 2200 ? 0.27 : 0.09)) {
        rocks.push(x, z, h, 0.34 + rng() ** 2 * (h > 2240 ? 1.86 : 1.28))
      }
    }
  }
  return { trees: new Float32Array(trees), rocks: new Float32Array(rocks) }
}

export function forest(terrain, small) {
  const tiles = new Map()
  let mask
  const radius = small ? 695 : 1050
  return function visit(x, z, plant, slab) {
    if (mask !== terrain.forestClear) {
      mask = terrain.forestClear
      tiles.clear()
    }
    const blocked = terrain.temporaryClear ?? terrain.liftClear
    const col = Math.floor(x / side),
      row = Math.floor(z / side)
    const span = Math.ceil(radius / side)
    const cutoff = (radius + 0.71 * side) ** 2
    const keep = new Set()
    for (let i = col - span; i <= col + span; i++)
      for (let j = row - span; j <= row + span; j++) {
        const d2 = ((i + 0.5) * side - x) ** 2 + ((j + 0.5) * side - z) ** 2
        if (d2 > cutoff) continue
        const k = key(i, j)
        keep.add(k)
        let tile = tiles.get(k)
        if (!tile) {
          tile = stand(i, j, terrain)
          tiles.set(k, tile)
        }
        const { trees, rocks } = tile
        for (let a = 0; a < trees.length; a += 5) {
          const X = trees[a],
            Z = trees[a + 1],
            dist = (X - x) ** 2 + (Z - z) ** 2
          if (dist > (radius * trees[a + 4]) ** 2 || blocked?.(X, Z)) continue
          plant(X, Z, trees[a + 2], dist, seed(X * 100, Z * 100), trees[a + 3])
        }
        if (d2 > (170 + side) ** 2) continue
        for (let a = 0; a < rocks.length; a += 4) {
          const X = rocks[a],
            Z = rocks[a + 1],
            dist = (X - x) ** 2 + (Z - z) ** 2
          if (dist < (small ? 108 : 170) ** 2 && !blocked?.(X, Z))
            slab(X, Z, rocks[a + 2], dist, seed(X * 100, Z * 100), rocks[a + 3])
        }
      }
    for (const k of tiles.keys()) if (!keep.has(k)) tiles.delete(k)
  }
}
