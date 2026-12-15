import { loadModel } from './resort-models.js'

// Keep the gameplay pivot and bindings in place. Only swap the surface.
export function attachEquipment(parent, kind) {
  if (typeof document === 'undefined') return
  loadModel(kind === 'board' ? 'snowboard' : kind).then((scene) => {
    const part = scene?.children[0]
    if (!part) return
    if (!parent.geometry.userData.shared) parent.geometry.dispose()
    parent.geometry = part.geometry
    parent.material = part.material
  })
}
