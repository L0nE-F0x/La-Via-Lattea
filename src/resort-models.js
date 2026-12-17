// Keep one geometry and texture per part across all streamed neighbourhoods.
// Failed loads leave the playable procedural rig, car or chalet in place.
const models = new Map()
const resolved = new Map()
const configurators = []
let loaderPromise = null
let loaderInstance = null

export function configureGLTFLoader(fn) {
  if (typeof fn !== 'function') return
  configurators.push(fn)
  if (loaderInstance) fn(loaderInstance)
}

export function getGLTFLoader() {
  if (!loaderPromise) {
    loaderPromise = import('three/addons/loaders/GLTFLoader.js').then(({ GLTFLoader }) => {
      loaderInstance = new GLTFLoader()
      for (const fn of configurators) fn(loaderInstance)
      return loaderInstance
    })
  }
  return loaderPromise
}

export function peekModel(asset) {
  return resolved.get(asset) ?? null
}

export function loadModel(asset) {
  if (!models.has(asset)) {
    const path = './' + asset + '.glb'
    models.set(
      asset,
      getGLTFLoader()
        .then((loader) => loader.loadAsync(path))
        .then(({ scene }) => {
          scene.traverse((part) => {
            if (!part.isMesh) return
            part.geometry.userData.shared = true
            part.castShadow = part.receiveShadow = true
            if (part.material.map) part.material.map.anisotropy = 4
          })
          resolved.set(asset, scene)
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
