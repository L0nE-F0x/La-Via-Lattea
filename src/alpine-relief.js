import { clamp, mix, random } from './geometry.js'

// One periodic height field. Sampled every 24 m for the far skyline and at
// much smaller scales for the rock faces. Both use the same sharp divides,
// round hollows and branching spurs. All coordinates are in world space.
export const reliefSize = 512
const mask = reliefSize - 1
const cell = (x, z) => (z & mask) * reliefSize + (x & mask)

function noiseTable(count, rng) {
  const values = Float32Array.from({ length: count * count }, () => rng() * 2 - 1)
  const wrap = count - 1
  function curve(t) {
    return t * t * (3 - 2 * t)
  }
  return (x, z) => {
    x *= count / reliefSize
    z *= count / reliefSize
    const i = Math.floor(x),
      j = Math.floor(z)
    const a = (j & wrap) * count,
      b = ((j + 1) & wrap) * count
    const l = i & wrap,
      r = (i + 1) & wrap,
      u = curve(x - i)
    return mix(mix(values[a + l], values[a + r], u), mix(values[b + l], values[b + r], u), curve(z - j))
  }
}

export function alpineRelief() {
  const rng = random(38019)
  const size = reliefSize ** 2
  const height = new Float32Array(size)
  const bend = noiseTable(8, rng)
  const breakUp = noiseTable(32, rng)
  const octaves = [16, 32, 64, 128, 256].map((count) => noiseTable(count, rng))
  for (let z = 0; z < reliefSize; z++)
    for (let x = 0; x < reliefSize; x++) {
      const u = x + 12 * bend(x, z) + 2.7 * breakUp(x, z)
      const v = z + 12 * bend(z + 96, x) + 2.7 * breakUp(z, x)
      let h = 0,
        amplitude = 93
      for (const noise of octaves) {
        const ridge = 1 - Math.abs(noise(u, v))
        h += (ridge * ridge - 0.426) * amplitude
        amplitude *= 0.54
      }
      height[cell(x, z)] = h
    }
  // R stores rock relief, GB its two downhill derivatives, A local
  // shelter. Mipmaps integrate these signals before shading at a distance.
  const data = new Uint8Array(size * 4)
  for (let z = 0; z < reliefSize; z++)
    for (let x = 0; x < reliefSize; x++) {
      const k = cell(x, z)
      const l = height[cell(x - 1, z)],
        r = height[cell(x + 1, z)]
      const n = height[cell(x, z - 1)],
        s = height[cell(x, z + 1)]
      data[4 * k] = clamp(128 + height[k] * 1.54, 0, 255)
      data[4 * k + 1] = clamp(128 + (l - r) * 5, 0, 255)
      data[4 * k + 2] = clamp(128 + (n - s) * 5, 0, 255)
      data[4 * k + 3] = clamp(128 + ((l + r + n + s) * 0.25 - height[k]) * 12, 0, 255)
    }
  // Keep all measured slopes, villages, and the entire near field intact.
  // All vertices outside this inset in the two outer rings are on the 24 m grid.
  function offset(x, z, altitude, distance) {
    const edge = Math.max(-14720 - x, x - 4475, -8640 - z, z - 8635)
    if (edge <= 0 || altitude <= 2170 || distance <= 864) return 0
    return (
      height[cell(Math.floor(x / 24), Math.floor(z / 24))] *
      clamp(edge / 1250) *
      clamp((altitude - 2170) / 580) *
      clamp((distance - 864) / 1750)
    )
  }
  return { data, offset }
}
