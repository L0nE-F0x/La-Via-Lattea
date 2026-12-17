import * as T from 'three/webgpu'
import { contacts } from './town-ground.js'
import { onFace } from './town-massing.js'

// Baked in small, terrain-following patches on first approach. The marks
// are streamed in one draw for all vehicles, furniture and road crossings.
function patch(o, ground, crossing) {
  const pos = [],
    col = [],
    idx = []
  function grid(cx, cz, w, d, n, k, r, g, b, alpha, falloff) {
    const from = pos.length / 3
    for (let j = 0; j <= k; j++)
      for (let i = 0; i <= n; i++) {
        const s = i / n - 0.5,
          t = j / k - 0.5
        const [x, z] = onFace(o, cx + w * s, cz + d * t)
        pos.push(x, ground(x, z) + (crossing ? 0.021 : 0.018), z)
        const opacity = falloff ? Math.max(0, 1 - 4 * (s * s + t * t)) ** 1.42 : 1
        col.push(r, g, b, alpha * opacity)
        if (i < n && j < k) {
          const a = from + j * (n + 1) + i
          idx.push(a, a + n + 1, a + 1, a + 1, a + n + 1, a + n + 2)
        }
      }
  }
  if (crossing) {
    const n = Math.max(3, Math.floor(o.length))
    for (let i = 0; i < n; i++) {
      // Stripes lie parallel to the road axis. Their cadence follows
      // the carriageway width rather than the length of the footway.
      grid(0, ((i + 0.5) / n - 0.5) * o.length, 2.76, 0.47, 5, 1, 0.78, 0.809, 0.795, 0.61, false)
    }
  } else {
    const { width, depth, car, person } = o
    const radial = (x, z, w, d, n, opacity) => grid(x, z, w, d, n, n, 0.016, 0.025, 0.049, opacity, true)
    if (car) {
      const { w, front, rear } = contacts(o)
      radial(0, 0, width * 1.71, depth * 1.43, 8, 0.52)
      for (const i of [-1, 1]) for (const axle of [front, rear]) radial(i * w, axle, 0.93, 1.14, 4, 0.78)
    } else if (person) {
      radial(0, 0, 1.17, 0.817, 4, 0.47)
      for (const i of [-1, 1]) radial(i * width * 0.24, 0, 0.35, 0.56, 4, 0.66)
    } else radial(0, 0, width * 1.32 + 0.52, depth * 1.45 + 0.49, 6, 0.45)
  }
  return { pos, col, idx }
}

export function streetInk(scene, ground) {
  const material = new T.MeshBasicMaterial({
    vertexColors: true,
    transparent: true,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetUnits: -1,
    polygonOffsetFactor: -0.43,
  })
  const mesh = new T.Mesh(new T.BufferGeometry(), material)
  mesh.name = 'Crossings and contact shadows'
  mesh.frustumCulled = false
  mesh.visible = false
  mesh.matrixAutoUpdate = false
  scene.add(mesh)
  const active = []
  let points = 0,
    indices = 0
  function add(o, crossing = false) {
    const p = (o.ink ??= patch(o, ground, crossing))
    points += p.pos.length / 3
    indices += p.idx.length
    active.push(p)
  }
  function dynamic(array, count) {
    return new T.BufferAttribute(array, count).setUsage(T.DynamicDrawUsage)
  }
  function flush() {
    mesh.visible = !!points
    if (!points) return
    let g = mesh.geometry
    if (!g.index || indices > g.index.count || points > g.attributes.position.count) {
      g.dispose()
      g = mesh.geometry = new T.BufferGeometry()
      const capacity = T.MathUtils.ceilPowerOfTwo(points)
      g.setAttribute('position', dynamic(new Float32Array(capacity * 3), 3))
      g.setAttribute('color', dynamic(new Float32Array(capacity * 4), 4))
      g.setIndex(dynamic(new Uint32Array(T.MathUtils.ceilPowerOfTwo(indices)), 1))
    }
    let first = 0,
      next = 0
    for (const { pos, col, idx } of active) {
      g.attributes.position.array.set(pos, first * 3)
      g.attributes.color.array.set(col, first * 4)
      for (const i of idx) g.index.array[next++] = i + first
      first += pos.length / 3
    }
    g.setDrawRange(0, next)
    for (const attr of [g.attributes.position, g.attributes.color, g.index]) {
      attr.clearUpdateRanges()
      attr.addUpdateRange(0, attr === g.index ? next : first * attr.itemSize)
      attr.needsUpdate = true
    }
    active.length = points = indices = 0
  }
  return { add, flush }
}
