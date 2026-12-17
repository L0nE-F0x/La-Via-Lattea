// The atlas uses local metres east and south of 6.88 E, 44.96 N.
const width = 3840,
  rows = 3456
export const detailBytes = width * rows * 2
const west = -14720,
  north = -8640
const lerp = (a, b, t) => a + (b - a) * t

// Decode both buffers in place once. The 24 m backdrop is also uploaded to
// the GPU for long-range sunlight. Cache absolute 5 m heights in the inset.
export function decodeElevationBuffers(grid, fine) {
  if (grid.length !== 2048 * 2048 || fine.byteLength !== detailBytes)
    throw Error('Invalid terrain dimensions')
  for (let i = 1; i < grid.length; i++) grid[i] += grid[i - 1]
  // Precompute x-axis 24 m grid indices & fractions once (hoisted from 13.27M cells).
  const xIdx = new Int32Array(width)
  const xFrac = new Float64Array(width)
  for (let i = 0; i < width; i++) {
    const a = (west + 5 * i + 32768) / 24
    const xi = a | 0
    xIdx[i] = xi
    xFrac[i] = a - xi
  }
  // Fuse vertical prefix sum with horizontal residual + 24 m backdrop add in one pass.
  const prevRow = new Uint16Array(width)
  for (let j = 0, k = 0; j < rows; j++) {
    const b = (north + 5 * j + 24576) / 24
    const yj = b | 0
    const fy = b - yj
    const row0 = yj * 2048
    const row1 = row0 + 2048
    let d = 0
    for (let i = 0; i < width; i++, k++) {
      const raw = (fine[k] + prevRow[i]) & 0xffff
      prevRow[i] = raw
      d += (raw << 16) >> 16
      const xi = xIdx[i]
      const fx = xFrac[i]
      const k0 = row0 + xi
      const k1 = row1 + xi
      const g00 = grid[k0]
      const g10 = grid[k1]
      const top = g00 + (grid[k0 + 1] - g00) * fx
      const bot = g10 + (grid[k1 + 1] - g10) * fx
      fine[k] = Math.round((top + (bot - top) * fy) * 2) + d
    }
  }
}

export function createElevation(grid, fine) {
  decodeElevationBuffers(grid, fine)
  function base(x, z) {
    const a = Math.max(0, Math.min((x + 32768) / 24, 2046.999))
    const b = Math.max(0, Math.min((z + 24576) / 24, 2046.999))
    const i = Math.floor(a),
      j = Math.floor(b),
      k = i + j * 2048
    return lerp(lerp(grid[k], grid[k + 1], a - i), lerp(grid[k + 2048], grid[k + 2049], a - i), b - j) / 8
  }

  // Quadratic B-splines have a continuous gradient across cell boundaries.
  // A board can ride over a cell edge without an artificial change in pitch.
  function height(x, z) {
    const a = (x - west) / 5,
      b = (z - north) / 5
    const i = Math.round(a),
      j = Math.round(b)
    if (i < 1 || j < 1 || i >= width - 1 || j >= rows - 1) return base(x, z)
    const t = a - i,
      u = b - j,
      k = i + j * width
    const left = 0.5 * (0.5 - t) ** 2,
      middle = 0.75 - t * t,
      right = 1 - left - middle
    const top = 0.5 * (0.5 - u) ** 2,
      center = 0.75 - u * u
    const h0 = fine[k - width - 1] * left + fine[k - width] * middle + fine[k - width + 1] * right
    const h1 = fine[k - 1] * left + fine[k] * middle + fine[k + 1] * right
    const h2 = fine[k + width - 1] * left + fine[k + width] * middle + fine[k + width + 1] * right
    const h = (h0 * top + h1 * center + h2 * (1 - top - center)) / 16
    const margin = Math.min(a, b, width - 1 - a, rows - 1 - b)
    return margin >= 10 ? h : lerp(base(x, z), h, Math.max(0, (margin - 1) / 9))
  }
  return height
}
