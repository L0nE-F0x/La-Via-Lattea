import { clamp, random } from './math.js'

// One periodic height field. Sampled every 24 m for the far skyline and at
// much smaller scales for the rock faces. Both use the same sharp divides,
// round hollows and branching spurs. All coordinates are in world space.
export const reliefSize = 512
const mask = reliefSize - 1
const cell = (x, z) => (z & mask) * reliefSize + (x & mask)

function buildTable(count, rng) {
  const n = count * count
  const values = new Float32Array(n)
  for (let i = 0; i < n; i++) values[i] = rng() * 2 - 1
  return values
}

function sampleTable(values, count, wrap, scale, x, z) {
  const sx = x * scale
  const sz = z * scale
  const i = Math.floor(sx)
  const j = Math.floor(sz)
  const a = (j & wrap) * count
  const b = ((j + 1) & wrap) * count
  const l = i & wrap
  const r = (i + 1) & wrap
  const fx = sx - i
  const u = fx * fx * (3 - 2 * fx)
  const fz = sz - j
  const v = fz * fz * (3 - 2 * fz)
  const a0 = values[a + l]
  const top = a0 + (values[a + r] - a0) * u
  const b0 = values[b + l]
  const bot = b0 + (values[b + r] - b0) * u
  return top + (bot - top) * v
}

