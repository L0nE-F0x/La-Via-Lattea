import { clamp, mix } from './geometry.js'

// A persistent stand is sampled in world space. Cache only tiles touching
// the current view, never a history of all the places the player has been.
const spacing = 4.5,
  cells = 24,
  side = spacing * cells
const key = (x, z) => x + z * 65536
const seed = (x, z) => Math.imul(x, 7049383) ^ Math.imul(z, 85115771)
const around = (land, x, z, r, value) =>
  land(x + r, z) === value || land(x - r, z) === value || land(x, z - r) === value || land(x, z + r) === value

export const kinds = ['spruce', 'snowy', 'golden', 'bare']

// Smooth patches about `size` metres across, between 0 and 1. A hashed
// lattice keeps the stands irregular when a whole hillside is in view.
function corner(x, z) {
  let h = Math.imul(x, 374761393) ^ Math.imul(z, 668265263)
  h = Math.imul(h ^ (h >>> 13), 1274126177)
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296
}
function patches(x, z, size) {
  const i = Math.floor(x / size),
    j = Math.floor(z / size)
  const u = x / size - i,
    v = z / size - j
  const a = u * u * (3 - 2 * u),
    b = v * v * (3 - 2 * v)
  return mix(mix(corner(i, j), corner(i + 1, j), a), mix(corner(i, j + 1), corner(i + 1, j + 1), a), b)
}
const climb = (from, to, h) => {
  const t = clamp((h - from) / (to - from))
  return t * t * (3 - 2 * t)
}

// Scattered larches in the valley gather into groves towards the treeline.
// Sheltered stands keep their needles. The highest ones are mostly bare.
export function larchMix(x, z, h) {
  const high = climb(1450, 2150, h)
  const grove = 0.7 * patches(x, z, 170) + 0.3 * patches(x + 613, z - 271, 58) - 0.5
  const shelter = patches(x - 1327, z + 859, 240) - 0.5
  return {
    larch: clamp(0.1 + 0.22 * high + grove * (0.6 + 0.9 * high), 0.02, 0.86),
    golden: clamp(0.9 - 0.72 * climb(1780, 2260, h) + shelter * 0.8, 0.04, 0.97),
  }
}

// The species depends only on where the tree stands and its own seed. The
// first roll of that seed is spent here whatever the answer, so size, lean
// and collision radius stay the same when the mix is tuned.
export function species(x, z, h, id, group = 0) {
  const roll = (((Math.imul(id, 1664525) + 1013904223) | 0) >>> 0) / 4294967296
  const { larch, golden } = larchMix(x, z, h)
  // The Italian bosco polygons describe dominant groups. Keep scattered
  // mixed trees and represent broadleaf stands with the leafless winter mesh.
  if (group === 3) return 3
  const share = group === 1 ? 0.78 + larch * 0.18 : group === 2 ? larch * 0.18 : larch
  const evergreen = 1 - share
  if (roll >= evergreen) return (roll - evergreen) / share < golden ? 2 : 3
  return roll / evergreen < clamp(0.48 + (h - 2000) * 0.00047, 0.33, 0.63) ? 1 : 0
}

// The 5 m survey mask marks buildings, roads and lift lines with 2.
export function nearStructure(land, x, z) {
  return around(land, x, z, 4, 2)
}

function stand(tx, tz, { land, height, forestClear, woodland }, garden) {
  const trees = []
  const rocks = []
  // Individual sites have already been checked against the surveyed
  // clearances. The forest mask keeps generated trees out of their crowns.
  // Keep these in the same tile for trunk contacts, shadows and all LODs.
  if (garden)
    for (const [x, z, metres, kind] of garden)
      trees.push(x, z, height(x, z), metres / 12, 0.58 + 0.025 * Math.min(16, metres), kind)
  for (let i = tx * cells; i < (tx + 1) * cells; i++) {
    for (let j = tz * cells; j < (tz + 1) * cells; j++) {
      let s = seed(i, j) | 0
      s = (Math.imul(s, 1664525) + 1013904223) | 0
      const r0 = (s >>> 0) / 4294967296
      s = (Math.imul(s, 1664525) + 1013904223) | 0
      const r1 = (s >>> 0) / 4294967296
      // Jittered centres guarantee a little breathing room between trunks.
      const x = Math.fround((i + 0.14 + 0.72 * r0) * spacing)
      const z = Math.fround((j + 0.14 + 0.72 * r1) * spacing)
      const mask = land(x, z)
      if (mask > 1 || nearStructure(land, x, z)) continue
      const edge = mask === 0 && around(land, x, z, 10, 3)
      // Within the mapped timber boundary vary age in groves. Open
      // meadows get small copses along the edges rather than a uniform fill.
      const grove = Math.sin(0.045 * x + 0.018 * z) * Math.sin(0.028 * z - 0.025 * x)
      const crowns = woodland?.(x, z) ?? -1
      const limit =
        crowns >= 0
          ? (crowns & 7) * (0.116 + grove * 0.012)
          : mask === 1
          ? 0.91 + 0.08 * grove
          : edge
            ? 0.33 + 0.16 * grove
            : 0.022 + 0.24 * Math.max(0, grove - 0.42)
      s = (Math.imul(s, 1664525) + 1013904223) | 0
      const pick = (s >>> 0) / 4294967296
      let over = false
      if (pick > limit) {
        s = (Math.imul(s, 1664525) + 1013904223) | 0
        over = (s >>> 0) / 4294967296 > 0.25
      }
      if (over || forestClear?.(x, z)) continue
      const h = height(x, z)
      let treeLine = false
      if (pick <= limit) {
        s = (Math.imul(s, 1664525) + 1013904223) | 0
        treeLine = h < 2240 + (118 * (s >>> 0)) / 4294967296
      }
      if (treeLine) {
        const maturity = 0.68 + grove * 0.18
        s = (Math.imul(s, 1664525) + 1013904223) | 0
        const rMat = (s >>> 0) / 4294967296
        s = (Math.imul(s, 1664525) + 1013904223) | 0
        const rScale = (s >>> 0) / 4294967296
        // A unit tree is twelve metres high. Shade, collisions and both
        // drawing distances use the same local height with modest jitter.
        const scale = crowns < 0
          ? (rMat < maturity ? 0.87 + 0.66 * rScale : 0.32 + 0.53 * rScale) * clamp((2420 - h) / 210, 0.42, 1)
          : (1 + ((crowns >> 3) & 7)) * 0.25 * (0.81 + rScale * 0.25) * (rMat < 0.14 ? 0.61 : 1)
        // Dither the horizon in depth. Large crowns survive a little
        // farther, with no abrupt circular boundary on a distant hillside.
        s = (Math.imul(s, 1664525) + 1013904223) | 0
        const distance = 0.25 + (0.66 * (s >>> 0)) / 4294967296 + 0.09 * clamp(scale - 0.36)
        trees.push(x, z, h, scale, distance, species(x, z, h, seed(x * 100, z * 100), crowns > 0 ? crowns >> 6 : 0))
      } else {
        s = (Math.imul(s, 1664525) + 1013904223) | 0
        if ((s >>> 0) / 4294967296 < (edge ? 0.66 : h > 2200 ? 0.27 : 0.09)) {
          s = (Math.imul(s, 1664525) + 1013904223) | 0
          const rRock = (s >>> 0) / 4294967296
          rocks.push(x, z, h, 0.34 + rRock * rRock * (h > 2240 ? 1.86 : 1.28))
        }
      }
    }
  }
  return { trees: new Float32Array(trees), rocks: new Float32Array(rocks) }
}

