import * as T from 'three/webgpu'
import { random } from './random.js'
import { clamp } from './math.js'
import { releaseAfterUpload } from './texture-memory.js'

// A five-metre patch of wind crust. Lay overlapping, curved drifts down
// in the wind direction, then cut little pockets out of their upwind side.
// Storing the gradient keeps the small ridges lit at grazing angles, where
// screen derivatives of a sampled height would flatten or shimmer.
const n = 512
export function crustPixels() {
  const rng = random(3042)
  const heights = new Float32Array(n * n)
  const data = new Uint8Array(n * n * 4)
  const mask = n - 1
  const at = (x, y) => (y & mask) * n + (x & mask)
  for (let i = 0; i < 7800; i++) {
    const x = rng() * n,
      y = rng() * n
    const size = 1.5 + 12 * rng() ** 5
    const spread = size * (0.83 + 2.6 * rng())
    const angle = rng() - 0.5
    const lift = (0.24 + rng() * 0.68) * Math.sqrt(size) * (rng() < 0.22 ? -1 : 1)
    for (let v = Math.ceil(y - spread); v < y + spread; v++) {
      const b = (v - y) / spread
      const centre = x + (b * b + angle * b) * size
      const amplitude = lift * (1 - b * b) ** 2
      for (let u = Math.ceil(centre - size); u < centre + size; u++) {
        const a = (u - centre) / size
        heights[at(u, v)] += amplitude * (1 - a * a) ** 2 * (0.54 - a)
      }
    }
  }
  const encode = (x) => Math.round(128 + 127 * clamp(x, -1, 1))
  for (let y = 0; y < n; y++) {
    for (let x = 0; x < n; x++) {
      const i = at(x, y)
      data[i * 4] = encode((heights[at(x - 1, y)] - heights[at(x + 1, y)]) * 0.69)
      data[i * 4 + 1] = encode((heights[at(x, y - 1)] - heights[at(x, y + 1)]) * 0.69)
      data[i * 4 + 2] = encode((heights[i] - 0.32) * 0.58)
    }
  }
  // A scattering of facets that survive bilinear filtering. Hardware
  // mipmaps conserve their energy as they recede into the distance.
  for (let i = 0; i < 450; i++) {
    const x = Math.floor(rng() * n),
      y = Math.floor(rng() * n)
    for (let v = -2; v <= 2; v++)
      for (let u = -2; u <= 2; u++) {
        const k = at(x + u, y + v) * 4 + 3
        data[k] = Math.max(data[k], Math.round(255 / (1 + 2.6 * (u * u + v * v))))
      }
  }
  return data
}

export function windCrust() {
  const map = new T.DataTexture(crustPixels(), n, n, T.RGBAFormat)
  map.wrapS = map.wrapT = T.RepeatWrapping
  map.generateMipmaps = true
  map.minFilter = T.LinearMipmapLinearFilter
  map.magFilter = T.LinearFilter
  map.anisotropy = 4
  map.needsUpdate = true
  releaseAfterUpload(map, (tex) => {
    tex.image.data = crustPixels()
    tex.needsUpdate = true
  })
  return map
}
