import * as T from 'three/webgpu'
import { uniform } from 'three/tsl'
import { V, clamp } from './geometry.js'
import { snowTracks } from './tracks.js'

// The high-resolution sun map stays with the rider. This world-aligned,
// single-channel atlas carries softer shadows across the rest of the valley.
// A stand can have 20,000 trees, so rasterise each size once per sun angle.
export function terrainShade(small) {
  const tracks = snowTracks(small)
  const size = 1024,
    step = 2.5,
    width = size * step
  const alpha = new Uint8Array(size * size)
  const texture = new T.DataTexture(alpha, size, size, T.RedFormat)
  texture.minFilter = texture.magFilter = T.LinearFilter
  const direction = uniform(V())
  const origin = uniform(new T.Vector2())
  let left, top, stamps
  const lastDirection = V()
  function reset(x, z) {
    const axis = direction.value
    if (!lastDirection.equals(axis)) {
      lastDirection.copy(axis)
      stamps = Array.from({ length: 14 }, (_, i) => canopy((i + 1) / 8, axis))
    }
    left = Math.round(x / step) - size / 2
    top = Math.round(z / step) - size / 2
    origin.value.set((left + size / 2) * step, (top + size / 2) * step)
    alpha.fill(0)
  }
  function canopy(k, sun) {
    const l = Math.hypot(sun.x, sun.z)
    const len = (11.8 * k * l) / (step * Math.max(0.29, sun.y))
    const radius = (3.5 * k) / step
    const extent = Math.ceil(len + radius + 1)
    const stamp = []
    for (let z = -extent; z <= extent; z++) {
      for (let x = -extent; x <= extent; x++) {
        const along = -(x * sun.x + z * sun.z) / l
        const across = Math.abs(x * sun.z - z * sun.x) / l
        const penumbra = clamp(0.65 + radius * (1 - along / len) - across)
        const canopy = penumbra * clamp(len - along + 0.5) * clamp(1 + along)
        const trunk = clamp(radius + 0.75 - Math.hypot(x, z))
        const value = Math.round(195 * Math.max(trunk, canopy))
        if (value) stamp.push(x + z * size, value)
      }
    }
    return new Int32Array(stamp)
  }
  function tree(x, z, scale, cover = 1) {
    const i = Math.floor(x / step) - left,
      j = Math.floor(z / step) - top
    if (i < 32 || j < 32 || i >= size - 32 || j >= size - 32) return
    const base = i + j * size
    const stamp = stamps[clamp(Math.round(scale * 8) - 1, 0, stamps.length - 1)]
    for (let k = 0; k < stamp.length; k += 2) {
      const p = base + stamp[k]
      alpha[p] += ((255 - alpha[p]) * stamp[k + 1] * cover) >> 8
    }
  }
  function house(x, z, w, d, yaw, floors) {
    const sun = direction.value
    const reach = (3 * floors) / (step * Math.max(0.29, sun.y))
    const rx = (w * 0.53) / step,
      rz = (d * 0.53) / step
    const c = Math.cos(yaw),
      s = Math.sin(yaw)
    const ex = Math.abs(c) * rx + Math.abs(s) * rz
    const ez = Math.abs(s) * rx + Math.abs(c) * rz
    for (let k = 0; k <= 3; k++) {
      const u = x / step - left - 0.5 - (sun.x * k * reach) / 3
      const v = z / step - top - 0.5 - (sun.z * k * reach) / 3
      const right = Math.min(size - 1, u + ex),
        bottom = Math.min(size - 1, v + ez)
      for (let j = Math.max(0, Math.ceil(v - ez)); j <= bottom; j++)
        for (let i = Math.max(0, Math.ceil(u - ex)); i <= right; i++) {
          const dx = i - u,
            dz = j - v
          if (Math.abs(c * dx - s * dz) > rx || Math.abs(s * dx + c * dz) > rz) continue
          const p = i + j * size
          alpha[p] += ((255 - alpha[p]) * (k ? 119 : 187)) >> 8
        }
    }
  }
  return { texture, origin, direction, width, reset, tree, house, tracks }
}
