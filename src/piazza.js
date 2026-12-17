import { fittings } from './village-dressing.js'
import { ridgeOf, alpineRoof } from './sestriere-roofs.js'
import { arcadeGlass } from './arcade-glass.js'
import { arcadeType, upperFloors } from './sestriere-architecture.js'
import { arcadeEdge } from './sestriere-shops.js'
import { shopfronts } from './shopfronts.js'
import * as T from 'three/webgpu'
import { mesh } from './geometry.js'
import { Buildings, frame } from './lodges.js'
import { lodgeMaterial, rows } from './village-material.js'
import { tower, rossa } from './towers.js'
import { elevations } from './quarter.js'

const snow = 0xf6f9ff
const iron = 0x41414a
const timber = 0x714631
const shades = [0xac4732, 0x324a47, 0x6a3442, 0x314664]
const plaster = [0xeed1ac, 0xf8f1e0, 0xeab78e, 0xe1d4be]

function arcade(wallBox, length, seed, shops, x, y, z, angle, roof, height, restaurant) {
  const count = Math.max(1, Math.round(length / 3.8)),
    w = length / count
  const fabric = shades[seed % shades.length]
  for (let i = 0; i < count; i++) {
    const u = -length / 2 + (i + 0.5) * w
    if (restaurant && u < 0 && u > -length / 4) continue
    const sill = height(x + u * Math.cos(angle), z - u * Math.sin(angle))
    const box = (color, dx, dy, ...rest) => wallBox(color, dx, dy + sill - y, ...rest)
    if (!roof) {
      box(0x726459, u, -0.76, 0.137, w - 0.028, 1.96, 0.316)
      box(0x543a2a, u, 2.65, 0.114, w - 0.04, 0.64, 0.165)
      box(0x302720, u, 2.887, 0.219, w - 0.04, 0.09, 0.262)
      for (const side of [-1, 1]) box(0x493229, u + side * (w / 2 - 0.066), 1.48, 0.155, 0.115, 3.55, 0.28)
    }
    box(timber, u, 1.22, 0.1, w - 0.18, 2.52, 0.21)
    const door = i === Math.floor(count / 2)
    const tile = door ? seed % 3 : 3 + ((seed + i * 5) % 9)
    shops.add(x, sill, z, angle, u, w - 0.37, tile)
    for (const s of [-1, 1]) {
      box(iron, u + s * w * 0.2, 1.085, 0.265, 0.062, 1.57, 0.08)
      if (door) box(0xdfb67e, u + s * w * 0.144, 1.04, 0.332, 0.03, 0.45, 0.044)
    }
    box(iron, u, 1.87, 0.26, w - 0.34, 0.07, 0.08)
    box(0x927561, u, 0.24, 0.31, w - 0.22, 0.19, 0.29)
    box(snow, u, 0.35, 0.32, w - 0.19, 0.064, 0.32)

    // Step the awnings with the pavement. At the uphill end of a long
    // arcade the hem used to pass straight through the camera at the door.
    const c = Math.cos(angle),
      s = Math.sin(angle)
    let pavement = sill
    for (const a of [u - w / 2, u, u + w / 2])
      for (const d of [0, 1.35, 2.1])
        pavement = Math.max(pavement, height(x + c * a + s * d, z - s * a + c * d))
    const hem = pavement + 2.88 - sill
    if (!roof) continue
    if (hem + 0.59 > roof - sill) {
      // Keep the fabric rolled against the wall under a low eave.
      box(fabric, u, 2.53, 0.14, w - 0.11, 0.2, 0.2)
      continue
    }
    for (const side of [-1, 1])
      box(iron, u + side * (w / 2 - 0.22), hem + 0.24, 0.64, 0.092, 0.088, 1.52, 0, 0.24)
    box(fabric, u, hem + 0.43, 0.62, w - 0.11, 0.167, 1.54, 0, 0.24)
    box(snow, u, hem + 0.565, 0.64, w - 0.06, 0.13, 1.55, 0, 0.24)
    box(fabric, u, hem + 0.13, 1.34, w - 0.11, 0.255, 0.08)
    box(0xe1c590, u, hem + 0.02, 1.35, w - 0.11, 0.047, 0.106)
  }
}

