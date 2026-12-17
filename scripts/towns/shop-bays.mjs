// Find real wall modules, retaining the original Sestriere arcade cadence,
// playable tenancies, cinema and the restaurant under the Louset gallery.
import { readFileSync } from 'node:fs'
import { bayLayout, onFace } from '../../src/town-massing.js'
import { arcadeEdge, matchShopfrontBay } from '../../src/sestriere-shops.js'
import { height } from '../height.mjs'
import { mountainRoad } from '../../src/road.js'

const { quarter, road } = JSON.parse(readFileSync('public/atlas.json'))
const H = mountainRoad(road, height).terrain

// Match the soffits in piazza.js and sestriere-architecture.js. The beams
// over Via Louset step every 5.15 m, the display bays roughly every 3.8 m.
function ceiling(original, style, wall, u) {
  if (!original) return null
  if (style === 'louset') {
    const n = Math.round(wall.length / 5.15)
    const w = wall.length / n
    let lowest = Infinity
    for (let j = 0; j < n; j++) {
      const x = (j + 0.5 - n / 2) * w
      if (Math.abs(u - x) > (wall.width + w) / 2) continue
      if (wall.length > 55 && x < 0 && x > -wall.length / 4) continue
      lowest = Math.min(lowest, H(...onFace(wall, x)) + 2.91)
    }
    return lowest
  }
  const hs = original.p.map((p) => H(...p)).sort((a, b) => a - b)
  const mid = hs[hs.length >> 1]
  const roof = Math.max(hs.at(-1) + 2.2, mid + (style === 'du-col' ? 8.65 : style === 'west' ? 5.69 : 4.74))
  return style === 'du-col' ? roof - 5.5 : roof - 0.58
}
const result = []
for (const block of JSON.parse(readFileSync(0, 'utf8'))) {
  const original = block.original == null ? null : quarter[block.original]
  if (original) block.rings = [original.p]
  block.walls = block.rings.map((r) => '2'.repeat(r.length))
  for (const wall of bayLayout(block)) {
    const { angle, edge, length } = wall
    if (length < 2.63 || wall.ring) continue
    if (original) {
      if (length <= 5.5 || !(block.style === 'west' ? edge === 4 : arcadeEdge(original, angle))) continue
      wall.count = Math.max(1, Math.round(length / 3.8))
      wall.width = length / wall.count
    }
    const { count, width } = wall
    if (width < 2.43) continue
    for (let j = 0; j < count; j++) {
      const u = (j + 0.5 - count / 2) * width
      const [x, z] = onFace(wall, u)
      if (original) {
        if (block.style === 'louset' && edge === 0 && u < 0 && u > -length / 4) continue
        if (matchShopfrontBay(x, z, angle)) continue
        if (block.style === 'fraiteve' && edge === 6 && (z < 179 || Math.abs(z - 186.48) < 4)) continue
      }
      result.push([block.i, x, z, angle, width, edge, j, ceiling(original, block.style, wall, u)])
    }
  }
}
console.log(JSON.stringify(result))
