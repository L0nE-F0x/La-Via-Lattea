// A bare-earth profile drops to the river bed beneath a bridge. Fit a
// straight span and two short approaches between the banks. The contact
// plane, railings and the top faces use exactly the same three slopes.
import { Batch } from './geometry.js'

function span([x, z, width, depth, yaw, surface], ground) {
  const c = Math.cos(yaw),
    s = Math.sin(yaw)
  const h = width / 2,
    d = depth / 2,
    reach = h + 3.25
  const sample = (u, v = 0) => ground(x + c * u + s * v, z - s * u + c * v)
  const start = sample(-h - 1.18),
    end = sample(h + 1.18)
  const slope = Math.max(-0.115, Math.min(0.115, (end - start) / (width + 2.36)))
  const mid = (start + end) / 2 + 0.086
  const bank = (u) => Math.min(sample(u, -0.52 * d), sample(u), sample(u, 0.52 * d)) - 0.055
  const approach = (u) => (bank(u) - mid - Math.sign(u) * slope * h) / (reach - h)
  const left = approach(-reach),
    right = approach(reach)
  const at = (u) =>
    u < -h ? mid - h * slope + (-u - h) * left : u > h ? mid + h * slope + (u - h) * right : mid + slope * u
  return { x, z, c, s, h, d, reach, at, sample, yaw, surface }
}

function build(scene, b) {
  const { x, z, h, d, reach, at, sample, yaw, surface } = b
  const tile = surface === 'sett'
  const wood = ['timber', 'wood'].includes(surface)
  const slab = new Batch()
  const sections = [-reach, -h, h, reach]
  function panel(color, a, end, v, top, thickness, depth) {
    const u = (a + end) / 2
    const roll = Math.atan2(at(end) - at(a), end - a)
    const size = (end - a) / Math.cos(roll)
    const y = at(u) + top - thickness / Math.cos(roll) / 2
    slab.box(color, u, y, v, size, thickness, depth, 0, 0, roll)
  }
  for (let i = 1; i < sections.length; i++) {
    const lo = sections[i - 1],
      hi = sections[i]
    panel(wood ? 0x534339 : 0x68696c, lo, hi, 0, -0.065, wood ? 0.189 : 0.52, d * 2)
    if (wood) {
      const count = Math.ceil((hi - lo) / 0.263)
      for (let j = 0; j < count; j++) {
        const a = lo + ((hi - lo) * j) / count
        panel([0x8a7564, 0x977b65, 0x846c5c][j % 3], a, a + (hi - lo) / count - 0.01, 0, 0, 0.078, d * 2)
      }
    } else if (tile) {
      const rows = Math.ceil((hi - lo) / 0.315),
        columns = Math.ceil((d * 2) / 0.48)
      for (let j = 0; j < rows; j++) {
        const a = lo + ((hi - lo) * j) / rows
        for (let k = 0; k <= columns; k++) {
          const start = Math.max(0, k - 0.5 * (j % 2)),
            end = Math.min(columns, k + 1 - 0.5 * (j % 2))
          if (end <= start) continue
          const color = [0x806f69, 0x8f7d77, 0x90827b, 0x8d7975, 0x796e6f][(j * 7 + k * k + j * k) % 5]
          panel(
            color,
            a,
            a + (hi - lo) / rows - 0.009,
            ((start + end) * d) / columns - d,
            0,
            0.081,
            ((end - start) * 2 * d) / columns - 0.01,
          )
        }
      }
    } else panel(0x64686f, lo, hi, 0, 0, 0.085, d * 2)
    for (const side of [-1, 1]) {
      const v = side * (d - 0.126)
      panel(wood ? 0x624a3b : 0x9e998b, lo, hi, v, 0.034, 0.412, 0.233)
      panel(0xe4ecf3, lo, hi, v, 0.058, 0.032, 0.204)
    }
  }
  for (const side of [-1, 1]) {
    const a = side * (h - 0.78)
    const bottom = Math.min(...[-0.96, 0, 0.96].map((k) => sample(a, k * d))) - 0.36
    const rise = at(a) - bottom
    if (rise > 0.13) slab.box(0x8e8880, a, at(a) - rise / 2 - 0.12, 0, 0.72, rise, 2 * d - 0.23)
    panel(wood ? 0x603e2b : 0x525961, -h, h, side * (d - 0.295), -0.109, wood ? 0.335 : 0.738, 0.244)
  }
  const deck = slab.bake(scene, x, 0, z)
  deck.name = 'River crossing'
  deck.rotation.y = yaw
  deck.updateMatrixWorld(true)
  deck.matrixAutoUpdate = false
  deck.geometry.computeBoundingSphere()
  return deck
}

export function riverCrossings(scene, towns, ground) {
  const bridges = (towns?.districts ?? []).flatMap((d) => (d.bridges ?? []).map((row) => span(row, ground)))
  function floor(x, z) {
    for (const b of bridges) {
      const dx = x - b.x,
        dz = z - b.z
      if (Math.abs(dx) > b.reach + b.d || Math.abs(dz) > b.reach + b.d) continue
      if (Math.abs(dx * b.s + dz * b.c) > b.d) continue
      const u = dx * b.c - dz * b.s
      if (Math.abs(u) <= b.reach) return b.at(u)
    }
    return -Infinity
  }
  function focus(x, z) {
    for (const b of bridges) {
      const visible = (x - b.x) ** 2 + (z - b.z) ** 2 < 660 * 660
      if (visible && !b.mesh) b.mesh = build(scene, b)
      if (b.mesh) b.mesh.visible = visible
    }
  }
  return { floor, focus }
}