function frontage(b, building, seed, H, shops, wing, glass) {
  const { p, use } = building
  const shop = use === 'shop',
    hotel = use === 'hotel'
  const hs = p.map((q) => H(...q)).sort((a, b) => a - b)
  const ground = hs[hs.length >> 1]
  const rise = building.height ?? (hotel ? 14 : shop ? 7 : 5.8)
  const ridge = ridgeOf(building)
  const type = arcadeType(building)
  const du = type === 'du-col'
  // The small service buildings beyond the Kandahar rail are set into
  // the bank. Their lower floor opens towards the pistes, below the cars.
  const hut = type === 'piste-side'
  const roof = hut
    ? Math.max(hs[0] + 3.1, ground + 2.46, hs.at(-1) + 0.44)
    : Math.max(
        hs.at(-1) + 2.2,
        ground + (du ? 8.65 : type === 'fraiteve' ? 4.74 : type === 'west' ? 5.69 : rise),
      )
  const tint = wing ? 0xfffdf9 : hotel ? 0xf2eae2 : plaster[seed % 4]
  const edges = elevations(p)
  for (const [j, [x, z, len, , angle]] of edges.entries()) {
    if (len < 0.001) continue
    // Step foundations with the hillside but share a single roof datum.
    const base = Math.min(H(x, z), roof - 2.66)
    const { box, panel, quad } = frame(b, x, base, z, angle)
    const shopRow = len > 5.5 && (type === 'west' ? j === 4 : arcadeEdge(building, angle))
    const f = Math.max(1, Math.round((roof - base) / 3.1))
    const pitch = (roof - base) / f
    const n = Math.max(1, Math.round(len / 3.25))
    const bottom = hs[0] - base - 3
    panel(0xb8aa94, 0, len, bottom, -bottom, rows.basement, n, seed % 8)
    if (hut) {
      const h = roof - base
      quad(0x56372b, 0, len, 0, h)
      for (let i = 0; i < h - 0.18; i += 0.185)
        box(i % 0.37 < 0.185 ? 0x875639 : 0x75472f, 0, i + 0.092, 0.036, len, 0.178, 0.097)
      for (let k = 0; k <= n; k++) box(timber, (k / n - 0.5) * len, h / 2, 0.11, 0.109, h, 0.148)
      if (len > 4 && Math.sin(angle) > 0 && Math.cos(angle) > 0) {
        for (let k = 0; k < n; k++) {
          const u = ((k + 0.5) / n - 0.5) * len
          box(iron, u, h - 0.976, 0.133, 1.63, 1.13, 0.106)
          glass.add(x, z, angle, u, roof - 0.976, 0.194, 1.48, 0.99, 0.64)
          box(timber, u, h - 0.976, 0.2, 0.065, 1.13, 0.05)
        }
      }
      box(iron, 0, h, 0.12, len + 0.32, 0.22, 0.72)
      box(snow, 0, h + 0.199, 0.12, len + 0.34, 0.222, 0.73)
      continue
    }
    if (type && shopRow) {
      quad(0x342b26, 0, len, 0, roof - base)
      arcade(box, len, seed + j, shops, x, base, z, angle, 0, H, type === 'louset' && j === 0)
      continue
    }
    for (let level = 0; level < f; level++) {
      const row =
        len < 1.6
          ? rows.basement
          : !level
            ? rows.stone
            : wing
              ? rows.plaster
              : hotel
                ? rows.hotel
                : ridge && level === f - 1 && seed % 3 === 0
                  ? rows.wood
                  : ridge && seed % 3 === 1
                    ? rows.shutters
                    : rows.plaster
      panel(level ? tint : 0xffffff, 0, len, level * pitch, pitch, row, n, (j + level * 3 + seed) % 8)
      // A short storey on the hotel block can put the balcony through a shop sign.
      if (level && shopRow && level * pitch < 3.6) continue
      if (wing && level && len > 2.5) {
        // The stucco wing beside Torre Rossa has deep sills and timber eaves.
        for (let k = 0; k < n; k++) {
          const u = len * ((k + 0.5) / n - 0.5)
          box(iron, u, (level + 0.278) * pitch, 0.074, (0.57 * len) / n, 0.1, 0.25)
          box(snow, u, (level + 0.278) * pitch + 0.084, 0.082, (0.58 * len) / n, 0.078, 0.26)
          if (level === f - 1) box(timber, u, roof - base - 0.35, 0.116, 0.14, 0.16, 0.61)
        }
      } else if (level && len > 2.5) {
        box(iron, 0, level * pitch, 0.03, len + 0.04, 0.12, 0.18)
        box(snow, 0, level * pitch + 0.1, 0.056, len, 0.074, 0.22)
        if (ridge && len > 7 && !hotel && level * pitch > 3.1 && Math.cos(angle) > 0.12) {
          const count = Math.max(1, Math.round(n / 3)),
            span = len / count
          const stain = seed % 2 ? 0x70452f : 0x57413a
          for (let k = 0; k < count; k++) {
            const u = (k + 0.5 - count / 2) * span,
              h = level * pitch,
              w = span * 0.81
            box(stain, u, h, 0.45, w, 0.18, 1.03)
            box(stain, u, h + 0.47, 0.94, w, 0.79, 0.12)
            box(snow, u, h + 0.932, 0.94, w + 0.05, 0.136, 0.176)
            for (const side of [-1, 1])
              box(stain, u + side * (w / 2 - 0.08), h + 0.45, 0.48, 0.14, 0.84, 0.93)
          }
        } else if (hotel && len > 8) {
          box(iron, 0, level * pitch + 0.9, 0.63, len, 0.09, 0.09)
          box(iron, 0, level * pitch, 0.32, len, 0.16, 0.78)
          for (let k = 0; k <= n * 5; k++)
            box(iron, len * (k / (5 * n) - 0.5), level * pitch + 0.43, 0.63, 0.046, 0.9, 0.046)
        }
      }
    }
    if (shopRow) arcade(box, len, seed + j, shops, x, base, z, angle, roof, H)
    box(timber, 0, roof - base - 0.19, 0.045, len + 0.095, 0.26, 0.38)
    box(iron, 0, roof - base, 0.05, len + 0.14, 0.16, 0.58)
    box(snow, 0, roof - base + 0.18, 0.05, len + 0.16, 0.26, 0.61)
    if (len > 5) box(iron, len * 0.5 - 0.24, (roof - base) / 2, 0.12, 0.092, roof - base, 0.132)
  }
  upperFloors(b, glass, edges, roof, type, H)
  if (ridge) return alpineRoof(b, p, roof, ridge)
  const polygon = new T.ShapeGeometry(new T.Shape(p.map(([x, z]) => new T.Vector2(x, -z))))
  polygon.rotateX(-Math.PI / 2)
  b.add(polygon, snow, 0, roof + 0.31, 0)
  polygon.dispose()
}

