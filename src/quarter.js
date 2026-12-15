import { distance, point } from './routes.js'

// The town survey stores clockwise rings in east/south metres. Each local X
// edge runs along a wall, +Z faces the street. Keep the recesses of L- and
// U-shaped buildings open rather than colliding with the enclosing rectangle.
export function elevations(ring) {
  return ring.map(([x, z], i) => {
    const [u, v] = ring[(i + 1) % ring.length]
    return [(x + u) / 2, (z + v) / 2, distance([x, z], [u, v]), 0.22, Math.atan2(z - v, u - x)]
  })
}

export function quarterWalls(quarter) {
  return quarter.flatMap(({ p, use }) => {
    if (use !== 'church') return elevations(p)
    const yaw = 2.46
    return [
      [-0.5, 16, 20.4],
      [11.75, 12, 4],
      [-13, 8.8, 4.8],
    ].map(([d, w, h]) => [...point([-120.4, 446.5], yaw, d), w, h, yaw])
  })
}

// Trees and their contact points stream independently of the facades.
export function townMask(quarter) {
  const cells = new Set()
  const key = (x, z) => Math.floor(x / 2) + Math.floor(z / 2) * 4096
  for (const { p } of quarter) {
    const heights = p.map((q) => q[1])
    for (let z = Math.floor(Math.min(...heights) / 2) * 2; z <= Math.max(...heights); z += 2) {
      const crossings = []
      for (let i = 0; i < p.length; i++) {
        const [x, y] = p[i],
          [u, v] = p[(i + 1) % p.length]
        if (y > z !== v > z) crossings.push(x + ((u - x) * (z - y)) / (v - y))
      }
      crossings.sort((a, b) => a - b)
      for (let i = 0; i < crossings.length; i += 2)
        for (let x = crossings[i] - 2; x < crossings[i + 1] + 3; x += 2)
          for (const dz of [-2, 0, 2]) cells.add(key(x, z + dz))
    }
  }
  return (x, z) => cells.has(key(x, z))
}
