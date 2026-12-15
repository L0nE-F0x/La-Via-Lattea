import * as T from 'three/webgpu'

// Blend tapered capsules into one continuous skin with naive surface nets.
// Used for soft shapes that look wrong as separate ellipsoids.
// A part is { a, b, ra, rb, c }: endpoints, radii and colour.
export function organic(parts, { cell = 0.02, blend = 0.03, rough = () => 0 } = {}) {
  const pad = cell * 2.5,
    low = [Infinity, Infinity, Infinity],
    high = [-Infinity, -Infinity, -Infinity]
  for (const { a, b, ra, rb } of parts)
    for (let k = 0; k < 3; k++) {
      low[k] = Math.min(low[k], a[k] - ra - pad, b[k] - rb - pad)
      high[k] = Math.max(high[k], a[k] + ra + pad, b[k] + rb + pad)
    }
  const [nx, ny, nz] = low.map((v, k) => Math.ceil((high[k] - v) / cell) + 1)
  const shapes = parts.map(({ a, b, ra, rb, c }) => {
    const d = [b[0] - a[0], b[1] - a[1], b[2] - a[2]]
    return { a, d, l: d[0] ** 2 + d[1] ** 2 + d[2] ** 2 || 1, ra, rb, c: new T.Color(c) }
  })
  const reach = (s, x, y, z) => {
    const px = x - s.a[0],
      py = y - s.a[1],
      pz = z - s.a[2]
    const t = Math.max(0, Math.min(1, (px * s.d[0] + py * s.d[1] + pz * s.d[2]) / s.l))
    return Math.hypot(px - s.d[0] * t, py - s.d[1] * t, pz - s.d[2] * t) - (s.ra + (s.rb - s.ra) * t)
  }
  function field(x, y, z) {
    let sum = 0
    for (const s of shapes) sum += Math.exp(-reach(s, x, y, z) / blend)
    return -blend * Math.log(sum) + rough(x, y, z)
  }
  const grid = new Float32Array(nx * ny * nz)
  for (let k = 0, n = 0; k < nz; k++)
    for (let j = 0; j < ny; j++)
      for (let i = 0; i < nx; i++, n++)
        grid[n] = field(low[0] + i * cell, low[1] + j * cell, low[2] + k * cell)
  const position = [],
    normal = [],
    color = [],
    index = [],
    slot = new Int32Array(grid.length).fill(-1),
    step = [1, nx, nx * ny]
  const corners = Array.from({ length: 8 }, (_, i) => [i & 1, (i >> 1) & 1, i >> 2])
  const mixed = new T.Color()
  for (let k = 0; k < nz - 1; k++)
    for (let j = 0; j < ny - 1; j++)
      for (let i = 0; i < nx - 1; i++) {
        const n = i + j * nx + k * step[2]
        const v = corners.map((c) => grid[n + c[0] + c[1] * nx + c[2] * step[2]])
        const inside = v.filter((x) => x < 0).length
        if (!inside || inside === 8) continue
        const p = [0, 0, 0]
        let count = 0
        for (let a = 0; a < 8; a++)
          for (let axis = 0; axis < 3; axis++) {
            const b = a | (1 << axis)
            if (b === a || v[a] < 0 === v[b] < 0) continue
            const t = v[a] / (v[a] - v[b])
            for (let m = 0; m < 3; m++) p[m] += corners[a][m] + (corners[b][m] - corners[a][m]) * t
            count++
          }
        const [x, y, z] = p.map((q, m) => low[m] + ([i, j, k][m] + q / count) * cell)
        slot[n] = position.length / 3
        position.push(x, y, z)
        const e = cell * 0.6
        const g = new T.Vector3(
          field(x + e, y, z) - field(x - e, y, z),
          field(x, y + e, z) - field(x, y - e, z),
          field(x, y, z + e) - field(x, y, z - e),
        ).normalize()
        normal.push(g.x, g.y, g.z)
        mixed.setRGB(0, 0, 0)
        let total = 0
        for (const s of shapes) {
          const w = Math.exp((-reach(s, x, y, z) / blend) * 1.6)
          total += w
          mixed.r += s.c.r * w
          mixed.g += s.c.g * w
          mixed.b += s.c.b * w
        }
        color.push(mixed.r / total, mixed.g / total, mixed.b / total)
      }
  for (let k = 1; k < nz - 1; k++)
    for (let j = 1; j < ny - 1; j++)
      for (let i = 1; i < nx - 1; i++) {
        const n = i + j * nx + k * step[2]
        for (let axis = 0; axis < 3; axis++) {
          const solid = grid[n] < 0
          if (solid === grid[n + step[axis]] < 0) continue
          const u = step[(axis + 1) % 3],
            w = step[(axis + 2) % 3]
          const [a, b, c, d] = [slot[n - u - w], slot[n - w], slot[n], slot[n - u]]
          if (solid) index.push(a, b, c, a, c, d)
          else index.push(a, c, b, a, d, c)
        }
      }
  const g = new T.BufferGeometry()
  for (const [name, values] of Object.entries({ position, normal, color }))
    g.setAttribute(name, new T.Float32BufferAttribute(values, 3))
  g.setIndex(index)
  return g
}
