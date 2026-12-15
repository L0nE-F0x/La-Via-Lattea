import * as T from 'three/webgpu'
import { loadModel } from './resort-models.js'

// The four measured ground floors are normalised to one square metre.
// Avoid stretching a chalet across a warehouse or the landmark towers.
export function facade(w, d, floors, index) {
  const aspect = w / d
  if (floors === 5 && w >= 18 && w <= 46 && d >= 9 && d <= 23 && aspect >= 1.34 && aspect < 3.1)
    return 'hotel'
  if (floors === 3 && w >= 10 && w <= 23 && d >= 7 && d <= 19 && aspect >= 0.9 && aspect < 1.96)
    return 'lodge'
  if (floors !== 2 || w < 6.4 || w > 17.5 || d < 5.5 || d > 15 || aspect < 0.82 || aspect > 1.95) return
  return aspect < 1.18 || (aspect < 1.45 && index % 2) ? 'cabin' : 'chalet'
}

export function facades(parent, removeFallback) {
  const styles = new Map()
  const placement = new T.Object3D()
  const color = new T.Color()

  function write(style) {
    const { model, plots } = style
    if (!model) return
    let group = style.group
    if (!group || plots.length > group.instanceMatrix.count) {
      group?.removeFromParent()
      group?.dispose()
      group = style.group = new T.InstancedMesh(model.geometry, model.material, Math.max(8, plots.length * 2))
      group.castShadow = group.receiveShadow = true
      group.name = model.name
      parent.add(group)
    }
    group.count = plots.length
    for (const [n, { id, matrix }] of plots.entries()) {
      group.setMatrixAt(n, matrix)
      group.setColorAt(n, color.setHex([0xfff6ea, 0xfffdf9, 0xf2f5ff, 0xffffff][id % 4]))
      removeFallback(id)
    }
    group.instanceMatrix.needsUpdate = true
    if (group.instanceColor) group.instanceColor.needsUpdate = true
    group.boundingSphere = null
    group.visible = !!group.count
  }
  return {
    begin() {
      for (const { plots } of styles.values()) plots.length = 0
    },
    add(key, id, x, y, z, yaw, w, d, floors) {
      if (!styles.has(key)) {
        const style = { plots: [] }
        styles.set(key, style)
        if (typeof document !== 'undefined')
          loadModel(key).then((scene) => {
            style.model = scene?.children[0]
            write(style)
          })
      }
      const style = styles.get(key)
      placement.position.set(x, y, z)
      placement.rotation.y = yaw
      placement.scale.set(w, floors * 3.12 + (floors === 5 ? 1.65 : Math.min(3.5, w * 0.24)), d)
      placement.updateMatrix()
      style.plots.push({ id, matrix: placement.matrix.clone() })
      return !!style.model
    },
    finish() {
      for (const style of styles.values()) write(style)
    },
  }
}
