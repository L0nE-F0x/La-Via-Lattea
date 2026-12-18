// Individual buildings use a gzipped GLB with two local, metre-scale meshes.
// Load only when approaching their district. Keep the surveyed shell while
// the download is pending and when the optional model is missing offline.
import { thermalBaths } from './town-baths.js'
import { mesh } from './geometry.js'
import { readModel } from './resort-models.js'
import { bounds } from './town-massing.js'
import { alpineKit } from './town-kits.js'

async function building(name) {
  const { scene } = await readModel('towns/' + name + '.vlm')
  const variants = ['Street', 'Ridge'].map((id) => scene.getObjectByName(id)?.geometry)
  if (variants.some((g) => !g?.attributes.uv1 || !g.attributes.color)) throw Error('Incomplete ' + name)
  return variants
}

export function landmark(scene, block, shell, compact, reach, calm) {
  const { x, z, radius } = bounds(block)
  const name = block.art
  let models, baths,
    distance,
    requested = false,
    released = false
  const update = () => {
    if (!models) return
    const near = distance < (compact ? 143 : 231) + (models[0].visible ? 43 : 0)
    if (near && block.baths) {
      baths ??= thermalBaths(models[0],block.baths,compact,calm)
      baths.update()
    }
    shell.visible = false
    for (let i = 0; i < 2; i++) {
      models[i].visible = distance < 1820 && i === (near ? 0 : 1)
      models[i].castShadow = distance < 139
    }
  }
  function focus(px, pz) {
    distance = Math.hypot(px - x, pz - z) - (reach ?? radius)
    if (!requested && distance < (compact ? 990 : 1360)) {
      requested = true
      building(name)
        .then((geometry) => {
          if (released) {
            for (const g of geometry) g.dispose()
            return
          }
          models = geometry.map((g, i) => {
            const model = mesh(g, alpineKit, scene, x, block.base, z)
            model.name = name + (i ? '/Ridge' : '/Street')
            model.visible = false
            model.updateMatrixWorld(true)
            model.matrixAutoUpdate = false
            return model
          })
          update()
        })
        .catch((err) => console.warn('Using surveyed outline for', name, err))
    }
    update()
  }
  function release() {
    released = true
    baths?.release()
    for (const model of models ?? []) {
      model.removeFromParent()
      model.geometry.dispose()
    }
  }
  return { focus, release }
}
