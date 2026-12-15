import * as T from 'three/webgpu'
import { uniform } from 'three/tsl'
import { clamp } from './geometry.js'

// Both the groomed runs and the mountain read this local height field.
// 128 is untouched snow, lower values are compressed under the board,
// higher values are snow pushed onto the lip. Replaying a short history
// when the window moves keeps previous turns visible on a traverse.
export function snowTracks(small = false) {
  const n = small ? 512 : 1024
  const scale = small ? 17 : 25
  const width = n / scale
  const bytes = new Uint8Array(n * n).fill(128)
  const texture = new T.DataTexture(bytes, n, n, T.RedFormat)
  texture.minFilter = texture.magFilter = T.LinearFilter
  texture.needsUpdate = true
  const origin = uniform(new T.Vector2())
  // Keep the rider's marks independent of crowd size.
  const player = { items: Array(1600), cursor: 0, count: 0 }
  const guests = { items: Array(3000), cursor: 0, count: 0 }
  let last, hour
  function paint(i, height) {
    // Leave the trough unbroken at the shared end of two segments.
    if (height < 0) bytes[i] = Math.min(bytes[i], Math.max(0, 128 + height))
    else if (bytes[i] >= 128) bytes[i] = Math.max(bytes[i], Math.min(255, 128 + height))
  }

  function draw(mark) {
    const x = (mark.x - origin.value.x) * scale + (n - 1) * 0.5
    const z = (mark.z - origin.value.y) * scale + (n - 1) * 0.5
    const dx = mark.dx * scale,
      dz = mark.dz * scale
    const extent = mark.foot ? 0.22 * scale : mark.radius * scale * 1.74
    const left = Math.max(0, Math.ceil(x + Math.min(0, dx) - extent))
    const top = Math.max(0, Math.ceil(z + Math.min(0, dz) - extent))
    const right = Math.min(n - 1, Math.floor(x + Math.max(0, dx) + extent))
    const bottom = Math.min(n - 1, Math.floor(z + Math.max(0, dz) + extent))
    if (left > right || top > bottom) return
    const inv = 1 / (dx * dx + dz * dz)
    for (let j = top; j <= bottom; j++)
      for (let i = left; i <= right; i++) {
        const u = i - x,
          v = j - z,
          index = i + j * n
        if (mark.foot) {
          const across = (u * mark.c - v * mark.s) / scale
          const along = (u * mark.s + v * mark.c) / scale
          // Rounded toe, waist and separate heel. Leave the negative space
          // between tread blocks visible under a low sun.
          const heel = along < -0.037
          const edge = Math.hypot(across, along - clamp(along, heel ? -0.102 : 0.018, heel ? -0.099 : 0.108))
          const d = edge / (heel ? 0.065 : 0.073)
          const lug = clamp(Math.sin(along * 96) * 0.5 + 0.5)
          if (d < 1) paint(index, -(66 + 39 * lug) * clamp((1 - d) * 3.8))
          else if (d < 1.49) paint(index, 29 * clamp((1.49 - d) * 2))
          continue
        }
        const t = clamp((u * dx + v * dz) * inv)
        const a = u - dx * t,
          b = v - dz * t
        const d = Math.sqrt(a * a + b * b) / (mark.radius * scale)
        const side = (dz * u - dx * v) * mark.side > 0 ? 1 : 0.52
        if (d <= 1) paint(index, -mark.pressure * (0.49 + 0.51 * clamp(1 - d * d)))
        else if (d < 1.7) paint(index, (1 - Math.abs(d - 1.35) / 0.35) * mark.pressure * side)
      }
  }
  function stamp(mark, bank = player) {
    bank.items[bank.cursor] = mark
    bank.cursor = (bank.cursor + 1) % bank.items.length
    bank.count = Math.min(bank.count + 1, bank.items.length)
    draw(mark)
    texture.needsUpdate = true
  }
  function move(p, time) {
    const groomed = hour !== undefined && (time < hour || (hour < 22 && time >= 22))
    hour = time
    if (groomed) {
      player.count = guests.count = 0
      last = null
    }
    const dx = p[0] - origin.value.x,
      dz = p[1] - origin.value.y
    if (!groomed && Math.max(Math.abs(dx), Math.abs(dz)) < width * 0.17) return
    origin.value.set(Math.round(p[0] * scale) / scale, Math.round(p[1] * scale) / scale)
    bytes.fill(128)
    for (const { items, cursor, count } of [guests, player]) {
      for (let i = count; i > 0; i--) draw(items[(cursor - i + items.length) % items.length])
    }
    texture.needsUpdate = true
  }
  function footfall([x, z], yaw, side) {
    const c = Math.cos(yaw),
      s = Math.sin(yaw)
    stamp({
      foot: true,
      x: x + c * 0.116 * side,
      z: z - s * 0.116 * side,
      dx: 0,
      dz: 0,
      c: Math.cos(yaw + side * 0.07),
      s: Math.sin(yaw + side * 0.07),
    })
  }
  function carve(p, yaw, slip, edge, surface) {
    if (!p) {
      last = null
      return
    }
    const cant = clamp(edge, -1, 1)
    const x = p[0] + Math.cos(yaw) * cant * 0.09
    const z = p[1] - Math.sin(yaw) * cant * 0.09
    if (last) {
      const dx = x - last.x,
        dz = z - last.z
      const d = dx * dx + dz * dz
      if (d < 0.073 ** 2) return
      if (d < 4.8 ** 2) {
        const skid = clamp(Math.abs(slip) * 1.23)
        const radius = 0.129 - 0.058 * Math.abs(cant) + 0.07 * surface.powder + 0.23 * skid
        const pressure = 61 + 26 * surface.powder + 25 * Math.abs(cant) + 13 * skid
        stamp({ x: last.x, z: last.z, dx, dz, radius, pressure, side: -Math.sign(edge + slip) })
      }
    }
    last = { x, z }
  }
  function skier([x, z], [u, v], yaw, skis) {
    const dx = u - x,
      dz = v - z,
      d = dx * dx + dz * dz
    if (
      d < 0.00001 ||
      d > 9 ||
      Math.max(Math.abs(x - origin.value.x), Math.abs(z - origin.value.y)) > width * 0.5
    )
      return
    if (skis) {
      const a = Math.cos(yaw) * 0.157,
        b = -Math.sin(yaw) * 0.157
      stamp({ x: x + a, z: z + b, dx, dz, radius: 0.056, pressure: 60, side: 1 }, guests)
      stamp({ x: x - a, z: z - b, dx, dz, radius: 0.056, pressure: 60, side: -1 }, guests)
    } else stamp({ x, z, dx, dz, radius: 0.098, pressure: 56, side: 1 }, guests)
  }
  return { texture, origin, width, move, carve, footfall, skier }
}
