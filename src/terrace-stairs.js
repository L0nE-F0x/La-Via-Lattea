import { ExtrudeGeometry, Shape } from 'three/webgpu'
import { Batch, mesh, random } from './geometry.js'
import { Craft, timber } from './craft.js'
import { equipment } from './surface-detail.js'

const iron = equipment('metal', 0.39, 0.54)
const boards = [0x98603b, 0x976544, 0xa97349, 0x875536, 0xb17d55, 0x8c6141]

// The exposed lip projects 38 mm beyond the riser. Two small bevels
// catch the light, with a wider worn edge where boots land.
function profile(lap) {
  const cut = new Shape()
  cut.moveTo(0.15 + lap, 0)
  cut.lineTo(-0.175, 0)
  cut.lineTo(-0.188, -0.013)
  cut.lineTo(-0.188, -0.078)
  cut.lineTo(-0.181, -0.085)
  cut.lineTo(0.15 + lap, -0.085)
  cut.closePath()
  return new ExtrudeGeometry(cut, { depth: 1, bevelEnabled: false })
    .rotateY(Math.PI / 2)
    .translate(-0.5, 0, 0)
}
const nosing = profile(0),
  landing = profile(0.16)

// Build in the terrace frame. The height of a tread still comes from the
// walking surface. Its nosing, end grain and riser have separate cuts.
export function stairFlight(hut, ground, stepHeight, run) {
  const wood = new Craft(438)
  const fittings = new Batch()
  const rng = random(8967)
  const tint = () => boards[Math.floor(rng() * boards.length)]
  const floor = hut.position.y
  const top = (u, v) => stepHeight(u, v) - floor
  const count = Math.round(run / 0.3)

  // Sample at one-metre intervals across the slope, but keep the fibres
  // continuous until each real butt joint. Leave a shadow under the lip.
  function course(v, lap, row, tread) {
    let tone, offset
    for (let u = -7; u < 7; u++) {
      const join = (u + row) % 3 === 0
      if (join || u === -7) {
        tone = tint()
        offset = rng() * 23
      }
      const start = wood.p.length
      const edge = tread ? 0.055 : -0.038
      const left = u - (u === -7 ? edge : 0) + (tread && join ? 0.005 : 0)
      const right = u + 1 + (u === 6 ? edge : 0)
      const centre = (left + right) / 2
      if (tread) wood.add(lap ? landing : nosing, tone, centre, 0, v, right - left)
      else wood.box(tone, centre, -0.5, v - lap / 2, right - left, 1, 0.3 + lap)
      for (let k = start; k < wood.p.length; k += 3) {
        const x = wood.p[k],
          z = wood.p[k + 2]
        const y = top(Math.max(-7, Math.min(7, Math.round(x))), v)
        const lower = wood.p[k + 1] < 0
        const level = tread ? y + wood.p[k + 1] : lower ? ground(x, z) - floor - 0.4 : y - 0.078
        wood.p[k + 1] = level
        const f = (k / 3) * 4
        const end = Math.abs(wood.n[k]) > 0.5
        wood.f[f] = end ? z - v : x + offset
        wood.f[f + 1] = end ? level - y + 0.04 : (Math.abs(wood.n[k + 1]) > 0.9 ? z : level) + offset * 0.53
        wood.f[f + 2] = end ? 1 : 0
        wood.f[f + 3] = tread ? 0.64 : 0.42
        const worn = wood.n[k + 1] > 0.5 && wood.n[k + 2] > 0.5
        const shade = tread ? (worn ? 1.27 : 1) : lower ? 0.28 : 0.64
        for (let i = k; i < k + 3; i++) wood.c[i] *= shade
      }
    }
  }

  // Close the exposed ends in individual larch boards. Short uphill
  // boards disappear into the snow. Longer ones carry the diagonal stringer.
  for (let j = 0; j < count; j++) {
    const v = 4.15 + j * 0.3
    const lap = j === 0 ? 0.16 : 0
    course(v, lap, j, false)
    course(v, lap, j, true)
    wood.age = 0.82
    for (const s of [-1, 1]) {
      const x = s * 7
      const y = top(x, v) - 0.084
      const low = Math.min(ground(x, v - 0.15 - lap), ground(x, v + 0.15)) - floor - 0.42
      wood.box(tint(), s * 6.99, (low + y) / 2, v - lap / 2, 0.108, y - low, 0.293 + lap)
      for (const dz of [-0.084, 0.084])
        fittings.line(0x473f37, x, y - 0.076, v + dz, s * 7.055, y - 0.076, v + dz, 0.014, 0.014, 8)
    }
  }
  for (const s of [-1, 1]) {
    const x = s * 7
    const start = 4.05,
      stop = 4 + run - 0.06
    const a = top(x, start) - 0.72,
      b = top(x, stop) - 0.72
    if (a < ground(x, start) - floor) continue
    const length = Math.hypot(stop - start, b - a)
    wood.box(
      0x805336,
      s * 7.093,
      (a + b) / 2,
      (start + stop) / 2,
      0.13,
      0.245,
      length,
      Math.atan2(a - b, stop - start),
    )
    for (let i = 0; i < count; i += 3) {
      const z = 4.17 + i * 0.3
      const y = a + ((z - start) / (stop - start)) * (b - a)
      if (y < ground(x, z) - floor + 0.08) continue
      fittings.line(0x423c35, x, y, z, s * 7.171, y, z, 0.061, 0.061, 16)
      fittings.line(0x9a9287, s * 7.17, y, z, s * 7.195, y, z, 0.032, 0.032, 6)
    }
  }
  const g = wood.geom()
  g.computeVertexNormals()
  const stairs = mesh(g, timber, hut)
  mesh(fittings.geom(), iron, stairs)
  return stairs
}
