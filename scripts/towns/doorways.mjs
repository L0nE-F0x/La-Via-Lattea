// Pick one unlabelled exterior door for a dwelling. Both render distances
// use the same opening and both near terrain grids must clear the threshold.
// Interactive doors and real shopfronts are reserved before this pass.
import { readFileSync } from 'node:fs'
import { height } from '../height.mjs'
import { liftLines } from '../../src/lift-lines.js'
import { prepare } from '../../src/routes.js'
import { entrances } from '../../src/entrances.js'
import { mountainRoad } from '../../src/road.js'
import { createSnowSurface } from '../../src/snow-surface.js'
import { villageSurface } from '../../src/base-ground.js'
import { bayLayout, bounds, onFace } from '../../src/town-massing.js'

const a = JSON.parse(readFileSync(new URL('../../public/atlas.json', import.meta.url)))
a.runs.forEach(prepare)
const H = mountainRoad(a.road, height).terrain
const snow = createSnowSurface(a.runs)
const surfaces = [1.5, 2].map((step) => villageSurface(H, snow, step))
const groups = JSON.parse(readFileSync(0, 'utf8'))
const reserved = entrances(a, liftLines(a, H), H, groups).map((d) => d.wall)
function entrance(block, bays) {
  if (
    block.original !== undefined ||
    block.art ||
    block.annex ||
    ['garage', 'galleria', 'portico', 'terrace'].includes(block.style)
  )
    return null
  const { x, z, radius } = bounds(block)
  const near = reserved.filter(([u, v]) => Math.hypot(x - u, z - v) < radius + 3)
  const sides = bayLayout(block)
  if (near.some(([u, v]) => sides.some((s) => Math.hypot(u - s.x, v - s.z) < s.length / 2 + 2.2))) return null
  let best,
    cost = Infinity
  const cabin = block.style === 'cabin'
  for (const side of sides) {
    const { open, width, count, length } = side
    if (open !== 2 || width < 2.42 || Number.isFinite(side.above)) continue
    for (let j = 0; j < count; j++) {
      const u = (j + 0.5) * width - length / 2
      const [X, Z] = onFace(side, u)
      if (bays.some(([i, x, z]) => i === block.i && Math.hypot(X - x, Z - z) < 2.68)) continue
      const left = onFace(side, u - 1, 0.19),
        right = onFace(side, u + 1, 0.19)
      let grade = 0
      for (const terrain of surfaces) {
        const y0 = terrain(...left),
          y1 = terrain(...right),
          sill = (y0 + y1) / 2
        if (block.y - sill < (cabin ? 2.57 : 2.91) || Math.abs(sill - H(X, Z)) >= 0.28) {
          grade = Infinity
          break
        }
        grade = Math.max(grade, Math.abs(y0 - y1))
      }
      const score = grade * 15 + Math.abs(u) * 0.08 - length * 0.03
      if (grade < 0.18 && score < cost) {
        best = [side.ring, side.edge, j]
        cost = score
      }
    }
  }
  return best ?? null
}
console.log(JSON.stringify(groups.map(({ blocks, shops }) => blocks.map((b) => entrance(b, shops)))))