export function computeAlpineRelief() {
  const rng = random(38019)
  const size = reliefSize * reliefSize
  const height = new Float32Array(size)
  const vBend = buildTable(8, rng)
  const vBreak = buildTable(32, rng)
  const v0 = buildTable(16, rng)
  const v1 = buildTable(32, rng)
  const v2 = buildTable(64, rng)
  const v3 = buildTable(128, rng)
  const v4 = buildTable(256, rng)

  const s8 = 8 / reliefSize
  const s16 = 16 / reliefSize
  const s32 = 32 / reliefSize
  const s64 = 64 / reliefSize
  const s128 = 128 / reliefSize
  const s256 = 256 / reliefSize

  const a0 = 93
  const a1 = a0 * 0.54
  const a2 = a1 * 0.54
  const a3 = a2 * 0.54
  const a4 = a3 * 0.54

  for (let z = 0; z < reliefSize; z++) {
    const rowOff = z * reliefSize
    // Hoist z-row indices and smoothstep weights for bend(x,z) and breakUp(x,z)
    const bz = z * s8
    const bj = bz | 0
    const bRowA = (bj & 7) * 8
    const bRowB = ((bj + 1) & 7) * 8
    const bfz = bz - bj
    const bvz = bfz * bfz * (3 - 2 * bfz)

    const kz = z * s32
    const kj = kz | 0
    const kRowA = (kj & 31) * 32
    const kRowB = ((kj + 1) & 31) * 32
    const kfz = kz - kj
    const kvz = kfz * kfz * (3 - 2 * kfz)

    // Hoist x-axis (for swapped bend(z+96, x) and breakUp(z, x))
    const bzx = (z + 96) * s8
    const bzi = bzx | 0
    const bzl = bzi & 7
    const bzr = (bzi + 1) & 7
    const bfx = bzx - bzi
    const bvu = bfx * bfx * (3 - 2 * bfx)

    const kzx = z * s32
    const kzi = kzx | 0
    const kzl = kzi & 31
    const kzr = (kzi + 1) & 31
    const kfx = kzx - kzi
    const kvu = kfx * kfx * (3 - 2 * kfx)

    for (let x = 0; x < reliefSize; x++) {
      // bend(x, z)
      const bx = x * s8
      const bi = bx | 0
      const bl = bi & 7
      const br = (bi + 1) & 7
      const ufx = bx - bi
      const bu = ufx * ufx * (3 - 2 * ufx)
      const ba0 = vBend[bRowA + bl]
      const bb0 = vBend[bRowB + bl]
      const bendXZ = ba0 + (vBend[bRowA + br] - ba0) * bu + (bb0 + (vBend[bRowB + br] - bb0) * bu - (ba0 + (vBend[bRowA + br] - ba0) * bu)) * bvz

      // breakUp(x, z)
      const kx = x * s32
      const ki = kx | 0
      const kl = ki & 31
      const kr = (ki + 1) & 31
      const kxf = kx - ki
      const ku = kxf * kxf * (3 - 2 * kxf)
      const ka0 = vBreak[kRowA + kl]
      const kb0 = vBreak[kRowB + kl]
      const kTop = ka0 + (vBreak[kRowA + kr] - ka0) * ku
      const breakXZ = kTop + (kb0 + (vBreak[kRowB + kr] - kb0) * ku - kTop) * kvz

      // bend(z + 96, x)
      const bxRowA = bl * 8
      const bxRowB = br * 8
      const b2a0 = vBend[bxRowA + bzl]
      const b2b0 = vBend[bxRowB + bzl]
      const b2Top = b2a0 + (vBend[bxRowA + bzr] - b2a0) * bvu
      const bendZX = b2Top + (b2b0 + (vBend[bxRowB + bzr] - b2b0) * bvu - b2Top) * bu

      // breakUp(z, x)
      const kxRowA = kl * 32
      const kxRowB = kr * 32
      const k2a0 = vBreak[kxRowA + kzl]
      const k2b0 = vBreak[kxRowB + kzl]
      const k2Top = k2a0 + (vBreak[kxRowA + kzr] - k2a0) * kvu
      const breakZX = k2Top + (k2b0 + (vBreak[kxRowB + kzr] - k2b0) * kvu - k2Top) * ku

      const u = x + 12 * bendXZ + 2.7 * breakXZ
      const v = z + 12 * bendZX + 2.7 * breakZX

      const r0 = 1 - Math.abs(sampleTable(v0, 16, 15, s16, u, v))
      const r1 = 1 - Math.abs(sampleTable(v1, 32, 31, s32, u, v))
      const r2 = 1 - Math.abs(sampleTable(v2, 64, 63, s64, u, v))
      const r3 = 1 - Math.abs(sampleTable(v3, 128, 127, s128, u, v))
      const r4 = 1 - Math.abs(sampleTable(v4, 256, 255, s256, u, v))

      height[rowOff + x] =
        (r0 * r0 - 0.426) * a0 +
        (r1 * r1 - 0.426) * a1 +
        (r2 * r2 - 0.426) * a2 +
        (r3 * r3 - 0.426) * a3 +
        (r4 * r4 - 0.426) * a4
    }
  }
  // R stores rock relief, GB its two downhill derivatives, A local
  // shelter. Mipmaps integrate these signals before shading at a distance.
  const data = new Uint8Array(size * 4)
  for (let z = 0; z < reliefSize; z++) {
    const row = z * reliefSize
    const rowN = ((z - 1) & mask) * reliefSize
    const rowS = ((z + 1) & mask) * reliefSize
    for (let x = 0; x < reliefSize; x++) {
      const k = row + x
      const hk = height[k]
      const l = height[row + ((x - 1) & mask)]
      const r = height[row + ((x + 1) & mask)]
      const n = height[rowN + x]
      const s = height[rowS + x]
      const p = k * 4
      data[p] = clamp(128 + hk * 1.54, 0, 255)
      data[p + 1] = clamp(128 + (l - r) * 5, 0, 255)
      data[p + 2] = clamp(128 + (n - s) * 5, 0, 255)
      data[p + 3] = clamp(128 + ((l + r + n + s) * 0.25 - hk) * 12, 0, 255)
    }
  }
  return { height, data }
}

let cachedRelief = null
let workerStarted = false

// Offload the 2.36M-evaluation relief map to a Web Worker during startup so
// it finishes while the game bundle and terrain files are still downloading.
export function warmAlpineRelief() {
  if (cachedRelief || workerStarted || typeof Worker === 'undefined') return
  workerStarted = true
  try {
    const worker = new Worker(new URL('./boot-worker.js', import.meta.url), { type: 'module' })
    worker.onmessage = (e) => {
      if (e.data?.type === 'relief' && e.data.height && e.data.data) {
        cachedRelief = { height: e.data.height, data: e.data.data }
      }
      worker.terminate()
    }
    worker.onerror = () => {
      worker.terminate()
    }
    worker.postMessage({ type: 'relief' })
  } catch {
    // Fallback silently to fast synchronous compute when Worker is unavailable.
  }
}

export function alpineRelief() {
  if (!cachedRelief) cachedRelief = computeAlpineRelief()
  const { height, data } = cachedRelief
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
