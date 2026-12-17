import * as T from 'three/webgpu'
import { texture, vec3 } from 'three/tsl'
import { darkness } from './daylight.js'
import { loadModel } from './resort-models.js'

// Static fittings stream by distance. A single instanced draw per model
// serves the visible houses. The geometry and maps remain in the GLB cache.
export function fittings(parent) {
  const sets = new Map()
  const pose = new T.Object3D()
  const cellSize = 70
  let X = Infinity,
    Z = Infinity
  function add(key, x, y, z, angle, size = 1, tilt = 0, roll = 0) {
    let set = sets.get(key)
    if (!set) {
      set = { key, count: 0, grid: new Map() }
      sets.set(key, set)
    }
    pose.position.set(x, y, z)
    pose.rotation.set(tilt, angle, roll, 'YZX')
    pose.scale.setScalar(size)
    pose.updateMatrix()
    const m = pose.matrix.clone()
    set.count++
    const ck = Math.floor(x / cellSize) + Math.floor(z / cellSize) * 65536
    let bucket = set.grid.get(ck)
    if (!bucket) {
      bucket = []
      set.grid.set(ck, bucket)
    }
    bucket.push(m)
  }
  function refresh(set) {
    const { mesh, grid } = set
    mesh.count = 0
    const cx = Math.floor(X / cellSize),
      cz = Math.floor(Z / cellSize)
    for (let i = cx - 1; i <= cx + 1; i++)
      for (let j = cz - 1; j <= cz + 1; j++) {
        const bucket = grid.get(i + j * 65536)
        if (!bucket) continue
        for (const matrix of bucket) {
          const e = matrix.elements
          if ((e[12] - X) ** 2 + (e[14] - Z) ** 2 > 68 ** 2) continue
          mesh.setMatrixAt(mesh.count++, matrix)
        }
      }
    mesh.visible = mesh.count > 0
    if (mesh.count) {
      mesh.instanceMatrix.clearUpdateRanges()
      mesh.instanceMatrix.addUpdateRange(0, mesh.count * 16)
      mesh.instanceMatrix.needsUpdate = true
      mesh.computeBoundingSphere()
    } else {
      mesh.boundingSphere = null
    }
  }
  function hasNear(grid, x, z) {
    const cx = Math.floor(x / cellSize),
      cz = Math.floor(z / cellSize)
    for (let i = cx - 2; i <= cx + 2; i++)
      for (let j = cz - 2; j <= cz + 2; j++) {
        const bucket = grid.get(i + j * 65536)
        if (!bucket) continue
        for (const { elements: e } of bucket) {
          if ((e[12] - x) ** 2 + (e[14] - z) ** 2 < 140 ** 2) return true
        }
      }
    return false
  }
  function focus(x, z) {
    if ((X - x) ** 2 + (Z - z) ** 2 < 9) return
    X = x
    Z = z
    for (const set of sets.values()) {
      if (set.mesh) refresh(set)
      else if (!set.loading && hasNear(set.grid, x, z)) {
        set.loading = true
        loadModel(set.key).then((model) => {
          const part = model?.children[0]
          if (!part) return
          let mat = part.material
          if (set.key === 'lanterna') {
            mat = new T.MeshStandardNodeMaterial().copy(mat)
            const diffuser = texture(mat.map).g.smoothstep(0.27, 0.57)
            mat.emissiveNode = vec3(1, 0.54, 0.176).mul(diffuser).mul(darkness.mul(2.47).add(0.57))
          }
          const inst = new T.InstancedMesh(part.geometry, mat, set.count)
          inst.name = part.name
          inst.castShadow = inst.receiveShadow = true
          set.mesh = inst
          parent.add(inst)
          inst.updateMatrix()
          inst.updateMatrixWorld(true)
          inst.matrixAutoUpdate = false
          refresh(set)
        })
      }
    }
  }
  return { add, focus }
}