export function forest(terrain, small) {
  const tiles = new Map()
  const gardens = new Map()
  for (const district of terrain.towns?.districts ?? []) {
    for (const row of district.trees ?? []) {
      const id = key(Math.floor(row[0] / side), Math.floor(row[1] / side))
      if (!gardens.has(id)) gardens.set(id, [])
      gardens.get(id).push(row)
    }
  }
  let mask
  const radius = small ? 695 : 1050
  const rockRadius = small ? 108 : 170
  function visit(x, z, plant, slab) {
    if (mask !== terrain.forestClear) {
      mask = terrain.forestClear
      tiles.clear()
    }
    const blocked = terrain.temporaryClear ?? terrain.liftClear
    const col = Math.floor(x / side),
      row = Math.floor(z / side)
    const span = Math.ceil(radius / side)
    const cutoff = (radius + 0.71 * side) ** 2
    const rockTileCutoff = (rockRadius + side) ** 2
    const rockCutoff = rockRadius * rockRadius
    const keep = new Set()
    for (let i = col - span; i <= col + span; i++)
      for (let j = row - span; j <= row + span; j++) {
        const d2 = ((i + 0.5) * side - x) ** 2 + ((j + 0.5) * side - z) ** 2
        if (d2 > cutoff) continue
        const k = key(i, j)
        keep.add(k)
        let tile = tiles.get(k)
        if (!tile) {
          tile = stand(i, j, terrain, gardens.get(k))
          tiles.set(k, tile)
        }
        const { trees, rocks } = tile
        for (let a = 0; a < trees.length; a += 6) {
          const X = trees[a],
            Z = trees[a + 1],
            dist = (X - x) ** 2 + (Z - z) ** 2
          const maxD = radius * trees[a + 4]
          if (dist > maxD * maxD || blocked?.(X, Z)) continue
          plant(X, Z, trees[a + 2], dist, seed(X * 100, Z * 100), trees[a + 3], trees[a + 5])
        }
        if (d2 > rockTileCutoff) continue
        for (let a = 0; a < rocks.length; a += 4) {
          const X = rocks[a],
            Z = rocks[a + 1],
            dist = (X - x) ** 2 + (Z - z) ** 2
          if (dist < rockCutoff && !blocked?.(X, Z))
            slab(X, Z, rocks[a + 2], dist, seed(X * 100, Z * 100), rocks[a + 3])
        }
      }
    for (const k of tiles.keys()) if (!keep.has(k)) tiles.delete(k)
  }
  visit.rocks = function visitRocks(x, z, slab) {
    if (mask !== terrain.forestClear) {
      mask = terrain.forestClear
      tiles.clear()
    }
    const blocked = terrain.temporaryClear ?? terrain.liftClear
    const col = Math.floor(x / side),
      row = Math.floor(z / side)
    const span = Math.ceil(rockRadius / side)
    const rockTileCutoff = (rockRadius + side) ** 2
    const rockCutoff = rockRadius * rockRadius
    for (let i = col - span; i <= col + span; i++)
      for (let j = row - span; j <= row + span; j++) {
        const d2 = ((i + 0.5) * side - x) ** 2 + ((j + 0.5) * side - z) ** 2
        if (d2 > rockTileCutoff) continue
        const k = key(i, j)
        let tile = tiles.get(k)
        if (!tile) {
          tile = stand(i, j, terrain, gardens.get(k))
          tiles.set(k, tile)
        }
        const { rocks } = tile
        for (let a = 0; a < rocks.length; a += 4) {
          const X = rocks[a],
            Z = rocks[a + 1],
            dist = (X - x) ** 2 + (Z - z) ** 2
          if (dist < rockCutoff && !blocked?.(X, Z))
            slab(X, Z, rocks[a + 2], dist, seed(X * 100, Z * 100), rocks[a + 3])
        }
      }
  }
  return visit
}
