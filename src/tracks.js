import * as T from 'three/webgpu'
import { clamp } from './geometry.js'
import { distance } from './routes.js'

// A continuous groove in the snow, with raised, feathered edges. Each
// segment starts at the previous cross-section, even around tight turns.
// Overwrite the oldest section as the rider crosses the mountain.
export function snowTrack(scene, H, powder) {
  const count = 540
  const profile = [
    [-1.5, 0xe5ecff, 0],
    [-1, 0xfffbec, 0.28],
    [-0.68, 0x516a99, 0.11],
    [0, 0x425688, 0.19],
    [0.76, 0x6179a2, 0.095],
    [1, 0xffffff, 0.26],
    [1.55, 0xffffff, 0],
  ]
  const width = profile.length,
    floats = width * 3
  const xyz = new Float32Array(count * floats * 2)
  const positions = new T.BufferAttribute(xyz, 3).setUsage(T.DynamicDrawUsage)
  const geometry = new T.BufferGeometry()
  const colors = [],
    faces = []
  const color = new T.Color()
  for (let i = 0; i < count; i++) {
    const start = i * width * 2
    for (let s = 0; s < 2; s++)
      for (const [, c, a] of profile) {
        color.set(c)
        colors.push(color.r, color.g, color.b, a)
      }
    for (let j = start; j < start + width - 1; j++)
      faces.push(j, j + 1, j + width, j + width, j + 1, j + width + 1)
  }
  geometry.setAttribute('position', positions)
  geometry.setAttribute('color', new T.Float32BufferAttribute(colors, 4))
  geometry.setIndex(faces)
  geometry.setDrawRange(0, 0)
  const material = new T.MeshBasicMaterial({
    vertexColors: true,
    transparent: true,
    depthWrite: false,
    side: T.DoubleSide,
    forceSinglePass: true,
  })
  material.color = powder
  const track = new T.Mesh(geometry, material)
  track.visible = false
  track.frustumCulled = false
  scene.add(track)
  const section = new Float32Array(floats)
  let last,
    cursor = 0,
    used = 0
  return function update(p, yaw, slip, onPiste) {
    if (!p) {
      last = null
      return
    }
    const d = last ? distance(last, p) : Infinity
    if (d < 0.19) return
    const start = cursor * floats * 2
    const connect = d < 4
    if (connect) xyz.set(section, start)
    const w = 0.067 + clamp(Math.abs(slip)) * 0.126
    const c = Math.cos(yaw) * w,
      s = Math.sin(yaw) * w
    for (let k = 0; k < width; k++) {
      const u = profile[k][0]
      const x = p[0] + u * c,
        z = p[1] - u * s
      section[3 * k] = x
      section[3 * k + 1] = H(x, z) + (onPiste ? 0.104 : 0.029)
      section[3 * k + 2] = z
    }
    last = p
    if (!connect) return
    track.visible = true
    xyz.set(section, start + floats)
    positions.addUpdateRange(start, floats * 2)
    positions.needsUpdate = true
    cursor = (cursor + 1) % count
    used = Math.min(used + 1, count)
    geometry.setDrawRange(0, used * (width - 1) * 6)
  }
}
