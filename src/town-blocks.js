import * as T from 'three/webgpu'
import { Buildings, frame } from './lodges.js'
import { mesh } from './geometry.js'
import { lodgeMaterial, rows } from './village-material.js'
import { wallRow, joinery } from './town-fit.js'
import { landmark } from './town-landmarks.js'
import { bayLayout, bounds, isShop, onFace } from './town-massing.js'

const snow = new T.Color(0xf4f8ff)
const cabinTints = [0xc3a995, 0xafbfce, 0xcfc9bb]
const a = new T.Vector3(),
  b = new T.Vector3(),
  c = new T.Vector3()
const edge = new T.Vector3(),
  normal = new T.Vector3()

function triangle(batch, A, B, C, color) {
  normal.subVectors(B, A).cross(edge.subVectors(C, A))
  if (normal.lengthSq() < 1e-10) return
  normal.normalize()
  const k = batch.p.length / 3
  for (const p of [A, B, C]) {
    batch.p.push(p.x, p.y, p.z)
    batch.n.push(normal.x, normal.y, normal.z)
    batch.c.push(color.r, color.g, color.b)
  }
  batch.i.push(k, k + 1, k + 2)
}

// Roof triangles are split on the actual ridge, before applying the slope.
// The ordered perimeter is also used for infill at hips and gable ends.
function roof(batch, block) {
  const [v, indices, rim] = block.roof
  const tint = new T.Color(['plan', 'meleze'].includes(block.style) ? 0x865b3f : block.color)
  const y = block.y + 0.17
  function top(p, i) {
    const [x, z, h] = v[i]
    return p.set(x, y + h, z)
  }
  for (let k = 0; k < indices.length; k += 3) {
    triangle(batch, top(a, indices[k]), top(b, indices[k + 1]), top(c, indices[k + 2]), snow)
  }
  for (let k = 0; k < rim.length; k += 2) {
    const p = v[rim[k]],
      q = v[rim[k + 1]]
    a.set(p[0], y - 0.03, p[1])
    b.set(q[0], y - 0.03, q[1])
    top(c, rim[k + 1])
    triangle(batch, a, b, c, tint)
    top(b, rim[k])
    triangle(batch, a, c, b, tint)
  }
}

function frontage(batch, block, side, H) {
  const { x, z, length, angle, pitch, count, edge } = side
  const { panel, quad } = frame(batch, x, block.y, z, angle)
  const start = block.y - pitch * block.n
  const meters = start - block.floor
  const bays = []
  if (block.shops) {
    for (let j = 0; j < count; j++) {
      const [u, v] = onFace(side, (j + 0.5 - count / 2) * side.width)
      if (!isShop(block, u, v)) continue
      bays[j] = H(u, v)
    }
  }
  if (side.door >= 0) {
    const [u, v] = onFace(side, (side.door + 0.5 - count / 2) * side.width)
    bays[side.door] = H(u, v)
  }
  if (meters > 0) panel(0xe5e1db, 0, length, block.floor - block.y, meters, rows.basement, count, block.i % 8)
  // At short returns a sliver of stretched window is more distracting
  // than an unbroken piece of the adjoining pier.
  for (let k = 0; k < block.n; k++) {
    const low = -pitch * (block.n - k)
    const row = wallRow(block, side, k, H)
    const unpainted = row === rows.stone || row === rows.wood || row === rows.basement
    const tint = block.style === 'cabin' ? cabinTints[block.i % 3] : unpainted ? 0xffffff : block.color
    if (row === undefined) quad(block.color, 0, length, low, pitch)
    else if (bays.some((h) => block.y + low < h + 3.07 && block.y + low + pitch > h)) {
      // Do not paint half of an upstairs window behind a street sign.
      // Split only intersected rows. Preserve the original UV offsets on
      // both sides of the new opening, including at ski distance.
      for (let j = 0; j < count; j++) {
        const [u, v] = onFace(side, (j + 0.5 - count / 2) * side.width)
        const piece = frame(batch, u, block.y, v, angle)
        const h = bays[j]
        if (side.door === j && block.y + low < h + 2.35 && block.y + low + pitch > h)
          piece.quad(block.style === 'cabin' ? block.color : 0xad9985, 0, side.width, low, pitch)
        else if (h !== undefined && block.y + low < h + 3.07 && block.y + low + pitch > h)
          piece.panel(0xebdfd3, 0, side.width, low, pitch, rows.basement, 1, (block.i + j) % 8)
        else piece.panel(tint, 0, side.width, low, pitch, row, 1, (block.i + edge + k * 3 + j) % 8)
      }
    } else panel(tint, 0, length, low, pitch, row, count, (block.i + edge + k * 3) % 8)
  }
  quad(0x625649, 0, length, -0.003, 0.185)
}

function buildCell(scene, items, H) {
  const batch = new Buildings()
  for (const block of items) {
    const layout = bayLayout(block)
    for (const side of layout) frontage(batch, block, side, H)
    roof(batch, block)
  }
  const geometry = batch.geom()
  geometry.computeBoundingSphere()
  const object = mesh(geometry, lodgeMaterial, scene)
  object.name = 'Town roofs and facades'
  object.updateMatrixWorld(true)
  object.matrixAutoUpdate = false
  return object
}

export function townBlocks(scene, plan, H, surface, doors, compact, calm) {
  const fit = joinery(scene, plan, H, surface, doors, compact)
  const tiles = new Map()
  const size = 148
  for (const block of plan.fronts) {
    const { x, z, radius } = bounds(block)
    const i = Math.floor(x / size),
      j = Math.floor(z / size),
      key = block.art ?? block.annex ?? i + j * 1024
    if (!tiles.has(key))
      tiles.set(key, { x: (i + 0.5) * size, z: (j + 0.5) * size, reach: 0, items: [], object: null })
    const tile = tiles.get(key)
    tile.reach = Math.max(tile.reach, Math.hypot(x - tile.x, z - tile.z) + radius)
    tile.items.push(block)
    if (block.art) Object.assign(tile, { x, z, reach: radius, art: block })
  }
  // A registered property can have several joined footprints. Keep their
  // fallback geometry together until the shared exterior is ready.
  for (const tile of tiles.values()) {
    if (!tile.art || tile.items.length < 2) continue
    for (const part of tile.items) {
      const { x, z, radius } = bounds(part)
      tile.reach = Math.max(tile.reach, Math.hypot(x - tile.x, z - tile.z) + radius)
    }
  }
  let visible = 0,
    loaded = 0
  function focus(x, z) {
    visible = loaded = 0
    for (const tile of tiles.values()) {
      const d = Math.hypot(tile.x - x, tile.z - z) - tile.reach
      if (!tile.object && d < 1880) {
        tile.object = buildCell(scene, tile.items, H)
        if (tile.art) tile.model = landmark(scene, tile.art, tile.object, compact, tile.reach, calm)
      }
      const object = tile.object
      if (!object) continue
      if (d > 2260) {
        tile.model?.release()
        tile.model = null
        object.removeFromParent()
        object.geometry.dispose()
        tile.object = null
        continue
      }
      loaded += tile.items.length
      object.visible = d < 1820
      object.castShadow = d < 118
      if (object.visible) visible += tile.items.length
      tile.model?.focus(x, z)
    }
  }
  return {
    focus,
    detail: fit.detail,
    inspect: () => ({
      parts: fit.inspect(),
      visible,
      loaded,
      models: plan.blocks.length,
      walls: plan.walls.length,
    }),
  }
}