// Static detail survives a neighbourhood rebuild. Split the piazza into
// blocks to keep most of the geometry outside the camera and shadow frusta.
export function piazza(scene, quarter, H, towers, bays, original = null) {
  // Keep both landmarks visible from the slopes when street detail is culled.
  const fallback = []
  for (const [x, z, color, radius, floors] of towers) {
    const t = mesh(tower(new Buildings(), color, radius, floors), lodgeMaterial, scene, x, H(x, z), z)
    fallback.push(t)
    t.updateMatrix()
    t.updateMatrixWorld(true)
    t.matrixAutoUpdate = false
  }
  const red = towers.find((t) => t[2] === rossa)
  const blocks = new Map()
  const glass = arcadeGlass()
  glass.fittings = fittings(scene)
  const shops = shopfronts(bays, glass.fittings)
  for (const [i, b] of quarter.entries()) {
    if (b.use === 'church' || (original && !original.has(i))) continue
    const key = Math.floor(b.p[0][0] / 110) + 32 * Math.floor(b.p[0][1] / 95)
    if (!blocks.has(key)) blocks.set(key, new Buildings())
    const wing = red && b.use === 'hotel' && b.p.some(([x, z]) => Math.hypot(x - red[0], z - red[1]) < red[3])
    frontage(blocks.get(key), b, i, H, shops, wing, glass)
  }
  const meshes = [...blocks.values()].map((b) => mesh(b.geom(), lodgeMaterial, scene))
  meshes.push(shops.finish(scene), glass.finish(scene))
  for (const m of meshes) {
    m.updateMatrixWorld(true)
    m.traverse((o) => {
      o.matrixAutoUpdate = false
    })
  }
  function visit([x, z]) {
    const near = Math.hypot(x + 170, z - 440) < 2050
    for (const m of meshes) m.visible = near
  }
  visit.fallback = fallback
  visit.focus = glass.fittings.focus
  return visit
}
