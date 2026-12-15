// Keep one geometry and texture per part across all streamed neighbourhoods.
// Failed loads leave the playable procedural rig, car or chalet in place.
const models = new Map()
export function loadModel(asset) {
  if (!models.has(asset)) {
    const path = './' + asset + '.glb'
    models.set(
      asset,
      import('three/addons/loaders/GLTFLoader.js')
        .then(({ GLTFLoader }) => new GLTFLoader().loadAsync(path))
        .then(({ scene }) => {
          scene.traverse((part) => {
            if (!part.isMesh) return
            part.geometry.userData.shared = true
            part.castShadow = part.receiveShadow = true
            if (part.material.map) part.material.map.anisotropy = 4
          })
          return scene
        })
        .catch((error) => {
          console.warn('Using fallback for', asset, error)
          return null
        }),
    )
  }
  return models.get(asset)
}
