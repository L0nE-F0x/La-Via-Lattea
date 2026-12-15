import * as T from 'three/webgpu'
import { Batch } from './geometry.js'
import { kitPrint } from './equipment.js'

// Reuse the riders' palettes on the rental pairs. Bake the sidecut,
// curved tips and hardware into the same static mesh as the rack.
export function rackSki(i, h, side) {
  const { base, ink, accent, highlight } = kitPrint([4, 7, 1, 2, 3][i])
  const ski = new Batch()
  // Paired vertices at each station bend only the shovel, keeping the
  // running surface flat where it meets the rail and the inlaid graphics.
  const curve = [
    [0.041, 0],
    [0.051, 0.019],
    [0.053, 0.092],
    [0.042, h * 0.42],
    [0.054, h - 0.061],
    [0.061, h + 0.084],
    [0.053, h + 0.123],
    [0.035, h + 0.15],
    [0.016, h + 0.162],
  ]
  const segments = curve.length - 1
  const blade = new T.BoxGeometry(1, 1, 1, 1, segments, 1)
  const { position: p, normal: n } = blade.attributes
  const colors = []
  const color = new T.Color()
  for (let k = 0; k < p.count; k++) {
    const [width, y] = curve[Math.round((p.getY(k) + 0.5) * segments)]
    const rocker = Math.max(0, y - h + 0.027)
    p.setXYZ(k, 2 * width * p.getX(k), y, 0.023 * (0.5 + p.getZ(k)) + 1.66 * rocker * rocker)
    color.set(n.getZ(k) > 0.5 ? base : ink)
    colors.push(color.r, color.g, color.b)
  }
  blade.setAttribute('color', new T.Float32BufferAttribute(colors, 3))
  blade.computeVertexNormals()
  ski.add(blade, 0xffffff)
  const angle = (i % 2 ? side : 1) * 0.51
  for (const [y, tint, width] of [
    [0.15, ink, 0.095],
    [0.221, 0xffefce, 0.031],
    [0.26, highlight, 0.014],
  ])
    ski.add(
      new T.PlaneGeometry(0.094, width).applyMatrix4(new T.Matrix4().makeShear(angle, 0, 0, 0, 0, 0)),
      tint,
      0,
      h - y,
      0.024,
    )
  ski.box(ink, 0, 0.207, 0.024, 0.083, 0.112, 0.003)
  ski.box(accent, 0, 0.285, 0.024, 0.086, 0.019, 0.003)
  // Separate heel levers and toe jaws sit on an adjustable track.
  const waist = h * 0.439
  ski.box(ink, 0, waist, 0.035, 0.061, 0.54, 0.022)
  for (const s of [-1, 1]) {
    const y = waist + s * 0.172
    ski.box(0x22252c, 0, y, 0.046, 0.083, 0.144, 0.057)
    ski.box(0xabb4b9, 0, y, 0.078, 0.062, 0.078, 0.011)
    ski.box(0x19202c, 0, y - s * 0.024, 0.093, 0.074, 0.043, 0.043)
    ski.box(accent, 0, y - s * 0.024, 0.114, 0.041, 0.015, 0.006)
  }
  ski.box(0x383b40, 0, waist - 0.237, 0.089, 0.064, 0.057, 0.024, -0.51)
  return ski.geom()
}
