import * as T from 'three/webgpu'
import { texture, vec3 } from 'three/tsl'
import { darkness } from './daylight.js'
import { loadModel } from './resort-models.js'

// Static fittings stream by distance. A single instanced draw per model
// serves the visible houses. The geometry and maps remain in the GLB cache.
export function fittings(parent) {
  const sets = new Map()
  const pose = new T.Object3D()
  let X = Infinity,
    Z = Infinity
  function add(key, x, y, z, angle, size = 1, tilt = 0, roll = 0) {
    if (!sets.has(key)) sets.set(key, { key, points: [] })
    pose.position.set(x, y, z)
    pose.rotation.set(tilt, angle, roll, 'YZX')
    pose.scale.setScalar(size)
    pose.updateMatrix()
    sets.get(key).points.push(pose.matrix.clone())
  }
  function refresh(set) {
    const { mesh, points } = set
    mesh.count = 0
    for (const matrix of points) {
      const e = matrix.elements
      if ((e[12] - X) ** 2 + (e[14] - Z) ** 2 > 68 ** 2) continue
      mesh.setMatrixAt(mesh.count++, matrix)
    }
    mesh.visible = mesh.count > 0
    mesh.instanceMatrix.needsUpdate = true
    mesh.boundingSphere = null
  }
  function focus(x, z) {
    if ((X - x) ** 2 + (Z - z) ** 2 < 9) return
    X = x
    Z = z
    for (const set of sets.values()) {
      if (set.mesh) refresh(set)
      else if (
        !set.loading &&
        set.points.some(({ elements: e }) => (e[12] - x) ** 2 + (e[14] - z) ** 2 < 140 ** 2)
      ) {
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
          const inst = new T.InstancedMesh(part.geometry, mat, set.points.length)
          inst.name = part.name
          inst.castShadow = inst.receiveShadow = true
          set.mesh = inst
          parent.add(inst)
          refresh(set)
        })
      }
    }
  }
  return { add, focus }
}
