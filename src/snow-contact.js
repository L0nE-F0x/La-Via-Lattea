// Slip is relative to the path, so the leading foot can change without
// reversing the sound or spray. Grip determines how hard an edge can cut.
export function snowContact(edge, slip, surface) {
  const loose = Math.min(1, surface.depth * 2.9 + surface.roughness * 0.37)
  const skid = Math.abs(Math.sin(slip))
  const load = Math.min(1, Math.abs(edge) * (0.46 + 0.22 * surface.grip) + skid * 0.85)
  return { loose, skid, load }
}
